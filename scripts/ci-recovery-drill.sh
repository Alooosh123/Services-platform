#!/usr/bin/env bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${NODE_ENV:-} == test ]]
[[ "$DATABASE_URL" == 'postgresql://postgres:ci-only-postgres-password@localhost:5432/services_platform_smoke?schema=public' ]]
export PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=ci-only-postgres-password
export BACKUP_DIR BACKUP_ENCRYPTION_KEY
BACKUP_DIR=$(mktemp -d)
trap 'rm -rf -- "$BACKUP_DIR"' EXIT
BACKUP_ENCRYPTION_KEY=$(openssl rand -hex 32)
# Use the same major version as the ephemeral PostgreSQL service.
export PATH="/usr/lib/postgresql/16/bin:$PATH"
pg_dump --version | grep -F "PostgreSQL) 16."
pg_restore --version | grep -F "PostgreSQL) 16."
target=services_platform_restore_test
createdb "$target"
export RESTORE_DATABASE_URL="${DATABASE_URL/services_platform_smoke/$target}"
marker=$(openssl rand -hex 16)
psql -X -v ON_ERROR_STOP=1 -d services_platform_smoke -c "CREATE TABLE ci_recovery_marker AS SELECT '$marker' AS token"
npm run db:backup
archives=("$BACKUP_DIR"/*.dump)
[[ ${#archives[@]} == 1 && -s "${archives[0]}" ]]
restore() {
  npm run db:restore -- --file "${archives[0]}" --confirm-restore
}
if BACKUP_ENCRYPTION_KEY=$(openssl rand -hex 32) restore >"$BACKUP_DIR/rejection.log" 2>&1; then
  echo "Unexpected success with wrong key" >&2
  exit 1
fi
grep -q 'decryption/authentication failed' "$BACKUP_DIR/rejection.log" || { cat "$BACKUP_DIR/rejection.log"; exit 1; }
start=$SECONDS
restore
[[ "$(psql -XAt -d "$target" -c 'SELECT token FROM ci_recovery_marker')" == "$marker" ]]
echo "Restore and marker check took $((SECONDS-start)) seconds on CI data"
diagnose() {
  DATABASE_URL="$RESTORE_DATABASE_URL" DIRECT_URL="$RESTORE_DATABASE_URL" node_modules/.bin/ts-node --project scripts/tsconfig.json scripts/rollback.ts
}
diagnose
createdb services_ledger_test
export RESTORE_DATABASE_URL="${DATABASE_URL/services_platform_smoke/services_ledger_test}"
psql -X -v ON_ERROR_STOP=1 -d services_ledger_test <<'SQL'
CREATE TABLE ledger_entries ("transactionId" text, currency text, "debitAmount" numeric(18,4), "creditAmount" numeric(18,4));
INSERT INTO ledger_entries VALUES ('a','YER',10,0),('a','YER',0,10);
SQL
diagnose
psql -X -v ON_ERROR_STOP=1 -d services_ledger_test <<'SQL'
INSERT INTO ledger_entries VALUES ('a','YER',0.0001,0),('b','YER',0,0.0001),
  ('c','USD',1,0),('c','YER',0,1);
SQL
if diagnose >"$BACKUP_DIR/ledger.log" 2>&1; then
  echo "Unexpected success for offsetting ledger errors" >&2
  exit 1
else
  [[ $? == 2 ]]
fi
grep -q 'unbalanced: 4$' "$BACKUP_DIR/ledger.log"
