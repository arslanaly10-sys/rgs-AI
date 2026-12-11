"use server";
// Purchase orders: raise, approve within the approver's limit, receive goods into stock, match the invoice.
// Goods received on a job's order are posted to that job's costs.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { nextSeq } from "@/lib/numbering";
import { APPROVAL_LIMIT, approvalRefusal, matchInvoice, parsePoLines, PO_RAISERS, sarText, statusAfterReceipt, totals } from "@/lib/purchasing";
import type { ActionResult } from "@/components/ActionForm";

class Refused extends Error { constructor(en: string, public ar: string) { super(en); } }

const staff = async () => {
  const s = await requireSession();
  if (isClient(s) || !PO_RAISERS.includes(s.user.role)) throw new Error("Purchasing staff only");
  return s;
};
const refresh = (id?: string) => { for (const p of ["/purchasing", "/materials", "/profit"]) revalidatePath(p); if (id) revalidatePath(`/purchasing/${id}`); };
const fail = (e: unknown, ar: boolean, en: string, a: string): ActionResult => {
  if (e instanceof Refused) return { error: ar ? e.ar : e.message };
  console.error(e);
  return { error: ar ? a : en };
};
const UNITS = ["pc", "day", "lot"];

export async function raisePo(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await staff();
  const ar = s.lang === "ar";
  try {
    const supplier = await prisma.supplier.findUnique({ where: { id: String(form.get("supplierId") ?? "") } });
    const deliverTo = await prisma.location.findUnique({ where: { id: String(form.get("deliverToId") ?? "") }, include: { site: true } });
    if (!supplier || !deliverTo) throw new Refused("Pick a supplier and where to deliver.", "اختر المورد ومكان التسليم.");
    const contractId = String(form.get("contractId") ?? "") || null;
    if (contractId && !(await prisma.contract.findUnique({ where: { id: contractId } }))) throw new Refused("Unknown job.", "عقد غير معروف.");
    const neededBy = new Date(`${String(form.get("neededBy") ?? "")}T12:00:00`);
    if (isNaN(neededBy.getTime()) || +neededBy < Date.now() - 86_400_000) throw new Refused("Pick the date you need it by, today or later.", "اختر تاريخ الحاجة، اليوم أو بعده.");
    const rows = [0, 1, 2, 3].map((i) => [String(form.get(`item${i}`) ?? ""), String(form.get(`desc${i}`) ?? ""), String(form.get(`qty${i}`) ?? ""), String(form.get(`price${i}`) ?? "")] as [string, string, string, string]);
    const lines = parsePoLines(rows);
    if (!lines) throw new Refused("Each line needs an item or a description, a quantity and a unit price above zero.", "يحتاج كل سطر إلى صنف أو وصف، وكمية، وسعر وحدة أكبر من صفر.");
    const items = await prisma.materialItem.findMany({ where: { id: { in: lines.flatMap((l) => (l.itemId ? [l.itemId] : [])) } } });
    const data = lines.map((l) => {
      const it = items.find((x) => x.id === l.itemId);
      if (l.itemId && !it) throw new Refused("Unknown item.", "صنف غير معروف.");
      const typed = String(form.get(`unit${l.row}`) ?? "");
      return { itemId: l.itemId, description: it ? it.name : l.description, descriptionAr: it ? it.nameAr : "", qty: l.qty, unit: it ? it.unit : UNITS.includes(typed) ? typed : "pc", unitPriceSar: l.unitPriceSar };
    });
    const number = nextSeq("PO-26-", (await prisma.purchaseOrder.findMany({ select: { number: true } })).map((p) => p.number));
    const note = String(form.get("note") ?? "").trim().slice(0, 200);
    const po = await prisma.purchaseOrder.create({ data: { number, supplierId: supplier.id, contractId, deliverToId: deliverTo.id, status: "AWAITING_APPROVAL", requestedById: s.user.id, neededBy, note, lines: { create: data } } });
    const { gross } = totals(data);
    const approver = gross > APPROVAL_LIMIT.RGS_MANAGER ? "Faisal Al-Dossary (administrator)" : "Omar Al-Qahtani (RGS manager)";
    await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: approver, subject: `${number} waiting for your approval: ${sarText(gross)}`, body: `${supplier.name}. Raised by ${s.user.name}. Needed by ${neededBy.toISOString().slice(0, 10)}.` } });
    await audit(s, "PO_RAISED", "PurchaseOrder", number, { supplier: supplier.id, contractId, gross, lines: data.length });
    refresh(po.id);
    const warn = supplier.approved ? "" : ar ? " تنبيه: المورد غير معتمد، ولن يُعتمد الأمر حتى يُعتمد المورد." : " Note: this supplier is not approved yet, so the order cannot be approved until they are.";
    return { ok: (ar ? `أُنشئ ${number} بقيمة ${sarText(gross)} شاملة الضريبة، وأُرسل للاعتماد.` : `${number} raised for ${sarText(gross)} with VAT and sent for approval.`) + warn };
  } catch (e) {
    return fail(e, ar, "Could not raise the order. Try again.", "تعذّر إنشاء الأمر. حاول مرة أخرى.");
  }
}

