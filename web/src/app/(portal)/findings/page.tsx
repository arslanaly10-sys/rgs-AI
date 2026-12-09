import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Empty, fmtDate, fmtDateTime, sar } from "@/components/ui";
import { SiteChips } from "@/components/blocks";
import { SERVICES, SERVICE_ORDER, svc } from "@/lib/services";
import { raiseNcr, ncrStep, verifyNcr } from "@/app/actions/quality";

const STAGES = [
  ["OPEN", "Raised", "مفتوحة"],
  ["ROOT_CAUSE", "Root cause", "السبب الجذري"],
  ["CORRECTIVE", "Correcting", "التصحيح"],
  ["VERIFY", "To verify", "للتحقق"],
  ["CLOSED", "Closed", "مغلقة"],
] as const;
const SEV_TONE = { MINOR: "neutral", MAJOR: "warn", CRITICAL: "bad" } as const;
const SEV: Record<string, [string, string]> = { MINOR: ["minor", "بسيطة"], MAJOR: ["major", "رئيسية"], CRITICAL: ["critical", "حرجة"] };
const BY: Record<string, [string, string]> = { CLIENT: ["client", "العميل"], RGS: ["RGS self-reported", "إبلاغ ذاتي من RGS"], THIRD_PARTY: ["third-party inspector", "مفتش طرف ثالث"] };

