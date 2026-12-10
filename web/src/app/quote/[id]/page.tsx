import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { CONDITIONS, KINDS, priceEstimate, type Condition, type EstLine } from "@/lib/estimate";
import { PrintButton } from "@/app/tag/[id]/PrintButton";

export const dynamic = "force-dynamic";

/** The priced quote as the client receives it: line prices with overhead, risk and margin spread over the lines,
 *  no cost build-up. RGS management only (the client gets the printed or PDF copy). */
export default async function Quote({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) notFound();
  const { id } = await params;
  const e = await prisma.estimate.findUnique({ where: { id }, include: { opportunity: { select: { number: true } } } });
  if (!e) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const lines = e.lines as EstLine[];
  const p = priceEstimate(lines, { labourRate: e.labourRateSar, condition: e.condition as Condition, overheadPct: e.overheadPct, riskPct: e.riskPct, marginPct: e.marginPct });
  const k = p.direct > 0 ? p.price / p.direct : 1;
  const n = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const vat = p.price * 0.15;
  const date = (d: Date | null) => (d ? d.toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Riyadh" }) : "");
  const detail = (x: EstLine) => x.kind === "SCAFFOLD" ? `${x.l} × ${x.w} × ${x.h} m${(x.count ?? 1) > 1 ? ` × ${x.count}` : ""}, ${x.weeks} ${L("weeks standing", "أسابيع")}`
    : x.kind === "INS_PIPE" ? `${n(x.metres ?? 0)} m, ${x.nps}" ${L("pipe", "أنبوب")}, ${x.thk} mm` : x.kind === "EQUIPMENT" ? `${x.system}` : "";

  return (
    <div dir={ar ? "rtl" : "ltr"} className="mx-auto max-w-[210mm] bg-white p-8 text-[12px] text-black print:p-0">
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <div className="text-xl font-bold">RGS</div>
          <div className="text-[11px]">{L("Scaffolding, insulation, fireproofing and waterproofing", "السقالات والعزل والحماية من الحريق والعزل المائي")}</div>
          <div className="text-[11px]">{L("Al Khobar, Kingdom of Saudi Arabia", "الخبر، المملكة العربية السعودية")}</div>
        </div>
        <div className="text-end">
          <div className="text-lg font-semibold">{L("Quotation", "عرض سعر")}</div>
          <div className="font-mono">{e.number}</div>
          <div>{date(e.sentAt ?? e.createdAt)}</div>
          <div className="mt-2 print:hidden"><PrintButton label={L("Print or save as PDF", "طباعة أو حفظ PDF")} className="" /></div>
        </div>
      </div>

      <div className="my-4 grid grid-cols-2 gap-6">
        <div><div className="text-[11px] text-gray-600">{L("To", "إلى")}</div><div className="font-semibold">{e.client}</div>{e.location && <div>{e.location}</div>}</div>
        <div><div className="text-[11px] text-gray-600">{L("Scope", "النطاق")}</div><div className="font-semibold">{e.title}</div>{e.opportunity && <div>{L("Your reference", "مرجعكم")}: {e.opportunity.number}</div>}<div>{L("Site condition priced", "ظرف الموقع المسعّر")}: {CONDITIONS[e.condition as Condition]?.[ar ? "ar" : "en"]}</div></div>
      </div>

      <table className="w-full border-collapse">
        <thead><tr className="border-y border-black text-start">
          {["#", L("Description", "الوصف"), L("Quantity", "الكمية"), L("Unit", "الوحدة"), L("Rate SAR", "السعر ريال"), L("Amount SAR", "المبلغ ريال")].map((h, i) => <th key={i} className={`px-1 py-1.5 font-semibold ${i >= 2 ? "text-end" : "text-start"}`}>{h}</th>)}
        </tr></thead>
        <tbody>
          {lines.map((x, i) => {
            const c = p.costs[i], amt = c.total * k, qty = c.qty;
            return (
              <tr key={i} className="border-b border-gray-300 align-top">
                <td className="px-1 py-1.5">{i + 1}</td>
                <td className="px-1 py-1.5"><div className="font-medium">{x.desc || KINDS[x.kind][ar ? "ar" : "en"]}</div><div className="text-[11px] text-gray-600">{KINDS[x.kind][ar ? "ar" : "en"]}{detail(x) ? `, ${detail(x)}` : ""}</div></td>
                <td className="px-1 py-1.5 text-end tabular-nums">{n(qty)}</td>
                <td className="px-1 py-1.5 text-end">{c.unit}</td>
                <td className="px-1 py-1.5 text-end tabular-nums">{qty ? n(amt / qty, 2) : ""}</td>
                <td className="px-1 py-1.5 text-end tabular-nums">{n(amt)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="tabular-nums">
          <tr><td colSpan={5} className="px-1 pt-3 text-end">{L("Total excluding VAT", "الإجمالي قبل الضريبة")}</td><td className="px-1 pt-3 text-end font-semibold">{n(p.price)}</td></tr>
          <tr><td colSpan={5} className="px-1 text-end">{L("VAT 15%", "ضريبة القيمة المضافة 15%")}</td><td className="px-1 text-end">{n(vat)}</td></tr>
          <tr className="text-[14px]"><td colSpan={5} className="px-1 pt-1 text-end font-bold">{L("Total including VAT", "الإجمالي شامل الضريبة")}</td><td className="border-t border-black px-1 pt-1 text-end font-bold">{n(p.price + vat)}</td></tr>
        </tfoot>
      </table>

      <div className="mt-6 space-y-1 text-[11px]">
        <div className="font-semibold">{L("Terms", "الشروط")}</div>
        <ol className="list-decimal space-y-0.5 ps-5">
          <li>{L(`Valid for 30 days${e.validUntil ? `, until ${date(e.validUntil)}` : ""}.`, `صالح لمدة 30 يوماً${e.validUntil ? `، حتى ${date(e.validUntil)}` : ""}.`)}</li>
          <li>{L("Scaffold rates include erection, inspection and tagging every 7 days, and dismantling. Hire beyond the weeks shown is charged at the weekly hire rate.", "تشمل أسعار السقالات التركيب والفحص ووضع البطاقات كل 7 أيام والفك. يُحتسب الإيجار بعد الأسابيع المذكورة بسعر الإيجار الأسبوعي.")}</li>
          <li>{L("Monthly valuations against measured quantities, payment 60 days from certification.", "مستخلصات شهرية حسب الكميات المقاسة، والدفع خلال 60 يوماً من الاعتماد.")}</li>
          <li>{L("Excludes permits, gate passes and standby time caused by others; these are charged at day-work rates.", "لا يشمل التصاريح وتصاريح الدخول ووقت الانتظار الناتج عن الغير؛ تُحتسب بأسعار العمل اليومي.")}</li>
        </ol>
        <div className="pt-6">{L("For RGS", "عن RGS")}: {e.preparedBy}</div>
      </div>
    </div>
  );
}