export async function decidePo(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await requireSession();
  const ar = s.lang === "ar";
  try {
    if (isClient(s)) throw new Error("Not allowed");
    const po = await prisma.purchaseOrder.findUnique({ where: { id: String(form.get("poId") ?? "") }, include: { lines: true, supplier: true } });
    if (!po) throw new Refused("Unknown order.", "أمر غير معروف.");
    const decision = String(form.get("decision") ?? "");
    const { gross } = totals(po.lines);
    if (decision === "reject") {
      if (APPROVAL_LIMIT[s.user.role] === undefined) throw new Refused("Only an RGS manager or the administrator can reject orders.", "يرفض الأوامر مدير RGS أو المسؤول فقط.");
      if (po.status !== "AWAITING_APPROVAL") throw new Refused("This order is not waiting for approval.", "هذا الأمر لا ينتظر الاعتماد.");
      const reason = String(form.get("reason") ?? "").trim().slice(0, 200);
      if (!reason) throw new Refused("Say why it is rejected, so the requester can fix it.", "اذكر سبب الرفض حتى يعالجه مقدم الطلب.");
      await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED", note: `${po.note}${po.note ? " " : ""}Rejected by ${s.user.name}: ${reason}` } });
      await audit(s, "PO_REJECTED", "PurchaseOrder", po.number, { reason });
      refresh(po.id);
      return { ok: ar ? `رُفض ${po.number}.` : `${po.number} rejected.` };
    }
    const why = approvalRefusal({ status: po.status, requestedById: po.requestedById, gross, supplierApproved: po.supplier.approved }, s.user);
    if (why) throw new Refused(why.en, why.ar);
    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "APPROVED", approvedById: s.user.id, approvedAt: new Date() } });
    await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: `${po.supplier.name} <${po.supplier.contact}>`, subject: `Purchase order ${po.number} from RGS`, body: `Please deliver by ${po.neededBy.toISOString().slice(0, 10)}. Total ${sarText(gross)} with VAT. Quote ${po.number} on the delivery note and invoice.` } });
    await audit(s, "PO_APPROVED", "PurchaseOrder", po.number, { gross, limit: APPROVAL_LIMIT[s.user.role] === Infinity ? "none" : APPROVAL_LIMIT[s.user.role] });
    refresh(po.id);
    return { ok: ar ? `اعتُمد ${po.number} وأُرسل إلى المورد.` : `${po.number} approved and sent to the supplier.` };
  } catch (e) {
    return fail(e, ar, "Could not save the decision. Try again.", "تعذّر حفظ القرار. حاول مرة أخرى.");
  }
}

