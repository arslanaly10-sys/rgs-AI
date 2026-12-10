"use server";
// Receives inspections signed on a phone with no signal. Each is graded again here (a critical failure is always
// red), sent once only, and never overrides an inspection signed after it: those go to Offline sync for a person
// to decide, as the simulated site queue already does.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { applyInspection } from "@/lib/inspections";
import { grade } from "@/lib/checklists";
import { checkQueued, type Queued, type SyncResult } from "@/lib/offline-queue";

export async function sendQueuedInspections(items: Queued[]): Promise<SyncResult[]> {
  const s = await requireSession();
  if (!Array.isArray(items)) return [];
  const sites = await visibleSiteIds(s);
  const out: SyncResult[] = [];
  for (const q of items.slice(0, 50)) {
    const id = typeof q?.clientId === "string" ? q.clientId : "?";
    const refuse = (en: string, ar: string) => out.push({ clientId: id, status: "REFUSED", en, ar });
    if (s.user.role !== "INSPECTOR") { refuse("Only a certified scaffold inspector can sign an inspection", "المفتش المعتمد وحده يوقّع الفحص"); continue; }
    const v = checkQueued(q, s.user.id);
    if (!v.ok) { refuse(v.en, v.ar); continue; }
    const sc = await prisma.scaffold.findUnique({ where: { id: q.scaffoldId } });
    if (!sc || !sites.includes(sc.siteId)) { refuse("Scaffold not found on your sites", "السقالة غير موجودة في مواقعك"); continue; }
    if (await prisma.offlineItem.findFirst({ where: { payload: { path: ["clientId"], equals: q.clientId } } })) { out.push({ clientId: id, status: "DUPLICATE", en: "Already received", ar: "استُلم من قبل" }); continue; }

    const g = grade(sc.type, (k) => q.fields[k], q.fields.result);
    const payload = { clientId: q.clientId, source: "PHONE", scaffoldId: sc.id, tagNo: sc.tagNo, form: g.form, checklist: g.answers, result: g.result, notes: String(q.fields.notes ?? "").slice(0, 1000), signedAt: v.signedAt.toISOString(), inspectorId: s.user.id, deviceId: s.deviceId };
    const newer = await prisma.inspection.findFirst({ where: { scaffoldId: sc.id, signedAt: { gt: v.signedAt } }, orderBy: { signedAt: "desc" } });
    if (newer) {
      await prisma.offlineItem.create({ data: { siteId: sc.siteId, kind: "INSPECTION", payload, conflict: true } });
      await audit(s, "PHONE_INSPECTION_CONFLICT", "Scaffold", sc.id, { clientId: q.clientId, signedAt: payload.signedAt, newer: newer.signedAt.toISOString() });
      out.push({ clientId: id, status: "CONFLICT", en: `${sc.tagNo}: someone inspected it after you; sent to Offline sync to decide`, ar: `${sc.tagNo}: فُحصت بعدك؛ أُرسلت إلى المزامنة للبت فيها` });
      continue;
    }
    await applyInspection(sc.id, payload, s.user.id, true);
    await prisma.offlineItem.create({ data: { siteId: sc.siteId, kind: "INSPECTION", payload, syncedAt: new Date() } });
    await audit(s, "PHONE_INSPECTION_SYNCED", "Scaffold", sc.id, { clientId: q.clientId, result: g.result, signedAt: payload.signedAt, forcedRed: g.failedCritical.length > 0 && q.fields.result !== "RED" });
    out.push({ clientId: id, status: "APPLIED", en: `${sc.tagNo}: ${g.result.toLowerCase()} tag recorded, signed ${v.signedAt.toISOString().slice(11, 16)} UTC`, ar: `${sc.tagNo}: سُجلت البطاقة` });
  }
  if (out.some((r) => r.status === "APPLIED" || r.status === "CONFLICT")) {
    await recomputeAlerts(prisma);
    revalidatePath("/scaffolds");
    revalidatePath("/admin/sync");
  }
  return out;
}
