/* Demo design register, built from the scaffolds already in the database so it also fits a live demo whose
   scaffolds have moved on. The story: most designs are approved in two or three days, but the Safaniyah
   turnaround is held up by one waiting six days; Dammam started erecting on rev A before anyone approved it;
   a Corniche tower scaffold over 20 m was put up with no design on file; one Jubail mobile tower was built
   higher than its drawing; and one design engineer's licence runs out this month. Engineer names are invented. */
import type { PrismaClient } from "@prisma/client";
import { designNeeds } from "./design";

export const DESIGN_TABLES = ["scaffoldDesign", "designEngineer"] as const;

const DAY = 86_400_000;
const PLANNED = ["REQUESTED"];

export async function seedDesigns(prisma: PrismaClient) {
  const now = Date.now();
  const at = (d: number, h = 9) => new Date(Math.floor((now + d * DAY) / DAY) * DAY + (h - 3) * 3_600_000);
  await prisma.designEngineer.createMany({ data: [
    { id: "eng-mutairi", name: "Eng. Khalid Al-Mutairi", nameAr: "م. خالد المطيري", title: "Temporary works engineer, RGS", sceNo: "SCE 418 27", sceExpiry: at(290) },
    { id: "eng-nair", name: "Eng. Priya Nair", nameAr: "م. بريا ناير", title: "Structural engineer, RGS design office", sceNo: "SCE 522 90", sceExpiry: at(12) },
    { id: "eng-haddad", name: "Eng. Tariq Haddad", nameAr: "م. طارق حداد", title: "Structural engineer, consultant", sceNo: "SCE 388 61", sceExpiry: at(-20) },
  ] });

  const scaffolds = await prisma.scaffold.findMany({ include: { site: { select: { code: true, offshore: true } } }, orderBy: { tagNo: "asc" } });
  let k = 0;
  for (const sc of scaffolds) {
    if (PLANNED.includes(sc.status) || sc.id === "khb-t1-sc-0001") continue; // nothing drawn yet; the Corniche one is the finding
    k++;
    const need = designNeeds(sc, sc.site.offshore);
    const drawingNo = `DWG-${sc.site.code}-${sc.tagNo.slice(-4)}`;
    const engineerId = need.category === "ENGINEERED" ? (k % 3 === 0 ? "eng-nair" : "eng-mutairi") : null;
    const base = { scaffoldId: sc.id, drawingNo, category: need.category, reasons: need.reasons, type: sc.type, heightM: sc.heightM, loadClass: sc.loadClass, designedBy: k % 2 ? "RGS design office" : "Ahmed Al-Harbi" };
    const eng = engineerId ? { engineerId, calcRef: `CALC-${sc.site.code}-${sc.tagNo.slice(-4)}` } : {};
    const start = (sc.erectedAt ?? sc.createdAt).getTime();
    const sub = new Date(Math.min(start, now - 3 * DAY) - (6 + (k % 5)) * DAY);
    const turn = 1 + (k % 4);

    // waiting for a decision
    if (sc.status === "DESIGN_PENDING" || (sc.status === "ERECTING" && !sc.designApproved)) {
      const waiting = sc.id === "saf-op7-sc-0008" ? 6 : sc.id === "dmp-b4-sc-0002" ? 2 : 1 + (k % 3);
      if (sc.id === "abq-p3-sc-0012") {
        await prisma.scaffoldDesign.create({ data: { ...base, rev: "A", status: "REJECTED", submittedAt: at(-9), decidedAt: at(-7, 14), decidedBy: "Omar Al-Qahtani", comment: "Ties stop short of the column at the top two lifts. Tie every 4 m and show the base on the concrete plinth." } });
        await prisma.scaffoldDesign.create({ data: { ...base, rev: "B", status: "SUBMITTED", submittedAt: at(-2, 11) } });
      } else {
        await prisma.scaffoldDesign.create({ data: { ...base, rev: "A", status: "SUBMITTED", submittedAt: at(-waiting, 10) } });
      }
      await prisma.scaffold.update({ where: { id: sc.id }, data: { drawingRef: `${drawingNo} rev ${sc.id === "abq-p3-sc-0012" ? "B" : "A"}` } });
      continue;
    }

    // approved; every fifth one went round twice
    const tooTall = sc.id === "jub-u12-sc-0004";
    const approved = { ...base, ...eng, heightM: tooTall ? 24 : sc.heightM, status: "APPROVED", decidedBy: "Omar Al-Qahtani" };
    let rev = "A";
    if (k % 5 === 0) {
      await prisma.scaffoldDesign.create({ data: { ...base, rev: "A", status: "REJECTED", submittedAt: sub, decidedAt: new Date(sub.getTime() + DAY), decidedBy: "Omar Al-Qahtani", comment: "Base plates on grating: add sole boards and show the load path to the beam." } });
      rev = "B";
    }
    const subB = rev === "B" ? new Date(sub.getTime() + 2 * DAY) : sub;
    await prisma.scaffoldDesign.create({ data: { ...approved, rev, submittedAt: subB, decidedAt: new Date(subB.getTime() + turn * DAY) } });
    await prisma.scaffold.update({ where: { id: sc.id }, data: { drawingRef: `${drawingNo} rev ${rev}` } });
  }
}
