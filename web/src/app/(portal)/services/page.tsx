import Link from "next/link";
import type { ServiceLine } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { Card, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";
import { Photo } from "@/components/Photo";
import { PKG_STATUS, SERVICES, SERVICE_ORDER } from "@/lib/services";

export default async function Services({ searchParams }: { searchParams: Promise<{ svc?: string; site?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const sp = await searchParams;
  const siteIds = await visibleSiteIds(s);
  const [pkgs, scaffolds, sites] = await Promise.all([
    prisma.workPackage.findMany({ where: { siteId: { in: siteIds } }, include: { site: true, tests: true }, orderBy: [{ status: "asc" }, { dueDate: "asc" }] }),
    prisma.scaffold.findMany({ where: { siteId: { in: siteIds } }, select: { status: true, volumeM3: true, inUse: true } }),
    prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } }),
  ]);
  const filter = (p: (typeof pkgs)[number]) => (!sp.svc || p.service === sp.svc) && (!sp.site || p.siteId === sp.site);
  const list = pkgs.filter(filter);
  const L = (en: string, a: string) => (ar ? a : en);
  const stat = (sv: ServiceLine) => {
    if (sv === "SCAFFOLDING") {
      const live = scaffolds.filter((x) => x.status !== "DISMANTLED");
      return { a: `${live.length}`, aL: L("live scaffolds", "سقالة قائمة"), b: `${Math.round(live.reduce((t, x) => t + x.volumeM3, 0)).toLocaleString("en-US")} m³`, bL: L("standing volume", "الحجم القائم"), holds: 0, href: "/scaffolds" };
    }
    const ps = pkgs.filter((p) => p.service === sv);
    const planned = ps.reduce((t, p) => t + p.plannedQty, 0), done = ps.reduce((t, p) => t + p.doneQty, 0);
    return { a: `${ps.length}`, aL: L("work packages", "حزم عمل"), b: `${Math.round(done).toLocaleString("en-US")} / ${Math.round(planned).toLocaleString("en-US")} m²`, bL: L("installed / planned", "المنفذ / المخطط"), holds: ps.filter((p) => p.status === "QA_HOLD").length, href: `/services?svc=${sv}` };
  };
  const chip = (href: string, on: boolean, text: string, g = "") => <Link key={g + href + text} href={href} className={`rounded-full border px-3 py-1 text-xs ${on ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:bg-surface"}`}>{text}</Link>;
  const q = (o: { svc?: string; site?: string }) => { const u = new URLSearchParams(); if (o.svc) u.set("svc", o.svc); if (o.site) u.set("site", o.site); const x = u.toString(); return `/services${x ? `?${x}` : ""}`; };

  return (
    <>
      <PageHeader title={L("Service lines", "خطوط الخدمة")} sub={L("Scaffolding, thermal insulation, heat & fire proofing and waterproofing — one place for scope, QA and handover", "السقالات والعزل الحراري ومقاومة الحرارة والحريق والعزل المائي — مكان واحد للنطاق والجودة والتسليم")} />
      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {SERVICE_ORDER.map((sv) => {
          const st = stat(sv);
          return (
            <Link key={sv} href={st.href} className="group overflow-hidden rounded-lg border border-line bg-white transition hover:border-brand/40">
              <Photo src={SERVICES[sv].photo} alt={SERVICES[sv].en} className="h-36" caption={ar ? SERVICES[sv].ar : SERVICES[sv].en} />
              <div className="p-4">
                <p className="text-xs text-muted">{ar ? SERVICES[sv].blurb.ar : SERVICES[sv].blurb.en}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div><div className="tabular text-lg font-semibold">{st.a}</div><div className="text-[11px] text-muted">{st.aL}</div></div>
                  <div><div className="tabular text-lg font-semibold">{st.b}</div><div className="text-[11px] text-muted">{st.bL}</div></div>
                </div>
                {st.holds > 0 && <div className="mt-2"><Pill tone="bad">{st.holds} {L("on QA hold", "متوقفة للجودة")}</Pill></div>}
              </div>
            </Link>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">{L("Service", "الخدمة")}</span>
        {chip(q({ site: sp.site }), !sp.svc, L("All", "الكل"))}
        {SERVICE_ORDER.filter((x) => x !== "SCAFFOLDING").map((sv) => chip(q({ svc: sv, site: sp.site }), sp.svc === sv, ar ? SERVICES[sv].ar : SERVICES[sv].en))}
        <span className="ms-3 text-xs text-muted">{L("Site", "الموقع")}</span>
        {chip(q({ svc: sp.svc }), !sp.site, L("All", "الكل"), "site")}
        {sites.map((x) => chip(q({ svc: sp.svc, site: x.id }), sp.site === x.id, x.code))}
      </div>
      <Card title={L("Work packages", "حزم العمل")}>
        <Table head={["#", L("Service", "الخدمة"), L("Scope", "النطاق"), L("Site", "الموقع"), L("Progress", "الإنجاز"), L("QA / ITP", "الجودة"), L("Due", "الاستحقاق"), L("Status", "الحالة")]}>
          {list.map((p) => {
            const pct = p.plannedQty ? p.doneQty / p.plannedQty : 0;
            const passed = p.tests.filter((t) => t.result === "PASS").length;
            const failed = p.tests.some((t) => t.result === "FAIL");
            const late = p.dueDate.getTime() < Date.now() && !["COMPLETED", "HANDED_OVER"].includes(p.status);
            return (
              <tr key={p.id}>
                <Td className="whitespace-nowrap font-mono text-xs"><Link className="text-brand underline" href={`/services/${p.id}`}>{p.number}</Link></Td>
                <Td><span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><span className="h-2.5 w-2.5 rounded-full" style={{ background: SERVICES[p.service].color }} />{ar ? SERVICES[p.service].ar : SERVICES[p.service].en}</span></Td>
                <Td className="max-w-sm"><div className="font-medium">{ar ? p.titleAr : p.title}</div><div className="text-xs text-muted">{p.system}</div></Td>
                <Td className="text-xs">{p.site.code}</Td>
                <Td className="min-w-36">
                  <div className="h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-brand" style={{ width: `${Math.round(pct * 100)}%` }} /></div>
                  <div className="tabular mt-1 text-xs text-muted">{Math.round(p.doneQty)} / {Math.round(p.plannedQty)} m² · {Math.round(pct * 100)}%</div>
                </Td>
                <Td className="text-xs"><span className={failed ? "font-semibold text-tred" : ""}>{passed}/{p.tests.length} {L("passed", "ناجح")}</span>{failed && <div className="text-tred">{L("1 failed", "فشل اختبار")}</div>}</Td>
                <Td className={`whitespace-nowrap text-xs ${late ? "font-semibold text-tred" : ""}`}>{fmtDate(p.dueDate, s.lang)}{late && <div>{L("overdue", "متأخر")}</div>}</Td>
                <Td><Pill tone={PKG_STATUS[p.status]?.tone}>{ar ? PKG_STATUS[p.status]?.ar : PKG_STATUS[p.status]?.en}</Pill></Td>
              </tr>
            );
          })}
        </Table>
        {list.length === 0 && <p className="py-6 text-center text-sm text-muted">{L("No packages for this filter. Scaffolding jobs are on the Scaffolds page.", "لا توجد حزم لهذا التصفية. أعمال السقالات في صفحة السقالات.")}</p>}
      </Card>
    </>
  );
}
