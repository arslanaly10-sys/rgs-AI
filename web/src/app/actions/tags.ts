"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { appendScans } from "@/lib/ledger";
import { parseTag, demoEpc } from "@/lib/tags";
import { askJson, aiErrorMessage, obj, str, routeFor } from "@/lib/ai";

export type TagView = {
  id: string; tagNo: string; epc: string; service: string; status: string; item: string; itemAr: string; detail: string; site: string; siteId: string; zone: string | null; restricted: boolean;
  scaffold?: { id: string; tagColor: string; tagExpiresAt: string | null; status: string; heightM: number; loadClass: string; lastInspection: string | null; inspectionDue: boolean };
  pkg?: { id: string; number: string; title: string; status: string; pct: number; unit: string; holds: number; pendingTests: number };
  permit?: { number: string; status: string } | null;
  scans: { at: string; method: string; userName: string; purpose: string }[];
};
export type ScanResult = { ok: boolean; result: "FOUND" | "UNKNOWN" | "BLOCKED"; message: string; method: string; key: string; tag?: TagView };

const CAMERA = ["QR", "OCR"]; // camera-based reads

async function view(tagId: string): Promise<TagView> {
  const t = await prisma.assetTag.findUniqueOrThrow({ where: { id: tagId }, include: { site: true, scans: { orderBy: { at: "desc" }, take: 6 } } });
  const zone = t.zoneId ? await prisma.zone.findUnique({ where: { id: t.zoneId } }) : null;
  const v: TagView = {
    id: t.id, tagNo: t.tagNo, epc: t.epc, service: t.service, status: t.status, item: t.item, itemAr: t.itemAr, detail: t.detail, site: t.site.code, siteId: t.siteId,
    zone: zone ? `${zone.code}, ${zone.name}` : null, restricted: !!zone && zone.level !== "GENERAL",
    scans: t.scans.map((x) => ({ at: x.at.toISOString(), method: x.method, userName: x.userName, purpose: x.purpose })),
  };
  if (t.scaffoldId) {
    const sc = await prisma.scaffold.findUnique({ where: { id: t.scaffoldId }, include: { inspections: { orderBy: { signedAt: "desc" }, take: 1 } } });
    if (sc) v.scaffold = { id: sc.id, tagColor: sc.tagColor, tagExpiresAt: sc.tagExpiresAt?.toISOString() ?? null, status: sc.status, heightM: sc.heightM, loadClass: sc.loadClass, lastInspection: sc.inspections[0]?.signedAt.toISOString() ?? null, inspectionDue: sc.inspectionDue };
    const p = await prisma.permit.findFirst({ where: { scaffoldId: t.scaffoldId, status: { in: ["ISSUED", "SUSPENDED"] } } });
    v.permit = p ? { number: p.number, status: p.status } : null;
  }
  if (t.packageId) {
    const p = await prisma.workPackage.findUnique({ where: { id: t.packageId }, include: { tests: true } });
    if (p) v.pkg = { id: p.id, number: p.number, title: p.title, status: p.status, pct: Math.round((Math.min(p.doneQty, p.plannedQty) / p.plannedQty) * 100), unit: p.unit, holds: p.tests.filter((x) => x.result === "FAIL").length, pendingTests: p.tests.filter((x) => x.result === "PENDING").length };
    const pm = await prisma.permit.findFirst({ where: { packageId: t.packageId, status: { in: ["ISSUED", "SUSPENDED"] } } });
    v.permit = pm ? { number: pm.number, status: pm.status } : null;
  }
  return v;
}

