import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { TagScanner } from "./TagScanner";

export default async function Scan({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const restricted = s.tier === "RESTRICTED";
  const pick = async (where: object) => prisma.assetTag.findFirst({ where: { siteId: { in: siteIds }, ...where }, orderBy: { tagNo: "asc" } });
  const green = (await prisma.scaffold.findMany({ where: { siteId: { in: siteIds }, tagColor: "GREEN" }, select: { id: true } })).map((x) => x.id);
  const [scf, ins, hold, pfp, wpf, lost] = await Promise.all([
    pick({ service: "SCAFFOLDING", status: "ACTIVE", scaffoldId: { in: green } }),
    pick({ service: "INSULATION", status: "ACTIVE" }),
    pick({ status: "QA_HOLD" }),
    pick({ service: "FIREPROOFING" }),
    pick({ service: "WATERPROOFING" }),
    pick({ status: "LOST" }),
  ]);
  const demos: { label: string; raw: string; method: string; note: string }[] = [];
  if (scf) demos.push({ label: scf.tagNo, raw: scf.epc, method: "RFID", note: L("UHF RFID on-metal tag on a scaffold standard — green tag", "بطاقة RFID على قائم السقالة — بطاقة خضراء") });
  if (ins) demos.push({ label: ins.tagNo, raw: ins.tagNo, method: "BARCODE", note: L("Laser barcode on an insulation cladding band", "باركود ليزر على شريط كسوة العزل") });
  if (hold) demos.push({ label: hold.tagNo, raw: hold.epc, method: "NFC", note: L("NFC tap on an item under QA hold", "لمس NFC لبند موقوف للجودة") });
  if (pfp) demos.push({ label: pfp.tagNo, raw: `rgs-portal://t/${pfp.tagNo}`, method: "QR", note: L("QR on a fireproofed column (camera — not in restricted areas)", "QR على عمود محمي من الحريق (كاميرا — ليس في المقيدة)") });
  if (wpf) demos.push({ label: wpf.tagNo, raw: `TAG NO ${wpf.tagNo.replaceAll("-", " ")} — DO NOT REMOVE`, method: "OCR", note: L("Printed number read by OCR from a faded roof tag", "رقم مطبوع مقروء بالتعرف الضوئي من بطاقة سطح باهتة") });
  if (lost) demos.push({ label: lost.tagNo, raw: lost.epc, method: "RFID", note: L("Tag reported lost → blocked + alert", "بطاقة مفقودة ← حظر وتنبيه") });
  demos.push({ label: L("Foreign tag", "بطاقة غريبة"), raw: "E28011700000020A9F3C11B0", method: "RFID", note: L("EPC not registered to RGS → logged + alert", "رمز غير مسجل ← تسجيل وتنبيه") });
  return (
    <div className="space-y-5">
      <PageHeader
        title={L("Scan a tag", "مسح بطاقة")}
        sub={L("One tag number, four ways to read it: on-metal UHF RFID (and NFC), laser Code 128, QR, and the printed number by OCR. Works for scaffolds, insulation, fireproofing and waterproofing items.", "رقم واحد بأربع طرق قراءة: RFID (و NFC)، باركود ليزر، QR، والرقم المطبوع بالتعرف الضوئي. للسقالات والعزل والحماية من الحريق والعزل المائي.")}
      />
      <TagScanner lang={s.lang} restricted={restricted} demos={demos} initial={sp.t} />
    </div>
  );
}
