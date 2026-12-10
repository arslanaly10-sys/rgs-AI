/* Demo manpower plan and subcontractors. The story: the Sadara turnaround peaks in the weeks of the 13th and
   20th and needs more scaffolders than we have, and most of ours lack the confined-space (CSE) certificate the
   unit requires; one specialist crew is booked, the rest of the gap is open. Fireproofing at Dammam picks up at
   the end of the month and the only fireproofing subcontractor's insurance has lapsed. When the turnaround
   ends, insulators come free. All subcontractor names are invented. */
import type { PrismaClient } from "@prisma/client";
import { weekStarts } from "./manpower";

export const MANPOWER_TABLES = ["subcontractBooking", "manpowerNeed", "subcontractor"] as const;

const DAY = 86_400_000;

// headcount by site and trade for the 4 weeks from this one
const NEEDS: Record<string, Record<string, [number, number, number, number]>> = {
  jub: { SCAFFOLDER: [18, 30, 26, 6], INSULATOR: [10, 22, 22, 4], SCAFFOLD_FOREMAN: [3, 4, 4, 2], HELPER: [3, 6, 6, 2], RIGGER: [2, 3, 3, 1] },
  abq: { SCAFFOLDER: [5, 5, 5, 5], INSULATOR: [8, 8, 8, 6], SCAFFOLD_FOREMAN: [2, 2, 2, 2], HELPER: [1, 1, 1, 1] },
  ngh: { SCAFFOLDER: [4, 4, 4, 4], INSULATOR: [4, 4, 4, 4], SCAFFOLD_FOREMAN: [1, 1, 1, 1], HELPER: [1, 1, 1, 1] },
  saf: { SCAFFOLDER: [4, 4, 4, 4], INSULATOR: [3, 3, 3, 3], SCAFFOLD_FOREMAN: [1, 1, 1, 1], RIGGER: [2, 2, 2, 2] },
  dmp: { FIREPROOFING_APPLICATOR: [12, 12, 16, 19], SCAFFOLDER: [3, 3, 3, 3], HELPER: [2, 2, 3, 3], SCAFFOLD_FOREMAN: [2, 2, 2, 2] },
  khb: { WATERPROOFING_APPLICATOR: [8, 8, 8, 8], SCAFFOLDER: [4, 4, 4, 4], SCAFFOLD_FOREMAN: [1, 1, 1, 1] },
  jsb: { WATERPROOFING_APPLICATOR: [4, 2, 2, 5], SCAFFOLDER: [2, 2, 2, 2] },
};
const NOTES: Record<string, string> = {
  "jub:SCAFFOLDER:1": "Turnaround peak: column and exchanger access, day and night shifts",
  "jub:INSULATOR:1": "Re-insulation after inspection windows close",
  "dmp:FIREPROOFING_APPLICATOR:2": "WP-DMP-B4-008 starts; pipe-rack steel handed over",
};

