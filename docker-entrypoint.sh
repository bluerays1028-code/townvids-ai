#!/usr/bin/env bash
set -e

mkdir -p "${STORAGE_DIR:-/app/storage}"

# Create or update the database tables, then make sure the owner account and plans exist.
npx prisma db push --skip-generate
npx tsx scripts/seed.ts

# The web server and the render worker share this container, the database and the disk.
npm start &
WEB_PID=$!
npm run worker &
WORKER_PID=$!

stop() {
  kill "$WEB_PID" "$WORKER_PID" 2>/dev/null || true
}
trap stop TERM INT

wait -n "$WEB_PID" "$WORKER_PID"
STATUS=$?
stop
exit "$STATUS"
