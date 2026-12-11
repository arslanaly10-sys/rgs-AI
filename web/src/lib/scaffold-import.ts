// Bring an existing scaffold register in from a spreadsheet. Each row is checked on its own and shown before
// anything is saved. New scaffolds never arrive with a green tag: standing ones wait for an RGS inspection.
import { LOADS } from "./design";

export const MAX_ROWS = 2000;
export const IMPORTERS = ["ADMIN", "RGS_MANAGER"];
export const SYSTEMS = ["RESABLOK", "R70", "TUBE_COUPLER"];
export const STANDING = ["Requested", "Standing", "Dismantled"] as const;

export const COLUMNS = [
  { key: "tagNo", en: "Tag number", ar: "رقم البطاقة", need: true, alias: ["tag", "tag no", "tag number", "scaffold tag", "رقم البطاقة"] },
  { key: "site", en: "Site code", ar: "رمز الموقع", need: true, alias: ["site", "site code", "رمز الموقع", "الموقع"] },
  { key: "type", en: "Type", ar: "النوع", need: true, alias: ["type", "scaffold type", "النوع"] },
  { key: "system", en: "System", ar: "النظام", need: true, alias: ["system", "scaffold system", "النظام"] },
  { key: "location", en: "Location", ar: "الموقع التفصيلي", need: true, alias: ["location", "area", "الموقع التفصيلي"] },
  { key: "locationAr", en: "Location in Arabic", ar: "الموقع بالعربية", need: false, alias: ["location arabic", "location in arabic", "location ar", "الموقع بالعربية"] },
  { key: "heightM", en: "Height m", ar: "الارتفاع م", need: true, alias: ["height", "height m", "height (m)", "الارتفاع", "الارتفاع م"] },
  { key: "volumeM3", en: "Volume m3", ar: "الحجم م3", need: true, alias: ["volume", "volume m3", "volume (m3)", "volume m³", "الحجم", "الحجم م3"] },
  { key: "loadClass", en: "Load class", ar: "فئة الحمل", need: true, alias: ["load", "load class", "duty", "فئة الحمل"] },
  { key: "status", en: "Status", ar: "الحالة", need: false, alias: ["status", "الحالة"] },
  { key: "permitNo", en: "Permit number", ar: "رقم التصريح", need: false, alias: ["permit", "permit no", "permit number", "ptw", "رقم التصريح"] },
  { key: "workOrderNo", en: "Work order number", ar: "رقم أمر العمل", need: false, alias: ["work order", "work order no", "work order number", "wo", "رقم أمر العمل"] },
] as const;
export type Key = (typeof COLUMNS)[number]["key"];

export type Clean = { tagNo: string; siteId: string; type: string; system: string; location: string; locationAr: string; heightM: number; volumeM3: number; loadClass: string; status: (typeof STANDING)[number]; permitNo: string | null; workOrderNo: string | null };
export type RowResult = { line: number; tagNo: string; action: "NEW" | "UPDATE" | "SAME" | "ERROR"; problems: { en: string; ar: string }[]; changes: string[]; clean?: Clean };

const norm = (s: string) => s.toLowerCase().replace(/[_()]/g, " ").replace(/\s+/g, " ").trim();
const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Which column holds what, from the header row. Unknown headers are ignored; missing required ones are listed. */
export function mapHeader(header: string[]) {
  const at: Partial<Record<Key, number>> = {};
  header.forEach((h, i) => { const c = COLUMNS.find((c) => (c.alias as readonly string[]).includes(norm(h))); if (c && at[c.key] === undefined) at[c.key] = i; });
  const missing = COLUMNS.filter((c) => c.need && at[c.key] === undefined);
  return { at, missing };
}

const pickType = (raw: string) => {
  const v = squash(raw);
  if (!v) return null;
  if (v.includes("HANG") || v.includes("UNDER")) return "UNDERHUNG";
  if (v.includes("MOBILE") || v.includes("TOWER")) return "MOBILE";
  if (v.includes("BASE") || v.includes("SUPPORT")) return "BASE_SUPPORTED";
  return null;
};
const pickSystem = (v: string) => SYSTEMS.find((t) => squash(t) === squash(v) || (squash(v).includes("TUBE") && t === "TUBE_COUPLER")) ?? null;
/** Accept the full label or just the kN figure ("3.0", "3 kN/m2"), or light/medium/heavy/special. */
const pickLoad = (v: string) => {
  const n = v.match(/\d+(\.\d+)?/)?.[0];
  return LOADS.find((l) => l.toLowerCase() === v.toLowerCase()) ?? (n ? LOADS.find((l) => parseFloat(l.match(/\d+(\.\d+)?/)![0]) === parseFloat(n)) : null) ?? LOADS.find((l) => v.toLowerCase().split(" ")[0] && l.toLowerCase().startsWith(v.toLowerCase().split(" ")[0])) ?? null;
};
const num = (v: string) => { const n = Number(v.replace(/,/g, "").replace(/\s*(m|m3|m³)$/i, "")); return v.trim() !== "" && Number.isFinite(n) ? n : null; };

export type Existing = { tagNo: string; siteId: string; type: string; system: string; location: string; locationAr: string; heightM: number; volumeM3: number; loadClass: string; permitNo: string | null; workOrderNo: string | null };