/** Resolve any read (RFID EPC / NFC UID / Code 128 / QR / OCR text) to a tag, log it, apply restricted-site rules. */
export async function scanTag(raw: string, method: string, purpose = "LOOKUP", note = ""): Promise<ScanResult> {
  const s = await requireSession();
  const p = parseTag(raw, method === "OCR" ? "OCR" : method === "RFID" || method === "NFC" ? (method as "RFID" | "NFC") : undefined);
  const m = ["RFID", "NFC", "BARCODE", "QR", "OCR", "MANUAL"].includes(method) ? method : p.kind;
  const base = { raw: raw.slice(0, 200), method: m, userId: s.user.id, userName: s.user.name, deviceId: s.deviceId, tier: s.tier, purpose: ["LOOKUP", "INSPECTION", "PROGRESS", "HANDOVER", "AUDIT"].includes(purpose) ? purpose : "LOOKUP", note: note.slice(0, 200) };
  if (s.tier === "RESTRICTED" && CAMERA.includes(m)) {
    await appendScans([{ ...base, result: "BLOCKED", note: "Camera read attempted on restricted terminal" }]);
    return { ok: false, result: "BLOCKED", method: m, key: p.key, message: "Camera reads (QR / OCR) are disabled in restricted areas. Use the RFID / NFC reader or the laser barcode scanner." };
  }
  const tag = await prisma.assetTag.findFirst({ where: { OR: [{ tagNo: p.key }, { epc: p.key }] } });
  const sites = await visibleSiteIds(s);
  if (!tag || !sites.includes(tag.siteId)) {
    await appendScans([{ ...base, result: "UNKNOWN" }]);
    if (s.tier === "RESTRICTED") await prisma.alert.create({ data: { severity: "WARNING", kind: "UNKNOWN_TAG", title: `Unregistered tag read: ${p.key.slice(0, 24)}`, titleAr: `قراءة بطاقة غير مسجلة: ${p.key.slice(0, 24)}`, body: `Read by ${s.user.name} on ${s.deviceId ?? "unknown device"} via ${m}.`, bodyAr: `قرأها ${s.user.nameAr} على ${s.deviceId ?? "جهاز غير معروف"} عبر ${m}.`, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR"] } });
    return { ok: false, result: "UNKNOWN", method: m, key: p.key, message: `No tag ${p.key} on your projects. If it is an RGS tag, report it to the site supervisor.` };
  }
  if (tag.status === "LOST" || tag.status === "REMOVED") {
    await appendScans([{ ...base, tagId: tag.id, result: "BLOCKED", note: `Tag is ${tag.status}` }]);
    await prisma.alert.create({ data: { severity: "WARNING", kind: "BLOCKED_TAG", siteId: tag.siteId, title: `${tag.status === "LOST" ? "Lost" : "Retired"} tag read: ${tag.tagNo}`, titleAr: `قراءة بطاقة ${tag.status === "LOST" ? "مفقودة" : "مُزالة"}: ${tag.tagNo}`, body: `Read by ${s.user.name} via ${m}. Check the item and issue a replacement tag.`, bodyAr: `قرأها ${s.user.nameAr} عبر ${m}. افحص العنصر وأصدر بطاقة بديلة.`, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR"] } });
    return { ok: false, result: "BLOCKED", method: m, key: p.key, message: `Tag ${tag.tagNo} is ${tag.status === "LOST" ? "reported lost" : "retired"}: do not rely on it. A replacement tag is required.`, tag: await view(tag.id) };
  }
  await appendScans([{ ...base, tagId: tag.id, result: "FOUND" }]);
  await prisma.assetTag.update({ where: { id: tag.id }, data: { lastScanAt: new Date() } });
  await audit(s, "TAG_SCAN", "AssetTag", tag.tagNo, { method: m, purpose: base.purpose });
  revalidatePath("/tags");
  return { ok: true, result: "FOUND", method: m, key: p.key, message: "", tag: await view(tag.id) };
}

/** Read the printed tag number from a photo (commercial tier only). Returns text for the user to confirm — never acts on its own. */
export async function ocrTagPhoto(dataUrl: string): Promise<{ ok: boolean; text: string; message: string }> {
  const s = await requireSession();
  if (s.tier === "RESTRICTED") return { ok: false, text: "", message: "Camera / OCR is disabled in restricted areas." };
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (!m || m[2].length > 7_000_000) return { ok: false, text: "", message: "Send a PNG or JPEG photo under 5 MB." };
  try {
    const r = await askJson<{ tagNo: string; confidence: number }>({
      system: "Read the RGS asset tag number printed on this tag photo. Format: <SITE>-<SITE PART>-<SC|INS|PFP|WPF>-<4 digits>, e.g. JUB-U12-INS-0003. Return \"\" if it is not legible.",
      content: [{ type: "image", source: { type: "base64", media_type: m[1] as "image/png" | "image/jpeg" | "image/webp", data: m[2] } }, { type: "text", text: "What is the tag number?" }],
      schema: obj({ tagNo: str, confidence: { type: "number" } }),
    });
    await prisma.aiAction.create({ data: { kind: "EXTRACT", route: routeFor(s), input: { purpose: "tag OCR" }, output: r, confidence: r.confidence, sources: [{ type: "photo", name: "tag photo" }], status: "PENDING", createdById: s.user.id } });
    return { ok: !!r.tagNo, text: r.tagNo, message: r.tagNo ? `Read “${r.tagNo}” (confidence ${Math.round(r.confidence * 100)}%). Confirm before it is used.` : "The number was not legible: type it instead." };
  } catch (e) {
    return { ok: false, text: "", message: `${aiErrorMessage(e)} Type the number printed on the tag instead.` };
  }
}

/** RGS only: report a tag lost (blocks it) or issue a replacement with a new RFID inlay. */
export async function tagAction(tagId: string, action: "LOST" | "REPLACE" | "ACCEPT" | "REMOVE") {
  const s = await requireSession();
  const t = await prisma.assetTag.findUniqueOrThrow({ where: { id: tagId } });
  if (!(await visibleSiteIds(s)).includes(t.siteId)) throw new Error("Not your site");
  if (isClient(s) ? action !== "ACCEPT" : !["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role)) throw new Error("Not allowed");
  if (action === "LOST") await prisma.assetTag.update({ where: { id: tagId }, data: { status: "LOST" } });
  if (action === "REMOVE") await prisma.assetTag.update({ where: { id: tagId }, data: { status: "REMOVED" } });
  if (action === "ACCEPT") await prisma.assetTag.update({ where: { id: tagId }, data: { status: "ACCEPTED" } });
  if (action === "REPLACE") await prisma.assetTag.update({ where: { id: tagId }, data: { status: "ACTIVE", epc: demoEpc(`${t.tagNo}#${Date.now()}`), installedAt: new Date() } });
  await audit(s, `TAG_${action}`, "AssetTag", t.tagNo);
  revalidatePath(`/tags/${t.tagNo}`);
  revalidatePath("/tags");
}
