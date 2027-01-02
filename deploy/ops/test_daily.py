"""Offline tests. Run with python -m unittest discover -s deploy/ops."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import daily


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.path = Path(self.tmp)
        self.key = os.urandom(32)

    def test_local_mode_rejects_network(self):
        with patch.dict(os.environ, PGHOST="db.invalid", PGDATABASE="fixture", PGUSER="anon"):
            with self.assertRaises(ValueError):
                daily.dump(self.path / "a", False)
            with self.assertRaises(ValueError):
                daily.dump(self.path / "a", True)

    def test_cloud_objects_reject_short_read_or_bad_etag(self):
        for size in [4, 5]:
            def fake(*args, output=None, **kw):
                if output:
                    output.write(b"test")
                else:
                    return json.dumps([dict(key="sources/file", size=size, etag="0"*32)])
            with patch.object(daily, "run", fake), self.assertRaises(ValueError):
                list(daily.cloud_objects("test", self.path))

    def test_cloud_pagination(self):
        cursors = []
        def fake(*args, output=None, **kw):
            if output:
                output.write(b"test")
                return
            prefix = args[args.index("--prefix")+1]
            cursor = args[args.index("--start-after")+1] if "--start-after" in args else ""
            cursors.append(cursor)
            return json.dumps([] if cursor else [dict(key=prefix+"item", size=4, etag="098f6bcd4621d373cade4e832627b4f6")])
        with patch.object(daily, "run", fake):
            self.assertEqual(len(list(daily.cloud_objects("test", self.path))), 2)
        self.assertEqual(cursors, ["", "sources/item", "", "exports/item"])

    def test_multipart_consistency(self):
        def responses(*args, output=None, **kw):
            if output:
                output.write(next(values))
            else:
                prefix = args[args.index("--prefix")+1]
                if prefix != "sources/" or "--start-after" in args:
                    return "[]"
                return json.dumps([dict(key="sources/file", size=4, etag="a"*32+"-2")])
        with patch.object(daily, "run", responses):
            values = iter([b"test", b"test"])
            self.assertEqual(len(list(daily.cloud_objects("test", self.path))), 1)
            values = iter([b"test", b"oops"])
            with self.assertRaises(ValueError):
                list(daily.cloud_objects("test", self.path))

    def test_remote_checksum(self):
        path = self.path / "archive.aes"
        path.write_bytes(b"test")
        def fake(*args, output=None, **kw):
            self.assertNotIn("PGPASSWORD", kw["env"])
            if output:
                output.write(b"short")
            else:
                self.assertIn("--if-generation-match=0", args)
        with patch.object(daily, "run", fake), self.assertRaises(ValueError):
            daily.publish(path, "fixture")

    def test_authentication(self):
        plain = self.path / "plain"
        encrypted = self.path / "encrypted"
        plain.write_bytes(os.urandom(300000))
        daily.crypt("seal", plain, encrypted, self.key)
        with self.assertRaises(RuntimeError):
            daily.crypt("open", encrypted, self.path / "invalid", os.urandom(32))
        data = bytearray(encrypted.read_bytes())
        data[-1] ^= 1
        encrypted.write_bytes(data)
        with self.assertRaises(RuntimeError):
            daily.crypt("open", encrypted, self.path / "corrupt", self.key)

    def test_cli_refuses_publication_from_local_mode(self):
        import subprocess
        import sys
        result = subprocess.run([sys.executable, str(daily.HERE / "daily.py"),
                                 "--local-media", str(self.path), "--publish-bucket", "test",
                                 "--key-file", str(self.path / "unused")],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 2)
        self.assertIn("Publication requires --remote", result.stderr)

    def test_cli_keeps_key_and_output_out_of_media(self):
        import subprocess
        import sys
        for key, dest in [("sources/key", "backup"), ("key", "exports/output")]:
            result = subprocess.run([sys.executable, str(daily.HERE / "daily.py"),
                                     "--local-media", str(self.path), "--dest", str(self.path / dest),
                                     "--key-file", str(self.path / key)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)
            self.assertIn("outside source files", result.stderr)

    def test_database_rehearsal(self):
        source = self.path / "media"
        for name in ("sources/current", "sources/old", "exports/report"):
            p = source / name
            p.parent.mkdir(exist_ok=True, parents=True)
            p.write_bytes(b"example")
        dest = self.path / "backup"
        with daily.scratch_database() as env, patch.dict(os.environ, env, clear=True):
            daily.run("psql", "-X", "-v", "ON_ERROR_STOP=1", "-c", """
                CREATE TABLE plans_material(source text);
                CREATE TABLE plans_export(result text, snapshot jsonb);
                CREATE TABLE django_migrations(id serial, app text, name text);
                INSERT INTO plans_material VALUES ('sources/current');
                INSERT INTO plans_export VALUES ('exports/report', '{"paths":{"unit":"sources/old"}}');
                INSERT INTO django_migrations(app,name) VALUES ('plans','0040_student_details');
            """)
            info = daily.create(dest, self.key, source)
            self.assertEqual(info["objects"], 3)
            self.assertFalse(info["published"])
            extracted = self.path / "restore"
            result = daily.verify(dest / info["archive"], self.path, self.key, extracted)
            manifest = json.loads((extracted / "manifest.json").read_text())
            self.assertEqual(len(manifest["objects"]), 3)
            self.assertEqual((extracted / manifest["objects"]["sources/old"]["sha256"]).read_bytes(),
                             b"example")
            self.assertTrue((extracted / "database.dump").stat().st_size)
            self.assertEqual(result["migration"], "0040_student_details")
            (source / "sources/old").unlink()
            with self.assertRaisesRegex(ValueError, "Missing database references"):
                daily.create(dest, self.key, source)
            self.assertEqual(list(dest.glob("*.aes")), [dest / info["archive"]])
