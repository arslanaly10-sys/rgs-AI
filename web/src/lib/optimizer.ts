// PILOT — "quantum-inspired" crew allocation.
// The proposal's quantum track starts with quantum-INSPIRED optimisation on classical hardware:
// the allocation is written as a QUBO-style energy function (travel + soft-rule penalties +
// unmet-demand penalty, with hard eligibility constraints) and minimised by simulated annealing,
// the classical analogue of quantum annealing. It is compared with today's greedy approach.
// No quantum hardware is involved. Results are suggestions for a supervisor; nothing is assigned.
import { prisma } from "./db";
import { evaluate } from "./eligibility";

const KM: Record<string, Record<string, number>> = {
  abq: { abq: 0, saf: 330, ngh: 120, jub: 160, jsb: 160, dmp: 90 },
  saf: { abq: 330, saf: 0, ngh: 380, jub: 210, jsb: 210, dmp: 290 },
  ngh: { abq: 120, saf: 380, ngh: 0, jub: 250, jsb: 250, dmp: 200 },
  jub: { abq: 160, saf: 210, ngh: 250, jub: 0, jsb: 8, dmp: 95 },
  jsb: { abq: 160, saf: 210, ngh: 250, jub: 8, jsb: 0, dmp: 95 },
  dmp: { abq: 90, saf: 290, ngh: 200, jub: 95, jsb: 95, dmp: 0 },
};
const HOME = "dmp"; // bench workers start at the Dammam camp
const W = { km: 1, move: 80, amber: 150, unmet: 2000, saudiShortfall: 25 };

export type Plan = { assign: Record<string, string | null>; energy: number; km: number; unmet: number; amber: number; moves: number };

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

export async function optimiseCrews(surge: { siteId: string; extra: number }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const sites = await prisma.site.findMany();
  const workers = await prisma.worker.findMany({ include: { certifications: true } });
  const current = await prisma.crewAssignment.findMany({ where: { date: today } });
  const cur = new Map(current.map((c) => [c.workerId, c.siteId]));
  const demand: Record<string, number> = Object.fromEntries(sites.map((s) => [s.id, current.filter((c) => c.siteId === s.id).length]));
  demand[surge.siteId] = (demand[surge.siteId] ?? 0) + surge.extra;

  // hard constraint: eligibility (RED is never allowed); AMBER is a soft penalty
  const elig: Record<string, Record<string, "GREEN" | "AMBER" | "RED">> = {};
  for (const w of workers) { elig[w.id] = {}; for (const s of sites) elig[w.id][s.id] = evaluate(w, s, tomorrow).status; }
  const saudi = new Set(workers.filter((w) => w.saudi).map((w) => w.id));
  const target = 0.3; // Saudization share target per site (illustrative)

  const energy = (a: Record<string, string | null>) => {
    let km = 0, amber = 0, moves = 0;
    const count: Record<string, number> = {}; const sCount: Record<string, number> = {};
    for (const w of workers) {
      const site = a[w.id]; if (!site) continue;
      const from = cur.get(w.id) ?? null; // null = on the bench at the Dammam camp
      km += KM[from ?? HOME][site]; if (from !== site) moves++; // mobilising a bench worker is a move too
      if (elig[w.id][site] === "AMBER") amber++;
      count[site] = (count[site] ?? 0) + 1; if (saudi.has(w.id)) sCount[site] = (sCount[site] ?? 0) + 1;
    }
    let unmet = 0, saudiGap = 0;
    for (const s of sites) { unmet += Math.max(0, demand[s.id] - (count[s.id] ?? 0)); saudiGap += Math.max(0, Math.ceil(target * (count[s.id] ?? 0)) - (sCount[s.id] ?? 0)); }
    const over = sites.reduce((x, s) => x + Math.max(0, (count[s.id] ?? 0) - demand[s.id]), 0);
    return { energy: km * W.km + moves * W.move + amber * W.amber + unmet * W.unmet + saudiGap * W.saudiShortfall + over * W.unmet, km, unmet, amber, moves };
  };

  // baseline: keep everyone where they are; fill gaps greedily with the nearest eligible bench worker
  const greedy: Record<string, string | null> = {};
  for (const w of workers) greedy[w.id] = cur.get(w.id) && elig[w.id][cur.get(w.id)!] !== "RED" ? cur.get(w.id)! : null;
  for (const s of sites) {
    let have = workers.filter((w) => greedy[w.id] === s.id).length;
    const bench = workers.filter((w) => !greedy[w.id] && elig[w.id][s.id] !== "RED").sort((a, b) => KM[cur.get(a.id) ?? HOME][s.id] - KM[cur.get(b.id) ?? HOME][s.id]);
    while (have < demand[s.id] && bench.length) { greedy[bench.shift()!.id] = s.id; have++; }
  }

  // simulated annealing from the greedy start
  const r = rng(2011);
  const state = { ...greedy }; let e = energy(state).energy;
  let best = { ...state }; let bestE = e;
  const ids = workers.map((w) => w.id); const options = [null, ...sites.map((s) => s.id)];
  const steps = 60_000;
  for (let i = 0; i < steps; i++) {
    const T = 300 * Math.pow(0.0003, i / steps);
    const a = ids[Math.floor(r() * ids.length)];
    const undo: [string, string | null][] = [];
    if (r() < 0.5) {
      // move one worker to another site (or the bench)
      const to = options[Math.floor(r() * options.length)];
      if ((to && elig[a][to] === "RED") || state[a] === to) continue;
      undo.push([a, state[a]]); state[a] = to;
    } else {
      // swap two workers' sites — lets the search undo pairs of moves without leaving demand unmet
      const b = ids[Math.floor(r() * ids.length)];
      const sa = state[a], sb = state[b];
      if (sa === sb || (sb && elig[a][sb] === "RED") || (sa && elig[b][sa] === "RED")) continue;
      undo.push([a, sa], [b, sb]); state[a] = sb; state[b] = sa;
    }
    const ne = energy(state).energy;
    if (ne <= e || r() < Math.exp((e - ne) / T)) { e = ne; if (e < bestE) { bestE = e; best = { ...state }; } } else for (const [w, v] of undo) state[w] = v;
  }
  const mk = (a: Record<string, string | null>): Plan => ({ assign: a, ...energy(a) });
  const g = mk(greedy), o = mk(best);
  const changes = workers.filter((w) => (cur.get(w.id) ?? null) !== o.assign[w.id]).map((w) => ({ id: w.id, name: w.name, empNo: w.empNo, from: cur.get(w.id) ?? null, to: o.assign[w.id], amber: o.assign[w.id] ? elig[w.id][o.assign[w.id]!] === "AMBER" : false }));
  const blocked = workers.filter((w) => cur.get(w.id) && elig[w.id][cur.get(w.id)!] === "RED").length;
  return { sites, demand, greedy: g, optimised: o, changes, blocked, steps };
}
