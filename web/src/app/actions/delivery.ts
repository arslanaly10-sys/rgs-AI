"use server";
// Client delivery: commitments and dependencies, site instructions, document review codes, punch items,
// mobilisation checklist and monthly client feedback. Every action is session-checked, site-scoped and audited;
// the follow-up work (re-planning, VO drafting, author notifications) is done by the named agents.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, commercialSiteIds, isClient, type Session } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";

const RGS_LEAD = ["ADMIN", "RGS_MANAGER", "SUPERVISOR"];
const isApprover = (s: Session) => s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver" || s.user.clientRole === "admin";
const isOwnerViewer = (s: Session) => s.user.clientRole === "owner_viewer";

async function ensureSite(s: Session, siteId: string) {
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
}
function refresh(...paths: string[]) {
  for (const p of ["/milestones", "/dependencies", "/signoffs", "/client", "/projects", ...paths]) revalidatePath(p);
}

// ---------------- commitments & dependencies ----------------
export async function setCommitmentStatus(id: string, status: "OPEN" | "AT_RISK" | "DONE", form?: FormData) {
  const s = await requireSession();
  const c = await prisma.commitment.findUniqueOrThrow({ where: { id }, include: { site: true } });
  await ensureSite(s, c.siteId);
  if (isClient(s)) {
    // clients update only what they owe (their dependencies), and only with a client role that can act
    if (c.kind !== "DEPENDENCY" || c.party !== "CLIENT") throw new Error("RGS updates its own commitments");
    if (isOwnerViewer(s) || s.user.role === "CLIENT_INSPECTOR") throw new Error("Your role is view-only here");
  } else if (!RGS_LEAD.includes(s.user.role) && s.user.role !== "INSPECTOR") throw new Error("Not allowed");
  const note = String(form?.get("note") ?? "").slice(0, 300);
  await prisma.commitment.update({ where: { id }, data: { status, doneAt: status === "DONE" ? new Date() : null, impact: note ? `${c.impact}${c.impact ? " · " : ""}${note}` : c.impact } });
  await audit(s, "COMMITMENT_STATUS", "Commitment", id, { from: c.status, to: status, note });
  if (c.kind === "DEPENDENCY" && (await agentCanRun("escalation"))) {
    if (status === "DONE") {
      await recordAction({ agentId: "escalation", siteId: c.siteId, trigger: "EVENT", title: `Dependency cleared: ${c.title} — crews re-planned`, titleAr: `تمت إزالة الاعتماد: ${c.title} — أعيد تخطيط الطواقم`, detail: `${s.user.name} marked it done. Tomorrow's crew plan for ${c.site.code} updated and the supervisor told on WhatsApp.`, entity: "Commitment", entityRef: c.id, href: "/dependencies", live: true });
    } else if (status === "AT_RISK") {
      const msg = await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Sameer Khan (RGS project manager)", subject: `${c.site.code}: client dependency at risk — ${c.title}`, body: note || c.impact || "No note given." } });
      await recordAction({ agentId: "escalation", siteId: c.siteId, trigger: "EVENT", title: `Dependency at risk: ${c.title} — PM alerted, standby cost clock started`, titleAr: `اعتماد معرض للخطر: ${c.title} — تم تنبيه مدير المشروع`, detail: "Standby hours will be logged against this dependency so the delay is visible in the next claim.", entity: "Commitment", entityRef: c.id, href: "/dependencies", live: true, undo: [{ model: "outboxMessage", id: msg.id, op: "delete" }, { model: "commitment", id: c.id, op: "update", data: { status: c.status, impact: c.impact } }] });
    }
  }
  refresh(`/projects/${c.siteId}`);
}

