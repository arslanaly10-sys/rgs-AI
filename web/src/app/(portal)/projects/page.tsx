import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { PageHeader, Kpi } from "@/components/ui";
import { RagPill } from "@/components/blocks";
import { SiteMap } from "@/components/SiteMap";
import { PHASES } from "@/lib/phases";
import { imgOr } from "@/lib/img";

export default async function Projects() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await visibleSiteIds(s);
  const commercial = new Set(await commercialSiteIds(s));
  const rows = await siteHealth(prisma, siteIds, { commercial: commercial.size > 0 });
  const sites = new Map((await prisma.site.findMany({ where: { id: { in: siteIds } }, include: { contract: true } })).map((x) => [x.id, x]));
  const owners = new Map((await prisma.organization.findMany()).map((o) => [o.id, o]));
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Projects", "المشاريع")}
        sub={isClient(s)
          ? L("Every project RGS runs for you — open one for the full 360° picture: health, scope, people, promises, documents and what the agents did.", "كل مشروع تنفذه RGS لكم — افتحوا أي مشروع للصورة الكاملة.")
          : L("All live projects. Open one for the 360° view the client sees, plus RGS-only detail.", "كل المشاريع الجارية. افتح أي مشروع لعرض 360°.")}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Projects", "المشاريع")} value={String(rows.length)} />
        <Kpi label={L("On track", "على المسار")} value={String(rows.filter((r) => r.overall === "GREEN").length)} tone="good" />
        <Kpi label={L("Need attention", "تحتاج انتباهاً")} value={String(rows.filter((r) => r.overall !== "GREEN").length)} tone={rows.some((r) => r.overall === "RED") ? "bad" : "warn"} />
        <Kpi label={L("Crew on site today", "الطاقم في الموقع اليوم")} value={String(rows.reduce((a, r) => a + r.counts.crewToday, 0))} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((r) => {
            const site = sites.get(r.id);
            const owner = site?.ownerId ? owners.get(site.ownerId) : undefined;
            const ph = PHASES.findIndex((p) => p.id === r.phase);
            return (
              <Link key={r.id} href={`/projects/${r.id}`} className="group overflow-hidden rounded-xl border border-line bg-white hover:border-brand">
                <div className="relative h-32 bg-slate-200">
                  {imgOr(r.photo, { offshore: r.offshore }) && <img src={imgOr(r.photo, { offshore: r.offshore })} alt="" className="h-full w-full object-cover" />}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 text-white">
                    <div className="font-mono text-xs opacity-80">{r.code}{r.offshore ? ` · ${L("offshore", "بحري")}` : ""}</div>
                    <div className="font-semibold">{ar ? r.nameAr : r.name}</div>
                  </div>
                  <div className="absolute end-2 top-2"><RagPill rag={r.overall} lang={s.lang} /></div>
                </div>
                <div className="space-y-2 p-3 text-sm">
                  <div className="text-xs text-slate-500">
                    {r.client} · {r.area}
                    {owner && <> · {L("owner", "المالك")} {ar ? owner.nameAr : owner.name}</>}
                    {!commercial.has(r.id) && isClient(s) && <> · {L("owner view", "عرض المالك")}</>}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100"><div className="h-full bg-brand" style={{ width: `${r.progressPct}%` }} /></div>
                    <span className="text-xs font-medium">{r.progressPct} %</span>
                  </div>
                  <div className="flex gap-1" aria-label={L("Phase", "المرحلة")}>
                    {PHASES.map((p, i) => <span key={p.id} title={p.short[ar ? 1 : 0]} className={`h-1.5 flex-1 rounded ${i < ph ? "bg-tgreen" : i === ph ? "bg-brand" : "bg-slate-200"}`} />)}
                  </div>
                  <div className="text-xs text-slate-500">{L("Phase", "المرحلة")}: {PHASES[ph]?.short[ar ? 1 : 0] ?? r.phase}</div>
                  <div className="grid grid-cols-4 gap-1 text-center text-[11px]">
                    <div><div className="font-semibold">{r.counts.crewToday}</div>{L("crew", "طاقم")}</div>
                    <div><div className={`font-semibold ${r.counts.redTags ? "text-tred" : ""}`}>{r.counts.tags}</div>{L("scaffolds", "سقالات")}</div>
                    <div><div className={`font-semibold ${r.counts.openNcr ? "text-amber-600" : ""}`}>{r.counts.openNcr}</div>NCR</div>
                    <div><div className={`font-semibold ${r.counts.depsLate ? "text-tred" : ""}`}>{r.counts.depsLate}</div>{L("late deps", "اعتماديات")}</div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
        <div className="h-fit rounded-xl border border-line bg-white p-2"><SiteMap rows={rows} lang={s.lang} /></div>
      </div>
    </div>
  );
}
