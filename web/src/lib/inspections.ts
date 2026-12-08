import type { TagColor } from "@prisma/client";
import { prisma } from "./db";

const DAY = 86_400_000;

export async function applyInspection(id: string, p: { form: string; checklist: object; result: TagColor; notes: string; signedAt: string; deviceId: string | null }, inspectorId: string, offline = false) {
  const signedAt = new Date(p.signedAt);
  await prisma.inspection.create({ data: { scaffoldId: id, inspectorId, form: p.form, checklist: p.checklist, result: p.result, notes: p.notes, signedAt, deviceId: p.deviceId, offline } });
  const ok = p.result !== "RED";
  await prisma.scaffold.update({
    where: { id },
    data: {
      tagColor: p.result,
      status: ok ? "ACTIVE" : "INSPECTION_PENDING",
      inUse: ok,
      tagIssuedAt: ok ? signedAt : null,
      tagExpiresAt: ok ? new Date(signedAt.getTime() + 14 * DAY) : null,
      inspectionDue: false,
      inspectionReason: null,
    },
  });
}

