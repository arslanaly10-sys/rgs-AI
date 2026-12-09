import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Card, Kpi, PageHeader, Table, Td, fmtDate, sar } from "@/components/ui";
import { invoiceView } from "@/lib/billing";
import { none } from "@/lib/i18n";

const BUCKETS = ["CURRENT", "1-30", "31-60", "61-90", "90+"] as const;

export default async function Statement() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  if (client && s.user.clientRole === "owner_viewer") notFound();
  const contracts = await prisma.contract.findMany({
    where: client ? { clientId: s.user.orgId } : {},
    include: { client: true, variations: true, valuations: { orderBy: { periodStart: "asc" }, include: { contract: true } } },
    orderBy: { code: "asc" },
  });
  const stmts = contracts.map((c) => {
    const voApproved = c.variations.filter((v) => v.status === "CLIENT_APPROVED").reduce((a, v) => a + v.amountSar, 0);
    const voPending = c.variations.filter((v) => v.status !== "CLIENT_APPROVED").reduce((a, v) => a + v.amountSar, 0);
    const cert = c.valuations.filter((v) => ["CERTIFIED", "INVOICED", "PAID"].includes(v.status));
    const inv = c.valuations.filter((v) => v.invoiceNo).map((v) => ({ v, x: invoiceView(v) }));
    const certified = cert.reduce((a, v) => a + v.grossSar, 0);
    const retention = cert.reduce((a, v) => a + v.retentionSar, 0);
    const invoiced = inv.reduce((a, r) => a + r.x.total, 0);
    const paid = inv.filter((r) => r.x.paid).reduce((a, r) => a + r.x.total, 0);
    const aging = Object.fromEntries(BUCKETS.map((b) => [b, inv.filter((r) => r.x.bucket === b).reduce((a, r) => a + r.x.total, 0)])) as Record<(typeof BUCKETS)[number], number>;
    // running ledger: invoice = debit, payment = credit
    const events = inv.flatMap((r) => [
      { at: r.x.issued, ref: r.v.invoiceNo!, id: r.v.id, text: L("Tax invoice", "فاتورة ضريبية"), dr: r.x.total, cr: 0 },
      ...(r.x.paid && r.v.paidAt ? [{ at: r.v.paidAt, ref: r.v.invoiceNo!, id: r.v.id, text: L("Payment received", "دفعة مستلمة"), dr: 0, cr: r.x.total }] : []),
    ]).sort((a, b) => a.at.getTime() - b.at.getTime());
    let bal = 0;
    const ledger = events.map((e) => ({ ...e, bal: (bal += e.dr - e.cr) }));
    return { c, voApproved, voPending, certified, retention, invoiced, paid, outstanding: invoiced - paid, aging, ledger };
  });
  const tot = (k: "outstanding" | "retention" | "certified" | "invoiced") => stmts.reduce((a, x) => a + x[k], 0);
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Statement of account", "كشف الحساب")}
        sub={L("One reconciled view per contract: contract value, approved variations, what you certified, what we invoiced, what you paid, retention held and how old every open amount is. It reconciles to Oracle AR every 30 minutes.", "عرض موحد لكل عقد: القيمة والأوامر التغييرية والمعتمد والمفوتر والمدفوع والمحتجزات وأعمار المبالغ المفتوحة. يطابق أوراكل كل 30 دقيقة.")}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Certified to date", "المعتمد حتى الآن")} value={sar(tot("certified"))} />
        <Kpi label={L("Invoiced incl. VAT", "المفوتر شامل الضريبة")} value={sar(tot("invoiced"))} href="/billing" />
        <Kpi label={L("Outstanding", "المستحق")} value={sar(tot("outstanding"))} tone={tot("outstanding") ? "warn" : "good"} />
        <Kpi label={L("Retention held", "المحتجزات")} value={sar(tot("retention"))} sub={L("released at handover / DLP end", "تفرج عند التسليم / نهاية فترة الضمان")} />
      </div>
      {stmts.map((x) => (
        <Card key={x.c.id} title={`${x.c.code}, ${ar ? x.c.titleAr : x.c.title}`} actions={!client ? <span className="text-xs text-muted">{x.c.client.name}</span> : undefined}>
          <div className="grid gap-6 lg:grid-cols-2">
            <dl className="space-y-1 text-sm">
              {([
                [L("Contract value", "قيمة العقد"), x.c.valueSar],
                [L("Approved variations", "أوامر تغيير معتمدة"), x.voApproved],
                [L("Variations pending", "أوامر تغيير معلقة"), x.voPending],
                [L("Revised contract value", "قيمة العقد المعدلة"), x.c.valueSar + x.voApproved],
                [L("Certified (gross)", "المعتمد (إجمالي)"), x.certified],
                [L(`Retention held (${x.c.retentionPct} %)`, `المحتجز (${x.c.retentionPct}٪)`), x.retention],
                [L("Invoiced incl. VAT", "المفوتر شامل الضريبة"), x.invoiced],
                [L("Paid", "المدفوع"), x.paid],
                [L("Outstanding", "المستحق"), x.outstanding],
              ] as [string, number][]).map(([k, v], i) => (
                <div key={k} className={`flex justify-between ${i === 3 || i === 8 ? "border-t border-line pt-1 font-semibold" : ""}`}><dt className="text-slate-600">{k}</dt><dd className="tabular-nums">{sar(v)}</dd></div>
              ))}
              <div className="pt-2 text-xs text-muted">{L("Burn", "المنصرف")}: {x.c.valueSar + x.voApproved ? Math.round((x.certified / (x.c.valueSar + x.voApproved)) * 100) : 0}% {L("of revised value certified", "من القيمة المعدلة معتمد")}, {L("terms", "شروط الدفع")} {x.c.paymentTermsDays} {L("days", "يوم")}</div>
            </dl>
            <div>
              <div className="mb-1 text-xs font-semibold text-muted">{L("Aging of open invoices", "أعمار الفواتير المفتوحة")}</div>
              <div className="grid grid-cols-5 gap-1 text-center text-xs">
                {BUCKETS.map((b, i) => (
                  <div key={b} className={`rounded border p-2 ${x.aging[b] && i >= 2 ? "border-red-200 bg-red-50" : x.aging[b] && i === 1 ? "border-amber-200 bg-amber-50" : "border-line"}`}>
                    <div className="text-muted">{b === "CURRENT" ? L("Not due", "غير مستحق") : `${b} ${L("d", "يوم")}`}</div>
                    <div className="font-medium tabular-nums">{x.aging[b] ? Math.round(x.aging[b] / 1000).toLocaleString("en-US") + "k" : none(s.lang)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 max-h-64 overflow-auto">
                <Table head={[L("Date", "التاريخ"), L("Reference", "المرجع"), L("Debit", "مدين"), L("Credit", "دائن"), L("Balance", "الرصيد")]}>
                  {x.ledger.map((e, i) => (
                    <tr key={i} className="border-t border-line text-xs">
                      <Td>{fmtDate(e.at, s.lang)}</Td>
                      <Td><Link href={`/billing/${e.id}`} className="font-mono text-brand">{e.ref}</Link><div className="text-muted">{e.text}</div></Td>
                      <Td className="text-end tabular-nums">{e.dr ? Math.round(e.dr).toLocaleString("en-US") : ""}</Td>
                      <Td className="text-end tabular-nums text-emerald-700">{e.cr ? Math.round(e.cr).toLocaleString("en-US") : ""}</Td>
                      <Td className="text-end font-medium tabular-nums">{Math.round(e.bal).toLocaleString("en-US")}</Td>
                    </tr>
                  ))}
                </Table>
              </div>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