// ---------------- site instructions ----------------
async function nextNumber(prefix: string, find: (p: string) => Promise<{ number: string } | null>) {
  const last = await find(prefix);
  const n = last ? parseInt(last.number.slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(n + 1).padStart(4, "0")}`;
}

/** A client issues an instruction; the intake agent acknowledges it at once and flags cost/time impact. */
export async function issueInstruction(form: FormData) {
  const s = await requireSession();
  const siteId = String(form.get("siteId") ?? "");
  await ensureSite(s, siteId);
  if (!isClient(s) || isOwnerViewer(s) || s.user.role === "CLIENT_INSPECTOR") throw new Error("Contract client representatives issue instructions");
  if (!(await commercialSiteIds(s)).includes(siteId)) throw new Error("Not a contract party on this site");
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const body = String(form.get("body") ?? "").trim().slice(0, 2000);
  const service = String(form.get("service") ?? "SCAFFOLDING") as "SCAFFOLDING" | "INSULATION" | "FIREPROOFING" | "WATERPROOFING";
  if (title.length < 4) throw new Error("Give the instruction a title");
  const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
  const prefix = `SI-${site.code.split("-")[0]}-`;
  const number = await nextNumber(prefix, (p) => prisma.instruction.findFirst({ where: { number: { startsWith: p } }, orderBy: { number: "desc" } }));
  const text = `${title} ${body}`.toLowerCase();
  const cost = form.get("costImpact") === "on" || /add|additional|extra|increase|extend|new /.test(text);
  const time = form.get("timeImpact") === "on" || /prioriti|re-?sequence|delay|urgent|before|increase/.test(text);
  const auto = await agentCanRun("instruction-intake");
  const ins = await prisma.instruction.create({
    data: { number, siteId, issuedBy: `${s.user.name} (${s.user.org.name})`, title, body, service, costImpact: cost, timeImpact: time, status: auto ? "ACKNOWLEDGED" : "ISSUED", ackAt: auto ? new Date() : null, ackBy: auto ? "Instruction-intake agent" : null },
  });
  await audit(s, "INSTRUCTION_ISSUED", "Instruction", ins.id, { number, cost, time });
  if (auto) {
    await recordAction({
      agentId: "instruction-intake", siteId, trigger: "EVENT", live: true,
      title: `${number} acknowledged${cost ? " — cost impact flagged, VO to be drafted" : ""}${time ? " — schedule impact flagged" : ""}`,
      titleAr: `تم استلام ${number}${cost ? " — أثر مالي، سيتم إعداد أمر تغيير" : ""}`,
      detail: `Issued by ${s.user.name}. Routed to the ${service.toLowerCase()} supervisor; ${cost ? "RGS will draft a variation for your approval before any extra work is charged." : "no extra cost expected."}`,
      entity: "Instruction", entityRef: ins.id, href: `/instructions#${ins.id}`, confidence: 0.86,
      undo: [{ model: "instruction", id: ins.id, op: "update", data: { status: "ISSUED", ackAt: null, ackBy: null } }],
    });
  }
  refresh("/instructions", `/projects/${siteId}`);
}

export async function acknowledgeInstruction(id: string) {
  const s = await requireSession();
  if (isClient(s) || !RGS_LEAD.includes(s.user.role)) throw new Error("RGS site lead only");
  const i = await prisma.instruction.findUniqueOrThrow({ where: { id } });
  await prisma.instruction.update({ where: { id }, data: { status: "ACKNOWLEDGED", ackAt: new Date(), ackBy: s.user.name } });
  await audit(s, "INSTRUCTION_ACK", "Instruction", id, { number: i.number });
  refresh("/instructions", `/projects/${i.siteId}`);
}

export async function setInstructionStatus(id: string, status: "IN_PROGRESS" | "DONE") {
  const s = await requireSession();
  if (isClient(s) || !RGS_LEAD.includes(s.user.role)) throw new Error("RGS site lead only");
  const i = await prisma.instruction.findUniqueOrThrow({ where: { id } });
  await prisma.instruction.update({ where: { id }, data: { status } });
  await audit(s, "INSTRUCTION_STATUS", "Instruction", id, { status });
  refresh("/instructions", `/projects/${i.siteId}`);
}

