"use server";
// Turnaround war room: RGS (and the client for its own milestones) moves forecasts and records actuals.
// A slip on a critical milestone wakes the escalation agent.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction } from "@/lib/agents";
import { DAY, slipDays } from "@/lib/rental";

async function load(id: string) {
  const s = await requireSession();
  const m = await prisma.taMilestone.findUniqueOrThrow({ where: { id } });
  if (isClient(s)) {
    if (!(await visibleSiteIds(s)).includes(m.siteId)) throw new Error("Not your site");
    if (!["admin", "approver"].includes(s.user.clientRole ?? "") && s.user.role !== "CLIENT_ADMIN") throw new Error("Client approver only");
    if (m.owner.startsWith("RGS")) throw new Error("RGS owns this milestone");
  } else if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) throw new Error("RGS planner only");
  return { s, m };
}

export async function setForecast(id: string, form: FormData) {
  const { s, m } = await load(id);
  const raw = String(form.get("forecast") ?? "");
  const f = new Date(`${raw}T12:00:00`);
  if (!raw || Number.isNaN(f.getTime()) || m.actualAt) throw new Error("Pick a date");
  const note = String(form.get("note") ?? "").trim().slice(0, 300);
  await prisma.taMilestone.update({ where: { id }, data: { forecastAt: f } });
  await audit(s, "TA_FORECAST", "TaMilestone", id, { from: m.forecastAt, to: f, note });
  const moved = Math.round((f.getTime() - m.forecastAt.getTime()) / DAY);
  if (m.critical && moved > 0 && (await agentCanRun("escalation"))) {
    await recordAction({
      agentId: "escalation", siteId: m.siteId, trigger: "EVENT", live: true,
      title: `Critical TA milestone ${m.code} slipped ${moved} d (now ${slipDays({ ...m, forecastAt: f })} d vs plan) — start-up at risk, TA manager and client planner alerted`,
      titleAr: `تأخر المعلم الحرج ${m.code} ${moved} يوم — تم تنبيه مدير الإيقاف ومخطط العميل`,
      detail: note || "No reason given — the planner has been asked for one.", entity: "TaMilestone", entityRef: m.id, href: "/warroom",
      undo: [{ model: "taMilestone", id: m.id, op: "update", data: { forecastAt: m.forecastAt } }],
    });
  }
  revalidatePath("/warroom");
}

export async function markActual(id: string) {
  const { s, m } = await load(id);
  if (m.actualAt) throw new Error("Already done");
  const now = new Date();
  await prisma.taMilestone.update({ where: { id }, data: { actualAt: now, forecastAt: now } });
  await audit(s, "TA_ACTUAL", "TaMilestone", id, { by: s.user.name });
  if (await agentCanRun("client-briefing")) {
    await recordAction({
      agentId: "client-briefing", siteId: m.siteId, trigger: "EVENT", live: true,
      title: `${m.code} “${m.title}” done ${slipDays({ ...m, actualAt: now }) > 0 ? `${slipDays({ ...m, actualAt: now })} d late` : "on plan"} — posted to the TA channel`,
      titleAr: `اكتمل ${m.code} — نُشر في قناة الإيقاف`,
      entity: "TaMilestone", entityRef: m.id, href: "/warroom",
      undo: [{ model: "taMilestone", id: m.id, op: "update", data: { actualAt: null, forecastAt: m.forecastAt } }],
    });
  }
  revalidatePath("/warroom");
}
