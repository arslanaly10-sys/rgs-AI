// Day boundaries (crews, permits, reader logs, dashboards) are Saudi local days.
process.env.TZ ??= "Asia/Riyadh";
import { PrismaClient } from "@prisma/client";

/** Append a query parameter unless the URL already sets it. */
function withParam(url: string, key: string, value: string): string {
  if (new RegExp(`[?&]${key}=`).test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${key}=${value}`;
}

// Serverless + a pooled Postgres URL (Neon "-pooler" host): tell Prisma it is behind PgBouncer and keep one
// connection per function instance. DB_SCHEMA puts every table in its own Postgres schema, so the demo can share
// a database with another app without ever reading or changing that app's tables. Local URLs are used unchanged.
export function runtimeDbUrl(url = process.env.DATABASE_URL ?? "", schema = process.env.DB_SCHEMA ?? ""): string | undefined {
  if (!url) return undefined;
  let out = url;
  if (schema) out = withParam(out, "schema", schema);
  if (/-pooler\./.test(out)) out = withParam(withParam(out, "pgbouncer", "true"), "connection_limit", "1");
  return out;
}

const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient({ datasourceUrl: runtimeDbUrl() });
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
