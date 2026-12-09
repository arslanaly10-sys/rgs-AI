#!/usr/bin/env bash
# Vercel build: schema changes and the first-time seed use the direct (unpooled) Neon URL when the integration
# provides one; the app itself runs on the pooled DATABASE_URL.
set -euo pipefail
if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set. Connect a Neon database to this project (Vercel → Storage) and redeploy." >&2
  exit 1
fi
DIRECT="${DATABASE_URL_UNPOOLED:-${POSTGRES_URL_NON_POOLING:-$DATABASE_URL}}"
npx prisma generate
DATABASE_URL="$DIRECT" npx prisma db push --skip-generate
DATABASE_URL="$DIRECT" npx tsx prisma/seed-if-empty.ts
npx next build
