"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { deliver } from "@/lib/channels";

/** Demo phone: RGS staff may act as any persona; a client user may only send as themselves. */
export async function sendChannelMessage(form: FormData) {
  const s = await requireSession();
  const channel = ["WHATSAPP", "TEAMS", "EMAIL"].includes(String(form.get("channel"))) ? String(form.get("channel")) : "WHATSAPP";
  const asId = isClient(s) ? s.user.id : String(form.get("as") || s.user.id);
  const text = String(form.get("text") ?? "").trim();
  const attachment = String(form.get("attachment") ?? "") || null;
  if (!text && !attachment) return;
  const u = await prisma.user.findUniqueOrThrow({ where: { id: asId } });
  const thread = await deliver(channel, { id: u.id, name: u.name, role: u.role, clientRole: u.clientRole, orgId: u.orgId }, text || "(photo)", attachment);
  revalidatePath("/channels");
  redirect(`/channels?t=${encodeURIComponent(thread)}`);
}
