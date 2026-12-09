import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";

/** Fields of a tag read that are sealed into the site ledger hash chain. */
export type ScanFields = { raw: string; method: string; userName: string; deviceId?: string | null; tier: string; purpose: string; result: string; tagId?: string | null; at: Date; batchId?: string | null };

export function scanHash(prev: string | null, s: ScanFields): string {
  const body = JSON.stringify([prev ?? "GENESIS", s.at.toISOString(), s.raw, s.method, s.userName, s.deviceId ?? null, s.tier, s.purpose, s.result, s.tagId ?? null, s.batchId ?? null]);
  return createHash("sha256").update(body).digest("hex");
}

/** Number of the first broken link, or -1 when the chain is intact. */
export function verifyScanChain(rows: (ScanFields & { prevHash: string | null; hash: string | null })[]): number {
  let prev: string | null = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.prevHash !== prev || r.hash !== scanHash(prev, r)) return i;
    prev = r.hash;
  }
  return -1;
}

const LOCK = 424243;

/** Append reads to the ledger in order, under an advisory lock so concurrent readers can't fork the chain. */
export async function appendScans(rows: Omit<Prisma.TagScanCreateManyInput, "hash" | "prevHash">[], db: PrismaClient = prisma) {
  if (!rows.length) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(${LOCK})`);
    const last = await tx.tagScan.findFirst({ orderBy: [{ at: "desc" }, { id: "desc" }], select: { hash: true, at: true } });
    let prev = last?.hash ?? null;
    let floor = last?.at?.getTime() ?? 0;
    for (const r of rows) {
      const at = new Date(Math.max(r.at ? new Date(r.at).getTime() : Date.now(), floor + 1));
      floor = at.getTime();
      const f: ScanFields = { raw: r.raw, method: r.method, userName: r.userName, deviceId: r.deviceId, tier: r.tier as string, purpose: r.purpose ?? "LOOKUP", result: r.result, tagId: r.tagId, at, batchId: r.batchId };
      const hash = scanHash(prev, f);
      await tx.tagScan.create({ data: { ...r, purpose: f.purpose, at, prevHash: prev, hash } });
      prev = hash;
    }
  });
}

/** Re-seal every read in time order (used after seeding). */
export async function rechainScans(db: PrismaClient = prisma) {
  const rows = await db.tagScan.findMany({ orderBy: [{ at: "asc" }, { id: "asc" }] });
  let prev: string | null = null;
  for (const r of rows) {
    const hash = scanHash(prev, r);
    await db.tagScan.update({ where: { id: r.id }, data: { prevHash: prev, hash } });
    prev = hash;
  }
}

export const DEVICE_RULE: Record<string, { en: string; ar: string; tone: "neutral" | "warn" | "restricted"; allowed: string[]; how: string; howAr: string }> = {
  ANY: { en: "Any device", ar: "أي جهاز", tone: "neutral", allowed: ["RFID", "NFC", "BARCODE", "QR", "OCR", "MANUAL"], how: "Phones and tablets allowed — any read method.", howAr: "الهواتف والأجهزة اللوحية مسموحة — أي طريقة قراءة." },
  CAMERA_FREE: { en: "Camera-free", ar: "بدون كاميرا", tone: "warn", allowed: ["RFID", "NFC", "BARCODE", "MANUAL", "EX_READER", "GATE_PORTAL"], how: "Only registered camera-less devices (Zone-1 tablet, laser scanner, RFID). QR camera and photo OCR are blocked.", howAr: "فقط الأجهزة المسجلة بدون كاميرا. قراءة QR بالكاميرا وOCR محظورة." },
  NO_ELECTRONICS: { en: "No electronics", ar: "ممنوع الأجهزة الإلكترونية", tone: "restricted", allowed: ["GATE_PORTAL", "EX_READER", "PAPER_LOG", "VISUAL"], how: "Nothing powered goes in except Ex-certified readers on permit. Passive tags are read by the fixed portal at the fence, by docked Ex readers, by the paper tag log (OCR'd by the agent outside), and by eye (colour tag).", howAr: "لا يدخل أي جهاز إلا قارئات معتمدة Ex بتصريح. تُقرأ البطاقات السلبية عند بوابة السياج، أو بالقارئات عند الإرساء، أو بسجل ورقي يقرأه الوكيل خارجاً، أو بالعين (لون البطاقة)." },
};

export const SOURCE: Record<string, { en: string; ar: string; icon: string }> = {
  GATE_PORTAL: { en: "Fixed UHF portal at the fence", ar: "بوابة UHF ثابتة عند السياج", icon: "🚪" },
  EX_READER: { en: "Ex-certified reader, synced at dock", ar: "قارئ معتمد Ex، مزامنة عند الإرساء", icon: "🔌" },
  PAPER_LOG: { en: "Paper tag log, OCR'd by agent", ar: "سجل بطاقات ورقي، قرأه الوكيل", icon: "📄" },
  VISUAL: { en: "Visual colour-tag check on exit", ar: "فحص لون البطاقة بالعين عند الخروج", icon: "👁" },
};
