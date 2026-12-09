"use server";
// Client-side invoice handling: approve for payment (mirrors Ariba / iSupplier approval) or raise a query.
// The payment-chaser agent stops chasing on approval and routes queries to the quantity surveyor.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";
import { invoiceAmounts } from "@/lib/zatca";

async function invoiceFor(id: string) {
  const s = await requireSession();
  const v = await prisma.valuation.findUniqueOrThrow({ where: { id }, include: { contract: { include: { sites: { take: 1 } } } } });
  if (isClient(s) && (v.contract.clientId !== s.user.orgId || s.user.clientRole === "owner_viewer")) throw new Error("Not your invoice");
  if (!v.invoiceNo) throw new Error("Not invoiced");
  return { s, v };
}
const payer = (role: string, clientRole: string | null) => role === "CLIENT_ADMIN" || ["finance", "approver", "admin"].includes(clientRole ?? "");
const refresh = (id: string) => { revalidatePath("/billing"); revalidatePath(`/billing/${id}`); revalidatePath("/statement"); };

export async function approveForPayment(id: string) {
  const { s, v } = await invoiceFor(id);
  if (!isClient(s) || !payer(s.user.role, s.user.clientRole)) throw new Error("Client finance or approver only");
  if (v.status !== "INVOICED" || v.payApprovedAt) throw new Error("Nothing to approve");
  await prisma.valuation.update({ where: { id }, data: { payApprovedAt: new Date(), payApprovedBy: `${s.user.name} (${s.user.org.name})`, queryNote: null, queryAt: null } });
  await audit(s, "INVOICE_APPROVED_FOR_PAYMENT", "Valuation", id, { invoiceNo: v.invoiceNo });
  if (await agentCanRun("payment-chaser")) {
    const due = new Date((v.invoicedAt ?? new Date()).getTime() + v.contract.paymentTermsDays * 86_400_000);
    await recordAction({
      agentId: "payment-chaser", siteId: v.contract.sites[0]?.id, trigger: "EVENT", live: true,
      title: `${v.invoiceNo} approved for payment by ${s.user.name} — reminders stopped, receipt expected ${due.toISOString().slice(0, 10)}`,
      titleAr: `اعتُمدت ${v.invoiceNo} للدفع — أوقفت التذكيرات`,
      detail: "Approval mirrored to Oracle AR; the cash forecast now counts this invoice as committed.",
      entity: "Valuation", entityRef: v.id, href: `/billing/${v.id}`,
      undo: [{ model: "valuation", id: v.id, op: "update", data: { payApprovedAt: null, payApprovedBy: null } }],
    });
  }
  refresh(id);
}

export async function queryInvoice(id: string, form: FormData) {
  const { s, v } = await invoiceFor(id);
  if (!isClient(s) || !payer(s.user.role, s.user.clientRole)) throw new Error("Client finance or approver only");
  const note = String(form.get("note") ?? "").trim().slice(0, 600);
  if (note.length < 5) throw new Error("Describe the query");
  await prisma.valuation.update({ where: { id }, data: { queryNote: note, queryAt: new Date() } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Tariq Mahmood (RGS quantity surveyor)", subject: `Query on ${v.invoiceNo} from ${s.user.org.name}`, body: note } });
  await audit(s, "INVOICE_QUERY", "Valuation", id, { note });
  if (await agentCanRun("payment-chaser")) {
    const amt = invoiceAmounts(v.netSar);
    await recordAction({
      agentId: "payment-chaser", siteId: v.contract.sites[0]?.id, trigger: "EVENT", live: true,
      title: `Query on ${v.invoiceNo} (SAR ${amt.total.toLocaleString("en-US")}) — reminders paused, sent to the QS with the valuation evidence`,
      titleAr: `استفسار على ${v.invoiceNo} — أوقفت التذكيرات وأُحيل للمساح`,
      detail: `“${note}” — target reply within 2 working days.`, entity: "Valuation", entityRef: v.id, href: `/billing/${v.id}`,
    });
  }
  refresh(id);
}

export async function resolveQuery(id: string, form: FormData) {
  const { s, v } = await invoiceFor(id);
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("RGS commercial only");
  const answer = String(form.get("answer") ?? "").trim().slice(0, 600);
  if (answer.length < 3) throw new Error("Give an answer");
  await prisma.valuation.update({ where: { id }, data: { queryNote: null, queryAt: null, comment: `${v.comment ? `${v.comment}\n` : ""}Query answered by ${s.user.name}: ${answer}` } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: `Client finance (${v.contract.code})`, subject: `Re: query on ${v.invoiceNo}`, body: answer } });
  await audit(s, "INVOICE_QUERY_ANSWERED", "Valuation", id, { answer });
  refresh(id);
}
