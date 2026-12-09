import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { code128Svg } from "@/lib/code128";
import { TAG_STATUS } from "@/lib/tags";
import { SERVICES } from "@/lib/services";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime } from "@/components/ui";
import { PrintButton } from "@/app/tag/[id]/PrintButton";
import { tagAction } from "@/app/actions/tags";
import { none } from "@/lib/i18n";

export default async function TagRecord({ params }: { params: Promise<{ tagNo: string }> }) {
  const { tagNo } = await params;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const t = await prisma.assetTag.findUnique({ where: { tagNo: decodeURIComponent(tagNo).toUpperCase() }, include: { site: { include: { contract: { include: { client: true } } } }, scans: { orderBy: { at: "desc" }, take: 40 } } });
  if (!t || !(await visibleSiteIds(s)).includes(t.siteId)) notFound();
  const svc = SERVICES[t.service];
  const zone = t.zoneId ? await prisma.zone.findUnique({ where: { id: t.zoneId } }) : null;
  const sc = t.scaffoldId ? await prisma.scaffold.findUnique({ where: { id: t.scaffoldId } }) : null;
  const pkg = t.packageId ? await prisma.workPackage.findUnique({ where: { id: t.packageId }, include: { tests: { orderBy: { seq: "asc" } } } }) : null;
  const ncrs = await prisma.ncr.findMany({ where: { ref: t.tagNo } });
  const punch = await prisma.punchItem.findMany({ where: { ref: t.tagNo } });
  const docs = await prisma.docRecord.findMany({ where: { ref: t.tagNo } });
  const qr = await QRCode.toString(`rgs-portal://t/${t.tagNo}`, { type: "svg", margin: 0, errorCorrectionLevel: "Q" });
  const bar = code128Svg(t.tagNo, 44, 2);
  const rgs = !isClient(s) && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);
  return (
    <div className="space-y-6">
      <PageHeader title={`${L("Tag", "بطاقة")} ${t.tagNo}`} sub={`${ar ? svc.ar : svc.en}, ${ar ? t.itemAr : t.item}, ${t.site.code}, ${t.site.contract.client.name}`}
        actions={<><PrintButton label={L("Print label", "طباعة الملصق")} className="" /><Btn variant="secondary" href={`/scan?t=${encodeURIComponent(`rgs-portal://t/${t.tagNo}`)}`}>{L("Simulate scan", "محاكاة المسح")}</Btn></>} />

      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        {/* 100 × 60 mm polyester/aluminium label, UV- and chemical-resistant; RFID inlay laminated behind */}
        <div className="print-area mx-auto w-[100mm] overflow-hidden rounded-lg border-2 border-ink bg-white text-ink shadow-sm" style={{ height: "60mm" }}>
          <div className="flex h-[9mm] items-center justify-between px-2 text-white" style={{ background: svc.color }}>
            <span className="text-[11px] font-bold">RGS, {svc.short}, {ar ? svc.ar : svc.en.toUpperCase()}</span>
            <span className="text-[9px]">RFID, NFC inside</span>
          </div>
          <div className="flex gap-2 p-2">
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[15px] font-bold leading-tight tracking-wide">{t.tagNo}</div>
              <div className="mt-0.5 line-clamp-2 text-[9px] leading-tight">{t.item}</div>
              <div className="line-clamp-1 text-[9px] leading-tight" dir="rtl">{t.itemAr}</div>
              <div className="mt-0.5 text-[8px] text-muted">{t.site.code}, {t.site.contract.client.name}, {fmtDate(t.installedAt, "en")}</div>
            </div>
            <div className="h-[22mm] w-[22mm] shrink-0 [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          </div>
          <div className="px-2 [&_svg]:h-[11mm] [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: bar }} />
          <div className="flex justify-between px-2 pt-0.5 font-mono text-[7px] text-muted"><span>EPC {t.epc}</span><span>{L("Do not remove, لا تُزل", "لا تُزل, Do not remove")}</span></div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card title={L("Status", "الحالة")}>
            <div className="flex flex-wrap items-center gap-2"><Pill tone={TAG_STATUS[t.status].tone}>{ar ? TAG_STATUS[t.status].ar : TAG_STATUS[t.status].en}</Pill>{zone && <Pill tone={zone.level === "GENERAL" ? "neutral" : "restricted"}>{zone.code}, {zone.level.toLowerCase()}</Pill>}</div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-muted">{L("Installed", "التركيب")}</dt><dd>{fmtDate(t.installedAt, s.lang)}</dd>
              <dt className="text-muted">{L("Last read", "آخر قراءة")}</dt><dd>{t.lastScanAt ? fmtDateTime(t.lastScanAt, s.lang) : none(s.lang)}</dd>
              <dt className="text-muted">{L("Specification", "المواصفة")}</dt><dd>{t.detail}</dd>
              <dt className="text-muted">RFID EPC</dt><dd className="break-all font-mono text-xs">{t.epc}</dd>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              {rgs && t.status !== "LOST" && <form action={tagAction.bind(null, t.id, "LOST")}><Btn variant="danger">{L("Report lost / damaged", "الإبلاغ عن فقد / تلف")}</Btn></form>}
              {rgs && t.status === "LOST" && <form action={tagAction.bind(null, t.id, "REPLACE")}><Btn>{L("Issue replacement tag", "إصدار بطاقة بديلة")}</Btn></form>}
              {isClient(s) && pkg && t.status === "ACTIVE" && pkg.status === "COMPLETED" && <form action={tagAction.bind(null, t.id, "ACCEPT")}><Btn>{L("Accept this item", "قبول هذا البند")}</Btn></form>}
            </div>
          </Card>
          <Card title={sc ? L("Scaffold", "السقالة") : L("Work package", "حزمة العمل")}>
            {sc && (
              <div className="space-y-1 text-sm">
                <div>{L("Scaffold tag colour", "لون بطاقة السقالة")}: <b className={sc.tagColor === "GREEN" ? "text-tgreen-strong" : sc.tagColor === "RED" ? "text-tred" : "text-amber-600"}>{sc.tagColor}</b>, {L("valid to", "صالحة حتى")} {fmtDate(sc.tagExpiresAt, s.lang)}</div>
                <div>{sc.system.replace("_", " ")}, {sc.heightM} m, {sc.loadClass}</div>
                <Link href={`/scaffolds/${sc.id}`} className="text-brand">{L("Inspections & history →", "الفحوصات والسجل ←")}</Link>
              </div>
            )}
            {pkg && (
              <div className="space-y-2 text-sm">
                <div><Link href={`/services/${pkg.id}`} className="font-medium text-brand">{pkg.number}</Link>, {pkg.title}, {pkg.status.replaceAll("_", " ").toLowerCase()}</div>
                <ul className="space-y-1">
                  {pkg.tests.map((x) => <li key={x.id} className="flex items-center gap-2 text-xs"><Pill tone={x.result === "PASS" ? "good" : x.result === "FAIL" ? "bad" : "neutral"}>{x.result.toLowerCase()}</Pill>{x.name}{x.holdPoint && <span className="text-muted">({L("hold", "توقف")})</span>}{x.clientWitness && <span className="text-muted">({x.witnessedBy ? `${L("witnessed", "شوهد")} ${x.witnessedBy}` : L("client witness", "شاهد العميل")})</span>}</li>)}
                </ul>
              </div>
            )}
          </Card>
          {(ncrs.length > 0 || punch.length > 0 || docs.length > 0) && (
            <Card title={L("Linked records", "سجلات مرتبطة")} className="md:col-span-2">
              <ul className="space-y-1 text-sm">
                {ncrs.map((n) => <li key={n.id}><Pill tone={n.status === "CLOSED" ? "good" : "bad"}>NCR</Pill> <Link href={`/findings#${n.number}`} className="text-brand">{n.number}</Link>, {n.title}, {n.status.toLowerCase()}</li>)}
                {punch.map((p) => <li key={p.id}><Pill tone={p.status === "OPEN" ? "warn" : "good"}>{L("Punch", "ملاحظة")} {p.category}</Pill> {p.text}, {p.status.toLowerCase()}</li>)}
                {docs.map((d) => <li key={d.id}><Pill tone="info">{d.kind.toLowerCase()}</Pill> {d.number} rev {d.rev}, {d.title}</li>)}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <Card title={L("Read history (signed into the site ledger)", "سجل القراءات (موقّع في سجل الموقع)")}>
        <Table head={[L("Time", "الوقت"), L("Method", "الطريقة"), L("By", "بواسطة"), L("Device", "الجهاز"), L("Purpose", "الغرض"), L("Result", "النتيجة")]}>
          {t.scans.map((x) => (
            <tr key={x.id} className="border-t border-line">
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(x.at, s.lang)}</Td>
              <Td className="font-mono text-xs">{x.method}</Td>
              <Td>{x.userName}</Td>
              <Td className="font-mono text-xs">{x.deviceId ?? none(s.lang)}{x.tier === "RESTRICTED" && <span className="ms-1 text-restricted">●</span>}</Td>
              <Td className="text-xs">{x.purpose.toLowerCase()}</Td>
              <Td><Pill tone={x.result === "FOUND" ? "good" : x.result === "BLOCKED" ? "bad" : "warn"}>{x.result.toLowerCase()}</Pill>{x.note && <span className="ms-1 text-xs text-muted">{x.note}</span>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
