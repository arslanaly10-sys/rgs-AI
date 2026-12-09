import { prisma } from "./db";
import { agentCanRun, recordAction } from "./agents";
import { conciergeReply, type Sender } from "./concierge";

/** Deliver one inbound message (simulated phone, or a real webhook) and let the concierge answer it. */
export async function deliver(channel: string, u: Sender, text: string, attachment?: string | null) {
  const thread = `${channel === "WHATSAPP" ? "wa" : channel === "TEAMS" ? "teams" : "mail"}:${u.id}`;
  const threadName = `${u.name} · ${u.orgId === "rgs" ? "RGS" : u.orgId}`;
  const sites = await prisma.site.findMany({ where: u.orgId === "rgs" ? {} : { OR: [{ contract: { clientId: u.orgId } }, { ownerId: u.orgId }] }, select: { id: true } });
  const siteId = sites[0]?.id ?? null;
  await prisma.channelMessage.create({ data: { channel, thread, threadName, fromName: u.name, fromRole: u.orgId === "rgs" ? "RGS" : "client", direction: "IN", text: text.slice(0, 2000), attachment: attachment ?? null, siteId } });
  if (!(await agentCanRun("concierge"))) {
    await prisma.channelMessage.create({ data: { channel, thread, threadName, fromName: "RGS", fromRole: "system", direction: "OUT", text: "Thanks — our agents are paused right now; a person will reply shortly.", siteId } });
    return thread;
  }
  const r = await conciergeReply(u, text, channel, attachment);
  const a = ["photo-inspector", "instruction-intake"].includes(r.agentId) ? null : await recordAction({ agentId: r.agentId, siteId, trigger: channel, title: r.actionTitle, titleAr: r.actionTitleAr, href: r.href ?? "/channels" });
  await prisma.channelMessage.create({ data: { channel, thread, threadName, fromName: "RGS Agent", fromRole: "agent", direction: "OUT", text: r.text, actionId: a?.id ?? null, siteId } });
  return thread;
}

