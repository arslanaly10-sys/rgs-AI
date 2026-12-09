import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { PrintButton } from "./PrintButton";
import { none } from "@/lib/i18n";

const COLORS: Record<string, string> = { GREEN: "#1f9d55", YELLOW: "#e0a800", RED: "#d63b3b", NONE: "#9aa5b1" };
const WORDS: Record<string, [string, string]> = { GREEN: ["SAFE FOR USE", "آمنة للاستخدام"], YELLOW: ["RESTRICTED USE", "استخدام مقيد"], RED: ["DO NOT USE", "ممنوع الاستخدام"], NONE: ["NOT TAGGED", "بدون بطاقة"] };

export default async function PrintTag({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSession();
  const sc = await prisma.scaffold.findUnique({ where: { id }, include: { site: true, inspections: { orderBy: { signedAt: "desc" }, take: 1 } } });
  if (!sc) notFound();
  const qr = await QRCode.toDataURL(`rgs-portal://t/${sc.tagNo}`, { margin: 1, width: 300 });
  const c = COLORS[sc.tagColor];
  return (
    <div className="grid min-h-screen place-items-center bg-white p-6">
      <div className="w-[340px] overflow-hidden rounded-2xl border-4" style={{ borderColor: c }}>
        <div className="px-5 py-4 text-center text-white" style={{ background: c }}>
          <div className="text-2xl font-extrabold tracking-wide">{WORDS[sc.tagColor][0]}</div>
          <div className="text-xl font-bold" dir="rtl">{WORDS[sc.tagColor][1]}</div>
        </div>
        <div className="space-y-3 p-5 text-center">
          <img src={qr} alt="QR" className="mx-auto h-48 w-48" />
          <div className="font-mono text-lg font-bold">{sc.tagNo}</div>
          <div className="text-sm">{sc.location}</div>
          <div className="grid grid-cols-2 gap-2 text-left text-xs">
            <div><div className="text-gray-500">Inspected</div><div className="font-semibold">{sc.tagIssuedAt?.toLocaleDateString("en-GB") ?? "None"}</div></div>
            <div><div className="text-gray-500">Valid until</div><div className="font-semibold">{sc.tagExpiresAt?.toLocaleDateString("en-GB") ?? "None"}</div></div>
            <div><div className="text-gray-500">Load class</div><div className="font-semibold">{sc.loadClass}</div></div>
            <div><div className="text-gray-500">Form</div><div className="font-semibold">{sc.inspections[0]?.form ?? "None"}</div></div>
          </div>
          {sc.inspections[0]?.notes && <div className="rounded bg-yellow-50 p-2 text-xs">{sc.inspections[0].notes}</div>}
          <div className="text-[11px] text-gray-400">Scan for the live record, Demo tag: not an official Aramco tag</div>
        </div>
      </div>
      <PrintButton />
    </div>
  );
}
