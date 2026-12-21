#!/bin/sh
set -e

echo "[Basilur WMS API] Ensuring database directory exists..."
mkdir -p /data

echo "[Basilur WMS API] Syncing Prisma schema..."
./node_modules/.bin/prisma db push --skip-generate

echo "[Basilur WMS API] Running idempotent seed..."
node dist/db/seed.js

echo "[Basilur WMS API] Starting server..."
exec node dist/server.js
