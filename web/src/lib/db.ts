// Day boundaries (crews, permits, reader logs, dashboards) are Saudi local days.
process.env.TZ ??= "Asia/Riyadh";
import { PrismaClient } from "@prisma/client";

// Serverless + a pooled Postgres URL (Neon "-pooler" host): tell Prisma it is behind PgBouncer and keep one
// connection per function instance. Local and Docker URLs are used unchanged.
export function runtimeDbUrl(url = process.env.DATABASE_URL ?? ""): string | undefined {
  if (!url || !/-pooler\./.test(url) || /[?&]pgbouncer=/.test(url)) return url || undefined;
  return `${url}${url.includes("?") ? "&" : "?"}pgbouncer=true&connection_limit=1`;
}

const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient({ datasourceUrl: runtimeDbUrl() });
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
