# Backup and restore runbook

This runbook applies to the production MVP using Cloud Run, Neon PostgreSQL, Cloudflare R2, and Google Secret Manager. It is an operational procedure, not a substitute for provider documentation.

## Backup policy

- **PostgreSQL:** daily logical dump, retained for 30 days, encrypted at rest and stored outside Neon.
- **R2 objects:** daily inventory and copy of `sources/` and `exports/` to an independent private bucket or encrypted archive. Keep object keys, checksums, sizes, and timestamps.
- **Secrets:** keep recovery material in the organization password manager. Never put credentials, dumps, or R2 keys in GitHub, logs, or chat.
- **Verification:** weekly restore a recent dump and a sample of objects into an isolated account. Record the date, commit, schema version, row counts, object checksums, and operator.

## Before a backup

Confirm the service, database, bucket, and project from the deployment configuration. Check available storage and billing alerts. Use a temporary directory with mode `0700`, and ensure the dump is encrypted before leaving the machine.

## PostgreSQL backup

Use the Neon direct connection string with TLS and a role permitted to read the application database. Example:

```sh
umask 077
pg_dump "$DATABASE_URL" --format=custom --file="backup-$(date -u +%Y%m%dT%H%M%SZ).dump"
sha256sum backup-*.dump > backup-*.sha256
```

Upload the encrypted dump and checksum to the independent backup location. Do not use a pooler endpoint for `pg_dump` unless Neon explicitly supports it.

## R2 backup

List objects with the S3-compatible endpoint, copy each object to the independent private destination, and verify its checksum and size. Preserve the object key exactly. A successful database dump without the referenced source and result objects is incomplete.

## Restore procedure

1. Declare an incident and stop writes by restricting Cloud Run traffic or placing the application in maintenance mode.
2. Create a new isolated Neon database and private R2 bucket. Do not overwrite the original during the first restore.
3. Restore PostgreSQL with `pg_restore --clean --if-exists` only into the new database. Run migrations and compare schema version and row counts.
4. Restore R2 objects, then verify every `Material.source` and `Export.result` key referenced by the database exists and matches its recorded checksum where available.
5. Deploy a temporary Cloud Run revision using the restored database and bucket, with separate secrets and a restricted URL.
6. Test login, class ownership, material download, Word download, ZIP creation, and submission history with a test account.
7. Obtain operator approval, switch traffic, and monitor errors. Keep the original resources read-only until validation is complete.

## Recovery targets

The MVP target is an RPO of 24 hours and an RTO of 4 hours. Record actual results after each drill. If a backup is missing, corrupt, or cannot be decrypted, declare it unusable and investigate before relying on it.
