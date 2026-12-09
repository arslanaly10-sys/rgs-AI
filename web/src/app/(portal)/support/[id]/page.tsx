import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Btn, Card, PageHeader, Pill, fmtDateTime } from "@/components/ui";
import { label } from "@/lib/i18n";
import { CATEGORY_LABEL, PRIORITY_LABEL, slaLeft, type TicketMsg } from "@/lib/support";
import { closeTicket, replyTicket, resolveTicket } from "@/app/actions/support";
import { Bot } from "lucide-react";

const SIDE: Record<string, string> = { CLIENT: "bg-slate-100", RGS: "bg-blue-50 border-blue-100", AGENT: "bg-violet-50 border-violet-100" };

export default async function Ticket({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const { id } = await params;
  const client = isClient(s);
  const t = await prisma.supportTicket.findUnique({ where: { id } });
  if (!t || (client && t.orgId !== s.user.orgId)) notFound();
  const site = t.siteId ? await prisma.site.findUnique({ where: { id: t.siteId }, select: { code: true } }) : null;
  const msgs = (t.messages as TicketMsg[]) ?? [];
  const left = slaLeft(t);
  const closed = t.status === "CLOSED";
  return (
    <div className="space-y-6">
      <Link href="/support" className="text-sm text-brand">← {L("All tickets", "كل التذاكر")}</Link>
      <PageHeader title={t.subject} sub={`${t.number} · ${CATEGORY_LABEL[t.category]?.[ar ? 1 : 0]}${site ? ` · ${site.code}` : ""} · ${L("raised by", "رفعها")} ${t.raisedByName} ${L("via", "عبر")} ${t.channel.toLowerCase()}`} />
      <div className="flex flex-wrap gap-2">
        <Pill tone={t.priority === "P1" ? "bad" : t.priority === "P2" ? "warn" : "info"}>{PRIORITY_LABEL[t.priority]?.[ar ? 1 : 0]}</Pill>
        <Pill tone={t.status === "RESOLVED" || closed ? "good" : "info"}>{label(t.status, s.lang)}</Pill>
        <Pill>{L("Owner", "المسؤول")}: {t.assignee}</Pill>
        <Pill tone={!t.resolvedAt && left < 0 ? "bad" : "neutral"}>{t.resolvedAt ? `${L("resolved", "حُلت")} ${fmtDateTime(t.resolvedAt, s.lang)}` : left >= 0 ? `${left} h ${L("to target", "حتى الهدف")}` : `${-left} h ${L("past target", "بعد الهدف")}`}</Pill>
      </div>
      <Card title={L("Conversation", "المحادثة")}>
        <ol className="space-y-3">
          {msgs.map((m, i) => (
            <li key={i} className={`max-w-3xl rounded-lg border border-transparent p-3 text-sm ${SIDE[m.side]} ${m.side === "CLIENT" ? "" : "ms-auto"}`}>
              <div className="mb-1 text-xs text-muted">{m.side === "AGENT" && <Bot className="me-1 inline-block h-3.5 w-3.5 align-[-2px]" aria-hidden />}<b>{m.from}</b> · {fmtDateTime(new Date(m.at), s.lang)}</div>
              <div className="whitespace-pre-line">{m.text}</div>
            </li>
          ))}
        </ol>
        {!closed && (
          <form action={replyTicket.bind(null, t.id)} className="mt-4 space-y-2 border-t border-line pt-3">
            <textarea name="text" rows={3} required placeholder={L("Write a reply…", "اكتب رداً…")} className="w-full rounded border border-line px-2 py-1.5 text-sm" />
            <div className="flex items-center gap-3">
              <Btn variant="secondary">{L("Send reply", "إرسال")}</Btn>
              {!client && <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="waiting" /> {L("waiting for client", "بانتظار العميل")}</label>}
            </div>
          </form>
        )}
        {!client && !["RESOLVED", "CLOSED"].includes(t.status) && (
          <form action={resolveTicket.bind(null, t.id)} className="mt-3 flex gap-2">
            <input name="note" placeholder={L("What was done", "ما تم")} className="min-w-0 flex-1 rounded border border-line px-2 py-1.5 text-sm" />
            <Btn>{L("Mark resolved", "تم الحل")}</Btn>
          </form>
        )}
        {client && t.status === "RESOLVED" && (
          <form action={closeTicket.bind(null, t.id)} className="mt-3 flex flex-wrap items-center gap-2 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <span>{L("RGS says this is fixed. How did we do?", "تقول RGS إن المشكلة حُلت. ما تقييمكم؟")}</span>
            <select name="rating" defaultValue="5" className="rounded border border-line px-2 py-1" aria-label={L("Rating", "التقييم")}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</select>
            <Btn>{L("Confirm & close", "تأكيد وإغلاق")}</Btn>
            <span className="text-xs text-muted">{L("Not fixed? Just reply above — it reopens.", "لم تُحل؟ رد أعلاه وستعاد فتحها.")}</span>
          </form>
        )}
      </Card>
    </div>
  );
}
