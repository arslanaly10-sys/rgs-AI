"use server";
// The owner sets a target and its amber band for one scorecard figure. Every change is audited with the old values.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { METRICS, parseAmount, TARGET_SETTERS } from "@/lib/targets";
import type { ActionResult } from "@/components/ActionForm";

const LIMITS = { pct: [0, 100], rate: [0, 50], count: [0, 10_000], sar: [-1e10, 1e10] } as const;

export async function setTarget(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const s = await requireSession();
  if (isClient(s) || !TARGET_SETTERS.includes(s.user.role)) throw new Error("Not allowed");
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const m = METRICS.find((x) => x.key === String(fd.get("key") ?? ""));
  if (!m) return { error: L("Unknown figure.", "مؤشر غير معروف.") };
  const value = parseAmount(String(fd.get("value") ?? "")), amberBy = parseAmount(String(fd.get("amberBy") ?? ""));
  const [lo, hi] = LIMITS[m.unit];
  if (value === null || value < lo || value > hi) return { error: L(`Type a target between ${lo} and ${hi}${m.unit === "sar" ? "; 250k and 1.5m work too" : ""}.`, `أدخل هدفاً بين ${lo} و${hi}.`) };
  if (amberBy === null || amberBy < 0 || amberBy > Math.abs(hi - lo)) return { error: L("The amber band must be zero or more.", "يجب أن يكون نطاق الأصفر صفراً أو أكثر.") };
  const note = String(fd.get("note") ?? "").trim().slice(0, 200);
  const old = await prisma.target.findUnique({ where: { key: m.key } });
  await prisma.target.upsert({ where: { key: m.key }, create: { key: m.key, value, amberBy, note, setById: s.user.id }, update: { value, amberBy, note, noteAr: "", setById: s.user.id, setAt: new Date() } });
  await audit(s, "TARGET_SET", "Target", m.key, { from: old ? { value: old.value, amberBy: old.amberBy } : null, to: { value, amberBy }, note });
  for (const p of ["/targets", "/", m.href]) revalidatePath(p);
  return { ok: L("Target saved.", "حُفظ الهدف.") };
}
