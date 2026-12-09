import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds } from "@/lib/session";
import { cuiFor, WET, CUI_MIN, CUI_MAX, type CuiState } from "@/lib/cui";
import { Card, Kpi, PageHeader, Pill, Table, Td } from "@/components/ui";
import { none } from "@/lib/i18n";

const TONE = { RISK: "bad", WATCH: "warn", OK: "good", OUT_OF_RANGE: "neutral" } as const;
const LABEL = { RISK: ["CUI risk", "خطر تآكل"], WATCH: ["Watch", "مراقبة"], OK: ["Dry", "جاف"], OUT_OF_RANGE: ["Outside CUI range", "خارج نطاق التآكل"] } as const;

function Spark({ c }: { c: CuiState }) {
  const w = 180, h = 40, max = 40;
  const x = (i: number) => (i / (c.series.length - 1)) * w;
  const y = (v: number) => h - (Math.min(v, max) / max) * h;
  const d = c.series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.moisture).toFixed(1)}`).join("");
  const stroke = c.level === "RISK" ? "#dc3c3d" : c.level === "WATCH" ? "#d97706" : "#64748b";
  return (
    <svg width={w} height={h} role="img" aria-label={`Moisture last 14 days, now ${c.latest} %`}>
      <line x1={0} x2={w} y1={y(WET)} y2={y(WET)} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={1} />
      <path d={d} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" />
      <circle cx={x(c.series.length - 1)} cy={y(c.latest)} r={3} fill={stroke} />
      <title>{c.series.filter((_, i) => i % 8 === 7).map((p) => `${p.at.toISOString().slice(5, 10)}: ${p.moisture}%`).join("\n")}</title>
    </svg>
  );
}

export default async function Cui() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const tags = await prisma.assetTag.findMany({ where: { siteId: { in: siteIds }, service: "INSULATION", status: { not: "REMOVED" } }, include: { site: true }, orderBy: { tagNo: "asc" } });
  const zones = new Map((await prisma.zone.findMany({ where: { siteId: { in: siteIds } } })).map((z) => [z.id, z]));
  const wetRefs = new Set(
    [
      ...(await prisma.ncr.findMany({ where: { status: { not: "CLOSED" } }, select: { ref: true } })).map((n) => n.ref),
      ...(await prisma.punchItem.findMany({ where: { status: "OPEN" }, select: { ref: true } })).map((p) => p.ref),
    ].filter(Boolean) as string[],
  );
  const rows = tags.map((t) => ({ t, c: cuiFor(t, wetRefs, zones.get(t.zoneId ?? "")?.deviceRule === "NO_ELECTRONICS") }));
  const order = { RISK: 0, WATCH: 1, OK: 2, OUT_OF_RANGE: 3 };
  rows.sort((a, b) => order[a.c.level] - order[b.c.level] || b.c.latest - a.c.latest);
  const n = (l: string) => rows.filter((r) => r.c.level === l).length;
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Corrosion under insulation (CUI) watch", "مراقبة التآكل تحت العزل")}
        sub={L(
          `Moisture and temperature under every insulated item RGS installed. Risk = wet above ${WET} % for 48 h while steel is between ${CUI_MIN} and ${CUI_MAX} °C. The CUI monitor agent opens an inspection request automatically.`,
          `الرطوبة والحرارة تحت كل بند عزل. الخطر = رطوبة فوق ${WET}٪ لمدة 48 ساعة والحديد بين ${CUI_MIN} و${CUI_MAX} °م. يفتح الوكيل طلب فحص تلقائياً.`,
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Sensors", "الحساسات")} value={String(rows.length)} sub={L("on insulated items", "على بنود العزل")} />
        <Kpi label={L("CUI risk", "خطر التآكل")} value={String(n("RISK"))} tone={n("RISK") ? "warn" : "good"} sub={L("inspection requested", "طُلب الفحص")} />
        <Kpi label={L("Watch", "مراقبة")} value={String(n("WATCH"))} />
        <Kpi label={L("Outside CUI range", "خارج النطاق")} value={String(n("OUT_OF_RANGE"))} sub={L("too hot to stay wet", "حار جداً")} />
      </div>
      <Card title={L("Sensors: moisture last 14 days (dashed line = 20 %)", "الحساسات: الرطوبة آخر 14 يوماً (الخط المتقطع = 20٪)")}>
        <Table head={[L("Item", "البند"), L("Sensor", "الحساس"), L("Steel °C", "الحديد °م"), L("Moisture", "الرطوبة"), L("Trend", "الاتجاه"), L("Status", "الحالة"), L("Agent", "الوكيل")]}>
          {rows.map(({ t, c }) => (
            <tr key={t.id} className="border-t border-line">
              <Td>
                <Link href={`/tags/${t.tagNo}`} className="font-mono text-xs text-brand">{t.tagNo}</Link>
                <div className="text-xs">{ar ? t.itemAr : t.item}</div>
                <div className="text-xs text-muted">{t.site.code}</div>
              </Td>
              <Td className="text-xs"><span className="font-mono">{c.sensorId}</span><div className="text-muted">{c.kind}</div></Td>
              <Td>{c.tempC}</Td>
              <Td className="whitespace-nowrap">{c.latest} %{c.wetHours > 0 && <div className="text-xs text-muted">{c.wetHours} h {L("wet", "رطب")}</div>}</Td>
              <Td><Spark c={c} /></Td>
              <Td><Pill tone={TONE[c.level]}>{LABEL[c.level][ar ? 1 : 0]}</Pill><div className="mt-1 max-w-xs text-xs text-muted">{c.why}</div></Td>
              <Td className="text-xs">{c.level === "RISK" ? <Pill tone="ai">{L("inspection request opened", "فُتح طلب فحص")}</Pill> : c.level === "WATCH" ? L("re-check in 24 h", "إعادة الفحص خلال 24 س") : none(s.lang)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
