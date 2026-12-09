"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { appendScans } from "@/lib/ledger";
import { parseTag } from "@/lib/tags";
import { aiAvailable, askJson, aiErrorMessage, obj, arr, str, num } from "@/lib/ai";

async function zoneFor(zoneId: string) {
  const s = await requireSession();
  if (isClient(s)) throw new Error("RGS field roles only");
  const z = await prisma.zone.findUniqueOrThrow({ where: { id: zoneId } });
  if (!(await visibleSiteIds(s)).includes(z.siteId)) throw new Error("Not your site");
  const tags = await prisma.assetTag.findMany({ where: { siteId: z.siteId, status: { in: ["ACTIVE", "QA_HOLD", "ACCEPTED"] } }, orderBy: [{ zoneId: "asc" }, { tagNo: "asc" }] });
  const inZone = tags.filter((t) => t.zoneId === z.id);
  return { s, z, tags: inZone.length >= 8 ? inZone : [...inZone, ...tags.filter((t) => t.zoneId !== z.id)] };
}

/** A sample of the zone's tags that "passed" a reader: deterministic per minute so a demo click is repeatable but not identical. */
const sample = <T,>(xs: T[], n: number) => {
  const k = Math.floor(Date.now() / 60000) % Math.max(1, xs.length);
  return [...xs.slice(k), ...xs.slice(0, k)].slice(0, n);
};

async function newBatch(kind: string, siteId: string, zoneId: string, data: { deviceId?: string | null; ref: string; by: string; count: number; uncertain?: number; status?: string; note?: string; agent?: boolean }) {
  const id = `rb-${kind.toLowerCase()}-${Date.now().toString(36)}`;
  await prisma.readBatch.create({ data: { id, siteId, zoneId, source: kind, startedAt: new Date(Date.now() - 2 * 3600000), ...data } });
  return id;
}

/** Fixed UHF portal at the zone fence: reads every passive tag that passes, no person, no device inside. */
export async function simulatePortal(zoneId: string) {
  const { s, z, tags } = await zoneFor(zoneId);
  const got = sample(tags, 6);
  const dev = `PORTAL-${z.code}`;
  const batchId = await newBatch("GATE_PORTAL", z.siteId, z.id, { deviceId: dev, ref: `${dev} · exit lane`, by: "Fixed reader (no operator)", count: got.length, note: "Simulated crew exit through the portal antenna" });
  await appendScans(got.map((t) => ({ tagId: t.id, raw: t.epc, method: "GATE_PORTAL", userName: "Fixed reader (no operator)", deviceId: dev, tier: "RESTRICTED", purpose: "AUDIT", result: "FOUND", zoneId: z.id, batchId, syncedAt: new Date() })));
  await prisma.assetTag.updateMany({ where: { id: { in: got.map((t) => t.id) } }, data: { lastScanAt: new Date() } });
  await audit(s, "PORTAL_READ", "ReadBatch", batchId, { zone: z.code, reads: got.length });
  revalidatePath("/ledger");
}

/** Intrinsically-safe reader (no camera, no radio uplink) docked at the gate cabin: its stored reads are synced and sealed. */
export async function dockExReader(zoneId: string) {
  const { s, z, tags } = await zoneFor(zoneId);
  const got = sample(tags, 8);
  const dev = `EXR-${z.siteId.toUpperCase()}-02`;
  const batchId = await newBatch("EX_READER", z.siteId, z.id, { deviceId: dev, ref: `${dev} (ATEX/IECEx Zone 1, no camera, no radio)`, by: s.user.name, count: got.length, note: "Docked at gate cabin — offline reads synced" });
  const t0 = Date.now() - 3 * 3600000;
  await appendScans(got.map((t, i) => ({ tagId: t.id, raw: t.epc, method: "EX_READER", userId: s.user.id, userName: s.user.name, deviceId: dev, tier: "RESTRICTED", purpose: "INSPECTION", result: "FOUND", zoneId: z.id, batchId, syncedAt: new Date(), at: new Date(t0 + i * 900000) })));
  await audit(s, "EX_READER_SYNC", "ReadBatch", batchId, { zone: z.code, reads: got.length });
  revalidatePath("/ledger");
}

/** Permit holder declares on exit what they saw by eye (scaffold colour tags) — the only record possible with nothing electronic inside. */
export async function recordVisual(zoneId: string, form: FormData) {
  const { s, z, tags } = await zoneFor(zoneId);
  const allGreen = form.get("allGreen") === "on";
  const note = String(form.get("note") ?? "").slice(0, 200);
  const sc = tags.filter((t) => t.service === "SCAFFOLDING");
  const got = sc.length ? sc : tags.slice(0, 4);
  const batchId = await newBatch("VISUAL", z.siteId, z.id, { ref: "Permit holder exit declaration", by: s.user.name, count: got.length, note: allGreen ? `All colour tags seen GREEN. ${note}` : `Exception reported: ${note || "see supervisor"}`, status: allGreen ? "SYNCED" : "NEEDS_REVIEW" });
  await appendScans(got.map((t) => ({ tagId: t.id, raw: `${t.tagNo} seen`, method: "VISUAL", userId: s.user.id, userName: s.user.name, tier: "RESTRICTED", purpose: "INSPECTION", result: "FOUND", zoneId: z.id, batchId, note: allGreen ? "" : note })));
  if (!allGreen) await prisma.alert.create({ data: { severity: "WARNING", kind: "VISUAL_EXCEPTION", siteId: z.siteId, title: `Visual tag exception in ${z.code}`, titleAr: `ملاحظة بصرية على البطاقات في ${z.code}`, body: `${s.user.name}: ${note || "colour tag not green"}`, audience: ["ADMIN", "RGS_MANAGER", "SUPERVISOR"] } });
  await audit(s, "VISUAL_TAG_CHECK", "ReadBatch", batchId, { zone: z.code, allGreen });
  revalidatePath("/ledger");
}

