"use server";
// Support desk. The client raises a ticket; the concierge agent triages it at once (category, priority, owner, SLA)
// and answers first. RGS replies and resolves; the client confirms and rates. Every step is audited.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";
import { nextSeq } from "@/lib/numbering";
import { triage, SLA_HOURS, CATEGORY_LABEL, type TicketMsg } from "@/lib/support";

const refresh = (id?: string) => { revalidatePath("/support"); revalidatePath("/intake"); if (id) revalidatePath(`/support/${id}`); };

export async function raiseTicket(form: FormData) {
  const s = await requireSession();
  const subject = String(form.get("subject") ?? "").trim().slice(0, 300);
  const detail = String(form.get("detail") ?? "").trim().slice(0, 2000);
  if (subject.length < 5) throw new Error("Describe the issue");
  const siteId = String(form.get("siteId") ?? "") || null;
  if (siteId && !(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
  const orgId = isClient(s) ? s.user.orgId : String(form.get("orgId") ?? "aramco");
  const t = triage(`${subject} ${detail}`, String(form.get("priority") ?? "P3"));
  const year = new Date().getFullYear();
  const taken = (await prisma.supportTicket.findMany({ where: { number: { startsWith: `TCK-${year}-` } }, select: { number: true } })).map((x) => x.number);
  const number = nextSeq(`TCK-${year}-`, taken);
  const now = new Date();
  const msgs: TicketMsg[] = [{ at: now.toISOString(), from: s.user.name, side: "CLIENT", text: detail ? `${subject}\n\n${detail}` : subject }];
  const live = await agentCanRun("concierge");
  if (live) msgs.push({ at: new Date(now.getTime() + 1000).toISOString(), from: "Concierge agent", side: "AGENT", text: `Logged as ${t.priority} · ${CATEGORY_LABEL[t.category][0]} — assigned to ${t.assignee}. First reply within ${SLA_HOURS[t.priority].response * 60} min, fix target ${t.slaHours} h.${t.priority === "P1" ? " P1: the duty manager has been phoned and the site supervisor alerted." : ""}` });
  const tk = await prisma.supportTicket.create({ data: { number, orgId, siteId, category: t.category, priority: t.priority, subject, raisedById: s.user.id, raisedByName: s.user.name, assignee: t.assignee, slaHours: t.slaHours, status: live ? "TRIAGED" : "NEW", firstResponseAt: live ? now : null, messages: msgs } });
  await audit(s, "TICKET_RAISED", "SupportTicket", tk.id, { number, priority: t.priority, category: t.category });
  if (live) {
    const out = t.priority === "P1" ? await prisma.outboxMessage.create({ data: { channel: "WHATSAPP", to: "RGS duty manager", subject: `P1 ${number}`, body: subject } }) : null;
    await recordAction({
      agentId: "concierge", siteId: siteId ?? undefined, trigger: "EVENT", live: true, confidence: 0.86,
      title: `Ticket ${number} triaged as ${t.priority} ${CATEGORY_LABEL[t.category][0].toLowerCase()} → ${t.assignee.split(" (")[0]}`,
      titleAr: `فُرزت التذكرة ${number} كأولوية ${t.priority}`,
      detail: `“${subject}” from ${s.user.name}. Fix target ${t.slaHours} h.`, entity: "SupportTicket", entityRef: tk.id, href: `/support/${tk.id}`,
      undo: [{ model: "supportTicket", id: tk.id, op: "update", data: { status: "NEW", firstResponseAt: null } }, ...(out ? [{ model: "outboxMessage" as const, id: out.id, op: "delete" as const }] : [])],
    });
  }
  refresh();
  redirect(`/support/${tk.id}`);
}

async function load(id: string) {
  const s = await requireSession();
  const t = await prisma.supportTicket.findUniqueOrThrow({ where: { id } });
  if (isClient(s) && t.orgId !== s.user.orgId) throw new Error("Not your ticket");
  return { s, t };
}

export async function replyTicket(id: string, form: FormData) {
  const { s, t } = await load(id);
  const text = String(form.get("text") ?? "").trim().slice(0, 2000);
  if (!text) throw new Error("Write a reply");
  const side = isClient(s) ? "CLIENT" : "RGS";
  const msgs = [...((t.messages as TicketMsg[]) ?? []), { at: new Date().toISOString(), from: s.user.name, side, text }];
  const status = side === "RGS" ? (form.get("waiting") ? "WAITING_CLIENT" : "IN_PROGRESS") : t.status === "WAITING_CLIENT" || t.status === "RESOLVED" ? "IN_PROGRESS" : t.status;
  await prisma.supportTicket.update({ where: { id }, data: { messages: msgs, status, firstResponseAt: t.firstResponseAt ?? (side === "RGS" ? new Date() : null), resolvedAt: status === "IN_PROGRESS" ? null : t.resolvedAt } });
  await audit(s, "TICKET_REPLY", "SupportTicket", id, { side });
  refresh(id);
}

export async function resolveTicket(id: string, form: FormData) {
  const { s, t } = await load(id);
  if (isClient(s)) throw new Error("RGS resolves; you confirm");
  const note = String(form.get("note") ?? "").trim().slice(0, 1000) || "Resolved.";
  const msgs = [...((t.messages as TicketMsg[]) ?? []), { at: new Date().toISOString(), from: s.user.name, side: "RGS", text: `✔ ${note}` }];
  await prisma.supportTicket.update({ where: { id }, data: { status: "RESOLVED", resolvedAt: new Date(), messages: msgs } });
  await audit(s, "TICKET_RESOLVED", "SupportTicket", id, {});
  refresh(id);
}

export async function closeTicket(id: string, form: FormData) {
  const { s, t } = await load(id);
  if (!isClient(s)) throw new Error("The client confirms closure");
  if (t.status !== "RESOLVED") throw new Error("Not resolved yet");
  const rating = Math.min(5, Math.max(1, Number(form.get("rating") ?? 5)));
  await prisma.supportTicket.update({ where: { id }, data: { status: "CLOSED", rating } });
  await audit(s, "TICKET_CLOSED", "SupportTicket", id, { rating });
  if (rating <= 2 && (await agentCanRun("escalation"))) {
    await recordAction({ agentId: "escalation", siteId: t.siteId ?? undefined, trigger: "EVENT", live: true, title: `${t.number} closed with ${rating}/5 — operations manager to call ${t.raisedByName} within 24 h`, titleAr: `أغلقت ${t.number} بتقييم منخفض — اتصال خلال 24 ساعة`, entity: "SupportTicket", entityRef: t.id, href: `/support/${t.id}` });
  }
  refresh(id);
}
