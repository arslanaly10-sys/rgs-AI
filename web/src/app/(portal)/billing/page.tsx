import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Card, Kpi, PageHeader, Pill, Table, Td, Empty, fmtDate, sar } from "@/components/ui";
import { invoiceView } from "@/lib/billing";

export default async function Billing() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  if (client && s.user.clientRole === "owner_viewer") notFound();
  const vals = await prisma.valuation.findMany({
    where: { invoiceNo: { not: null }, ...(client ? { contract: { clientId: s.user.orgId } } : {}) },
    include: { contract: { include: { client: true } } }, orderBy: { invoicedAt: "desc" },
  });
  const certified = await prisma.valuation.findMany({ where: { status: "CERTIFIED", ...(client ? { contract: { clientId: s.user.orgId } } : {}) }, include: { contract: true } });
  const rows = vals.map((v) => ({ v, x: invoiceView(v) }));
  const open = rows.filter((r) => !r.x.paid);
  const overdue = open.filter((r) => r.x.daysPastDue > 0);
  const paid = rows.filter((r) => r.x.paid && r.v.paidAt && r.v.invoicedAt);
  const dso = paid.length ? Math.round(paid.reduce((a, r) => a + (r.v.paidAt!.getTime() - r.v.invoicedAt!.getTime()) / 86_400_000, 0) / paid.length) : 0;
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Invoices & billing", "الفواتير")}
        sub={L(
          "Every RGS invoice comes from a valuation you certified — never the other way round. Each is a ZATCA e-invoice with its QR code, posted to Oracle and to your procurement portal. Approve for payment or raise a query here; the payment chaser stops chasing the moment you do.",
          "كل فاتورة من RGS تصدر من مستخلص اعتمدتموه. كل فاتورة إلكترونية متوافقة مع هيئة الزكاة مع رمز QR ومرسلة إلى أوراكل وبوابة مشترياتكم. اعتمدوا للدفع أو أرسلوا استفساراً هنا.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Open invoices", "فواتير مفتوحة")} value={sar(open.reduce((a, r) => a + r.x.total, 0))} sub={`${open.length} ${L("invoices, incl. VAT", "فاتورة شاملة الضريبة")}`} />
        <Kpi label={L("Overdue", "متأخرة")} value={sar(overdue.reduce((a, r) => a + r.x.total, 0))} sub={`${overdue.length} ${L("invoices", "فواتير")}`} tone={overdue.length ? "bad" : "good"} />
        <Kpi label={L("Awaiting your approval", "بانتظار اعتمادكم")} value={String(open.filter((r) => !r.v.payApprovedAt && !r.v.queryNote).length)} tone="warn" />
        <Kpi label={L("Certified, not yet invoiced", "معتمدة ولم تفوتر")} value={sar(certified.reduce((a, v) => a + v.netSar * 1.15, 0))} sub={`${certified.length} ${L("valuations", "مستخلصات")}`} />
        <Kpi label={L("Average days to pay", "متوسط أيام السداد")} value={`${dso} d`} sub={L("from invoice to cash", "من الفاتورة إلى التحصيل")} />
      </div>
      <Card title={L("Invoices", "الفواتير")} actions={<Link href="/statement" className="text-sm text-brand">{L("Statement of account", "كشف الحساب")}</Link>}>
        {rows.length === 0 ? <Empty>{L("No invoices yet.", "لا فواتير بعد.")}</Empty> : (
          <Table head={[L("Invoice", "الفاتورة"), L("Contract", "العقد"), L("Period", "الفترة"), L("Amount excl. VAT", "المبلغ قبل الضريبة"), L("VAT 15 %", "ضريبة 15٪"), L("Total", "الإجمالي"), L("Due", "الاستحقاق"), L("Procurement portal", "بوابة المشتريات"), ""]}>
            {rows.map(({ v, x }) => (
              <tr key={v.id} className="border-t border-line">
                <Td><Link href={`/billing/${v.id}`} className="font-mono text-xs text-brand">{v.invoiceNo}</Link><div className="text-[11px] text-slate-500">{fmtDate(v.invoicedAt, s.lang)}</div></Td>
                <Td className="text-xs">{v.contract.code}{!client && <div className="text-slate-500">{v.contract.client.name}</div>}</Td>
                <Td className="text-xs">{v.number.endsWith("OPENING") ? L("opening balance", "رصيد افتتاحي") : v.periodStart.toISOString().slice(0, 7)}</Td>
                <Td className="text-end tabular-nums">{sar(x.taxable)}</Td>
                <Td className="text-end tabular-nums text-slate-500">{sar(x.vat)}</Td>
                <Td className="text-end font-medium tabular-nums">{sar(x.total)}</Td>
                <Td className={`text-xs ${x.daysPastDue > 0 ? "font-semibold text-tred" : ""}`}>{x.paid ? <>{L("paid", "مدفوعة")} {fmtDate(v.paidAt, s.lang)}</> : <>{fmtDate(x.due, s.lang)}{x.daysPastDue > 0 && <div>{x.daysPastDue} {L("days late", "يوم تأخير")}</div>}</>}</Td>
                <Td><Pill tone={x.tone}>{x.portalStatus}</Pill><div className="text-[11px] text-slate-500">{x.portal}</div></Td>
                <Td><Link href={`/billing/${v.id}`} className="text-xs text-brand">{L("View", "عرض")}</Link></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <p className="text-xs text-slate-500">{L("Demo: seller and buyer VAT numbers are fictional test values; ZATCA clearance, cryptographic stamp and Ariba / Oracle postings are simulated.", "عرض تجريبي: أرقام الضريبة وهمية؛ والتخليص مع هيئة الزكاة والترحيل إلى أريبا وأوراكل محاكاة.")}</p>
    </div>
  );
}
