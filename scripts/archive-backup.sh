#!/usr/bin/env bash
# Use an encrypted, independently stored destination and read-only source credentials.
# RCLONE_SOURCE is a configured rclone remote plus bucket. PGSERVICE selects
# the Postgres service in ~/.pg_service.conf. Never pass a database URL in argv.
set -euo pipefail
umask 077
: "${RCLONE_SOURCE:?Choose a read-only rclone remote:bucket}"
: "${PGSERVICE:?Set a verified TLS libpq service}"
: "${ARCHIVE_ROOT:?Mount the independent encrypted archive first}"
[[ "$ARCHIVE_ROOT" = /* && -f "$ARCHIVE_ROOT/.revele-archive" ]] || { echo 'Archive volume missing'; exit 1; }
for cmd in pg_dump pg_restore rclone; do command -v "$cmd" >/dev/null; done
export PGSSLMODE=verify-full
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dir="$ARCHIVE_ROOT/$stamp"
mkdir "$dir"
# No sync/delete. A failed snapshot remains incomplete and never replaces an old dump.
pg_dump -Fc --no-owner --no-privileges --file="$dir/database.dump"
pg_restore --list "$dir/database.dump" >/dev/null
# R2 originals use UUID keys. Fail rather than overwriting any changed object.
rclone copy "$RCLONE_SOURCE" "$ARCHIVE_ROOT/objects" --immutable --exclude '/incoming/**' --log-level ERROR
rclone check "$RCLONE_SOURCE" "$ARCHIVE_ROOT/objects" --one-way --exclude '/incoming/**' --log-level ERROR
touch "$dir/COPY_COMPLETE"
echo 'Copied and checked. Verify a restore on an isolated system before relying on this backup.'
