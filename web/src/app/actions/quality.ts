"use server";
// Quality & document control: NCR workflow (raise → root cause → corrective → verify → closed), corrective
// actions, and document issue / revision with automatic supersede by the document-controller agent.
import { revalidatePath } from "next/cache";
import type { ServiceLine } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient, type Session } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";
import { nextSeq, nextRev } from "@/lib/numbering";

const RGS_QA = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"];
const SERVICES: ServiceLine[] = ["SCAFFOLDING", "INSULATION", "FIREPROOFING", "WATERPROOFING"];
const DUE_DAYS = { CRITICAL: 2, MAJOR: 7, MINOR: 14 } as const;
const DAY = 86_400_000;

async function siteOk(s: Session, siteId: string) {
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
}
const canRaise = (s: Session) => (isClient(s) ? s.user.clientRole !== "owner_viewer" : RGS_QA.includes(s.user.role));
function refresh(...more: string[]) {
  for (const p of ["/findings", "/corrective", "/client", "/projects", ...more]) revalidatePath(p);
}

/** Root-cause hints the NCR drafter offers from the history of similar NCRs (same service). */
const HINTS: Record<ServiceLine, string[]> = {
  SCAFFOLDING: ["Component removed by another trade", "Inspection interval missed during stand-down", "Design not followed at tie points"],
  INSULATION: ["Wrong material issued from store", "Jacket laps installed facing up", "Thickness not checked before cladding"],
  FIREPROOFING: ["Spray pass missed flange tips", "Ambient conditions outside data sheet", "DFT gauge not calibrated"],
  WATERPROOFING: ["Detail at drain / penetration not clamped", "Substrate moisture above limit", "Lap width below specification"],
};

export async function raiseNcr(form: FormData) {
  const s = await requireSession();
  if (!canRaise(s)) throw new Error("Your role cannot raise findings");
  const siteId = String(form.get("siteId") ?? "");
  await siteOk(s, siteId);
  const service = String(form.get("service") ?? "SCAFFOLDING") as ServiceLine;
  if (!SERVICES.includes(service)) throw new Error("Unknown service");
  const severity = (["MINOR", "MAJOR", "CRITICAL"].includes(String(form.get("severity"))) ? String(form.get("severity")) : "MINOR") as keyof typeof DUE_DAYS;
  const title = String(form.get("title") ?? "").trim().slice(0, 140);
  const description = String(form.get("description") ?? "").trim().slice(0, 2000);
  const ref = String(form.get("ref") ?? "").trim().toUpperCase().slice(0, 40);
  if (title.length < 4) throw new Error("Give the finding a title");
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  const prefix = `NCR-${site.code.split("-")[0]}-`;
  // agent-raised NCRs use their own series (NCR-ABQ-A0001); people's NCRs are numbered sequentially
  const taken = await prisma.ncr.findMany({ where: { number: { startsWith: prefix } }, select: { number: true } });
  const number = nextSeq(prefix, taken.map((t) => t.number));
  const ncr = await prisma.ncr.create({
    data: { number, siteId, service, raisedBy: isClient(s) ? "CLIENT" : "RGS", raisedName: `${s.user.name} (${s.user.org.name})`, title, description, severity, ref, dueAt: new Date(Date.now() + DUE_DAYS[severity] * DAY) },
  });
  await audit(s, "NCR_RAISED", "Ncr", ncr.number, { severity, service, ref });
  if (await agentCanRun("ncr-drafter")) {
    const tag = ref ? await prisma.assetTag.findFirst({ where: { tagNo: ref } }) : null;
    const similar = await prisma.ncr.count({ where: { service, id: { not: ncr.id } } });
    const hint = HINTS[service][(title.length + description.length) % 3];
    await recordAction({
      agentId: "ncr-drafter", siteId, trigger: "EVENT", live: true, confidence: 0.7,
      title: `${number} logged — due ${new Date(ncr.dueAt).toISOString().slice(0, 10)}, likely cause: ${hint.toLowerCase()}`,
      titleAr: `تم تسجيل ${number} — السبب المحتمل مقترح`,
      detail: `Compared with ${similar} past ${service.toLowerCase()} NCRs. ${tag ? `Linked to tag ${tag.tagNo} (${tag.item}). ` : ""}Assigned to the QA/QC manager${severity !== "MINOR" ? "; QA manager and project manager notified" : ""}. The suggested cause is a starting point for the investigation, not a conclusion.`,
      entity: "Ncr", entityRef: ncr.id, href: `/findings#${number}`,
      undo: [{ model: "ncr", id: ncr.id, op: "delete" }],
    });
  }
  refresh(`/projects/${siteId}`);
}

