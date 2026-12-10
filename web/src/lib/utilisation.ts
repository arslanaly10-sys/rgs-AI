// Material utilisation: how much scaffold stock is out on each site against what its standing and planned
// scaffolds actually need, and where the idle stock should go. Pure maths, shared by the page, the action and tests.

export type System = "RESABLOK" | "R70" | "TUBE_COUPLER";

/** Pieces of each item a scaffold of each system takes per 100 m³. Planning norms, from RGS's own takeoffs. */
export const NORMS: Record<System, Record<string, number>> = {
  RESABLOK: { "RB-STD-200": 34, "RB-STD-300": 22, "RB-LED-157": 30, "RB-LED-257": 26, "BD-390": 24, "BP-STD": 22, "TO-BRD": 20 },
  // R-70 shares Resablok standards and ledgers and adds its own diagonal braces
  R70: { "RB-STD-200": 20, "RB-STD-300": 18, "RB-LED-157": 16, "RB-LED-257": 20, "R70-DIA-257": 40, "BD-390": 22, "BP-STD": 18, "TO-BRD": 18 },
  TUBE_COUPLER: { "TB-600": 62, "TB-300": 44, "CP-DBL": 90, "CP-SWV": 64, "BD-390": 28, "BP-STD": 26, "TO-BRD": 24 },
};
/** Spare kept on a standing site for repairs, damage and small changes. */
export const SPARE = 0.1;
/** What a week of hire earns on scaffold material, as a share of its replacement value: what idle stock could be earning. */
export const HIRE_PER_WEEK = 0.01;
/** Below this value, moving an idle line costs more in trucking than it is worth. */
export const MIN_MOVE_SAR = 5_000;

/** Statuses whose material is standing on site. */
export const STANDING = ["ERECTING", "INSPECTION_PENDING", "ACTIVE", "MODIFICATION", "DISMANTLE_REQUESTED"];
/** Statuses whose material will be needed on site soon. */
export const PLANNED = ["REQUESTED", "DESIGN_PENDING", "DESIGN_APPROVED"];

/** Nearest yard for each site, and so which sites can lend to each other cheaply. */
export const YARD_FOR: Record<string, string> = { jub: "yard-jub", jsb: "yard-jub", saf: "yard-jub", abq: "yard-dmm", ngh: "yard-dmm", dmp: "yard-dmm", khb: "yard-dmm" };

export type Item = { id: string; code: string; unitCostSar: number };
export type Scaf = { siteId: string; system: string; status: string; volumeM3: number };
export type StockRow = { itemId: string; locationId: string; expectedQty: number; countedQty: number | null };
export type Loc = { id: string; kind: string; siteId: string | null };
export type Move = { itemId: string; fromId: string; toId: string; qty: number };

export type Line = { itemId: string; code: string; unitCost: number; onSite: number; incoming: number; inUse: number; planned: number; spare: number; balance: number };
export type SiteUse = {
  siteId: string; locationId: string | null;
  standingM3: number; plannedM3: number;
  lines: Line[];
  value: { onSite: number; inUse: number; planned: number; idle: number; short: number; loss: number };
  /** share of the material on site that is in standing scaffolds */
  utilisation: number;
};

/** Pieces each site's scaffolds need, by item, split into standing and planned. */
export function demand(scaffolds: Scaf[], codeToId: Map<string, string>) {
  const out = new Map<string, Map<string, { inUse: number; planned: number }>>();
  for (const s of scaffolds) {
    const kind = STANDING.includes(s.status) ? "inUse" : PLANNED.includes(s.status) ? "planned" : null;
    const norm = NORMS[s.system as System];
    if (!kind || !norm) continue;
    const site = out.get(s.siteId) ?? out.set(s.siteId, new Map()).get(s.siteId)!;
    for (const [code, per100] of Object.entries(norm)) {
      const id = codeToId.get(code);
      if (!id) continue;
      const d = site.get(id) ?? site.set(id, { inUse: 0, planned: 0 }).get(id)!;
      d[kind] += (s.volumeM3 * per100) / 100;
    }
  }
  return out;
}

