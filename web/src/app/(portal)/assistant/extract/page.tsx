import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { aiAvailable } from "@/lib/ai";
import { Card, PageHeader } from "@/components/ui";
import { Extract } from "./Extract";

export default async function ExtractPage({ searchParams }: { searchParams: Promise<{ worker?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  if (!["HR", "ADMIN", "RGS_MANAGER"].includes(s.user.role)) redirect("/assistant");
  const ar = s.lang === "ar";
  const w = await prisma.worker.findUnique({ where: { id: sp.worker ?? "W-0007" } }) ?? await prisma.worker.findUniqueOrThrow({ where: { id: "W-0007" } });
  return (
    <>
      <PageHeader title={ar ? "استخراج بيانات المستند" : "Document extraction"} sub={`${ar ? "للعامل" : "For worker"} ${ar ? w.nameAr : w.name} (${w.empNo}) · ${ar ? "بيانات شخصية: تُعالج عبر مسار النموذج المحلي" : "personal data: processed on the local-model route"}`}
        actions={<Link href={`/workforce/${w.id}`} className="text-sm text-brand underline">{ar ? "ملف العامل" : "Worker profile"}</Link>} />
      {!aiAvailable() && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{ar ? "الذكاء الاصطناعي غير مفعّل: لم يتم ضبط ANTHROPIC_API_KEY." : "Live AI is unavailable: ANTHROPIC_API_KEY is not set."}</p>}
      <Card><Extract workerId={w.id} lang={s.lang} /></Card>
    </>
  );
}
