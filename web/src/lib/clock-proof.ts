/** How a person's presence was proved at the reader. Live gate scans carry their own credential; badge records
 * in the sample data get a fixed method per worker (face or fingerprint if they opted in to biometrics, else
 * their RFID card), so the same person always shows the same method. */
export type ProofKind = "RFID" | "FINGERPRINT" | "FACE" | "QR" | "BARCODE" | "MANUAL";
export const PROOF: Record<ProofKind, { en: string; ar: string; tone: "good" | "info" | "warn" }> = {
  RFID: { en: "RFID card", ar: "بطاقة RFID", tone: "good" },
  FINGERPRINT: { en: "Fingerprint", ar: "بصمة الإصبع", tone: "good" },
  FACE: { en: "Face scan", ar: "بصمة الوجه", tone: "good" },
  QR: { en: "QR badge", ar: "شارة QR", tone: "info" },
  BARCODE: { en: "Barcode badge", ar: "شارة باركود", tone: "info" },
  MANUAL: { en: "Manual entry, not proved", ar: "إدخال يدوي غير مثبت", tone: "warn" },
};

export function proofFor(workerId: string, biometricOptIn: boolean): ProofKind {
  let h = 0;
  for (const c of workerId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return biometricOptIn ? (h % 2 ? "FACE" : "FINGERPRINT") : "RFID";
}

export const proofOf = (credential: string): ProofKind => (credential in PROOF ? (credential as ProofKind) : "MANUAL");
