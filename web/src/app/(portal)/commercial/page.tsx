import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, RefreshCw } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, sar } from "@/components/ui";
import { Columns, Meter, Donut } from "@/components/charts";
import { SERIES, STATUS } from "@/lib/palette";
import { contractPosition, VAL_STATUS, hireDays } from "@/lib/commercial";
import { SERVICES } from "@/lib/services";
import { refreshDraft } from "@/app/actions/commercial";
import { none } from "@/lib/i18n";

export default async function Commercial({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  if (!client && !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) redirect("/");
  const contracts = await prisma.contract.findMany({ where: client ? { clientId: s.user.orgId } : {}, include: { client: true }, orderBy: { code: "asc" } });
  const sp = await searchParams;
  const cur = contracts.find((c) => c.id === sp.c) ?? contracts[0];
  if (!cur) return <PageHeader title={L("Commercial", "التجاري")} sub={L("No contracts", "لا توجد عقود")} />;
  const pos = await contractPosition(prisma, cur.id);
  const all = await Promise.all(contracts.map((c) => contractPosition(prisma, c.id)));
  const rates = await prisma.rateLine.findMany({ where: { contractId: cur.id }, orderBy: [{ service: "asc" }, { code: "asc" }] });
  const vals = pos.contract.valuations;
  const monthly = vals.filter((v) => !v.number.endsWith("OPENING"));
  const scs = await prisma.scaffold.findMany({ where: { site: { contractId: cur.id }, erectedAt: { not: null }, dismantledAt: null }, include: { site: true }, orderBy: { erectedAt: "asc" } });
  const hireRate = rates.find((r) => r.code === "SCF-HIRE")?.rateSar ?? 0;
  const now = new Date();
  const onHire = scs.map((x) => ({ ...x, days: hireDays(x.erectedAt, null, new Date(0), now) }));
  const weeklyHire = onHire.reduce((a, x) => a + x.volumeM3 * hireRate, 0);
  const canDraft = !client;
  const tbl = L("View as table", "عرض كجدول");
  const monthLabel = (d: Date) => d.toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { month: "short", year: "2-digit" });
  const svcTotals = new Map<string, number>();
  for (const v of vals) for (const l of v.lines as { service: string; amount: number }[]) svcTotals.set(l.service, (svcTotals.get(l.service) ?? 0) + l.amount);
  const pending = all.flatMap((p) => p.contract.valuations).filter((v) => v.status === "SUBMITTED");

  return (
    <>
      <PageHeader title={client ? L("Contract commercials", "الموقف التجاري للعقد") : L("Commercial: contracts, hire & valuations", "التجاري: العقود والإيجار والمستخلصات")}
        sub={L("Rate cards, scaffold hire clock, monthly valuations, certification, invoicing and contract burn", "جداول الأسعار وعداد إيجار السقالات والمستخلصات الشهرية والاعتماد والفوترة واستهلاك العقد")}
        actions={<Btn href={`/api/export/valuations?c=${cur.id}`} variant="secondary"><Download className="h-4 w-4" />{L("Export CSV", "تصدير CSV")}</Btn>} />

      {!client && (
        <Card className="mb-4" title={L("Portfolio", "المحفظة")}>
          <Table head={[L("Contract", "العقد"), L("Client", "العميل"), L("Revised value", "القيمة المعدلة"), L("Certified", "المعتمد"), L("Burn", "الاستهلاك"), L("Time elapsed", "الوقت المنقضي"), L("Awaiting client", "بانتظار العميل"), L("Overdue invoices", "فواتير متأخرة")]}>
            {all.map((p) => (
              <tr key={p.contract.id} className={p.contract.id === cur.id ? "bg-surface" : ""}>
                <Td><Link className="font-mono text-xs text-brand underline" href={`/commercial?c=${p.contract.id}`}>{p.contract.code}</Link><div className="text-xs text-muted">{ar ? p.contract.titleAr : p.contract.title}</div></Td>
                <Td className="text-xs">{contracts.find((c) => c.id === p.contract.id)?.client.name}</Td>
                <Td className="tabular">{sar(p.revised)}</Td>
                <Td className="tabular">{sar(p.certified)}</Td>
                <Td className="min-w-28"><div className="h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full" style={{ width: `${Math.min(100, p.burn * 100)}%`, background: p.burn > p.elapsed + 0.1 ? STATUS.serious : SERIES[0] }} /></div><div className="tabular text-xs text-muted">{Math.round(p.burn * 100)}%</div></Td>
                <Td className="tabular text-xs">{Math.round(p.elapsed * 100)}%</Td>
                <Td className="tabular text-xs">{p.pending ? sar(p.pending) : none(s.lang)}</Td>
                <Td>{p.overdue.length ? <Pill tone="bad">{p.overdue.length}, {sar(p.overdue.reduce((a, v) => a + v.netSar, 0))}</Pill> : <span className="text-xs text-muted">{none(s.lang)}</span>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {client && pending.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">{L("Valuations awaiting your certification:", "مستخلصات بانتظار اعتمادك:")} {pending.map((v) => <Link key={v.id} href={`/commercial/valuations/${v.id}`} className="ms-2 font-mono text-brand underline">{v.number}</Link>)}</div>
      )}

      <h2 className="mb-2 text-sm font-semibold text-muted">{cur.code}: {ar ? cur.titleAr : cur.title}</h2>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label={L("Original value", "القيمة الأصلية")} value={sar(cur.valueSar)} sub={`${fmtDate(cur.startDate, s.lang)} → ${fmtDate(cur.endDate, s.lang)}`} />
        <Kpi label={L("Approved VOs", "أوامر التغيير المعتمدة")} value={sar(pos.voApproved)} sub={pos.voPending ? `${sar(pos.voPending)} ${L("pending", "معلق")}` : undefined} />
        <Kpi label={L("Certified to date", "المعتمد حتى الآن")} value={sar(pos.certified)} tone="good" />
        <Kpi label={L("Remaining", "المتبقي")} value={sar(pos.remaining)} />
        <Kpi label={L("Retention held", "المحتجز")} value={sar(pos.retentionHeld)} sub={`${cur.retentionPct}%`} />
        <Kpi label={L("Overdue invoices", "فواتير متأخرة")} value={String(pos.overdue.length)} tone={pos.overdue.length ? "bad" : "good"} sub={`${cur.paymentTermsDays} ${L("day terms", "يوم سداد")}`} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card title={L("Contract burn vs time", "استهلاك العقد مقابل الوقت")}>
          <Meter value={pos.burn * 100} target={pos.elapsed * 100} label={L("Certified of revised value", "المعتمد من القيمة المعدلة")} sub={`${L("Marker = time elapsed", "العلامة = الوقت المنقضي")} ${Math.round(pos.elapsed * 100)}%`} good={pos.burn <= pos.elapsed + 0.1} />
          <p className="mt-3 text-xs text-muted">{pos.burn > pos.elapsed + 0.1 ? L("Spending ahead of time: check scope growth and VOs.", "الاستهلاك أسرع من الوقت: راجع نمو النطاق وأوامر التغيير.") : pos.burn < pos.elapsed - 0.12 ? L("Certified value is behind the timeline: check for unbilled work and pending certifications.", "القيمة المعتمدة متأخرة عن الجدول: راجع الأعمال غير المفوترة والاعتمادات المعلقة.") : L("Spend is tracking the contract timeline.", "الاستهلاك يسير مع الجدول الزمني للعقد.")}</p>
        </Card>
        <Card title={L("Valuations by month (gross)", "المستخلصات حسب الشهر (إجمالي)")} className="lg:col-span-1">
          <Columns tableLabel={tbl} width={340} height={170} labels={monthly.map((v) => monthLabel(v.periodStart))} unit="" series={[{ name: L("Gross SAR", "الإجمالي (ريال)"), color: SERIES[0], values: monthly.map((v) => Math.round(v.grossSar)) }]} />
        </Card>
        <Card title={L("Value by service line", "القيمة حسب خط الخدمة")}>
          <Donut tableLabel={tbl} center={sar(Array.from(svcTotals.values()).reduce((a, b) => a + b, 0)).replace("SAR ", "")} sub="SAR"
            data={Array.from(svcTotals.entries()).map(([k, v]) => ({ label: k === "VARIATION" ? L("Variations", "أوامر التغيير") : (ar ? SERVICES[k as keyof typeof SERVICES]?.ar : SERVICES[k as keyof typeof SERVICES]?.en) ?? k, value: Math.round(v), color: k === "VARIATION" ? SERIES[3] : SERVICES[k as keyof typeof SERVICES]?.color ?? SERIES[7] }))} />
        </Card>
      </div>

      <Card className="mb-4" title={L("Monthly valuations", "المستخلصات الشهرية")}
        actions={canDraft ? <form action={refreshDraft.bind(null, cur.id)}><Btn variant="secondary"><RefreshCw className="h-3.5 w-3.5" />{L("Build / refresh this month's draft", "إنشاء / تحديث مسودة هذا الشهر")}</Btn></form> : undefined}>
        <Table head={["#", L("Period", "الفترة"), L("Gross", "الإجمالي"), L("Retention", "المحتجز"), L("Net", "الصافي"), L("Status", "الحالة"), L("Invoice", "الفاتورة"), ""]}>
          {[...vals].reverse().map((v) => {
            const overdue = pos.overdue.some((o) => o.id === v.id);
            return (
              <tr key={v.id}>
                <Td className="font-mono text-xs"><Link className="text-brand underline" href={`/commercial/valuations/${v.id}`}>{v.number}</Link></Td>
                <Td className="text-xs">{v.number.endsWith("OPENING") ? L("Opening balance", "الرصيد الافتتاحي") : monthLabel(v.periodStart)}</Td>
                <Td className="tabular">{sar(v.grossSar)}</Td>
                <Td className="tabular text-muted">{sar(v.retentionSar)}</Td>
                <Td className="tabular font-medium">{sar(v.netSar)}</Td>
                <Td><Pill tone={VAL_STATUS[v.status].tone}>{ar ? VAL_STATUS[v.status].ar : VAL_STATUS[v.status].en}</Pill>{overdue && <Pill tone="bad">{L("overdue", "متأخر")}</Pill>}</Td>
                <Td className="font-mono text-xs">{v.invoiceNo ?? none(s.lang)}{v.invoicedAt && <div className="font-sans text-muted">{fmtDate(v.invoicedAt, s.lang)}</div>}</Td>
                <Td><Btn href={`/commercial/valuations/${v.id}`} variant="ghost">{L("Open", "فتح")}</Btn></Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("Rate card", "جدول الأسعار")}>
          <Table head={[L("Code", "الرمز"), L("Item", "البند"), L("Unit", "الوحدة"), L("Rate (SAR)", "السعر (ريال)")]}>
            {rates.map((r) => (
              <tr key={r.id}><Td className="font-mono text-xs">{r.code}</Td><Td className="text-sm">{ar ? r.descriptionAr : r.description}<div className="text-[11px] text-muted">{ar ? SERVICES[r.service].ar : SERVICES[r.service].en}</div></Td><Td className="text-xs">{r.unit.replace("m3", "m³").replace("m2", "m²")}</Td><Td className="tabular">{r.rateSar.toFixed(2)}</Td></tr>
            ))}
          </Table>
        </Card>
        <Card title={L("Scaffolds on hire now", "السقالات المؤجرة حاليًا")} actions={<span className="tabular text-xs text-muted">{L("Weekly hire", "الإيجار الأسبوعي")} {sar(weeklyHire)}</span>}>
          <Table head={[L("Tag", "البطاقة"), L("Site", "الموقع"), "m³", L("Erected", "التركيب"), L("Days on hire", "أيام الإيجار"), L("Hire to date", "الإيجار حتى الآن")]}>
            {onHire.slice(0, 14).map((x) => (
              <tr key={x.id}><Td className="font-mono text-xs"><Link className="text-brand underline" href={`/scaffolds/${x.id}`}>{x.tagNo}</Link></Td><Td className="text-xs">{x.site.code}</Td><Td className="tabular">{x.volumeM3}</Td><Td className="text-xs">{fmtDate(x.erectedAt, s.lang)}</Td><Td className={`tabular ${x.days > 90 ? "font-semibold text-tred" : ""}`}>{Math.round(x.days)}</Td><Td className="tabular">{sar((x.volumeM3 * x.days * hireRate) / 7)}</Td></tr>
            ))}
          </Table>
          <p className="mt-2 text-xs text-muted">{L(`${onHire.length} scaffolds standing. Over 90 days on hire is highlighted so the client can request dismantle and stop hire.`, `${onHire.length} سقالة قائمة. يتم تمييز ما تجاوز 90 يومًا ليتمكن العميل من طلب الفك وإيقاف الإيجار.`)}</p>
        </Card>
      </div>
    </>
  );
}
