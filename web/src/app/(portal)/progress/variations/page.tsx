import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { rgsApproveVariation, clientDecision } from "@/app/actions/ops";
import { draftVariation, discardVariationDraft } from "@/app/actions/ai";
import { aiAvailable } from "@/lib/ai";
import { Btn, Card, Kpi, PageHeader, Pill, fmtDate, sar } from "@/components/ui";
import { AiBadge, AiRunButton } from "@/components/Ai";
import { ProgressTabs } from "../Tabs";

const DAY = 86_400_000;
const STATUS = {
  AI_DRAFT: { en: "AI draft — RGS review", ar: "مسودة ذكاء اصطناعي — مراجعة RGS", tone: "ai" },
  RGS_APPROVED: { en: "Awaiting client approval", ar: "بانتظار موافقة العميل", tone: "warn" },
  CLIENT_APPROVED: { en: "Approved by client", ar: "معتمد من العميل", tone: "good" },
  CLIENT_REJECTED: { en: "Rejected by client", ar: "مرفوض من العميل", tone: "bad" },
} as const;

export default async function Variations() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  const all = await prisma.variation.findMany({ where: { siteId: { in: siteIds }, ...(client ? { status: { not: "AI_DRAFT" } } : {}) }, include: { site: true, contract: { include: { client: true } } }, orderBy: { createdAt: "desc" } });
  const isMgr = ["RGS_MANAGER", "ADMIN"].includes(s.user.role);
  const canDecide = client && (s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver");
  // unclaimed delays in the last 14 days → candidates for AI drafting
  const delays = isMgr ? await prisma.siteReport.findMany({ where: { siteId: { in: siteIds }, delayHours: { gt: 0 }, date: { gte: new Date(Date.now() - 14 * DAY) } }, include: { site: true }, orderBy: { date: "desc" } }) : [];
  const claimed = new Set(all.flatMap((v) => { const e = v.evidence as { reportId?: string; reportIds?: string[] }; return [e?.reportId, ...(e?.reportIds ?? [])].filter(Boolean); }));
  const open = delays.filter((d) => !claimed.has(d.id));
  const pendingSar = all.filter((v) => v.status === "RGS_APPROVED").reduce((a, v) => a + v.amountSar, 0);
  const approvedSar = all.filter((v) => v.status === "CLIENT_APPROVED").reduce((a, v) => a + v.amountSar, 0);

  return (
    <>
      <PageHeader title={ar ? "أوامر التغيير" : "Variations"} sub={ar ? "مسودة بالذكاء الاصطناعي ← اعتماد RGS ← موافقة العميل" : "AI draft → RGS approves → client approves"} />
      <ProgressTabs active="variations" lang={s.lang} client={client} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={ar ? "بانتظار العميل" : "Awaiting client"} value={sar(pendingSar)} tone={pendingSar ? "warn" : "good"} />
        <Kpi label={ar ? "معتمد" : "Approved"} value={sar(approvedSar)} tone="good" />
        <Kpi label={ar ? "عدد الأوامر" : "Variations"} value={String(all.length)} />
        {!client && <Kpi label={ar ? "تأخيرات غير مطالب بها" : "Unclaimed delays"} value={String(open.length)} tone={open.length ? "warn" : "good"} />}
      </div>

      {isMgr && open.length > 0 && (
        <Card title={ar ? "تأخيرات يمكن المطالبة بها" : "Delays with no claim yet"} className="mb-4">
          <p className="mb-3 text-sm text-muted">
            {ar ? "يقرأ الذكاء الاصطناعي تقرير الموقع وسجلات الدوام وبنود العقد ويصيغ أمر تغيير. يراجعه مدير RGS قبل إرساله للعميل." : "AI reads the site report, timesheets and contract clauses and drafts a VO. An RGS manager reviews it before it goes to the client."}
            {!aiAvailable() && <span className="ms-1 text-red-700">{ar ? "(الذكاء الاصطناعي غير مفعّل)" : "(Live AI unavailable: ANTHROPIC_API_KEY is not set.)"}</span>}
          </p>
          <div className="space-y-2">
            {open.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line p-3">
                <div><div className="font-medium">{d.site.code} · {fmtDate(d.date, s.lang)} · <Pill tone="warn">{d.delayHours} h</Pill></div><div dir="auto" className="text-sm text-muted">{d.delayReason}</div></div>
                <AiRunButton action={draftVariation.bind(null, d.id)} label={ar ? "صياغة بالذكاء الاصطناعي" : "Draft with AI"} busyLabel={ar ? "جارٍ الصياغة…" : "Drafting…"} />
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="space-y-3">
        {all.map((v) => {
          const st = STATUS[v.status];
          const ev = v.evidence as Record<string, unknown>;
          return (
            <Card key={v.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted">{v.number}</span>
                    <Pill tone={st.tone}>{ar ? st.ar : st.en}</Pill>
                    {v.aiGenerated && <AiBadge confidence={typeof ev.confidence === "number" ? ev.confidence : undefined} lang={s.lang} />}
                  </div>
                  <h3 dir="auto" className="font-semibold">{v.title}</h3>
                  <p dir="auto" className="mt-1 whitespace-pre-line text-sm text-muted">{v.description}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    <Pill>{v.site.code}</Pill><Pill>{v.contract.code} · {v.contract.client.name}</Pill>
                    {Object.entries(ev).filter(([k]) => !["reportId", "reportIds", "confidence"].includes(k)).map(([k, x]) => <Pill key={k} tone="info">{k}: {String(x)}</Pill>)}
                  </div>
                  {v.clientComment && <p className="mt-2 rounded bg-surface p-2 text-sm"><b>{ar ? "تعليق العميل: " : "Client comment: "}</b>{v.clientComment}</p>}
                </div>
                <div className="text-end">
                  <div className="text-xl font-semibold tabular">{sar(v.amountSar)}</div>
                  {v.hours > 0 && <div className="text-xs text-muted">{v.hours} {ar ? "ساعة-شخص" : "person-hours"}</div>}
                  <div className="text-xs text-muted">{fmtDate(v.createdAt, s.lang)}</div>
                </div>
              </div>
              {isMgr && v.status === "AI_DRAFT" && (
                <div className="mt-3 flex gap-2 border-t border-line pt-3">
                  <form action={rgsApproveVariation.bind(null, v.id)}><Btn>{ar ? "اعتماد وإرسال للعميل" : "Approve & send to client"}</Btn></form>
                  <form action={discardVariationDraft.bind(null, v.id)}><Btn variant="secondary">{ar ? "رفض المسودة" : "Reject draft"}</Btn></form>
                </div>
              )}
              {canDecide && v.status === "RGS_APPROVED" && v.contract.clientId === s.user.orgId && (
                <form className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <input name="comment" placeholder={ar ? "تعليق (اختياري)" : "Comment (optional)"} className="min-w-64 flex-1 rounded-md border border-line px-2 py-1.5 text-sm" />
                  <Btn formAction={clientDecision.bind(null, v.id, true)}>{ar ? "موافقة" : "Approve"}</Btn>
                  <Btn variant="danger" formAction={clientDecision.bind(null, v.id, false)}>{ar ? "رفض" : "Reject"}</Btn>
                </form>
              )}
              {client && !canDecide && v.status === "RGS_APPROVED" && <p className="mt-2 text-xs text-muted">{ar ? "دورك لدى العميل لا يسمح بالموافقة." : "Your client role can view but not approve."}</p>}
            </Card>
          );
        })}
      </div>
    </>
  );
}
