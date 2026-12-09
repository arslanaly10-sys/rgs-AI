import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import type { Session } from "./session";
import { auditHash, type AuditFields } from "./security";

type Entry = Omit<AuditFields, "at"> & { at?: Date };

/**
 * Append one entry to the tamper-evident audit log. Entries are hash-chained (each stores the
 * previous entry's hash), serialised with a Postgres advisory lock so concurrent writers can't fork the chain.
 */
export async function appendAudit(e: Entry, db: PrismaClient = prisma) {
  const detail = e.detail === undefined || e.detail === null ? null : JSON.parse(JSON.stringify(e.detail)); // what JSONB will store
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(424242)`;
    const last = await tx.auditLog.findFirst({ where: { hash: { not: null } }, orderBy: [{ at: "desc" }, { id: "desc" }], select: { hash: true, at: true } });
    // keep the chain monotonic even if a clock steps backwards
    const at = new Date(Math.max(e.at?.getTime() ?? Date.now(), (last?.at.getTime() ?? 0) + 1));
    const fields: AuditFields = { ...e, at, detail };
    const hash = auditHash(last?.hash ?? null, fields);
    await tx.auditLog.create({
      data: {
        at, userId: e.userId ?? null, userName: e.userName, badgeId: e.badgeId ?? null, deviceId: e.deviceId ?? null,
        tier: e.tier as "COMMERCIAL" | "RESTRICTED", action: e.action, entity: e.entity, entityId: e.entityId,
        detail: (detail ?? undefined) as Prisma.InputJsonValue | undefined, ai: !!e.ai, prevHash: last?.hash ?? null, hash,
      },
    });
  });
}

export async function audit(
  s: Session | null,
  action: string,
  entity: string,
  entityId: string,
  detail?: Record<string, unknown>,
  opts: { ai?: boolean } = {},
) {
  await appendAudit({
    userId: s?.user.id ?? null,
    userName: opts.ai ? `AI (on behalf of ${s?.user.name ?? "system"})` : s?.user.name ?? "System",
    badgeId: s?.user.badgeId ?? null,
    deviceId: s?.deviceId ?? null,
    tier: s?.tier ?? "COMMERCIAL",
    action, entity, entityId, detail, ai: !!opts.ai,
  });
}

/** Rebuild the chain over existing rows in time order (used once after seeding). */
export async function rechainAudit(db: PrismaClient = prisma) {
  const rows = await db.auditLog.findMany({ orderBy: [{ at: "asc" }, { id: "asc" }] });
  let prev: string | null = null;
  for (const r of rows) {
    const hash = auditHash(prev, r);
    await db.auditLog.update({ where: { id: r.id }, data: { prevHash: prev, hash } });
    prev = hash;
  }
}
