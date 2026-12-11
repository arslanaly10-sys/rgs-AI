import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { APPROVAL_LIMIT, approvalRefusal, matchInvoice, MATCH_LABEL, PO_RAISERS, PO_STATUS, receivedTotals, totals } from "@/lib/purchasing";
import { decidePo, receivePo, recordInvoice } from "@/app/actions/purchasing";
import { ActionForm } from "@/components/ActionForm";
import { PrintButton } from "@/app/tag/[id]/PrintButton";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime, sar } from "@/components/ui";

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  if (isClient(s) || !PO_RAISERS.includes(s.user.role)) notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const po = await prisma.purchaseOrder.findUnique({ where: { id }, include: { lines: true, supplier: true, contract: true } });
  if (!po) notFound();
  const [loc, people] = await Promise.all([
    prisma.location.findUnique({ where: { id: po.deliverToId }, include: { site: true } }),
    prisma.user.findMany({ where: { id: { in: [po.requestedById, po.approvedById ?? ""] } }, select: { id: true, name: true, nameAr: true } }),
  ]);
  const who = (uid: string | null) => { const u = people.find((x) => x.id === uid); return u ? (ar ? u.nameAr : u.name) : ""; };
  const t = totals(po.lines), got = receivedTotals(po.lines);
  const st = PO_STATUS[po.status];
  const refusal = po.status === "AWAITING_APPROVAL" ? approvalRefusal({ status: po.status, requestedById: po.requestedById, gross: t.gross, supplierApproved: po.supplier.approved }, s.user) : null;
  const canDecide = APPROVAL_LIMIT[s.user.role] !== undefined && po.status === "AWAITING_APPROVAL";
  const canReceive = ["APPROVED", "PART_RECEIVED"].includes(po.status);
  const canInvoice = ["ADMIN", "RGS_MANAGER"].includes(s.user.role) && ["PART_RECEIVED", "RECEIVED"].includes(po.status);
  const m = po.invoiceSar != null ? matchInvoice(po.invoiceSar, po.lines) : null;
  const field = "rounded-md border border-line bg-white px-2 py-1.5 text-sm";

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={`${L("Purchase order", "أمر شراء")} ${po.number}`} sub={ar ? po.supplier.nameAr : po.supplier.name}
        actions={<><PrintButton className="" label={L("Print", "طباعة")} /><Btn href="/purchasing" variant="secondary">{L("Back", "رجوع")}</Btn></>} />
      <Card>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted">{L("Status", "الحالة")}</dt><dd><Pill tone={st.tone}>{ar ? st.ar : st.en}</Pill></dd></div>
          <div><dt className="text-xs text-muted">{L("For", "لصالح")}</dt><dd>{po.contract ? <><span className="font-mono">{po.contract.code}</span> {ar ? po.contract.titleAr : po.contract.title}</> : L("Yard stock", "مخزون الساحة")}</dd></div>
          <div><dt className="text-xs text-muted">{L("Deliver to", "التسليم إلى")}</dt><dd>{loc ? (ar ? loc.nameAr : loc.name) : ""}, {L("by", "بحلول")} {fmtDate(po.neededBy, s.lang)}</dd></div>
          <div><dt className="text-xs text-muted">{L("Raised by", "أنشأه")}</dt><dd>{who(po.requestedById)}, {fmtDate(po.createdAt, s.lang)}</dd></div>
          <div><dt className="text-xs text-muted">{L("Approved by", "اعتمده")}</dt><dd>{po.approvedById ? `${who(po.approvedById)}, ${fmtDateTime(po.approvedAt, s.lang)}` : L("Not yet", "ليس بعد")}</dd></div>
          <div><dt className="text-xs text-muted">{L("Supplier", "المورد")}</dt><dd>{po.supplier.approved ? L("On the approved list", "في القائمة المعتمدة") : <Pill tone="bad">{L("Not approved", "غير معتمد")}</Pill>}, {L(`pays in ${po.supplier.paymentDays} days`, `الدفع خلال ${po.supplier.paymentDays} يوماً`)}</dd></div>
        </dl>
        {po.note && <p className="mt-3 border-t border-line pt-3 text-sm">{po.note}</p>}
      </Card>

      <Card className="mt-4" title={L("Lines", "الأسطر")}>
        <ActionForm action={receivePo}>
          <input type="hidden" name="poId" value={po.id} />
          <Table head={[L("Item", "الصنف"), L("Ordered", "المطلوب"), L("Unit price", "سعر الوحدة"), L("Line total", "إجمالي السطر"), L("Received", "المستلم"), ...(canReceive ? [L("Arrived now", "وصل الآن")] : [])]}>
            {po.lines.map((l) => (
              <tr key={l.id}>
                <Td><div>{ar ? l.descriptionAr || l.description : l.description}</div>{l.itemId && <div className="font-mono text-xs text-muted">{l.itemId}</div>}</Td>
                <Td className="tabular">{l.qty} {l.unit}</Td>
                <Td className="tabular">{sar(l.unitPriceSar)}</Td>
                <Td className="tabular">{sar(l.qty * l.unitPriceSar)}</Td>
                <Td className={`tabular ${l.receivedQty < l.qty && po.status !== "AWAITING_APPROVAL" && po.status !== "CANCELLED" ? "text-amber-800" : ""}`}>{l.receivedQty}</Td>
                {canReceive && <Td>{l.receivedQty < l.qty ? <input name={`rcv_${l.id}`} inputMode="decimal" dir="ltr" placeholder="0" aria-label={L(`Arrived now: ${l.description}`, `وصل الآن: ${l.descriptionAr || l.description}`)} className={`${field} w-24`} /> : <Pill tone="good">{L("All in", "اكتمل")}</Pill>}</Td>}
              </tr>
            ))}
          </Table>
          <dl className="mt-3 grid justify-end gap-1 text-sm">
            <div className="flex justify-between gap-8"><dt className="text-muted">{L("Before VAT", "قبل الضريبة")}</dt><dd className="tabular">{sar(t.net)}</dd></div>
            <div className="flex justify-between gap-8"><dt className="text-muted">{L("VAT 15%", "ضريبة القيمة المضافة 15%")}</dt><dd className="tabular">{sar(t.vat)}</dd></div>
            <div className="flex justify-between gap-8 font-semibold"><dt>{L("Total", "الإجمالي")}</dt><dd className="tabular">{sar(t.gross)}</dd></div>
            <div className="flex justify-between gap-8 text-muted"><dt>{L("Received so far, with VAT", "المستلم حتى الآن، مع الضريبة")}</dt><dd className="tabular">{sar(got.gross)}</dd></div>
          </dl>
          {canReceive && <div className="no-print mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3"><Btn>{L("Record goods received", "تسجيل استلام البضاعة")}</Btn><span className="text-xs text-muted">{po.contract ? L("Stock items go into stock where delivered, and the value is charged to the job.", "تدخل أصناف المخزون في مكان التسليم، وتُحمّل القيمة على العقد.") : L("Stock items go into yard stock.", "تدخل أصناف المخزون إلى الساحة.")}</span></div>}
        </ActionForm>
      </Card>

      {po.status === "AWAITING_APPROVAL" && (
        <Card className="no-print mt-4" title={L("Approval", "الاعتماد")}>
          {refusal ? <p className="text-sm">{ar ? refusal.ar : refusal.en}</p> : <p className="text-sm">{L("You can approve this order. Approving sends it to the supplier.", "يمكنك اعتماد هذا الأمر. الاعتماد يرسله إلى المورد.")}</p>}
          {canDecide && (
            <div className="mt-3 flex flex-wrap gap-4">
              <ActionForm action={decidePo} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="poId" value={po.id} /><input type="hidden" name="decision" value="approve" />
                <Btn>{L("Approve and send", "اعتماد وإرسال")}</Btn>
              </ActionForm>
              <ActionForm action={decidePo} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="poId" value={po.id} /><input type="hidden" name="decision" value="reject" />
                <label className="text-xs text-muted">{L("Reason to reject", "سبب الرفض")}<input name="reason" maxLength={200} className={`${field} mt-0.5 block w-60`} /></label>
                <Btn variant="secondary">{L("Reject", "رفض")}</Btn>
              </ActionForm>
            </div>
          )}
        </Card>
      )}

      {(canInvoice || po.invoiceNo) && (
        <Card className="no-print mt-4" title={L("Supplier invoice", "فاتورة المورد")}>
          {po.invoiceNo && m && (
            <div className="mb-3 text-sm">
              <p><span className="font-mono">{po.invoiceNo}</span>, {sar(po.invoiceSar ?? 0)} {L("received", "استُلمت")} {fmtDate(po.invoiceAt, s.lang)}. <Pill tone={MATCH_LABEL[m.status].tone}>{ar ? MATCH_LABEL[m.status].ar : MATCH_LABEL[m.status].en}</Pill></p>
              {m.status === "MISMATCH" && <p className="mt-1">{L(`Goods received are worth ${sar(m.due)} with VAT, so the invoice is ${sar(Math.abs(m.diff))} ${m.diff > 0 ? "too high" : "too low"}. Hold payment until the supplier sends a credit note or delivers the rest.`, `قيمة المستلم ${sar(m.due)} مع الضريبة، فالفاتورة ${m.diff > 0 ? "أعلى" : "أقل"} بمقدار ${sar(Math.abs(m.diff))}. أوقف الدفع حتى يرسل المورد إشعاراً دائناً أو يسلّم الباقي.`)}</p>}
              {m.status === "MATCHED" && po.invoiceAt && <p className="mt-1">{L("Pay by", "الدفع بحلول")} {fmtDate(new Date(po.invoiceAt.getTime() + po.supplier.paymentDays * 86_400_000), s.lang)}.</p>}
            </div>
          )}
          {canInvoice && (
            <ActionForm action={recordInvoice} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="poId" value={po.id} />
              <label className="text-xs text-muted">{L("Invoice number", "رقم الفاتورة")}<input name="invoiceNo" required maxLength={40} defaultValue={po.invoiceNo} dir="ltr" className={`${field} mt-0.5 block w-44`} /></label>
              <label className="text-xs text-muted">{L("Total with VAT (SAR)", "الإجمالي مع الضريبة (ريال)")}<input name="amount" required inputMode="decimal" dir="ltr" defaultValue={po.invoiceSar ?? ""} className={`${field} mt-0.5 block w-36`} /></label>
              <Btn variant="secondary">{po.invoiceNo ? L("Update and check again", "تحديث وإعادة الفحص") : L("Check the invoice", "فحص الفاتورة")}</Btn>
              <p className="w-full text-xs text-muted">{L("The invoice is checked against what was ordered and what actually arrived. It must be within 1% of the value received.", "تُطابق الفاتورة بما طُلب وما وصل فعلاً، ويجب أن تكون ضمن 1% من قيمة المستلم.")}</p>
            </ActionForm>
          )}
        </Card>
      )}
    </div>
  );
}
