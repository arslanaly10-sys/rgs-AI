import Link from "next/link";
import { RAG_STYLE } from "@/lib/health";
import type { siteHealth } from "@/lib/health";

type Row = Awaited<ReturnType<typeof siteHealth>>[number];

const BOX = { w: 640, h: 760, lon0: 48.3, lon1: 50.8, lat0: 25.2, lat1: 28.5 };
const X = (lon: number) => Math.round(((lon - BOX.lon0) / (BOX.lon1 - BOX.lon0)) * BOX.w * 10) / 10;
const Y = (lat: number) => Math.round(((BOX.lat1 - lat) / (BOX.lat1 - BOX.lat0)) * BOX.h * 10) / 10;
// approximate coastline, north → south; sea lies east of it
const COAST: [number, number][] = [[48.45, 28.5], [48.62, 28.25], [48.78, 28.02], [49.05, 27.78], [49.25, 27.55], [49.45, 27.3], [49.62, 27.1], [49.7, 26.95], [49.95, 26.8], [50.16, 26.66], [50.05, 26.52], [50.1, 26.43], [50.21, 26.28], [50.2, 26.05], [50.12, 25.75], [50.25, 25.45], [50.45, 25.2]];
const BAHRAIN: [number, number][] = [[50.45, 26.24], [50.62, 26.22], [50.66, 26.0], [50.6, 25.8], [50.5, 25.85], [50.45, 26.05]];
const TOWNS: [string, string, number, number][] = [["Jubail", "الجبيل", 49.66, 27.0], ["Dammam", "الدمام", 50.1, 26.43], ["Al Khobar", "الخبر", 50.2, 26.28], ["Abqaiq", "بقيق", 49.67, 25.93], ["Ras Tanura", "رأس تنورة", 50.16, 26.64], ["Hofuf", "الهفوف", 49.59, 25.38], ["Safaniyah", "السفانية", 48.79, 27.98]];
const pts = (a: [number, number][]) => a.map(([lo, la]) => `${X(lo)},${Y(la)}`).join(" ");


/** Schematic Eastern Province map with live project health pins — no external map service. */
export function SiteMap({ rows, lang, className = "h-auto w-full" }: { rows: Row[]; lang: string; className?: string }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const sea = `${pts(COAST)} ${X(BOX.lon1)},${Y(BOX.lat0)} ${X(BOX.lon1)},${Y(BOX.lat1)}`;
  return (
          <svg viewBox={`0 0 ${BOX.w} ${BOX.h}`} className={className} role="img" aria-label={L("Map of project sites in the Eastern Province", "خريطة مواقع المشاريع في المنطقة الشرقية")}>
            <rect width={BOX.w} height={BOX.h} fill="var(--map-land)" />
            <polygon points={sea} fill="var(--map-sea)" />
            <polygon points={pts(BAHRAIN)} fill="var(--map-land)" stroke="var(--map-border)" />
            <polyline points={pts(COAST)} fill="none" stroke="var(--map-coast)" strokeWidth={1.5} />
            <text x={X(49.75)} y={Y(27.75)} className="fill-sky-700/60 text-[18px] italic">{L("Arabian Gulf", "الخليج العربي")}</text>
            {TOWNS.map(([en, a, lo, la]) => (
              <g key={en}>
                <circle cx={X(lo)} cy={Y(la)} r={2.5} fill="var(--map-town)" />
                <text x={X(lo) - 6} y={Y(la) + 14} textAnchor="end" className="fill-stone-500 text-[11px]">{ar ? a : en}</text>
              </g>
            ))}
            {rows.filter((r) => r.lat && r.lng).map((r) => (
              <Link key={r.id} href={`/projects/${r.id}`}>
                <g className="cursor-pointer">
                  <title>{ar ? `${r.code}: ${r.nameAr ?? r.name}\n${RAG_STYLE[r.overall].ar}\nمنجز ${r.progressPct}%\n${r.counts.inside} بالموقع` : `${r.code}: ${r.name}\n${RAG_STYLE[r.overall].en}\n${r.progressPct}% complete\n${r.counts.inside} on site`}</title>
                  <circle cx={X(r.lng!)} cy={Y(r.lat!)} r={16} fill={RAG_STYLE[r.overall].dot} opacity={0.18} />
                  <circle cx={X(r.lng!)} cy={Y(r.lat!)} r={8} fill={RAG_STYLE[r.overall].dot} stroke="#fff" strokeWidth={2} />
                  <rect x={X(r.lng!) + 12} y={Y(r.lat!) - 11} width={r.code.length * 7.6 + 12} height={20} rx={4} fill="#fff" stroke="#d9dee5" />
                  <text x={X(r.lng!) + 18} y={Y(r.lat!) + 3} className="fill-slate-800 text-[12px] font-semibold">{r.code}</text>
                </g>
              </Link>
            ))}
          </svg>
  );
}
