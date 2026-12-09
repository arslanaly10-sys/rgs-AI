import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Kpi, PageHeader, Empty, fmtDate } from "@/components/ui";
import { SERVICES, SERVICE_ORDER, svc } from "@/lib/services";
import { imgOr } from "@/lib/img";
import { Camera, Video, Bot } from "lucide-react";

export default async function Evidence({ searchParams }: { searchParams: Promise<{ service?: string; site?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const { service, site } = await searchParams;
  const all = await scopedSiteIds(s);
  const siteIds = site && all.includes(site) ? [site] : all;
  const sites = await prisma.site.findMany({ where: { id: { in: all } }, orderBy: { code: "asc" } });
  const media = await prisma.docRecord.findMany({
    where: { siteId: { in: siteIds }, kind: { in: ["PHOTO", "VIDEO"] }, ...(service ? { service: service as never } : {}) },
    include: { site: true }, orderBy: { issuedAt: "desc" }, take: 120,
  });
  const byAgent = media.filter((m) => /agent/i.test(m.author) || m.title.startsWith("Photo inspected by agent"));
  const qs = (k: string, v?: string) => { const p = new URLSearchParams({ ...(service ? { service } : {}), ...(site ? { site } : {}) }); if (v) p.set(k, v); else p.delete(k); const x = p.toString(); return `/evidence${x ? `?${x}` : ""}`; };
  const canUpload = isClient(s) ? s.user.clientRole !== "owner_viewer" : true;
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Photos & videos", "الصور والفيديو")}
        sub={L(
          "Site evidence filed against the project, service and tag it shows — before/after sets, test records, walk-downs. Any photo uploaded to the photo inspector is checked by the agent first: tags read, defects found, NCRs raised.",
          "أدلة الموقع مؤرشفة حسب المشروع والخدمة والبطاقة — صور قبل وبعد، سجلات الاختبار، الجولات. أي صورة تُرفع إلى فاحص الصور يفحصها الوكيل أولاً.",
        )}
        actions={canUpload ? <Btn href="/agents/photo"><Camera className="h-4 w-4" />{L("Upload a photo for the agent", "رفع صورة للوكيل")}</Btn> : undefined}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Photo sets", "مجموعات الصور")} value={String(media.filter((m) => m.kind === "PHOTO").length)} />
        <Kpi label={L("Videos", "الفيديو")} value={String(media.filter((m) => m.kind === "VIDEO").length)} />
        <Kpi label={L("Checked by the photo agent", "فحصها وكيل الصور")} value={String(byAgent.length)} />
        <Kpi label={L("Linked to a tag", "مرتبطة ببطاقة")} value={`${media.length ? Math.round((media.filter((m) => m.ref).length / media.length) * 100) : 0} %`} />
      </div>
      <div className="flex flex-wrap gap-1 text-xs">
        <Link href={qs("service")} className={`rounded-full border px-2 py-1 ${!service ? "border-brand bg-brand text-white" : "border-line"}`}>{L("All services", "كل الخدمات")}</Link>
        {SERVICE_ORDER.map((k) => <Link key={k} href={qs("service", k)} className={`rounded-full border px-2 py-1 ${service === k ? "border-brand bg-brand text-white" : "border-line"}`}>{svc(k, s.lang)}</Link>)}
        <span className="mx-2 text-slate-300">|</span>
        <Link href={qs("site")} className={`rounded-full border px-2 py-1 ${!site ? "border-brand bg-brand text-white" : "border-line"}`}>{L("All sites", "كل المواقع")}</Link>
        {sites.map((x) => <Link key={x.id} href={qs("site", x.id)} className={`rounded-full border px-2 py-1 ${site === x.id ? "border-brand bg-brand text-white" : "border-line"}`}>{x.code}</Link>)}
      </div>
      {media.length === 0 && <Empty>{L("No photos or videos yet.", "لا صور أو فيديو بعد.")}</Empty>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {media.map((m) => {
          const src = imgOr(m.url, { offshore: m.site.offshore, service: m.service });
          const agent = byAgent.includes(m);
          return (
            <figure key={m.id} id={m.id} className="overflow-hidden rounded-xl border border-line bg-white">
              <a href={src || undefined} target="_blank" rel="noopener noreferrer" className="relative block h-40 bg-slate-800">
                {src && <img src={src} alt={m.title} loading="lazy" className="h-full w-full object-cover" />}
                <span className="absolute start-2 top-2 inline-flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
                  {m.kind === "VIDEO" ? <Video className="h-3 w-3" /> : <Camera className="h-3 w-3" />}{m.kind === "VIDEO" ? L("video", "فيديو") : L("photo", "صورة")}
                </span>
                {agent && <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-[11px] text-white"><Bot className="h-3 w-3" />{L("agent-checked", "فحصها الوكيل")}</span>}
              </a>
              <figcaption className="space-y-0.5 p-3 text-sm">
                <div className="font-medium leading-snug">{m.title}</div>
                <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
                  {m.service && <span className="inline-block h-2 w-2 rounded-full" style={{ background: SERVICES[m.service].color }} />}
                  {m.site.code} · {fmtDate(m.issuedAt, s.lang)} · {m.author}
                </div>
                <div className="font-mono text-[11px] text-slate-400">{m.number}{m.ref && <> · <Link href={`/tags/${m.ref}`} className="text-brand">{m.ref}</Link></>}{m.sizeKb > 0 && ` · ${(m.sizeKb / 1024).toFixed(1)} MB`}</div>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">{L("Demo photos are openly licensed images used for illustration (see photo credits); in production these are the site's own photos, stored in-Kingdom.", "صور العرض مرخصة مفتوحاً للتوضيح؛ في التشغيل الفعلي تكون صور الموقع مخزنة داخل المملكة.")}</p>
    </div>
  );
}