/** Cost-impact instruction → a priced variation drafted by the agent, waiting for an RGS manager, then the client. */
export async function instructionToVariation(id: string) {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("RGS manager only");
  const i = await prisma.instruction.findUniqueOrThrow({ where: { id }, include: { site: { include: { contract: true } } } });
  if (i.variationNo) throw new Error("Variation already raised");
  const c = i.site.contract;
  if (!c) throw new Error("Site has no contract");
  const parts = c.code.split("-");
  const prefix = `VO-${parts[0]}-${parts[parts.length - 1]}-`;
  const number = await nextNumber(prefix, (p) => prisma.variation.findFirst({ where: { number: { startsWith: p } }, orderBy: { number: "desc" } })).then((n) => prefix + n.slice(prefix.length + 1));
  // simple, explainable estimate from the instruction text: hours × blended rate
  const words = `${i.title} ${i.body}`;
  const m3 = Number(/(\d+)\s*m³/.exec(words)?.[1] ?? 0);
  const qty = Number(/(\d+)\s+(additional|valves|columns|bays|boxes)/i.exec(words)?.[1] ?? 0);
  const hours = Math.round(m3 ? m3 * 0.9 : qty ? qty * 14 : 64);
  const amountSar = Math.round((hours * 145 + (m3 ? m3 * 38 : 2500)) / 100) * 100;
  const vo = await prisma.variation.create({
    data: { id: `vo-${Date.now().toString(36)}`, number, contractId: c.id, siteId: i.siteId, title: i.title, description: `From site instruction ${i.number} (${i.issuedBy}). ${i.body}`, amountSar, hours, status: "AI_DRAFT", evidence: { instruction: i.number, basis: m3 ? `${m3} m³ × 0.9 h/m³ + hire` : qty ? `${qty} items × 14 h` : "standard allowance 64 h" }, aiGenerated: true },
  });
  await prisma.instruction.update({ where: { id }, data: { status: "VO_RAISED", variationNo: number } });
  await audit(s, "INSTRUCTION_TO_VO", "Variation", vo.id, { instruction: i.number, amountSar });
  await recordAction({
    agentId: "instruction-intake", siteId: i.siteId, trigger: "EVENT", live: true,
    title: `Drafted ${number} from ${i.number} — SAR ${amountSar.toLocaleString("en-US")} (${hours} h)`, titleAr: `تمت صياغة ${number} من ${i.number}`,
    detail: `Estimate basis: ${(vo.evidence as { basis: string }).basis}. Needs RGS manager approval before the client sees it.`,
    entity: "Variation", entityRef: vo.id, href: `/progress#vo-${vo.id}`, confidence: 0.74,
    undo: [{ model: "instruction", id: i.id, op: "update", data: { status: i.status, variationNo: null } }, { model: "variation", id: vo.id, op: "delete" }],
  });
  refresh("/instructions", "/progress/variations", "/progress");
}

// ---------------- document review (client review code A/B/C) ----------------
const CODE_STATUS = { A: "APPROVED", B: "APPROVED_COMMENTS", C: "REJECTED" } as const;
export async function reviewDocument(id: string, form: FormData) {
  const s = await requireSession();
  const d = await prisma.docRecord.findUniqueOrThrow({ where: { id } });
  await ensureSite(s, d.siteId);
  if (!isClient(s) || isOwnerViewer(s)) throw new Error("Client reviewers only");
  if (d.status !== "IFR") throw new Error("Document is not issued for review");
  const code = String(form.get("code") ?? "") as keyof typeof CODE_STATUS;
  if (!CODE_STATUS[code]) throw new Error("Pick review code A, B or C");
  const comment = String(form.get("comment") ?? "").slice(0, 1000);
  if (code !== "A" && comment.trim().length < 3) throw new Error("Code B and C need a comment");
  await prisma.docRecord.update({ where: { id }, data: { status: CODE_STATUS[code], code, reviewer: `${s.user.name} (${s.user.org.name})`, reviewedAt: new Date() } });
  await audit(s, "DOC_REVIEWED", "DocRecord", id, { number: d.number, rev: d.rev, code, comment });
  if (code !== "A" && (await agentCanRun("doc-controller"))) {
    const msg = await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: `${d.author} (author)`, subject: `${d.number} rev ${d.rev} returned code ${code}`, body: comment } });
    await recordAction({
      agentId: "doc-controller", siteId: d.siteId, trigger: "EVENT", live: true,
      title: `${d.number} rev ${d.rev} code ${code} — comments sent to ${d.author}, revision ${code === "C" ? "required" : "tracked"}`,
      titleAr: `${d.number} رمز ${code} — أرسلت الملاحظات إلى المؤلف`,
      detail: `Comment register opened. ${code === "C" ? "Work covered by this document stays on hold until the next revision is approved." : "Work may proceed; comments to be closed in the next revision."}`,
      entity: "DocRecord", entityRef: d.id, href: `/docreview#${d.id}`, undo: [{ model: "outboxMessage", id: msg.id, op: "delete" }],
    });
  }
  refresh("/docreview", "/documents", `/projects/${d.siteId}`);
}

// ---------------- punch list ----------------
export async function punchAction(id: string, action: "DONE" | "VERIFY" | "REOPEN") {
  const s = await requireSession();
  const p = await prisma.punchItem.findUniqueOrThrow({ where: { id } });
  await ensureSite(s, p.siteId);
  if (action === "DONE") {
    if (isClient(s)) throw new Error("RGS closes punch items; the client verifies");
    if (p.status !== "OPEN") throw new Error("Item is not open");
    await prisma.punchItem.update({ where: { id }, data: { status: "DONE", doneAt: new Date() } });
  } else {
    if (!isClient(s) || isOwnerViewer(s)) throw new Error("Client verifies punch items");
    if (p.status !== "DONE") throw new Error("Only a done item can be verified or reopened");
    await prisma.punchItem.update({ where: { id }, data: action === "VERIFY" ? { status: "VERIFIED" } : { status: "OPEN", doneAt: null } });
  }
  await audit(s, `PUNCH_${action}`, "PunchItem", id, { text: p.text });
  refresh("/handover", `/projects/${p.siteId}`);
}

