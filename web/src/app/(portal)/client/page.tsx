import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, PenLine, Link2, TriangleAlert, Eye, Bot, Sparkles, CircleAlert, CircleCheck, Clock } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient, scopedSiteIds, commercialSiteIds } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { pendingSignOffs } from "@/lib/signoffs";
import { activityFeed } from "@/lib/activity";
import { buildBriefing } from "@/lib/briefing";
import { SiteMap } from "@/components/SiteMap";
import { AgentFeed } from "@/components/AgentFeed";
import { Card, Kpi, PageHeader, Pill, fmtDate, fmtDateTime, sar, Meta } from "@/components/ui";
import { RagPill, ContactCard } from "@/components/blocks";
import { Photo } from "@/components/Photo";
import { none } from "@/lib/i18n";
import { imgOr } from "@/lib/img";
import { Donut, Bars, Columns } from "@/components/charts";
import { SERIES, STATUS, TAG } from "@/lib/palette";

const PHASE: Record<string, { en: string; ar: string }> = {
  PRE_MOB: { en: "Before mobilisation", ar: "قبل التجهيز" }, MOBILISE: { en: "Mobilising", ar: "التجهيز" }, EXECUTE: { en: "In execution", ar: "قيد التنفيذ" },
  CLOSE_OUT: { en: "Close-out & handover", ar: "الإغلاق والتسليم" }, DEMOB: { en: "Demobilised", ar: "تم الانسحاب" },
};

