// DEMO replicas of scaffold inspection checklists, modelled on the publicly described structure of
// Saudi Aramco forms 9614 (base-supported), 9615 (mobile) and 9616 (underhung). NOT the official forms.
export type CheckItem = { id: string; en: string; ar: string; critical: boolean };

const COMMON: CheckItem[] = [
  { id: "drawing", en: "Approved drawing available and matches as-built", ar: "الرسم المعتمد متوفر ويطابق المنفّذ", critical: true },
  { id: "platform", en: "Platforms fully boarded, boards secured, no gaps over 25 mm", ar: "المنصات مكتملة الألواح ومثبتة دون فجوات تزيد عن 25 مم", critical: true },
  { id: "guardrail", en: "Top rail, mid rail and toe boards on all open sides", ar: "الحاجز العلوي والأوسط وألواح الحافة على كل الجوانب المفتوحة", critical: true },
  { id: "access", en: "Safe access ladder secured and extending 1 m above platform", ar: "سلم وصول آمن ومثبت ويرتفع مترًا فوق المنصة", critical: true },
  { id: "bracing", en: "Bracing installed per design; couplers tight", ar: "التدعيم مركّب حسب التصميم والوصلات مشدودة", critical: true },
  { id: "ties", en: "Ties / anchors installed at required intervals", ar: "الروابط والمثبتات مركبة على المسافات المطلوبة", critical: true },
  { id: "load", en: "Load class marked on tag and not exceeded", ar: "فئة الحمل موضحة على البطاقة وغير متجاوزة", critical: false },
  { id: "clearance", en: "Clearance from live electrical lines and hot surfaces", ar: "مسافة آمنة من الخطوط الكهربائية والأسطح الساخنة", critical: true },
  { id: "housekeeping", en: "Platforms free of debris and loose material", ar: "المنصات خالية من المخلفات والمواد السائبة", critical: false },
  { id: "tagholder", en: "Tag holder fitted at each access point", ar: "حامل البطاقة مركب عند كل نقطة وصول", critical: false },
];

export const CHECKLISTS: Record<string, { form: string; en: string; ar: string; items: CheckItem[] }> = {
  BASE_SUPPORTED: {
    form: "9614", en: "Base-supported scaffold checklist (demo replica of 9614)", ar: "قائمة فحص السقالات المرتكزة (نسخة تجريبية من 9614)",
    items: [
      { id: "base", en: "Base plates and sole boards on firm, level ground", ar: "القواعد وألواح الارتكاز على أرض ثابتة ومستوية", critical: true },
      { id: "plumb", en: "Standards plumb; ledgers level", ar: "القوائم عمودية والعوارض أفقية", critical: false },
      ...COMMON,
    ],
  },
  MOBILE: {
    form: "9615", en: "Mobile scaffold checklist (demo replica of 9615)", ar: "قائمة فحص السقالات المتحركة (نسخة تجريبية من 9615)",
    items: [
      { id: "castors", en: "Castors locked; brakes functional", ar: "العجلات مقفلة والمكابح تعمل", critical: true },
      { id: "ratio", en: "Height-to-base ratio within limit (3:1)", ar: "نسبة الارتفاع إلى القاعدة ضمن الحد (3:1)", critical: true },
      { id: "outriggers", en: "Outriggers fitted where required", ar: "المساند الجانبية مركبة حيث يلزم", critical: false },
      ...COMMON.filter((c) => c.id !== "ties"),
    ],
  },
  UNDERHUNG: {
    form: "9616", en: "Underhung scaffold checklist (demo replica of 9616)", ar: "قائمة فحص السقالات المعلقة (نسخة تجريبية من 9616)",
    items: [
      { id: "suspension", en: "Suspension points engineered and load-tested", ar: "نقاط التعليق مصممة ومختبرة للحمل", critical: true },
      { id: "couplers", en: "Load-bearing couplers doubled at hanging points", ar: "وصلات تحمل الحمل مضاعفة عند نقاط التعليق", critical: true },
      { id: "netting", en: "Debris netting / sheeting below platform", ar: "شبكة حماية من السقوط أسفل المنصة", critical: false },
      { id: "weather", en: "Post-weather check after high wind (≥ 35 kn)", ar: "فحص بعد الطقس عقب رياح قوية (35 عقدة أو أكثر)", critical: true },
      ...COMMON.filter((c) => c.id !== "access"),
    ],
  },
};

export type Answer = "PASS" | "FAIL" | "NA";
/**
 * Grade a checklist. Any critical failure forces RED whatever the inspector chose; otherwise their choice
 * stands, defaulting to YELLOW with minor failures and GREEN without. Used for inspections signed in signal
 * and for those signed with no signal and sent later, so both follow the same rule.
 */
export function grade(type: string, answer: (id: string) => unknown, chosen: unknown) {
  const cl = CHECKLISTS[type] ?? CHECKLISTS.BASE_SUPPORTED;
  const answers: Record<string, Answer> = {};
  for (const it of cl.items) { const a = String(answer(it.id) ?? "NA"); answers[it.id] = a === "PASS" || a === "FAIL" ? a : "NA"; }
  const failedCritical = cl.items.filter((i) => i.critical && answers[i.id] === "FAIL");
  const failedMinor = cl.items.filter((i) => !i.critical && answers[i.id] === "FAIL");
  const pick = ["GREEN", "YELLOW", "RED"].includes(String(chosen)) ? (String(chosen) as "GREEN" | "YELLOW" | "RED") : null;
  const result: "GREEN" | "YELLOW" | "RED" = failedCritical.length ? "RED" : pick ?? (failedMinor.length ? "YELLOW" : "GREEN");
  return { form: cl.form, answers, failedCritical, failedMinor, result };
}
