import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds } from "@/lib/session";
import { availableDemos } from "@/lib/photo-demos";
import { aiAvailable } from "@/lib/ai";
import { PageHeader } from "@/components/ui";
import { PhotoInspector } from "./PhotoInspector";

export default async function PhotoPage() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const siteIds = await scopedSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } });
  const demos = availableDemos().filter((d) => siteIds.includes(d.site) || siteIds.length > 3).map((d) => ({ id: d.id, file: d.file, title: ar ? d.titleAr : d.title, site: siteIds.includes(d.site) ? d.site : siteIds[0] }));
  return (
    <div className="space-y-6">
      <PageHeader title={ar ? "فاحص الصور (وكيل)" : "Photo inspector agent"} sub={ar ? "ارفع أي صورة من الموقع أو أرسلها على واتساب: يقرأ الوكيل البطاقات والوثائق، ويكتشف عيوب السقالات والعزل والحماية من الحريق والعزل المائي ومعدات الوقاية، ثم يسجل كل شيء تلقائياً." : "Upload any site photo, or send it on WhatsApp. The agent reads tags and documents, spots scaffold, insulation, fireproofing, waterproofing and PPE problems, then files everything automatically — NCRs, punch items, HSE observations, evidence."} />
      <PhotoInspector demos={demos} sites={sites} lang={s.lang} live={aiAvailable()} restricted={s.tier === "RESTRICTED"} />
    </div>
  );
}
