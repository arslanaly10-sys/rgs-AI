import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, sar } from "@/components/ui";
import { LiveMeter } from "@/components/LiveMeter";
import { label, none } from "@/lib/i18n";
import { accrued, burnPerDay, hireDays, tpiState } from "@/lib/rental";
import { requestOffHire, setEquipmentStatus } from "@/app/actions/equipment";

const KIND: Record<string, [string, string]> = {
  MEWP_BOOM: ["Boom lift (MEWP)", "رافعة ذراع"], MEWP_SCISSOR: ["Scissor lift (MEWP)", "رافعة مقصية"], HOIST: ["Material / personnel hoist", "رافعة مواد وأفراد"],
  MAST_CLIMBER: ["Mast-climbing work platform", "منصة عمل متسلقة"], GONDOLA: ["Suspended gondola", "منصة معلقة"], CRANE: ["Mobile crane", "رافعة متنقلة"], ROPE_ACCESS_KIT: ["Rope-access kit", "عدة الوصول بالحبال"],
};
const TONE: Record<string, "good" | "warn" | "bad" | "neutral" | "info"> = { ON_HIRE: "good", STANDBY: "warn", BREAKDOWN: "bad", OFF_HIRE: "neutral", IN_YARD: "info" };

export default async function Equipment() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const sites = await visibleSiteIds(s);
  const items = await prisma.equipment.findMany({ where: client ? { siteId: { in: sites }, chargeable: true } : {}, include: { site: true }, orderBy: [{ status: "asc" }, { id: "asc" }] });
  const live = items.filter((e) => ["ON_HIRE", "STANDBY", "BREAKDOWN"].includes(e.status));
  const burn = live.reduce((a, e) => a + (e.chargeable || !client ? burnPerDay(e) : 0), 0);
  const total = items.reduce((a, e) => a + accrued(e), 0);
  const tpiBad = items.filter((e) => e.status !== "IN_YARD" && tpiState(e.tpiExpiry) !== "OK");
  const idle = live.filter((e) => e.status !== "ON_HIRE");
  const canRgs = !client && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "STOREKEEPER"].includes(s.user.role);
  const canAsk = client && !["owner_viewer", "viewer"].includes(s.user.clientRole ?? "");
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Access equipment & rental meter", "معدات الوصول وعداد الإيجار")}
        sub={L(
          "Every MEWP, hoist, mast climber and gondola on your sites, with its third-party inspection, its operator and a live hire meter. Breakdown days are never charged; standby is charged at half rate. Ask for an off-hire in one click: the meter stops the same day.",
          "كل رافعة ومنصة على مواقعكم مع شهادة الفحص والمشغل وعداد إيجار مباشر. أيام الأعطال لا تُحتسب والانتظار بنصف السعر. اطلبوا إنهاء الإيجار بنقرة واحدة.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("On your sites now", "على مواقعكم الآن")} value={String(live.length)} sub={`${idle.length} ${L("standby / breakdown", "انتظار / عطل")}`} tone={idle.length ? "warn" : "good"} />
        <Kpi label={L("Burn rate", "معدل التكلفة")} value={`${sar(burn)}/${L("day", "يوم")}`} />
        <Kpi label={L("Accrued this hire period", "المتراكم في فترة الإيجار")} value={sar(total)} />
        <Kpi label={L("Inspection certificates", "شهادات الفحص")} value={tpiBad.length ? `${tpiBad.length} ${L("need action", "تحتاج إجراء")}` : L("All valid", "كلها سارية")} tone={tpiBad.some((e) => tpiState(e.tpiExpiry) === "EXPIRED") ? "bad" : tpiBad.length ? "warn" : "good"} />
      </div>
      {idle.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
          <b>{L("Rental meter agent", "وكيل عداد الإيجار")}:</b>{" "}
          {idle.map((e) => `${e.make} ${L(e.status === "BREAKDOWN" ? "is broken down (not charged)" : "is on standby at half rate", e.status === "BREAKDOWN" ? "معطلة (لا تحتسب)" : "في الانتظار بنصف السعر")}`).join("; ")}.{" "}
          {L("Off-hiring standby items would save", "إنهاء إيجار المعدات المنتظرة يوفر")} {sar(idle.reduce((a, e) => a + burnPerDay(e), 0))}/{L("day", "يوم")}.
        </div>
      )}
      <Card>
        <Table head={[L("Item", "المعدة"), L("Site", "الموقع"), L("Status", "الحالة"), L("Inspection (TPI)", "الفحص"), L("Operator", "المشغل"), L("Hire", "الإيجار"), L("Accrued", "المتراكم"), ""]}>
          {items.map((e) => {
            const tpi = tpiState(e.tpiExpiry);
            const days = hireDays(e);
            return (
              <tr key={e.id} className="border-t border-line">
                <Td><div className="font-medium">{e.make}</div><div className="text-xs text-muted">{(KIND[e.kind] ?? [e.kind, e.kind])[ar ? 1 : 0]}, <span className="font-mono">{e.regNo}</span></div><div className="text-[11px] text-muted">{e.owned ? L("RGS fleet", "أسطول RGS") : e.supplier}{!e.chargeable && `, ${L("not recharged", "غير محمّل على العميل")}`}</div></Td>
                <Td className="text-xs">{e.site?.code ?? L("RGS yard", "ساحة RGS")}</Td>
                <Td><Pill tone={TONE[e.status] ?? "neutral"}>{label(e.status, s.lang)}</Pill>{e.status === "ON_HIRE" && e.hoursToday > 0 && <div className="text-[11px] text-muted">{e.hoursToday} h {L("today", "اليوم")}</div>}</Td>
                <Td className="text-xs"><span className="font-mono">{e.tpiNo}</span><div className={tpi === "EXPIRED" ? "font-semibold text-tred" : tpi === "DUE" ? "text-amber-700" : "text-muted"}>{tpi === "EXPIRED" ? L("EXPIRED: do not use", "منتهية: يمنع الاستخدام") : `${L("valid to", "سارية حتى")} ${fmtDate(e.tpiExpiry, s.lang)}`}</div></Td>
                <Td className="text-xs">{e.operator || none(s.lang)}</Td>
                <Td className="text-xs tabular-nums">{e.onHireFrom ? <>{days.toFixed(1)} {L("days", "يوم")} × {sar(e.dayRateSar)}<div className="text-muted">{L("from", "من")} {fmtDate(e.onHireFrom, s.lang)}{e.offHireAt && ` ${L("to", "إلى")} ${fmtDate(e.offHireAt, s.lang)}`}</div></> : none(s.lang)}</Td>
                <Td className="text-end text-sm">{e.onHireFrom ? <LiveMeter base={accrued(e)} perDay={burnPerDay(e)} label={L("accrued hire", "الإيجار المتراكم")} /> : none(s.lang)}</Td>
                <Td>
                  {canRgs && (
                    <form action={setEquipmentStatus.bind(null, e.id)} className="flex gap-1">
                      <select name="status" defaultValue="" className="rounded border border-line px-1 py-1 text-xs" aria-label={L("New status", "حالة جديدة")}>
                        <option value="" disabled>{L("Set…", "تعيين…")}</option>
                        {["ON_HIRE", "STANDBY", "BREAKDOWN", "OFF_HIRE", "IN_YARD"].filter((x) => x !== e.status).map((x) => <option key={x} value={x}>{label(x, s.lang)}</option>)}
                      </select>
                      <Btn variant="secondary" className="!px-2 !py-1 text-xs">{L("Save", "حفظ")}</Btn>
                    </form>
                  )}
                  {canAsk && ["ON_HIRE", "STANDBY", "BREAKDOWN"].includes(e.status) && (
                    <form action={requestOffHire.bind(null, e.id)} className="flex gap-1">
                      <input name="reason" placeholder={L("Reason (optional)", "السبب (اختياري)")} className="w-28 rounded border border-line px-1 py-1 text-xs" />
                      <Btn variant="secondary" className="!px-2 !py-1 text-xs">{L("Request off-hire", "طلب إنهاء الإيجار")}</Btn>
                    </form>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <p className="text-xs text-muted">{L("Supplier names marked (sample) are illustrative. Day rates are demo values.", "أسماء الموردين توضيحية وأسعار اليوم تجريبية.")}</p>
    </div>
  );
}