/** Material on each site against what its scaffolds need. Stock counts win over book figures where a count exists. */
export function utilisation(input: { siteIds: string[]; items: Item[]; scaffolds: Scaf[]; stock: StockRow[]; locations: Loc[]; inTransit: Move[] }): SiteUse[] {
  const codeToId = new Map(input.items.map((i) => [i.code, i.id]));
  const need = demand(input.scaffolds, codeToId);
  return input.siteIds.map((siteId) => {
    const loc = input.locations.find((l) => l.kind === "SITE" && l.siteId === siteId) ?? null;
    const lines: Line[] = input.items.map((it) => {
      const st = loc ? input.stock.find((r) => r.locationId === loc.id && r.itemId === it.id) : undefined;
      const onSite = st ? st.countedQty ?? st.expectedQty : 0;
      const incoming = loc ? input.inTransit.filter((m) => m.toId === loc.id && m.itemId === it.id).reduce((a, m) => a + m.qty, 0) : 0;
      const d = need.get(siteId)?.get(it.id) ?? { inUse: 0, planned: 0 };
      const inUse = Math.round(d.inUse), planned = Math.round(d.planned), spare = Math.round(d.inUse * SPARE);
      return { itemId: it.id, code: it.code, unitCost: it.unitCostSar, onSite, incoming, inUse, planned, spare, balance: onSite + incoming - inUse - planned - spare };
    }).filter((l) => l.onSite || l.incoming || l.inUse || l.planned);
    const v = (f: (l: Line) => number) => Math.round(lines.reduce((a, l) => a + f(l) * l.unitCost, 0));
    const loss = loc ? input.stock.filter((r) => r.locationId === loc.id && r.countedQty != null).reduce((a, r) => a + Math.max(0, r.expectedQty - r.countedQty!) * (input.items.find((i) => i.id === r.itemId)?.unitCostSar ?? 0), 0) : 0;
    const value = {
      onSite: v((l) => l.onSite),
      inUse: v((l) => Math.min(l.onSite, l.inUse)),
      planned: v((l) => Math.min(Math.max(0, l.onSite - l.inUse), l.planned + l.spare)),
      idle: v((l) => Math.max(0, l.balance)),
      short: v((l) => Math.max(0, -l.balance)),
      loss: Math.round(loss),
    };
    const vol = (set: string[]) => input.scaffolds.filter((s) => s.siteId === siteId && set.includes(s.status)).reduce((a, s) => a + s.volumeM3, 0);
    return { siteId, locationId: loc?.id ?? null, standingM3: vol(STANDING), plannedM3: vol(PLANNED), lines, value, utilisation: value.onSite ? value.inUse / value.onSite : 0 };
  });
}

export type Suggestion = Move & { code: string; valueSar: number; kind: "SITE_TO_SITE" | "YARD_TO_SITE" | "RETURN_TO_YARD" };

/**
 * Where to move stock: first lend idle stock to a short site near it (or any site), then fill what is still
 * short from the nearest yard that holds it, then send what is still idle back to the yard. Biggest value first.
 */
export function suggestMoves(sites: SiteUse[], yardStock: Map<string, Map<string, number>>, offshore: Set<string> = new Set()): Suggestion[] {
  const out: Suggestion[] = [];
  const surplus = new Map<string, Map<string, number>>(); // locationId → itemId → spare pieces
  const lends = new Set(sites.filter((s) => s.locationId && !offshore.has(s.siteId)).map((s) => s.locationId!)); // offshore stock goes back by boat via the yard
  for (const s of sites) if (s.locationId) for (const l of s.lines) if (l.balance > 0) (surplus.get(s.locationId) ?? surplus.set(s.locationId, new Map()).get(s.locationId)!).set(l.itemId, l.balance);
  const yardOf = new Map(sites.filter((s) => s.locationId).map((s) => [s.locationId!, YARD_FOR[s.siteId] ?? "yard-dmm"]));
  const yards = new Map([...yardStock].map(([y, m]) => [y, new Map(m)]));
  const shorts = sites.filter((s) => s.locationId).flatMap((s) => s.lines.filter((l) => l.balance < 0).map((l) => ({ site: s, line: l, left: -l.balance })))
    .sort((a, b) => b.left * b.line.unitCost - a.left * a.line.unitCost);
  for (const sh of shorts) {
    const to = sh.site.locationId!, near = yardOf.get(to);
    const donors = [...surplus.entries()].filter(([loc, m]) => loc !== to && lends.has(loc) && (m.get(sh.line.itemId) ?? 0) > 0)
      .sort(([a, ma], [b, mb]) => Number(yardOf.get(b) === near) - Number(yardOf.get(a) === near) || mb.get(sh.line.itemId)! - ma.get(sh.line.itemId)!);
    for (const [from, m] of donors) {
      if (!sh.left) break;
      const qty = Math.min(sh.left, m.get(sh.line.itemId)!);
      m.set(sh.line.itemId, m.get(sh.line.itemId)! - qty);
      sh.left -= qty;
      out.push({ itemId: sh.line.itemId, code: sh.line.code, fromId: from, toId: to, qty, valueSar: qty * sh.line.unitCost, kind: "SITE_TO_SITE" });
    }
    const yardIds = [near!, ...[...yards.keys()].filter((y) => y !== near)];
    for (const y of yardIds) {
      if (!sh.left) break;
      const have = yards.get(y)?.get(sh.line.itemId) ?? 0;
      if (have <= 0) continue;
      const qty = Math.min(sh.left, have);
      yards.get(y)!.set(sh.line.itemId, have - qty);
      sh.left -= qty;
      out.push({ itemId: sh.line.itemId, code: sh.line.code, fromId: y, toId: to, qty, valueSar: qty * sh.line.unitCost, kind: "YARD_TO_SITE" });
    }
  }
  const cost = new Map(sites.flatMap((s) => s.lines.map((l) => [l.itemId, l.unitCost] as const)));
  const code = new Map(sites.flatMap((s) => s.lines.map((l) => [l.itemId, l.code] as const)));
  for (const [from, m] of surplus) for (const [itemId, qty] of m) {
    if (qty <= 0 || qty * (cost.get(itemId) ?? 0) < MIN_MOVE_SAR) continue;
    out.push({ itemId, code: code.get(itemId) ?? "", fromId: from, toId: yardOf.get(from) ?? "yard-dmm", qty, valueSar: qty * (cost.get(itemId) ?? 0), kind: "RETURN_TO_YARD" });
  }
  return out.filter((m) => m.qty > 0).sort((a, b) => (a.kind === "RETURN_TO_YARD" ? 1 : 0) - (b.kind === "RETURN_TO_YARD" ? 1 : 0) || b.valueSar - a.valueSar);
}

