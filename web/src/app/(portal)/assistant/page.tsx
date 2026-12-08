import Link from "next/link";
import { FileText, ScanLine } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { aiAvailable } from "@/lib/ai";
import { proposeFollowUps, decideAi } from "@/app/actions/ai";
import { Btn, Card, PageHeader, Pill, fmtDateTime } from "@/components/ui";
import { AiBadge, AiRunButton } from "@/components/Ai";
import { Ask } from "./Ask";

type FollowUp = { alertId: string; channel: string; to: string; subject: string; body: string; why: string };

export default async function Assistant() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const client = isClient(s);
  const docs = await prisma.document.findMany({ where: { OR: [{ sharedWith: { has: s.user.orgId } }, { sharedWith: { has: "*" } }] }, orderBy: { title: "asc" } });
  const hidden = await prisma.document.count() - docs.length;
  const follow = !client ? await prisma.aiAction.findFirst({ where: { kind: "FOLLOW_UP" }, orderBy: { createdAt: "desc" } }) : null;
  const recent = await prisma.aiAction.findMany({ where: client ? { createdById: s.user.id } : {}, orderBy: { createdAt: "desc" }, take: 8 });
  const examples = ar
    ? ["متى يجب فحص السقالة مرة أخرى؟", "ما معنى البطاقة الصفراء؟", "هل يمكن المطالبة بأول ساعتين من التوقف؟"]
    : ["How often must a scaffold be re-inspected?", "Is standby claimable for the first 2 hours?", "What happens when wind exceeds 35 knots?", "What is the capital of France?"];
  return (
    <>
      <PageHeader title={ar ? "المساعد الذكي" : "AI assistant"} sub={ar ? "إجابات بالعربية والإنجليزية مع ذكر المصدر — فقط من المستندات المسموح لك بها" : "Answers in English or Arabic with cited sources — only from documents you are allowed to see"}
        actions={!client && ["HR", "ADMIN", "RGS_MANAGER"].includes(s.user.role) ? <Btn href="/assistant/extract" variant="secondary"><ScanLine className="h-4 w-4" />{ar ? "استخراج من مستند" : "Extract from document"}</Btn> : undefined} />
      {!aiAvailable() && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{ar ? "الذكاء الاصطناعي غير مفعّل في هذا النشر: لم يتم ضبط ANTHROPIC_API_KEY." : "Live AI is unavailable in this deployment: ANTHROPIC_API_KEY is not set."}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><Ask lang={s.lang} examples={examples} /></Card>
        <Card title={ar ? "المستندات المتاحة لك" : "Documents you can see"}>
          <ul className="space-y-1.5 text-sm">{docs.map((d) => <li key={d.id} className="flex gap-2"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" /><span dir="auto">{ar ? d.titleAr : d.title}</span></li>)}</ul>
          {hidden > 0 && <p className="mt-3 text-xs text-muted">{ar ? `${hidden} مستند(ات) غير مشاركة مع مؤسستك ولا يراها المساعد.` : `${hidden} document(s) are not shared with your organisation; the assistant cannot see them either.`}</p>}
        </Card>
      </div>

      {!client && (
        <Card className="mt-4" title={ar ? "متابعات ذكية" : "Agentic follow-ups"} actions={<AiRunButton action={proposeFollowUps} label={ar ? "اقترح متابعات للتنبيهات" : "Propose follow-ups for open alerts"} busyLabel={ar ? "جارٍ التحليل…" : "Working…"} />}>
          <p className="mb-3 text-sm text-muted">{ar ? "يقرأ الوكيل التنبيهات المفتوحة ويقترح رسائل للشخص المناسب. لا يُرسل شيء قبل الاعتماد." : "The agent reads open alerts and drafts messages to the right person. Nothing is sent until you approve."}</p>
          {follow && (
            <div className="rounded-md border border-indigo-200 bg-indigo-50/30 p-3">
              <div className="mb-2 flex items-center justify-between"><AiBadge confidence={follow.confidence} route={follow.route} lang={s.lang} status={follow.status} /><span className="text-xs text-muted">{fmtDateTime(follow.createdAt, s.lang)}</span></div>
              <ul className="space-y-2">
                {(follow.output as { followUps: FollowUp[] }).followUps.map((f, i) => (
                  <li key={i} className="rounded border border-line bg-white p-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><Pill tone="info">{f.channel}</Pill><span className="font-medium">{f.subject}</span><span className="text-xs text-muted">→ {f.to}</span></div>
                    <div className="mt-1 text-muted">{f.body}</div>
                    <div className="mt-1 text-xs italic text-muted">{ar ? "السبب: " : "Why: "}{f.why}</div>
                  </li>
                ))}
              </ul>
              {follow.status === "PENDING" && (
                <div className="mt-3 flex gap-2">
                  <form action={decideAi.bind(null, follow.id, true)}><Btn>{ar ? "اعتماد وإرسال (محاكاة)" : "Approve & send (simulated)"}</Btn></form>
                  <form action={decideAi.bind(null, follow.id, false)}><Btn variant="secondary">{ar ? "رفض" : "Reject"}</Btn></form>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      <Card className="mt-4" title={ar ? "سجل إجراءات الذكاء الاصطناعي" : "AI action log"} actions={<Link href="/audit?ai=1" className="text-xs text-brand underline">{ar ? "سجل التدقيق" : "Audit trail"}</Link>}>
        <ul className="divide-y divide-line text-sm">
          {recent.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2"><Pill tone="ai">{a.kind}</Pill><AiBadge confidence={a.confidence} route={a.route} lang={s.lang} status={a.status} /></span>
              <span className="text-xs text-muted">{fmtDateTime(a.createdAt, s.lang)}</span>
            </li>
          ))}
          {!recent.length && <li className="py-2 text-muted">{ar ? "لا توجد إجراءات بعد" : "No AI actions yet"}</li>}
        </ul>
      </Card>
    </>
  );
}
