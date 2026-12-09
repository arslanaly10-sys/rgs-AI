import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, CircleDashed, ShieldAlert, XCircle, Eye } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime, sar } from "@/components/ui";
import { Photo } from "@/components/Photo";
import { Columns } from "@/components/charts";
import { SERIES } from "@/lib/palette";
import { PKG_FLOW, PKG_STATUS, SERVICES } from "@/lib/services";
import { acceptHandover, recordProgress, recordTest, setPackageStatus, witnessTest } from "@/app/actions/services";
import { none } from "@/lib/i18n";

export default async function PackagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const p = await prisma.workPackage.findUnique({ where: { id }, include: { site: true, contract: { include: { rates: true, client: true } }, tests: { orderBy: { seq: "asc" } }, progress: { orderBy: { date: "asc" } } } });
  if (!p || !(await visibleSiteIds(s)).includes(p.siteId)) notFound();
  const client = isClient(s);
  const canField = ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const canQa = canField || s.user.role === "INSPECTOR";
  const canWitness = client && ["CLIENT_INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP"].includes(s.user.role);
  const canAccept = client && (s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver");
  const rate = p.contract.rates.find((r) => r.code === p.rateCode);
  const pct = p.plannedQty ? p.doneQty / p.plannedQty : 0;
  const spec = p.spec as Record<string, string | number>;
  const users = new Map((await prisma.user.findMany()).map((u) => [u.id, u.name]));
  const last14 = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return d; });
  const daily = last14.map((d) => p.progress.filter((x) => x.date.toDateString() === d.toDateString()).reduce((a, x) => a + x.qty, 0));
  const step = PKG_FLOW.indexOf(p.status);
  const specLabel: Record<string, string> = { kind: L("Type", "النوع"), thicknessMm: L("Thickness (mm)", "السماكة (مم)"), opTempC: L("Operating temp (°C)", "حرارة التشغيل (°م)"), nps: L("Pipe size", "قطر الأنبوب"), jacketing: L("Jacketing", "الغلاف"), layers: L("Layers", "الطبقات"), product: L("Product", "المنتج"), ratingMin: L("Fire rating (min)", "مقاومة الحريق (دقيقة)"), curve: L("Fire curve", "منحنى الحريق"), membrane: L("Membrane", "الغشاء"), substrate: L("Substrate", "الطبقة الأساسية") };

  return (
    <>
      <PageHeader title={`${p.number}: ${ar ? p.titleAr : p.title}`} sub={`${ar ? SERVICES[p.service].ar : SERVICES[p.service].en}, ${p.site.code}, ${p.location}, ${p.contract.code}`}
        actions={<Btn href="/services" variant="secondary">{L("All packages", "كل الحزم")}</Btn>} />

      {/* status stepper */}
      <ol className="mb-4 flex flex-wrap gap-1 text-xs">
        {PKG_FLOW.map((st, i) => (
          <li key={st} className={`rounded-full px-3 py-1 ${i < step ? "bg-green-50 text-green-800" : i === step ? (st === "QA_HOLD" ? "bg-red-600 text-white" : "bg-brand text-white") : "bg-gray-100 text-muted"}`}>{i + 1}. {ar ? PKG_STATUS[st].ar : PKG_STATUS[st].en}</li>
        ))}
      </ol>
      {p.status === "QA_HOLD" && p.holdReason && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><div><b>{L("Hold point: work stopped:", "نقطة توقف: العمل متوقف:")}</b> {p.holdReason}</div></div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1" title={L("Scope & specification", "النطاق والمواصفات")}>
          <Photo src={p.photo} alt={p.title} className="-mx-4 -mt-4 mb-3 h-44" />
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">{L("System", "النظام")}</dt><dd>{p.system}</dd>
            {Object.entries(spec).map(([k, v]) => (<div key={k} className="contents"><dt className="text-muted">{specLabel[k] ?? k}</dt><dd className="tabular">{String(v)}</dd></div>))}
            <dt className="text-muted">{L("Work order", "أمر العمل")}</dt><dd className="font-mono text-xs">{p.workOrderNo ?? none(s.lang)}</dd>
            <dt className="text-muted">{L("Permit", "التصريح")}</dt><dd className="font-mono text-xs">{p.permitNo ? <Link href="/permits" className="text-brand underline">{p.permitNo}</Link> : <Pill tone="warn">{L("not issued", "لم يصدر")}</Pill>}</dd>
            <dt className="text-muted">{L("Window", "الفترة")}</dt><dd className="text-xs">{fmtDate(p.startDate, s.lang)} → {fmtDate(p.dueDate, s.lang)}</dd>
            {rate && <><dt className="text-muted">{L("Rate", "السعر")}</dt><dd className="text-xs">{rate.code}, SAR {rate.rateSar}/{rate.unit.replace("m2", "m²")}</dd></>}
            {rate && <><dt className="text-muted">{L("Earned value", "القيمة المكتسبة")}</dt><dd className="tabular font-semibold">{sar(p.doneQty * rate.rateSar)} <span className="font-normal text-muted">/ {sar(p.plannedQty * rate.rateSar)}</span></dd></>}
          </dl>
        </Card>

        <Card className="lg:col-span-2" title={L("Progress", "الإنجاز")}>
          <div className="mb-1 flex items-end justify-between">
            <div className="tabular text-2xl font-semibold">{Math.round(p.doneQty)} <span className="text-base font-normal text-muted">/ {Math.round(p.plannedQty)} m²</span></div>
            <div className="tabular text-sm text-muted">{Math.round(pct * 100)}%</div>
          </div>
          <div className="h-2.5 rounded-full bg-gray-100"><div className="h-2.5 rounded-full" style={{ width: `${Math.round(pct * 100)}%`, background: SERVICES[p.service].color }} /></div>
          <div className="mt-4">
            <Columns tableLabel={L("View as table", "عرض كجدول")} labels={last14.map((d) => d.toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "2-digit", month: "short" }))} unit=" m²" height={150} series={[{ name: L("Installed per day", "المنفذ يوميًا"), color: SERIES[2], values: daily }]} />
          </div>
          {canField && !["COMPLETED", "HANDED_OVER"].includes(p.status) && (
            <form action={recordProgress.bind(null, p.id)} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
              <label className="text-xs">{L("Installed today (m²)", "المنفذ اليوم (م²)")}<input name="qty" type="number" step="0.5" min="0" required className="mt-1 block w-32 rounded-md border border-line px-2 py-1.5 text-sm" /></label>
              <label className="text-xs">{L("Man-hours", "ساعات العمل")}<input name="manHours" type="number" step="1" min="0" className="mt-1 block w-24 rounded-md border border-line px-2 py-1.5 text-sm" /></label>
              <label className="flex-1 text-xs">{L("Note", "ملاحظة")}<input name="note" dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
              <Btn disabled={p.status === "QA_HOLD"}>{L("Record progress", "تسجيل الإنجاز")}</Btn>
            </form>
          )}
          {canField && p.status === "IN_PROGRESS" && p.doneQty >= p.plannedQty && (
            <form action={setPackageStatus.bind(null, p.id, "COMPLETED")} className="mt-2"><Btn variant="secondary">{L("Mark complete (all ITP tests must pass)", "تعليم كمكتمل (يجب نجاح كل الاختبارات)")}</Btn></form>
          )}
          {p.status === "COMPLETED" && (
            <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
              {L("All work and tests complete. Awaiting the client's handover acceptance.", "اكتملت الأعمال والاختبارات. بانتظار قبول العميل للتسليم.")}
              {canAccept && <form action={acceptHandover.bind(null, p.id)} className="mt-2"><Btn>{L("Accept handover", "قبول التسليم")}</Btn></form>}
            </div>
          )}
          {p.status === "HANDED_OVER" && <div className="mt-3 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">{L("Handed over", "تم التسليم")}, {p.handedOverBy}, {fmtDateTime(p.handedOverAt, s.lang)}</div>}
        </Card>
      </div>

      <Card className="mt-4" title={L("Inspection & test plan (ITP)", "خطة الفحص والاختبار")} actions={<span className="text-xs text-muted">{L("H = hold point, W = client witness", "ت = نقطة توقف, ش = شهادة العميل")}</span>}>
        <Table head={["#", L("Check", "الفحص"), L("Acceptance criteria", "معيار القبول"), "", L("Result", "النتيجة"), L("Recorded", "التسجيل"), L("Client witness", "شهادة العميل"), ""]}>
          {p.tests.map((t) => (
            <tr key={t.id}>
              <Td className="tabular">{t.seq}</Td>
              <Td className="font-medium">{ar ? t.nameAr : t.name}</Td>
              <Td className="max-w-xs text-xs text-muted">{t.criteria}</Td>
              <Td className="whitespace-nowrap">{t.holdPoint && <Pill tone="bad">{L("H", "ت")}</Pill>} {t.clientWitness && <Pill tone="info">{L("W", "ش")}</Pill>}</Td>
              <Td className="whitespace-nowrap">
                {t.result === "PASS" ? <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 className="h-4 w-4" />{L("Pass", "ناجح")}</span> : t.result === "FAIL" ? <span className="inline-flex items-center gap-1 font-semibold text-tred"><XCircle className="h-4 w-4" />{L("Fail", "فاشل")}</span> : <span className="inline-flex items-center gap-1 text-muted"><CircleDashed className="h-4 w-4" />{L("Pending", "معلق")}</span>}
                {t.value && <div className="text-xs text-muted">{t.value}</div>}
              </Td>
              <Td className="text-xs">{t.at ? <>{users.get(t.byId ?? "") ?? none(s.lang)}<div className="text-muted">{fmtDateTime(t.at, s.lang)}</div></> : none(s.lang)}</Td>
              <Td className="text-xs">{t.clientWitness ? (t.witnessedBy ?? <Pill tone="warn">{L("required", "مطلوبة")}</Pill>) : none(s.lang)}</Td>
              <Td>
                {canQa && t.result !== "PASS" && (
                  <form action={recordTest.bind(null, t.id)} className="flex items-center gap-1">
                    <input name="value" placeholder={L("Measured value", "القيمة المقاسة")} className="w-36 rounded border border-line px-2 py-1 text-xs" />
                    <button name="result" value="PASS" className="rounded bg-green-600 px-2 py-1 text-xs text-white">{L("Pass", "نجاح")}</button>
                    <button name="result" value="FAIL" className="rounded bg-tred px-2 py-1 text-xs text-white">{L("Fail", "فشل")}</button>
                  </form>
                )}
                {canWitness && t.result === "PASS" && t.clientWitness && !t.witnessedBy && (
                  <form action={witnessTest.bind(null, t.id)}><Btn variant="secondary"><Eye className="h-3.5 w-3.5" />{L("Witness & sign", "الشهادة والتوقيع")}</Btn></form>
                )}
              </Td>
            </tr>
          ))}
        </Table>
        <p className="mt-2 text-[11px] text-muted">{L("ITP checks are typical industry practice written for the demo, not a client's official ITP. A contract loads its own ITP per specification.", "فحوصات الخطة ممارسات صناعية نموذجية للعرض، وليست خطة رسمية لعميل. يحمّل كل عقد خطته الخاصة.")}</p>
      </Card>

      <Card className="mt-4" title={L("Progress log", "سجل الإنجاز")}>
        <Table head={[L("Date", "التاريخ"), "m²", L("Man-hours", "ساعات العمل"), L("By", "بواسطة"), L("Note", "ملاحظة")]}>
          {[...p.progress].reverse().slice(0, 12).map((x) => (
            <tr key={x.id}><Td className="text-xs">{fmtDate(x.date, s.lang)}</Td><Td className="tabular">{x.qty}</Td><Td className="tabular">{x.manHours}</Td><Td className="text-xs">{users.get(x.byId) ?? none(s.lang)}</Td><Td className="text-xs" ><span dir="auto">{x.note || none(s.lang)}</span></Td></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
