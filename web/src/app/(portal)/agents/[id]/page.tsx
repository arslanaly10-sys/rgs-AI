import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { GROUPS, agentsPaused, type AgentGroup } from "@/lib/agents";
import { AgentFeed } from "@/components/AgentFeed";
import { Btn, Card, Kpi, PageHeader, Pill } from "@/components/ui";
import { toggleAgent } from "@/app/actions/agents";
import { User } from "lucide-react";
import { none } from "@/lib/i18n";

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const a = await prisma.agent.findUnique({ where: { id } });
  if (!a || (client && !a.clientVisible)) notFound();
  const siteIds = await scopedSiteIds(s);
  const paused = await agentsPaused();
  const where = { agentId: id, OR: [{ siteId: { in: siteIds } }, ...(client ? [] : [{ siteId: null }])] };
  const actions = await prisma.agentAction.findMany({ where, include: { agent: true }, orderBy: { at: "desc" }, take: 80 });
  const since = new Date(Date.now() - 30 * 86400000);
  const m30 = await prisma.agentAction.findMany({ where: { ...where, at: { gte: since } }, select: { status: true, minutesSaved: true, confidence: true } });
  const conf = m30.filter((x) => x.confidence != null);
  const manager = s.user.role === "ADMIN" || s.user.role === "RGS_MANAGER";
  const g = GROUPS[a.group as AgentGroup];
  const List = ({ items, tone }: { items: string[]; tone?: string }) => <ul className="space-y-1 text-sm">{items.map((x) => <li key={x} className="flex gap-2"><span className={tone}>{tone === "text-tred" ? "✕" : "✓"}</span>{x}</li>)}</ul>;
  return (
    <div className="space-y-6">
      <PageHeader title={ar ? a.nameAr : a.name} sub={ar ? a.purposeAr : a.purpose}
        actions={!client && (manager || s.user.id === a.ownerId) ? <form action={toggleAgent.bind(null, a.id)}><Btn variant={a.enabled ? "danger" : "primary"}>{a.enabled ? L("Pause agent", "إيقاف الوكيل") : L("Resume agent", "استئناف الوكيل")}</Btn></form> : undefined} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full" style={{ background: g.color }} />{ar ? g.ar : g.en}</span>
        <Pill tone={a.enabled && !paused ? "good" : "bad"}>{a.enabled && !paused ? L("running", "يعمل") : L("paused", "متوقف")}</Pill>
        <span className="inline-flex items-center gap-1"><User className="h-3.5 w-3.5" aria-hidden />{L("Accountable owner", "المسؤول")}: <b>{a.ownerName}</b></span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Actions (30 d)", "إجراءات (30 يوماً)")} value={String(m30.length)} />
        <Kpi label={L("Hours saved (30 d)", "ساعات موفرة")} value={String(Math.round(m30.filter((x) => x.status !== "UNDONE").reduce((t, x) => t + x.minutesSaved, 0) / 60))} sub={`${a.minutesPer} ${L("min per action", "دقيقة لكل إجراء")}`} tone="good" />
        <Kpi label={L("Handed to people", "أُحيل لأشخاص")} value={String(m30.filter((x) => x.status === "ESCALATED").length)} />
        <Kpi label={L("Avg confidence", "متوسط الثقة")} value={conf.length ? `${Math.round((conf.reduce((t, x) => t + x.confidence!, 0) / conf.length) * 100)}%` : none(s.lang)} sub={`${m30.filter((x) => x.status === "UNDONE").length} ${L("undone", "تراجع")}`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title={L("Wakes up on", "يعمل عند")}><List items={a.triggers} /></Card>
        <Card title={L("Allowed to", "مسموح له")}><List items={a.can} tone="text-tgreen-strong" /></Card>
        <Card title={L("Never allowed to (enforced in code)", "غير مسموح أبداً (مفروض برمجياً)")}><List items={a.cannot} tone="text-tred" /></Card>
        <Card title={L("Channels & systems", "القنوات والأنظمة")}>
          <div className="flex flex-wrap gap-1">{a.channels.map((c) => <Pill key={c} tone="info">{c.toLowerCase()}</Pill>)}</div>
          <div className="mt-2 flex flex-wrap gap-1">{a.systems.map((c) => <Pill key={c}>{c}</Pill>)}</div>
        </Card>
      </div>
      <Card title={L("Action history", "سجل الإجراءات")}>
        <AgentFeed actions={actions} lang={s.lang} canUndo={!client || ["admin", "approver"].includes(s.user.clientRole ?? "")} />
      </Card>
    </div>
  );
}