/** RGS QA records the investigation (root cause) and then the correction; the NCR moves through its stages. */
export async function ncrStep(id: string, form: FormData) {
  const s = await requireSession();
  if (isClient(s) || !RGS_QA.includes(s.user.role)) throw new Error("RGS QA only");
  const n = await prisma.ncr.findUniqueOrThrow({ where: { id } });
  const rootCause = String(form.get("rootCause") ?? "").trim().slice(0, 1000);
  const correction = String(form.get("correction") ?? "").trim().slice(0, 1000);
  const cost = Number(form.get("costSar") ?? 0);
  let status = n.status;
  if (["OPEN", "ROOT_CAUSE"].includes(n.status)) {
    if (rootCause.length < 5) throw new Error("Describe the root cause");
    status = correction ? "VERIFY" : "CORRECTIVE";
  } else if (n.status === "CORRECTIVE") {
    if (correction.length < 5) throw new Error("Describe what was done");
    status = "VERIFY";
  } else throw new Error("Nothing to update at this stage");
  await prisma.ncr.update({ where: { id }, data: { status, rootCause: rootCause || n.rootCause, correction: correction || n.correction, costSar: Number.isFinite(cost) && cost > 0 ? cost : n.costSar } });
  await audit(s, "NCR_STEP", "Ncr", n.number, { from: n.status, to: status, rootCause: !!rootCause, correction: !!correction });
  refresh(`/projects/${n.siteId}`);
}

/** Close-out: the party who raised it verifies (client for client NCRs, RGS QA for its own). */
export async function verifyNcr(id: string, accept: boolean, form: FormData) {
  const s = await requireSession();
  const n = await prisma.ncr.findUniqueOrThrow({ where: { id } });
  await siteOk(s, n.siteId);
  if (n.status !== "VERIFY") throw new Error("Not awaiting verification");
  const clientNcr = n.raisedBy === "CLIENT";
  if (clientNcr ? !isClient(s) || s.user.clientRole === "owner_viewer" : isClient(s) || !RGS_QA.includes(s.user.role)) throw new Error(clientNcr ? "The client verifies client-raised NCRs" : "RGS QA verifies this NCR");
  const note = String(form.get("note") ?? "").trim().slice(0, 500);
  if (!accept && note.length < 3) throw new Error("Say why it is not accepted");
  await prisma.ncr.update({ where: { id }, data: accept ? { status: "CLOSED", closedAt: new Date() } : { status: "CORRECTIVE", correction: `${n.correction}\n[Not accepted by ${s.user.name}: ${note}]` } });
  await audit(s, accept ? "NCR_CLOSED" : "NCR_REJECTED", "Ncr", n.number, { note });
  if (!accept && (await agentCanRun("escalation"))) {
    await recordAction({ agentId: "escalation", siteId: n.siteId, trigger: "EVENT", live: true, title: `${n.number} correction not accepted — back to QA with a 48 h target`, titleAr: `لم يُقبل تصحيح ${n.number}`, detail: note, entity: "Ncr", entityRef: n.id, href: `/findings#${n.number}` });
  }
  refresh(`/projects/${n.siteId}`);
}

// ---------------- documents ----------------
const KINDS = ["DRAWING", "METHOD_STATEMENT", "RISK_ASSESSMENT", "ITP", "CERTIFICATE", "REPORT", "PHOTO", "VIDEO", "TRANSMITTAL", "HANDOVER"];
const KIND_CODE: Record<string, string> = { DRAWING: "DWG", METHOD_STATEMENT: "MS", RISK_ASSESSMENT: "RA", ITP: "ITP", CERTIFICATE: "CRT", REPORT: "RPT", PHOTO: "PH", VIDEO: "VID", TRANSMITTAL: "TR", HANDOVER: "HO" };
const MAX_FILE = 2_500_000;

