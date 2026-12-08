"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recomputeAlerts } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { askJson, aiErrorMessage, routeFor, obj, arr, str, num } from "@/lib/ai";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export type AiResult = { ok: boolean; message: string; actionId?: string } | null;

// ============ cited assistant (EN/AR) ============
export type AssistantAnswer = {
  answer: string;
  answerable: boolean;
  confidence: number;
  citations: { docId: string; section: string; quote: string }[];
};
export type AssistantResult = (AiResult & { data?: AssistantAnswer; route?: string; docTitles?: Record<string, string> }) | null;

export async function askAssistant(_: AssistantResult, form: FormData): Promise<AssistantResult> {
  const s = await requireSession();
  const question = String(form.get("q") ?? "").trim();
  if (!question) return { ok: false, message: "Type a question." };
  // permission filter BEFORE retrieval: only documents shared with the user's organisation
  const docs = await prisma.document.findMany({ where: { OR: [{ sharedWith: { has: s.user.orgId } }, { sharedWith: { has: "*" } }] } });
  const route = routeFor(s);
  try {
    const data = await askJson<AssistantAnswer>({
      system: `Answer the user's question using ONLY the documents provided. Reply in the same language as the question (Arabic or English).
Every factual statement must be backed by a citation (docId, section like "§7.1", and a short verbatim quote).
If the documents do not answer the question, set answerable=false, say that the documents available to this user do not cover it, and give no citations.`,
      content: [
        ...docs.map((d) => ({ type: "text" as const, text: `<document id="${d.id}" title="${d.title}">\n${d.body}\n</document>` })),
        { type: "text" as const, text: `Question: ${question}` },
      ],
      schema: obj({ answer: str, answerable: { type: "boolean" }, confidence: num, citations: arr(obj({ docId: str, section: str, quote: str })) }),
    });
    // drop any citation that points at a document the user cannot see
    const ids = new Set(docs.map((d) => d.id));
    data.citations = data.citations.filter((c) => ids.has(c.docId));
    if (data.answerable && !data.citations.length) { data.answerable = false; data.answer = s.lang === "ar" ? "لا يمكن الإجابة دون مصدر من المستندات المتاحة لك." : "No answer without a source from the documents available to you."; }
    const a = await prisma.aiAction.create({ data: { kind: "ASSISTANT", route, input: { question }, output: data, confidence: data.confidence, sources: data.citations, status: "INFO", createdById: s.user.id } });
    await audit(s, "AI_ASSISTANT_ANSWER", "AiAction", a.id, { question, route, docs: docs.length }, { ai: true });
    return { ok: true, message: "", data, route, actionId: a.id, docTitles: Object.fromEntries(docs.map((d) => [d.id, s.lang === "ar" ? d.titleAr : d.title])) };
  } catch (e) {
    return { ok: false, message: aiErrorMessage(e) };
  }
}

// ============ timesheet reconciliation ============
type ReconFlag = { entryId: string; issue: string; issueAr: string; suggestion: string; confidence: number };

