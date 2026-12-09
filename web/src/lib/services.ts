// RGS service lines: scaffolding, insulation, heat & fire proofing (passive fire protection), waterproofing.
// QA / ITP templates below are typical industry checks written for the demo. They are not any client's
// official inspection and test plan; a real contract loads its own ITP per specification.
import type { ServiceLine } from "@prisma/client";

export const SERVICES: Record<ServiceLine, { en: string; ar: string; short: string; color: string; photo: string; blurb: { en: string; ar: string }; unit: string }> = {
  SCAFFOLDING: {
    en: "Scaffolding & access", ar: "السقالات والوصول", short: "SCF", color: "var(--series-1)", photo: "/img/svc-scaffolding.jpg", unit: "m³",
    blurb: { en: "System and tube-and-coupler scaffolds, mobile towers and underhung access, with tagging and inspections.", ar: "سقالات نظامية وأنبوب ووصلة وأبراج متنقلة وسقالات معلقة، مع البطاقات والفحوصات." },
  },
  INSULATION: {
    en: "Thermal insulation", ar: "العزل الحراري", short: "INS", color: "var(--series-3)", photo: "/img/svc-insulation.jpg", unit: "m²",
    blurb: { en: "Hot, cold, acoustic and personnel-protection insulation with metal jacketing on pipes, vessels and equipment.", ar: "عزل ساخن وبارد وصوتي وعزل لحماية الأفراد مع تغليف معدني للأنابيب والأوعية والمعدات." },
  },
  FIREPROOFING: {
    en: "Heat & fire proofing", ar: "مقاومة الحرارة والحريق", short: "PFP", color: "var(--series-2)", photo: "/img/svc-fireproofing.jpg", unit: "m²",
    blurb: { en: "Passive fire protection: cementitious and intumescent epoxy coatings on structural steel, pipe racks and vessel skirts.", ar: "الحماية السلبية من الحريق: طلاءات أسمنتية وإيبوكسي منتفخ على الهياكل الفولاذية ورفوف الأنابيب وقواعد الأوعية." },
  },
  WATERPROOFING: {
    en: "Waterproofing", ar: "العزل المائي", short: "WPF", color: "var(--series-7)", photo: "/img/svc-waterproofing.jpg", unit: "m²",
    blurb: { en: "Torch-on bituminous and liquid PU membranes for roofs, basements, tanks and utility buildings, flood-tested.", ar: "أغشية بيتومينية بالحرارة وأغشية بولي يوريثان سائلة للأسطح والأقبية والخزانات ومباني المرافق مع اختبار الغمر." },
  },
};
export const SERVICE_ORDER: ServiceLine[] = ["SCAFFOLDING", "INSULATION", "FIREPROOFING", "WATERPROOFING"];
export const svc = (s: ServiceLine, lang: "en" | "ar") => (lang === "ar" ? SERVICES[s].ar : SERVICES[s].en);

export const PKG_STATUS: Record<string, { en: string; ar: string; tone: "neutral" | "info" | "warn" | "bad" | "good" }> = {
  PLANNED: { en: "Planned", ar: "مخطط", tone: "neutral" },
  PERMIT_PENDING: { en: "Awaiting permit", ar: "بانتظار التصريح", tone: "warn" },
  IN_PROGRESS: { en: "In progress", ar: "قيد التنفيذ", tone: "info" },
  QA_HOLD: { en: "QA hold point", ar: "نقطة توقف للجودة", tone: "bad" },
  COMPLETED: { en: "Completed: awaiting handover", ar: "مكتمل: بانتظار التسليم", tone: "warn" },
  HANDED_OVER: { en: "Handed over", ar: "تم التسليم", tone: "good" },
};
export const PKG_FLOW = ["PLANNED", "PERMIT_PENDING", "IN_PROGRESS", "QA_HOLD", "COMPLETED", "HANDED_OVER"];

type T = { kind: string; name: string; nameAr: string; criteria: string; hold?: boolean; witness?: boolean };

