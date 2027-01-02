# Backup and restore runbook

This runbook applies to the production MVP using Cloud Run, Neon PostgreSQL, Cloudflare R2, and Google Secret Manager. It is an operational procedure, not a substitute for provider documentation.

For encrypted v1.8.3 archives, follow the [offline restore drill and activation checklist](OPERATIONS-1.8.3-VI.md). The daily job is pending validation and activation. Keep manual backups until the first independent restore succeeds.

## Proposed backup targets

These manual tools do not schedule backups or encrypt archives. Use an encrypted volume.

- **PostgreSQL:** daily logical dump, retained for 30 days, encrypted at rest and stored outside Neon.
- **R2 objects:** daily inventory and copy of `sources/` and `exports/` to an independent private bucket or encrypted archive. Keep object keys, checksums, sizes, and timestamps.
- **Secrets:** keep recovery material in the organization password manager. Never put credentials, dumps, or R2 keys in GitHub, logs, or chat.
- **Verification:** weekly restore a recent dump and a sample of objects into an isolated account. Record the date, commit, schema version, row counts, object checksums, and operator.

## Before a backup

Confirm the service, database, bucket, and project from the deployment configuration. Check available storage and billing alerts. Use a temporary directory with mode `0700`, and ensure the dump is encrypted before leaving the machine.

## PostgreSQL backup

Set PGHOST to the direct Neon endpoint, PGUSER to a read-only backup role, PGDATABASE to the database name and PGSSLROOTCERT to a trusted CA bundle. Use a protected password file. Run from the repository root.

```sh
deploy/backup-neon --dry-run
deploy/backup-neon --execute
deploy/restore-neon backups/postgres/<directory>
LOCAL_SOCKET=/tmp deploy/restore-neon backups/postgres/<directory> --execute
```

The third command verifies the checksum and archive index. The last restores a trusted dump into a fresh local database. Verify row counts and permissions separately. Store encrypted copies off-site.

## R2 backup

Authenticate the Cloudflare CLI and set R2_BUCKET. Run `deploy/backup-r2` for inventory only, then `deploy/backup-r2 --execute` to download objects to a new directory under backups/. Only use snapshots with a completed manifest.json. For each manifest entry, hash the file named by its SHA-256 digest, verify size, and upload it to the isolated bucket under the original key using `cloudflare r2 objects put`. Recheck each downloaded object after restore.

## Restore procedure

1. Declare an incident and stop writes by restricting Cloud Run traffic or placing the application in maintenance mode.
2. Create a new isolated Neon database and private R2 bucket. Do not overwrite the original during the first restore.
3. Restore PostgreSQL with `pg_restore --single-transaction --no-owner --no-acl --dbname=<new_database> database.dump` into the empty database. Reapply role grants. Run migrations and compare schema version and row counts.
4. Restore R2 objects, then verify every `Material.source` and `Export.result` key referenced by the database exists and matches its recorded checksum where available.
5. Deploy a temporary Cloud Run revision using the restored database and bucket, with separate secrets and a restricted URL.
6. Test login, class ownership, material download, Word download, ZIP creation, and submission history with a test account.
7. Obtain operator approval, switch traffic, and monitor errors. Keep the original resources read-only until validation is complete.

## Recovery targets

The MVP target is an RPO of 24 hours and an RTO of 4 hours. Record actual results after each drill. If a backup is missing, corrupt, or cannot be decrypted, declare it unusable and investigate before relying on it.
