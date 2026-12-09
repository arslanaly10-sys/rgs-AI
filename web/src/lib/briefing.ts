// The client's morning briefing, written by the daily-briefing agent from rule-based facts.
// Deterministic so every number can be traced; the wording is fixed so it works with no API key.
import type { PrismaClient } from "@prisma/client";
import type { SiteHealth } from "./health";
import type { SignOff } from "./signoffs";
import { cuiFor } from "./cui";

export type BriefItem = { en: string; ar: string; href: string; tone: "bad" | "warn" | "good" | "info" };
export type Briefing = { headlineEn: string; headlineAr: string; before: BriefItem[]; during: BriefItem[]; after: BriefItem[]; agents: { actions: number; hours: number; escalated: number } };

export async function buildBriefing(prisma: PrismaClient, siteIds: string[], health: SiteHealth[], signoffs: SignOff[], clientVisibleOnly = true): Promise<Briefing> {
  const day = new Date(Date.now() - 86400000);
  const [deps, mob, punchA, docsIfr, insTags, ncrRefs, punchRefs, acts, upcomingMs] = await Promise.all([
    prisma.commitment.findMany({ where: { siteId: { in: siteIds }, kind: "DEPENDENCY", party: "CLIENT", status: { not: "DONE" } }, orderBy: { dueAt: "asc" } }),
    prisma.mobilisationItem.findMany({ where: { siteId: { in: siteIds }, phase: { in: ["PRE_MOB", "MOBILISE"] }, status: { notIn: ["DONE", "NA"] } } }),
    prisma.punchItem.count({ where: { siteId: { in: siteIds }, category: "A", status: "OPEN" } }),
    prisma.docRecord.count({ where: { siteId: { in: siteIds }, status: "IFR" } }),
    prisma.assetTag.findMany({ where: { siteId: { in: siteIds }, service: "INSULATION", status: { not: "REMOVED" } } }),
    prisma.ncr.findMany({ where: { status: { not: "CLOSED" } }, select: { ref: true } }),
    prisma.punchItem.findMany({ where: { status: "OPEN" }, select: { ref: true } }),
    prisma.agentAction.findMany({ where: { siteId: { in: siteIds }, at: { gte: day }, ...(clientVisibleOnly ? { clientVisible: true } : {}) }, select: { minutesSaved: true, status: true } }),
    prisma.commitment.findMany({ where: { siteId: { in: siteIds }, kind: "COMMITMENT", status: { not: "DONE" }, dueAt: { lte: new Date(Date.now() + 7 * 86400000) } }, orderBy: { dueAt: "asc" }, take: 3 }),
  ]);
  const wet = new Set([...ncrRefs, ...punchRefs].map((x) => x.ref).filter(Boolean));
  const cuiRisk = insTags.filter((t) => cuiFor(t, wet, false).level === "RISK").length;
  const sum = (k: keyof SiteHealth["counts"]) => health.reduce((a, h) => a + h.counts[k], 0);
  const late = deps.filter((d) => d.dueAt < new Date());

  // before the work: what must be in place
  const before: BriefItem[] = [];
  for (const d of late.slice(0, 2)) before.push({ en: `Late on your side: ${d.title} (due ${d.dueAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })})`, ar: `متأخر من جانبكم: ${d.title}`, href: "/dependencies", tone: "bad" });
  if (deps.length - late.length > 0) before.push({ en: `${deps.length - late.length} more item(s) RGS needs from you this period`, ar: `${deps.length - late.length} بنود أخرى تحتاجها RGS منكم`, href: "/dependencies", tone: "warn" });
  if (mob.length) before.push({ en: `${mob.length} mobilisation step(s) still open before full start`, ar: `${mob.length} خطوات تجهيز مفتوحة`, href: "/lifecycle", tone: "info" });
  for (const m of upcomingMs) before.push({ en: `RGS commitment due ${m.dueAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}: ${m.title}`, ar: `التزام RGS: ${m.title}`, href: "/milestones", tone: "info" });

  // during: safety, quality, progress
  const during: BriefItem[] = [];
  if (sum("redTags")) during.push({ en: `${sum("redTags")} scaffold(s) on RED tag — do not use until re-inspected`, ar: `${sum("redTags")} سقالة ببطاقة حمراء — لا تستخدم`, href: "/scaffolds", tone: "bad" });
  if (sum("inspDue")) during.push({ en: `${sum("inspDue")} scaffold inspection(s) due — booked by the agent`, ar: `${sum("inspDue")} فحوصات سقالات مستحقة — حجزها الوكيل`, href: "/inspections", tone: "warn" });
  if (sum("openNcr")) during.push({ en: `${sum("openNcr")} open NCR(s), ${sum("qaHolds")} QA hold(s)`, ar: `${sum("openNcr")} عدم مطابقة مفتوح، ${sum("qaHolds")} إيقاف جودة`, href: "/findings", tone: "warn" });
  if (cuiRisk) during.push({ en: `${cuiRisk} insulated item(s) with CUI conditions — inspection requested`, ar: `${cuiRisk} بنود عزل بظروف تآكل — طُلب الفحص`, href: "/cui", tone: "bad" });
  if (sum("incidents30")) during.push({ en: `${sum("incidents30")} HSE event(s) in 30 days, ${sum("openCapa")} action(s) open`, ar: `${sum("incidents30")} أحداث سلامة خلال 30 يوماً`, href: "/hse", tone: sum("openCapa") ? "warn" : "info" });
  if (!during.length) during.push({ en: "No safety or quality issues open", ar: "لا توجد مشاكل سلامة أو جودة مفتوحة", href: "/hse", tone: "good" });

  // after: handover and close-out
  const after: BriefItem[] = [];
  const ho = signoffs.filter((x) => x.kind === "HANDOVER");
  if (ho.length) after.push({ en: `${ho.length} package(s) ready for your handover acceptance`, ar: `${ho.length} حزم جاهزة لقبول التسليم`, href: "/handover", tone: "warn" });
  if (punchA) after.push({ en: `${punchA} category-A punch item(s) to close before handover`, ar: `${punchA} ملاحظات فئة A قبل التسليم`, href: "/handover", tone: "warn" });
  if (docsIfr) after.push({ en: `${docsIfr} document(s) waiting for your review code`, ar: `${docsIfr} وثائق بانتظار مراجعتكم`, href: "/docreview", tone: "info" });
  if (!after.length) after.push({ en: "Nothing pending for close-out", ar: "لا شيء معلق للإغلاق", href: "/handover", tone: "good" });

  const red = health.filter((h) => h.overall === "RED").length;
  const amber = health.filter((h) => h.overall === "AMBER").length;
  const headlineEn = `${health.length} project(s): ${red ? `${red} red, ` : ""}${amber ? `${amber} amber, ` : ""}${health.length - red - amber} green. ${signoffs.length} item(s) wait for your signature${late.length ? `, ${late.length} dependency(ies) on your side are late` : ""}.`;
  const headlineAr = `${health.length} مشاريع: ${red} أحمر، ${amber} أصفر، ${health.length - red - amber} أخضر. ${signoffs.length} بنود بانتظار توقيعكم${late.length ? `، و${late.length} اعتماديات متأخرة من جانبكم` : ""}.`;
  return { headlineEn, headlineAr, before, during, after, agents: { actions: acts.length, hours: Math.round(acts.filter((a) => a.status !== "UNDONE").reduce((t, a) => t + a.minutesSaved, 0) / 60), escalated: acts.filter((a) => a.status === "ESCALATED").length } };
}
