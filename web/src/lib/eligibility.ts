import type { Certification, Site, Worker } from "@prisma/client";

const DAY = 86_400_000;
export type Eligibility = { status: "GREEN" | "AMBER" | "RED"; reasons: { en: string; ar: string }[] };

const CERT_AR: Record<string, string> = {
  WORK_AT_HEIGHT: "العمل على ارتفاعات", H2S: "التوعية بغاز H2S", OFFSHORE_BOSIET: "شهادة BOSIET البحرية", CSE: "دخول الأماكن المحصورة",
  SCAFFOLDER_L1: "مركّب سقالات م1", SCAFFOLDER_L2: "مركّب سقالات م2", SCAFFOLDER_L3: "مركّب سقالات م3", PERMIT_RECEIVER: "مستلم التصاريح",
  SCAFFOLD_INSPECTOR: "مفتش سقالات", INSULATION_TECH: "فني عزل", PFP_APPLICATOR: "مطبق الحماية من الحريق", HOT_WORK_SAFETY: "سلامة الأعمال الساخنة", RIGGER_L2: "مسؤول رفع م2",
};
export const certAr = (t: string) => CERT_AR[t] ?? t;
const CERT_EN: Record<string, string> = {
  WORK_AT_HEIGHT: "Work at height", H2S: "H2S", CSE: "CSE", OFFSHORE_BOSIET: "BOSIET (offshore)", SCAFFOLDER_L1: "Scaffolder L1", SCAFFOLDER_L2: "Scaffolder L2",
  SCAFFOLDER_L3: "Scaffolder L3", SCAFFOLD_INSPECTOR: "Scaffold inspector", PERMIT_RECEIVER: "Permit receiver", INSULATION_TECH: "Insulation technician",
  PFP_APPLICATOR: "Fireproofing applicator", HOT_WORK_SAFETY: "Hot work safety", RIGGER_L2: "Rigger L2",
};
export const certEn = (t: string) => CERT_EN[t] ?? t.replaceAll("_", " ");

/** Deterministic site-eligibility rules. Never decided by AI. */
export function evaluate(w: Worker & { certifications: Certification[] }, site: Pick<Site, "requiredCerts" | "code">, on: Date = new Date()): Eligibility {
  const reasons: Eligibility["reasons"] = [];
  let status: Eligibility["status"] = "GREEN";
  const t = on.getTime();
  for (const req of site.requiredCerts) {
    const valid = w.certifications.filter((c) => c.type === req).sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0];
    if (!valid) { status = "RED"; reasons.push({ en: `${certEn(req)} certificate missing (required at ${site.code})`, ar: `شهادة ${certAr(req)} غير موجودة (مطلوبة في ${site.code})` }); continue; }
    const d = Math.round((valid.expiresAt.getTime() - t) / DAY);
    if (d < 0) { status = "RED"; reasons.push({ en: `${certEn(req)} expired ${-d} day(s) ago`, ar: `شهادة ${certAr(req)} منتهية منذ ${-d} يوم` }); }
    else if (d <= 7) { if (status === "GREEN") status = "AMBER"; reasons.push({ en: `${certEn(req)} expires in ${d} day(s)`, ar: `شهادة ${certAr(req)} تنتهي خلال ${d} يوم` }); }
  }
  if (w.medicalStatus !== "FIT") { status = "RED"; reasons.push({ en: "Medical status: not fit for work at height", ar: "الحالة الطبية: غير لائق للعمل على ارتفاع" }); }
  else if (w.medicalExpiry.getTime() < t) { status = "RED"; reasons.push({ en: "Fit-for-work medical expired", ar: "انتهت شهادة اللياقة الطبية" }); }
  else if (w.medicalExpiry.getTime() - t < 7 * DAY) { if (status === "GREEN") status = "AMBER"; reasons.push({ en: "Medical expires within 7 days", ar: "الفحص الطبي ينتهي خلال 7 أيام" }); }
  if (w.iqamaExpiry.getTime() < t) { status = "RED"; reasons.push({ en: "Iqama expired", ar: "الإقامة منتهية" }); }
  return { status, reasons };
}