export async function addPunch(form: FormData) {
  const s = await requireSession();
  const packageId = String(form.get("packageId") ?? "");
  const pkg = await prisma.workPackage.findUniqueOrThrow({ where: { id: packageId } });
  await ensureSite(s, pkg.siteId);
  if (isOwnerViewer(s)) throw new Error("View-only role");
  const text = String(form.get("text") ?? "").trim().slice(0, 300);
  if (text.length < 4) throw new Error("Describe the item");
  const category = form.get("category") === "B" ? "B" : "A";
  const p = await prisma.punchItem.create({ data: { siteId: pkg.siteId, packageId, service: pkg.service, ref: String(form.get("ref") ?? ""), text, category, raisedBy: `${s.user.name} (${s.user.org.name})` } });
  await audit(s, "PUNCH_RAISED", "PunchItem", p.id, { pkg: pkg.number, category });
  if (await agentCanRun("handover-builder")) {
    await recordAction({ agentId: "handover-builder", siteId: pkg.siteId, trigger: "EVENT", live: true, title: `Punch item added to ${pkg.number} (cat ${category}) — assigned to the ${pkg.service.toLowerCase()} supervisor`, titleAr: `أضيف بند ملاحظات إلى ${pkg.number}`, detail: category === "A" ? "Cat A blocks handover; the dossier will regenerate when it is verified." : "Cat B can be closed after handover.", entity: "PunchItem", entityRef: p.id, href: `/handover?pkg=${pkg.id}`, undo: [{ model: "punchItem", id: p.id, op: "delete" }] });
  }
  refresh("/handover", `/projects/${pkg.siteId}`);
}

// ---------------- mobilisation / lifecycle checklist ----------------
export async function setMobItem(id: string, status: "IN_PROGRESS" | "DONE" | "BLOCKED" | "OPEN") {
  const s = await requireSession();
  const m = await prisma.mobilisationItem.findUniqueOrThrow({ where: { id } });
  await ensureSite(s, m.siteId);
  if (isClient(s)) {
    if (m.owner === "RGS" || isOwnerViewer(s) || s.user.role === "CLIENT_INSPECTOR") throw new Error("Only items owned by the client or jointly");
  } else if (!RGS_LEAD.includes(s.user.role) && s.user.role !== "HR" && s.user.role !== "STOREKEEPER") throw new Error("Not allowed");
  await prisma.mobilisationItem.update({ where: { id }, data: { status, doneAt: status === "DONE" ? new Date() : null, evidence: status === "DONE" ? m.evidence || `Confirmed by ${s.user.name}` : m.evidence } });
  await audit(s, "MOB_ITEM_STATUS", "MobilisationItem", id, { code: m.code, status });
  refresh("/lifecycle", `/projects/${m.siteId}`);
}

// ---------------- monthly client feedback ----------------
export async function submitFeedback(form: FormData) {
  const s = await requireSession();
  const siteId = String(form.get("siteId") ?? "");
  await ensureSite(s, siteId);
  if (!isClient(s)) throw new Error("Client feedback only");
  const n = (k: string, max = 5) => Math.max(0, Math.min(max, Math.round(Number(form.get(k) ?? 0))));
  const period = new Date().toISOString().slice(0, 7);
  const data = { safety: n("safety"), quality: n("quality"), schedule: n("schedule"), comms: n("comms"), nps: n("nps", 10), comment: String(form.get("comment") ?? "").slice(0, 600), byName: `${s.user.name} (${s.user.org.name})` };
  if ([data.safety, data.quality, data.schedule, data.comms].some((x) => x < 1)) throw new Error("Score every area 1–5");
  const prev = await prisma.clientFeedback.findFirst({ where: { siteId, period } });
  if (prev) await prisma.clientFeedback.update({ where: { id: prev.id }, data });
  else await prisma.clientFeedback.create({ data: { siteId, period, ...data } });
  await audit(s, "CLIENT_FEEDBACK", "Site", siteId, { period, ...data });
  if (Math.min(data.safety, data.quality, data.schedule, data.comms) <= 2 && (await agentCanRun("escalation"))) {
    await recordAction({ agentId: "escalation", siteId, trigger: "EVENT", live: true, title: `Low client score this month — GM call booked with ${s.user.name}`, titleAr: "تقييم منخفض من العميل — تم حجز مكالمة مع المدير العام", detail: "Any area scored 2 or lower goes straight to the general manager.", entity: "Site", entityRef: siteId, href: `/projects/${siteId}` });
  }
  refresh(`/projects/${siteId}`, "/trust");
}
