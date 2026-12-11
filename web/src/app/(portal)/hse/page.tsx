import Link from "next/link";
import { Download, Wind } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime } from "@/components/ui";
import { Bars, Lines } from "@/components/charts";
import { SERIES, STATUS } from "@/lib/palette";
import { INC_KIND } from "@/lib/services";
import { hseStats, windState } from "@/lib/hse";
import { targetFor } from "@/lib/scorecard";
import { STATUS_LABEL, status } from "@/lib/targets";
import { closeCapa, closeIncident, investigate, recordToolbox, recordWind, reportIncident } from "@/app/actions/hse";

export default async function Hse({ searchParams }: { searchParams: Promise<{ wind?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  const sp = await searchParams;
  const [st, incidents, talks, sites] = await Promise.all([
    hseStats(prisma, siteIds),
    prisma.incident.findMany({ where: { siteId: { in: siteIds } }, include: { site: true, actions: { orderBy: { dueAt: "asc" } } }, orderBy: { at: "desc" } }),
    prisma.toolboxTalk.findMany({ where: { siteId: { in: siteIds } }, include: { site: true }, orderBy: { date: "desc" }, take: 10 }),
    prisma.site.findMany({ where: { id: { in: siteIds } }, include: { wind: { orderBy: { at: "asc" }, where: { at: { gte: new Date(Date.now() - 25 * 3600000) } } } }, orderBy: { code: "asc" } }),
  ]);
  const canInvestigate = ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const canClose = ["ADMIN", "RGS_MANAGER"].includes(s.user.role);
  const canTalk = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);
  const windSite = sites.find((x) => x.id === sp.wind) ?? sites.find((x) => x.offshore) ?? sites[0];
  const kinds = client ? ["NEAR_MISS", "UNSAFE_CONDITION", "UNSAFE_ACT"] : Object.keys(INC_KIND);
  const tbl = L("View as table", "عرض كجدول");
  const nm = st.nearMiss, rec = st.recordable;
  const trirGoal = await targetFor(prisma, "trir");

  return (
    <>
      <PageHeader title={L("Health, safety & environment", "الصحة والسلامة والبيئة")} sub={L("Incidents and near misses, investigations and corrective actions, toolbox talks and the wind stop-work rule", "الحوادث والحوادث الوشيكة والتحقيقات والإجراءات التصحيحية وحديث السلامة وقاعدة الإيقاف بسبب الرياح")}
        actions={<Btn href="/api/export/incidents" variant="secondary"><Download className="h-4 w-4" />{L("Export CSV", "تصدير CSV")}</Btn>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Kpi label={L("Days since last LTI", "أيام منذ آخر إصابة مضيعة للوقت")} value={String(st.daysSinceLti)} tone="good" />
        <Kpi label={L("Man-hours (12 mo)", "ساعات العمل (12 شهرًا)")} value={Math.round(st.manHours).toLocaleString("en-US")} />
        <Kpi label="TRIR" value={st.trir.toFixed(2)} sub={L(`per 200k h, target ${trirGoal.target}`, `لكل 200 ألف ساعة، الهدف ${trirGoal.target}`)} tone={STATUS_LABEL[status(st.trir, trirGoal.target, "down", trirGoal.amberBy)].tone} href="/targets" />
        <Kpi label="LTIFR" value={st.ltifr.toFixed(2)} sub={L("per 1M h", "لكل مليون ساعة")} tone={st.ltifr < 1 ? "good" : "warn"} />
        <Kpi label={L("Near-miss : recordable", "وشيك : مسجل")} value={`${nm} : ${rec}`} sub={L("more reporting is good", "زيادة البلاغات مؤشر جيد")} />
        <Kpi label={L("Open corrective actions", "إجراءات تصحيحية مفتوحة")} value={String(st.openCapa)} sub={st.overdueCapa ? `${st.overdueCapa} ${L("overdue", "متأخرة")}` : L("none overdue", "لا متأخرات")} tone={st.overdueCapa ? "bad" : "neutral"} />
        <Kpi label={L("Toolbox talks (30 d)", "أحاديث السلامة (30 يومًا)")} value={String(st.talks30)} sub={`${st.attendance30} ${L("attendances", "حضور")}`} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card title={L("Reports by type (12 months)", "البلاغات حسب النوع (12 شهرًا)")}>
          <Bars tableLabel={tbl} colors={[SERIES[0]]} rows={st.byKind.filter((k) => k.n > 0).map((k) => ({ label: ar ? INC_KIND[k.kind].ar : INC_KIND[k.kind].en, values: [k.n] }))} />
        </Card>
        <Card className="lg:col-span-2" title={`${L("Wind: last 24 h", "الرياح: آخر 24 ساعة")}, ${windSite?.code ?? ""}`}
          actions={<div className="flex gap-1">{sites.map((x) => <Link key={x.id} href={`/hse?wind=${x.id}`} className={`rounded-full px-2 py-0.5 text-[11px] ${x.id === windSite?.id ? "bg-brand text-white" : "bg-surface"}`}>{x.code}</Link>)}</div>}>
          {windSite && (() => {
            const w = windSite.wind;
            const last = w[w.length - 1];
            const state = last ? windState(last.speedMs, last.gustMs, windSite.windLimitMs) : "OK";
            return (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                  <Wind className="h-4 w-4 text-muted" />
                  {last && <span className="tabular">{L("Now", "الآن")} {last.speedMs} m/s, {L("gust", "هبّة")} {last.gustMs} m/s</span>}
                  <Pill tone={state === "STOP" ? "bad" : state === "CAUTION" ? "warn" : "good"}>{state === "STOP" ? L("STOP work at height", "أوقف العمل على ارتفاع") : state === "CAUTION" ? L("Caution: near limit", "تحذير: قريب من الحد") : L("Within limit", "ضمن الحد")}</Pill>
                  <span className="text-xs text-muted">{L("Site limit", "حد الموقع")} {windSite.windLimitMs} m/s</span>
                </div>
                <Lines tableLabel={tbl} height={170} unit=" m/s" labels={w.map((x) => x.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))}
                  series={[{ name: L("Gust", "الهبّة"), color: SERIES[1], values: w.map((x) => x.gustMs) }, { name: L("Mean speed", "متوسط السرعة"), color: SERIES[0], values: w.map((x) => x.speedMs) }, { name: L("Stop limit", "حد الإيقاف"), color: STATUS.critical, values: w.map(() => windSite.windLimitMs) }]} />
                {w.filter((x) => x.action).map((x) => <p key={x.id} className="mt-1 text-xs text-tred">{fmtDateTime(x.at, s.lang)}: {x.action}</p>)}
                {(!client || s.user.role === "CLIENT_INSPECTOR") && (
                  <form action={recordWind.bind(null, windSite.id)} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3 text-xs">
                    <label>{L("Mean (m/s)", "المتوسط (م/ث)")}<input name="speed" type="number" step="0.1" required className="mt-1 block w-24 rounded border border-line px-2 py-1" /></label>
                    <label>{L("Gust (m/s)", "الهبّة (م/ث)")}<input name="gust" type="number" step="0.1" className="mt-1 block w-24 rounded border border-line px-2 py-1" /></label>
                    <Btn variant="secondary">{L("Record reading", "تسجيل القراءة")}</Btn>
                    <span className="text-muted">{L("Above the limit the portal suspends work-at-height permits and flags scaffolds for post-weather inspection.", "فوق الحد تعلّق البوابة تصاريح العمل على ارتفاع وتطلب فحص السقالات بعد الطقس.")}</span>
                  </form>
                )}
              </>
            );
          })()}
        </Card>
      </div>

      <Card className="mb-4" title={client ? L("Report a safety observation", "الإبلاغ عن ملاحظة سلامة") : L("Report an incident or near miss", "الإبلاغ عن حادث أو حادث وشيك")}>
        <form action={reportIncident} className="grid gap-2 md:grid-cols-[150px_190px_120px_1fr]">
          <label className="text-xs">{L("Site", "الموقع")}<select name="siteId" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></label>
          <label className="text-xs">{L("Type", "النوع")}<select name="kind" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm">{kinds.map((k) => <option key={k} value={k}>{ar ? INC_KIND[k].ar : INC_KIND[k].en}</option>)}</select></label>
          <label className="text-xs">{L("Potential severity", "الخطورة المحتملة")}<select name="severity" defaultValue="MEDIUM" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm"><option value="LOW">{L("Low", "منخفضة")}</option><option value="MEDIUM">{L("Medium", "متوسطة")}</option><option value="HIGH">{L("High", "عالية")}</option></select></label>
          <label className="text-xs">{L("What happened?", "ماذا حدث؟")}<input name="title" required dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
          <label className="text-xs md:col-span-2">{L("Details", "التفاصيل")}<input name="description" dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
          <label className="text-xs">{L("Immediate action taken", "الإجراء الفوري")}<input name="immediate" dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
          <div className="flex items-end"><Btn>{L("Submit report", "إرسال البلاغ")}</Btn></div>
        </form>
      </Card>

      <Card className="mb-4" title={L("Incidents, investigations & corrective actions", "الحوادث والتحقيقات والإجراءات التصحيحية")}>
        <div className="divide-y divide-line">
          {incidents.map((i) => (
            <div key={i.id} className="grid gap-3 py-3 lg:grid-cols-[1fr_1fr]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{i.number}</span>
                  <Pill tone={INC_KIND[i.kind]?.tone}>{ar ? INC_KIND[i.kind]?.ar : INC_KIND[i.kind]?.en}</Pill>
                  <Pill tone={i.severity === "HIGH" ? "bad" : i.severity === "MEDIUM" ? "warn" : "neutral"}>{i.severity}</Pill>
                  <Pill tone={i.status === "CLOSED" ? "good" : i.status === "OPEN" ? "warn" : "info"}>{i.status}</Pill>
                  <span className="text-xs text-muted">{i.site.code}, {fmtDate(i.at, s.lang)}</span>
                </div>
                <div className="mt-1 font-medium" dir="auto">{i.title}</div>
                <p className="text-sm text-muted" dir="auto">{i.description}</p>
                {i.rootCause && <p className="mt-1 text-xs"><b>{L("Root cause:", "السبب الجذري:")}</b> <span dir="auto">{i.rootCause}</span></p>}
              </div>
              <div>
                <ul className="space-y-1">
                  {i.actions.map((a) => {
                    const late = a.status === "OPEN" && a.dueAt.getTime() < Date.now();
                    return (
                      <li key={a.id} className="flex items-start justify-between gap-2 rounded border border-line px-2 py-1.5 text-xs">
                        <div><span dir="auto">{a.action}</span><div className="text-muted">{a.owner}, {L("due", "الاستحقاق")} {fmtDate(a.dueAt, s.lang)}</div></div>
                        {a.status === "DONE" ? <Pill tone="good">{L("Done", "منجز")}</Pill> : late ? <Pill tone="bad">{L("Overdue", "متأخر")}</Pill> : <Pill tone="warn">{L("Open", "مفتوح")}</Pill>}
                        {a.status === "OPEN" && canInvestigate && <form action={closeCapa.bind(null, a.id)}><button className="rounded bg-surface px-2 py-0.5 hover:bg-line">{L("Close", "إغلاق")}</button></form>}
                      </li>
                    );
                  })}
                </ul>
                {i.status !== "CLOSED" && canInvestigate && (
                  <form action={investigate.bind(null, i.id)} className="mt-2 grid grid-cols-[1fr_120px_70px_auto] gap-1 text-xs">
                    {!i.rootCause && <input name="rootCause" dir="auto" placeholder={L("Root cause", "السبب الجذري")} className="col-span-4 rounded border border-line px-2 py-1" />}
                    <input name="action" dir="auto" placeholder={L("Corrective action", "إجراء تصحيحي")} className="rounded border border-line px-2 py-1" />
                    <input name="owner" placeholder={L("Owner", "المسؤول")} className="rounded border border-line px-2 py-1" />
                    <input name="dueDays" type="number" defaultValue={7} className="rounded border border-line px-2 py-1" title={L("Due in days", "خلال أيام")} />
                    <Btn variant="secondary">{L("Save", "حفظ")}</Btn>
                  </form>
                )}
                {i.status !== "CLOSED" && canClose && i.rootCause && i.actions.length > 0 && i.actions.every((a) => a.status === "DONE") && (
                  <form action={closeIncident.bind(null, i.id)} className="mt-2"><Btn>{L("Close incident", "إغلاق الحادث")}</Btn></form>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title={L("Toolbox talks", "أحاديث السلامة")}>
        {canTalk && (
          <form action={recordToolbox} className="mb-3 flex flex-wrap items-end gap-2">
            <label className="text-xs">{L("Site", "الموقع")}<select name="siteId" className="mt-1 block rounded-md border border-line px-2 py-1.5 text-sm">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></label>
            <label className="flex-1 text-xs">{L("Topic", "الموضوع")}<input name="topic" required dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
            <Btn variant="secondary">{L("Record talk (today's crew attends)", "تسجيل الحديث (يحضر طاقم اليوم)")}</Btn>
          </form>
        )}
        <Table head={[L("Date", "التاريخ"), L("Site", "الموقع"), L("Topic", "الموضوع"), L("Led by", "قدّمه"), L("Attendees", "الحضور")]}>
          {talks.map((t) => <tr key={t.id}><Td className="text-xs">{fmtDateTime(t.date, s.lang)}</Td><Td className="text-xs">{t.site.code}</Td><Td>{ar ? t.topicAr : t.topic}</Td><Td className="text-xs">{t.conductedBy}</Td><Td className="tabular">{t.attendeeIds.length}</Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
