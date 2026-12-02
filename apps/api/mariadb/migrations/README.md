# MariaDB 10.6 migrations

This directory is an independent migration history for the Verpex MariaDB runtime. Do not copy or rewrite files from `prisma/migrations`; that PostgreSQL history stays immutable.

The migration runner expects ordered files named `NNNN_description.sql`, rejects changed checksums, serializes migration runs with a database advisory lock, and refuses to create an empty MariaDB schema. It journals each migration as started before DDL and applied after success. If interrupted, it refuses automatic re-execution and requires inspection/repair because MariaDB DDL may auto-commit. Add a migration only with its MariaDB 10.6 integration evidence.

`0001_foundation.sql` and `0002_accounts.sql` begin the independent schema port from PostgreSQL migrations `0001_foundation` and `0002_accounts`. They include foundation/authentication/account/invitation/file/outbox tables and append-only/principal constraints. PostgreSQL RLS is not emulated here; the API must not use this schema until every service query has an explicit account-scope audit and MariaDB integration coverage. Later domain migrations are still missing, so the runner intentionally cannot initialize a complete application database yet.