export type Load = { kind: Suggestion["kind"]; fromId: string; toId: string; valueSar: number; pieces: number; lines: Suggestion[] };

/** One load per route and purpose, so the page offers a truck rather than a line per item. Biggest first, returns last. */
export function loads(moves: Suggestion[]): Load[] {
  const by = new Map<string, Load>();
  for (const m of moves) {
    const k = `${m.kind}|${m.fromId}|${m.toId}`;
    const g = by.get(k) ?? by.set(k, { kind: m.kind, fromId: m.fromId, toId: m.toId, valueSar: 0, pieces: 0, lines: [] }).get(k)!;
    g.valueSar += m.valueSar;
    g.pieces += m.qty;
    g.lines.push(m);
  }
  return [...by.values()].sort((a, b) => Number(a.kind === "RETURN_TO_YARD") - Number(b.kind === "RETURN_TO_YARD") || b.valueSar - a.valueSar);
}
/** Load lines travel in a form as "itemId:qty,itemId:qty". */
export const encodeLines = (lines: { itemId: string; qty: number }[]) => lines.map((l) => `${l.itemId}:${l.qty}`).join(",");
export function decodeLines(raw: string) {
  const out: { itemId: string; qty: number }[] = [];
  for (const part of raw.split(",").slice(0, 40)) {
    const [itemId, q] = part.split(":");
    const qty = Math.round(Number(q));
    if (!itemId || !Number.isFinite(qty) || qty <= 0 || qty > 100_000) return null;
    out.push({ itemId, qty });
  }
  return out.length ? out : null;
}

/** Hire cost per week of idle material: what it could earn out on hire, or what we are paying a hire firm for its twin. */
export const idleCostPerWeek = (idleSar: number) => Math.round(idleSar * HIRE_PER_WEEK);

export type Kit = { id: string; kind: string; make: string; regNo: string; owned: boolean; status: string; siteId: string | null; dayRateSar: number; hoursToday: number; supplier: string };
export type KitAdvice = { id: string; why: "SWAP_FOR_OWN" | "STANDBY" | "BREAKDOWN" | "UNDERUSED"; savePerDay: number; ownId?: string };
/** Shift length for hours-used. */
export const SHIFT_HOURS = 10;

/**
 * Rented-in access kit worth acting on: a rented machine with an idle twin of our own (swap it), rented kit on
 * standby (pay half for nothing), broken-down kit (no charge, but the site has no machine) and rented kit
 * used under half a shift.
 */
export function kitAdvice(kit: Kit[]): KitAdvice[] {
  const idleOwn = kit.filter((k) => k.owned && (k.status === "IN_YARD" || k.status === "OFF_HIRE"));
  const out: KitAdvice[] = [];
  for (const k of kit.filter((x) => !x.owned && ["ON_HIRE", "STANDBY", "BREAKDOWN"].includes(x.status)).sort((a, b) => b.dayRateSar - a.dayRateSar)) {
    const twin = idleOwn.findIndex((o) => o.kind === k.kind);
    if (twin >= 0 && k.status !== "BREAKDOWN") { out.push({ id: k.id, why: "SWAP_FOR_OWN", savePerDay: k.status === "STANDBY" ? k.dayRateSar / 2 : k.dayRateSar, ownId: idleOwn[twin].id }); idleOwn.splice(twin, 1); continue; }
    if (k.status === "STANDBY") out.push({ id: k.id, why: "STANDBY", savePerDay: k.dayRateSar / 2 });
    else if (k.status === "BREAKDOWN") out.push({ id: k.id, why: "BREAKDOWN", savePerDay: 0 });
    else if (k.hoursToday < SHIFT_HOURS / 2) out.push({ id: k.id, why: "UNDERUSED", savePerDay: Math.round(k.dayRateSar * (1 - k.hoursToday / SHIFT_HOURS)) });
  }
  return out;
}
