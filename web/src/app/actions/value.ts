"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { audit } from "@/lib/audit";
import { DEFAULT_VALUE, type ValueInputs } from "@/lib/value";

export async function saveValueBaseline(form: FormData) {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) throw new Error("RGS management only");
  const raw = JSON.parse(String(form.get("inputs") ?? "{}")) as Record<string, unknown>;
  const clean = Object.fromEntries(Object.keys(DEFAULT_VALUE).map((k) => {
    const n = Number(raw[k]);
    return [k, Number.isFinite(n) && n >= 0 ? n : DEFAULT_VALUE[k as keyof ValueInputs]];
  })) as ValueInputs;
  await prisma.setting.upsert({ where: { key: "value-baseline" }, update: { value: JSON.stringify({ inputs: clean, by: s.user.name, at: new Date().toISOString() }) }, create: { key: "value-baseline", value: JSON.stringify({ inputs: clean, by: s.user.name, at: new Date().toISOString() }) } });
  await audit(s, "VALUE_BASELINE_SAVED", "Setting", "value-baseline", clean);
  revalidatePath("/value");
}
