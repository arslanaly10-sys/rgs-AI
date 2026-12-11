// "What changed": one time-ordered feed per site, built from the records themselves (not free text),
// so a client sees exactly the events on its own projects and nothing else.
import type { PrismaClient } from "@prisma/client";
import { INC_KIND } from "./services";
import { VAL_STATUS } from "./commercial";
import { tx } from "./sample-ar";

const A = (t: string) => tx(t, true);

type Lbl = { en: string; ar: string };
const pick = (m: Record<string, Lbl>, k: string): Lbl => m[k] ?? { en: k.charAt(0) + k.slice(1).toLowerCase().replaceAll("_", " "), ar: k };
const TAG_COLOUR: Record<string, Lbl> = { GREEN: { en: "green", ar: "خضراء" }, YELLOW: { en: "yellow", ar: "صفراء" }, RED: { en: "red", ar: "حمراء" } };
const SCAN_PURPOSE: Record<string, Lbl> = { INSPECTION: { en: "Inspection scan", ar: "مسح للفحص" }, PROGRESS: { en: "Progress scan", ar: "مسح للتقدم" }, HANDOVER: { en: "Handover scan", ar: "مسح للتسليم" } };
const SCAN_METHOD: Record<string, Lbl> = { RFID: { en: "RFID", ar: "RFID" }, NFC: { en: "NFC", ar: "NFC" }, BARCODE: { en: "barcode", ar: "باركود" }, QR: { en: "QR code", ar: "رمز QR" }, OCR: { en: "photo", ar: "صورة" }, MANUAL: { en: "typed number", ar: "رقم مكتوب" }, GATE_PORTAL: { en: "fence portal", ar: "بوابة السياج" }, EX_READER: { en: "Ex reader", ar: "قارئ Ex" }, PAPER_LOG: { en: "paper log", ar: "سجل ورقي" }, VISUAL: { en: "visual check", ar: "فحص بالعين" } };
const NCR_SEV: Record<string, Lbl> = { MINOR: { en: "minor", ar: "بسيطة" }, MAJOR: { en: "major", ar: "جسيمة" }, CRITICAL: { en: "critical", ar: "حرجة" } };
const DOC_STATUS: Record<string, Lbl> = { DRAFT: { en: "draft", ar: "مسودة" }, IFR: { en: "for review", ar: "للمراجعة" }, APPROVED: { en: "approved", ar: "معتمد" }, APPROVED_COMMENTS: { en: "approved with comments", ar: "معتمد مع ملاحظات" }, REJECTED: { en: "rejected", ar: "مرفوض" }, SUPERSEDED: { en: "superseded", ar: "مستبدل" } };
const PERMIT_STATUS: Record<string, Lbl> = { REQUESTED: { en: "Permit requested", ar: "طلب تصريح عمل" }, ISSUED: { en: "Permit issued", ar: "إصدار تصريح عمل" }, SUSPENDED: { en: "Permit suspended", ar: "تعليق تصريح عمل" }, CLOSED: { en: "Permit closed", ar: "إغلاق تصريح عمل" } };

export type Act = { at: Date; siteId: string; kind: string; en: string; ar: string; title: string; titleAr: string; who?: string; whoAr?: string; href: string; tone: "good" | "warn" | "bad" | "info" | "neutral" };
export const ACT_KINDS: Record<string, { en: string; ar: string }> = {
  INSPECTION: { en: "Inspection", ar: "فحص" }, SCAN: { en: "Tag scan", ar: "مسح بطاقة" }, NCR: { en: "Finding or NCR", ar: "ملاحظة" }, INSTRUCTION: { en: "Instruction", ar: "تعليمات" },
  DOC: { en: "Document", ar: "مستند" }, HSE: { en: "HSE", ar: "السلامة" }, ACCESS: { en: "Access", ar: "الدخول" }, COMMIT: { en: "Commitment", ar: "التزام" },
  PROGRESS: { en: "Progress", ar: "التقدم" }, PERMIT: { en: "Permit", ar: "تصريح" }, CLAIM: { en: "Claim", ar: "مستخلص" },
};

