import { prisma } from "./db";
import { evaluate } from "./eligibility";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const key = (d: Date) => startOfDay(d).toISOString().slice(0, 10);

export const LIFECYCLE = [
  { k: "planning", en: "Requested / design", ar: "طلب / تصميم", st: ["REQUESTED", "DESIGN_PENDING", "DESIGN_APPROVED"] },
  { k: "erecting", en: "Erecting", ar: "قيد النصب", st: ["ERECTING"] },
  { k: "awaiting", en: "Awaiting inspection", ar: "بانتظار الفحص", st: ["INSPECTION_PENDING"] },
  { k: "active", en: "Active (tagged)", ar: "نشطة (ببطاقة)", st: ["ACTIVE"] },
  { k: "change", en: "Modify / dismantle", ar: "تعديل / فك", st: ["MODIFICATION", "DISMANTLE_REQUESTED"] },
] as const;

export async function insights(siteIds: string[], days: number, opts: { client: boolean; orgId?: string }) {
  const now = new Date();
  // window = the last N complete days (today's shift reports are not filed yet)
  const from = startOfDay(new Date(now.getTime() - days * DAY));
  const dayKeys = Array.from({ length: days }, (_, i) => key(new Date(from.getTime() + i * DAY)));

  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, include: { contract: { include: { client: true } } }, orderBy: { code: "asc" } });
  const scaffolds = await prisma.scaffold.findMany({ where: { siteId: { in: siteIds } } });
  const live = scaffolds.filter((s) => s.status !== "DISMANTLED");

  // ---- scaffolds
  const lifecycle = LIFECYCLE.map((g) => ({ ...g, value: live.filter((s) => (g.st as readonly string[]).includes(s.status)).length }));
  const inUse = scaffolds.filter((s) => s.inUse);
  const tagState = (s: (typeof scaffolds)[number]) => {
    if (!s.tagExpiresAt || s.tagExpiresAt < now || s.tagColor === "RED") return "expired";
    if (s.inspectionDue) return "due";
    if (s.tagExpiresAt.getTime() - now.getTime() < 2 * DAY) return "expiring";
    return s.tagColor === "YELLOW" ? "yellow" : "green";
  };
  const tags = { green: 0, yellow: 0, expiring: 0, due: 0, expired: 0 };
  inUse.forEach((s) => tags[tagState(s) as keyof typeof tags]++);
  const compliant = tags.green + tags.yellow + tags.expiring;
  const compliancePct = inUse.length ? (compliant / inUse.length) * 100 : 100;
  const volumeM3 = live.reduce((a, s) => a + s.volumeM3, 0);

  // ---- inspections per day by result
  const insp = await prisma.inspection.findMany({ where: { scaffold: { siteId: { in: siteIds } }, signedAt: { gte: from, lt: startOfDay(now) } }, select: { signedAt: true, result: true, coSignedAt: true } });
  const inspDaily = { GREEN: dayKeys.map(() => 0), YELLOW: dayKeys.map(() => 0), RED: dayKeys.map(() => 0) };
  insp.forEach((i) => { const ix = dayKeys.indexOf(key(i.signedAt)); if (ix >= 0 && i.result !== "NONE") inspDaily[i.result as "GREEN"][ix]++; });

  // ---- progress
  const reports = await prisma.siteReport.findMany({ where: { siteId: { in: siteIds }, date: { gte: from, lt: startOfDay(now) } } });
  const prog = { erected: dayKeys.map(() => 0), dismantled: dayKeys.map(() => 0), insulation: dayKeys.map(() => 0), manHours: dayKeys.map(() => 0) };
  reports.forEach((r) => { const ix = dayKeys.indexOf(key(r.date)); if (ix < 0) return; prog.erected[ix] += r.erectedM3; prog.dismantled[ix] += r.dismantledM3; prog.insulation[ix] += r.insulationM2; prog.manHours[ix] += r.manHours; });
  const delayBySite = sites.map((s) => ({ site: s, hours: reports.filter((r) => r.siteId === s.id).reduce((a, r) => a + r.delayHours, 0), events: reports.filter((r) => r.siteId === s.id && r.delayHours > 0).length }));
  const manHoursByClient = new Map<string, number>();
  reports.forEach((r) => { const c = sites.find((s) => s.id === r.siteId)!.contract.client.name; manHoursByClient.set(c, (manHoursByClient.get(c) ?? 0) + r.manHours); });

  // ---- workforce (today's crews)
  const today = startOfDay(now);
  const crew = await prisma.crewAssignment.findMany({ where: { siteId: { in: siteIds }, date: today }, include: { worker: { include: { certifications: true } } } });
  const elig = sites.map((s) => {
    const c = crew.filter((x) => x.siteId === s.id);
    const st = c.map((x) => evaluate(x.worker, s, today).status);
    return { site: s, green: st.filter((x) => x === "GREEN").length, amber: st.filter((x) => x === "AMBER").length, red: st.filter((x) => x === "RED").length, saudi: c.filter((x) => x.worker.saudi).length, total: c.length };
  });
  const crewTotal = crew.length;
  const crewSaudi = crew.filter((c) => c.worker.saudi).length;
  const workers = opts.client ? null : await prisma.worker.findMany({ select: { saudi: true, certifications: { select: { expiresAt: true } } } });
  const certsExpiring30 = workers ? workers.reduce((a, w) => a + w.certifications.filter((c) => c.expiresAt > now && c.expiresAt.getTime() - now.getTime() < 30 * DAY).length, 0) : 0;

  // ---- commercial
  const variations = await prisma.variation.findMany({ where: { siteId: { in: siteIds }, ...(opts.client ? { status: { not: "AI_DRAFT" } } : {}) }, include: { site: true, contract: { include: { client: true } } }, orderBy: { createdAt: "desc" } });
  const requests = await prisma.clientRequest.findMany({ where: { siteId: { in: siteIds }, ...(opts.client && opts.orgId ? { orgId: opts.orgId } : {}) }, include: { site: true }, orderBy: { createdAt: "desc" } });

  // ---- materials (RGS only)
  let lossByLoc: { label: string; sar: number }[] = [];
  if (!opts.client) {
    const locs = await prisma.location.findMany({ where: { OR: [{ siteId: { in: siteIds } }, { kind: "YARD" }] }, include: { site: true, stock: { include: { item: true } } } });
    lossByLoc = locs.map((l) => ({ label: l.site?.code ?? l.name, sar: l.stock.reduce((a, st) => a + (st.countedQty != null ? Math.max(0, st.expectedQty - st.countedQty) * st.item.unitCostSar : 0), 0) })).sort((a, b) => b.sar - a.sar);
  }

  // ---- alerts
  const alerts = await prisma.alert.findMany({ where: { resolved: false, OR: [{ siteId: { in: siteIds } }, ...(opts.client ? [] : [{ siteId: null }])] }, select: { severity: true, kind: true } });

  // ---- per-site scorecard
  const scorecard = sites.map((s) => {
    const sc = scaffolds.filter((x) => x.siteId === s.id);
    const u = sc.filter((x) => x.inUse);
    const ok = u.filter((x) => ["green", "yellow", "expiring"].includes(tagState(x))).length;
    const e = elig.find((x) => x.site.id === s.id)!;
    return {
      site: s, active: sc.filter((x) => x.status === "ACTIVE").length, inUse: u.length, compliance: u.length ? (ok / u.length) * 100 : 100,
      due: sc.filter((x) => x.inspectionDue || (x.tagExpiresAt && x.tagExpiresAt < now && x.inUse)).length,
      crew: e.total, ineligible: e.red, delay: delayBySite.find((d) => d.site.id === s.id)!.hours,
      openReq: requests.filter((r) => r.siteId === s.id && r.status !== "CLOSED").length,
      loss: lossByLoc.find((l) => l.label === s.code)?.sar ?? 0,
    };
  });

  return {
    dayKeys, sites, lifecycle, dismantled: scaffolds.length - live.length, tags, inUse: inUse.length, compliancePct, volumeM3, liveCount: live.length,
    inspDaily, inspTotal: insp.length, coSigned: insp.filter((i) => i.coSignedAt).length,
    prog, delayBySite, manHoursByClient: [...manHoursByClient.entries()].map(([name, v]) => ({ name, v })),
    elig, crewTotal, crewSaudi, certsExpiring30, workforceTotal: workers?.length ?? 0, workforceSaudi: workers?.filter((w) => w.saudi).length ?? 0,
    variations, requests, lossByLoc, alerts, scorecard,
  };
}
