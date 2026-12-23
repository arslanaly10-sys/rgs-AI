"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { decideAccess, parseCredential, type Reason } from "@/lib/access";
import { activeMuster, insideNow } from "@/lib/access-db";

export type ScanResult = {
  granted: boolean;
  direction: "IN" | "OUT";
  credential: string;
  raw: string;
  reasons: Reason[];
  warnings: Reason[];
  worker: { name: string; nameAr: string; empNo: string; trade: string; initials: string } | null;
  occupancy: number;
  max: number;
  at: string;
};

const READER_ROLES = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "CLIENT_INSPECTOR", "CLIENT_ADMIN"];

/** A badge or a biometric match was presented at a zone reader (RFID tap, barcode, QR, face or fingerprint). */
export async function scanAtReader(zoneId: string, direction: "IN" | "OUT", raw: string): Promise<ScanResult> {
  const s = await requireSession();
  if (!READER_ROLES.includes(s.user.role)) throw new Error("Not allowed to operate a reader");
  const zone = await prisma.zone.findUniqueOrThrow({ where: { id: zoneId }, include: { site: true } });
  if (!(await visibleSiteIds(s)).includes(zone.siteId)) throw new Error("Not your site");
  const cred = parseCredential(raw);
  const worker = cred.key
    ? await prisma.worker.findFirst({ where: cred.kind === "RFID" ? { rfidUid: cred.key } : { empNo: cred.key }, include: { certifications: true } })
    : null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const inside = (await insideNow(prisma, [zoneId])).get(zoneId) ?? [];
  const onCrew = worker ? !!(await prisma.crewAssignment.findFirst({ where: { workerId: worker.id, siteId: zone.siteId, date: today } })) : false;
  const permits = await prisma.permit.findMany({ where: { zoneId, status: { in: ["ISSUED", "SUSPENDED"] } } });
  const muster = await activeMuster(prisma, zone.siteId);
  const d0 = decideAccess({ worker, zone, onCrewToday: onCrew, inside: !!worker && inside.some((x) => x.workerId === worker.id), occupancy: inside.length, permits, musterActive: !!muster, direction });
  // a face or fingerprint match only counts for someone enrolled (opted in under PDPL)
  const bio = cred.kind === "FACE" || cred.kind === "FINGERPRINT";
  const d = bio && worker && !worker.biometricOptIn
    ? { ...d0, granted: false, reasons: [{ code: "NOT_ENROLLED", en: "Not enrolled for face or fingerprint: use the badge", ar: "غير مسجل لبصمة الوجه أو الإصبع: استخدم البطاقة" }, ...d0.reasons] }
    : d0;
  await prisma.accessEvent.create({
    data: { zoneId, workerId: worker?.id ?? null, credential: cred.kind, raw: raw.slice(0, 80), direction, result: d.granted ? "GRANTED" : "DENIED", reasons: d.reasons.map((r) => r.en), deviceId: zone.readerId },
  });
  if (!d.granted) {
    const recent = await prisma.accessEvent.count({ where: { zoneId, result: "DENIED", at: { gte: new Date(Date.now() - 15 * 60000) } } });
    if (recent >= 3 || d.reasons.some((r) => r.code === "UNKNOWN_CARD")) {
      await prisma.alert.create({ data: { severity: "WARNING", kind: "ACCESS", title: `Access denied at ${zone.code}`, titleAr: `رفض دخول في ${zone.code}`, body: `${worker ? worker.empNo : "Unregistered card"}: ${d.reasons.map((r) => r.en).join("; ")}`, bodyAr: `${worker ? worker.empNo : "بطاقة غير مسجلة"}: ${d.reasons.map((r) => r.ar).join("؛ ")}`, siteId: zone.siteId, workerId: worker?.id ?? null, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "CLIENT_INSPECTOR"] } });
    }
  }
  await audit(s, d.granted ? `ACCESS_${direction}` : "ACCESS_DENIED", "Zone", zone.code, { worker: worker?.empNo ?? null, credential: cred.kind, reasons: d.reasons.map((r) => r.code) });
  const occ = d.granted ? inside.length + (direction === "IN" ? 1 : inside.some((x) => x.workerId === worker?.id) ? -1 : 0) : inside.length;
  revalidatePath("/access");
  return {
    granted: d.granted, direction, credential: cred.kind, raw, reasons: d.reasons, warnings: d.warnings, occupancy: occ, max: zone.maxOccupancy, at: new Date().toISOString(),
    worker: worker ? { name: worker.name, nameAr: worker.nameAr, empNo: worker.empNo, trade: worker.trade, initials: worker.name.split(" ").map((x) => x[0]).slice(0, 2).join("") } : null,
  };
}

export async function startMuster(siteId: string, form: FormData) {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR", "CLIENT_INSPECTOR", "CLIENT_ADMIN"].includes(s.user.role)) throw new Error("Not allowed");
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
  if (await activeMuster(prisma, siteId)) return;
  const reason = String(form.get("reason") ?? "").slice(0, 200) || "Emergency muster (drill)";
  const m = await prisma.muster.create({ data: { siteId, startedBy: s.user.name, reason } });
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  await prisma.alert.create({ data: { severity: "CRITICAL", kind: "MUSTER", title: `MUSTER at ${site.code}`, titleAr: `تجمع طوارئ في ${site.code}`, body: `${reason}. Restricted-zone entry closed until the muster ends.`, siteId, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR", "HR", "CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"] } });
  await prisma.outboxMessage.create({ data: { channel: "SMS", to: `${site.code} all crews`, subject: "MUSTER", body: `${reason}. Go to your muster point now.` } });
  await audit(s, "MUSTER_STARTED", "Site", siteId, { musterId: m.id, reason });
  revalidatePath("/access");
}

export async function accountFor(musterId: string, workerId: string) {
  const s = await requireSession();
  const m = await prisma.muster.findUniqueOrThrow({ where: { id: musterId } });
  if (!(await visibleSiteIds(s)).includes(m.siteId)) throw new Error("Not your site");
  if (m.endedAt || m.accountedIds.includes(workerId)) return;
  await prisma.muster.update({ where: { id: musterId }, data: { accountedIds: { push: workerId } } });
  revalidatePath("/access");
}

export async function endMuster(musterId: string) {
  const s = await requireSession();
  const m = await prisma.muster.findUniqueOrThrow({ where: { id: musterId } });
  if (!(await visibleSiteIds(s)).includes(m.siteId)) throw new Error("Not your site");
  await prisma.muster.update({ where: { id: musterId }, data: { endedAt: new Date() } });
  await prisma.alert.updateMany({ where: { kind: "MUSTER", siteId: m.siteId, resolved: false }, data: { resolved: true } });
  await audit(s, "MUSTER_ENDED", "Site", m.siteId, { accounted: m.accountedIds.length });
  revalidatePath("/access");
}
