import Link from "next/link";
import { AlertTriangle, LayoutDashboard, MessageSquarePlus, ScanLine, Sparkles } from "lucide-react";
import { siteHealth } from "@/lib/health";
import { pendingSignOffs } from "@/lib/signoffs";
import { buildBriefing } from "@/lib/briefing";
import { agentWork } from "@/lib/agent-work";
import { BriefingCard } from "@/components/BriefingCard";
import { HomeHero } from "@/components/HomeHero";
import { SiteMap } from "@/components/SiteMap";
import { Donut, Bars, Columns } from "@/components/charts";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, label } from "@/lib/i18n";
import { kpis } from "@/lib/kpis";
import { Card, Kpi, PageHeader, Pill, Table, Td, TagPill, fmtDate, fmtDateTime, sar, Empty } from "@/components/ui";
import { HealthPanel, QuickActions, SectionTitle, SiteTile, TagKey, Triage, greeting, type Segment, type TriageItem } from "@/components/dash";
import { SERIES, STATUS, TAG } from "@/lib/palette";
import { scorecard } from "@/lib/scorecard";
import { certAr, certEn } from "@/lib/eligibility";
import { tx } from "@/lib/sample-ar";
import { fmt, STATUS_LABEL } from "@/lib/targets";

const DAY = 86_400_000;
const REQ_STATUS: Record<string, { en: string; ar: string }> = { OPEN: { en: "Open", ar: "مفتوح" }, ACCEPTED: { en: "In progress", ar: "قيد التنفيذ" }, CLOSED: { en: "Closed", ar: "مغلق" } };

