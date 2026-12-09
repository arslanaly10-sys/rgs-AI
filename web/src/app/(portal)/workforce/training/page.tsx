import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { MATRIX_CERTS, TRADE_REQ, TRADE_LABEL, holds, nitaqat, NITAQAT_BANDS } from "@/lib/training";
import { certEn, certAr } from "@/lib/eligibility";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, sar } from "@/components/ui";
import { Bars } from "@/components/charts";
import { STATUS } from "@/lib/palette";
import { advanceRenewal, openCertRenewal, setRotation } from "@/app/actions/training";
import { none } from "@/lib/i18n";

const DAY = 86_400_000;
const KIND = { IQAMA: { en: "Iqama", ar: "الإقامة" }, MEDICAL: { en: "Medical", ar: "الفحص الطبي" }, GATE_PASS: { en: "Gate pass", ar: "تصريح البوابة" }, CERT: { en: "Certificate", ar: "شهادة" } } as Record<string, { en: string; ar: string }>;
const COLS = [
  { k: "OPEN", en: "To do", ar: "قيد الانتظار" },
  { k: "SUBMITTED", en: "Submitted (Qiwa / Muqeem / training centre)", ar: "مقدَّم (قوى / مقيم / مركز التدريب)" },
  { k: "DONE", en: "Done", ar: "منجز" },
];

