// Corrosion-under-insulation (CUI) monitoring — simulated, deterministic per tag.
// Rule (industry practice, e.g. API 583 / NACE SP0198): CUI is active when insulation stays wet
// while the steel runs between about -4 °C and 175 °C. We flag RISK when moisture > 20 % for 48 h+ in that window.
import { createHash } from "node:crypto";

export const WET = 20; // % moisture content in the insulation
export const WET_HOURS = 48;
export const CUI_MIN = -4;
export const CUI_MAX = 175;
const POINTS = 56; // 14 days × 4 readings

export type CuiReading = { at: Date; moisture: number; tempC: number };
export type CuiState = { sensorId: string; kind: string; tempC: number; inWindow: boolean; latest: number; wetHours: number; level: "RISK" | "WATCH" | "OK" | "OUT_OF_RANGE"; series: CuiReading[]; why: string };

const rng = (seed: string) => { let h = createHash("sha256").update(seed).digest().readUInt32LE(0); return () => ((h = (h * 1664525 + 1013904223) >>> 0) / 2 ** 32); };

/** Tags whose cladding is known to let water in (open NCR / punch) get a wetting event. */
export function cuiFor(tag: { tagNo: string; item: string; detail: string }, wetRefs: Set<string>, noElectronics: boolean, now = Date.now()): CuiState {
  const r = rng(tag.tagNo);
  const m = `${tag.item} ${tag.detail}`.match(/(-?\d{2,3})\s*°C/);
  const tempC = m ? Number(m[1]) : Math.round(60 + r() * 90);
  const inWindow = tempC >= CUI_MIN && tempC <= CUI_MAX;
  const wet = wetRefs.has(tag.tagNo) || r() < 0.12;
  const onset = wet ? Math.floor(POINTS * (0.45 + r() * 0.3)) : POINTS + 1;
  const series: CuiReading[] = [];
  let mo = 6 + r() * 6;
  for (let i = 0; i < POINTS; i++) {
    const target = i >= onset ? 24 + r() * 14 : 6 + r() * 7;
    mo = mo + (target - mo) * 0.35;
    series.push({ at: new Date(now - (POINTS - 1 - i) * 6 * 3600000), moisture: Math.round(mo * 10) / 10, tempC: Math.round(tempC + (r() - 0.5) * 8) });
  }
  let wetHours = 0;
  for (let i = series.length - 1; i >= 0 && series[i].moisture > WET; i--) wetHours += 6;
  const latest = series.at(-1)!.moisture;
  const level = !inWindow ? "OUT_OF_RANGE" : wetHours >= WET_HOURS ? "RISK" : latest > WET * 0.75 ? "WATCH" : "OK";
  const why = !inWindow ? `Steel at ~${tempC} °C is outside the CUI window (${CUI_MIN}–${CUI_MAX} °C) — water flashes off.`
    : level === "RISK" ? `Wet (> ${WET} %) for ${wetHours} h at ~${tempC} °C — active CUI conditions. Inspect cladding and seal; consider strip-back.`
    : level === "WATCH" ? `Moisture rising (${latest} %) — check cladding overlaps and penetrations.` : "Dry.";
  return { sensorId: `CUI-${tag.tagNo.replace(/-(INS|PFP)-/, "-")}`, kind: noElectronics ? "Battery-free RFID moisture inlay (read by portal / Ex reader)" : "Ex-ia wireless moisture + temperature probe", tempC, inWindow, latest, wetHours, level, series, why };
}
