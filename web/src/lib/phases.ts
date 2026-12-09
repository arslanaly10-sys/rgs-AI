// Project lifecycle phases shared by the lifecycle page, Project 360 and the briefing.
export const PHASES = [
  { id: "PRE_MOB", en: "Before — pre-mobilisation", ar: "قبل — ما قبل التجهيز", short: ["Pre-mob", "قبل التجهيز"], hint: ["Contract, plans, approvals, passes", "العقد والخطط والموافقات والتصاريح"] },
  { id: "MOBILISE", en: "Mobilise", ar: "التجهيز", short: ["Mobilise", "التجهيز"], hint: ["Laydown, equipment, tags, crew", "منطقة التخزين والمعدات والبطاقات والطاقم"] },
  { id: "EXECUTE", en: "During — execution", ar: "أثناء — التنفيذ", short: ["Execute", "التنفيذ"], hint: ["Progress, inspections, valuations", "التقدم والفحوصات والمستخلصات"] },
  { id: "CLOSE_OUT", en: "Close-out", ar: "الإغلاق", short: ["Close-out", "الإغلاق"], hint: ["Punch, dossier, acceptance, final account", "الملاحظات والملف والقبول والحساب الختامي"] },
  { id: "DEMOB", en: "After — demobilise", ar: "بعد — فك التجهيز", short: ["Demob", "فك التجهيز"], hint: ["Dismantle, passes back, retention, lessons", "الفك وإرجاع التصاريح والمحتجزات والدروس"] },
] as const;
export type PhaseId = (typeof PHASES)[number]["id"];
export const OWNER_LABEL: Record<string, [string, string]> = { RGS: ["RGS", "RGS"], CLIENT: ["Client", "العميل"], JOINT: ["Joint", "مشترك"] };
