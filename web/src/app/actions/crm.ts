"use server";
// Business development: tender pipeline for RGS management.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";
import { nextSeq } from "@/lib/numbering";

import { STAGES } from "@/lib/crm";
const DEFAULT_P: Record<string, number> = { LEAD: 10, QUALIFY: 25, BID: 40, SUBMITTED: 50, NEGOTIATE: 70, WON: 100, LOST: 0 };
async function mgr() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("RGS management only");
  return s;
}

export async function addOpportunity(form: FormData) {
  const s = await mgr();
  const title = String(form.get("title") ?? "").trim();
  const client = String(form.get("client") ?? "").trim();
  if (title.length < 4 || client.length < 2) throw new Error("Client and title required");
  const yy = String(new Date().getFullYear()).slice(2);
  const taken = (await prisma.opportunity.findMany({ select: { number: true } })).map((o) => o.number);
  const number = nextSeq(`OPP-${yy}-`, taken, 3);
  const due = String(form.get("bidDue") ?? "");
  const o = await prisma.opportunity.create({ data: {
    number, client, title, service: String(form.get("service") ?? "Scaffolding"), valueSar: Number(form.get("valueSar") ?? 0) || 0, probability: 10, stage: "LEAD",
    bidDue: due ? new Date(`${due}T12:00:00`) : null, owner: s.user.name, source: String(form.get("source") ?? "Tender board"),
    checklist: ["Saudi Aramco vendor registration (category)", "IKTVA score submitted", "Nitaqat band (Platinum / High Green)", "ZATCA & Zakat certificates valid", "ISO 9001 / 45001 / 14001 certificates", "HSE plan and last-3-year TRIR", "Scaffold inspector CITB / CISRS certificates", "Technical proposal and method statements", "Commercial: rates, hire and VO schedule", "Bid bond / bank guarantee"].map((item, i) => ({ item, done: i < 5 })),
  } });
  await audit(s, "OPPORTUNITY_ADDED", "Opportunity", o.id, { number });
  revalidatePath("/crm");
}

export async function moveOpportunity(id: string, form: FormData) {
  const s = await mgr();
  const stage = String(form.get("stage") ?? "");
  if (!STAGES.includes(stage)) throw new Error("Bad stage");
  const o = await prisma.opportunity.findUniqueOrThrow({ where: { id } });
  const lostReason = stage === "LOST" ? String(form.get("lostReason") ?? "").trim() || "Not given" : null;
  await prisma.opportunity.update({ where: { id }, data: { stage, probability: DEFAULT_P[stage], lostReason } });
  await audit(s, "OPPORTUNITY_STAGE", "Opportunity", id, { from: o.stage, to: stage });
  if (stage === "WON" && (await agentCanRun("client-briefing"))) {
    await recordAction({ agentId: "client-briefing", trigger: "EVENT", live: true, title: `${o.number} won (${o.client}) — mobilisation checklist and client portal workspace prepared`, titleAr: `فوز بالفرصة ${o.number} — تم تجهيز قائمة التجهيز ومساحة العميل`, detail: "Pre-mobilisation items copied from the lifecycle template; client admin invite is ready to send once the contract is signed.", entity: "Opportunity", entityRef: o.id, href: "/crm", undo: [{ model: "opportunity", id: o.id, op: "update", data: { stage: o.stage, probability: o.probability } }] });
  }
  revalidatePath("/crm");
}

export async function toggleCheck(id: string, idx: number) {
  const s = await mgr();
  const o = await prisma.opportunity.findUniqueOrThrow({ where: { id } });
  const cl = (o.checklist as { item: string; done: boolean }[]).map((c, i) => (i === idx ? { ...c, done: !c.done } : c));
  await prisma.opportunity.update({ where: { id }, data: { checklist: cl } });
  await audit(s, "TENDER_CHECK", "Opportunity", id, { idx });
  revalidatePath("/crm");
}
