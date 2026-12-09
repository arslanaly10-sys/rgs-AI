// Physical asset tags. One number, four carriers: printed text (OCR), Code 128, QR and RFID (UHF EPC / NFC).
// Format: <SITE CODE>-<SC|INS|PFP|WPF>-<4 digits>, e.g. ABQ-P3-SC-0004, JUB-U12-INS-0012.
import type { ServiceLine } from "@prisma/client";

export const TAG_PREFIX: Record<ServiceLine, string> = { SCAFFOLDING: "SC", INSULATION: "INS", FIREPROOFING: "PFP", WATERPROOFING: "WPF" };
export const PREFIX_SERVICE: Record<string, ServiceLine> = { SC: "SCAFFOLDING", INS: "INSULATION", PFP: "FIREPROOFING", WPF: "WATERPROOFING" };

const TAG_RE = /\b([A-Z]{3})[\s\-_.]*([A-Z]{1,4}\d{0,2}|[A-Z]*\d+[A-Z]*)[\s\-_.]*(SC|INS|PFP|WPF)[\s\-_.]*([0-9OQDIL]{4})\b/;
const fixDigits = (s: string) => s.replace(/[OQD]/g, "0").replace(/[IL]/g, "1");

/** Normalise whatever a reader sent (QR payload, barcode, RFID EPC/UID, or OCR text) to a lookup key. */
export function parseTag(raw: string, hint?: "OCR" | "RFID" | "NFC"): { kind: "QR" | "BARCODE" | "RFID" | "OCR"; key: string } {
  const v = raw.trim();
  const url = v.match(/(?:rgs-(?:portal|tag):\/\/(?:t\/)?|\/t\/)([A-Z0-9-]+)/i);
  if (url) return { kind: "QR", key: url[1].toUpperCase() };
  const up = v.toUpperCase();
  if (hint !== "OCR" && hint !== "RFID" && hint !== "NFC") {
    const m = up.match(/^([A-Z]{3}-[A-Z0-9]+)-(SC|INS|PFP|WPF)-(\d{4})$/);
    if (m) return { kind: "BARCODE", key: up };
  }
  if (hint === "OCR" || /[G-Z]{2}/.test(up)) {
    const m = up.replace(/\n/g, " ").match(TAG_RE);
    if (m) return { kind: "OCR", key: `${m[1]}-${m[2]}-${m[3]}-${fixDigits(m[4])}` };
  }
  return { kind: "RFID", key: up.replace(/[^0-9A-F]/g, "") };
}

export const TAG_STATUS: Record<string, { en: string; ar: string; tone: "good" | "warn" | "bad" | "neutral" | "info" }> = {
  ACTIVE: { en: "In service", ar: "في الخدمة", tone: "info" },
  QA_HOLD: { en: "QA hold", ar: "إيقاف للجودة", tone: "warn" },
  ACCEPTED: { en: "Accepted by client", ar: "مستلم من العميل", tone: "good" },
  REMOVED: { en: "Removed", ar: "مُزال", tone: "neutral" },
  LOST: { en: "Lost / blocked", ar: "مفقود / محظور", tone: "bad" },
};

/** Deterministic pseudo-EPC (96-bit) for demo tags: E280 (Impinj-style TID prefix) + 20 hex digits from the tag number. */
export function demoEpc(tagNo: string) {
  let h = 2166136261;
  let out = "";
  for (let round = 0; round < 3; round++) {
    for (const ch of `${tagNo}#${round}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    out += h.toString(16).padStart(8, "0").toUpperCase();
  }
  return `E280${out.slice(0, 20)}`;
}
