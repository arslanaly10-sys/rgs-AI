import { redirect } from "next/navigation";
import { QrCode } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { Btn, Card, PageHeader } from "@/components/ui";

async function lookup(form: FormData) {
  "use server";
  const raw = String(form.get("tag") ?? "").trim();
  const tagNo = raw.replace(/^rgs-portal:\/\/t\//, "").toUpperCase();
  redirect(`/t/${encodeURIComponent(tagNo)}`);
}

export default async function Scan() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const recent = await prisma.scaffold.findMany({ where: { siteId: { in: await visibleSiteIds(s) }, inUse: true }, take: 6, orderBy: { tagExpiresAt: "asc" } });
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title={ar ? "مسح بطاقة السقالة" : "Scan a scaffold tag"} sub={ar ? "على الجهاز اللوحي تفتح الكاميرا رمز QR. في العرض: أدخل رقم البطاقة أو اختر محاكاة." : "On the tablet the camera reads the QR code. In the demo: type the tag number or simulate a scan."} />
      <Card>
        <div className="mx-auto mb-4 grid h-40 w-40 place-items-center rounded-xl border-2 border-dashed border-line text-muted"><QrCode className="h-16 w-16" /></div>
        <form action={lookup} className="flex gap-2">
          <input name="tag" required placeholder="ABQ-P3-SC-0007" className="flex-1 rounded-md border border-line px-3 py-2 font-mono text-sm" />
          <Btn>{ar ? "فتح" : "Open"}</Btn>
        </form>
        <div className="mt-4 text-xs text-muted">{ar ? "محاكاة مسح:" : "Simulate a scan:"}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {recent.map((r) => <Btn key={r.id} href={`/t/${r.tagNo}`} variant="secondary" className="font-mono text-xs">{r.tagNo}</Btn>)}
        </div>
      </Card>
    </div>
  );
}
