import { prisma } from "./db";
import type { Session } from "./session";

export async function audit(
  s: Session | null,
  action: string,
  entity: string,
  entityId: string,
  detail?: Record<string, unknown>,
  opts: { ai?: boolean } = {},
) {
  await prisma.auditLog.create({
    data: {
      userId: s?.user.id ?? null,
      userName: opts.ai ? `AI (on behalf of ${s?.user.name ?? "system"})` : s?.user.name ?? "System",
      badgeId: s?.user.badgeId ?? null,
      deviceId: s?.deviceId ?? null,
      tier: s?.tier ?? "COMMERCIAL",
      action,
      entity,
      entityId,
      detail: (detail ?? undefined) as object | undefined,
      ai: !!opts.ai,
    },
  });
}
