import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { insights } from "@/lib/insights";
import { Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, sar } from "@/components/ui";
import { Bars, Columns, Donut, Lines, Meter } from "@/components/charts";
import { SERIES, STATUS, TAG } from "@/lib/palette";
import { PrintButton } from "@/app/tag/[id]/PrintButton";
import { none } from "@/lib/i18n";

const DAY = 86_400_000;
const VO_COLS = [
  { st: "AI_DRAFT", en: "AI draft, RGS review", ar: "مسودة، مراجعة RGS", tone: "ai" },
  { st: "RGS_APPROVED", en: "Awaiting client", ar: "بانتظار العميل", tone: "warn" },
  { st: "CLIENT_APPROVED", en: "Approved", ar: "معتمد", tone: "good" },
  { st: "CLIENT_REJECTED", en: "Rejected", ar: "مرفوض", tone: "bad" },
] as const;
const REQ_COLS = [{ st: "OPEN", en: "Open", ar: "مفتوح" }, { st: "ACCEPTED", en: "In progress", ar: "قيد التنفيذ" }, { st: "CLOSED", en: "Closed", ar: "مغلق" }] as const;
const REQ_KIND: Record<string, [string, string]> = { NEW_SCAFFOLD: ["New scaffold", "سقالة جديدة"], NEW_WORK: ["New work", "عمل جديد"], MODIFICATION: ["Modification", "تعديل"], DISMANTLE: ["Dismantle", "فك"], SAFETY_OBSERVATION: ["Safety observation", "ملاحظة سلامة"] };

