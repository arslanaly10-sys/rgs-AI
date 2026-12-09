import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { deliver } from "@/lib/channels";

// Inbound webhook for WhatsApp Business (Cloud API relay), Microsoft Teams (outgoing webhook / bot relay) and email (inbound parse).
// The relay normalises to { from: "+9665…" | "user@domain", text, attachmentUrl? } and signs with HOOK_SECRET.
const CHANNELS: Record<string, string> = { whatsapp: "WHATSAPP", teams: "TEAMS", email: "EMAIL" };

export async function POST(req: Request, { params }: { params: Promise<{ channel: string }> }) {
  const { channel } = await params;
  const ch = CHANNELS[channel];
  if (!ch) return NextResponse.json({ error: "unknown channel" }, { status: 404 });
  const secret = process.env.HOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "webhooks not configured (set HOOK_SECRET)" }, { status: 503 });
  const got = Buffer.from(req.headers.get("x-rgs-hook-secret") ?? "");
  const want = Buffer.from(secret);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { from?: string; text?: string } | null;
  if (!body?.from || !body.text) return NextResponse.json({ error: "from and text required" }, { status: 400 });
  const from = body.from.trim().toLowerCase();
  const u = await prisma.user.findFirst({ where: { OR: [{ email: from }, { phone: body.from.replace(/\s/g, "") }], active: true } });
  if (!u) return NextResponse.json({ reply: "This number / address is not registered with RGS. Please contact your RGS project manager." });
  const thread = await deliver(ch, { id: u.id, name: u.name, role: u.role, clientRole: u.clientRole, orgId: u.orgId }, body.text.slice(0, 2000));
  const last = await prisma.channelMessage.findFirst({ where: { thread, direction: "OUT" }, orderBy: { at: "desc" } });
  return NextResponse.json({ reply: last?.text ?? "" });
}