export async function activityFeed(prisma: PrismaClient, siteIds: string[], days = 7, commercial = true): Promise<Act[]> {
  const since = new Date(Date.now() - days * 86_400_000);
  const out: Act[] = [];
  const [insp, scans, ncrs, sis, docs, incs, denied, commits, prog, permits, vals] = await Promise.all([
    prisma.inspection.findMany({ where: { signedAt: { gte: since }, scaffold: { siteId: { in: siteIds } } }, include: { scaffold: true }, orderBy: { signedAt: "desc" }, take: 60 }),
    prisma.tagScan.findMany({ where: { at: { gte: since }, OR: [{ tag: { siteId: { in: siteIds } } }, { tagId: null }], purpose: { in: ["INSPECTION", "PROGRESS", "HANDOVER"] } }, include: { tag: true }, orderBy: { at: "desc" }, take: 40 }),
    prisma.ncr.findMany({ where: { siteId: { in: siteIds }, OR: [{ raisedAt: { gte: since } }, { closedAt: { gte: since } }] } }),
    prisma.instruction.findMany({ where: { siteId: { in: siteIds }, issuedAt: { gte: since } } }),
    prisma.docRecord.findMany({ where: { siteId: { in: siteIds }, OR: [{ issuedAt: { gte: since } }, { reviewedAt: { gte: since } }] } }),
    prisma.incident.findMany({ where: { siteId: { in: siteIds }, at: { gte: since } } }),
    prisma.accessEvent.findMany({ where: { result: "DENIED", at: { gte: since }, zone: { siteId: { in: siteIds } } }, include: { zone: true, worker: true }, take: 20, orderBy: { at: "desc" } }),
    prisma.commitment.findMany({ where: { siteId: { in: siteIds }, OR: [{ doneAt: { gte: since } }, { status: { in: ["MISSED", "AT_RISK"] } }] } }),
    prisma.packageProgress.findMany({ where: { date: { gte: since }, package: { siteId: { in: siteIds } } }, include: { package: true }, take: 40, orderBy: { date: "desc" } }),
    prisma.permit.findMany({ where: { siteId: { in: siteIds }, createdAt: { gte: since } } }),
    commercial ? prisma.valuation.findMany({ where: { contract: { sites: { some: { id: { in: siteIds } } } }, OR: [{ submittedAt: { gte: since } }, { certifiedAt: { gte: since } }, { paidAt: { gte: since } }] }, include: { contract: { include: { sites: { take: 1 } } } } }) : Promise.resolve([]),
  ]);
  for (const i of insp) out.push({ at: i.signedAt, siteId: i.scaffold.siteId, kind: "INSPECTION", en: `Scaffold inspected: ${pick(TAG_COLOUR, i.result).en} tag`, ar: `فحص سقالة: بطاقة ${pick(TAG_COLOUR, i.result).ar}`, title: `${i.scaffold.tagNo}, ${i.scaffold.location}`, titleAr: `${i.scaffold.tagNo}، ${i.scaffold.locationAr || i.scaffold.location}`, href: `/scaffolds/${i.scaffoldId}`, tone: i.result === "GREEN" ? "good" : i.result === "RED" ? "bad" : "warn" });
  for (const x of scans) if (x.tag) out.push({ at: x.at, siteId: x.tag.siteId, kind: "SCAN", en: `${pick(SCAN_PURPOSE, x.purpose).en} by ${pick(SCAN_METHOD, x.method).en}`, ar: `${pick(SCAN_PURPOSE, x.purpose).ar} عبر ${pick(SCAN_METHOD, x.method).ar}`, title: `${x.tag.tagNo}, ${x.tag.item}`, titleAr: `${x.tag.tagNo}، ${x.tag.itemAr || x.tag.item}`, who: x.userName, whoAr: A(x.userName), href: `/tags/${x.tag.tagNo}`, tone: "info" });
  for (const n of ncrs) out.push({ at: n.closedAt ?? n.raisedAt, siteId: n.siteId, kind: "NCR", en: n.closedAt ? "NCR closed" : `NCR raised, ${pick(NCR_SEV, n.severity).en}`, ar: n.closedAt ? "إغلاق عدم مطابقة" : `تسجيل عدم مطابقة ${pick(NCR_SEV, n.severity).ar}`, title: `${n.number}, ${n.title}`, titleAr: `${n.number}، ${A(n.title)}`, who: n.raisedName, whoAr: A(n.raisedName), href: `/findings#${n.number}`, tone: n.closedAt ? "good" : n.severity === "MINOR" ? "warn" : "bad" });
  for (const i of sis) out.push({ at: i.issuedAt, siteId: i.siteId, kind: "INSTRUCTION", en: "Site instruction issued", ar: "تعليمات موقع", title: `${i.number}, ${i.title}`, titleAr: `${i.number}، ${A(i.title)}`, who: i.issuedBy, whoAr: A(i.issuedBy), href: `/instructions#${i.id}`, tone: "info" });
  for (const d of docs) out.push({ at: d.reviewedAt ?? d.issuedAt, siteId: d.siteId, kind: "DOC", en: d.reviewedAt ? (d.code ? `Document reviewed: code ${d.code}` : "Document reviewed") : `Document issued, ${pick(DOC_STATUS, d.status).en}`, ar: d.reviewedAt ? (d.code ? `مراجعة مستند: الرمز ${d.code}` : "مراجعة مستند") : `إصدار مستند، ${pick(DOC_STATUS, d.status).ar}`, title: `${d.number} rev ${d.rev}, ${d.title}`, titleAr: `${d.number} مراجعة ${d.rev}، ${A(d.title)}`, who: d.reviewedAt ? d.reviewer : d.author, whoAr: A((d.reviewedAt ? d.reviewer : d.author) ?? ""), href: "/documents", tone: d.status === "REJECTED" ? "bad" : "neutral" });
  for (const i of incs) out.push({ at: i.at, siteId: i.siteId, kind: "HSE", en: `HSE report: ${pick(INC_KIND, i.kind).en.toLowerCase()}`, ar: `بلاغ سلامة: ${pick(INC_KIND, i.kind).ar}`, title: `${i.number}, ${i.title}`, titleAr: `${i.number}، ${A(i.title)}`, href: "/hse", tone: ["LTI", "MEDICAL_TREATMENT", "RESTRICTED_WORK"].includes(i.kind) ? "bad" : "warn" });
  for (const a of denied) out.push({ at: a.at, siteId: a.zone.siteId, kind: "ACCESS", en: "Entry refused at reader", ar: "رفض دخول", title: `${a.zone.code}, ${a.worker?.name ?? "unregistered card"}, ${a.reasons[0] ?? ""}`, titleAr: `${a.zone.code}، ${a.worker?.nameAr ?? A("unregistered card")}، ${A(a.reasons[0] ?? "")}`, href: "/access", tone: "bad" });
  for (const c of commits) out.push({ at: c.doneAt ?? c.createdAt, siteId: c.siteId, kind: "COMMIT", en: c.doneAt ? `${c.kind === "DEPENDENCY" ? "Dependency" : "Commitment"} met` : `${c.kind === "DEPENDENCY" ? "Dependency" : "Commitment"} ${c.status === "MISSED" ? "missed" : "at risk"}`, ar: c.doneAt ? `${c.kind === "DEPENDENCY" ? "اعتمادية" : "التزام"}: تم الوفاء` : `${c.kind === "DEPENDENCY" ? "اعتمادية" : "التزام"} ${c.status === "MISSED" ? "فائت" : "معرّض للخطر"}`, title: c.title, titleAr: A(c.title), who: c.owner, whoAr: A(c.owner), href: c.kind === "DEPENDENCY" ? "/dependencies" : "/milestones", tone: c.doneAt ? "good" : c.status === "MISSED" ? "bad" : "warn" });
  for (const p of prog) out.push({ at: p.date, siteId: p.package.siteId, kind: "PROGRESS", en: `Progress +${p.qty} ${p.package.unit}`, ar: `تقدم +${p.qty} ${p.package.unit}`, title: `${p.package.number}, ${p.package.title}`, titleAr: `${p.package.number}، ${p.package.titleAr || p.package.title}`, href: `/services/${p.packageId}`, tone: "good" });
  for (const p of permits) out.push({ at: p.createdAt, siteId: p.siteId, kind: "PERMIT", en: pick(PERMIT_STATUS, p.status).en, ar: pick(PERMIT_STATUS, p.status).ar, title: `${p.number}, ${p.description}`, titleAr: `${p.number}، ${A(p.description)}`, href: "/permits", tone: p.status === "SUSPENDED" ? "warn" : "neutral" });
  for (const v of vals) out.push({ at: v.paidAt ?? v.certifiedAt ?? v.submittedAt ?? v.createdAt, siteId: v.contract.sites[0]?.id ?? "", kind: "CLAIM", en: `Progress claim: ${pick(VAL_STATUS, v.status).en.toLowerCase()}`, ar: `مستخلص: ${pick(VAL_STATUS, v.status).ar}`, title: `${v.number}`, titleAr: v.number, href: `/commercial/valuations/${v.id}`, tone: v.status === "PAID" ? "good" : "info" });
  const now = Date.now();
  return out.filter((a) => a.at.getTime() <= now).sort((a, b) => b.at.getTime() - a.at.getTime());
}
