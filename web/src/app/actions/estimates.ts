"use server";
// Estimating: take-off, cost build-up, priced quote, and the bid outcome. RGS management only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { audit } from "@/lib/audit";
import { nextSeq } from "@/lib/numbering";
import { CONDITIONS, priceEstimate, sanitizeLine, type Condition } from "@/lib/estimate";

async function mgr() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("RGS management only");
  return s;
}
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export async function createEstimate(form: FormData) {
  const s = await mgr();
  const oppId = String(form.get("opportunityId") ?? "") || null;
  const opp = oppId ? await prisma.opportunity.findUnique({ where: { id: oppId } }) : null;
  const yy = String(new Date().getFullYear()).slice(2);
  const taken = (await prisma.estimate.findMany({ select: { number: true } })).map((e) => e.number);
  const number = nextSeq(`EST-${yy}-`, taken, 3);
  const e = await prisma.estimate.create({ data: {
    number, opportunityId: opp?.id ?? null, client: opp?.client ?? (String(form.get("client") ?? "").trim() || "New client"),
    title: opp?.title ?? (String(form.get("title") ?? "").trim() || "New estimate"), condition: "PLANT", preparedBy: s.user.name,
    lines: [{ kind: "SCAFFOLD", desc: "Access scaffold", l: 10, w: 2, h: 12, count: 1, weeks: 6 }],
  } });
  await audit(s, "ESTIMATE_CREATED", "Estimate", e.id, { number });
  redirect(`/estimates/${e.id}`);
}

export async function saveEstimate(id: string, payload: string) {
  const s = await mgr();
  const e = await prisma.estimate.findUniqueOrThrow({ where: { id } });
  if (e.status === "WON" || e.status === "LOST") throw new Error("This estimate is closed");
  const raw = JSON.parse(payload) as Record<string, unknown>;
  const lines = (Array.isArray(raw.lines) ? raw.lines : []).slice(0, 60).map(sanitizeLine).filter((x) => x !== null);
  const condition = (typeof raw.condition === "string" && raw.condition in CONDITIONS ? raw.condition : e.condition) as Condition;
  const settings = {
    labourRate: clamp(raw.labourRateSar, 10, 400, e.labourRateSar), condition,
    overheadPct: clamp(raw.overheadPct, 0, 40, e.overheadPct), riskPct: clamp(raw.riskPct, 0, 30, e.riskPct), marginPct: clamp(raw.marginPct, 0, 60, e.marginPct),
  };
  const p = priceEstimate(lines, settings);
  await prisma.estimate.update({ where: { id }, data: {
    title: String(raw.title ?? e.title).slice(0, 200) || e.title, client: String(raw.client ?? e.client).slice(0, 120) || e.client,
    location: String(raw.location ?? e.location).slice(0, 160), condition, lines,
    labourRateSar: settings.labourRate, overheadPct: settings.overheadPct, riskPct: settings.riskPct, marginPct: settings.marginPct,
    costSar: Math.round(p.cost), priceSar: Math.round(p.price), manHours: Math.round(p.manHours),
  } });
  await audit(s, "ESTIMATE_SAVED", "Estimate", id, { price: Math.round(p.price) });
  revalidatePath(`/estimates/${id}`);
  revalidatePath("/estimates");
}

export async function setEstimateStatus(id: string, form: FormData) {
  const s = await mgr();
  const status = String(form.get("status") ?? "");
  if (!["SENT", "WON", "LOST", "DRAFT"].includes(status)) throw new Error("Bad status");
  const e = await prisma.estimate.findUniqueOrThrow({ where: { id } });
  const now = new Date();
  const winner = Number(form.get("winnerPriceSar") ?? 0);
  await prisma.estimate.update({ where: { id }, data: {
    status,
    sentAt: status === "SENT" ? now : status === "DRAFT" ? null : e.sentAt ?? now,
    validUntil: status === "SENT" ? new Date(now.getTime() + 30 * 86_400_000) : e.validUntil,
    decidedAt: status === "WON" || status === "LOST" ? now : null,
    lostReason: status === "LOST" ? String(form.get("lostReason") ?? "").slice(0, 200) || "Not given" : null,
    winnerPriceSar: status === "LOST" && Number.isFinite(winner) && winner > 0 ? winner : null,
  } });
  // keep the tender in step with its quote
  if (e.opportunityId && (status === "SENT" || status === "WON" || status === "LOST")) {
    const stage = status === "SENT" ? "SUBMITTED" : status;
    const o = await prisma.opportunity.findUnique({ where: { id: e.opportunityId } });
    if (o && !["WON", "LOST"].includes(o.stage)) await prisma.opportunity.update({ where: { id: o.id }, data: {
      stage, probability: status === "WON" ? 100 : status === "LOST" ? 0 : Math.max(o.probability, 50), valueSar: e.priceSar || o.valueSar,
      ...(status === "LOST" ? { lostReason: String(form.get("lostReason") ?? "") || null } : {}),
    } });
  }
  await audit(s, `ESTIMATE_${status}`, "Estimate", id, { number: e.number });
  revalidatePath(`/estimates/${id}`);
  revalidatePath("/estimates");
  revalidatePath("/crm");
}