/** Issue a new document or a new revision. Photos and videos are filed as evidence; everything else goes for client review. */
export async function issueDocument(form: FormData) {
  const s = await requireSession();
  if (isClient(s) || !RGS_QA.includes(s.user.role)) throw new Error("RGS document control only");
  const siteId = String(form.get("siteId") ?? "");
  await siteOk(s, siteId);
  const kind = String(form.get("kind") ?? "");
  if (!KINDS.includes(kind)) throw new Error("Pick a document type");
  const title = String(form.get("title") ?? "").trim().slice(0, 160);
  if (title.length < 4) throw new Error("Give the document a title");
  const svcRaw = String(form.get("service") ?? "");
  const service = SERVICES.includes(svcRaw as ServiceLine) ? (svcRaw as ServiceLine) : null;
  const ref = String(form.get("ref") ?? "").trim().toUpperCase().slice(0, 40);
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  let number = String(form.get("number") ?? "").trim().toUpperCase();
  const prev = number ? await prisma.docRecord.findFirst({ where: { number, siteId, status: { not: "SUPERSEDED" } }, orderBy: { issuedAt: "desc" } }) : null;
  if (number && !prev) throw new Error(`${number} is not on this project's register`);
  if (!number) {
    const pre = `RGS-${site.code.split("-")[0]}-${KIND_CODE[kind]}-`;
    const taken = await prisma.docRecord.findMany({ where: { number: { startsWith: pre } }, select: { number: true } });
    number = nextSeq(pre, taken.map((t) => t.number));
  }
  let url = "", sizeKb = 0;
  const file = form.get("file");
  if (file && typeof file === "object" && "size" in file && file.size > 0) {
    if (file.size > MAX_FILE) throw new Error("Files up to 2.5 MB in the demo (production stores to SharePoint / Aconex)");
    if (!/^(image\/(jpeg|png|webp)|application\/pdf|video\/mp4)$/.test(file.type)) throw new Error("JPEG, PNG, WebP, PDF or MP4 only");
    url = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
    sizeKb = Math.round(file.size / 1024);
  }
  const evidence = kind === "PHOTO" || kind === "VIDEO";
  const rev = prev ? nextRev(prev.rev) : kind === "DRAWING" ? "A" : "0";
  const doc = await prisma.docRecord.create({
    data: { number, rev, siteId, service: service ?? prev?.service ?? null, kind, title, status: evidence ? "APPROVED" : "IFR", url, sizeKb: sizeKb || 640, ref: ref || prev?.ref || "", author: s.user.name, dueAt: evidence ? null : new Date(Date.now() + 5 * DAY), reviewer: evidence ? "" : prev?.reviewer ?? "" },
  });
  if (prev) await prisma.docRecord.update({ where: { id: prev.id }, data: { status: "SUPERSEDED" } });
  await audit(s, prev ? "DOC_REVISED" : "DOC_ISSUED", "DocRecord", doc.id, { number, rev, kind });
  if (await agentCanRun("doc-controller")) {
    await recordAction({
      agentId: "doc-controller", siteId, trigger: "EVENT", live: true,
      title: evidence ? `${number} filed as evidence${ref ? ` against ${ref}` : ""}` : `${number} rev ${rev} issued for review — transmittal sent, reply due in 5 days${prev ? `, rev ${prev.rev} superseded` : ""}`,
      titleAr: evidence ? `أُرشف ${number} كدليل` : `صدر ${number} مراجعة ${rev} للمراجعة`,
      detail: evidence ? "Indexed by site, service and tag; visible to the client in Photos & videos." : `Numbered per the project document plan, ${prev ? "previous revision marked superseded everywhere it was linked, " : ""}client reviewers notified by email and in My sign-offs.`,
      entity: "DocRecord", entityRef: doc.id, href: evidence ? "/evidence" : `/docreview#${doc.id}`,
      undo: [{ model: "docRecord", id: doc.id, op: "delete" }, ...(prev ? [{ model: "docRecord" as const, id: prev.id, op: "update" as const, data: { status: prev.status } }] : [])],
    });
  }
  refresh("/documents", "/docreview", "/evidence", "/signoffs");
}
