import Link from "next/link";
import type { AgentAction, Agent } from "@prisma/client";
import { GROUPS, type AgentGroup } from "@/lib/agents";
import { Btn, Pill, fmtDateTime } from "@/components/ui";
import { undoAgentAction } from "@/app/actions/agents";

const TRIGGER_ICON: Record<string, string> = { PHOTO: "📷", WHATSAPP: "💬", TEAMS: "👥", EMAIL: "✉️", SCHEDULE: "⏰", GATE: "🚪", SENSOR: "📡", PORTAL: "🖥", ERP: "🔗" };

/** A list of agent actions, newest first, with the 24 h undo where the viewer may use it. */
export function AgentFeed({ actions, lang, canUndo, compact = false }: { actions: (AgentAction & { agent: Agent })[]; lang: string; canUndo: boolean; compact?: boolean }) {
  const ar = lang === "ar";
  const now = Date.now();
  return (
    <ul className="divide-y divide-line">
      {actions.map((a) => {
        const g = GROUPS[a.agent.group as AgentGroup];
        const undoable = canUndo && a.status !== "UNDONE" && a.undoUntil && a.undoUntil.getTime() > now;
        return (
          <li key={a.id} className="flex items-start gap-3 py-2">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} title={ar ? g.ar : g.en} />
            <div className="min-w-0 flex-1">
              <div className={`text-sm ${a.status === "UNDONE" ? "text-muted line-through" : ""}`}>
                {a.href ? <Link href={a.href} className="hover:text-brand">{ar && a.titleAr ? a.titleAr : a.title}</Link> : ar && a.titleAr ? a.titleAr : a.title}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span>{TRIGGER_ICON[a.trigger] ?? "•"} <Link href={`/agents/${a.agentId}`} className="hover:text-brand">{ar ? a.agent.nameAr : a.agent.name}</Link></span>
                <span>{fmtDateTime(a.at, lang)}</span>
                {!compact && a.confidence != null && <span>{Math.round(a.confidence * 100)}%</span>}
                {a.live && <Pill tone="ai">AI</Pill>}
                {a.status === "ESCALATED" && <Pill tone="warn">{ar ? "أُحيل لشخص" : "handed to a person"}</Pill>}
                {a.status === "UNDONE" && <span>{ar ? "تم التراجع بواسطة" : "undone by"} {a.undoneBy}</span>}
              </div>
            </div>
            {undoable && (
              <form action={undoAgentAction.bind(null, a.id)}>
                <Btn variant="secondary" className="!px-2 !py-1 text-xs">{ar ? "تراجع" : "Undo"}</Btn>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
