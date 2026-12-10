import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { requestScaffold } from "@/app/actions/scaffolds";
import { Btn, Card, PageHeader } from "@/components/ui";

export default async function NewScaffold() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const sites = await prisma.site.findMany({ where: { id: { in: await visibleSiteIds(s) } } });
  const field = "mt-1 w-full rounded-md border border-line px-3 py-2 text-sm";
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={ar ? "طلب سقالة جديدة" : "Request a new scaffold"} sub={ar ? "يدخل الطلب دورة الحياة بحالة «مطلوبة» ثم ينتقل لاعتماد التصميم لدى RGS." : "The request enters the lifecycle as Requested, then goes to RGS for design approval."} />
      <Card>
        <form action={requestScaffold} className="grid gap-4">
          <label className="text-sm">{ar ? "الموقع" : "Site"}<select name="siteId" className={field}>{sites.map((x) => <option key={x.id} value={x.id}>{x.code}: {ar ? x.nameAr : x.name}</option>)}</select></label>
          <label className="text-sm">{ar ? "النوع" : "Type"}<select name="type" className={field}><option value="BASE_SUPPORTED">Base-supported</option><option value="MOBILE">Mobile</option><option value="UNDERHUNG">Underhung</option></select></label>
          <label className="text-sm">{ar ? "المكان / المعدة" : "Location / equipment"}<input name="location" required className={field} placeholder="e.g. Valve MOV-3301, 7 m" /></label>
          <div className="grid grid-cols-2 gap-4">
            <label className="text-sm">{ar ? "الارتفاع (م)" : "Height (m)"}<input name="height" type="number" step="0.5" defaultValue={6} className={field} /></label>
            <label className="text-sm">{ar ? "فئة الحمل" : "Load class"}<select name="loadClass" className={field}><option>Light duty (1.5 kN/m²)</option><option>Medium duty (2.0 kN/m²)</option><option>Heavy duty (3.0 kN/m²)</option><option>Special duty (4.5 kN/m²)</option></select></label>
          </div>
          <label className="text-sm">{ar ? "الوصف والنافذة الزمنية" : "Description and time window"}<textarea name="description" rows={3} className={field} /></label>
          <label className="text-sm">{ar ? "الرسومات (محاكاة)" : "Drawings (simulated upload)"}<input type="file" className={field} /></label>
          <Btn>{ar ? "إرسال الطلب" : "Submit request"}</Btn>
        </form>
      </Card>
    </div>
  );
}
