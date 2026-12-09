"use server";
import { requireSession } from "@/lib/session";
import { agentCanRun, recordAction } from "@/lib/agents";
import { conciergeReply } from "@/lib/concierge";

/** The agent dock on every page: same concierge as WhatsApp / Teams, answering as the signed-in user, scoped to their projects. */
export async function askDock(text: string, path: string): Promise<{ text: string; href?: string }> {
  const s = await requireSession();
  const q = text.trim().slice(0, 1000);
  if (!q) return { text: "" };
  if (!(await agentCanRun("concierge"))) return { text: s.lang === "ar" ? "الوكلاء متوقفون حالياً." : "Agents are paused right now." };
  const r = await conciergeReply({ id: s.user.id, name: s.user.name, role: s.user.role, clientRole: s.user.clientRole ?? null, orgId: s.user.orgId }, q, "PORTAL", null, s.tier === "RESTRICTED");
  if (!["photo-inspector", "instruction-intake"].includes(r.agentId)) await recordAction({ agentId: r.agentId, trigger: "PORTAL", title: `${r.actionTitle} (from ${path})`, titleAr: `${r.actionTitleAr} (من ${path})`, href: r.href ?? path });
  return { text: r.text, href: r.href };
}