export async function reconcileTimesheets(): Promise<AiResult> {
  const s = await requireSession();
  if (!["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role)) return { ok: false, message: "Supervisors only." };
  const siteIds = await visibleSiteIds(s);
  const y = startOfDay(new Date(Date.now() - DAY));
  const entries = await prisma.timeEntry.findMany({ where: { siteId: { in: siteIds }, date: y, status: "PENDING" }, include: { worker: true, site: true } });
  const roster = await prisma.crewAssignment.findMany({ where: { siteId: { in: siteIds }, date: y }, include: { site: true } });
  const reports = await prisma.siteReport.findMany({ where: { siteId: { in: siteIds }, date: y }, include: { site: true } });
  const rosterBy = new Map(roster.map((r) => [r.workerId, r.site.code]));
  const rows = entries.map((e) => ({
    entryId: e.id, empNo: e.worker.empNo, site: e.site.code, rosteredSite: rosterBy.get(e.workerId) ?? "none",
    in: e.badgeIn.toISOString().slice(11, 16), out: e.badgeOut?.toISOString().slice(11, 16) ?? "missing", hours: e.hours,
  }));
  const route = routeFor(s);
  try {
    const out = await askJson<{ summary: string; flags: ReconFlag[] }>({
      system: `You reconcile yesterday's badge-in/out timesheets against the crew roster and the daily site reports before supervisor approval.
Flag only real anomalies: badge at a site different from the rostered site, shifts over 12 h, missing badge-out, duplicate or overlapping entries for the same worker, totals that disagree with the reported man-hours. Give the issue in English and Arabic and a suggested fix. Do not flag normal entries.`,
      content: JSON.stringify({ date: y.toISOString().slice(0, 10), entries: rows, siteReports: reports.map((r) => ({ site: r.site.code, manHours: r.manHours, delayHours: r.delayHours, delayReason: r.delayReason })) }),
      schema: obj({ summary: str, flags: arr(obj({ entryId: str, issue: str, issueAr: str, suggestion: str, confidence: num })) }),
      effort: "medium",
    });
    const valid = new Set(entries.map((e) => e.id));
    out.flags = out.flags.filter((f) => valid.has(f.entryId));
    const a = await prisma.aiAction.create({ data: { kind: "TIMESHEET_RECON", route, input: { date: y, entries: rows.length }, output: out, confidence: out.flags.length ? Math.min(...out.flags.map((f) => f.confidence)) : 0.95, sources: [{ type: "timesheets", count: rows.length }, { type: "crew roster", count: roster.length }, { type: "site reports", count: reports.length }], status: "PENDING", createdById: s.user.id } });
    await audit(s, "AI_TIMESHEET_RECONCILIATION", "AiAction", a.id, { flags: out.flags.length, route }, { ai: true });
    revalidatePath("/progress/timesheets");
    return { ok: true, message: out.summary, actionId: a.id };
  } catch (e) {
    return { ok: false, message: aiErrorMessage(e) };
  }
}

// ============ variation drafting ============
type VoDraft = { title: string; description: string; clause: string; personHours: number; claimableHours: number; amountSar: number; reasoning: string; confidence: number };

export async function draftVariation(reportId: string): Promise<AiResult> {
  const s = await requireSession();
  if (!["RGS_MANAGER", "ADMIN"].includes(s.user.role)) return { ok: false, message: "RGS manager only." };
  const r = await prisma.siteReport.findUniqueOrThrow({ where: { id: reportId }, include: { site: { include: { contract: true } } } });
  const contractDoc = await prisma.document.findFirst({ where: { kind: "CONTRACT", title: { contains: r.site.contract.code } } });
  const crew = await prisma.timeEntry.count({ where: { siteId: r.siteId, date: r.date } });
  const route = routeFor(s);
  try {
    const d = await askJson<VoDraft>({
      system: `Draft a variation order (VO) claim for a standby/delay event from the evidence. Apply the contract clauses exactly (e.g. hours not claimable under the contract must be excluded). Show the arithmetic in "reasoning". amountSar = claimableHours x crew x rate where the contract gives a rate.`,
      content: JSON.stringify({ site: r.site.code, date: r.date.toISOString().slice(0, 10), delayHours: r.delayHours, delayReason: r.delayReason, crewOnTimesheets: crew, contract: r.site.contract.code, contractText: contractDoc?.body ?? "not available" }),
      schema: obj({ title: str, description: str, clause: str, personHours: num, claimableHours: num, amountSar: num, reasoning: str, confidence: num }),
      effort: "medium",
    });
    const count = await prisma.variation.count({ where: { contractId: r.site.contractId } });
    const number = `VO-${r.site.contract.code.split("-").slice(0, 3).join("-").replace(/-2026/, "")}-${String(count + 1).padStart(3, "0")}-AI`;
    const v = await prisma.variation.create({
      data: {
        id: `vo-ai-${Date.now()}`, number, contractId: r.site.contractId, siteId: r.siteId, title: d.title, description: `${d.description}\n\n${d.reasoning}`,
        amountSar: Math.round(d.amountSar), hours: d.personHours, status: "AI_DRAFT", aiGenerated: true,
        evidence: { reports: 1, timesheets: crew, clause: d.clause, reportId: r.id, confidence: d.confidence },
      },
    });
    const a = await prisma.aiAction.create({ data: { kind: "VARIATION_DRAFT", route, input: { reportId }, output: d, confidence: d.confidence, sources: [{ type: "site report", id: r.id }, { type: "contract", clause: d.clause, doc: contractDoc?.id }, { type: "timesheets", count: crew }], status: "PENDING", createdById: s.user.id } });
    await audit(s, "AI_DRAFT_VARIATION", "Variation", v.id, { amountSar: v.amountSar, aiAction: a.id, route }, { ai: true });
    revalidatePath("/progress/variations");
    return { ok: true, message: `${number} drafted — review before approving.`, actionId: a.id };
  } catch (e) {
    return { ok: false, message: aiErrorMessage(e) };
  }
}

export async function discardVariationDraft(id: string) {
  const s = await requireSession();
  if (!["RGS_MANAGER", "ADMIN"].includes(s.user.role)) throw new Error("RGS manager only");
  const v = await prisma.variation.findUniqueOrThrow({ where: { id } });
  if (v.status !== "AI_DRAFT") throw new Error("Only AI drafts can be discarded");
  await prisma.variation.delete({ where: { id } });
  await audit(s, "AI_DRAFT_REJECTED", "Variation", v.number);
  revalidatePath("/progress/variations");
}

// ============ document extraction (iqama / certificate image) ============
export type Extracted = { docType: string; holderName: string; idNumber: string; certType: string; certNumber: string; issuedAt: string; expiresAt: string; confidence: number; notes: string };
export type ExtractResult = (AiResult & { data?: Extracted; route?: string }) | null;

export async function extractDocument(_: ExtractResult, form: FormData): Promise<ExtractResult> {
  const s = await requireSession();
  if (!["HR", "ADMIN", "RGS_MANAGER"].includes(s.user.role)) return { ok: false, message: "HR only." };
  const workerId = String(form.get("workerId") ?? "");
  const file = form.get("file") as File | null;
  let content;
  if (form.get("useSample")) {
    const { readFile } = await import("node:fs/promises");
    const data = (await readFile(`${process.cwd()}/public/demo/sample-bosiet-certificate.png`)).toString("base64");
    content = [{ type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data } }, { type: "text" as const, text: "Extract the fields from this document." }];
  } else if (file && file.size) {
    if (file.size > 5_000_000) return { ok: false, message: "Image too large (max 5 MB)." };
    const mt = file.type as "image/png" | "image/jpeg" | "image/webp" | "image/gif" | "application/pdf";
    const data = Buffer.from(await file.arrayBuffer()).toString("base64");
    content = [
      mt === "application/pdf" ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } } : { type: "image" as const, source: { type: "base64" as const, media_type: mt, data } },
      { type: "text" as const, text: "Extract the fields from this document." },
    ];
  } else {
    const sample = String(form.get("sample") ?? "");
    if (!sample) return { ok: false, message: "Upload an image or pick a sample." };
    content = [{ type: "text" as const, text: `Extract the fields from this OCR text of a scanned document:\n${sample}` }];
  }
  const route = routeFor(s, true); // identity documents are PII → local-model route
  try {
    const data = await askJson<Extracted>({
      system: `Extract fields from a Saudi iqama, passport or a safety training certificate (e.g. H2S, BOSIET, CSE, scaffolder level). Dates as YYYY-MM-DD. certType should be one of SCAFFOLDER_L1, SCAFFOLDER_L2, SCAFFOLD_INSPECTOR, H2S, CSE, WORK_AT_HEIGHT, PERMIT_RECEIVER, OFFSHORE_BOSIET, or "" if it is an identity document. Use "" for any field that is not legible. confidence 0-1 reflects legibility.`,
      content,
      schema: obj({ docType: str, holderName: str, idNumber: str, certType: str, certNumber: str, issuedAt: str, expiresAt: str, confidence: num, notes: str }),
    });
    const a = await prisma.aiAction.create({ data: { kind: "EXTRACT", route, input: { workerId, file: form.get("useSample") ? "sample-bosiet-certificate.png" : file?.name ?? "ocr text" }, output: data, confidence: data.confidence, sources: [{ type: "uploaded document", name: form.get("useSample") ? "sample-bosiet-certificate.png" : file?.name ?? "ocr text" }], status: "PENDING", createdById: s.user.id } });
    await audit(s, "AI_EXTRACTION", "Worker", workerId, { aiAction: a.id, route, confidence: data.confidence }, { ai: true });
    return { ok: true, message: "", data, route, actionId: a.id };
  } catch (e) {
    return { ok: false, message: aiErrorMessage(e) };
  }
}

