// Access decision for a restricted-zone reader (RFID card, barcode or QR badge).
// Deterministic rules only. The reader never asks AI whether someone may enter.
import type { Certification, Permit, Worker, Zone } from "@prisma/client";
import { certAr, certEn } from "./eligibility";

const DAY = 86_400_000;
export type Reason = { code: string; en: string; ar: string };

export type AccessContext = {
  worker: (Worker & { certifications: Certification[] }) | null;
  zone: Zone & { site: { id: string; code: string; requiredCerts: string[] } };
  onCrewToday: boolean;
  inside: boolean;
  occupancy: number;
  permits: Permit[]; // permits currently ISSUED / SUSPENDED for this zone
  musterActive: boolean;
  direction: "IN" | "OUT";
  now?: Date;
};

export function decideAccess(c: AccessContext): { granted: boolean; reasons: Reason[]; warnings: Reason[] } {
  const now = (c.now ?? new Date()).getTime();
  const reasons: Reason[] = [];
  const warnings: Reason[] = [];
  const w = c.worker;
  if (!w) return { granted: false, reasons: [{ code: "UNKNOWN_CARD", en: "Card not registered to any worker", ar: "البطاقة غير مسجلة لأي عامل" }], warnings };
  if (c.direction === "OUT") {
    if (!c.inside) warnings.push({ code: "NO_ENTRY_RECORD", en: "No matching entry: exit logged for the muster list", ar: "لا يوجد تسجيل دخول مطابق: سُجّل الخروج لقائمة التجمع" });
    return { granted: true, reasons, warnings };
  }
  if (c.musterActive) reasons.push({ code: "MUSTER", en: "Emergency muster in progress: entry closed", ar: "تجمع طوارئ جارٍ: الدخول مغلق" });
  if (c.inside) reasons.push({ code: "ANTI_PASSBACK", en: "Already inside this zone (anti-passback)", ar: "موجود داخل المنطقة بالفعل (منع التمرير المزدوج)" });
  if (w.rotation !== "ON") reasons.push({ code: "ON_LEAVE", en: "Worker is on leave / off rotation", ar: "العامل في إجازة أو خارج الدوام" });
  if (!w.gatePassNo || !w.gatePassExpiry) reasons.push({ code: "NO_GATE_PASS", en: "No client gate pass on record", ar: "لا يوجد تصريح بوابة من العميل" });
  else if (w.gatePassExpiry.getTime() < now) reasons.push({ code: "GATE_PASS_EXPIRED", en: `Gate pass ${w.gatePassNo} expired`, ar: `تصريح البوابة ${w.gatePassNo} منتهي` });
  else if (w.gatePassExpiry.getTime() - now < 7 * DAY) warnings.push({ code: "GATE_PASS_SOON", en: "Gate pass expires within 7 days", ar: "تصريح البوابة ينتهي خلال 7 أيام" });
  if (!w.inductionSites.includes(c.zone.site.id)) reasons.push({ code: "NOT_INDUCTED", en: `No site induction for ${c.zone.site.code}`, ar: `لم يحضر التعريف بموقع ${c.zone.site.code}` });
  if (w.iqamaExpiry.getTime() < now) reasons.push({ code: "IQAMA", en: "Iqama expired", ar: "الإقامة منتهية" });
  if (w.medicalStatus !== "FIT" || w.medicalExpiry.getTime() < now) reasons.push({ code: "MEDICAL", en: "Not medically fit / medical expired", ar: "غير لائق طبيًا أو انتهى الفحص الطبي" });
  const need = Array.from(new Set([...c.zone.site.requiredCerts, ...c.zone.requiredCerts]));
  for (const t of need) {
    const cert = w.certifications.filter((x) => x.type === t).sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0];
    if (!cert) reasons.push({ code: `CERT_MISSING:${t}`, en: `${certEn(t)} certificate missing`, ar: `شهادة ${certAr(t)} غير موجودة` });
    else if (cert.expiresAt.getTime() < now) reasons.push({ code: `CERT_EXPIRED:${t}`, en: `${certEn(t)} expired`, ar: `شهادة ${certAr(t)} منتهية` });
  }
  if (c.zone.level !== "GENERAL" && !c.onCrewToday) reasons.push({ code: "NOT_ON_CREW", en: "Not on today's crew for this site", ar: "ليس ضمن طاقم اليوم لهذا الموقع" });
  if (c.zone.requiresPermit) {
    const live = c.permits.filter((p) => p.validFrom.getTime() <= now && p.validTo.getTime() >= now);
    if (live.length === 0) reasons.push({ code: "NO_PERMIT", en: "No live work permit for this zone", ar: "لا يوجد تصريح عمل سارٍ لهذه المنطقة" });
    else if (live.every((p) => p.status === "SUSPENDED")) reasons.push({ code: "PERMIT_SUSPENDED", en: `Permit ${live[0].number} suspended${live[0].suspendedReason ? `: ${live[0].suspendedReason}` : ""}`, ar: `التصريح ${live[0].number} معلّق` });
  }
  if (c.occupancy >= c.zone.maxOccupancy) reasons.push({ code: "ZONE_FULL", en: `Zone at maximum occupancy (${c.zone.maxOccupancy})`, ar: `المنطقة بلغت الحد الأقصى (${c.zone.maxOccupancy})` });
  return { granted: reasons.length === 0, reasons, warnings };
}

/** Normalise whatever the reader sent: RFID UID (hex), Code 128 employee number, QR payload, or a face or fingerprint match. */
export type CredKind = "RFID" | "BARCODE" | "QR" | "FACE" | "FINGERPRINT";
/** Face and fingerprint terminals match on the device and send only the matched employee number
 * (`face://RGS-E1002`, `finger://RGS-E1002`); no face image or fingerprint leaves the terminal. */
export function parseCredential(raw: string): { kind: CredKind; key: string } {
  const v = raw.trim();
  const bio = v.match(/^(face|finger|thumb):\/\/([A-Z0-9-]+)/i);
  if (bio) return { kind: bio[1].toLowerCase() === "face" ? "FACE" : "FINGERPRINT", key: bio[2].toUpperCase() };
  const qr = v.match(/^rgs-badge:\/\/(?:w\/)?([A-Z0-9-]+)/i);
  if (qr) return { kind: "QR", key: qr[1].toUpperCase() };
  if (/^RGS-E\d+$/i.test(v)) return { kind: "BARCODE", key: v.toUpperCase() };
  return { kind: "RFID", key: v.replace(/[^0-9a-f]/gi, "").toUpperCase() };
}
