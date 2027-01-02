#!/usr/bin/env python3
"""Daily encrypted PostgreSQL and media snapshot with optional GCS publication."""
import argparse
from contextlib import contextmanager
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import secrets
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_STORED
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
LOCAL = ZoneInfo("Asia/Ho_Chi_Minh")
PREFIXES = ("sources/", "exports/")
REFERENCE_SQL = """
SELECT source FROM plans_material
UNION SELECT result FROM plans_export WHERE result <> ''
UNION SELECT p.value FROM plans_export e,
    LATERAL jsonb_each_text(e.snapshot -> 'paths') p
"""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def run(*args, env=None, output=None, data=None, timeout=900):
    # Never forward tool diagnostics (they can include a DSN or an object key).
    result = subprocess.run(args, env=env, stdout=output or subprocess.PIPE,
                            stderr=subprocess.PIPE, input=data, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"{Path(args[0]).name} failed ({result.returncode})")
    return result.stdout


def cloud_objects(bucket, directory):
    def cli(action, *args, output=None):
        return run("cloudflare", "r2", "objects", action, *args, "--bucket-name", bucket,
                   env={k: os.environ[k] for k in ("PATH", "HOME", "CLOUDFLARE_ACCOUNT_ID",
                                                   "CLOUDFLARE_API_TOKEN") if k in os.environ},
                   output=output, timeout=180)

    for prefix in PREFIXES:
        cursor = ""
        while True:
            page = json.loads(cli("list", "--prefix", prefix, "--per-page", "100",
                                  *(["--start-after", cursor] if cursor else [])))
            require(isinstance(page, list), "Invalid R2 page")
            if not page:
                break
            for item in page:
                key = item["key"]
                require(key.startswith(prefix) and key > cursor, "Invalid R2 order")
                cursor = key
                path = directory / "object"
                with path.open("wb") as stream:
                    cli("get", key, output=stream)
                require(path.stat().st_size == int(item["size"]), "Short R2 download")
                etag = item.get("etag", "").strip('"')
                if re.fullmatch("[a-f0-9]{32}", etag):
                    with path.open("rb") as stream:
                        require(hashlib.file_digest(stream, "md5").hexdigest() == etag, "R2 mismatch")
                elif re.fullmatch(r"[a-f0-9]{32}-[1-9]\d*", etag):
                    # A multipart ETag is not the MD5 of the object. Compare
                    # a second read before committing a snapshot.
                    with tempfile.TemporaryFile(dir=directory) as second:
                        cli("get", key, output=second)
                        second.seek(0)
                        require(hashlib.file_digest(second, "sha256").hexdigest() == digest(path),
                                "Inconsistent multipart download")
                else:
                    raise ValueError("R2 checksum unavailable")
                yield key, path, item.get("last_modified", item.get("uploaded"))


def local_objects(root):
    for prefix in PREFIXES:
        directory = root / prefix
        require(not directory.is_symlink(), "Unexpected symlink")
        for path in sorted(directory.rglob("*")):
            require(not path.is_symlink(), "Unexpected symlink")
            if path.is_file():
                yield path.relative_to(root).as_posix(), path, path.stat().st_mtime


def dump(target, remote):
    env = {k: os.environ[k] for k in ("PGHOST", "PGUSER", "PGDATABASE")}
    if remote:
        require(re.fullmatch(r"[a-z0-9.-]+\.neon\.tech", env["PGHOST"]) and "-pooler." not in env["PGHOST"],
                "Use the direct Neon endpoint")
        env.update(PGSSLMODE="verify-full", PGSSLROOTCERT=os.getenv("PGSSLROOTCERT", "system"))
    else:
        require(Path(env["PGHOST"]).is_absolute() and "," not in env["PGHOST"],
                "Local mode requires one Unix socket")
    require(re.fullmatch(r"[a-zA-Z0-9_-]+", env["PGDATABASE"]), "Invalid database")
    for key in ("PATH", "HOME", "PGPORT", "PGPASSWORD", "PGPASSFILE"):
        if key in os.environ:
            env[key] = os.environ[key]
    env["PGCONNECT_TIMEOUT"] = "15"
    run("pg_dump", "--no-password", "--no-owner", "--no-acl", "--schema=public",
        "-Fc", "-f", target, env=env)


