import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Btn, Card, Pill, fmtDate, fmtDateTime } from "@/components/ui";
import { invoiceView } from "@/lib/billing";
import { SELLER, BUYER_VAT, zatcaQr } from "@/lib/zatca";
import type { ValLine } from "@/lib/commercial";
import { approveForPayment, queryInvoice, resolveQuery } from "@/app/actions/billing";

const n2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const { id } = await params;
  const client = isClient(s);
  const v = await prisma.valuation.findUnique({ where: { id }, include: { contract: { include: { client: true, sites: true } } } });
  if (!v || !v.invoiceNo || (client && (v.contract.clientId !== s.user.orgId || s.user.clientRole === "owner_viewer"))) notFound();
  const x = invoiceView(v);
  const qrB64 = zatcaQr({ seller: SELLER.name, vat: SELLER.vat, at: x.issued, total: x.total, vatAmount: x.vat });
  const qr = await QRCode.toString(qrB64, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  const lines = (v.lines as ValLine[]) ?? [];
  const payer = client && (s.user.role === "CLIENT_ADMIN" || ["finance", "approver", "admin"].includes(s.user.clientRole ?? ""));
  const rgsComm = !client && ["ADMIN", "RGS_MANAGER"].includes(s.user.role);
  const trail = await prisma.auditLog.findMany({ where: { entityId: v.id }, orderBy: { at: "asc" }, select: { at: true, userName: true, action: true } });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href="/billing" className="text-sm text-brand">← {L("All invoices", "كل الفواتير")}</Link>
        <Pill tone={x.tone}>{x.portalStatus}</Pill>
        {x.daysPastDue > 0 && <Pill tone="bad">{x.daysPastDue} {L("days overdue", "يوم تأخير")}</Pill>}
        <span className="ms-auto text-xs text-slate-500">{L("Use your browser's print to save as PDF", "استخدم الطباعة في المتصفح لحفظها PDF")}</span>
      </div>

      <article className="mx-auto max-w-4xl rounded-xl border border-line bg-white p-8 text-sm shadow-sm print:border-0 print:shadow-none" dir="ltr">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-4">
          <div>
            <div className="text-xl font-bold">Tax Invoice <span className="font-normal text-slate-400">|</span> <span dir="rtl">فاتورة ضريبية</span></div>
            <div className="mt-1 font-mono text-xs">{v.invoiceNo}</div>
            <div className="mt-2 font-semibold">{SELLER.name}</div>
            <div dir="rtl" className="text-start">{SELLER.nameAr}</div>
            <div className="text-xs text-slate-600">{SELLER.address}<br />VAT / الرقم الضريبي: {SELLER.vat} · CR: {SELLER.cr}</div>
          </div>
          <div className="w-36 text-center">
            <div className="h-36 w-36 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="ZATCA QR code" />
            <div className="mt-1 text-[10px] text-slate-500">ZATCA QR · رمز الاستجابة</div>
          </div>
        </header>
        <section className="grid gap-4 border-b border-line py-4 md:grid-cols-2">
          <div>
            <div className="text-xs uppercase text-slate-500">Bill to · العميل</div>
            <div className="font-semibold">{v.contract.client.name}</div>
            <div dir="rtl" className="text-start">{v.contract.client.nameAr}</div>
            <div className="text-xs text-slate-600">VAT: {BUYER_VAT[v.contractId] ?? "—"} · Contract {v.contract.code}</div>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <dt className="text-slate-500">Issue date · تاريخ الإصدار</dt><dd>{fmtDateTime(x.issued, "en")}</dd>
            <dt className="text-slate-500">Supply period · فترة التوريد</dt><dd>{v.periodStart.toISOString().slice(0, 10)} → {new Date(v.periodEnd.getTime() - 1).toISOString().slice(0, 10)}</dd>
            <dt className="text-slate-500">Valuation · المستخلص</dt><dd><Link href={`/commercial/valuations/${v.id}`} className="text-brand">{v.number}</Link></dd>
            <dt className="text-slate-500">Due date · تاريخ الاستحقاق</dt><dd>{fmtDate(x.due, "en")} ({v.contract.paymentTermsDays} days)</dd>
            <dt className="text-slate-500">Sites · المواقع</dt><dd>{v.contract.sites.map((x) => x.code).join(", ")}</dd>
          </dl>
        </section>
        <table className="mt-4 w-full text-xs">
          <thead><tr className="border-b border-line text-slate-500"><th className="py-1 text-start">Code</th><th className="py-1 text-start">Description · الوصف</th><th className="py-1 text-end">Qty</th><th className="py-1 ps-2 text-start">Unit</th><th className="py-1 text-end">Rate SAR</th><th className="py-1 text-end">Amount SAR</th></tr></thead>
          <tbody>
            {lines.length ? lines.map((l, i) => (
              <tr key={i} className="border-b border-line/60">
                <td className="py-1 font-mono">{l.code}</td><td className="py-1">{l.description}{l.ref && <span className="text-slate-400"> · {l.ref}</span>}</td>
                <td className="py-1 text-end tabular-nums">{n2(l.qty)}</td><td className="py-1 ps-2">{l.unit}</td><td className="py-1 text-end tabular-nums">{n2(l.rate)}</td><td className="py-1 text-end tabular-nums">{n2(l.amount)}</td>
              </tr>
            )) : <tr><td colSpan={6} className="py-2 text-slate-500">Opening balance carried from the previous system.</td></tr>}
          </tbody>
        </table>
        <div className="ms-auto mt-4 w-full max-w-sm space-y-1 text-sm">
          <div className="flex justify-between"><span>Gross certified · الإجمالي المعتمد</span><span className="tabular-nums">{n2(v.grossSar)}</span></div>
          <div className="flex justify-between text-slate-600"><span>Less retention {v.contract.retentionPct}% · المحتجز</span><span className="tabular-nums">−{n2(v.retentionSar)}</span></div>
          <div className="flex justify-between border-t border-line pt-1"><span>Taxable amount · المبلغ الخاضع للضريبة</span><span className="tabular-nums">{n2(x.taxable)}</span></div>
          <div className="flex justify-between"><span>VAT 15% · ضريبة القيمة المضافة</span><span className="tabular-nums">{n2(x.vat)}</span></div>
          <div className="flex justify-between border-t-2 border-slate-800 pt-1 text-base font-bold"><span>Total due · الإجمالي المستحق</span><span className="tabular-nums">SAR {n2(x.total)}</span></div>
        </div>
        <footer className="mt-6 border-t border-line pt-3 text-[11px] text-slate-500">
          Demo document — fictional company details and VAT numbers. In production the e-invoicing solution adds the invoice hash, cryptographic stamp and ZATCA clearance; this QR carries the five simplified-invoice fields only.
        </footer>
      </article>

      <div className="mx-auto grid max-w-4xl gap-4 md:grid-cols-2 print:hidden">
        <Card title={L("Payment", "الدفع")}>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">{L("Posted to", "مرحلة إلى")}</dt><dd>Oracle AR · {x.portal}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">{L("Status", "الحالة")}</dt><dd><Pill tone={x.tone}>{x.portalStatus}</Pill></dd></div>
            {v.payApprovedAt && <div className="flex justify-between"><dt className="text-slate-500">{L("Approved", "اعتمدت")}</dt><dd className="text-end text-xs">{v.payApprovedBy}<br />{fmtDateTime(v.payApprovedAt, s.lang)}</dd></div>}
            {v.paidAt && <div className="flex justify-between"><dt className="text-slate-500">{L("Paid", "دفعت")}</dt><dd>{fmtDate(v.paidAt, s.lang)}</dd></div>}
          </dl>
          {v.queryNote && <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-sm"><div className="text-xs font-semibold text-amber-800">{L("Open query", "استفسار مفتوح")} · {fmtDateTime(v.queryAt, s.lang)}</div>{v.queryNote}</div>}
          {v.comment && <p className="mt-2 whitespace-pre-line text-xs text-slate-600">{v.comment}</p>}
          {payer && !x.paid && (
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              {!v.payApprovedAt && <form action={approveForPayment.bind(null, v.id)}><Btn>{L("Approve for payment", "اعتماد للدفع")}</Btn></form>}
              <form action={queryInvoice.bind(null, v.id)} className="flex gap-1">
                <input name="note" required minLength={5} placeholder={L("Query a line or amount…", "استفسار عن بند أو مبلغ…")} className="min-w-0 flex-1 rounded border border-line px-2 py-1.5 text-sm" />
                <Btn variant="secondary">{L("Raise query", "إرسال استفسار")}</Btn>
              </form>
            </div>
          )}
          {rgsComm && v.queryNote && (
            <form action={resolveQuery.bind(null, v.id)} className="mt-3 flex gap-1 border-t border-line pt-3">
              <input name="answer" required minLength={3} placeholder={L("Answer to the client…", "الرد على العميل…")} className="min-w-0 flex-1 rounded border border-line px-2 py-1.5 text-sm" />
              <Btn variant="secondary">{L("Answer & release", "الرد والإفراج")}</Btn>
            </form>
          )}
        </Card>
        <Card title={L("Sealed history", "السجل المختوم")}>
          <ul className="space-y-1 text-xs">{trail.length ? trail.map((t, i) => <li key={i}>{fmtDateTime(t.at, s.lang)} · {t.userName} · {t.action.replaceAll("_", " ").toLowerCase()}</li>) : <li className="text-slate-500">{L("Seeded history — no portal events yet.", "سجل تجريبي — لا أحداث بعد.")}</li>}</ul>
        </Card>
      </div>
    </div>
  );
}