export async function seedManpower(prisma: PrismaClient) {
  const now = new Date();
  const days = (n: number) => new Date(now.getTime() + n * DAY);
  const weeks = weekStarts(now, 4);
  const sites = new Set((await prisma.site.findMany({ select: { id: true } })).map((s) => s.id));

  for (const [siteId, byTrade] of Object.entries(NEEDS)) {
    if (!sites.has(siteId)) continue;
    for (const [trade, counts] of Object.entries(byTrade)) for (let i = 0; i < 4; i++) {
      await prisma.manpowerNeed.create({ data: { siteId, trade, weekStart: weeks[i], headcount: counts[i], note: NOTES[`${siteId}:${trade}:${i}`] ?? "", updatedBy: siteId === "jub" ? "Omar Al-Qahtani" : "Faisal Al-Dossary" } });
    }
  }

  await prisma.subcontractor.createMany({ data: [
    { id: "sub-sahil", name: "Sahil Access Services (sample)", nameAr: "خدمات ساحل للوصول (عينة)", crNo: "2050118842", kind: "SPECIALIST", trades: ["SCAFFOLDER", "SCAFFOLD_FOREMAN"], certs: ["WORK_AT_HEIGHT", "H2S", "CSE", "SCAFFOLDER_L2"], rateSarHour: 58, saudiPct: 24, contact: "Khalid Al-Harbi", phone: "+966 13 800 1001", aramcoApproved: true, crExpiry: days(410), gosiExpiry: days(160), zakatExpiry: days(220), insuranceExpiry: days(190), manHours12m: 86_400, recordables12m: 0, ncrs12m: 2, onTimePct: 97, noShowPct: 1 },
    { id: "sub-najd", name: "Najd Crew Supply (sample)", nameAr: "نجد لتوريد العمالة (عينة)", crNo: "1010627731", kind: "LABOUR_SUPPLY", trades: ["HELPER", "SCAFFOLDER", "INSULATOR"], certs: ["WORK_AT_HEIGHT", "H2S"], status: "PROBATION", statusReason: "No-shows on the night shift in November", rateSarHour: 38, saudiPct: 8, contact: "Imran Qureshi", phone: "+966 11 800 2002", crExpiry: days(300), gosiExpiry: days(12), zakatExpiry: days(95), insuranceExpiry: days(140), manHours12m: 41_200, recordables12m: 1, ncrs12m: 3, onTimePct: 84, noShowPct: 9 },
    { id: "sub-ecin", name: "Eastern Coast Insulation (sample)", nameAr: "الساحل الشرقي للعزل (عينة)", crNo: "2051204417", kind: "SPECIALIST", trades: ["INSULATOR"], certs: ["WORK_AT_HEIGHT", "H2S", "CSE", "INSULATION_TECH"], rateSarHour: 61, saudiPct: 19, contact: "Yousef Al-Shammari", phone: "+966 13 800 3003", aramcoApproved: true, crExpiry: days(500), gosiExpiry: days(75), zakatExpiry: days(180), insuranceExpiry: days(260), manHours12m: 52_800, recordables12m: 0, ncrs12m: 1, onTimePct: 95, noShowPct: 2 },
    { id: "sub-wafra", name: "Al-Wafra Fireproofing (sample)", nameAr: "الوفرة للحماية من الحريق (عينة)", crNo: "2050993310", kind: "SPECIALIST", trades: ["FIREPROOFING_APPLICATOR", "HELPER"], certs: ["WORK_AT_HEIGHT", "H2S", "PFP_APPLICATOR"], rateSarHour: 66, saudiPct: 15, contact: "Majed Al-Otaibi", phone: "+966 13 800 4004", crExpiry: days(250), gosiExpiry: days(60), zakatExpiry: days(120), insuranceExpiry: days(-3), manHours12m: 23_600, recordables12m: 0, ncrs12m: 2, onTimePct: 91, noShowPct: 3 },
    { id: "sub-gulfrope", name: "Gulf Rope Access (sample)", nameAr: "الخليج للوصول بالحبال (عينة)", crNo: "2052310058", kind: "SPECIALIST", trades: ["RIGGER", "SCAFFOLDER"], certs: ["WORK_AT_HEIGHT", "H2S", "RIGGER_L2", "OFFSHORE_BOSIET"], status: "SUSPENDED", statusReason: "Lost-time injury at SAF-OP7 in October; investigation open", rateSarHour: 72, saudiPct: 12, contact: "Nasser Al-Mutairi", phone: "+966 13 800 5005", aramcoApproved: true, crExpiry: days(330), gosiExpiry: days(90), zakatExpiry: days(150), insuranceExpiry: days(200), manHours12m: 48_600, recordables12m: 2, ncrs12m: 0, onTimePct: 93, noShowPct: 2 },
  ] });

  const w1 = weeks[1], w3 = weeks[3];
  await prisma.subcontractBooking.createMany({ data: [
    { number: "SCB-26-014", subcontractorId: "sub-sahil", siteId: "jub", trade: "SCAFFOLDER", headcount: 10, from: w1, to: new Date(weeks[2].getTime() + 5 * DAY), rateSarHour: 58, status: "CONFIRMED", poNo: "PO-4611", requestedBy: "Omar Al-Qahtani", createdAt: days(-9) },
    { number: "SCB-26-012", subcontractorId: "sub-najd", siteId: "jub", trade: "HELPER", headcount: 4, from: days(-24), to: new Date(weeks[2].getTime() + 5 * DAY), rateSarHour: 38, status: "ON_SITE", poNo: "PO-4552", requestedBy: "Omar Al-Qahtani", createdAt: days(-30) },
    { number: "SCB-26-011", subcontractorId: "sub-ecin", siteId: "abq", trade: "INSULATOR", headcount: 4, from: days(-60), to: days(-12), rateSarHour: 61, status: "RELEASED", poNo: "PO-4470", requestedBy: "Faisal Al-Dossary", createdAt: days(-66) },
    { number: "SCB-26-015", subcontractorId: "sub-sahil", siteId: "dmp", trade: "SCAFFOLD_FOREMAN", headcount: 1, from: w3, to: new Date(w3.getTime() + 13 * DAY), rateSarHour: 58, status: "REQUESTED", requestedBy: "Faisal Al-Dossary", createdAt: days(-1) },
  ] });
}