type PaperRead = { tagNo: string; confidence: number; seen: boolean; remark: string };

/**
 * The tag-reader agent reads a photographed / scanned paper tag log (taken OUTSIDE the zone, at the gate cabin),
 * matches every number to the register, seals the reads, and queues only uncertain digits for a person.
 */
export async function uploadPaperLog(zoneId: string, form: FormData): Promise<void> {
  const { s, z, tags } = await zoneFor(zoneId);
  const f = form.get("sheet");
  let reads: PaperRead[] = [];
  let how = "";
  if (f instanceof File && f.size > 0 && aiAvailable()) {
    try {
      const b64 = Buffer.from(await f.arrayBuffer()).toString("base64");
      const r = await askJson<{ rows: PaperRead[] }>({
        system: "You read handwritten/printed paper tag logs from an industrial site. Each row has an RGS tag number <SITE>-<PART>-<SC|INS|PFP|WPF>-<4 digits>, a tick if seen, and a remark. Return every row. Lower confidence for smudged digits.",
        content: [{ type: "image", source: { type: "base64", media_type: (f.type || "image/jpeg") as "image/jpeg", data: b64 } }, { type: "text", text: "Extract the rows." }],
        schema: obj({ rows: arr(obj({ tagNo: str, confidence: num, seen: { type: "boolean" }, remark: str })) }),
      });
      reads = r.rows;
      how = "Live vision model";
    } catch (e) {
      how = `AI unavailable (${aiErrorMessage(e)}) — scripted demo read`;
    }
  }
  if (!reads.length) {
    // Scripted fallback so the demo never breaks: the agent "reads" the zone's pre-printed sheet, with one smudged digit.
    reads = sample(tags, 7).map((t, i, a) => ({ tagNo: i === a.length - 1 ? t.tagNo.replace(/\d$/, "?") : t.tagNo, confidence: i === a.length - 1 ? 0.52 : 0.96, seen: true, remark: i === 1 ? "cladding dented" : "" }));
    how ||= "Scripted demo read (no API key set)";
  }
  const byNo = new Map(tags.map((t) => [t.tagNo, t]));
  const rows = reads.map((r) => {
    const exact = byNo.get(parseTag(r.tagNo, "OCR").key);
    // Agent auto-corrects one unreadable last digit when exactly one register entry fits.
    const fits = !exact && r.tagNo.includes("?") ? tags.filter((t) => new RegExp(`^${r.tagNo.replace(/[-]/g, "\\-").replace("?", "\\d")}$`).test(t.tagNo)) : [];
    return { r, tag: exact ?? (fits.length === 1 ? fits[0] : null), corrected: !exact && fits.length === 1, ambiguous: !exact && fits.length > 1 };
  });
  const uncertain = rows.filter((x) => !x.tag || x.r.confidence < 0.7).length;
  const sheet = `PL-${z.siteId.toUpperCase()}-${String(Date.now()).slice(-4)}`;
  const batchId = await newBatch("PAPER_LOG", z.siteId, z.id, { ref: `Paper tag log sheet ${sheet}`, by: `Tag-reader agent (OCR) for ${s.user.name}`, count: rows.length, uncertain, status: uncertain ? "NEEDS_REVIEW" : "SYNCED", agent: true, note: `${how}. ${rows.filter((x) => x.corrected).length} digit(s) auto-corrected against the register.` });
  await appendScans(rows.map((x) => ({ tagId: x.tag?.id ?? null, raw: x.r.tagNo, method: "PAPER_LOG", userId: s.user.id, userName: "Tag-reader agent", tier: "RESTRICTED", purpose: "AUDIT", result: x.tag ? "FOUND" : "UNKNOWN", zoneId: z.id, batchId, syncedAt: new Date(), note: [x.r.remark, x.corrected ? `auto-corrected → ${x.tag!.tagNo}` : "", x.ambiguous ? "ambiguous digit — confirm" : "", x.r.confidence < 0.7 ? `confidence ${Math.round(x.r.confidence * 100)}%` : ""].filter(Boolean).join(" · ") })));
  await audit(s, "PAPER_LOG_OCR", "ReadBatch", batchId, { zone: z.code, rows: rows.length, uncertain }, { ai: true });
  revalidatePath("/ledger");
}

export async function reviewBatch(batchId: string) {
  const s = await requireSession();
  if (isClient(s)) throw new Error("RGS only");
  await prisma.readBatch.update({ where: { id: batchId }, data: { status: "REVIEWED", note: { set: undefined } } });
  await audit(s, "READ_BATCH_REVIEWED", "ReadBatch", batchId);
  revalidatePath("/ledger");
}
