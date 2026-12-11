// The client's morning briefing, written by the daily-briefing agent from rule-based facts.
// Deterministic so every number can be traced; the wording is fixed so it works with no API key.
import { tx } from "./sample-ar";
import type { PrismaClient } from "@prisma/client";
import type { SiteHealth } from "./health";
import type { SignOff } from "./signoffs";
import { cuiFor } from "./cui";

/** "1 item" / "3 items": plain English plurals in place of "item(s)". */
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export type BriefItem = { en: string; ar: string; href: string; tone: "bad" | "warn" | "good" | "info" };
export type Briefing = { headlineEn: string; headlineAr: string; counts: { projects: number; red: number; amber: number; green: number; toSign: number; lateDeps: number }; before: BriefItem[]; during: BriefItem[]; after: BriefItem[]; agents: { actions: number; hours: number; escalated: number } };

export async function buildBriefing(prisma: PrismaClient, siteIds: string[], health: SiteHealth[], signoffs: SignOff[], clientVisibleOnly = true, audience: "client" | "rgs" = "client"): Promise<Briefing> {
  const rgs = audience === "rgs";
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
  for (const d of late.slice(0, 2)) before.push({ en: `${rgs ? "Late from the client" : "Late on your side"}: ${d.title} (due ${d.dueAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })})`, ar: `${rgs ? "متأخر من العميل" : "متأخر من جانبكم"}: ${tx(d.title, true)}`, href: "/dependencies", tone: "bad" });
  if (deps.length - late.length > 0) before.push({ en: rgs ? `${n(deps.length - late.length, "more client dependency", "more client dependencies")} due this period` : `${n(deps.length - late.length, "more item")} RGS needs from you this period`, ar: rgs ? `${deps.length - late.length} اعتماديات أخرى على العملاء مستحقة هذه الفترة` : `${deps.length - late.length} بنود أخرى تحتاجها RGS منكم`, href: "/dependencies", tone: "warn" });
  if (mob.length) before.push({ en: `${n(mob.length, "mobilisation step")} still open before full start`, ar: `${mob.length} خطوات تجهيز مفتوحة`, href: "/lifecycle", tone: "info" });
  for (const m of upcomingMs) before.push({ en: `RGS commitment due ${m.dueAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}: ${m.title}`, ar: `التزام RGS: ${tx(m.title, true)}`, href: "/milestones", tone: "info" });

  // during: safety, quality, progress
  const during: BriefItem[] = [];
  if (sum("redTags")) during.push({ en: `${n(sum("redTags"), "scaffold")} on a red tag: do not use until re-inspected`, ar: `${sum("redTags")} سقالة ببطاقة حمراء: لا تستخدم`, href: "/scaffolds", tone: "bad" });
  if (sum("inspDue")) during.push({ en: `${n(sum("inspDue"), "scaffold inspection")} due: booked by the agent`, ar: `${sum("inspDue")} فحوصات سقالات مستحقة: حجزها الوكيل`, href: "/inspections", tone: "warn" });
  if (sum("openNcr")) during.push({ en: `${n(sum("openNcr"), "open NCR")}, ${n(sum("qaHolds"), "QA hold")}`, ar: `${sum("openNcr")} عدم مطابقة مفتوح، ${sum("qaHolds")} إيقاف جودة`, href: "/findings", tone: "warn" });
  if (cuiRisk) during.push({ en: `${n(cuiRisk, "insulated item")} with CUI conditions: inspection requested`, ar: `${cuiRisk} بنود عزل بظروف تآكل: طُلب الفحص`, href: "/cui", tone: "bad" });
  if (sum("incidents30")) during.push({ en: `${n(sum("incidents30"), "HSE event")} in 30 days, ${n(sum("openCapa"), "action")} open`, ar: `${sum("incidents30")} أحداث سلامة خلال 30 يوماً`, href: "/hse", tone: sum("openCapa") ? "warn" : "info" });
  if (!during.length) during.push({ en: "No safety or quality issues open", ar: "لا توجد مشاكل سلامة أو جودة مفتوحة", href: "/hse", tone: "good" });

  // after: handover and close-out
  const after: BriefItem[] = [];
  const ho = signoffs.filter((x) => x.kind === "HANDOVER");
  if (ho.length) after.push({ en: rgs ? `${n(ho.length, "package")} waiting for the client to accept handover` : `${n(ho.length, "package")} ready for your handover acceptance`, ar: rgs ? `${ho.length} حزم بانتظار قبول العميل للتسليم` : `${ho.length} حزم جاهزة لقبول التسليم`, href: "/handover", tone: "warn" });
  if (punchA) after.push({ en: `${n(punchA, "category-A punch item")} to close before handover`, ar: `${punchA} ملاحظات فئة A قبل التسليم`, href: "/handover", tone: "warn" });
  if (docsIfr) after.push({ en: rgs ? `${n(docsIfr, "document")} waiting for a client review code` : `${n(docsIfr, "document")} waiting for your review code`, ar: rgs ? `${docsIfr} وثائق بانتظار رمز مراجعة العميل` : `${docsIfr} وثائق بانتظار مراجعتكم`, href: "/docreview", tone: "info" });
  if (!after.length) after.push({ en: "Nothing pending for close-out", ar: "لا شيء معلق للإغلاق", href: "/handover", tone: "good" });

  const red = health.filter((h) => h.overall === "RED").length;
  const amber = health.filter((h) => h.overall === "AMBER").length;
  const headlineEn = rgs
    ? `${n(health.length, "site")}: ${red ? `${red} red, ` : ""}${amber ? `${amber} amber, ` : ""}${health.length - red - amber} green. ${n(signoffs.length, "item")} ${signoffs.length === 1 ? "waits" : "wait"} for client signatures${late.length ? `, and ${n(late.length, "client dependency", "client dependencies")} ${late.length === 1 ? "is" : "are"} late` : ""}.`
    : `${n(health.length, "project")}: ${red ? `${red} red, ` : ""}${amber ? `${amber} amber, ` : ""}${health.length - red - amber} green. ${n(signoffs.length, "item")} ${signoffs.length === 1 ? "waits" : "wait"} for your signature${late.length ? `, and ${n(late.length, "dependency", "dependencies")} on your side ${late.length === 1 ? "is" : "are"} late` : ""}.`;
  const headlineAr = rgs
    ? `${health.length} مواقع: ${red} أحمر، ${amber} أصفر، ${health.length - red - amber} أخضر. ${signoffs.length} بنود بانتظار توقيع العملاء${late.length ? `، و${late.length} اعتماديات متأخرة من العملاء` : ""}.`
    : `${health.length} مشاريع: ${red} أحمر، ${amber} أصفر، ${health.length - red - amber} أخضر. ${signoffs.length} بنود بانتظار توقيعكم${late.length ? `، و${late.length} اعتماديات متأخرة من جانبكم` : ""}.`;
  return { headlineEn, headlineAr, counts: { projects: health.length, red, amber, green: health.length - red - amber, toSign: signoffs.length, lateDeps: late.length }, before, during, after, agents: { actions: acts.length, hours: Math.round(acts.filter((a) => a.status !== "UNDONE").reduce((t, a) => t + a.minutesSaved, 0) / 60), escalated: acts.filter((a) => a.status === "ESCALATED").length } };
}
