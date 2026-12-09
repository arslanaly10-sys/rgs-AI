import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { Btn, Card, Empty, Kpi, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";
import { DAY, slipDays } from "@/lib/rental";
import { markActual, setForecast } from "@/app/actions/warroom";

export default async function WarRoom() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const sites = await visibleSiteIds(s);
  const ms = await prisma.taMilestone.findMany({ where: { siteId: { in: sites } }, include: { site: true }, orderBy: { sort: "asc" } });
  if (!ms.length) {
    return (
      <div className="space-y-6">
        <PageHeader backdrop="radar" title={L("Turnaround war room", "غرفة عمليات الإيقاف")} />
        <Card><Empty>{L("No turnaround is running on your sites. When a shutdown is planned, its milestones, scaffold counts and start-up countdown appear here.", "لا يوجد إيقاف جارٍ على مواقعكم. عند التخطيط لإيقاف تظهر هنا المعالم وعدد السقالات والعد التنازلي للتشغيل.")}</Empty></Card>
      </div>
    );
  }
  const site = ms[0].site;
  const now = new Date();
  const startup = ms[ms.length - 1];
  const daysToStart = Math.ceil((startup.forecastAt.getTime() - now.getTime()) / DAY);
  const slip = slipDays(startup);
  const done = ms.filter((m) => m.actualAt).length;
  const lateCrit = ms.filter((m) => m.critical && !m.actualAt && slipDays(m) > 0);
  const [scafUp, scafTotal, openNcr] = await Promise.all([
    prisma.scaffold.count({ where: { siteId: site.id, status: { in: ["ACTIVE", "MODIFICATION", "INSPECTION_PENDING", "DISMANTLE_REQUESTED"] } } }),
    prisma.scaffold.count({ where: { siteId: site.id } }),
    prisma.ncr.count({ where: { siteId: site.id, status: { not: "CLOSED" } } }),
  ]);
  // Gantt geometry
  const dates = ms.flatMap((m) => [m.plannedAt, m.forecastAt, m.actualAt].filter(Boolean) as Date[]);
  const t0 = Math.min(...dates.map((d) => d.getTime())) - DAY, t1 = Math.max(...dates.map((d) => d.getTime())) + DAY;
  const W = 640, LBL = 0, ROW = 26, H = ms.length * ROW + 30;
  const x = (t: number) => LBL + ((t - t0) / (t1 - t0)) * W;
  const ticks: number[] = [];
  for (let t = Math.ceil(t0 / DAY) * DAY; t <= t1; t += DAY) ticks.push(t);
  const canEdit = (owner: string) => client ? (["admin", "approver"].includes(s.user.clientRole ?? "") || s.user.role === "CLIENT_ADMIN") && !owner.startsWith("RGS") : ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);

  return (
    <div className="space-y-6">
      <PageHeader backdrop="radar"
        title={`${L("Turnaround war room", "غرفة عمليات الإيقاف")} · ${site.code}`}
        sub={L("One screen for the shutdown: every milestone with plan, forecast and actual, the critical path to start-up, and the scaffold count behind it. Both teams update the same plan; a slip on the critical path alerts both TA managers at once.", "شاشة واحدة للإيقاف: كل معلم بالمخطط والمتوقع والفعلي والمسار الحرج حتى التشغيل وعدد السقالات. يحدّث الفريقان نفس الخطة.")}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Start-up (forecast)", "التشغيل (متوقع)")} value={daysToStart > 0 ? `${daysToStart} ${L("days", "يوم")}` : L("today", "اليوم")} sub={fmtDate(startup.forecastAt, s.lang)} />
        <Kpi label={L("Versus plan", "مقارنة بالخطة")} value={slip > 0 ? `+${slip} ${L("d", "يوم")}` : L("on plan", "حسب الخطة")} tone={slip > 1 ? "bad" : slip > 0 ? "warn" : "good"} />
        <Kpi label={L("Milestones done", "المعالم المنجزة")} value={`${done} ${L("of", "من")} ${ms.length}`} />
        <Kpi label={L("Critical & late", "حرجة ومتأخرة")} value={String(lateCrit.length)} tone={lateCrit.length ? "bad" : "good"} />
        <Kpi label={L("Scaffolds standing", "سقالات قائمة")} value={`${scafUp} ${L("of", "من")} ${scafTotal}`} sub={`${openNcr} ${L("open NCRs", "عدم مطابقة مفتوحة")}`} href="/scaffolds" />
      </div>
      <Card title={L("Plan vs forecast vs actual", "المخطط والمتوقع والفعلي")}>
        <div className="flex gap-3 overflow-x-auto" dir="ltr">
          <ul className="shrink-0 pt-[30px] text-xs">
            {ms.map((m) => <li key={m.id} className="flex h-[26px] w-56 items-center gap-1 truncate"><span className="font-mono text-slate-500">{m.code}</span>{m.critical && <span className="text-tred" title="critical path">◆</span>}<span className="truncate" dir={ar ? "rtl" : "ltr"}>{ar ? m.titleAr : m.title}</span></li>)}
          </ul>
          <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[640px] flex-1" role="img" aria-label={L("Turnaround Gantt chart", "مخطط جانت للإيقاف")}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={20} y2={H} stroke="#e2e8f0" strokeWidth={1} />
                <text x={x(t)} y={12} fontSize={9} textAnchor="middle" fill="#64748b">{new Date(t).toISOString().slice(8, 10)}</text>
              </g>
            ))}
            <line x1={x(now.getTime())} x2={x(now.getTime())} y1={16} y2={H} stroke="#0f172a" strokeWidth={1.5} strokeDasharray="3 2" />
            <text x={x(now.getTime()) + 3} y={24} fontSize={9} fill="#0f172a">{L("today", "اليوم")}</text>
            {ms.map((m, i) => {
              const y = 30 + i * ROW;
              const p = x(m.plannedAt.getTime()), f = x((m.actualAt ?? m.forecastAt).getTime());
              const late = slipDays(m) > 0;
              const col = m.actualAt ? (late ? "#b45309" : "#047857") : late ? (m.critical ? "#b91c1c" : "#d97706") : "#2563eb";
              return (
                <g key={m.id}>
                  <title>{`${m.code} ${m.title}\nPlan ${m.plannedAt.toISOString().slice(0, 10)} · ${m.actualAt ? "Actual" : "Forecast"} ${(m.actualAt ?? m.forecastAt).toISOString().slice(0, 10)} · ${slipDays(m) > 0 ? `+${slipDays(m)} d` : "on plan"}`}</title>
                  {f !== p && <line x1={p} x2={f} y1={y + 8} y2={y + 8} stroke={col} strokeWidth={2} />}
                  <rect x={p - 5} y={y + 3} width={10} height={10} rx={2} fill="white" stroke="#94a3b8" strokeWidth={2} />
                  {m.actualAt ? <circle cx={f} cy={y + 8} r={6} fill={col} stroke="white" strokeWidth={2} /> : <path d={`M ${f} ${y + 1} L ${f + 7} ${y + 8} L ${f} ${y + 15} L ${f - 7} ${y + 8} Z`} fill={col} stroke="white" strokeWidth={2} />}
                </g>
              );
            })}
          </svg>
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
          <span><span className="inline-block h-2.5 w-2.5 rounded-sm border-2 border-slate-400 align-middle" /> {L("plan", "المخطط")}</span>
          <span><span className="inline-block h-2.5 w-2.5 rotate-45 bg-blue-600 align-middle" /> {L("forecast", "المتوقع")}</span>
          <span><span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-700 align-middle" /> {L("done", "منجز")}</span>
          <span><span className="text-tred">◆</span> {L("critical path", "المسار الحرج")}</span>
          <span>{L("Red = critical and late; amber = late", "أحمر = حرج ومتأخر؛ برتقالي = متأخر")}</span>
        </div>
      </Card>
      <Card title={L("Milestones", "المعالم")}>
        <Table head={[L("Milestone", "المعلم"), L("Owner", "المسؤول"), L("Plan", "المخطط"), L("Forecast / actual", "المتوقع / الفعلي"), L("Slip", "التأخير"), ""]}>
          {ms.map((m) => {
            const sl = slipDays(m);
            return (
              <tr key={m.id} className="border-t border-line">
                <Td><span className="font-mono text-xs text-slate-500">{m.code}</span> {ar ? m.titleAr : m.title} {m.critical && <Pill tone="bad">{L("critical", "حرج")}</Pill>}</Td>
                <Td className="text-xs">{m.owner}</Td>
                <Td className="text-xs">{fmtDate(m.plannedAt, s.lang)}</Td>
                <Td className="text-xs">{m.actualAt ? <Pill tone="good">{L("done", "منجز")} {fmtDate(m.actualAt, s.lang)}</Pill> : fmtDate(m.forecastAt, s.lang)}</Td>
                <Td className={`text-xs tabular-nums ${sl > 0 ? "font-semibold text-tred" : "text-slate-500"}`}><span dir="ltr">{sl > 0 ? `+${sl}` : sl}</span> {sl ? L("d", "يوم") : ""}</Td>
                <Td>
                  {!m.actualAt && canEdit(m.owner) && (
                    <div className="flex flex-wrap gap-1">
                      <form action={setForecast.bind(null, m.id)} className="flex gap-1">
                        <input type="date" name="forecast" defaultValue={m.forecastAt.toISOString().slice(0, 10)} className="rounded border border-line px-1 py-0.5 text-xs" aria-label={L("Forecast date", "التاريخ المتوقع")} />
                        <input name="note" placeholder={L("why?", "السبب؟")} className="w-20 rounded border border-line px-1 py-0.5 text-xs" />
                        <Btn variant="secondary" className="!px-2 !py-0.5 text-xs">{L("Re-forecast", "تحديث")}</Btn>
                      </form>
                      <form action={markActual.bind(null, m.id)}><Btn className="!px-2 !py-0.5 text-xs">{L("Done", "تم")}</Btn></form>
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
