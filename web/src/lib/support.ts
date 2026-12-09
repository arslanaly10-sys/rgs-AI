// Support desk rules shared by the ticket actions, the concierge agent, the RGS intake queue and tests.
export const SLA_HOURS: Record<string, { response: number; resolve: number }> = {
  P1: { response: 0.5, resolve: 4 }, P2: { response: 2, resolve: 24 }, P3: { response: 8, resolve: 72 }, P4: { response: 24, resolve: 120 },
};
export const PRIORITY_LABEL: Record<string, [string, string]> = {
  P1: ["P1 · safety / work stopped", "P1 · سلامة / توقف العمل"], P2: ["P2 · work at risk", "P2 · العمل معرض للخطر"], P3: ["P3 · normal", "P3 · عادي"], P4: ["P4 · question", "P4 · استفسار"],
};
export const CATEGORY_LABEL: Record<string, [string, string]> = {
  SITE: ["Site / field", "الموقع / الميدان"], PORTAL: ["Portal or login", "البوابة أو الدخول"], COMMERCIAL: ["Invoice / commercial", "الفواتير / التجاري"], HSE: ["Health & safety", "الصحة والسلامة"],
  ACCESS: ["Gate access / badges", "الدخول / البطاقات"], DOCUMENTS: ["Documents & certificates", "المستندات والشهادات"], OTHER: ["Other", "أخرى"],
};
export const ASSIGNEE: Record<string, string> = {
  SITE: "Sameer Khan (Project manager)", PORTAL: "Faisal Al-Dossary (Portal administrator)", COMMERCIAL: "Tariq Mahmood (Quantity surveyor)", HSE: "Nasser Al-Qahtani (HSE manager)",
  ACCESS: "Noura Al-Shehri (HR & badges)", DOCUMENTS: "Mariam Al-Shehri (Document controller)", OTHER: "Faisal Al-Dossary (Portal administrator)",
};

const RULES: [RegExp, string][] = [
  [/unsafe|injur|fall|fell|collapse|red tag|stop work|fire|gas|خطر|إصابة|سقوط|حريق/i, "HSE"],
  [/invoice|payment|vat|zatca|valuation|po |purchase order|ariba|فاتورة|دفع|مستخلص/i, "COMMERCIAL"],
  [/badge|gate|access card|rfid|muster|بطاقة|بوابة|دخول/i, "ACCESS"],
  [/login|password|sso|portal|page|error|slow|دخول|كلمة المرور|البوابة/i, "PORTAL"],
  [/certificate|drawing|document|itp|method statement|شهادة|مستند|رسم/i, "DOCUMENTS"],
  [/scaffold|insulation|tag|crew|site|platform|سقالة|عزل|طاقم/i, "SITE"],
];
/** Rule-based triage — the concierge agent uses this when no AI key is set, and as a guard-rail when one is. */
export function triage(text: string, requested?: string) {
  const category = RULES.find(([re]) => re.test(text))?.[1] ?? "OTHER";
  let priority = requested && SLA_HOURS[requested] ? requested : "P3";
  if (category === "HSE" && /unsafe|injur|fall|fell|collapse|stop work|fire|gas|إصابة|سقوط|حريق/i.test(text)) priority = "P1";
  else if (/urgent|today|asap|blocked|stopped|عاجل|متوقف/i.test(text) && priority > "P2") priority = "P2";
  return { category, priority, assignee: ASSIGNEE[category], slaHours: SLA_HOURS[priority].resolve };
}
export type TicketMsg = { at: string; from: string; side: "CLIENT" | "RGS" | "AGENT"; text: string };
/** Hours left to the resolve target (negative = breached). */
export const slaLeft = (t: { createdAt: Date; slaHours: number; resolvedAt: Date | null }, now = new Date()) =>
  Math.round(((t.createdAt.getTime() + t.slaHours * 3_600_000 - (t.resolvedAt ?? now).getTime()) / 3_600_000) * 10) / 10;
