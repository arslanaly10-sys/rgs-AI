import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { createReport } from "@/app/actions/ops";
import { Btn, Card, PageHeader } from "@/components/ui";

export default async function NewReport() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const sites = await prisma.site.findMany({ where: { id: { in: await visibleSiteIds(s) } } });
  const f = "mt-1 w-full rounded-md border border-line px-3 py-2 text-sm";
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={ar ? "التقرير اليومي للموقع" : "Daily site report"} sub={ar ? "الصور تُلتقط على الأجهزة المعتمدة فقط" : "Photos are captured on approved devices only"} />
      <Card>
        <form action={createReport} className="grid gap-4">
          <label className="text-sm">{ar ? "الموقع" : "Site"}<select name="siteId" className={f}>{sites.map((x) => <option key={x.id} value={x.id}>{x.code} — {ar ? x.nameAr : x.name}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <label className="text-sm">{ar ? "منصوبة م³" : "Erected m³"}<input name="erected" type="number" className={f} /></label>
            <label className="text-sm">{ar ? "مفكوكة م³" : "Dismantled m³"}<input name="dismantled" type="number" className={f} /></label>
            <label className="text-sm">{ar ? "عزل م²" : "Insulation m²"}<input name="insulation" type="number" className={f} /></label>
            <label className="text-sm">{ar ? "ساعات العمل" : "Man-hours"}<input name="manHours" type="number" className={f} /></label>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <label className="text-sm">{ar ? "ساعات التأخير" : "Delay hours"}<input name="delayHours" type="number" step="0.5" className={f} /></label>
            <label className="col-span-2 text-sm">{ar ? "سبب التأخير ومرجع التصريح" : "Delay reason and permit reference"}<input name="delayReason" className={f} /></label>
          </div>
          <label className="text-sm">{ar ? "ملاحظات" : "Notes"}<textarea name="notes" rows={3} className={f} /></label>
          <label className="text-sm">{ar ? "صورة (جهاز معتمد)" : "Photo (approved device)"}<input name="photo" type="file" accept="image/*" className={f} /></label>
          <Btn>{ar ? "إرسال التقرير" : "Submit report"}</Btn>
        </form>
      </Card>
    </div>
  );
}
