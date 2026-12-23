import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, PenLine, Link2, TriangleAlert, Eye } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient, scopedSiteIds, commercialSiteIds } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { pendingSignOffs } from "@/lib/signoffs";
import { activityFeed } from "@/lib/activity";
import { buildBriefing } from "@/lib/briefing";
import { BriefingCard } from "@/components/BriefingCard";
import { HomeHero } from "@/components/HomeHero";
import { agentWork } from "@/lib/agent-work";
import { SiteMap } from "@/components/SiteMap";
import { AgentFeed } from "@/components/AgentFeed";
import { Card, Pill, fmtDate, fmtDateTime, sar, Meta } from "@/components/ui";
import { RagPill, ContactCard } from "@/components/blocks";
import { Photo } from "@/components/Photo";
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
  const DAYS = 14;
  const [tagGroups, work] = await Promise.all([
    prisma.scaffold.groupBy({ by: ["tagColor"], where: { siteId: { in: siteIds }, status: { notIn: ["DISMANTLED"] } }, _count: { _all: true } }),
    agentWork(prisma, siteIds, { clientVisibleOnly: true, days: DAYS, lang: s.lang }),
  ]);
  const tagCount = (c: string) => tagGroups.find((g) => g.tagColor === c)?._count._all ?? 0;
  const tagData = [
    { label: L("Green: safe to use", "أخضر: آمنة"), value: tagCount("GREEN"), color: TAG.GREEN },
    { label: L("Yellow: restricted use", "أصفر: استخدام مقيد"), value: tagCount("YELLOW"), color: TAG.YELLOW },
    { label: L("Red: do not use", "أحمر: ممنوع الاستخدام"), value: tagCount("RED"), color: TAG.RED },
    { label: L("Not yet tagged", "بدون بطاقة بعد"), value: tagCount("NONE"), color: STATUS.neutral },
  ];
  const tagTotal = tagData.reduce((t, d) => t + d.value, 0);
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
      <HomeHero
        eyebrow={`${ar ? s.user.org.nameAr : s.user.org.name}, ${new Date().toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
        title={`${L("Welcome", "مرحباً")}, ${(ar ? s.user.nameAr : s.user.name).split(" ")[0]}`}
        sub={<>{ar ? brief.headlineAr : brief.headlineEn} <span className="text-white/70">{L("Your projects with Resa Gulf Scaffolding: what is happening, what needs you, and who to call.", "مشاريعكم مع ريسا الخليج: ما يحدث، وما يحتاجكم، ومن تتصلون به.")}</span></>}
        photo={photos[0] ?? "/img/site-offshore.jpg"}
        actions={[
          { href: "/signoffs", label: L("Review and sign", "مراجعة وتوقيع"), icon: <PenLine className="h-4 w-4" />, primary: true },
          { href: "/dependencies", label: L("What RGS needs from us", "ما تحتاجه RGS منا"), icon: <Link2 className="h-4 w-4" /> },
        ]}
        stats={[
          { label: L("Waiting for your signature", "بانتظار توقيعك"), value: String(signoffs.length), tone: signoffs.some((x) => x.urgent) ? "bad" : signoffs.length ? "warn" : "good", href: "/signoffs" },
          { label: L("RGS waiting on you", "RGS بانتظاركم"), value: String(deps.length), sub: `${deps.filter((d) => d.status === "MISSED" || d.dueAt < new Date()).length} ${L("late", "متأخر")}`, tone: deps.some((d) => d.status === "MISSED") ? "bad" : deps.length ? "warn" : "good", href: "/dependencies" },
          { label: L("People on site now", "في الموقع الآن"), value: String(tot("inside")), sub: `${tot("crewToday")} ${L("rostered today", "مجدول اليوم")}`, href: "/access" },
          { label: L("Scaffolds / red tags", "السقالات / بطاقات حمراء"), value: `${tot("tags")} / ${tot("redTags")}`, tone: tot("redTags") ? "bad" : "good", href: "/scaffolds" },
          { label: L("Open NCRs / QA holds", "عدم مطابقة / إيقاف جودة"), value: `${tot("openNcr")} / ${tot("qaHolds")}`, tone: tot("openNcr") ? "warn" : "good", href: "/findings" },
          { label: L("Tag scans (24 h)", "مسح البطاقات (24 ساعة)"), value: String(scans), sub: L("RFID, barcode, QR and OCR", "RFID وباركود وQR وOCR"), href: "/tags" },
        ]}
      />

      <BriefingCard brief={brief} lang={s.lang} audience="client" title={L("Your day, step by step", "يومكم بالتفصيل")} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L("Scaffold tags right now", "بطاقات السقالات الآن")} actions={<Link href="/scaffolds" className="text-sm text-brand">{L("Register", "السجل")}</Link>}>
          <Donut data={tagData} center={String(tagTotal)} sub={L("scaffolds", "سقالة")} tableLabel={L("View as table", "عرض كجدول")} />
        </Card>
        <Card title={L("Installed progress by project", "نسبة الإنجاز حسب المشروع")} actions={<Link href="/progress" className="text-sm text-brand">{L("Progress", "التقدم")}</Link>}>
          <Bars max={100} unit="%" colors={[SERIES[0]]} tableLabel={L("View as table", "عرض كجدول")}
            rows={health.map((h) => ({ label: `${h.code}: ${ar ? h.nameAr : h.name}`, values: [h.progressPct], note: `(${RAG_LABEL[h.overall as keyof typeof RAG_LABEL] ?? ""})` }))} />
          <p className="mt-3 text-xs text-muted">{L("Share of planned scope installed. The note is the project's health colour, from fixed thresholds.", "نسبة النطاق المخطط المنجز. الملاحظة هي لون حالة المشروع وفق حدود ثابتة.")}</p>
        </Card>
        <Card title={L(`Agent work, last ${DAYS} days`, `عمل الوكلاء، آخر ${DAYS} يوماً`)} actions={<Link href="/agents" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
          <Columns stacked labels={work.labels} unit="" height={200} width={420} tableLabel={L("View as table", "عرض كجدول")}
            series={[{ name: L("Done by the agent", "أنجزه الوكيل"), color: SERIES[0], values: work.handled }, { name: L("Handed to a person", "أُحيل لشخص"), color: SERIES[1], values: work.escalated }]} />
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
                <li key={i} className="flex gap-2"><Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" /><Link href={a.href} className="hover:underline"><b className="font-medium">{ar ? a.ar : a.en}</b>{ar ? "، " : ", "}{ar ? a.titleAr : a.title}{ar ? "، " : ", "}{fmtDateTime(a.at, s.lang)}</Link></li>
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