export default async function Insights({ searchParams }: { searchParams: Promise<{ days?: string; site?: string; as?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const days = sp.days === "7" ? 7 : 14;

  // RGS management may preview exactly what one client sees ("as" = client org id)
  const clients = client ? [] : await prisma.organization.findMany({ where: { type: "CLIENT" }, orderBy: { name: "asc" } });
  const asOrg = !client && sp.as ? clients.find((c) => c.id === sp.as) : undefined;
  const clientView = client || !!asOrg;
  let siteIds = await visibleSiteIds(s);
  if (asOrg) siteIds = (await prisma.site.findMany({ where: { contract: { clientId: asOrg.id } }, select: { id: true } })).map((x) => x.id);
  const allSites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  if (sp.site && siteIds.includes(sp.site)) siteIds = [sp.site];

  const d = await insights(siteIds, days, { client: clientView, orgId: client ? s.user.orgId : asOrg?.id });
  const dayLabels = d.dayKeys.map((k) => fmtDate(new Date(k), s.lang).replace(/ \d{4}$/, ""));
  const q = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ days: String(days), site: sp.site, as: sp.as, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const orgName = client ? s.user.org.name : asOrg?.name;

  const awaitingClient = d.variations.filter((v) => v.status === "RGS_APPROVED");
  const openReq = d.requests.filter((r) => r.status !== "CLOSED");
  const ageDays = (t: Date) => Math.max(0, Math.round((Date.now() - t.getTime()) / DAY));
  const avgOpenAge = openReq.length ? openReq.reduce((a, r) => a + ageDays(r.createdAt), 0) / openReq.length : 0;
  const crewOk = d.crewTotal ? ((d.crewTotal - d.elig.reduce((a, e) => a + e.red, 0)) / d.crewTotal) * 100 : 100;
  const totalLoss = d.lossByLoc.reduce((a, l) => a + l.sar, 0);
  const crit = d.alerts.filter((a) => a.severity === "CRITICAL").length;
  const obsOpen = d.requests.filter((r) => r.kind === "SAFETY_OBSERVATION" && r.status !== "CLOSED").length;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const table = L("View as table", "عرض كجدول");

  return (
    <>
      <PageHeader backdrop="waves"
        title={clientView ? L(`Contract dashboard: ${orgName}`, `لوحة العقد: ${orgName}`) : L("Management dashboard", "لوحة الإدارة")}
        sub={clientView ? L("Everything RGS is doing on your sites, in one view", "كل ما تقوم به RGS في مواقعكم في عرض واحد") : L("Safety, progress, commercials, workforce and materials across all contracts", "السلامة والإنجاز والتجاري والقوى العاملة والمواد عبر جميع العقود")}
        actions={<PrintButton className="" label={L("Print / save PDF", "طباعة / حفظ PDF")} />}
      />

      {/* filters: one row, above the charts */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs print:hidden">
        <span className="text-muted">{L("Period", "الفترة")}</span>
        {[7, 14].map((n) => <Link key={n} href={q({ days: String(n) })} className={`rounded-full px-2.5 py-1 ${days === n ? "bg-brand text-white" : "bg-white ring-1 ring-line"}`}>{L(`Last ${n} days`, `آخر ${n} يومًا`)}</Link>)}
        <span className="ms-3 text-muted">{L("Site", "الموقع")}</span>
        <Link href={q({ site: "" })} className={`rounded-full px-2.5 py-1 ${!sp.site ? "bg-brand text-white" : "bg-white ring-1 ring-line"}`}>{L("All", "الكل")}</Link>
        {allSites.map((x) => <Link key={x.id} href={q({ site: x.id })} className={`rounded-full px-2.5 py-1 ${sp.site === x.id ? "bg-brand text-white" : "bg-white ring-1 ring-line"}`}>{x.code}</Link>)}
        {!client && (
          <>
            <span className="ms-3 text-muted">{L("View as", "العرض كـ")}</span>
            <Link href={q({ as: "", site: "" })} className={`rounded-full px-2.5 py-1 ${!asOrg ? "bg-brand text-white" : "bg-white ring-1 ring-line"}`}>RGS</Link>
            {clients.map((c) => <Link key={c.id} href={q({ as: c.id, site: "" })} className={`rounded-full px-2.5 py-1 ${asOrg?.id === c.id ? "bg-brand text-white" : "bg-white ring-1 ring-line"}`}>{c.name}</Link>)}
          </>
        )}
      </div>
      {asOrg && <p className="mb-4 rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-900">{L(`Preview: this is exactly what ${asOrg.name} users see: their sites only, no AI drafts, no worker identities, no RGS material costs.`, `معاينة: هذا ما يراه مستخدمو ${asOrg.name} تمامًا.`)}</p>}

      {/* headline tiles */}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label={L("Live scaffolds", "السقالات القائمة")} value={String(d.liveCount)} sub={`${Math.round(d.volumeM3).toLocaleString("en-US")} m³, ${d.inUse} ${L("in use", "قيد الاستخدام")}`} href="/scaffolds" />
        <Kpi label={L("Tag compliance", "امتثال البطاقات")} value={`${Math.round(d.compliancePct)}%`} sub={L("in-use scaffolds with a valid tag, target 100%", "سقالات مستخدمة ببطاقة سارية, الهدف 100%")} tone={d.compliancePct >= 100 ? "good" : d.compliancePct >= 95 ? "warn" : "bad"} />
        <Kpi label={L(`Inspections (${days} d)`, `الفحوصات (${days} يومًا)`)} value={String(d.inspTotal)} sub={`${d.coSigned} ${L("co-signed by client", "بتوقيع العميل")}`} />
        {clientView
          ? <Kpi label={L("Awaiting your approval", "بانتظار موافقتكم")} value={sar(awaitingClient.reduce((a, v) => a + v.amountSar, 0))} sub={`${awaitingClient.length} ${L("variation(s)", "أمر تغيير")}`} tone={awaitingClient.length ? "warn" : "good"} href="/progress/variations" />
          : <Kpi label={L("Crew eligible today", "أهلية الطاقم اليوم")} value={`${Math.round(crewOk)}%`} sub={`${d.crewTotal} ${L("on crews", "في الطواقم")}, ${L("target 100%", "الهدف 100%")}`} tone={crewOk >= 100 ? "good" : "bad"} href="/workforce/crew" />}
        {clientView
          ? <Kpi label={L("Open requests", "طلبات مفتوحة")} value={String(openReq.length)} sub={`${L("avg age", "متوسط العمر")} ${avgOpenAge.toFixed(1)} ${L("days", "يوم")}, ${obsOpen} ${L("safety obs.", "ملاحظات سلامة")}`} tone={obsOpen ? "warn" : "neutral"} href="/requests" />
          : <Kpi label={L("VOs awaiting client", "أوامر بانتظار العميل")} value={sar(awaitingClient.reduce((a, v) => a + v.amountSar, 0))} sub={`${awaitingClient.length} ${L("open", "مفتوحة")}`} tone="warn" href="/progress/variations" />}
        {clientView
          ? <Kpi label={L(`Delay hours (${days} d)`, `ساعات التأخير (${days} يومًا)`)} value={String(sum(d.delayBySite.map((x) => x.hours)))} sub={`${sum(d.delayBySite.map((x) => x.events))} ${L("events", "حدث")}`} tone="warn" href="/progress" />
          : <Kpi label={L("Material loss", "فقد المواد")} value={sar(totalLoss)} sub={`${crit} ${L("critical alerts open", "تنبيهات حرجة مفتوحة")}`} tone={totalLoss > 50_000 ? "bad" : "warn"} href="/materials" />}
      </div>

      {/* safety & tags */}
      <h2 className="mb-2 text-sm font-semibold text-muted">{L("Safety & scaffold tags", "السلامة وبطاقات السقالات")}</h2>
      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card title={L("Tag status of in-use scaffolds", "حالة بطاقات السقالات المستخدمة")}>
          <Donut tableLabel={table} center={`${Math.round(d.compliancePct)}%`} sub={L("compliant", "ممتثلة")} data={[
            { label: L("Green: valid", "خضراء: سارية"), value: d.tags.green, color: TAG.GREEN },
            { label: L("Yellow: restricted use", "صفراء: استخدام مقيد"), value: d.tags.yellow, color: TAG.YELLOW },
            { label: L("Expiring ≤ 2 days", "تنتهي خلال يومين"), value: d.tags.expiring, color: STATUS.serious },
            { label: L("Re-inspection due", "إعادة فحص مستحقة"), value: d.tags.due, color: SERIES[6] },
            { label: L("Expired or red, still in use", "منتهية أو حمراء، قيد الاستخدام"), value: d.tags.expired, color: STATUS.critical },
          ]} />
        </Card>
        <Card title={L("Scaffolds by lifecycle stage", "السقالات حسب مرحلة دورة الحياة")}>
          <Donut tableLabel={table} center={String(d.liveCount)} sub={`${L("live", "قائمة")}, ${d.dismantled} ${L("dismantled", "مفكوكة")}`} data={d.lifecycle.map((g, i) => ({ label: ar ? g.ar : g.en, value: g.value, color: SERIES[i] }))} />
        </Card>
        <Card title={L("Inspections signed per day", "الفحوصات الموقعة يوميًا")}>
          <Columns tableLabel={table} labels={dayLabels} stacked width={340} series={[
            { name: L("Green", "خضراء"), color: TAG.GREEN, values: d.inspDaily.GREEN },
            { name: L("Yellow", "صفراء"), color: TAG.YELLOW, values: d.inspDaily.YELLOW },
            { name: L("Red", "حمراء"), color: TAG.RED, values: d.inspDaily.RED },
          ]} />
        </Card>
      </div>

      {/* progress */}
      <h2 className="mb-2 text-sm font-semibold text-muted">{L("Progress", "الإنجاز")}</h2>
      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card title={L("Scaffold volume per day (m³)", "حجم السقالات يوميًا (م³)")} className="lg:col-span-2">
          <Lines tableLabel={table} labels={dayLabels} unit=" m³" series={[
            { name: L("Erected", "منصوبة"), color: SERIES[0], values: d.prog.erected },
            { name: L("Dismantled", "مفكوكة"), color: SERIES[1], values: d.prog.dismantled },
          ]} />
        </Card>
        <Card title={L(`Delay hours by site (${days} d)`, `ساعات التأخير حسب الموقع (${days} يومًا)`)}>
          <Bars tableLabel={table} unit=" h" colors={[STATUS.serious]} rows={[...d.delayBySite].sort((a, b) => b.hours - a.hours).map((x) => ({ label: x.site.code, values: [x.hours], note: x.events ? `(${x.events} ${L("events", "حدث")})` : undefined }))} />
          <p className="mt-3 text-xs text-muted">{L("Each delay is evidence for a standby variation.", "كل تأخير دليل لمطالبة توقف.")} <Link className="text-brand underline" href="/progress/variations">{L("Variations", "أوامر التغيير")}</Link></p>
        </Card>
        <Card title={L("Insulation per day (m²)", "العزل يوميًا (م²)")}>
          <Columns tableLabel={table} labels={dayLabels} unit=" m²" series={[{ name: L("Insulation", "العزل"), color: SERIES[2], values: d.prog.insulation }]} height={150} width={340} />
        </Card>
        <Card title={L("Man-hours per day", "ساعات العمل يوميًا")}>
          <Columns tableLabel={table} labels={dayLabels} unit=" h" series={[{ name: L("Man-hours", "ساعات العمل"), color: SERIES[0], values: d.prog.manHours }]} height={150} width={340} />
        </Card>
        {!clientView ? (
          <Card title={L(`Man-hours by client (${days} d)`, `ساعات العمل حسب العميل (${days} يومًا)`)}>
            <Donut tableLabel={table} center={sum(d.manHoursByClient.map((x) => x.v)).toLocaleString("en-US")} sub={L("man-hours", "ساعة عمل")} data={d.manHoursByClient.slice(0, 5).map((x, i) => ({ label: x.name, value: x.v, color: SERIES[i] }))} />
          </Card>
        ) : (
          <Card title={L("Crew on your sites today", "الطاقم في مواقعكم اليوم")}>
            <Bars tableLabel={table} colors={[STATUS.good, STATUS.warning, STATUS.critical]} stackNames={[L("Eligible", "مؤهل"), L("Eligible with warning", "مؤهل مع تحذير"), L("Not eligible", "غير مؤهل")]} rows={d.elig.map((e) => ({ label: e.site.code, values: [e.green, e.amber, e.red] }))} />
            <p className="mt-2 text-xs text-muted">{L("Counts only. Worker identities stay with RGS HR.", "أعداد فقط. تبقى هويات العمال لدى الموارد البشرية في RGS.")}</p>
          </Card>
        )}
      </div>

      {/* commercial boards */}
      <h2 className="mb-2 text-sm font-semibold text-muted">{L("Commercial & requests", "التجاري والطلبات")}</h2>
      <Card title={L("Variation board", "لوحة أوامر التغيير")} className="mb-4" actions={<Link href="/progress/variations" className="text-xs text-brand underline">{L("Open variations", "فتح أوامر التغيير")}</Link>}>
        <div className={`grid gap-3 ${clientView ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
          {VO_COLS.filter((c) => !clientView || c.st !== "AI_DRAFT").map((c) => {
            const items = d.variations.filter((v) => v.status === c.st);
            return (
              <div key={c.st} className="rounded-lg bg-surface p-2">
                <div className="mb-2 flex items-center justify-between px-1"><Pill tone={c.tone}>{ar ? c.ar : c.en}</Pill><span className="text-xs font-semibold tabular">{sar(items.reduce((a, v) => a + v.amountSar, 0))}</span></div>
                <div className="space-y-2">
                  {items.map((v) => (
                    <Link key={v.id} href="/progress/variations" className="block rounded-md border border-line bg-white p-2 text-xs hover:border-brand">
                      <div className="flex justify-between gap-2"><span className="font-mono text-muted">{v.number}</span><span className="font-semibold tabular">{sar(v.amountSar)}</span></div>
                      <div dir="auto" className="mt-0.5 line-clamp-2 font-medium">{v.title}</div>
                      <div className="mt-1 flex justify-between text-muted"><span>{v.site.code}{!clientView && `, ${v.contract.client.name}`}</span><span>{ageDays(v.createdAt)} {L("d", "يوم")}</span></div>
                    </Link>
                  ))}
                  {!items.length && <div className="px-1 py-3 text-center text-xs text-muted">{none(s.lang)}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card title={L("Client request board", "لوحة طلبات العملاء")} className="lg:col-span-2" actions={<Link href="/requests" className="text-xs text-brand underline">{L("All requests", "كل الطلبات")}</Link>}>
          <div className="grid gap-3 md:grid-cols-3">
            {REQ_COLS.map((c) => {
              const items = d.requests.filter((r) => r.status === c.st);
              return (
                <div key={c.st} className="rounded-lg bg-surface p-2">
                  <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold"><span>{ar ? c.ar : c.en}</span><span className="tabular text-muted">{items.length}</span></div>
                  <div className="space-y-2">
                    {items.map((r) => (
                      <div key={r.id} className="rounded-md border border-line bg-white p-2 text-xs">
                        <div className="flex justify-between"><Pill tone={r.kind === "SAFETY_OBSERVATION" ? "bad" : "info"}>{REQ_KIND[r.kind]?.[ar ? 1 : 0] ?? r.kind}</Pill><span className={ageDays(r.createdAt) > 2 && r.status === "OPEN" ? "font-semibold text-red-700" : "text-muted"}>{ageDays(r.createdAt)} {L("d", "يوم")}</span></div>
                        <div dir="auto" className="mt-1 line-clamp-2">{r.description}</div>
                        <div className="mt-1 text-muted">{r.site.code}, {r.number}</div>
                      </div>
                    ))}
                    {!items.length && <div className="px-1 py-3 text-center text-xs text-muted">{none(s.lang)}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card title={L("Variation value by status", "قيمة أوامر التغيير حسب الحالة")}>
          <Donut tableLabel={table} unit="" center={sar(d.variations.reduce((a, v) => a + v.amountSar, 0)).replace("SAR ", "")} sub="SAR" data={VO_COLS.filter((c) => !clientView || c.st !== "AI_DRAFT").map((c) => ({ label: ar ? c.ar : c.en, value: d.variations.filter((v) => v.status === c.st).reduce((a, v) => a + v.amountSar, 0), color: c.st === "AI_DRAFT" ? SERIES[6] : c.st === "RGS_APPROVED" ? STATUS.warning : c.st === "CLIENT_APPROVED" ? STATUS.good : STATUS.critical }))} />
        </Card>
      </div>

      {/* workforce & materials — RGS management only */}
      {!clientView && (
        <>
          <h2 className="mb-2 text-sm font-semibold text-muted">{L("Workforce & materials", "القوى العاملة والمواد")}</h2>
          <div className="mb-5 grid gap-4 lg:grid-cols-3">
            <Card title={L("Crew eligibility today by site", "أهلية الطاقم اليوم حسب الموقع")}>
              <Bars tableLabel={table} colors={[STATUS.good, STATUS.warning, STATUS.critical]} stackNames={[L("Eligible", "مؤهل"), L("Warning", "تحذير"), L("Not eligible", "غير مؤهل")]} rows={d.elig.map((e) => ({ label: e.site.code, values: [e.green, e.amber, e.red] }))} />
            </Card>
            <Card title={L("Saudization & certificates", "السعودة والشهادات")}>
              <div className="space-y-5">
                <Meter label={L("Saudi nationals, whole workforce", "السعوديون، إجمالي القوى العاملة")} value={d.workforceTotal ? (d.workforceSaudi / d.workforceTotal) * 100 : 0} target={30} sub={`${d.workforceSaudi} / ${d.workforceTotal}, ${L("marker = illustrative 30% target", "العلامة = هدف توضيحي 30%")}`} good={d.workforceSaudi / Math.max(1, d.workforceTotal) >= 0.3} />
                <Meter label={L("Saudi nationals, on today's crews", "السعوديون، في طواقم اليوم")} value={d.crewTotal ? (d.crewSaudi / d.crewTotal) * 100 : 0} target={30} sub={`${d.crewSaudi} / ${d.crewTotal}`} good={d.crewSaudi / Math.max(1, d.crewTotal) >= 0.3} />
                <div className="flex items-baseline justify-between border-t border-line pt-3"><span className="text-xs text-muted">{L("Certificates expiring in 30 days", "شهادات تنتهي خلال 30 يومًا")}</span><Link href="/workforce" className="text-lg font-semibold tabular text-brand">{d.certsExpiring30}</Link></div>
              </div>
            </Card>
            <Card title={L("Material loss by location (SAR)", "فقد المواد حسب الموقع (ريال)")}>
              <Bars tableLabel={table} colors={[STATUS.critical]} prefix="SAR " rows={d.lossByLoc.filter((l) => l.sar > 0).map((l) => ({ label: l.label, values: [l.sar] }))} />
            </Card>
          </div>
        </>
      )}

      {/* scorecard */}
      <Card title={L("Site scorecard", "بطاقة أداء المواقع")}>
        <Table head={[L("Site", "الموقع"), L("Active", "نشطة"), L("Tag compliance", "امتثال البطاقات"), L("Due / expired", "مستحقة / منتهية"), L("Crew today", "الطاقم اليوم"), L("Not eligible", "غير مؤهل"), L(`Delay h (${days} d)`, `تأخير (${days} يومًا)`), L("Open requests", "طلبات مفتوحة"), ...(clientView ? [] : [L("Material loss", "فقد المواد")])]}>
          {d.scorecard.map((r) => (
            <tr key={r.site.id}>
              <Td><Link href={`/scaffolds?site=${r.site.id}`} className="font-medium text-brand underline">{r.site.code}</Link><div className="text-xs text-muted">{ar ? r.site.nameAr : r.site.name}{!clientView && `, ${r.site.contract.client.name}`}</div></Td>
              <Td className="tabular">{r.active}</Td>
              <Td><Pill tone={r.compliance >= 100 ? "good" : r.compliance >= 90 ? "warn" : "bad"}>{Math.round(r.compliance)}%</Pill></Td>
              <Td>{r.due ? <Pill tone="bad">{r.due}</Pill> : <span className="text-muted">0</span>}</Td>
              <Td className="tabular">{r.crew}</Td>
              <Td>{r.ineligible ? <Pill tone="bad">{r.ineligible}</Pill> : <span className="text-muted">0</span>}</Td>
              <Td className="tabular">{r.delay || none(s.lang)}</Td>
              <Td className="tabular">{r.openReq || none(s.lang)}</Td>
              {!clientView && <Td className="tabular">{r.loss ? sar(r.loss) : none(s.lang)}</Td>}
            </tr>
          ))}
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted">{L("All figures are computed live from demo data. Status colours always carry a text label.", "جميع الأرقام محسوبة مباشرة من بيانات العرض. ألوان الحالة مصحوبة دائمًا بنص.")}</p>
    </>
  );
}
