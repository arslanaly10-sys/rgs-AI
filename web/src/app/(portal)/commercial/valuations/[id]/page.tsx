import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime, sar } from "@/components/ui";
import { PrintButton } from "@/app/tag/[id]/PrintButton";
import { VAL_STATUS, type ValLine } from "@/lib/commercial";
import { SERVICES } from "@/lib/services";
import { certifyValuation, invoiceValuation, markPaid, submitValuation } from "@/app/actions/commercial";
import { none } from "@/lib/i18n";

export default async function ValuationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const v = await prisma.valuation.findUnique({ where: { id }, include: { contract: { include: { client: true } } } });
  const client = isClient(s);
  if (!v || (client && v.contract.clientId !== s.user.orgId) || (!client && !["ADMIN", "RGS_MANAGER"].includes(s.user.role))) notFound();
  const rgs = !client;
  const approver = client && (s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver");
  const lines = v.lines as ValLine[];
  const groups = new Map<string, ValLine[]>();
  for (const l of lines) groups.set(l.service, [...(groups.get(l.service) ?? []), l]);
  const svcName = (k: string) => (k === "VARIATION" ? L("Approved variations", "أوامر التغيير المعتمدة") : ar ? SERVICES[k as keyof typeof SERVICES]?.ar ?? k : SERVICES[k as keyof typeof SERVICES]?.en ?? k);
  const unit = (u: string) => u.replace("m3-week", "m³ per week").replace("m3", "m³").replace("m2", "m²");
  const vat = v.netSar * 0.15;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`${v.number}`} sub={`${v.contract.code}, ${v.contract.client.name}, ${fmtDate(v.periodStart, s.lang)} → ${fmtDate(new Date(v.periodEnd.getTime() - 1), s.lang)}`}
        actions={<><PrintButton className="" label={L("Print / save PDF", "طباعة / حفظ PDF")} /><Btn href={`/commercial?c=${v.contractId}`} variant="secondary">{L("Back", "رجوع")}</Btn></>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Pill tone={VAL_STATUS[v.status].tone}>{ar ? VAL_STATUS[v.status].ar : VAL_STATUS[v.status].en}</Pill>
        {v.submittedAt && <span className="text-xs text-muted">{L("Submitted", "أُرسل")} {fmtDateTime(v.submittedAt, s.lang)}</span>}
        {v.certifiedAt && <span className="text-xs text-muted">{L("Certified", "اعتُمد")} {fmtDateTime(v.certifiedAt, s.lang)}</span>}
        {v.invoiceNo && <span className="text-xs text-muted">{L("Invoice", "الفاتورة")} <b className="font-mono">{v.invoiceNo}</b> {fmtDate(v.invoicedAt, s.lang)}</span>}
        {v.comment && <span className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900" dir="auto">{v.comment}</span>}
      </div>

      {Array.from(groups.entries()).map(([k, ls]) => (
        <Card key={k} className="mb-3" title={svcName(k)} actions={<span className="tabular text-sm font-semibold">{sar(ls.reduce((a, l) => a + l.amount, 0))}</span>}>
          <Table head={[L("Code", "الرمز"), L("Description", "الوصف"), L("Basis", "الأساس"), L("Qty", "الكمية"), L("Unit", "الوحدة"), L("Rate", "السعر"), L("Amount (SAR)", "المبلغ (ريال)")]}>
            {ls.map((l, i) => (
              <tr key={i}><Td className="font-mono text-xs">{l.code}</Td><Td className="text-sm">{l.description}</Td><Td className="text-xs text-muted">{l.ref ?? none(s.lang)}</Td><Td className="tabular">{l.qty.toLocaleString("en-US")}</Td><Td className="text-xs">{unit(l.unit)}</Td><Td className="tabular">{l.rate.toLocaleString("en-US")}</Td><Td className="tabular font-medium">{l.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}</Td></tr>
            ))}
          </Table>
        </Card>
      ))}

      <Card className="mb-4">
        <dl className="ms-auto grid max-w-sm grid-cols-2 gap-y-1 text-sm">
          <dt>{L("Gross this period", "إجمالي الفترة")}</dt><dd className="tabular text-end">{sar(v.grossSar)}</dd>
          <dt className="text-muted">{L(`Retention (${v.contract.retentionPct}%)`, `المحتجز (${v.contract.retentionPct}%)`)}</dt><dd className="tabular text-end text-muted">− {sar(v.retentionSar)}</dd>
          <dt className="font-semibold">{L("Net due", "الصافي المستحق")}</dt><dd className="tabular text-end font-semibold">{sar(v.netSar)}</dd>
          <dt className="text-muted">{L("VAT 15% (on invoice)", "ضريبة القيمة المضافة 15% (في الفاتورة)")}</dt><dd className="tabular text-end text-muted">{sar(vat)}</dd>
          <dt className="font-semibold">{L("Invoice total", "إجمالي الفاتورة")}</dt><dd className="tabular text-end font-semibold">{sar(v.netSar + vat)}</dd>
        </dl>
      </Card>

      <div className="no-print flex flex-wrap gap-2">
        {rgs && v.status === "DRAFT" && <form action={submitValuation.bind(null, v.id)}><Btn>{L("Submit to client for certification", "إرسال للعميل للاعتماد")}</Btn></form>}
        {rgs && v.status === "CERTIFIED" && <form action={invoiceValuation.bind(null, v.id)}><Btn>{L("Issue invoice (ZATCA e-invoice, simulated)", "إصدار فاتورة (فاتورة إلكترونية - محاكاة)")}</Btn></form>}
        {rgs && v.status === "INVOICED" && <form action={markPaid.bind(null, v.id)}><Btn variant="secondary">{L("Mark paid", "تعليم كمدفوع")}</Btn></form>}
        {approver && v.status === "SUBMITTED" && (
          <form className="flex w-full flex-wrap items-end gap-2 rounded-lg border border-line bg-white p-3">
            <label className="flex-1 text-xs">{L("Comment (required to return)", "تعليق (مطلوب عند الإرجاع)")}<input name="comment" dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
            <Btn formAction={certifyValuation.bind(null, v.id, true)}>{L("Certify valuation", "اعتماد المستخلص")}</Btn>
            <Btn variant="danger" formAction={certifyValuation.bind(null, v.id, false)}>{L("Return for correction", "إرجاع للتصحيح")}</Btn>
          </form>
        )}
      </div>
      <p className="mt-3 text-[11px] text-muted">{L("Quantities come from signed daily reports, the scaffold hire clock and work-package progress. Rates are from the contract rate card. AI is not used to price anything.", "الكميات من التقارير اليومية الموقعة وعداد إيجار السقالات وإنجاز حزم العمل. الأسعار من جدول أسعار العقد. لا يُستخدم الذكاء الاصطناعي في التسعير.")}</p>
    </div>
  );
}