@contextmanager
def scratch_database():
    # Never connect pg_restore to the source. The temporary server accepts
    # only Unix socket connections in a directory accessible to this process.
    with tempfile.TemporaryDirectory(dir=Path.cwd(), prefix=".drill-") as folder:
        require(re.fullmatch(r"[/a-zA-Z0-9._-]+", folder) and len(os.fsencode(folder)) < 90,
                "Use a short directory without spaces for restore drills")
        env = dict(PATH=os.environ["PATH"], HOME=folder, PGHOST=folder,
                   PGPORT="55439", PGUSER="drill", PGDATABASE="postgres", LC_ALL="C")
        cluster = Path(folder) / "db"
        run("initdb", "--no-locale", "-E", "UTF8", "-U", "drill", "-A", "trust",
            "-D", cluster, env=env)
        run("pg_ctl", "-D", cluster, "-l", Path(folder) / "server.log",
            "-o", "-c listen_addresses='' -c unix_socket_directories='" + folder + "'",
            "-w", "start", env=env)
        try:
            yield env
        finally:
            run("pg_ctl", "-D", cluster, "-m", "fast", "-w", "stop", env=env)


def check_database(dump_file, keys):
    with scratch_database() as env:
        # A schema-filtered pg_dump contains CREATE SCHEMA public. Clean only
        # inside the freshly initialized, disposable cluster.
        run("pg_restore", "--clean", "--if-exists", "--exit-on-error", "--single-transaction", "--no-owner",
            "--no-acl", "-d", "postgres", dump_file, env=env)

        def query(sql):
            return run("psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql, env=env).decode().strip()

        require(query("SELECT inet_server_addr() IS NULL") == "t", "Expected a local restore")
        missing = set(json.loads(query("SELECT coalesce(json_agg(ref), '[]') FROM (" +
                                       REFERENCE_SQL + ") f(ref)"))) - keys
        require(not missing, "Missing database references")
        migration = query("SELECT name FROM django_migrations WHERE app='plans' ORDER BY id DESC LIMIT 1")
        require(migration, "No application migrations")
        return migration


def crypt(action, source, target, key):
    run("node", HERE / "archive.mjs", action, source, target, data=key,
        env={"PATH": os.environ["PATH"], "NODE_DISABLE_COMPILE_CACHE": "1"})


def build(folder, objects, stamp, key, remote):
    database = folder / "database.dump"
    dump(database, remote)
    manifest = {"format": 1, "created": stamp.isoformat(), "database": digest(database), "objects": {}}
    stored = set()
    with ZipFile(folder / "snapshot.zip", "x", ZIP_STORED) as z:
        z.write(database, "database.dump")
        for name, path, modified in objects:
            checksum = digest(path)
            manifest["objects"][name] = {"sha256": checksum, "size": path.stat().st_size,
                                         "modified": modified}
            # Never use a remote object name as a local file path.
            if checksum not in stored:
                z.write(path, "objects/" + checksum)
                stored.add(checksum)
        z.writestr("manifest.json", json.dumps(manifest))
    crypt("seal", folder / "snapshot.zip", folder / "snapshot.aes", key)
    database.unlink()
    (folder / "snapshot.zip").unlink()


def verify(source, folder, key, extract=None):
    plain = folder / "verify.zip"
    crypt("open", source, plain, key)
    with ZipFile(plain) as z:
        manifest = json.loads(z.read("manifest.json"))
        require(manifest["format"] == 1, "Unsupported backup format")
        for name, info in manifest["objects"].items():
            require(name.startswith(PREFIXES), "Unexpected object prefix")
            entry = z.getinfo("objects/" + info["sha256"])
            with z.open(entry) as stream:
                require(entry.file_size == info["size"] and
                        hashlib.file_digest(stream, "sha256").hexdigest() == info["sha256"],
                        "Invalid object")
        db = folder / "verify.dump"
        with z.open("database.dump") as src, db.open("xb") as dest:
            shutil.copyfileobj(src, dest)
        require(digest(db) == manifest["database"], "Invalid dump")
        migration = check_database(db, set(manifest["objects"]))
        if extract is not None:
            # A new private destination, with an authenticated map of names to blobs.
            # Never extract an archive path supplied by an object owner.
            extract.mkdir(mode=0o700)
            shutil.copyfile(db, extract / "database.dump")
            for checksum in {o["sha256"] for o in manifest["objects"].values()}:
                require(re.fullmatch("[0-9a-f]{64}", checksum), "Invalid digest")
                with z.open("objects/" + checksum) as src, (extract / checksum).open("xb") as target:
                    shutil.copyfileobj(src, target)
            (extract / "manifest.json").write_text(json.dumps(manifest))
    return {"migration": migration, "objects": len(manifest["objects"]), "created": manifest["created"]}


def publish(path, bucket):
    require(re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket), "Invalid backup bucket")
    uri = f"gs://{bucket}/lenlop/{path.name}"
    env = {k: os.environ[k] for k in ("PATH", "HOME", "CLOUDSDK_CONFIG") if k in os.environ}
    run("gcloud", "storage", "cp", "--if-generation-match=0", path, uri, env=env)
    # Only report success after checking the bytes retrieved from the destination.
    with tempfile.TemporaryFile(dir=path.parent) as retrieved:
        run("gcloud", "storage", "cat", uri, env=env, output=retrieved)
        retrieved.seek(0)
        require(hashlib.file_digest(retrieved, "sha256").hexdigest() == digest(path),
                "Remote checksum mismatch")