export default async function Training({ searchParams }: { searchParams: Promise<{ trade?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  if (isClient(s)) redirect("/workforce");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const canEdit = ["ADMIN", "RGS_MANAGER", "HR"].includes(s.user.role);
  const now = Date.now();

  const workers = await prisma.worker.findMany({ include: { certifications: true }, orderBy: { empNo: "asc" } });
  const tasks = await prisma.renewalTask.findMany({ include: { worker: true }, orderBy: { dueAt: "asc" } });

  // ---- matrix: per trade × certificate, how many hold a valid one of those who need it ----
  const trades = Object.keys(TRADE_REQ).filter((t) => workers.some((w) => w.trade === t));
  const cell = (trade: string, cert: string) => {
    const ws = workers.filter((w) => w.trade === trade);
    if (!TRADE_REQ[trade].includes(cert)) return { need: 0, have: ws.filter((w) => holds(w.certifications, cert, now)).length, total: ws.length };
    return { need: ws.length, have: ws.filter((w) => holds(w.certifications, cert, now)).length, total: ws.length };
  };
  const gaps = workers.flatMap((w) =>
    (TRADE_REQ[w.trade] ?? []).filter((c) => !holds(w.certifications, c, now)).map((c) => {
      const lapsed = w.certifications.filter((x) => x.type === c).sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0];
      return { w, cert: c, lapsed };
    }),
  );
  const expiring = workers.flatMap((w) => w.certifications.filter((c) => c.expiresAt.getTime() > now && c.expiresAt.getTime() < now + 30 * DAY).map((c) => ({ w, c })));
  const required = workers.reduce((a, w) => a + (TRADE_REQ[w.trade]?.length ?? 0), 0);
  const compliance = required ? 1 - gaps.length / required : 1;
  const gapByCert = MATRIX_CERTS.map((c) => ({ c, n: gaps.filter((g) => g.cert === c).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const openTask = new Set(tasks.filter((t) => t.status !== "DONE").map((t) => `${t.workerId}:${t.certType}`));

  // ---- Nitaqat ----
  const active = workers.filter((w) => w.rotation !== "OFF_ROTATION");
  const saudi = active.filter((w) => w.saudi).length;
  const nq = nitaqat(saudi, active.length);
  const maxPct = 0.5;

  // ---- renewals ----
  const due30 = tasks.filter((t) => t.status !== "DONE" && t.dueAt.getTime() < now + 30 * DAY);
  const cost = tasks.filter((t) => t.status !== "DONE").reduce((a, t) => a + t.costSar, 0);
  const away = workers.filter((w) => w.rotation !== "ON");

  const shownGaps = gaps.filter((g) => !sp.trade || g.w.trade === sp.trade).slice(0, 25);

  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Training, renewals & Saudization", "التدريب والتجديدات والتوطين")}
        sub={L("Required competencies by trade, documents to renew before they block a gate or a crew, and the Nitaqat position. Rules only: nothing here is decided by AI.", "الكفاءات المطلوبة لكل مهنة، والمستندات الواجب تجديدها قبل أن توقف دخول البوابة أو الطاقم، ووضع نطاقات. قواعد ثابتة فقط: لا يقرر الذكاء الاصطناعي شيئاً هنا.")}
        actions={
          <>
            <Btn variant="secondary" href="/api/export/training"><Download size={15} /> {L("Training matrix CSV", "مصفوفة التدريب CSV")}</Btn>
            {canEdit && <Btn variant="secondary" href="/api/export/wps"><Download size={15} /> {L("WPS payroll file", "ملف حماية الأجور")}</Btn>}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label={L("Workforce", "القوى العاملة")} value={String(workers.length)} sub={`${away.length} ${L("on leave / off rotation", "في إجازة / خارج المناوبة")}`} />
        <Kpi label={L("Matrix compliance", "الالتزام بالمصفوفة")} value={`${Math.round(compliance * 100)}%`} sub={`${gaps.length} ${L("gaps", "نقص")}`} tone={compliance >= 0.95 ? "good" : compliance >= 0.85 ? "warn" : "bad"} />
        <Kpi label={L("Certificates expiring ≤ 30 days", "شهادات تنتهي خلال 30 يوماً")} value={String(expiring.length)} tone={expiring.length ? "warn" : "good"} />
        <Kpi label={L("Renewals due ≤ 30 days", "تجديدات مستحقة خلال 30 يوماً")} value={String(due30.length)} sub={`${sar(cost)} ${L("open cost", "تكلفة مفتوحة")}`} tone={due30.length ? "warn" : "good"} />
        <Kpi label={L("Nitaqat band", "نطاق نطاقات")} value={ar ? nq.band.ar : nq.band.en} sub={`${(nq.pct * 100).toFixed(1)}% ${L("Saudi", "سعودي")}`} tone={nq.band.band === "Red" ? "bad" : nq.band.band === "Low green" ? "warn" : "good"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={L("Saudization (Nitaqat)", "التوطين (نطاقات)")} className="lg:col-span-1">
          <p className="text-sm text-muted">
            {saudi} {L("Saudi of", "سعودي من")} {active.length} {L("active workers", "عامل نشط")} = <b className="text-ink">{(nq.pct * 100).toFixed(1)}%</b>
          </p>
          <div className="relative mt-4 h-4 w-full overflow-hidden rounded-full" aria-hidden>
            {NITAQAT_BANDS.map((b, i) => {
              const end = NITAQAT_BANDS[i + 1]?.min ?? maxPct;
              return <span key={b.band} className="absolute inset-y-0" style={{ insetInlineStart: `${(b.min / maxPct) * 100}%`, width: `calc(${((end - b.min) / maxPct) * 100}% - 2px)`, background: b.color }} />;
            })}
          </div>
          <div className="relative h-6" aria-hidden>
            <span className="absolute top-0 -translate-x-1/2 text-xs font-semibold text-ink rtl:translate-x-1/2" style={{ insetInlineStart: `${Math.min(100, (nq.pct / maxPct) * 100)}%` }}>▲ {L("now", "الآن")}</span>
          </div>
          <ul className="mt-1 space-y-1 text-sm">
            {NITAQAT_BANDS.map((b) => (
              <li key={b.band} className="flex items-center justify-between">
                <span className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />{ar ? b.ar : b.en}</span>
                <span className="tabular-nums text-muted">≥ {Math.round(b.min * 100)}%</span>
              </li>
            ))}
          </ul>
          {nq.next && (
            <p className="mt-3 rounded-md bg-surface p-2 text-sm">
              {L("To reach", "للوصول إلى")} <b>{ar ? nq.next.ar : nq.next.en}</b>: +{nq.needForNext} {L("Saudi hires at today's headcount.", "توظيف سعودي بعدد العمالة الحالي.")}
            </p>
          )}
          <p className="mt-2 text-xs text-muted">{L("Illustrative bands for a large construction-services entity. Actual bands come from Qiwa for the activity code and size.", "نطاقات توضيحية لمنشأة خدمات إنشائية كبيرة. النطاقات الفعلية من منصة قوى حسب النشاط والحجم.")}</p>
        </Card>

        <Card title={L("Gaps by certificate", "النقص حسب الشهادة")} className="lg:col-span-2">
          {gapByCert.length ? (
            <Bars rows={gapByCert.map((g) => ({ label: ar ? certAr(g.c) : certEn(g.c), values: [g.n] }))} unit={L(" workers", " عامل")} colors={[STATUS.serious]} tableLabel={L("View as table", "عرض كجدول")} />
          ) : (
            <p className="text-sm text-muted">{L("No gaps.", "لا يوجد نقص.")}</p>
          )}
        </Card>
      </div>

      <Card title={L("Training matrix: valid holders / required", "مصفوفة التدريب: الحاملون الساريون / المطلوب")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-line text-start text-xs text-muted">
                <th className="px-2 py-2 text-start">{L("Trade", "المهنة")}</th>
                {MATRIX_CERTS.map((c) => <th key={c} className="px-2 py-2 text-center font-medium">{ar ? certAr(c) : certEn(c)}</th>)}
              </tr>
            </thead>
            <tbody>
              {trades.map((tr) => (
                <tr key={tr} className="border-b border-line/60">
                  <td className="px-2 py-2">
                    <Link href={`?trade=${tr}#gaps`} className="font-medium text-brand hover:underline">{ar ? TRADE_LABEL[tr].ar : TRADE_LABEL[tr].en}</Link>
                    <div className="text-xs text-muted">{workers.filter((w) => w.trade === tr).length} {L("workers", "عامل")}</div>
                  </td>
                  {MATRIX_CERTS.map((c) => {
                    const x = cell(tr, c);
                    if (!x.need) return <td key={c} className="px-2 py-2 text-center text-xs text-muted/60">{x.have ? x.have : none(s.lang)}</td>;
                    const full = x.have >= x.need;
                    const pct = x.have / x.need;
                    return (
                      <td key={c} className="px-2 py-2 text-center">
                        <span className={`inline-flex min-w-14 items-center whitespace-nowrap justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold tabular-nums ${full ? "bg-tgreen/15 text-tgreen" : pct >= 0.85 ? "bg-tyellow/25 text-ink" : "bg-tred/15 text-tred"}`}>
                          {full ? "✓" : "!"} {x.have}/{x.need}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">{L("Coloured cells are required for that trade. ✓ all valid, ! some missing or expired. Grey numbers are optional holders. Higher scaffolder levels count for lower ones.", "الخلايا الملونة مطلوبة لتلك المهنة. ✓ الكل ساري, ! بعضها ناقص أو منتهٍ. الأرقام الرمادية حاملون اختياريون. المستويات الأعلى للسقالات تغطي الأدنى.")}</p>
      </Card>

      <div id="gaps">
        <Card title={`${L("Workers with gaps", "عمال لديهم نقص")}${sp.trade ? `: ${ar ? TRADE_LABEL[sp.trade]?.ar : TRADE_LABEL[sp.trade]?.en}` : ""}`} actions={sp.trade ? <Link href="/workforce/training#gaps" className="text-sm text-brand">{L("All trades", "كل المهن")}</Link> : undefined}>
          <Table head={[L("Worker", "العامل"), L("Trade", "المهنة"), L("Missing", "الناقص"), L("Status", "الحالة"), ""]}>
            {shownGaps.map((g) => (
              <tr key={`${g.w.id}-${g.cert}`} className="border-t border-line">
                <Td><Link href={`/workforce/${g.w.id}`} className="font-medium text-brand hover:underline">{ar ? g.w.nameAr : g.w.name}</Link><div className="text-xs text-muted">{g.w.empNo}</div></Td>
                <Td>{ar ? TRADE_LABEL[g.w.trade]?.ar : TRADE_LABEL[g.w.trade]?.en}</Td>
                <Td>{ar ? certAr(g.cert) : certEn(g.cert)}</Td>
                <Td>{g.lapsed ? <Pill tone="bad">{L("Expired", "منتهية")} {fmtDate(g.lapsed.expiresAt, s.lang)}</Pill> : <Pill tone="warn">{L("Never held", "لم تُحصّل")}</Pill>}</Td>
                <Td>
                  {openTask.has(`${g.w.id}:${g.cert}`) ? (
                    <span className="text-xs text-muted">{L("Renewal open", "تجديد مفتوح")}</span>
                  ) : canEdit ? (
                    <form action={openCertRenewal.bind(null, g.w.id, g.cert)}><Btn variant="secondary">{L("Book training", "حجز تدريب")}</Btn></form>
                  ) : null}
                </Td>
              </tr>
            ))}
          </Table>
          {gaps.length > shownGaps.length && <p className="mt-2 text-xs text-muted">{L(`Showing ${shownGaps.length}: download the CSV for all.`, `عرض ${shownGaps.length}: نزّل ملف CSV للكل.`)}</p>}
        </Card>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-semibold">{L("Renewals board", "لوحة التجديدات")}</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {COLS.map((col) => {
            const list = tasks.filter((t) => t.status === col.k).slice(0, col.k === "DONE" ? 8 : 40);
            return (
              <div key={col.k} className="rounded-xl border border-line bg-surface/60 p-3">
                <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                  <span>{ar ? col.ar : col.en}</span>
                  <span className="rounded-full bg-white px-2 text-xs text-muted">{tasks.filter((t) => t.status === col.k).length}</span>
                </div>
                <ul className="space-y-2">
                  {list.map((t) => {
                    const d = Math.round((t.dueAt.getTime() - now) / DAY);
                    return (
                      <li key={t.id} className="rounded-lg border border-line bg-white p-2.5 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-medium">{ar ? t.worker.nameAr : t.worker.name}</div>
                            <div className="text-xs text-muted">{ar ? KIND[t.kind]?.ar : KIND[t.kind]?.en}{t.certType ? `, ${ar ? certAr(t.certType) : certEn(t.certType)}` : ""}, {sar(t.costSar)}</div>
                          </div>
                          {col.k !== "DONE" && <Pill tone={d < 0 ? "bad" : d < 14 ? "warn" : "neutral"}>{d < 0 ? L(`${-d}d overdue`, `متأخر ${-d} يوم`) : L(`due in ${d}d`, `خلال ${d} يوم`)}</Pill>}
                        </div>
                        {t.note && <p className="mt-1 text-xs text-muted">{t.note}</p>}
                        {canEdit && col.k !== "DONE" && (
                          <form action={advanceRenewal.bind(null, t.id)} className="mt-2">
                            <Btn variant={col.k === "OPEN" ? "secondary" : "primary"} className="w-full">{col.k === "OPEN" ? L("Mark submitted", "تحديد كمقدَّم") : L("Renewed: update record", "تم التجديد: تحديث السجل")}</Btn>
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted">{L("Closing a task extends the iqama, medical, gate pass or certificate on the worker record, so the crew eligibility check and the gate readers accept them straight away.", "إغلاق المهمة يمدّد الإقامة أو الفحص الطبي أو تصريح البوابة أو الشهادة في سجل العامل، فيقبله فحص أهلية الطاقم وقارئات البوابات فوراً.")}</p>
      </section>

      <Card title={L("Rotation & leave", "المناوبة والإجازات")}>
        <Table head={[L("Worker", "العامل"), L("Status", "الحالة"), L("Back on", "العودة في"), canEdit ? L("Change", "تغيير") : ""]}>
          {away.concat(canEdit ? workers.filter((w) => w.rotation === "ON").slice(0, 3) : []).map((w) => (
            <tr key={w.id} className="border-t border-line">
              <Td><Link href={`/workforce/${w.id}`} className="font-medium text-brand hover:underline">{ar ? w.nameAr : w.name}</Link><div className="text-xs text-muted">{w.empNo}</div></Td>
              <Td><Pill tone={w.rotation === "ON" ? "good" : w.rotation === "LEAVE" ? "info" : "neutral"}>{w.rotation === "ON" ? L("On rotation", "في المناوبة") : w.rotation === "LEAVE" ? L("On leave", "في إجازة") : L("Off rotation", "خارج المناوبة")}</Pill></Td>
              <Td>{fmtDate(w.rotationUntil, s.lang)}</Td>
              <Td>
                {canEdit && (
                  <form action={setRotation.bind(null, w.id)} className="flex flex-wrap items-center gap-2">
                    <select name="rotation" defaultValue={w.rotation} className="rounded-md border border-line bg-white px-2 py-1 text-sm" aria-label={L("Rotation", "المناوبة")}>
                      <option value="ON">{L("On rotation", "في المناوبة")}</option>
                      <option value="LEAVE">{L("On leave", "في إجازة")}</option>
                      <option value="OFF_ROTATION">{L("Off rotation", "خارج المناوبة")}</option>
                    </select>
                    <input type="date" name="until" defaultValue={w.rotationUntil ? w.rotationUntil.toISOString().slice(0, 10) : ""} className="rounded-md border border-line bg-white px-2 py-1 text-sm" aria-label={L("Until", "حتى")} />
                    <Btn variant="secondary">{L("Save", "حفظ")}</Btn>
                  </form>
                )}
              </Td>
            </tr>
          ))}
        </Table>
        <p className="mt-2 text-xs text-muted">{L("Workers on leave are refused at every reader and dropped from crew suggestions until they are back on rotation.", "العامل في الإجازة يُرفض عند كل قارئ ويُستبعد من اقتراحات الطاقم حتى يعود للمناوبة.")}</p>
      </Card>
    </div>
  );
}
