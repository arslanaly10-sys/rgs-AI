import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, label } from "@/lib/i18n";
import { kpis } from "@/lib/kpis";
import { Card, Kpi, PageHeader, Pill, Table, Td, TagPill, fmtDate, fmtDateTime, sar, Empty } from "@/components/ui";

const DAY = 86_400_000;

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

  const kpiRow = (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Kpi label={t("validTags")} value={`${k.validPct}%`} sub={`${k.validCount} / ${k.inUseCount} ${ar ? "قيد الاستخدام" : "in use"} · ${ar ? "الهدف 100%" : "target 100%"}`} tone={k.validPct === 100 ? "good" : "bad"} href="/scaffolds" />
      <Kpi label={ar ? "فحوصات موقعة (7 أيام)" : "Inspections signed (7 days)"} value={String(k.inspections7)} sub={ar ? "الهدف: التوقيع في نفس الوردية" : "target: signed same shift"} href="/scaffolds" />
      {!isClient(s) && <Kpi label={t("ineligible")} value={String(k.ineligible)} sub={ar ? "الهدف صفر" : "target zero"} tone={k.ineligible ? "bad" : "good"} href="/workforce" />}
      <Kpi label={t("voEvidence")} value={`${k.voPct}%`} sub={ar ? "الهدف أكثر من 95%" : "target above 95%"} tone={k.voPct >= 95 ? "good" : "warn"} href="/progress/variations" />
      {!isClient(s) && <Kpi label={t("materialLoss")} value={sar(k.loss)} sub={ar ? "حسب آخر جرد" : "per latest counts"} tone={k.loss > 50_000 ? "bad" : "warn"} href="/materials" />}
      {isClient(s) && <Kpi label={t("openAlerts")} value={String(alerts.length)} href="/alerts" tone={alerts.some((a) => a.severity === "CRITICAL") ? "bad" : "neutral"} />}
    </div>
  );

  const alertCard = (
    <Card title={t("alerts")} actions={<Link href="/alerts" className="text-xs text-brand">{t("view")} →</Link>}>
      {alerts.length === 0 ? <Empty>{t("noAlerts")}</Empty> : (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.id}>
              <Link href={a.scaffoldId ? `/scaffolds/${a.scaffoldId}` : a.workerId ? `/workforce/${a.workerId}` : "/alerts"} className="flex gap-2 rounded-md p-2 hover:bg-surface">
                <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${a.severity === "CRITICAL" ? "text-tred" : a.severity === "WARNING" ? "text-tyellow" : "text-blue-500"}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{ar ? a.titleAr : a.title}</div>
                  <div className="truncate text-xs text-muted">{a.body}</div>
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
        <PageHeader backdrop="topography" title={`${t("dashboard")} — ${ar ? s.user.org.nameAr : s.user.org.name}`} sub={ar ? "ترى عقود مؤسستك فقط" : "You see your organization's contracts only"} actions={<Link href="/insights" className="rounded-md bg-[#0b3a5b] px-4 py-2 text-sm font-medium text-white">{ar ? "لوحات المؤشرات ←" : "Open dashboards →"}</Link>} />
        {kpiRow}
        {pending > 0 && (
          <Link href="/progress/variations" className="mt-4 flex items-center justify-between rounded-lg border border-accent/40 bg-orange-50 px-4 py-3 text-sm">
            <span className="font-medium">{t("pendingApprovals")}: {pending} {ar ? "أمر تغيير" : "variation order(s)"}</span><span className="text-accent">{t("view")} →</span>
          </Link>
        )}
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {contracts.map((c) => (
              <Card key={c.id} title={`${c.code} — ${ar ? c.titleAr : c.title}`}>
                <Table head={[t("site"), ar ? "خضراء" : "Green", ar ? "صفراء" : "Yellow", ar ? "حمراء/بدون" : "Red / none", ar ? "م³ منصوبة (7 أيام)" : "m³ erected (7 d)", ar ? "ساعات تأخير (7 أيام)" : "Delay h (7 d)"]}>
                  {c.sites.map((st) => (
                    <tr key={st.id}>
                      <Td><Link href={`/scaffolds?site=${st.id}`} className="font-medium text-brand">{st.code}</Link><div className="text-xs text-muted">{ar ? st.nameAr : st.name}</div></Td>
                      <Td className="tabular">{st.scaffolds.filter((x) => x.tagColor === "GREEN").length}</Td>
                      <Td className="tabular">{st.scaffolds.filter((x) => x.tagColor === "YELLOW").length}</Td>
                      <Td className="tabular">{st.scaffolds.filter((x) => x.tagColor === "RED" || (x.tagColor === "NONE" && x.status !== "DISMANTLED")).length}</Td>
                      <Td className="tabular">{st.reports.reduce((a, r) => a + r.erectedM3, 0).toLocaleString("en-US")}</Td>
                      <Td className="tabular">{st.reports.reduce((a, r) => a + r.delayHours, 0)}</Td>
                    </tr>
                  ))}
                </Table>
              </Card>
            ))}
            <Card title={t("requests")} actions={<Link href="/requests" className="text-xs text-brand">{t("view")} →</Link>}>
              <ul className="divide-y divide-line text-sm">
                {reqs.map((r) => <li key={r.id} className="flex justify-between py-2"><span><span className="font-mono text-xs">{r.number}</span> · {r.description}</span><Pill tone={r.status === "OPEN" ? "warn" : "good"}>{r.status}</Pill></li>)}
              </ul>
            </Card>
          </div>
          {alertCard}
        </div>
      </>
    );
  }

  // ---------- RGS dashboards ----------
  const sites = await prisma.site.findMany({ include: { scaffolds: true, contract: { include: { client: true } }, crew: { where: { date: { gte: new Date(Date.now() - DAY) } } } } });
  const due = await prisma.scaffold.findMany({
    where: { OR: [{ inspectionDue: true }, { status: "INSPECTION_PENDING" }, { inUse: true, tagExpiresAt: { lt: new Date(Date.now() + 2 * DAY) } }] },
    include: { site: true },
    orderBy: { tagExpiresAt: "asc" },
  });
  const expiring = await prisma.certification.findMany({ where: { expiresAt: { gt: new Date(), lt: new Date(Date.now() + 14 * DAY) } }, include: { worker: true }, orderBy: { expiresAt: "asc" }, take: 8 });
  const recent = await prisma.auditLog.findMany({ orderBy: { at: "desc" }, take: 8 });

  return (
    <>
      <PageHeader backdrop="topography" title={`${t("dashboard")} — ${label(role, s.lang)}`} sub={fmtDate(new Date(), s.lang)} actions={["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(role) ? <Link href="/insights" className="rounded-md bg-[#0b3a5b] px-4 py-2 text-sm font-medium text-white">{ar ? "لوحات المؤشرات ←" : "Open dashboards →"}</Link> : undefined} />
      {kpiRow}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {(role === "INSPECTOR" || role === "SUPERVISOR" || role === "RGS_MANAGER" || role === "ADMIN") && (
            <Card title={`${t("myInspections")} (${due.length})`}>
              <Table head={[t("tag"), t("site"), t("status"), t("expires"), ""]}>
                {due.map((d) => (
                  <tr key={d.id}>
                    <Td><Link href={`/scaffolds/${d.id}`} className="font-mono text-xs font-medium text-brand">{d.tagNo}</Link><div className="text-xs text-muted">{ar ? d.locationAr : d.location}</div></Td>
                    <Td>{d.site.code}</Td>
                    <Td><TagPill color={d.tagColor} text={label(d.tagColor, s.lang)} /> {d.inspectionDue && <Pill tone="warn">{ar ? "إعادة فحص" : "re-inspect"}</Pill>}</Td>
                    <Td className={d.tagExpiresAt && d.tagExpiresAt < new Date() ? "font-semibold text-tred" : ""}>{fmtDate(d.tagExpiresAt, s.lang)}</Td>
                    <Td><Link href={`/scaffolds/${d.id}/inspect`} className="text-xs font-medium text-brand">{t("inspect")} →</Link></Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          {(role === "RGS_MANAGER" || role === "ADMIN" || role === "SUPERVISOR") && (
            <Card title={t("sites")}>
              <Table head={[t("site"), ar ? "العميل" : "Client", ar ? "السقالات النشطة" : "Active scaffolds", ar ? "طاقم اليوم" : "Crew today", t("status")]}>
                {sites.map((st) => {
                  const bad = st.scaffolds.filter((x) => x.inUse && ((x.tagExpiresAt && x.tagExpiresAt < new Date()) || x.inspectionDue)).length;
                  return (
                    <tr key={st.id}>
                      <Td><Link href={`/scaffolds?site=${st.id}`} className="font-medium text-brand">{st.code}</Link><div className="text-xs text-muted">{ar ? st.nameAr : st.name}{st.offshore ? (ar ? " · بحري" : " · offshore") : ""}</div></Td>
                      <Td>{ar ? st.contract.client.nameAr : st.contract.client.name}</Td>
                      <Td className="tabular">{st.scaffolds.filter((x) => x.status === "ACTIVE").length}</Td>
                      <Td className="tabular">{new Set(st.crew.map((c) => c.workerId)).size}</Td>
                      <Td>{bad ? <Pill tone="bad">{bad} {ar ? "مشكلة بطاقة" : "tag issue(s)"}</Pill> : <Pill tone="good">OK</Pill>}</Td>
                    </tr>
                  );
                })}
              </Table>
            </Card>
          )}
          {(role === "HR" || role === "ADMIN") && (
            <Card title={t("expiringCerts")} actions={<Link href="/workforce" className="text-xs text-brand">{t("view")} →</Link>}>
              <Table head={[ar ? "العامل" : "Worker", ar ? "الشهادة" : "Certificate", t("expires")]}>
                {expiring.map((c) => (
                  <tr key={c.id}><Td><Link href={`/workforce/${c.workerId}`} className="text-brand">{ar ? c.worker.nameAr : c.worker.name}</Link></Td><Td>{c.type.replaceAll("_", " ")}</Td><Td>{fmtDate(c.expiresAt, s.lang)}</Td></tr>
                ))}
              </Table>
            </Card>
          )}
          {role === "STOREKEEPER" && (
            <Card title={t("materials")}>
              <p className="text-sm text-muted">{ar ? "الفقد والتحويلات والمزامنة مع أوراكل في صفحة المواد." : "Losses, transfers and Oracle sync are on the Materials page."}</p>
              <Link href="/materials" className="mt-2 inline-block text-sm font-medium text-brand">{t("materials")} →</Link>
            </Card>
          )}
          <Card title={t("recentActivity")} actions={<Link href="/audit" className="text-xs text-brand">{t("audit")} →</Link>}>
            <ul className="divide-y divide-line text-sm">
              {recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>{r.ai && <Pill tone="ai">AI</Pill>} <span className="font-medium">{r.userName}</span> · {r.action.replaceAll("_", " ").toLowerCase()} · <span className="font-mono text-xs">{r.entityId}</span></span>
                  <span className="shrink-0 text-xs text-muted">{fmtDateTime(r.at, s.lang)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        {alertCard}
      </div>
    </>
  );
}