export default async function Findings({ searchParams }: { searchParams: Promise<{ site?: string; show?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const { site: pick, show } = await searchParams;
  const all = await scopedSiteIds(s);
  const siteIds = pick && all.includes(pick) ? [pick] : all;
  const sites = await prisma.site.findMany({ where: { id: { in: all } }, orderBy: { code: "asc" } });
  const ncrs = await prisma.ncr.findMany({ where: { siteId: { in: siteIds } }, include: { site: true }, orderBy: [{ raisedAt: "desc" }] });
  const open = ncrs.filter((n) => n.status !== "CLOSED");
  const closed = ncrs.filter((n) => n.status === "CLOSED");
  const now = Date.now();
  const overdue = open.filter((n) => n.dueAt.getTime() < now);
  const closeDays = closed.filter((n) => n.closedAt).map((n) => (n.closedAt!.getTime() - n.raisedAt.getTime()) / 86_400_000);
  const avgClose = closeDays.length ? closeDays.reduce((a, b) => a + b, 0) / closeDays.length : 0;
  const onTime = closed.length ? Math.round((closed.filter((n) => n.closedAt && n.closedAt <= n.dueAt).length / closed.length) * 100) : 100;
  const selfReported = ncrs.length ? Math.round((ncrs.filter((n) => n.raisedBy === "RGS").length / ncrs.length) * 100) : 0;
  const money = !client || s.user.clientRole !== "owner_viewer";
  const coq = ncrs.reduce((a, n) => a + n.costSar, 0);
  const canRaise = client ? s.user.clientRole !== "owner_viewer" : ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);
  const rgsQa = !client && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);
  const timeline = new Map<string, { at: Date; userName: string; action: string }[]>();
  for (const a of await prisma.auditLog.findMany({ where: { entity: "Ncr", entityId: { in: ncrs.map((n) => n.number) } }, orderBy: { at: "asc" }, select: { at: true, userName: true, action: true, entityId: true } })) {
    timeline.set(a.entityId, [...(timeline.get(a.entityId) ?? []), a]);
  }
  const list = show === "closed" ? closed : open;

  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Findings & non-conformances", "الملاحظات وعدم المطابقة")}
        sub={L(
          "Every quality finding from anyone — your inspectors, third-party inspectors, the photo agent, or RGS itself — on one board, from raised to verified closed. The party who raised it is the one who closes it.",
          "كل ملاحظات الجودة من أي جهة — مفتشوكم أو مفتش طرف ثالث أو وكيل الصور أو RGS نفسها — في لوحة واحدة من الفتح حتى الإغلاق. من فتح الملاحظة هو من يغلقها.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Open", "مفتوحة")} value={String(open.length)} sub={`${open.filter((n) => n.severity !== "MINOR").length} ${L("major / critical", "رئيسية / حرجة")}`} tone={open.some((n) => n.severity === "CRITICAL") ? "bad" : open.length ? "warn" : "good"} />
        <Kpi label={L("Overdue", "متأخرة")} value={String(overdue.length)} tone={overdue.length ? "bad" : "good"} />
        <Kpi label={L("Closed on time", "أُغلقت في موعدها")} value={`${onTime} %`} sub={`${closed.length} ${L("closed", "مغلقة")} · ${avgClose.toFixed(1)} ${L("days average", "يوم متوسط")}`} tone={onTime >= 80 ? "good" : "warn"} />
        <Kpi label={L("Self-reported by RGS", "إبلاغ ذاتي من RGS")} value={`${selfReported} %`} sub={L("a healthy quality culture finds its own", "ثقافة الجودة السليمة تكتشف أخطاءها")} />
        {money ? <Kpi label={L("Cost of poor quality", "تكلفة ضعف الجودة")} value={sar(coq)} sub={L("rework borne by RGS, not billed", "إعادة عمل تتحملها RGS ولا تُفوتر")} /> : <Kpi label={L("Findings (all time)", "الملاحظات (الإجمالي)")} value={String(ncrs.length)} />}
      </div>

      <div className="grid grid-cols-5 gap-2">
        {STAGES.map(([k, en, a]) => {
          const n = ncrs.filter((x) => x.status === k).length;
          return (
            <div key={k} className={`rounded-lg border p-2 text-center ${k === "CLOSED" ? "border-emerald-200 bg-emerald-50" : n ? "border-amber-200 bg-amber-50" : "border-line bg-white"}`}>
              <div className="text-xl font-semibold">{n}</div>
              <div className="text-xs text-slate-600">{L(en, a)}</div>
            </div>
          );
        })}
      </div>

      {canRaise && (
        <Card title={L("Raise a finding", "تسجيل ملاحظة")}>
          <form action={raiseNcr} className="grid gap-2 md:grid-cols-6">
            <select name="siteId" aria-label={L("Site", "الموقع")} className="rounded border border-line px-2 py-1.5 text-sm">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
            <select name="service" aria-label={L("Service", "الخدمة")} className="rounded border border-line px-2 py-1.5 text-sm">{SERVICE_ORDER.map((k) => <option key={k} value={k}>{svc(k, s.lang)}</option>)}</select>
            <select name="severity" aria-label={L("Severity", "الخطورة")} className="rounded border border-line px-2 py-1.5 text-sm">
              <option value="MINOR">{L("Minor — 14 days", "بسيطة — 14 يوماً")}</option><option value="MAJOR">{L("Major — 7 days", "رئيسية — 7 أيام")}</option><option value="CRITICAL">{L("Critical — 48 h", "حرجة — 48 ساعة")}</option>
            </select>
            <input name="ref" placeholder={L("Tag / scaffold no. (optional)", "رقم البطاقة (اختياري)")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-3" />
            <input name="title" required minLength={4} placeholder={L("What is wrong, in one line", "ما المشكلة في سطر واحد")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-6" />
            <textarea name="description" rows={2} placeholder={L("Where, what you measured, against which spec", "أين وما الذي قيس ومقابل أي مواصفة")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-5" />
            <div className="self-end md:text-end"><Btn>{L("Raise", "تسجيل")}</Btn></div>
          </form>
          <p className="mt-2 text-xs text-slate-500">{L("The NCR drafter agent numbers it, links the tag, suggests a likely cause from past NCRs and alerts the QA manager. Photos go through the photo inspector, which raises NCRs on its own.", "يرقّمها وكيل صياغة الملاحظات ويربط البطاقة ويقترح السبب المحتمل وينبه مدير الجودة.")}</p>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SiteChips sites={sites} current={pick} base={show === "closed" ? "/findings?show=closed" : "/findings"} lang={s.lang} />
        <div className="ms-auto flex gap-1 text-sm">
          <a href={`/findings${pick ? `?site=${pick}` : ""}`} className={`rounded px-2 py-1 ${show !== "closed" ? "bg-brand text-white" : "border border-line"}`}>{L("Open", "المفتوحة")} ({open.length})</a>
          <a href={`/findings?show=closed${pick ? `&site=${pick}` : ""}`} className={`rounded px-2 py-1 ${show === "closed" ? "bg-brand text-white" : "border border-line"}`}>{L("Closed", "المغلقة")} ({closed.length})</a>
        </div>
      </div>

      {list.length === 0 && <Card><Empty>{L("Nothing here.", "لا شيء هنا.")}</Empty></Card>}
      <div className="space-y-3">
        {list.map((n) => {
          const stage = STAGES.findIndex(([k]) => k === n.status);
          const late = n.status !== "CLOSED" && n.dueAt.getTime() < now;
          const clientNcr = n.raisedBy === "CLIENT";
          const canVerify = n.status === "VERIFY" && (clientNcr ? client && s.user.clientRole !== "owner_viewer" : rgsQa);
          const tl = timeline.get(n.number) ?? [];
          return (
            <div key={n.id} id={n.number} className="scroll-mt-24 rounded-xl border border-line bg-white p-4 target:ring-2 target:ring-brand">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: SERVICES[n.service].color }} aria-hidden />
                <span className="font-mono text-xs text-slate-500">{n.number}</span>
                <span className="font-semibold">{n.title}</span>
                <Pill tone={SEV_TONE[n.severity as keyof typeof SEV_TONE] ?? "neutral"}>{SEV[n.severity]?.[ar ? 1 : 0] ?? n.severity}</Pill>
                {late && <Pill tone="bad">{L("overdue", "متأخرة")}</Pill>}
                {n.raisedName.includes("agent") && <Pill tone="ai">{L("found by agent", "اكتشفها وكيل")}</Pill>}
                <span className="ms-auto text-xs text-slate-500">{n.site.code} · {svc(n.service, s.lang)}{n.ref && <> · <a className="font-mono text-brand" href={`/tags/${n.ref}`}>{n.ref}</a></>}</span>
              </div>
              <div className="mt-3 flex gap-1" aria-label={L("Stage", "المرحلة")}>
                {STAGES.map(([k, en, a], i) => (
                  <div key={k} className="flex-1">
                    <div className={`h-1.5 rounded ${i < stage || n.status === "CLOSED" ? "bg-tgreen" : i === stage ? "bg-brand" : "bg-slate-200"}`} />
                    <div className={`mt-0.5 text-[10px] ${i === stage ? "font-semibold text-brand" : "text-slate-500"}`}>{L(en, a)}</div>
                  </div>
                ))}
              </div>
              {n.description && n.description !== n.title && <p className="mt-2 text-sm text-slate-700">{n.description}</p>}
              <dl className="mt-2 grid gap-2 text-sm md:grid-cols-2">
                <div><dt className="text-xs text-slate-500">{L("Root cause", "السبب الجذري")}</dt><dd>{n.rootCause || <span className="text-slate-400">{L("under investigation", "قيد التحقيق")}</span>}</dd></div>
                <div><dt className="text-xs text-slate-500">{L("Correction & prevention", "التصحيح والوقاية")}</dt><dd className="whitespace-pre-line">{n.correction || <span className="text-slate-400">—</span>}</dd></div>
              </dl>
              <div className="mt-2 text-xs text-slate-500">
                {L("Raised by", "فتحها")} {n.raisedName} ({BY[n.raisedBy]?.[ar ? 1 : 0] ?? n.raisedBy}) · {fmtDate(n.raisedAt, s.lang)} · {L("due", "الموعد")} {fmtDate(n.dueAt, s.lang)}
                {n.closedAt && <> · {L("closed", "أُغلقت")} {fmtDate(n.closedAt, s.lang)}</>}
                {money && n.costSar > 0 && <> · {L("rework", "إعادة العمل")} {sar(n.costSar)}</>}
              </div>
              {tl.length > 0 && (
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer text-slate-500">{L("Sealed history", "السجل المختوم")} ({tl.length})</summary>
                  <ul className="mt-1 space-y-0.5 text-slate-600">{tl.map((t, i) => <li key={i}>{fmtDateTime(t.at, s.lang)} · {t.userName} · {t.action.replaceAll("_", " ").toLowerCase()}</li>)}</ul>
                </details>
              )}
              {rgsQa && ["OPEN", "ROOT_CAUSE", "CORRECTIVE"].includes(n.status) && (
                <form action={ncrStep.bind(null, n.id)} className="mt-3 grid gap-2 border-t border-line pt-3 md:grid-cols-6">
                  {n.status !== "CORRECTIVE" && <input name="rootCause" required minLength={5} placeholder={L("Root cause (why it happened)", "السبب الجذري")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-3" />}
                  <input name="correction" required={n.status === "CORRECTIVE"} placeholder={L("Correction done + how it won't recur", "التصحيح المنفذ وكيف لن يتكرر")} className={`rounded border border-line px-2 py-1.5 text-sm ${n.status === "CORRECTIVE" ? "md:col-span-4" : "md:col-span-2"}`} />
                  <input name="costSar" type="number" min={0} placeholder={L("rework SAR", "تكلفة")} className="rounded border border-line px-2 py-1.5 text-sm" />
                  <div className="md:col-span-6"><Btn variant="secondary">{n.status === "CORRECTIVE" ? L("Submit for verification", "إرسال للتحقق") : L("Record investigation", "تسجيل التحقيق")}</Btn></div>
                </form>
              )}
              {canVerify && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                  <form action={verifyNcr.bind(null, n.id, true)}><Btn>{L("Verified — close", "تم التحقق — إغلاق")}</Btn></form>
                  <form action={verifyNcr.bind(null, n.id, false)} className="flex gap-1">
                    <input name="note" required minLength={3} placeholder={L("What is still wrong?", "ما الذي ما زال خاطئاً؟")} className="w-56 rounded border border-line px-2 py-1.5 text-sm" />
                    <Btn variant="danger">{L("Not accepted", "غير مقبول")}</Btn>
                  </form>
                </div>
              )}
              {n.status === "VERIFY" && !canVerify && <p className="mt-2 text-xs text-amber-700">{clientNcr ? L("Waiting for the client to verify on site.", "بانتظار تحقق العميل في الموقع.") : L("Waiting for RGS QA to verify.", "بانتظار تحقق جودة RGS.")}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
