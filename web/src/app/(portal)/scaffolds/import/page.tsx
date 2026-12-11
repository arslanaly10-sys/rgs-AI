import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { COLUMNS, IMPORTERS, MAX_ROWS } from "@/lib/scaffold-import";
import { LOADS } from "@/lib/design";
import { ImportForm } from "@/components/ImportForm";
import { Card, PageHeader } from "@/components/ui";

export default async function ImportScaffolds() {
  const s = await requireSession();
  if (isClient(s) || !IMPORTERS.includes(s.user.role)) notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const sites = await prisma.site.findMany({ where: { id: { in: await visibleSiteIds(s) } }, select: { code: true }, orderBy: { code: "asc" } });
  const dl = "inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-surface";
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={L("Import a scaffold register", "استيراد سجل السقالات")}
        sub={L("Bring in the scaffolds a client or another contractor already has on a spreadsheet. Every row is checked and shown before anything is saved.", "أدخل السقالات الموجودة لدى العميل أو مقاول آخر في جدول. يُفحص كل صف ويُعرض قبل حفظ أي شيء.")}
        actions={<div className="flex gap-2"><a href="/api/scaffold-template" download className={dl}><Download className="h-4 w-4" />{L("Excel template", "قالب Excel")}</a><a href="/api/scaffold-template?format=csv" download className={dl}><Download className="h-4 w-4" />{L("CSV template", "قالب CSV")}</a></div>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <ImportForm ar={ar} />
        <Card title={L("What the file needs", "ما يحتاجه الملف")}>
          <ul className="space-y-1 text-sm">
            {COLUMNS.map((c) => <li key={c.key} className="flex justify-between gap-2"><span>{ar ? c.ar : c.en}</span><span className="text-xs text-muted">{c.need ? L("required", "مطلوب") : L("optional", "اختياري")}</span></li>)}
          </ul>
          <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs text-muted">
            <p>{L("Header names can be in English or Arabic, in any order. Extra columns are ignored.", "يمكن أن تكون العناوين بالعربية أو الإنجليزية وبأي ترتيب. تُتجاهل الأعمدة الإضافية.")}</p>
            <p>{L("Site codes: ", "رموز المواقع: ")}<bdi dir="ltr" className="font-mono">{sites.map((x) => x.code).join(", ")}</bdi></p>
            <p>{L("Type: base supported, mobile or underhung. System: Resablok, R70 or tube and coupler.", "النوع: مرتكز على قاعدة أو متحرك أو معلق. النظام: Resablok أو R70 أو أنابيب ووصلات.")}</p>
            <p>{L("Load class: ", "فئة الحمل: ")}{LOADS.join(ar ? "، " : ", ")}</p>
            <p>{L("Status: Requested, Standing or Dismantled. Standing scaffolds come in without a tag and wait for an RGS inspection; a tag from someone else's register is never trusted.", "الحالة: مطلوبة أو قائمة أو مفككة. تدخل السقالات القائمة دون بطاقة وتنتظر فحص RGS؛ لا تُعتمد بطاقة من سجل جهة أخرى.")}</p>
            <p>{L(`A tag already on record is updated, never moved to another site. Up to ${MAX_ROWS} rows and 2 MB per file; .csv or .xlsx.`, `تُحدَّث البطاقة المسجلة ولا تُنقل إلى موقع آخر. حتى ${MAX_ROWS} صف و2 ميغابايت للملف؛ ‎.csv أو ‎.xlsx.`)}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
