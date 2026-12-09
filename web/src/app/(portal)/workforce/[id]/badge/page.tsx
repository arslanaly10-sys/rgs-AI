import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Nfc } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Btn, PageHeader, fmtDate } from "@/components/ui";
import { PrintButton } from "@/app/tag/[id]/PrintButton";
import { code128Svg } from "@/lib/code128";
import { TRADE_LABEL } from "@/lib/training";
import { certEn } from "@/lib/eligibility";
import { none } from "@/lib/i18n";

/** CR80 ID badge (85.6 × 54 mm): RFID inlay UID, Code 128 employee number and a QR payload. */
export default async function Badge({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  if (isClient(s)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const w = await prisma.worker.findUnique({ where: { id }, include: { certifications: true } });
  if (!w) notFound();
  const qr = await QRCode.toString(`rgs-badge://w/${w.empNo}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  const bar = code128Svg(w.empNo, 40, 2);
  const valid = w.certifications.filter((c) => c.expiresAt.getTime() > Date.now()).map((c) => c.type);
  const sites = await prisma.site.findMany({ where: { id: { in: w.inductionSites } } });
  const initials = w.name.split(" ").map((x) => x[0]).slice(0, 2).join("");
  const uid = (w.rfidUid ?? "").match(/.{1,2}/g)?.join(":") ?? none(s.lang);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={L("Worker ID badge", "بطاقة هوية العامل")} sub={L("Prints on a CR80 PVC card with a 13.56 MHz RFID inlay. The barcode and QR carry only the employee number: no personal data.", "تُطبع على بطاقة PVC بمقاس CR80 مع شريحة RFID بتردد 13.56 ميغاهرتز. يحمل الباركود وQR رقم الموظف فقط دون بيانات شخصية.")}
        actions={<><PrintButton className="" label={L("Print badge", "طباعة البطاقة")} /><Btn href={`/workforce/${w.id}`} variant="secondary">{L("Back", "رجوع")}</Btn></>} />
      <div className="flex flex-wrap justify-center gap-6 print:gap-2">
        {/* front */}
        <div className="relative h-[54mm] w-[85.6mm] overflow-hidden rounded-[3mm] bg-white shadow-lg ring-1 ring-line print:shadow-none">
          <div className="flex h-[11mm] items-center justify-between bg-brand px-[3mm] text-white">
            <div className="flex items-center gap-[1.5mm]"><div className="grid h-[6mm] w-[6mm] place-items-center rounded-sm bg-accent text-[2.4mm] font-bold">RGS</div><div className="text-[2.6mm] font-semibold leading-tight">Resa Gulf Scaffolding<div className="text-[2mm] font-normal opacity-80">ريسا الخليج للسقالات</div></div></div>
            <Nfc className="h-[5mm] w-[5mm] opacity-80" />
          </div>
          <div className="flex gap-[3mm] p-[3mm]">
            <div className="grid h-[26mm] w-[21mm] shrink-0 place-items-center rounded-sm bg-slate-200 text-[8mm] font-bold text-muted">{initials}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[3.6mm] font-bold leading-tight">{w.name}</div>
              <div className="truncate text-[3mm] leading-tight" dir="rtl">{w.nameAr}</div>
              <div className="mt-[1mm] text-[2.6mm] text-muted">{TRADE_LABEL[w.trade]?.en ?? w.trade}</div>
              <div className="mt-[1mm] font-mono text-[3.2mm] font-semibold">{w.empNo}</div>
              <div className="mt-[1mm] text-[2.2mm] text-muted">{L("Gate pass", "تصريح البوابة")}: {w.gatePassNo ?? none(s.lang)} {w.gatePassExpiry && `(${fmtDate(w.gatePassExpiry)})`}</div>
            </div>
            <div className="h-[18mm] w-[18mm] shrink-0 [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          </div>
          <div className="absolute inset-x-[3mm] bottom-[2mm] h-[8mm] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: bar }} />
        </div>
        {/* back */}
        <div className="relative h-[54mm] w-[85.6mm] overflow-hidden rounded-[3mm] bg-white p-[3mm] text-[2.4mm] shadow-lg ring-1 ring-line print:shadow-none">
          <div className="font-semibold">{L("Valid competencies", "الكفاءات السارية")}</div>
          <div className="mt-[1mm] flex flex-wrap gap-[1mm]">{valid.map((c) => <span key={c} className="rounded-sm bg-slate-100 px-[1.2mm] py-[0.4mm]">{certEn(c)}</span>)}</div>
          <div className="mt-[2mm] font-semibold">{L("Inducted sites", "المواقع المعرّف بها")}</div>
          <div>{sites.map((x) => x.code).join(", ") || none(s.lang)}</div>
          <div className="mt-[2mm] text-muted">{L("Live status is checked at every reader: this card alone does not grant entry.", "تُفحص الحالة الفعلية عند كل قارئ: البطاقة وحدها لا تمنح الدخول.")}</div>
          <div className="absolute inset-x-[3mm] bottom-[3mm] flex items-end justify-between">
            <div><div className="text-muted">RFID UID (ISO 14443A)</div><div className="font-mono text-[2.8mm]">{uid}</div></div>
            <div className="text-end text-muted">{L("If found, return to RGS", "عند العثور عليها تُعاد إلى RGS")}<div>+966 13 000 0000 (demo)</div></div>
          </div>
        </div>
      </div>
      <p className="no-print mt-6 text-center text-xs text-muted">{L("The UID is read from the card's chip by the reader. Lost cards are blocked in the portal and any later read raises an alert.", "يقرأ القارئ رقم الشريحة. تُحظر البطاقات المفقودة في البوابة وأي قراءة لاحقة تطلق تنبيهًا.")}</p>
    </div>
  );
}
