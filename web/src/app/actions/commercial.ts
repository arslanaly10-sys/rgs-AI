"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { buildValuation, monthStart, monthEnd } from "@/lib/commercial";
import { agentCanRun, recordAction } from "@/lib/agents";
import { invoiceAmounts } from "@/lib/zatca";

const RGS_COMM = ["ADMIN", "RGS_MANAGER"];

async function valFor(id: string) {
  const s = await requireSession();
  const v = await prisma.valuation.findUniqueOrThrow({ where: { id }, include: { contract: true } });
  if (isClient(s) && v.contract.clientId !== s.user.orgId) throw new Error("Not your contract");
  return { s, v };
}
const done = (id?: string) => { revalidatePath("/commercial"); revalidatePath("/billing"); revalidatePath("/statement"); if (id) revalidatePath(`/commercial/valuations/${id}`); };

/** Create or refresh this month's draft valuation from live data. */
export async function refreshDraft(contractId: string) {
  const s = await requireSession();
  if (!RGS_COMM.includes(s.user.role)) throw new Error("Commercial team only");
  const from = monthStart(new Date()), to = monthEnd(new Date());
  const existing = await prisma.valuation.findFirst({ where: { contractId, periodStart: from } });
  if (existing && existing.status !== "DRAFT") throw new Error("This month is already submitted");
  const v = await buildValuation(prisma, contractId, from, new Date());
  const c = await prisma.contract.findUniqueOrThrow({ where: { id: contractId } });
  const data = { lines: v.lines, grossSar: v.gross, retentionSar: v.retention, netSar: v.net };
  const id = existing?.id ?? `val-${contractId}-${from.getFullYear()}${from.getMonth() + 1}`;
  if (existing) await prisma.valuation.update({ where: { id }, data });
  else await prisma.valuation.create({ data: { id, number: `VAL-${c.code.split("-")[0]}-${from.getFullYear()}${String(from.getMonth() + 1).padStart(2, "0")}`, contractId, periodStart: from, periodEnd: to, status: "DRAFT", ...data } });
  await audit(s, "VALUATION_DRAFTED", "Valuation", id, { gross: v.gross, lines: v.lines.length });
  done(id);
}

export async function submitValuation(id: string) {
  const { s, v } = await valFor(id);
  if (!RGS_COMM.includes(s.user.role) || v.status !== "DRAFT") throw new Error("Not allowed");
  await prisma.valuation.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: new Date() } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: `${v.contract.clientId} contract approvers`, subject: `${v.number} submitted for certification`, body: `Monthly valuation SAR ${Math.round(v.grossSar).toLocaleString("en-US")} (gross) awaits certification in the RGS portal.` } });
  await audit(s, "VALUATION_SUBMITTED", "Valuation", id);
  done(id);
}

export async function certifyValuation(id: string, approve: boolean, form: FormData) {
  const { s, v } = await valFor(id);
  if (!isClient(s) || !(s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver")) throw new Error("Client approver only");
  if (v.status !== "SUBMITTED") throw new Error("Not awaiting certification");
  const comment = String(form.get("comment") ?? "").slice(0, 500) || null;
  await prisma.valuation.update({ where: { id }, data: approve ? { status: "CERTIFIED", certifiedAt: new Date(), certifiedById: s.user.id, comment } : { status: "DRAFT", comment: comment ?? "Returned for correction" } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "RGS commercial team", subject: `${v.number} ${approve ? "certified" : "returned"}`, body: comment ?? "" } });
  await audit(s, approve ? "VALUATION_CERTIFIED" : "VALUATION_RETURNED", "Valuation", id, { comment });
  done(id);
}

export async function invoiceValuation(id: string) {
  const { s, v } = await valFor(id);
  if (!RGS_COMM.includes(s.user.role) || v.status !== "CERTIFIED") throw new Error("Not allowed");
  const n = await prisma.valuation.count({ where: { invoiceNo: { not: null } } });
  const invoiceNo = `INV-RGS-${26100 + n}`;
  await prisma.valuation.update({ where: { id }, data: { status: "INVOICED", invoiceNo, invoicedAt: new Date() } });
  await prisma.erpSync.create({ data: { direction: "OUTBOUND", entity: `Invoice ${invoiceNo} (ZATCA e-invoice, simulated)`, records: 1, status: "OK" } });
  await audit(s, "INVOICE_ISSUED", "Valuation", id, { invoiceNo });
  if (await agentCanRun("zatca-invoicer")) {
    const amt = invoiceAmounts(v.netSar);
    const site = await prisma.site.findFirst({ where: { contractId: v.contractId }, select: { id: true } });
    await recordAction({
      agentId: "zatca-invoicer", siteId: site?.id, trigger: "EVENT", live: true,
      title: `${invoiceNo} issued — SAR ${amt.total.toLocaleString("en-US")} incl. VAT, QR generated, posted to Oracle AR and the client's procurement portal`,
      titleAr: `صدرت الفاتورة ${invoiceNo} مع رمز QR`,
      detail: "Built from the certified valuation only; amounts are never changed by the agent. Clearance with ZATCA Fatoora is simulated in the demo.",
      entity: "Valuation", entityRef: v.id, href: `/billing/${v.id}`,
    });
  }
  done(id);
}

export async function markPaid(id: string) {
  const { s, v } = await valFor(id);
  if (!RGS_COMM.includes(s.user.role) || v.status !== "INVOICED") throw new Error("Not allowed");
  await prisma.valuation.update({ where: { id }, data: { status: "PAID", paidAt: new Date() } });
  await audit(s, "INVOICE_PAID", "Valuation", id);
  done(id);
}
