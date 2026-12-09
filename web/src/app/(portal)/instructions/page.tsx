import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Empty, fmtDateTime } from "@/components/ui";
import { SERVICES, SERVICE_ORDER, svc } from "@/lib/services";
import { acknowledgeInstruction, instructionToVariation, issueInstruction, setInstructionStatus } from "@/app/actions/delivery";

const TONE = { ISSUED: "warn", ACKNOWLEDGED: "info", IN_PROGRESS: "info", DONE: "good", VO_RAISED: "ai" } as const;
const LBL: Record<string, [string, string]> = { ISSUED: ["Awaiting RGS", "بانتظار RGS"], ACKNOWLEDGED: ["Acknowledged", "تم الاستلام"], IN_PROGRESS: ["In progress", "قيد التنفيذ"], DONE: ["Done", "منجز"], VO_RAISED: ["Variation raised", "أمر تغيير"] };

export default async function Instructions() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const commercial = new Set(await commercialSiteIds(s));
  const rows = await prisma.instruction.findMany({ where: { siteId: { in: siteIds } }, include: { site: true }, orderBy: { issuedAt: "desc" } });
  const vos = await prisma.variation.findMany({ where: { number: { in: rows.map((r) => r.variationNo ?? "").filter(Boolean) } } });
  const voBy = new Map(vos.map((v) => [v.number, v]));
  const issueSites = await prisma.site.findMany({ where: { id: { in: siteIds.filter((x) => commercial.has(x)) } }, orderBy: { code: "asc" } });
  const canIssue = client && s.user.clientRole !== "owner_viewer" && s.user.role !== "CLIENT_INSPECTOR" && issueSites.length > 0;
  const rgsLead = !client && ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const mgr = !client && ["ADMIN", "RGS_MANAGER"].includes(s.user.role);
  const ackMins = rows.filter((r) => r.ackAt).map((r) => (r.ackAt!.getTime() - r.issuedAt.getTime()) / 60000);
  const medAck = ackMins.length ? Math.round(ackMins.sort((a, b) => a - b)[Math.floor(ackMins.length / 2)]) : 0;
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Site instructions & changes", "تعليمات الموقع والتغييرات")}
        sub={L(
          "Give RGS an instruction here, by WhatsApp, Teams or email — the intake agent logs it with a number, acknowledges it, and flags cost or time impact. Anything that costs money becomes a priced variation you approve before it is charged.",
          "أعطوا RGS تعليماتكم هنا أو عبر واتساب أو تيمز أو البريد — يسجلها الوكيل برقم ويؤكد الاستلام ويحدد الأثر المالي والزمني. أي تكلفة تصبح أمر تغيير مسعّراً توافقون عليه قبل الفوترة.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Open instructions", "تعليمات مفتوحة")} value={String(rows.filter((r) => !["DONE", "VO_RAISED"].includes(r.status)).length)} />
        <Kpi label={L("Awaiting RGS", "بانتظار RGS")} value={String(rows.filter((r) => r.status === "ISSUED").length)} tone={rows.some((r) => r.status === "ISSUED") ? "warn" : "good"} />
        <Kpi label={L("Median time to acknowledge", "متوسط زمن الاستلام")} value={medAck < 60 ? `${medAck} min` : `${Math.round(medAck / 60)} h`} tone={medAck <= 60 ? "good" : "warn"} />
        <Kpi label={L("Became variations", "تحولت لأوامر تغيير")} value={String(rows.filter((r) => r.variationNo).length)} />
      </div>
      {canIssue && (
        <Card title={L("Give a new instruction", "إصدار تعليمات جديدة")}>
          <form action={issueInstruction} className="grid gap-2 md:grid-cols-6">
            <select name="siteId" className="rounded border border-line px-2 py-1.5 text-sm md:col-span-1" aria-label={L("Site", "الموقع")}>
              {issueSites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
            </select>
            <select name="service" className="rounded border border-line px-2 py-1.5 text-sm md:col-span-1" aria-label={L("Service", "الخدمة")}>
              {SERVICE_ORDER.map((k) => <option key={k} value={k}>{svc(k, s.lang)}</option>)}
            </select>
            <input name="title" required minLength={4} placeholder={L("Short title, e.g. Extend scaffold to level +18 m", "عنوان قصير")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-4" />
            <textarea name="body" rows={2} placeholder={L("Details, location, tag or equipment number", "التفاصيل والموقع ورقم البطاقة")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-6" />
            <label className="flex items-center gap-1 text-sm md:col-span-2"><input type="checkbox" name="costImpact" /> {L("I expect a cost impact", "أتوقع أثراً مالياً")}</label>
            <label className="flex items-center gap-1 text-sm md:col-span-2"><input type="checkbox" name="timeImpact" /> {L("Changes the programme", "يغيّر البرنامج")}</label>
            <div className="md:col-span-2 md:text-end"><Btn>{L("Send to RGS", "إرسال إلى RGS")}</Btn></div>
          </form>
        </Card>
      )}
      <Card title={L("Instruction log", "سجل التعليمات")}>
        {rows.length === 0 && <Empty>{L("No instructions yet.", "لا توجد تعليمات.")}</Empty>}
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const vo = r.variationNo ? voBy.get(r.variationNo) : undefined;
            const seeMoney = commercial.has(r.siteId);
            return (
              <li key={r.id} id={r.id} className="flex flex-wrap items-start gap-3 py-3">
                <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: SERVICES[r.service].color }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{r.number}</span>
                    <span className="font-medium">{r.title}</span>
                    <Pill tone={TONE[r.status as keyof typeof TONE] ?? "neutral"}>{LBL[r.status]?.[ar ? 1 : 0] ?? r.status}</Pill>
                    {r.costImpact && <Pill tone="warn">{L("cost impact", "أثر مالي")}</Pill>}
                    {r.timeImpact && <Pill tone="warn">{L("time impact", "أثر زمني")}</Pill>}
                  </div>
                  {r.body && <p className="mt-1 text-sm text-slate-600">{r.body}</p>}
                  <div className="mt-1 text-xs text-slate-500">
                    <a className="text-brand" href={`/projects/${r.siteId}`}>{r.site.code}</a> · {L("issued by", "أصدرها")} {r.issuedBy} · {fmtDateTime(r.issuedAt, s.lang)}
                    {r.ackAt && <> · {L("acknowledged by", "استلمها")} {r.ackBy} {L("after", "بعد")} {Math.max(1, Math.round((r.ackAt.getTime() - r.issuedAt.getTime()) / 60000))} min</>}
                  </div>
                  {vo && (
                    <div className="mt-1 text-xs">
                      <a href={`/progress#vo-${vo.id}`} className="text-brand">{vo.number}</a>
                      {seeMoney && <> · SAR {vo.amountSar.toLocaleString("en-US")}</>} · {vo.status.replaceAll("_", " ").toLowerCase()}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {rgsLead && r.status === "ISSUED" && <form action={acknowledgeInstruction.bind(null, r.id)}><Btn variant="secondary">{L("Acknowledge", "تأكيد الاستلام")}</Btn></form>}
                  {rgsLead && r.status === "ACKNOWLEDGED" && <form action={setInstructionStatus.bind(null, r.id, "IN_PROGRESS")}><Btn variant="ghost">{L("Start", "بدء")}</Btn></form>}
                  {rgsLead && r.status === "IN_PROGRESS" && <form action={setInstructionStatus.bind(null, r.id, "DONE")}><Btn variant="ghost">{L("Mark done", "تم")}</Btn></form>}
                  {mgr && r.costImpact && !r.variationNo && <form action={instructionToVariation.bind(null, r.id)}><Btn>{L("Draft variation", "صياغة أمر تغيير")}</Btn></form>}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
