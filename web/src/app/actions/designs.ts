"use server";
// Scaffold design register: approve or reject a drawing revision, or submit a new one. Refusals come back as
// a message under the form rather than an error page.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { designNeeds, licenceValid, newestFirst, nextRev, LOADS, TYPES } from "@/lib/design";
import type { ActionResult } from "@/components/ActionForm";

class Refused extends Error { constructor(en: string, public ar: string) { super(en); } }
const say = (lang: string, e: unknown): ActionResult => (e instanceof Refused ? { error: lang === "ar" ? e.ar : e.message } : { error: lang === "ar" ? "تعذّر الحفظ. حاول مرة أخرى." : "Could not save. Try again." });

const APPROVERS = ["RGS_MANAGER", "ADMIN"];
const DESIGNERS = ["SUPERVISOR", "RGS_MANAGER", "ADMIN"];

async function as(roles: string[]) {
  const s = await requireSession();
  if (isClient(s) || !roles.includes(s.user.role)) throw new Error("Not allowed");
  return s;
}
const refresh = async (scaffoldId: string) => {
  await recomputeAlerts(prisma);
  revalidatePath("/designs");
  revalidatePath(`/scaffolds/${scaffoldId}`);
};

/** Approve or reject a submitted revision. Engineered designs need an engineer with a licence in date and a calculation. */
export async function decideDesign(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await as(APPROVERS);
  try {
    const d = await prisma.scaffoldDesign.findUnique({ where: { id: String(form.get("designId") ?? "") }, include: { scaffold: true } });
    if (!d || !(await visibleSiteIds(s)).includes(d.scaffold.siteId)) throw new Refused("Design not found", "التصميم غير موجود");
    if (d.status !== "SUBMITTED") throw new Refused(`Rev ${d.rev} has already been decided`, `تم البت في المراجعة ${d.rev}`);
    if (d.designedBy === s.user.name) throw new Refused("You drew this revision. Someone else must approve or reject it.", "أنت من أعد هذه المراجعة. يجب أن يعتمدها أو يرفضها شخص آخر.");
    const decision = String(form.get("decision") ?? "");
    const comment = String(form.get("comment") ?? "").trim().slice(0, 400);
    const now = new Date();

    if (decision === "REJECT") {
      if (comment.length < 10) throw new Refused("Say what has to change, so the designer can fix it", "اذكر ما يجب تغييره ليتمكن المصمم من التصحيح");
      await prisma.scaffoldDesign.update({ where: { id: d.id }, data: { status: "REJECTED", decidedAt: now, decidedBy: s.user.name, comment } });
      await audit(s, "DESIGN_REJECTED", "Scaffold", d.scaffoldId, { rev: d.rev, comment });
      await refresh(d.scaffoldId);
      return { ok: s.lang === "ar" ? `رُفضت المراجعة ${d.rev}.` : `Rev ${d.rev} rejected. The designer has your comment.` };
    }
    if (decision !== "APPROVE") throw new Refused("Choose approve or reject", "اختر الاعتماد أو الرفض");

    let engineerId: string | null = null, calcRef: string | null = null;
    if (d.category === "ENGINEERED") {
      const eng = await prisma.designEngineer.findUnique({ where: { id: String(form.get("engineerId") ?? "") } });
      if (!eng) throw new Refused("An engineered design needs the checking engineer", "التصميم الهندسي يحتاج المهندس المراجع");
      if (!licenceValid(eng, now)) throw new Refused(`${eng.name}'s engineering licence (${eng.sceNo}) has expired. Another engineer must check it.`, `رخصة ${eng.nameAr} الهندسية (${eng.sceNo}) منتهية. يجب أن يراجعه مهندس آخر.`);
      calcRef = String(form.get("calcRef") ?? "").trim().slice(0, 60);
      if (calcRef.length < 4) throw new Refused("Give the reference of the engineer's calculation", "أدخل مرجع الحسابات الهندسية");
      engineerId = eng.id;
    }
    await prisma.$transaction([
      prisma.scaffoldDesign.updateMany({ where: { scaffoldId: d.scaffoldId, status: "APPROVED" }, data: { status: "SUPERSEDED" } }),
      prisma.scaffoldDesign.update({ where: { id: d.id }, data: { status: "APPROVED", decidedAt: now, decidedBy: s.user.name, comment, engineerId, calcRef } }),
      prisma.scaffold.update({ where: { id: d.scaffoldId }, data: { designApproved: true, drawingRef: `${d.drawingNo} rev ${d.rev}`, ...(d.scaffold.status === "DESIGN_PENDING" ? { status: "DESIGN_APPROVED" as const } : {}) } }),
    ]);
    await audit(s, "DESIGN_APPROVED", "Scaffold", d.scaffoldId, { rev: d.rev, category: d.category, engineerId, calcRef });
    await refresh(d.scaffoldId);
    return { ok: s.lang === "ar" ? `اعتُمدت المراجعة ${d.rev}.` : `Rev ${d.rev} approved.` };
  } catch (e) { return say(s.lang, e); }
}

