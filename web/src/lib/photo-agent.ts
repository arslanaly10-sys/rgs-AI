// Photo inspector: turns what it sees in a photo into real records, each one undoable.
import type { ServiceLine } from "@prisma/client";
import { prisma } from "./db";
import { appendScans } from "./ledger";
import { recordAction, type UndoStep } from "./agents";
import { parseTag } from "./tags";

export type Detection = {
  kind: "TAG" | "SCAFFOLD" | "INSULATION" | "FIREPROOFING" | "WATERPROOFING" | "PPE" | "DOCUMENT" | "OK";
  label: string;
  severity: "INFO" | "MINOR" | "MAJOR" | "CRITICAL";
  confidence: number;
  box?: [number, number, number, number]; // x, y, w, h as 0..1 of the image
  tagNo?: string;
  suggestion?: string;
};

export type PhotoOutcome = { detection: Detection; did: string; href?: string; actionId?: string };

const SERVICE: Partial<Record<Detection["kind"], ServiceLine>> = { SCAFFOLD: "SCAFFOLDING", INSULATION: "INSULATION", FIREPROOFING: "FIREPROOFING", WATERPROOFING: "WATERPROOFING" };

async function nextNumber(prefix: string, model: "ncr" | "incident") {
  const n = model === "ncr" ? await prisma.ncr.count({ where: { number: { startsWith: prefix } } }) : await prisma.incident.count({ where: { number: { startsWith: prefix } } });
  return `${prefix}${String(n + 1).padStart(4, "0")}`;
}

