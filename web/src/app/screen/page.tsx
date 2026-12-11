import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { siteHealth, dimText, RAG_STYLE, type Rag } from "@/lib/health";
import { activityFeed } from "@/lib/activity";
import { pendingSignOffs } from "@/lib/signoffs";
import { buildBriefing, type BriefItem } from "@/lib/briefing";
import { Donut, Bars } from "@/components/charts";
import { SERIES, STATUS } from "@/lib/palette";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const TZ = "Asia/Riyadh";
const pl = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const TONE: Record<BriefItem["tone"], string> = { bad: STATUS.critical, warn: STATUS.warning, good: STATUS.good, info: SERIES[0] };
const RAG_COLOR: Record<Rag, string> = { RED: STATUS.critical, AMBER: STATUS.warning, GREEN: STATUS.good };

function Panel({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col rounded-xl border border-line bg-surface/60 p-4 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-2"><h2 className="text-sm font-semibold text-ink">{title}</h2>{aside}</div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

/** Wall screen for a client control room or the RGS operations room. Refreshes every 60 s; no interaction needed. */
export default async function Screen() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const [rows, feed, wind, signoffs, alerts, gate] = await Promise.all([
    siteHealth(prisma, siteIds, { commercial }),
    activityFeed(prisma, siteIds, 1, commercial),
    prisma.windReading.findMany({ where: { siteId: { in: siteIds } }, orderBy: { at: "desc" }, distinct: ["siteId"] }),
    pendingSignOffs(prisma, siteIds, commercial),
    prisma.alert.findMany({ where: { resolved: false, OR: [{ siteId: { in: siteIds } }, ...(client ? [] : [{ siteId: null }])] }, orderBy: [{ severity: "asc" }, { createdAt: "desc" }], take: 6, include: { site: true } }),
    prisma.accessEvent.findMany({ where: { zone: { siteId: { in: siteIds } }, at: { gte: new Date(Date.now() - DAY) }, direction: "IN" }, select: { result: true, zone: { select: { siteId: true } } } }),
  ]);
  const brief = await buildBriefing(prisma, siteIds, rows, signoffs, client, client ? "client" : "rgs");
  const sum = (k: keyof (typeof rows)[number]["counts"]) => rows.reduce((a, r) => a + r.counts[k], 0);
  const rag = (r: Rag) => rows.filter((x) => x.overall === r).length;
  const now = new Date();
  const locale = ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
  const sep = ar ? "، " : ", ";
  const time = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });

  const healthData = [
    { label: L("Action needed", "يتطلب إجراء"), value: rag("RED"), color: STATUS.critical },
    { label: L("Watch", "مراقبة"), value: rag("AMBER"), color: STATUS.warning },
    { label: L("On track", "على المسار"), value: rag("GREEN"), color: STATUS.good },
  ];
  const label = (r: (typeof rows)[number]) => `${r.code}: ${ar ? r.nameAr : r.name}`;
  const issueNames = [L("Red or expired tags", "بطاقات حمراء أو منتهية"), L("Open NCRs", "عدم مطابقة مفتوح"), L("Overdue CAPA", "إجراءات تصحيحية متأخرة"), L("Late dependencies", "اعتماديات متأخرة")];
  const issueRows = rows
    .map((r) => ({ label: label(r), values: [r.counts.redTags, r.counts.openNcr, r.counts.openCapa, r.counts.depsLate] }))
    .sort((a, b) => b.values.reduce((t, v) => t + v, 0) - a.values.reduce((t, v) => t + v, 0));
  const gateRows = rows
    .map((r) => { const mine = gate.filter((g) => g.zone.siteId === r.id); return { label: label(r), values: [mine.filter((g) => g.result === "GRANTED").length, mine.filter((g) => g.result !== "GRANTED").length] }; })
    .filter((r) => r.values[0] + r.values[1] > 0)
    .sort((a, b) => b.values[0] + b.values[1] - (a.values[0] + a.values[1]));
  const refused = gate.filter((g) => g.result !== "GRANTED").length;

  const kpis: { k: string; v: string; sub?: string; tone?: Rag }[] = [
    { k: L("Projects needing action", "مشاريع تتطلب إجراء"), v: `${rag("RED")} ${L("of", "من")} ${rows.length}`, sub: `${rag("AMBER")} ${L("to watch", "للمراقبة")}`, tone: rag("RED") ? "RED" : "GREEN" },
    { k: L("On site now", "في الموقع الآن"), v: String(sum("inside")), sub: `${sum("crewToday")} ${L("rostered today", "مجدولون اليوم")}` },
    { k: L("Live permits", "تصاريح سارية"), v: String(sum("permitsLive")), sub: `${refused} ${L("refused at the gate today", "رفض عند البوابة اليوم")}` },
    { k: L("Red or expired tags", "بطاقات حمراء أو منتهية"), v: String(sum("redTags")), sub: ar ? `${sum("inspDue")} فحص مستحق` : `${pl(sum("inspDue"), "inspection")} due`, tone: sum("redTags") ? "RED" : "GREEN" },
    { k: L("Open NCRs", "عدم مطابقة مفتوح"), v: String(sum("openNcr")), sub: ar ? `${sum("qaHolds")} إيقاف جودة` : pl(sum("qaHolds"), "QA hold"), tone: sum("openNcr") ? "AMBER" : "GREEN" },
    { k: L("HSE reports, 30 days", "بلاغات السلامة، 30 يوماً"), v: String(sum("incidents30")), sub: ar ? `${sum("openCapa")} إجراءات مفتوحة` : `${pl(sum("openCapa"), "action")} open`, tone: sum("openCapa") ? "AMBER" : "GREEN" },
  ];
  const columns: [string, BriefItem[]][] = [[L("Before the work", "قبل العمل"), brief.before], [L("During the work", "أثناء العمل"), brief.during], [L("After the work: handover", "بعد العمل: التسليم"), brief.after]];

  return (
    <div data-theme="screen" dir={ar ? "rtl" : "ltr"} className="min-h-screen bg-[#0b1420] p-6 text-ink">
      <meta httpEquiv="refresh" content="60" />
      <header className="mb-5 flex flex-wrap items-center gap-4">
        <div className="grid h-10 w-10 place-items-center rounded bg-accent font-bold text-white">RGS</div>
        <div>
          <h1 className="text-xl font-semibold">{L("Control room", "غرفة التحكم")}{sep}{ar ? s.user.org.nameAr || s.user.org.name : s.user.org.name}</h1>
          <div className="text-sm text-muted">{now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", timeZone: TZ })}{sep}{time(now)} {L("Riyadh time. Refreshes every minute.", "بتوقيت الرياض. يتحدث كل دقيقة.")}</div>
        </div>
        <div className="ms-auto flex items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-muted"><span className="h-2 w-2 animate-pulse rounded-full" style={{ background: STATUS.good }} />{L("Live", "مباشر")}</span>
          <Link href={client ? "/client" : "/command"} className="rounded border border-line px-3 py-1.5 text-sm text-ink hover:bg-white/10">{L("Exit screen", "خروج")}</Link>
        </div>
      </header>

      {/* headline figures */}
      <section className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((t) => (
          <div key={t.k} className="rounded-xl border border-line bg-surface/60 p-4">
            <div className="flex items-center gap-2 text-xs text-muted">{t.tone && <span className="h-2 w-2 rounded-full" style={{ background: RAG_COLOR[t.tone] }} />}{t.k}</div>
            <div className="mt-1 text-4xl font-semibold tabular-nums" style={t.tone && t.tone !== "GREEN" ? { color: RAG_COLOR[t.tone] } : undefined}>{t.v}</div>
            {t.sub && <div className="mt-1 text-xs text-muted">{t.sub}</div>}
          </div>
        ))}
      </section>

      {/* briefing + health */}
      <div className="mb-4 grid gap-4 xl:grid-cols-12">
        <section className="rounded-xl border border-line bg-surface/60 p-5 xl:col-span-9">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded bg-accent px-2 py-0.5 text-xs font-semibold text-white">{L("Daily briefing", "الإحاطة اليومية")}</span>
            <span className="text-xs text-muted">{L(`Agents, last 24 h: ${brief.agents.actions} actions, about ${brief.agents.hours} h of work, ${brief.agents.escalated} handed to people`, `الوكلاء، آخر 24 ساعة: ${brief.agents.actions} إجراء، نحو ${brief.agents.hours} ساعة عمل، ${brief.agents.escalated} أحيلت لأشخاص`)}</span>
          </div>
          <p className="mt-3 text-xl font-semibold leading-snug">{ar ? brief.headlineAr : brief.headlineEn}</p>
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            {columns.map(([h, items], i) => (
              <div key={h}>
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="grid h-5 w-5 place-items-center rounded-full border border-line text-[11px] text-muted">{i + 1}</span>{h}</div>
                <ul className="space-y-1.5 text-sm">
                  {items.slice(0, 4).map((it) => (
                    <li key={it.en} className="flex gap-2"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: TONE[it.tone] }} /><span className="text-ink/90">{ar ? it.ar : it.en}</span></li>
                  ))}
                  {items.length > 4 && <li className="ps-4 text-xs text-muted">{L(`and ${items.length - 4} more`, `و${items.length - 4} أخرى`)}</li>}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <Panel title={L("Project health", "حالة المشاريع")} className="xl:col-span-3">
          <Donut data={healthData} center={String(rows.length)} sub={L("projects", "مشروع")} tableLabel={L("View as table", "عرض كجدول")} />
        </Panel>
      </div>

      {/* charts + alerts */}
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Panel title={L("Open issues by project", "المشكلات المفتوحة حسب المشروع")}>
          <Bars rows={issueRows} stackNames={issueNames} colors={[SERIES[1], SERIES[0], SERIES[3], SERIES[2]]} tableLabel={L("View as table", "عرض كجدول")} />
        </Panel>
        <Panel title={L("Restricted-zone gate reads, last 24 h", "قراءات بوابات المناطق المقيدة، آخر 24 ساعة")}>
          {gateRows.length
            ? <Bars rows={gateRows} stackNames={[L("Entry granted", "دخول مسموح"), L("Entry refused", "دخول مرفوض")]} colors={[STATUS.good, STATUS.critical]} tableLabel={L("View as table", "عرض كجدول")} />
            : <p className="py-6 text-center text-sm text-muted">{L("No gate reads in the last 24 hours.", "لا قراءات للبوابات في آخر 24 ساعة.")}</p>}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[[L("reads", "قراءة"), gate.length, undefined], [L("granted", "مسموح"), gate.length - refused, STATUS.good], [L("refused", "مرفوض"), refused, refused ? STATUS.critical : undefined]].map(([k, v, c]) => (
              <div key={String(k)} className="rounded-lg bg-white/5 py-2"><div className="text-2xl font-semibold tabular-nums" style={c ? { color: String(c) } : undefined}>{String(v)}</div><div className="text-xs text-muted">{String(k)}</div></div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">{L("Every read at a restricted-zone gate, checked against the permit, induction and device list.", "كل قراءة عند بوابة منطقة مقيدة، مطابقة مع التصريح والتعريف وقائمة الأجهزة.")}</p>
        </Panel>
        <Panel title={L("Live alerts", "التنبيهات الحية")}>
          <ul className="space-y-2.5 text-sm">
            {alerts.map((a) => {
              const c = a.severity === "CRITICAL" ? STATUS.critical : a.severity === "WARNING" ? STATUS.warning : SERIES[0];
              return (
                <li key={a.id} className="flex gap-2.5">
                  <span className="mt-0.5 shrink-0 self-start rounded border px-1.5 text-[11px] font-medium" style={{ borderColor: c, color: c }}>{a.severity === "CRITICAL" ? L("critical", "حرج") : a.severity === "WARNING" ? L("warning", "تحذير") : L("info", "معلومة")}</span>
                  <div className="min-w-0"><div className="line-clamp-2">{ar ? a.titleAr : a.title}</div><div className="text-xs text-muted">{a.site?.code ?? "RGS"}{sep}{time(a.createdAt)}</div></div>
                </li>
              );
            })}
            {!alerts.length && <li className="text-muted">{L("No open alerts.", "لا توجد تنبيهات.")}</li>}
          </ul>
        </Panel>
      </div>

      {/* every project */}
      <section className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {rows.map((r) => {
          const w = wind.find((x) => x.siteId === r.id);
          const st = RAG_STYLE[r.overall];
          return (
            <div key={r.id} className="rounded-xl border border-line border-s-[6px] bg-surface/60 p-4" style={{ borderInlineStartColor: RAG_COLOR[r.overall] }}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-lg font-semibold">{r.code}</div>
                <div className="inline-flex items-center gap-1.5 text-sm font-medium"><span className="h-2 w-2 rounded-full" style={{ background: RAG_COLOR[r.overall] }} />{ar ? st.ar : st.en}</div>
              </div>
              <div className="truncate text-sm text-muted">{ar ? r.nameAr : r.name}{sep}{ar ? r.clientAr : r.client}</div>
              <div className="mt-3 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${r.progressPct}%`, background: SERIES[0] }} /></div>
                <span className="text-sm font-semibold tabular-nums">{r.progressPct}%</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                {[[L("on site", "بالموقع"), r.counts.inside, false], [L("red tags", "بطاقات حمراء"), r.counts.redTags, r.counts.redTags > 0], [L("open NCRs", "عدم مطابقة"), r.counts.openNcr, false]].map(([k, v, hot]) => (
                  <div key={String(k)} className="rounded bg-white/5 py-1.5"><div className="text-lg font-semibold tabular-nums" style={hot ? { color: STATUS.critical } : undefined}>{String(v)}</div><div className="text-muted">{String(k)}</div></div>
                ))}
              </div>
              <div className="mt-2 text-xs text-muted">{dimText(r.schedule, s.lang).why}{w ? `${sep}${L("wind", "الرياح")} ${w.speedMs}${sep}${L("gust", "هبات")} ${w.gustMs} ${L("m/s", "م/ث")}` : ""}</div>
            </div>
          );
        })}
        {rows.length % 4 !== 0 && (
          <div className="flex flex-col justify-center rounded-xl border border-dashed border-line p-4 text-sm text-muted xl:col-span-[var(--fill)]" style={{ ["--fill" as string]: 4 - (rows.length % 4) }}>
            <div className="text-xs">{client ? L("Waiting for your signature", "بانتظار توقيعكم") : L("Waiting for the client", "بانتظار العملاء")}</div>
            <div className="mt-1 text-3xl font-semibold tabular-nums text-ink">{brief.counts.toSign}</div>
            <div>{L(`${brief.counts.toSign === 1 ? "item" : "items"} to sign, ${pl(brief.counts.lateDeps, "dependency", "dependencies")} late`, `بنود للتوقيع، ${brief.counts.lateDeps} اعتماديات متأخرة`)}</div>
          </div>
        )}
      </section>

      {/* last 24 hours */}
      <Panel title={L("Last 24 hours", "آخر 24 ساعة")}>
        <ul className="grid gap-x-8 gap-y-1.5 text-sm md:grid-cols-2">
          {feed.slice(0, 12).map((a, i) => (
            <li key={i} className="flex min-w-0 gap-3">
              <span className="w-11 shrink-0 tabular-nums text-muted">{time(a.at)}</span>
              <span className="inline-flex shrink-0 items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: a.tone === "bad" ? STATUS.critical : a.tone === "warn" ? STATUS.warning : a.tone === "good" ? STATUS.good : "var(--muted)" }} />{ar ? a.ar : a.en}</span>
              <bdi className="truncate text-muted">{ar ? a.titleAr : a.title}</bdi>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
