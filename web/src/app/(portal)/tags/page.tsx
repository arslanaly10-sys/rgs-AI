import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds } from "@/lib/session";
import { TAG_STATUS } from "@/lib/tags";
import { SERVICES, SERVICE_ORDER } from "@/lib/services";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { ScanBarcode } from "lucide-react";
import { none } from "@/lib/i18n";

export default async function Tags({ searchParams }: { searchParams: Promise<{ svc?: string; st?: string; q?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const where = { siteId: { in: siteIds }, ...(sp.svc ? { service: sp.svc as never } : {}), ...(sp.st ? { status: sp.st } : {}), ...(sp.q ? { OR: [{ tagNo: { contains: sp.q, mode: "insensitive" as const } }, { item: { contains: sp.q, mode: "insensitive" as const } }, { epc: { contains: sp.q.toUpperCase() } }] } : {}) };
  const [tags, all, scans24, unknown] = await Promise.all([
    prisma.assetTag.findMany({ where, include: { site: true, _count: { select: { scans: true } } }, orderBy: { tagNo: "asc" }, take: 300 }),
    prisma.assetTag.findMany({ where: { siteId: { in: siteIds } }, select: { service: true, status: true, lastScanAt: true } }),
    prisma.tagScan.findMany({ where: { at: { gte: new Date(Date.now() - 86_400_000) }, tag: { siteId: { in: siteIds } } }, select: { method: true } }),
    prisma.tagScan.count({ where: { result: { in: ["UNKNOWN", "BLOCKED"] }, at: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
  ]);
  const stale = all.filter((t) => t.status === "ACTIVE" && (!t.lastScanAt || t.lastScanAt.getTime() < Date.now() - 7 * 86_400_000)).length;
  const byMethod = ["RFID", "NFC", "BARCODE", "QR", "OCR", "MANUAL"].map((m) => [m, scans24.filter((x) => x.method === m).length] as const).filter(([, n]) => n);
  const q = (o: Record<string, string>) => `?${new URLSearchParams(Object.entries({ svc: sp.svc ?? "", st: sp.st ?? "", q: sp.q ?? "", ...o }).filter(([, v]) => v))}`;
  return (
    <div className="space-y-5">
      <PageHeader
        title={L("Asset tags", "بطاقات الأصول")}
        sub={L("Every scaffold, insulated line, fireproofed member and waterproofed area carries one tag number, readable by UHF RFID, NFC, Code 128, QR and OCR. Status here is what a reader shows in the field.", "كل سقالة وخط معزول وعنصر محمي من الحريق ومساحة معزولة مائياً تحمل رقم بطاقة واحداً يُقرأ بـ RFID و NFC والباركود و QR والتعرف الضوئي.")}
        actions={<Btn href="/scan"><ScanBarcode size={15} /> {L("Scan a tag", "مسح بطاقة")}</Btn>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {SERVICE_ORDER.map((k) => (
          <Kpi key={k} label={ar ? SERVICES[k].ar : SERVICES[k].en} value={String(all.filter((t) => t.service === k).length)} sub={`${all.filter((t) => t.service === k && t.status === "QA_HOLD").length} ${L("on hold", "موقوف")}, ${all.filter((t) => t.service === k && t.status === "ACCEPTED").length} ${L("accepted", "مستلم")}`} href={q({ svc: k })} />
        ))}
        <Kpi label={L("Reads in 24 h", "قراءات 24 ساعة")} value={String(scans24.length)} sub={byMethod.map(([m, n]) => `${m} ${n}`).join(", ")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label={L("Not read for 7+ days", "لم تُقرأ منذ 7 أيام")} value={String(stale)} sub={L("walk-down suggested", "يُقترح جولة")} tone={stale ? "warn" : "good"} />
        <Kpi label={L("Lost / blocked tags", "بطاقات مفقودة / محظورة")} value={String(all.filter((t) => t.status === "LOST").length)} tone={all.some((t) => t.status === "LOST") ? "bad" : "good"} href={q({ st: "LOST" })} />
        <Kpi label={L("Unknown / blocked reads (7 d)", "قراءات مجهولة / محظورة (7 أيام)")} value={String(unknown)} tone={unknown ? "warn" : "good"} href="/ledger" />
      </div>
      <Card>
        <form className="mb-3 flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={sp.q} placeholder={L("Tag no., item or EPC…", "رقم البطاقة أو البند أو EPC…")} className="w-64 rounded-md border border-line px-2 py-1.5 text-sm" />
          {sp.svc && <input type="hidden" name="svc" value={sp.svc} />}
          <button className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Search", "بحث")}</button>
          <span className="mx-1 h-4 w-px bg-line" />
          {Object.entries(TAG_STATUS).map(([k, v]) => <Link key={k} href={q({ st: sp.st === k ? "" : k })} className={`rounded-full border px-2.5 py-1 text-xs ${sp.st === k ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{ar ? v.ar : v.en}</Link>)}
          {(sp.svc || sp.st || sp.q) && <Link href="/tags" className="text-xs text-brand">{L("Clear", "مسح")}</Link>}
        </form>
        <Table head={[L("Tag", "البطاقة"), L("Service", "الخدمة"), L("Fixed to", "مثبتة على"), L("Site", "الموقع"), L("Status", "الحالة"), L("Last read", "آخر قراءة"), L("Reads", "القراءات")]}>
          {tags.map((t) => (
            <tr key={t.id} className="border-t border-line">
              <Td><Link href={`/tags/${t.tagNo}`} className="font-mono text-sm font-medium text-brand hover:underline">{t.tagNo}</Link><div className="font-mono text-[11px] text-muted">EPC {t.epc}</div></Td>
              <Td><span className="inline-flex items-center gap-1.5 text-xs"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SERVICES[t.service].color }} />{ar ? SERVICES[t.service].ar : SERVICES[t.service].en}</span></Td>
              <Td>{ar ? t.itemAr : t.item}<div className="text-xs text-muted">{t.detail}</div></Td>
              <Td>{t.site.code}</Td>
              <Td><Pill tone={TAG_STATUS[t.status]?.tone ?? "neutral"}>{ar ? TAG_STATUS[t.status]?.ar : TAG_STATUS[t.status]?.en}</Pill></Td>
              <Td className="whitespace-nowrap text-xs">{t.lastScanAt ? fmtDateTime(t.lastScanAt, s.lang) : none(s.lang)}</Td>
              <Td className="text-xs tabular-nums">{t._count.scans}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