export default async function Dashboard() {
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const siteIds = await visibleSiteIds(s);
  const k = await kpis(siteIds);
  const role = s.user.role;
  const alerts = await prisma.alert.findMany({
    where: { resolved: false, audience: { has: role }, OR: [{ siteId: { in: siteIds } }, { siteId: null }] },
    orderBy: [{ severity: "asc" }, { createdAt: "desc" }],
    take: 6,
  });

  // ---- shared by both dashboards: the health panel, its trend and the triage counts
  const now = new Date();
  const firstName = (ar ? s.user.nameAr : s.user.name).split(" ")[0];
  const hello = `${greeting(ar, now)}${ar ? "، " : ", "}${firstName}`;
  const inUse = await prisma.scaffold.findMany({ where: { siteId: { in: siteIds }, inUse: true }, select: { tagColor: true, tagExpiresAt: true, inspectionDue: true } });
  const isValid = (x: (typeof inUse)[number]) => !!x.tagExpiresAt && x.tagExpiresAt > now && !x.inspectionDue;
  const expired = inUse.filter((x) => !x.tagExpiresAt || x.tagExpiresAt <= now).length;
  const health: Segment[] = [
    { label: ar ? "سارية، بطاقة خضراء" : "Valid, green tag", value: inUse.filter((x) => isValid(x) && x.tagColor === "GREEN").length, color: TAG.GREEN },
    { label: ar ? "سارية، بطاقة صفراء (مقيّدة)" : "Valid, yellow tag (restricted)", value: inUse.filter((x) => isValid(x) && x.tagColor !== "GREEN").length, color: TAG.YELLOW },
    { label: ar ? "إعادة فحص مستحقة" : "Re-inspection due", value: inUse.filter((x) => !isValid(x) && !!x.tagExpiresAt && x.tagExpiresAt > now).length, color: STATUS.serious },
    { label: ar ? "منتهية أو بلا بطاقة" : "Expired or no tag", value: expired, color: TAG.RED },
  ];
  const signed = await prisma.inspection.findMany({ where: { scaffold: { siteId: { in: siteIds } }, signedAt: { gte: new Date(now.getTime() - 14 * DAY) } }, select: { signedAt: true } });
  const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const days = Array.from({ length: 14 }, (_, i) => new Date(now.getTime() - (13 - i) * DAY));
  const trend = {
    name: ar ? "فحوصات موقعة يوميًا, 14 يومًا" : "Inspections signed per day, 14 days",
    labels: days.map((d) => d.toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "2-digit", month: "short", timeZone: "Asia/Riyadh" })),
    values: days.map((d) => signed.filter((x) => x.signedAt && dayKey(x.signedAt) === dayKey(d)).length),
    note: ar ? `${signed.length} في 14 يومًا` : `${signed.length} in 14 days`,
  };
  const healthPanel = (
    <HealthPanel
      eyebrow={t("validTags")}
      value={`${k.validPct}%`}
      tone={k.validPct === 100 ? "good" : "bad"}
      caption={ar ? `${k.validCount} من ${k.inUseCount} سقالة قيد الاستخدام، الهدف 100%` : `${k.validCount} of ${k.inUseCount} scaffolds in use, target 100%`}
      segments={health}
      trend={trend}
      href="/scaffolds"
      linkLabel={ar ? "كل السقالات" : "All scaffolds"}
      tableLabel={ar ? "عرض كجدول" : "View as table"}
    />
  );
  const criticalAlerts = alerts.filter((a) => a.severity === "CRITICAL").length;
  const tagKey = (
    <TagKey
      items={[{ label: ar ? "خضراء" : "Green", value: 0, color: TAG.GREEN }, { label: ar ? "صفراء" : "Yellow", value: 0, color: TAG.YELLOW }, { label: ar ? "حمراء أو بلا بطاقة" : "Red or no tag", value: 0, color: TAG.RED }]}
      note={ar ? "الحمراء تشمل السقالات قيد التركيب أو الفك، وهي ممنوعة الاستخدام عمدًا" : "red includes scaffolds being built or taken down, which are closed on purpose"}
    />
  );
  const triageTitle = ar ? "يحتاجك اليوم" : "Needs you today";
  const allClear = ar ? "لا شيء ينتظرك الآن." : "Nothing is waiting on you right now.";

  const kpiRow = (
    <div className={`grid grid-cols-2 gap-3 ${isClient(s) ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
      {/* Tag compliance is the headline in the health panel above, so it is not repeated here. */}
      <Kpi label={ar ? "فحوصات موقعة (7 أيام)" : "Inspections signed (7 days)"} value={String(k.inspections7)} sub={ar ? "الهدف: التوقيع في نفس الوردية" : "target: signed same shift"} href="/scaffolds" />
      {!isClient(s) && <Kpi label={t("ineligible")} value={String(k.ineligible)} sub={ar ? "الهدف صفر" : "target zero"} tone={k.ineligible ? "bad" : "good"} href="/workforce" />}
      <Kpi label={t("voEvidence")} value={`${k.voPct}%`} sub={ar ? "الهدف أكثر من 95%" : "target above 95%"} tone={k.voPct >= 95 ? "good" : "warn"} href="/progress/variations" />
      {!isClient(s) && <Kpi label={t("materialLoss")} value={sar(k.loss)} sub={ar ? "حسب آخر جرد" : "per latest counts"} tone={k.loss > 50_000 ? "bad" : "warn"} href="/materials" />}
      {isClient(s) && <Kpi label={t("openAlerts")} value={String(alerts.length)} href="/alerts" tone={alerts.some((a) => a.severity === "CRITICAL") ? "bad" : "neutral"} />}
    </div>
  );

  const alertCard = (
    <Card title={t("alerts")} actions={<Link href="/alerts" className="text-xs text-brand">{t("view")}</Link>}>
      {alerts.length === 0 ? <Empty>{t("noAlerts")}</Empty> : (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.id}>
              <Link href={a.scaffoldId ? `/scaffolds/${a.scaffoldId}` : a.workerId ? `/workforce/${a.workerId}` : "/alerts"} className="flex gap-2 rounded-md p-2 hover:bg-surface">
                <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${a.severity === "CRITICAL" ? "text-tred" : a.severity === "WARNING" ? "text-tyellow-ink" : "text-blue-500"}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{ar ? a.titleAr : a.title}</div>
                  <div className="truncate text-xs text-muted">{ar ? a.bodyAr || a.body : a.body}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  // ---------- client dashboard ----------
  if (isClient(s)) {
    const contracts = await prisma.contract.findMany({ where: { clientId: s.user.orgId }, include: { sites: { include: { scaffolds: true, reports: { where: { date: { gte: new Date(Date.now() - 7 * DAY) } } } } }, variations: true } });
    const pending = await prisma.variation.count({ where: { contract: { clientId: s.user.orgId }, status: "RGS_APPROVED" } });
    const reqs = await prisma.clientRequest.findMany({ where: { orgId: s.user.orgId }, orderBy: { createdAt: "desc" }, take: 5, include: { site: true } });
    return (
      <>
        <PageHeader
          backdrop="topography"
          title={hello}
          sub={`${ar ? s.user.org.nameAr : s.user.org.name}, ${fmtDate(now, s.lang)}, ${ar ? "ترى عقود مؤسستك فقط" : "you see your organization's contracts only"}`}
          actions={<QuickActions items={[
            { href: "/requests", label: ar ? "طلب جديد" : "Raise a request", icon: <MessageSquarePlus className="h-4 w-4" />, primary: true },
            { href: "/assistant", label: ar ? "اسأل المساعد" : "Ask the agent", icon: <Sparkles className="h-4 w-4" /> },
            { href: "/insights", label: ar ? "لوحات المؤشرات" : "Dashboards", icon: <LayoutDashboard className="h-4 w-4" /> },
          ]} />}
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">{healthPanel}</div>
          <Triage title={triageTitle} clear={allClear} items={[
            { label: ar ? "بطاقات منتهية قيد الاستخدام" : "Expired tags still in use", sub: ar ? "أوقف العمل عليها حتى إعادة الفحص" : "Keep people off them until re-inspected", count: expired, tone: "critical", href: "/scaffolds" },
            { label: ar ? "تنبيهات حرجة" : "Critical alerts", count: criticalAlerts, tone: "critical", href: "/alerts" },
            { label: t("pendingApprovals"), sub: ar ? "أوامر تغيير اعتمدتها RGS" : "Variation orders RGS has approved", count: pending, tone: "warn", href: "/progress/variations" },
            { label: ar ? "طلبات مفتوحة" : "Open requests", count: reqs.filter((r) => r.status === "OPEN").length, tone: "info", href: "/requests" },
          ] satisfies TriageItem[]} />
        </div>
        <div className="mt-4">{kpiRow}</div>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            {contracts.map((c, ci) => (
              <div key={c.id}>
                <SectionTitle first={ci === 0}>{c.code}: {ar ? c.titleAr : c.title}</SectionTitle>
                {ci === 0 && tagKey}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {c.sites.map((st) => {
                    const live = st.scaffolds.filter((x) => x.status !== "DISMANTLED");
                    const red = live.filter((x) => x.tagColor === "RED" || x.tagColor === "NONE").length;
                    return (
                      <SiteTile
                        key={st.id}
                        href={`/scaffolds?site=${st.id}`}
                        code={st.code}
                        name={ar ? st.nameAr : st.name}
                        segments={[
                          { label: ar ? "خضراء" : "Green", value: live.filter((x) => x.tagColor === "GREEN").length, color: TAG.GREEN },
                          { label: ar ? "صفراء" : "Yellow", value: live.filter((x) => x.tagColor === "YELLOW").length, color: TAG.YELLOW },
                          { label: ar ? "حمراء/بدون" : "Red / none", value: red, color: TAG.RED },
                        ]}
                        stats={[
                          { label: ar ? "سقالات" : "Scaffolds", value: live.length },
                          { label: ar ? "م³ (7 أيام)" : "m³, 7 d", value: st.reports.reduce((a, r) => a + r.erectedM3, 0).toLocaleString("en-US") },
                          { label: ar ? "تأخير (س)" : "Delay h, 7 d", value: st.reports.reduce((a, r) => a + r.delayHours, 0) },
                        ]}
                        issue={red ? (ar ? `${red} حمراء/بدون` : `${red} red / none`) : undefined}
                        ok={ar ? "سليم" : "OK"}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
            <Card title={t("requests")} actions={<Link href="/requests" className="text-xs text-brand">{t("view")}</Link>}>
              <ul className="divide-y divide-line text-sm">
                {reqs.map((r) => <li key={r.id} className="flex justify-between gap-2 py-2"><span><span className="font-mono text-xs">{r.number}</span>{ar ? "، " : ", "}{tx(r.description, ar)}</span><Pill tone={r.status === "OPEN" ? "warn" : "good"}>{REQ_STATUS[r.status] ? (ar ? REQ_STATUS[r.status].ar : REQ_STATUS[r.status].en) : r.status}</Pill></li>)}
              </ul>
            </Card>
          </div>
          {alertCard}
        </div>
      </>
    );
  }

  // ---------- RGS dashboards ----------
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, include: { scaffolds: true, contract: { include: { client: true } }, crew: { where: { date: { gte: new Date(Date.now() - DAY) } } } } });
  const due = await prisma.scaffold.findMany({
    where: { siteId: { in: siteIds }, OR: [{ inspectionDue: true }, { status: "INSPECTION_PENDING" }, { inUse: true, tagExpiresAt: { lt: new Date(Date.now() + 2 * DAY) } }] },
    include: { site: true },
    orderBy: { tagExpiresAt: "asc" },
  });
  const expiringCount = await prisma.certification.count({ where: { expiresAt: { gt: new Date(), lt: new Date(Date.now() + 14 * DAY) } } });
  const seesDue = ["INSPECTOR", "SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(role);
  const manager = ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(role);
  const expiring = await prisma.certification.findMany({ where: { expiresAt: { gt: new Date(), lt: new Date(Date.now() + 14 * DAY) } }, include: { worker: true }, orderBy: { expiresAt: "asc" }, take: 8 });
  const recent = await prisma.auditLog.findMany({ where: { NOT: { action: { startsWith: "SIGN_IN" } } }, orderBy: { at: "desc" }, take: 10 });
  const L = (en: string, a: string) => (ar ? a : en);
  const siteRows = await siteHealth(prisma, siteIds, { commercial: true });
  const [clientSignoffs, work] = await Promise.all([
    pendingSignOffs(prisma, siteIds, true),
    agentWork(prisma, siteIds, { clientVisibleOnly: false, lang: s.lang }),
  ]);
  const brief = await buildBriefing(prisma, siteIds, siteRows, clientSignoffs, false, "rgs");
  const soon = new Date(now.getTime() + 30 * DAY);
  const [truckPapers, poWaiting] = await Promise.all([
    prisma.vehicle.count({ where: { OR: [{ istimaraExpiry: { lte: soon } }, { sitePassExpiry: { lte: soon } }] } }),
    prisma.purchaseOrder.count({ where: { status: "AWAITING_APPROVAL" } }),
  ]);
  const goals = manager ? await scorecard(prisma) : [];
  const missed = goals.filter((g) => g.status !== "GREEN").sort((x, y) => (x.status === y.status ? 0 : x.status === "RED" ? -1 : 1));
  const RAG_LABEL = { RED: L("action needed", "يتطلب إجراء"), AMBER: L("watch", "مراقبة"), GREEN: L("on track", "على المسار") } as const;
  // crew rostered today, by client, in a fixed order (largest first, ties by name)
  const crewByClient = [...siteRows.reduce((m, h) => m.set(ar ? h.clientAr : h.client, (m.get(ar ? h.clientAr : h.client) ?? 0) + h.counts.crewToday), new Map<string, number>())]
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  const crewData = crewByClient.map(([label, value], i) => ({ label, value, color: SERIES[i % SERIES.length] }));
  const crewTotal = crewData.reduce((t, d) => t + d.value, 0);
  const tableLabel = L("View as table", "عرض كجدول");

  return (
    <>
      <HomeHero
        eyebrow={`${label(role, s.lang)}, ${now.toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
        title={hello}
        sub={ar ? brief.headlineAr : brief.headlineEn}
        photo="/img/site-petrochem.jpg"
        actions={[
          { href: "/scan", label: ar ? "امسح بطاقة" : "Scan a tag", icon: <ScanLine className="h-4 w-4" />, primary: true },
          { href: "/assistant", label: ar ? "اسأل المساعد" : "Ask the agent", icon: <Sparkles className="h-4 w-4" /> },
          ...(manager ? [{ href: "/insights", label: ar ? "لوحات المؤشرات" : "Dashboards", icon: <LayoutDashboard className="h-4 w-4" /> }] : []),
        ]}
        stats={[
          { label: ar ? "سقالات ببطاقة سارية" : "Scaffolds with a valid tag", value: `${k.validPct}%`, tone: k.validPct === 100 ? "good" : k.validPct >= 80 ? "warn" : "bad", href: "/scaffolds" },
          { label: ar ? "العمال المجدولون اليوم" : "Crew rostered today", value: String(crewTotal), sub: ar ? `في ${siteRows.length} مواقع` : `across ${siteRows.length} sites`, href: "/workforce/crew" },
          { label: ar ? "مشاريع تتطلب إجراء" : "Projects needing action", value: `${brief.counts.red} / ${siteRows.length}`, tone: brief.counts.red ? "bad" : "good", href: "/command" },
          { label: ar ? "تنبيهات حرجة" : "Critical alerts", value: String(criticalAlerts), tone: criticalAlerts ? "bad" : "good", href: "/alerts" },
        ]}
      />
      <BriefingCard brief={brief} lang={s.lang} audience="rgs" title={ar ? "يومكم بالتفصيل" : "Your day, step by step"} />
      <div className="mt-4" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">{healthPanel}</div>
        <Triage title={triageTitle} clear={allClear} items={[
          { label: ar ? "بطاقات منتهية قيد الاستخدام" : "Expired tags still in use", sub: ar ? "أوقف العمل عليها حتى إعادة الفحص" : "Keep crews off them until re-inspected", count: expired, tone: "critical", href: "/scaffolds" },
          { label: ar ? "تنبيهات حرجة" : "Critical alerts", count: criticalAlerts, tone: "critical", href: "/alerts" },
          { label: t("myInspections"), sub: ar ? "إعادة فحص أو بطاقة تنتهي خلال يومين" : "Re-inspections and tags expiring within 2 days", count: seesDue ? due.length : 0, tone: "warn", href: "#due" },
          { label: t("ineligible"), sub: ar ? "أزلهم من الجداول قبل الوردية" : "Take them off rosters before the shift", count: k.ineligible, tone: "warn", href: "/workforce" },
          { label: t("expiringCerts"), count: role === "HR" || role === "ADMIN" || manager ? expiringCount : 0, tone: "info", href: "/workforce" },
          { label: ar ? "أوراق شاحنات منتهية أو قريبة" : "Truck papers expired or due", sub: ar ? "الاستمارة أو تصريح أرامكو خلال 30 يوماً" : "Registration or Aramco pass within 30 days", count: manager ? truckPapers : 0, tone: "warn", href: "/transport" },
          { label: ar ? "أوامر شراء بانتظار الموافقة" : "Purchase orders awaiting approval", count: manager ? poWaiting : 0, tone: "warn", href: "/purchasing" },
        ] satisfies TriageItem[]} />
      </div>
      <div className="mt-4">{kpiRow}</div>
      {manager && (
        <Card className="mt-4" title={L(`Against your targets: ${goals.length - missed.length} of ${goals.length} met`, `مقابل أهدافك: تحقق ${goals.length - missed.length} من ${goals.length}`)} actions={<Link href="/targets" className="text-xs text-brand">{L("All targets", "كل الأهداف")}</Link>}>
          {missed.length === 0 ? <Empty>{L("Every target is met.", "تحققت كل الأهداف.")}</Empty> : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {missed.map((g) => (
                <li key={g.key}>
                  <Link href={g.href} className="flex items-center justify-between gap-2 rounded-md p-2 hover:bg-surface">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{ar ? g.ar : g.en}</span>
                      <span className="block text-xs text-muted"><bdi dir="ltr" className="tabular">{fmt(g.value, g.unit, ar)}</bdi> {L("against", "مقابل")} <bdi dir="ltr" className="tabular">{fmt(g.target, g.unit, ar)}</bdi></span>
                    </span>
                    <Pill tone={STATUS_LABEL[g.status].tone}>{ar ? STATUS_LABEL[g.status].ar : STATUS_LABEL[g.status].en}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title={L("Crew rostered today, by client", "الطاقم المجدول اليوم حسب العميل")} actions={<Link href="/workforce/crew" className="text-xs text-brand">{L("Crews", "الطواقم")}</Link>}>
          <Donut data={crewData} center={String(crewTotal)} sub={L("workers", "عامل")} tableLabel={tableLabel} />
        </Card>
        <Card title={L("Installed progress by site", "نسبة الإنجاز حسب الموقع")} actions={<Link href="/progress" className="text-xs text-brand">{L("Progress", "التقدم")}</Link>}>
          <Bars max={100} unit="%" colors={[SERIES[0]]} tableLabel={tableLabel}
            rows={siteRows.map((h) => ({ label: `${h.code}: ${ar ? h.nameAr : h.name}`, values: [h.progressPct], note: `(${RAG_LABEL[h.overall as keyof typeof RAG_LABEL] ?? ""})` }))} />
          <p className="mt-3 text-xs text-muted">{L("Share of planned scope installed; the note is the site's health colour.", "نسبة النطاق المخطط المنجز؛ الملاحظة هي لون حالة الموقع.")}</p>
        </Card>
        <Card title={L("Agent work, last 14 days", "عمل الوكلاء، آخر 14 يوماً")} actions={<Link href="/agents" className="text-xs text-brand">{L("Oversight", "الإشراف")}</Link>}>
          <Columns stacked labels={work.labels} height={200} width={420} tableLabel={tableLabel}
            series={[{ name: L("Done by the agent", "أنجزه الوكيل"), color: SERIES[0], values: work.handled }, { name: L("Handed to a person", "أُحيل لشخص"), color: SERIES[1], values: work.escalated }]} />
        </Card>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {seesDue && (
            <div id="due" className="scroll-mt-20"><Card title={`${t("myInspections")} (${due.length})`}>
              <Table head={[t("tag"), t("site"), t("status"), t("expires"), ""]}>
                {due.map((d) => (
                  <tr key={d.id}>
                    <Td><Link href={`/scaffolds/${d.id}`} className="font-mono text-xs font-medium text-brand">{d.tagNo}</Link><div className="text-xs text-muted">{ar ? d.locationAr : d.location}</div></Td>
                    <Td>{d.site.code}</Td>
                    <Td><TagPill color={d.tagColor} text={label(d.tagColor, s.lang)} /> {d.inspectionDue && <Pill tone="warn">{ar ? "إعادة فحص" : "re-inspect"}</Pill>}</Td>
                    <Td className={d.tagExpiresAt && d.tagExpiresAt < new Date() ? "font-semibold text-tred" : ""}>{fmtDate(d.tagExpiresAt, s.lang)}</Td>
                    <Td><Link href={`/scaffolds/${d.id}/inspect`} className="text-xs font-medium text-brand">{t("inspect")}</Link></Td>
                  </tr>
                ))}
              </Table>
            </Card></div>
          )}
          {manager && (
            <div>
              <SectionTitle action={<Link href="/map" className="text-xs font-medium text-brand">{ar ? "خريطة المشاريع" : "Project map"}</Link>}>{t("sites")}</SectionTitle>
              {tagKey}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {sites.map((st) => {
                  const live = st.scaffolds.filter((x) => x.status !== "DISMANTLED");
                  const bad = st.scaffolds.filter((x) => x.inUse && ((x.tagExpiresAt && x.tagExpiresAt < now) || x.inspectionDue)).length;
                  return (
                    <SiteTile
                      key={st.id}
                      href={`/scaffolds?site=${st.id}`}
                      code={st.code}
                      name={ar ? st.nameAr : st.name}
                      client={ar ? st.contract.client.nameAr : st.contract.client.name}
                      offshore={st.offshore ? (ar ? "بحري" : "Offshore") : undefined}
                      segments={[
                        { label: ar ? "خضراء" : "Green", value: live.filter((x) => x.tagColor === "GREEN").length, color: TAG.GREEN },
                        { label: ar ? "صفراء" : "Yellow", value: live.filter((x) => x.tagColor === "YELLOW").length, color: TAG.YELLOW },
                        { label: ar ? "حمراء/بدون" : "Red / none", value: live.filter((x) => x.tagColor === "RED" || x.tagColor === "NONE").length, color: TAG.RED },
                      ]}
                      stats={[
                        { label: ar ? "سقالات نشطة" : "Active", value: st.scaffolds.filter((x) => x.status === "ACTIVE").length },
                        { label: ar ? "قيد الاستخدام" : "In use", value: st.scaffolds.filter((x) => x.inUse).length },
                        { label: ar ? "طاقم اليوم" : "Crew today", value: new Set(st.crew.map((c) => c.workerId)).size },
                      ]}
                      issue={bad ? `${bad} ${ar ? "مشكلة بطاقة" : bad === 1 ? "tag issue" : "tag issues"}` : undefined}
                      ok={ar ? "سليم" : "OK"}
                    />
                  );
                })}
              </div>
            </div>
          )}
          {(role === "HR" || role === "ADMIN") && (
            <Card title={t("expiringCerts")} actions={<Link href="/workforce" className="text-xs text-brand">{t("view")}</Link>}>
              <Table head={[ar ? "العامل" : "Worker", ar ? "الشهادة" : "Certificate", t("expires")]}>
                {expiring.map((c) => (
                  <tr key={c.id}><Td><Link href={`/workforce/${c.workerId}`} className="text-brand">{ar ? c.worker.nameAr : c.worker.name}</Link></Td><Td>{ar ? certAr(c.type) : certEn(c.type)}</Td><Td>{fmtDate(c.expiresAt, s.lang)}</Td></tr>
                ))}
              </Table>
            </Card>
          )}
          {role === "STOREKEEPER" && (
            <Card title={t("materials")}>
              <p className="text-sm text-muted">{ar ? "الفقد والتحويلات والمزامنة مع أوراكل في صفحة المواد." : "Losses, transfers and Oracle sync are on the Materials page."}</p>
              <Link href="/materials" className="mt-2 inline-block text-sm font-medium text-brand">{t("materials")}</Link>
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          {alertCard}
          <Card title={L("Where the sites are", "مواقع المشاريع")} actions={<Link href="/map" className="text-xs text-brand">{L("Open map", "فتح الخريطة")}</Link>}>
            <div className="bg-sky-50/40"><SiteMap rows={siteRows} lang={s.lang} className="h-[300px] w-full" /></div>
          </Card>
            <Card title={t("recentActivity")} actions={<Link href="/audit" className="text-xs text-brand">{t("audit")}</Link>}>
            <ul className="divide-y divide-line text-sm">
              {recent.map((r) => (
                <li key={r.id} className="py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 line-clamp-2">{r.ai && <Pill tone="ai">AI</Pill>} <bdi className="font-medium">{r.userName}</bdi>, <bdi>{r.action.replaceAll("_", " ").toLowerCase()}</bdi></span>
                    <span className="shrink-0 text-xs text-muted">{fmtDateTime(r.at, s.lang)}</span>
                  </div>
                  <div className="truncate font-mono text-[11px] text-muted">{r.entityId}</div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