export async function receivePo(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await staff();
  const ar = s.lang === "ar";
  try {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: String(form.get("poId") ?? "") }, include: { lines: true, supplier: true } });
    if (!po) throw new Refused("Unknown order.", "أمر غير معروف.");
    if (!["APPROVED", "PART_RECEIVED"].includes(po.status)) throw new Refused("Goods can only be received on an approved order.", "لا تُستلم البضاعة إلا على أمر معتمد.");
    const got = po.lines.map((l) => ({ l, q: Number(String(form.get(`rcv_${l.id}`) ?? "").trim() || 0) }));
    for (const { l, q } of got) {
      if (!(q >= 0) || l.receivedQty + q > l.qty) throw new Refused(`${l.description}: ${l.qty - l.receivedQty} ${l.unit} still to come. You cannot receive more than was ordered.`, `${l.descriptionAr || l.description}: المتبقي ${l.qty - l.receivedQty}. لا يمكن استلام أكثر من المطلوب.`);
    }
    if (!got.some((g) => g.q > 0)) throw new Refused("Type what arrived on at least one line.", "اكتب ما وصل في سطر واحد على الأقل.");
    const loc = await prisma.location.findUnique({ where: { id: po.deliverToId }, include: { site: true } });
    const value = totals(got.map(({ l, q }) => ({ qty: q, unitPriceSar: l.unitPriceSar }))).net;
    const after = po.lines.map((l) => ({ ...l, receivedQty: l.receivedQty + (got.find((g) => g.l.id === l.id)?.q ?? 0) }));
    const status = statusAfterReceipt(after);
    const match = po.invoiceSar != null ? matchInvoice(po.invoiceSar, after).status : "";
    await prisma.$transaction(async (tx) => {
      for (const { l, q } of got) {
        if (!q) continue;
        await tx.poLine.update({ where: { id: l.id }, data: { receivedQty: { increment: q } } });
        if (l.itemId) await tx.stock.upsert({ where: { itemId_locationId: { itemId: l.itemId, locationId: po.deliverToId } }, update: { expectedQty: { increment: Math.round(q) } }, create: { itemId: l.itemId, locationId: po.deliverToId, expectedQty: Math.round(q) } });
      }
      await tx.purchaseOrder.update({ where: { id: po.id }, data: { status, matchStatus: match } });
      if (po.contractId) await tx.costEntry.create({ data: { contractId: po.contractId, siteId: loc?.siteId ?? null, date: new Date(), category: "MATERIALS", amountSar: value, description: `Goods received on ${po.number}`, descriptionAr: `بضاعة مستلمة على ${po.number}`, source: po.number } });
    });
    await audit(s, "PO_RECEIVED", "PurchaseOrder", po.number, { value, status, lines: got.filter((g) => g.q).map((g) => ({ line: g.l.description, qty: g.q })) });
    refresh(po.id);
    const cost = po.contractId ? (ar ? " سُجّلت التكلفة على العقد." : " Cost posted to the job.") : (ar ? " أُضيفت إلى مخزون الساحة." : " Added to yard stock.");
    return { ok: (ar ? `سُجّل استلام بقيمة ${sarText(value)} قبل الضريبة.` : `Receipt of ${sarText(value)} before VAT recorded.`) + cost };
  } catch (e) {
    return fail(e, ar, "Could not record the receipt. Try again.", "تعذّر تسجيل الاستلام. حاول مرة أخرى.");
  }
}

export async function recordInvoice(_: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await requireSession();
  const ar = s.lang === "ar";
  try {
    if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Refused("Only a manager or the administrator records supplier invoices.", "يسجّل فواتير الموردين المدير أو المسؤول فقط.");
    const po = await prisma.purchaseOrder.findUnique({ where: { id: String(form.get("poId") ?? "") }, include: { lines: true, supplier: true } });
    if (!po) throw new Refused("Unknown order.", "أمر غير معروف.");
    if (!["PART_RECEIVED", "RECEIVED"].includes(po.status)) throw new Refused("Nothing has been received on this order yet, so there is nothing to match the invoice to.", "لم يُستلم شيء على هذا الأمر بعد، فلا يوجد ما تُطابق به الفاتورة.");
    const invoiceNo = String(form.get("invoiceNo") ?? "").trim().slice(0, 40);
    const amount = Number(String(form.get("amount") ?? "").replace(/,/g, ""));
    if (!invoiceNo || !(amount > 0) || amount > 1e8) throw new Refused("Type the invoice number and its total with VAT.", "اكتب رقم الفاتورة وإجماليها شاملاً الضريبة.");
    const m = matchInvoice(amount, po.lines);
    const now = new Date();
    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { invoiceNo, invoiceSar: amount, invoiceAt: now, matchStatus: m.status } });
    await audit(s, "PO_INVOICE", "PurchaseOrder", po.number, { invoiceNo, amount, due: m.due, diff: m.diff, match: m.status });
    refresh(po.id);
    if (m.status === "MATCHED") {
      const pay = new Date(now.getTime() + po.supplier.paymentDays * 86_400_000).toISOString().slice(0, 10);
      return { ok: ar ? `الفاتورة مطابقة لما استُلم. تُدفع في ${pay}.` : `The invoice matches what was received. Pay by ${pay} (${po.supplier.paymentDays} days).` };
    }
    return { error: ar ? `غير مطابقة: الفاتورة ${sarText(amount)} وقيمة المستلم ${sarText(m.due)} شاملة الضريبة. أوقف الدفع واطلب إشعاراً دائناً أو تسليم الباقي.` : `Does not match: the invoice is ${sarText(amount)} but goods received are worth ${sarText(m.due)} with VAT. Hold payment and ask for a credit note or the rest of the goods.` };
  } catch (e) {
    return fail(e, ar, "Could not record the invoice. Try again.", "تعذّر تسجيل الفاتورة. حاول مرة أخرى.");
  }
}