export async function approveExtraction(actionId: string, form: FormData) {
  const s = await requireSession();
  const a = await prisma.aiAction.findUniqueOrThrow({ where: { id: actionId } });
  const workerId = String((a.input as { workerId: string }).workerId);
  const certType = String(form.get("certType") ?? "");
  if (certType) {
    await prisma.certification.create({ data: { workerId, type: certType, number: String(form.get("certNumber")), issuedAt: new Date(String(form.get("issuedAt"))), expiresAt: new Date(String(form.get("expiresAt"))), source: "ai_extracted" } });
  }
  await prisma.aiAction.update({ where: { id: actionId }, data: { status: "APPROVED", decidedById: s.user.id } });
  await audit(s, "AI_EXTRACTION_APPROVED", "Worker", workerId, { certType, aiAction: actionId });
  await recomputeAlerts(prisma);
  redirect(`/workforce/${workerId}`);
}

// ============ agentic follow-ups ============
type FollowUp = { alertId: string; channel: "EMAIL" | "WHATSAPP" | "SMS"; to: string; subject: string; body: string; why: string };

export async function proposeFollowUps(): Promise<AiResult> {
  const s = await requireSession();
  if (isClient(s)) return { ok: false, message: "RGS only." };
  const alerts = await prisma.alert.findMany({ where: { resolved: false }, orderBy: { createdAt: "desc" }, take: 25 });
  const users = await prisma.user.findMany({ where: { orgId: "rgs" }, select: { name: true, role: true } });
  const route = routeFor(s);
  try {
    const out = await askJson<{ followUps: FollowUp[] }>({
      system: `You are an operations follow-up agent. From open alerts, propose at most 6 follow-up messages to the right RGS person (by role) that would close the alert. Prioritise CRITICAL. WhatsApp/SMS are for office staff only. Each message is a draft a human will approve before it is sent.`,
      content: JSON.stringify({ alerts: alerts.map((x) => ({ id: x.id, severity: x.severity, kind: x.kind, title: x.title, body: x.body })), people: users }),
      schema: obj({ followUps: arr(obj({ alertId: str, channel: { type: "string", enum: ["EMAIL", "WHATSAPP", "SMS"] }, to: str, subject: str, body: str, why: str })) }),
      effort: "medium",
    });
    const a = await prisma.aiAction.create({ data: { kind: "FOLLOW_UP", route, input: { alerts: alerts.length }, output: out, confidence: 0.8, sources: out.followUps.map((f) => ({ type: "alert", id: f.alertId })), status: "PENDING", createdById: s.user.id } });
    await audit(s, "AI_FOLLOW_UPS_PROPOSED", "AiAction", a.id, { count: out.followUps.length, route }, { ai: true });
    revalidatePath("/alerts");
    return { ok: true, message: `${out.followUps.length} follow-ups proposed.`, actionId: a.id };
  } catch (e) {
    return { ok: false, message: aiErrorMessage(e) };
  }
}

// ============ human decision on any AI action ============
export async function decideAi(id: string, approve: boolean) {
  const s = await requireSession();
  const a = await prisma.aiAction.findUniqueOrThrow({ where: { id } });
  if (a.status !== "PENDING") return;
  if (approve && a.kind === "TIMESHEET_RECON") {
    for (const f of (a.output as { flags: ReconFlag[] }).flags) {
      await prisma.timeEntry.update({ where: { id: f.entryId }, data: { status: "FLAGGED", flagReason: f.issue } });
    }
  }
  if (approve && a.kind === "FOLLOW_UP") {
    for (const f of (a.output as { followUps: FollowUp[] }).followUps) {
      await prisma.outboxMessage.create({ data: { channel: f.channel, to: f.to, subject: f.subject, body: f.body } });
    }
  }
  await prisma.aiAction.update({ where: { id }, data: { status: approve ? "APPROVED" : "REJECTED", decidedById: s.user.id } });
  await audit(s, approve ? "AI_OUTPUT_APPROVED" : "AI_OUTPUT_REJECTED", "AiAction", id, { kind: a.kind });
  revalidatePath("/progress/timesheets");
  revalidatePath("/alerts");
  revalidatePath("/assistant");
}