def create(dest, key, media=None, publish_bucket=None):
    dest.mkdir(mode=0o700, parents=True, exist_ok=True)
    stamp = dt.datetime.now(LOCAL)
    require(not dest.is_symlink() and not (dest.stat().st_mode & 0o077), "Private backup folder required")
    with (dest / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(dir=dest) as tmp:
            folder = Path(tmp)
            if media is not None:
                require(media.is_dir(), "Missing media folder")
                objects = local_objects(media)
            else:
                objects = cloud_objects(os.environ["R2_BUCKET"], folder)
            build(folder, objects, stamp, key, media is None)
            info = verify(folder / "snapshot.aes", folder, key)
            name = stamp.strftime("lenlop-%Y%m%d-%H%M%S-") + secrets.token_hex(8) + ".aes"
            path = dest / name
            os.replace(folder / "snapshot.aes", path)
            if publish_bucket:
                publish(path, publish_bucket)
            return dict(info, archive=name, published=bool(publish_bucket))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key-file", required=True, type=Path)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--local-media", type=Path, help="Use local PostgreSQL and synthetic files")
    modes.add_argument("--remote", action="store_true", help="Read Neon and R2")
    modes.add_argument("--verify", type=Path, help="Rehearse restore on isolated PostgreSQL")
    parser.add_argument("--extract", type=Path, help="Write verified plaintext into a NEW private directory")
    parser.add_argument("--dest", type=Path, default=Path("backups/daily"))
    parser.add_argument("--publish-bucket", help="Explicitly copy verified archive to Cloud Storage")
    args = parser.parse_args()
    if args.extract and not args.verify:
        parser.error("Extraction requires --verify")
    if args.publish_bucket and not args.remote:
        parser.error("Publication requires --remote")
    os.umask(0o077)
    if args.key_file.resolve().is_relative_to(args.dest.resolve()):
        parser.error("Keep the key outside the backup destination")
    if args.local_media:
        for prefix in PREFIXES:
            source = (args.local_media / prefix).resolve()
            if any(p.resolve().is_relative_to(source) for p in (args.key_file, args.dest)):
                parser.error("Keep the key and backup destination outside source files")
    if not args.remote and args.key_file.stat().st_mode & 0o077:
        parser.error("Restrict local key permissions to the owner")
    key = args.key_file.read_bytes()
    require(len(key) == 32, "Expected a binary 32-byte key")
    if args.verify:
        with tempfile.TemporaryDirectory() as tmp:
            result = verify(args.verify, Path(tmp), key, args.extract)
        event = "restore_verified"
    else:
        result = create(args.dest, key, args.local_media, args.publish_bucket)
        event = "backup_verified"
    print(json.dumps({"event": event, "severity": "INFO", **result}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Object identifiers, filenames and credentials must not be logged.
        print(json.dumps({"event": "backup_failed", "severity": "ERROR",
                          "reason": type(exc).__name__}), flush=True)
        raise SystemExit(1)