/** Submit the next revision, for a rejected design or a change to the scaffold (height, load, type). */
export async function submitRevision(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await as(DESIGNERS);
  try {
    const sc = await prisma.scaffold.findUnique({ where: { id: String(form.get("scaffoldId") ?? "") }, include: { site: true, designs: true } });
    if (!sc || !(await visibleSiteIds(s)).includes(sc.siteId)) throw new Refused("Scaffold not found", "السقالة غير موجودة");
    if (sc.status === "REQUESTED" || sc.status === "DISMANTLED") throw new Refused("Submit the first design from the scaffold's page", "قدّم التصميم الأول من صفحة السقالة");
    const [latest] = newestFirst(sc.designs);
    if (latest?.status === "SUBMITTED") throw new Refused(`Rev ${latest.rev} is still waiting for a decision`, `المراجعة ${latest.rev} ما زالت بانتظار القرار`);
    const heightM = Math.round(Number(form.get("heightM")) * 10) / 10;
    const loadClass = String(form.get("loadClass") ?? "");
    const type = String(form.get("type") ?? "");
    if (!Number.isFinite(heightM) || heightM < 1 || heightM > 120 || !LOADS.includes(loadClass) || !TYPES.includes(type)) throw new Refused("Check the height, load class and type", "تحقق من الارتفاع وفئة الحمل والنوع");
    const shape = { type, heightM, loadClass };
    const need = designNeeds(shape, sc.site.offshore);
    const rev = nextRev(sc.designs);
    const notBuilt = ["DESIGN_PENDING", "DESIGN_APPROVED"].includes(sc.status);
    await prisma.$transaction([
      prisma.scaffoldDesign.create({ data: { scaffoldId: sc.id, rev, drawingNo: latest?.drawingNo ?? `DWG-${sc.site.code}-${sc.tagNo.slice(-4)}`, category: need.category, reasons: need.reasons, ...shape, designedBy: s.user.name, status: "SUBMITTED", submittedAt: new Date(), comment: String(form.get("comment") ?? "").trim().slice(0, 400) } }),
      // before erection the plan follows the drawing; once built, the scaffold record stays as built
      ...(notBuilt ? [prisma.scaffold.update({ where: { id: sc.id }, data: { ...shape, status: "DESIGN_PENDING", designApproved: false, drawingRef: `${latest?.drawingNo ?? `DWG-${sc.site.code}-${sc.tagNo.slice(-4)}`} rev ${rev}` } })] : []),
    ]);
    await audit(s, "DESIGN_SUBMITTED", "Scaffold", sc.id, { rev, ...shape, category: need.category });
    await refresh(sc.id);
    return { ok: s.lang === "ar" ? `قُدمت المراجعة ${rev} (${need.category === "ENGINEERED" ? "هندسية" : "قياسية"}).` : `Rev ${rev} submitted as ${need.category === "ENGINEERED" ? "an engineered" : "a standard"} design.` };
  } catch (e) { return say(s.lang, e); }
}
