// Day boundaries (crews, permits, reader logs, dashboards) are Saudi local days.
process.env.TZ ??= "Asia/Riyadh";
import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