/** Inspection & test plan template per service (and system for insulation). */
export function itpFor(service: ServiceLine, system: string): T[] {
  if (service === "INSULATION") {
    const cold = /cold|cellular|PIR/i.test(system);
    return [
      { kind: "SURFACE", name: "Surface clean, dry, anti-corrosion coating intact", nameAr: "السطح نظيف وجاف وطلاء منع التآكل سليم", criteria: "No rust, coating DFT per paint spec; CUI check signed", hold: true },
      cold
        ? { kind: "VAPOUR", name: "Vapour barrier & joint sealant continuity", nameAr: "استمرارية حاجز البخار ومانع التسرب", criteria: "Continuous barrier, all joints sealed, no voids" }
        : { kind: "THICKNESS", name: "Insulation thickness & layering", nameAr: "سماكة العزل وعدد الطبقات", criteria: "Thickness per spec ±3 mm, staggered joints for 2 layers" },
      { kind: "SECURING", name: "Banding / wiring spacing", nameAr: "تباعد الأحزمة والأسلاك", criteria: "Bands at ≤ 300 mm centres, no gaps at supports" },
      { kind: "JACKET_SEAL", name: "Metal jacketing overlaps & weather sealing", nameAr: "تراكبات الغلاف المعدني وإحكامه ضد الطقس", criteria: "≥ 50 mm overlaps, shed water, seams sealed, inspection plugs fitted" },
      { kind: "THERMOGRAPHY", name: "Final visual & thermal scan", nameAr: "الفحص النهائي والمسح الحراري", criteria: cold ? "No condensation / ice spots after 24 h in service" : "Surface ≤ 60 °C where personnel protection applies", hold: true, witness: true },
    ];
  }
  if (service === "FIREPROOFING") {
    const intu = /intumescent|epoxy/i.test(system);
    return [
      { kind: "SURFACE_PREP", name: "Blast cleaning & surface profile", nameAr: "التنظيف بالسفع وخشونة السطح", criteria: "Sa 2½, profile 50 to 75 µm, salts < 20 mg/m²", hold: true, witness: true },
      { kind: "PRIMER", name: "Primer dry film thickness", nameAr: "سماكة طبقة البرايمر الجافة", criteria: "≥ 75 µm DFT, cured per data sheet" },
      intu
        ? { kind: "CARBON_MESH", name: "Reinforcement mesh at edges & flanges", nameAr: "شبكة التسليح عند الحواف", criteria: "Mesh embedded at mid-thickness where specified" }
        : { kind: "MESH", name: "Galvanised mesh & pins", nameAr: "شبكة مجلفنة ومسامير التثبيت", criteria: "Mesh fixed at 300 mm centres, 10 to 15 mm stand-off" },
      { kind: "DFT", name: intu ? "Intumescent thickness (gauge)" : "Cementitious thickness (pin gauge)", nameAr: "قياس سماكة طبقة الحماية", criteria: intu ? "≥ 6.5 mm (rating per manufacturer table)" : "≥ 32 mm for the specified fire rating", hold: true, witness: true },
      { kind: "ADHESION", name: "Adhesion / bond test", nameAr: "اختبار الالتصاق", criteria: intu ? "Pull-off ≥ 1.5 MPa" : "Bond ≥ 10 kPa, no hollow areas on tap test" },
      { kind: "TOPCOAT", name: "Topcoat & sealing at terminations", nameAr: "الطبقة النهائية وإحكام النهايات", criteria: "Topcoat continuous, terminations chamfered and sealed" },
    ];
  }
  if (service === "WATERPROOFING") {
    const pu = /PU|liquid|polyurethane/i.test(system);
    return [
      { kind: "SUBSTRATE", name: "Substrate dry, sound & primed", nameAr: "الطبقة الأساسية جافة وسليمة ومُعالجة", criteria: "Moisture ≤ 5 %, no laitance, primer coverage complete", hold: true },
      pu
        ? { kind: "WFT", name: "Membrane wet film thickness", nameAr: "سماكة الغشاء الرطب", criteria: "≥ 1.5 mm DFT in 2 coats, reinforced at details" }
        : { kind: "LAPS", name: "Membrane side & end laps", nameAr: "تراكبات الغشاء الجانبية والطرفية", criteria: "≥ 100 mm side, ≥ 150 mm end laps, fully bonded" },
      { kind: "DETAILS", name: "Upstands, drains & penetrations", nameAr: "الحواف والمصارف والفتحات", criteria: "Upstand ≥ 150 mm, collars at all penetrations" },
      { kind: "FLOOD_TEST", name: "48-hour flood test", nameAr: "اختبار الغمر لمدة 48 ساعة", criteria: "No leakage at 50 mm water depth after 48 h", hold: true, witness: true },
      { kind: "PROTECTION", name: "Protection board / screed", nameAr: "لوح الحماية أو الطبقة الواقية", criteria: "Protection laid same day after flood test sign-off" },
    ];
  }
  return [];
}

export const INC_KIND: Record<string, { en: string; ar: string; recordable: boolean; tone: "neutral" | "warn" | "bad" | "info" }> = {
  NEAR_MISS: { en: "Near miss", ar: "حادث وشيك", recordable: false, tone: "warn" },
  UNSAFE_CONDITION: { en: "Unsafe condition", ar: "ظرف غير آمن", recordable: false, tone: "warn" },
  UNSAFE_ACT: { en: "Unsafe act", ar: "تصرف غير آمن", recordable: false, tone: "warn" },
  FIRST_AID: { en: "First aid case", ar: "حالة إسعافات أولية", recordable: false, tone: "info" },
  MEDICAL_TREATMENT: { en: "Medical treatment case", ar: "حالة علاج طبي", recordable: true, tone: "bad" },
  RESTRICTED_WORK: { en: "Restricted work case", ar: "حالة عمل مقيّد", recordable: true, tone: "bad" },
  LTI: { en: "Lost-time injury", ar: "إصابة مضيعة للوقت", recordable: true, tone: "bad" },
  PROPERTY_DAMAGE: { en: "Property damage", ar: "ضرر بالممتلكات", recordable: false, tone: "neutral" },
};

export const PERMIT_TYPE: Record<string, { en: string; ar: string }> = {
  COLD_WORK: { en: "Cold work", ar: "عمل بارد" },
  HOT_WORK: { en: "Hot work", ar: "عمل ساخن" },
  CONFINED_SPACE: { en: "Confined space entry", ar: "دخول مكان محصور" },
  WORK_AT_HEIGHT: { en: "Work at height", ar: "العمل على ارتفاع" },
};
