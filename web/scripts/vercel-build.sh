#!/usr/bin/env bash
# Vercel build: schema changes and the first-time seed use the direct (unpooled) Neon URL when the integration
# provides one; the app itself runs on the pooled DATABASE_URL.
set -euo pipefail
if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set. Connect a Neon database to this project (Vercel → Storage) and redeploy." >&2
  exit 1
fi
DIRECT="${DATABASE_URL_UNPOOLED:-${POSTGRES_URL_NON_POOLING:-$DATABASE_URL}}"
# All demo tables live in their own Postgres schema (DB_SCHEMA, default rgs_portal), so a database that already
# holds another app's tables in "public" is never touched. db push is run WITHOUT --accept-data-loss on purpose:
# if it would ever drop data, the build stops instead.
SCHEMA="${DB_SCHEMA:-rgs_portal}"
case "$DIRECT" in *schema=*) ;; *\?*) DIRECT="$DIRECT&schema=$SCHEMA" ;; *) DIRECT="$DIRECT?schema=$SCHEMA" ;; esac
echo "Using Postgres schema: $SCHEMA"
npx prisma generate
DATABASE_URL="$DIRECT" npx prisma db push --skip-generate
DATABASE_URL="$DIRECT" npx tsx prisma/seed-if-empty.ts
npx next build