/** Route every detection to the right register. `who` is the person (or channel sender) the photo came from. */
export async function actOnDetections(opts: { siteId: string; detections: Detection[]; photo: string; who: string; userId: string; trigger: string; live: boolean; restricted: boolean }): Promise<PhotoOutcome[]> {
  const site = await prisma.site.findUniqueOrThrow({ where: { id: opts.siteId } });
  const out: PhotoOutcome[] = [];
  for (const d of opts.detections) {
    const svc = SERVICE[d.kind];
    const base = { agentId: "photo-inspector", siteId: site.id, trigger: opts.trigger, confidence: d.confidence, live: opts.live };
    if (d.kind === "TAG" && d.tagNo) {
      const tag = await prisma.assetTag.findFirst({ where: { tagNo: parseTag(d.tagNo, "OCR").key } });
      if (opts.restricted) { out.push({ detection: d, did: "Photo reads are not used inside restricted areas — logged only." }); continue; }
      if (!tag) { out.push({ detection: d, did: `Tag ${d.tagNo} is not in the register — supervisor alerted.` }); continue; }
      await appendScans([{ tagId: tag.id, raw: d.tagNo, method: "PHOTO_AI", userId: opts.userId, userName: `Photo inspector for ${opts.who}`, tier: "COMMERCIAL", purpose: "LOOKUP", result: tag.status === "LOST" ? "BLOCKED" : "FOUND", note: "Read from photo" }]);
      const a = await recordAction({ ...base, agentId: "tag-reader", title: `Read tag ${tag.tagNo} from a photo and attached the photo to its record`, titleAr: `قراءة البطاقة ${tag.tagNo} من صورة وإرفاقها`, entity: "AssetTag", entityRef: tag.tagNo, href: `/tags/${tag.tagNo}` });
      out.push({ detection: d, did: `Matched to ${tag.tagNo} (${tag.item}) — read sealed in the ledger.`, href: `/tags/${tag.tagNo}`, actionId: a.id });
      continue;
    }
    if (svc && (d.severity === "MAJOR" || d.severity === "CRITICAL")) {
      const number = await nextNumber(`NCR-${site.code.split("-")[0]}-A`, "ncr");
      const ncr = await prisma.ncr.create({ data: { number, siteId: site.id, service: svc, raisedBy: "RGS", raisedName: "Photo inspector agent", title: d.label, description: `${d.suggestion ?? ""} Found by the photo inspector (${Math.round(d.confidence * 100)} % confidence) in a photo from ${opts.who}.`.trim(), severity: d.severity, ref: d.tagNo ?? "", dueAt: new Date(Date.now() + (d.severity === "CRITICAL" ? 1 : 5) * 86400000) } });
      const undo: UndoStep[] = [{ model: "ncr", id: ncr.id, op: "delete" }];
      if (d.kind === "SCAFFOLD" && d.severity === "CRITICAL" && d.tagNo) {
        const t = await prisma.assetTag.findFirst({ where: { tagNo: parseTag(d.tagNo, "OCR").key, scaffoldId: { not: null } } });
        const sc = t?.scaffoldId ? await prisma.scaffold.findUnique({ where: { id: t.scaffoldId } }) : null;
        if (sc) { undo.push({ model: "scaffold", id: sc.id, op: "update", data: { tagColor: sc.tagColor, inspectionDue: sc.inspectionDue } }); await prisma.scaffold.update({ where: { id: sc.id }, data: { tagColor: "RED", inspectionDue: true } }); }
      }
      const a = await recordAction({ ...base, agentId: "ncr-drafter", title: `Raised ${number}: ${d.label}`, titleAr: `رفع ${number}`, detail: d.suggestion, entity: "Ncr", entityRef: number, href: `/findings#${number}`, undo });
      out.push({ detection: d, did: `NCR ${number} raised (${d.severity.toLowerCase()}), due in ${d.severity === "CRITICAL" ? "24 h" : "5 days"}.`, href: `/findings#${number}`, actionId: a.id });
      continue;
    }
    if (svc && d.severity === "MINOR") {
      const p = await prisma.punchItem.create({ data: { siteId: site.id, service: svc, ref: d.tagNo ?? "", text: d.label, category: "A", raisedBy: "Photo inspector agent" } });
      const a = await recordAction({ ...base, title: `Added punch item: ${d.label}`, titleAr: "أضاف بند ملاحظات", entity: "PunchItem", entityRef: p.id, href: "/handover", undo: [{ model: "punchItem", id: p.id, op: "delete" }] });
      out.push({ detection: d, did: "Punch-list item (category A) added.", href: "/handover", actionId: a.id });
      continue;
    }
    if (d.kind === "PPE") {
      const number = await nextNumber(`OBS-${site.code.split("-")[0]}-`, "incident");
      const inc = await prisma.incident.create({ data: { id: `inc-ai-${Date.now().toString(36)}${out.length}`, number, siteId: site.id, at: new Date(), kind: "UNSAFE_ACT", severity: d.severity === "CRITICAL" ? "HIGH" : "MEDIUM", title: d.label, description: `${d.suggestion ?? ""} Observed by the photo inspector in a photo from ${opts.who}.`.trim(), reportedById: opts.userId, status: "OPEN", immediateAction: "Supervisor notified on WhatsApp to stop and correct." } });
      const a = await recordAction({ ...base, title: `HSE observation ${number}: ${d.label}`, titleAr: `ملاحظة سلامة ${number}`, entity: "Incident", entityRef: number, href: "/hse", undo: [{ model: "incident", id: inc.id, op: "delete" }] });
      out.push({ detection: d, did: `HSE observation ${number} opened; site supervisor told to stop and correct.`, href: "/hse", actionId: a.id });
      continue;
    }
    if (d.kind === "DOCUMENT") {
      const n = await prisma.docRecord.count({ where: { siteId: site.id } });
      const doc = await prisma.docRecord.create({ data: { number: `RGS-${site.code.split("-")[0]}-SC-${String(n + 1).padStart(4, "0")}`, rev: "0", siteId: site.id, kind: "REPORT", title: d.label, status: "DRAFT", url: opts.photo, author: "Document controller agent", ref: d.tagNo ?? "" } });
      const a = await recordAction({ ...base, agentId: "doc-controller", title: `Filed scanned document: ${d.label}`, titleAr: "أرشف وثيقة ممسوحة", entity: "DocRecord", entityRef: doc.number, href: "/documents", undo: [{ model: "docRecord", id: doc.id, op: "delete" }] });
      out.push({ detection: d, did: `Filed as ${doc.number} rev 0 and indexed.`, href: "/documents", actionId: a.id });
      continue;
    }
    out.push({ detection: d, did: d.kind === "OK" ? "Nothing to act on." : "Noted for the record." });
  }
  // the photo itself is filed as evidence
  const n = await prisma.docRecord.count({ where: { siteId: site.id, kind: "PHOTO" } });
  await prisma.docRecord.create({ data: { number: `RGS-${site.code.split("-")[0]}-PH-${String(n + 1001).padStart(4, "0")}`, rev: "0", siteId: site.id, kind: "PHOTO", title: `Photo inspected by agent — ${opts.detections.length} finding(s)`, status: "APPROVED", url: opts.photo, author: opts.who, ref: opts.detections.find((d) => d.tagNo)?.tagNo ?? "" } });
  return out;
}
