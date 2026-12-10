import { notFound } from "next/navigation";
import { Tablet } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { CHECKLISTS } from "@/lib/checklists";
import { label, none } from "@/lib/i18n";
import { signInspection } from "@/app/actions/scaffolds";
import { Btn, Card, PageHeader, Pill, TagPill } from "@/components/ui";
import { OfflineInspectForm } from "@/components/OfflineInspectForm";

export default async function Inspect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const sc = await prisma.scaffold.findUnique({ where: { id }, include: { site: true } });
  if (!sc || !(await visibleSiteIds(s)).includes(sc.siteId)) notFound();
  const cl = CHECKLISTS[sc.type];
  const device = s.deviceId ? await prisma.device.findUnique({ where: { id: s.deviceId } }) : null;
  const isInspector = s.user.role === "INSPECTOR";
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`${ar ? "فحص" : "Inspect"} ${sc.tagNo}`} sub={ar ? cl.ar : cl.en} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <Pill tone="restricted"><Tablet className="h-3.5 w-3.5" />{device ? `${device.name}${device.exRating ? ", " + device.exRating : ""}` : none(s.lang)}</Pill>
        <Pill>{ar ? sc.locationAr : sc.location}</Pill>
        <Pill>{label(sc.type, s.lang)}, {sc.heightM} m</Pill>
        {s.offline && sc.site.offshore && <Pill tone="bad">{ar ? "دون اتصال: سيُحفظ محليًا" : "Offline: will queue locally"}</Pill>}
      </div>
      {!isInspector && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{ar ? "عرض فقط: المفتش المعتمد وحده يوقّع الفحص." : "View only: only a certified scaffold inspector can sign an inspection."}</div>}
      <OfflineInspectForm action={signInspection.bind(null, sc.id)} scaffoldId={sc.id} tagNo={sc.tagNo} userId={s.user.id} ar={ar}>
        <Card>
          <ol className="divide-y divide-line">
            {cl.items.map((it, i) => (
              <li key={it.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                <div className="flex-1 text-base">
                  <span className="me-2 text-muted tabular">{i + 1}.</span>{ar ? it.ar : it.en}
                  {it.critical && <span className="ms-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">{ar ? "حرج" : "critical"}</span>}
                </div>
                <div className="flex gap-1.5">
                  {[["PASS", ar ? "مطابق" : "Pass", "peer-checked:bg-tgreen peer-checked:text-white"], ["FAIL", ar ? "غير مطابق" : "Fail", "peer-checked:bg-tred peer-checked:text-white"], ["NA", ar ? "لا ينطبق" : "N/A", "peer-checked:bg-gray-500 peer-checked:text-white"]].map(([v, l, c]) => (
                    <label key={v} className="cursor-pointer">
                      <input type="radio" name={it.id} value={v} defaultChecked={v === "PASS"} className="peer sr-only" />
                      <span className={`inline-block min-w-20 rounded-lg border border-line px-3 py-2.5 text-center text-sm font-medium ${c}`}>{l}</span>
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </Card>
        <Card title={ar ? "النتيجة" : "Result"}>
          <div className="flex flex-wrap gap-2">
            {(["GREEN", "YELLOW", "RED"] as const).map((c) => (
              <label key={c} className="cursor-pointer">
                <input type="radio" name="result" value={c} defaultChecked={c === "GREEN"} className="peer sr-only" />
                <span className="inline-block rounded-lg p-1 ring-brand peer-checked:ring-2"><TagPill color={c} text={label(c, s.lang)} /></span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">{ar ? "أي بند حرج غير مطابق يفرض البطاقة الحمراء تلقائيًا. الأصفر يتطلب كتابة الشروط." : "Any critical item marked Fail forces a red tag automatically. Yellow requires written conditions."}</p>
          <textarea name="notes" rows={3} className="mt-3 w-full rounded-lg border border-line p-3 text-base" placeholder={ar ? "ملاحظات أو شروط البطاقة الصفراء" : "Notes, or the conditions of a yellow tag (for example full-body harness required)"} />
        </Card>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted">{ar ? `التوقيع باسم ${s.user.nameAr}, ${s.user.badgeId}` : `Signing as ${s.user.name}, ${s.user.badgeId}`}</p>
          <Btn disabled={!isInspector} className="px-6 py-3 text-base">{ar ? "توقيع الفحص" : "Sign inspection"}</Btn>
        </div>
      </OfflineInspectForm>
    </div>
  );
}
