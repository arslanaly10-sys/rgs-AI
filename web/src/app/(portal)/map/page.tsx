import { SiteMap } from "@/components/SiteMap";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds } from "@/lib/session";
import { siteHealth, RAG_STYLE } from "@/lib/health";
import { Card, PageHeader, Meta } from "@/components/ui";
import { RagPill } from "@/components/blocks";

// Schematic Eastern Province (lon 48.3–50.8 E, lat 25.2–28.5 N). Offline-safe: no map tiles, works on restricted networks.
export default async function MapPage() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const rows = await siteHealth(prisma, siteIds, { commercial: (await commercialSiteIds(s)).length > 0 });
  const zones = await prisma.zone.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, level: { not: "GENERAL" } }, _count: true });
  const zc = Object.fromEntries(zones.map((z) => [z.siteId, z._count]));
  return (
    <div className="space-y-5">
      <PageHeader title={L("Project map", "خريطة المشاريع")} sub={L("Where RGS is working for you, with live health. Schematic map — no external map service, so it also works on restricted client networks.", "أين تعمل RGS لكم مع الحالة الحية. خريطة تخطيطية بدون خدمات خرائط خارجية لتعمل على الشبكات المقيدة.")} />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <SiteMap rows={rows} lang={s.lang} />
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
            {(["GREEN", "AMBER", "RED"] as const).map((k) => <span key={k} className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: RAG_STYLE[k].dot }} />{ar ? RAG_STYLE[k].ar : RAG_STYLE[k].en}</span>)}
            <span>· {L("Positions approximate", "المواقع تقريبية")}</span>
          </div>
        </Card>
        <div className="space-y-3 lg:col-span-2">
          {rows.map((r) => (
            <Link key={r.id} href={`/projects/${r.id}`} className="block rounded-xl border border-line bg-white p-3 hover:shadow">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium">{r.code}: {ar ? r.nameAr : r.name}</div>
                <RagPill rag={r.overall} lang={s.lang} />
              </div>
              <Meta className="mt-1 text-xs text-muted" items={[r.client, r.area, r.offshore && L("Offshore", "بحري"), `${zc[r.id] ?? 0} ${L("restricted zones", "مناطق مقيدة")}`]} />
              <Meta className="mt-1 text-xs" items={[`${r.progressPct}% ${L("complete", "منجز")}`, `${r.counts.inside} ${L("on site", "في الموقع")}`, `${r.counts.redTags} ${L("red tags", "بطاقات حمراء")}`, `${r.counts.openNcr} NCR`]} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