/** Check every row against the sites the importer may use and the scaffolds already on record. */
export function checkRows(rows: string[][], sites: { id: string; code: string }[], existing: Existing[]): { results: RowResult[]; missing: { en: string; ar: string }[] } {
  const [header = [], ...body] = rows;
  const { at, missing } = mapHeader(header);
  if (missing.length) return { results: [], missing: missing.map((c) => ({ en: c.en, ar: c.ar })) };
  const byTag = new Map(existing.map((e) => [e.tagNo, e]));
  const seen = new Map<string, number>();
  const results = body.slice(0, MAX_ROWS).map((r, i): RowResult => {
    const get = (k: Key) => (at[k] === undefined ? "" : (r[at[k]!] ?? "").trim());
    const line = i + 2, problems: RowResult["problems"] = [];
    const bad = (en: string, ar: string) => problems.push({ en, ar });
    const tagNo = get("tagNo").toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(tagNo)) bad("Tag number should be letters, digits and hyphens, like ABQ-P3-SC-0101.", "رقم البطاقة حروف وأرقام وشرطات، مثل ABQ-P3-SC-0101.");
    if (seen.has(tagNo)) bad(`Same tag as line ${seen.get(tagNo)}.`, `نفس البطاقة في السطر ${seen.get(tagNo)}.`); else seen.set(tagNo, line);
    const site = sites.find((s) => squash(s.code) === squash(get("site")));
    if (!site) bad(`Unknown site "${get("site")}". Use a site code such as ${sites[0]?.code ?? "ABQ-P3"}.`, `موقع غير معروف "${get("site")}". استخدم رمز موقع مثل ${sites[0]?.code ?? "ABQ-P3"}.`);
    const type = pickType(get("type")); if (!type) bad(`Type "${get("type")}" is not base supported, mobile or underhung.`, `النوع "${get("type")}" ليس مرتكزاً على قاعدة أو متحركاً أو معلقاً.`);
    const system = pickSystem(get("system")); if (!system) bad(`System "${get("system")}" is not Resablok, R70 or tube and coupler.`, `النظام "${get("system")}" ليس Resablok أو R70 أو أنابيب ووصلات.`);
    const location = get("location").slice(0, 120); if (!location) bad("Location is empty.", "الموقع التفصيلي فارغ.");
    const heightM = num(get("heightM")); if (heightM === null || heightM <= 0 || heightM > 120) bad("Height must be a number of metres between 0 and 120.", "الارتفاع رقم بالأمتار بين 0 و120.");
    const volumeM3 = num(get("volumeM3")); if (volumeM3 === null || volumeM3 <= 0 || volumeM3 > 50000) bad("Volume must be a number of cubic metres above 0.", "الحجم رقم بالمتر المكعب أكبر من 0.");
    const loadClass = pickLoad(get("loadClass")); if (!loadClass) bad(`Load class "${get("loadClass")}" is not light, medium, heavy or special duty.`, `فئة الحمل "${get("loadClass")}" ليست خفيفة أو متوسطة أو ثقيلة أو خاصة.`);
    const st = get("status");
    const status = st ? STANDING.find((x) => x.toLowerCase() === st.toLowerCase()) : "Standing";
    if (!status) bad(`Status "${st}" should be Requested, Standing or Dismantled.`, `الحالة "${st}" يجب أن تكون مطلوبة أو قائمة أو مفككة.`);
    const old = byTag.get(tagNo);
    if (old && site && old.siteId !== site.id) bad("This tag is already on record at another site. Move scaffolds between sites in the portal, not by import.", "هذه البطاقة مسجلة في موقع آخر. انقل السقالات بين المواقع من البوابة لا بالاستيراد.");
    if (problems.length) return { line, tagNo, action: "ERROR", problems, changes: [] };
    const clean: Clean = { tagNo, siteId: site!.id, type: type!, system: system!, location, locationAr: get("locationAr").slice(0, 120) || location, heightM: heightM!, volumeM3: volumeM3!, loadClass: loadClass!, status: status!, permitNo: get("permitNo") || null, workOrderNo: get("workOrderNo") || null };
    if (!old) return { line, tagNo, action: "NEW", problems, changes: [], clean };
    const fields: (keyof Existing)[] = ["type", "system", "location", "locationAr", "heightM", "volumeM3", "loadClass", "permitNo", "workOrderNo"];
    const changes = fields.filter((f) => (f === "locationAr" && !get("locationAr")) || (f === "permitNo" && !get("permitNo")) || (f === "workOrderNo" && !get("workOrderNo")) ? false : String(old[f] ?? "") !== String(clean[f as keyof Clean] ?? ""));
    return { line, tagNo, action: changes.length ? "UPDATE" : "SAME", problems, changes, clean };
  });
  return { results, missing: [] };
}

export const templateRows = (siteCode: string): (string | number)[][] => [
  COLUMNS.map((c) => c.en),
  [`${siteCode}-SC-0901`, siteCode, "Base supported", "Resablok", "Pipe rack 4, east side", "رف الأنابيب 4، الجهة الشرقية", 8.5, 64, "Medium duty (2.0 kN/m²)", "Standing", "PTW-24-1180", "WO-55120"],
  [`${siteCode}-SC-0902`, siteCode, "Mobile", "R70", "Compressor house, bay 2", "", 4.2, 18, "Light duty (1.5 kN/m²)", "Requested", "", ""],
];