export default async function ClientHome() {
  const s = await requireSession();
  if (!isClient(s)) redirect("/");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const [health, signoffs, deps, rgsContacts, activity] = await Promise.all([
    siteHealth(prisma, siteIds, { commercial }),
    pendingSignOffs(prisma, siteIds, commercial),
    prisma.commitment.findMany({ where: { siteId: { in: siteIds }, kind: "DEPENDENCY", party: "CLIENT", status: { not: "DONE" } }, include: { site: true }, orderBy: { dueAt: "asc" } }),
    prisma.user.findMany({ where: { id: { in: ["u-pm", "u-sup", "u-qa", "u-hse"] } } }).then((u) => ["u-pm", "u-sup", "u-qa", "u-hse"].map((id) => u.find((x) => x.id === id)!).filter(Boolean)),
    activityFeed(prisma, siteIds, 7, commercial).then((x) => x.slice(0, 7)),
  ]);
  const scans = await prisma.tagScan.count({ where: { tag: { siteId: { in: siteIds } }, at: { gte: new Date(Date.now() - 86_400_000) } } });
  const brief = await buildBriefing(prisma, siteIds, health, signoffs);
  const agentActs = await prisma.agentAction.findMany({ where: { siteId: { in: siteIds }, clientVisible: true }, include: { agent: true }, orderBy: { at: "desc" }, take: 8 });
  const toneCls = { bad: "bg-tred", warn: "bg-amber-500", good: "bg-tgreen", info: "bg-brand" } as const;
  const DAYS = 14;
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const [tagGroups, agentDays] = await Promise.all([
    prisma.scaffold.groupBy({ by: ["tagColor"], where: { siteId: { in: siteIds }, status: { notIn: ["DISMANTLED"] } }, _count: { _all: true } }),
    prisma.agentAction.findMany({ where: { siteId: { in: siteIds }, clientVisible: true, at: { gte: since } }, select: { at: true, status: true } }),
  ]);
  const tagCount = (c: string) => tagGroups.find((g) => g.tagColor === c)?._count._all ?? 0;
  const tagData = [
    { label: L("Green: safe to use", "أخضر: آمنة"), value: tagCount("GREEN"), color: TAG.GREEN },
    { label: L("Yellow: restricted use", "أصفر: استخدام مقيد"), value: tagCount("YELLOW"), color: TAG.YELLOW },
    { label: L("Red: do not use", "أحمر: ممنوع الاستخدام"), value: tagCount("RED"), color: TAG.RED },
    { label: L("Not yet tagged", "بدون بطاقة بعد"), value: tagCount("NONE"), color: STATUS.neutral },
  ];
  const tagTotal = tagData.reduce((t, d) => t + d.value, 0);
  const dayKeys = Array.from({ length: DAYS }, (_, i) => { const d = new Date(Date.now() - (DAYS - 1 - i) * 86_400_000); return d.toISOString().slice(0, 10); });
  const dayLabels = dayKeys.map((k) => new Date(`${k}T12:00:00Z`).toLocaleDateString(ar ? "ar-SA-u-nu-latn" : "en-GB", { day: "2-digit", month: "short" }));
  const byDay = (pred: (st: string) => boolean) => dayKeys.map((k) => agentDays.filter((a) => a.at.toISOString().slice(0, 10) === k && pred(a.status)).length);
  const handled = byDay((st) => st !== "ESCALATED"), escalated = byDay((st) => st === "ESCALATED");
  // a different photo per project card, so no two cards look the same
  const LAND = ["/img/site-petrochem.jpg", "/img/photos/tag-on-cladding.jpg", "/img/svc-waterproofing.jpg"];
  const SEA = ["/img/site-offshore.jpg", "/img/scaffold-offshore.jpg"];
  const used = new Set<string>();
  const photos = health.map((h) => {
    const list = h.offshore ? SEA : LAND;
    const own = h.photo && imgOr(h.photo) === h.photo ? h.photo : null;
    const pick = own && !used.has(own) ? own : list.find((x) => !used.has(x) && imgOr(x) === x) ?? list[0];
    used.add(pick);
    return pick;
  });
  const pic = (_h: (typeof health)[number], i: number) => photos[i];
  const RAG_LABEL = { RED: L("action needed", "يتطلب إجراء"), AMBER: L("watch", "مراقبة"), GREEN: L("on track", "على المسار") } as const;
  const tot = (k: keyof (typeof health)[number]["counts"]) => health.reduce((a, h) => a + h.counts[k], 0);

  return (
    <div className="space-y-6">
      <PageHeader backdrop="waves"
        title={`${L("Welcome", "مرحباً")}, ${(ar ? s.user.nameAr : s.user.name).split(" ")[0]}`}
        sub={L(`${s.user.org.name}: your projects with Resa Gulf Scaffolding. What is happening, what needs you, and who to call.`, `${s.user.org.nameAr}: مشاريعكم مع ريسا الخليج. ما يحدث، وما يحتاجكم، ومن تتصلون به.`)}
      />

      <section data-anim="card" aria-labelledby="brief-title" className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="grid gap-6 border-b border-line bg-gradient-to-br from-brand/[0.04] to-transparent p-5 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand px-2 py-0.5 text-xs font-semibold text-white"><Sparkles className="h-3.5 w-3.5" aria-hidden />{L("Daily briefing", "الإحاطة اليومية")}</span>
              <span>{new Date().toLocaleDateString(ar ? "ar-SA-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
            </div>
            <h2 id="brief-title" className="mt-2 text-xl font-semibold text-ink md:text-2xl">{L("Good morning. Here is your day.", "صباح الخير. هذا يومكم.")}</h2>
            <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-ink/80">{ar ? brief.headlineAr : brief.headlineEn}</p>
            <ul className="mt-4 flex flex-wrap gap-2 text-sm">
              {brief.counts.red > 0 && <li><Link href="/projects" className="inline-flex items-center gap-1.5 rounded-full border border-tred/30 bg-tred/5 px-3 py-1 font-medium text-tred-ink hover:bg-tred/10"><CircleAlert className="h-4 w-4" aria-hidden />{brief.counts.red} {RAG_LABEL.RED}</Link></li>}
              {brief.counts.amber > 0 && <li><Link href="/projects" className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-50 px-3 py-1 font-medium text-tyellow-ink hover:bg-amber-100"><Clock className="h-4 w-4" aria-hidden />{brief.counts.amber} {RAG_LABEL.AMBER}</Link></li>}
              {brief.counts.green > 0 && <li><Link href="/projects" className="inline-flex items-center gap-1.5 rounded-full border border-tgreen/30 bg-tgreen/5 px-3 py-1 font-medium text-tgreen-strong hover:bg-tgreen/10"><CircleCheck className="h-4 w-4" aria-hidden />{brief.counts.green} {RAG_LABEL.GREEN}</Link></li>}
              <li><Link href="/signoffs" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 font-medium text-ink hover:border-brand/40"><PenLine className="h-4 w-4" aria-hidden />{brief.counts.toSign} {L("to sign", "للتوقيع")}</Link></li>
              {brief.counts.lateDeps > 0 && <li><Link href="/dependencies" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 font-medium text-ink hover:border-brand/40"><Link2 className="h-4 w-4" aria-hidden />{brief.counts.lateDeps} {L("late on your side", "متأخر من جانبكم")}</Link></li>}
            </ul>
          </div>
          <Link href="/agents" className="flex items-center gap-4 rounded-xl border border-line bg-white p-4 hover:border-brand/40 lg:w-72">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><Bot className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-xs text-muted">{L("Agents, last 24 h", "الوكلاء، آخر 24 ساعة")}</span>
              <span className="block text-lg font-semibold text-ink"><bdi dir="ltr" className="tabular">{brief.agents.actions}</bdi> {L("actions", "إجراء")}</span>
              <span className="block text-xs text-muted">{L(`about ${brief.agents.hours} h of work, ${brief.agents.escalated} handed to people`, `نحو ${brief.agents.hours} ساعة عمل، ${brief.agents.escalated} أحيلت لأشخاص`)}</span>
            </span>
          </Link>
        </div>
        <div className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0 rtl:md:divide-x-reverse">
          {([["before", L("Before the work", "قبل العمل"), brief.before], ["during", L("During the work", "أثناء العمل"), brief.during], ["after", L("After the work: handover", "بعد العمل: التسليم"), brief.after]] as const).map(([k, label, items], idx) => (
            <div key={k} className="p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><span className="grid h-6 w-6 place-items-center rounded-full bg-surface text-xs tabular text-muted">{idx + 1}</span>{label}</div>
              <ul className="space-y-2.5 text-sm">
                {items.length ? items.map((it, i) => <li key={i} className="flex gap-2.5"><span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${toneCls[it.tone]}`} aria-hidden /><Link href={it.href} className="leading-snug hover:text-brand">{ar ? it.ar : it.en}</Link></li>) : <li className="text-muted">{none(s.lang)}</li>}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Waiting for your signature", "بانتظار توقيعك")} value={String(signoffs.length)} tone={signoffs.some((x) => x.urgent) ? "bad" : signoffs.length ? "warn" : "good"} href="/signoffs" />
        <Kpi label={L("RGS waiting on you", "RGS بانتظاركم")} value={String(deps.length)} sub={`${deps.filter((d) => d.status === "MISSED" || d.dueAt < new Date()).length} ${L("late", "متأخر")}`} tone={deps.some((d) => d.status === "MISSED") ? "bad" : deps.length ? "warn" : "good"} href="/dependencies" />
        <Kpi label={L("People on site now", "في الموقع الآن")} value={String(tot("inside"))} sub={`${tot("crewToday")} ${L("rostered today", "مجدول اليوم")}`} href="/access" />
        <Kpi label={L("Scaffolds / red tags", "السقالات / بطاقات حمراء")} value={`${tot("tags")} / ${tot("redTags")}`} tone={tot("redTags") ? "bad" : "good"} href="/scaffolds" />
        <Kpi label={L("Open NCRs / QA holds", "عدم مطابقة / إيقاف جودة")} value={`${tot("openNcr")} / ${tot("qaHolds")}`} tone={tot("openNcr") ? "warn" : "good"} href="/findings" />
        <Kpi label={L("Tag scans (24 h)", "مسح البطاقات (24 ساعة)")} value={String(scans)} sub={L("RFID, barcode, QR and OCR", "RFID وباركود وQR وOCR")} href="/tags" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L("Scaffold tags right now", "بطاقات السقالات الآن")} actions={<Link href="/scaffolds" className="text-sm text-brand">{L("Register", "السجل")}</Link>}>
          <div className="p-4">
            <Donut data={tagData} center={String(tagTotal)} sub={L("scaffolds", "سقالة")} tableLabel={L("View as table", "عرض كجدول")} />
          </div>
        </Card>
        <Card title={L("Installed progress by project", "نسبة الإنجاز حسب المشروع")} actions={<Link href="/progress" className="text-sm text-brand">{L("Progress", "التقدم")}</Link>}>
          <div className="p-4">
            <Bars max={100} unit="%" colors={[SERIES[0]]} tableLabel={L("View as table", "عرض كجدول")}
              rows={health.map((h) => ({ label: `${h.code}: ${ar ? h.nameAr : h.name}`, values: [h.progressPct], note: `(${RAG_LABEL[h.overall as keyof typeof RAG_LABEL] ?? ""})` }))} />
            <p className="mt-3 text-xs text-muted">{L("Share of planned scope installed. The note is the project's health colour, from fixed thresholds.", "نسبة النطاق المخطط المنجز. الملاحظة هي لون حالة المشروع وفق حدود ثابتة.")}</p>
          </div>
        </Card>
        <Card title={L(`Agent work, last ${DAYS} days`, `عمل الوكلاء، آخر ${DAYS} يوماً`)} actions={<Link href="/agents" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
          <div className="p-4">
            <Columns stacked labels={dayLabels} unit="" height={200} width={420} tableLabel={L("View as table", "عرض كجدول")}
              series={[{ name: L("Done by the agent", "أنجزه الوكيل"), color: SERIES[0], values: handled }, { name: L("Handed to a person", "أُحيل لشخص"), color: SERIES[1], values: escalated }]} />
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="text-lg font-semibold">{L("Your projects", "مشاريعكم")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {health.map((h, i) => (
              <Link key={h.id} href={`/projects/${h.id}`} className="group overflow-hidden rounded-xl border border-line bg-white transition hover:shadow-md">
                <Photo src={pic(h, i)} alt={ar ? h.nameAr : h.name} className="h-32 w-full object-cover" />
                <div className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold group-hover:text-brand">{h.code}: {ar ? h.nameAr : h.name}</div>
                      <Meta className="text-xs text-muted" items={[h.client, ar ? PHASE[h.phase]?.ar : PHASE[h.phase]?.en, h.offshore && L("Offshore", "بحري")]} />
                    </div>
                    <RagPill rag={h.overall} lang={s.lang} />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface" role="img" aria-label={`${h.progressPct}%`}>
                    <div className="h-full rounded-full bg-brand" style={{ width: `${h.progressPct}%` }} />
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    <span>{h.progressPct}% {L("installed", "منجز")}</span>
                    <span>{h.counts.inside} {L("on site", "في الموقع")}</span>
                    <span>{h.counts.redTags} {L("red tags", "بطاقات حمراء")}</span>
                    <span>{h.counts.openNcr} NCR</span>
                    <span>{h.counts.incidents30} {L("HSE reports (30 d)", "بلاغات سلامة (30 يوم)")}</span>
                  </div>
                </div>
              </Link>
            ))}
            <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-white">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-sm font-semibold"><span>{L("Where your projects are", "مواقع مشاريعكم")}</span><Link href="/map" className="font-normal text-brand hover:underline">{L("Open map", "فتح الخريطة")}</Link></div>
              <div className="flex flex-1 items-center justify-center bg-sky-50/40 p-2"><SiteMap rows={health} lang={s.lang} className="h-[280px] w-full" /></div>
            </div>
          </div>
          <Card title={L("What the agents did for you", "ما فعله الوكلاء لكم")} actions={<Link href="/agents" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
            <AgentFeed actions={agentActs} lang={s.lang} canUndo={["admin", "approver"].includes(s.user.clientRole ?? "")} compact />
          </Card>
          <Card title={L("Recently", "مؤخراً")} actions={<Link href="/activity" className="text-sm text-brand">{L("What changed", "ما الذي تغيّر")}</Link>}>
            <ul className="space-y-1.5 text-xs">
              {activity.map((a, i) => (
                <li key={i} className="flex gap-2"><Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" /><Link href={a.href} className="hover:underline"><b className="font-medium">{ar ? a.ar : a.en}</b>, {a.title}, {fmtDateTime(a.at, s.lang)}</Link></li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={L("Needs your action", "يتطلب إجراءك")} actions={<Link href="/signoffs" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
            <ul className="space-y-2 text-sm">
              {signoffs.slice(0, 6).map((x, i) => (
                <li key={i}>
                  <Link href={x.href} className="flex items-start gap-2 rounded-md p-1.5 hover:bg-surface">
                    <PenLine className={`mt-0.5 h-4 w-4 shrink-0 ${x.urgent ? "text-tred" : "text-muted"}`} />
                    <span className="flex-1">
                      <span className="block font-medium">{ar ? x.ar : x.en}: {x.ref}</span>
                      <span className="block text-xs text-muted">{x.title}{x.amountSar ? `, ${sar(x.amountSar)}` : ""}</span>
                    </span>
                    <span className="text-[11px] text-muted">{fmtDate(x.since, s.lang)}</span>
                  </Link>
                </li>
              ))}
              {deps.slice(0, 4).map((d) => (
                <li key={d.id}>
                  <Link href="/dependencies" className="flex items-start gap-2 rounded-md p-1.5 hover:bg-surface">
                    <Link2 className={`mt-0.5 h-4 w-4 shrink-0 ${d.status === "MISSED" ? "text-tred" : "text-amber-600"}`} />
                    <span className="flex-1">
                      <span className="block font-medium">{d.title}</span>
                      <span className="block text-xs text-muted">{d.site.code}, {d.impact}</span>
                    </span>
                    <Pill tone={d.status === "MISSED" ? "bad" : "warn"}>{d.status === "MISSED" ? L("Missed", "فائت") : fmtDate(d.dueAt, s.lang)}</Pill>
                  </Link>
                </li>
              ))}
              {!signoffs.length && !deps.length && <li className="text-muted">{L("Nothing waiting for you.", "لا شيء بانتظارك.")}</li>}
            </ul>
          </Card>

          <Card title={L("Your RGS team", "فريق RGS الخاص بكم")} actions={<Link href="/contacts" className="text-sm text-brand">{L("Directory", "الدليل")}</Link>}>
            <div className="space-y-2">
              {rgsContacts.map((c) => <ContactCard key={c.id} lang={s.lang} c={{ ...c, org: "RGS" }} />)}
            </div>
            <Link href="/support" className="mt-3 inline-flex items-center gap-1 text-sm text-brand">{L("Open a support ticket", "فتح تذكرة دعم")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Link>
          </Card>


        </div>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted"><TriangleAlert className="h-3.5 w-3.5" />{L("Health colours use fixed thresholds shared with RGS (no AI). Open a project to see why.", "ألوان الحالة وفق حدود ثابتة مشتركة مع RGS (بدون ذكاء اصطناعي). افتح المشروع لمعرفة السبب.")}</p>
    </div>
  );
}
