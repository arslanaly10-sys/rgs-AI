import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, fmtDate, sar } from "@/components/ui";
import { STAGES, STAGE_LABEL } from "@/lib/crm";
import { addOpportunity, moveOpportunity, toggleCheck } from "@/app/actions/crm";
import { CheckSquare, Square } from "lucide-react";
import { none } from "@/lib/i18n";

export default async function Crm() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) redirect("/");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const opps = await prisma.opportunity.findMany({ orderBy: [{ bidDue: "asc" }] });
  const open = opps.filter((o) => !["WON", "LOST"].includes(o.stage));
  const won = opps.filter((o) => o.stage === "WON"), lost = opps.filter((o) => o.stage === "LOST");
  const weighted = open.reduce((a, o) => a + (o.valueSar * o.probability) / 100, 0);
  const dueSoon = open.filter((o) => o.bidDue && o.bidDue.getTime() - Date.now() < 14 * 86_400_000 && o.bidDue.getTime() > Date.now());
  const M = (n: number) => `SAR ${(n / 1e6).toFixed(1)} M`;
  return (
    <div className="space-y-6">
      <PageHeader actions={<Link href="/estimates" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Estimates and quotes", "التقديرات وعروض الأسعار")}</Link>} title={L("Tenders & pipeline", "المناقصات وخط الفرص")} sub={L("Every bid RGS is chasing, its weighted value and its tender-compliance checklist (vendor registration, IKTVA, Nitaqat, ZATCA, ISO, HSE record). The portal's own delivery record (on-time commitments, NCR closure, TRIR) is the evidence pack for the next bid.", "كل مناقصة تسعى لها RGS وقيمتها المرجحة وقائمة الامتثال. سجل الأداء في البوابة هو ملف الأدلة للعطاء القادم.")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Open pipeline", "الفرص المفتوحة")} value={M(open.reduce((a, o) => a + o.valueSar, 0))} sub={`${open.length} ${L("opportunities", "فرصة")}`} />
        <Kpi label={L("Weighted", "المرجح")} value={M(weighted)} />
        <Kpi label={L("Bids due in 14 days", "عطاءات خلال 14 يوماً")} value={String(dueSoon.length)} tone={dueSoon.length ? "warn" : "neutral"} />
        <Kpi label={L("Win rate (value)", "نسبة الفوز (بالقيمة)")} value={won.length + lost.length ? `${Math.round((won.reduce((a, o) => a + o.valueSar, 0) / [...won, ...lost].reduce((a, o) => a + o.valueSar, 0)) * 100)}%` : none(s.lang)} sub={`${won.length} ${L("won", "فوز")}, ${lost.length} ${L("lost", "خسارة")}`} />
        <Kpi label={L("Won this year", "الفوز هذا العام")} value={M(won.reduce((a, o) => a + o.valueSar, 0))} tone="good" />
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {STAGES.map((st) => {
          const col = opps.filter((o) => o.stage === st);
          return (
            <div key={st} className="w-72 shrink-0 rounded-lg bg-slate-50 p-2">
              <div className="mb-2 flex items-baseline justify-between px-1 text-sm font-semibold"><span>{STAGE_LABEL[st][ar ? 1 : 0]}</span><span className="text-xs font-normal text-muted">{col.length}, {M(col.reduce((a, o) => a + o.valueSar, 0))}</span></div>
              <div className="space-y-2">
                {col.map((o) => {
                  const cl = o.checklist as { item: string; done: boolean }[];
                  const doneN = cl.filter((c) => c.done).length;
                  const late = o.bidDue && !["WON", "LOST", "SUBMITTED", "NEGOTIATE"].includes(o.stage) && o.bidDue.getTime() < Date.now();
                  return (
                    <details key={o.id} className="rounded border border-line bg-white p-2 text-sm">
                      <summary className="cursor-pointer list-none">
                        <div className="font-medium">{o.title}</div>
                        <div className="text-xs text-muted">{o.client}, <span className="font-mono">{o.number}</span></div>
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                          <span className="font-medium tabular-nums">{sar(o.valueSar)}</span><Pill>{o.probability}%</Pill>
                          {o.bidDue && <Pill tone={late ? "bad" : "neutral"}>{L("due", "استحقاق")} {fmtDate(o.bidDue, s.lang)}</Pill>}
                          <Pill tone={doneN === cl.length ? "good" : "warn"}>{doneN}/{cl.length}</Pill>
                        </div>
                      </summary>
                      <div className="mt-2 space-y-2 border-t border-line pt-2">
                        <div className="text-xs text-slate-600">{o.service}, {o.source}, {L("owner", "المسؤول")} {o.owner}</div>
                        {o.notes && <div className="rounded bg-violet-50 p-1.5 text-xs text-violet-800">{o.notes}</div>}
                        {o.lostReason && <div className="text-xs text-tred">{L("Lost", "خسارة")}: {o.lostReason}</div>}
                        <ul className="space-y-0.5 text-xs">{cl.map((c, i) => (
                          <li key={i}><form action={toggleCheck.bind(null, o.id, i)}><button role="checkbox" aria-checked={c.done} className="inline-flex items-start gap-1.5 text-start hover:underline">{c.done ? <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : <Square className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}{c.item}</button></form></li>
                        ))}</ul>
                        <form action={moveOpportunity.bind(null, o.id)} className="flex flex-wrap gap-1">
                          <select name="stage" defaultValue={o.stage} className="rounded border border-line px-1 py-0.5 text-xs" aria-label={L("Stage", "المرحلة")}>{STAGES.map((x) => <option key={x} value={x}>{STAGE_LABEL[x][ar ? 1 : 0]}</option>)}</select>
                          <input name="lostReason" placeholder={L("reason if lost", "السبب عند الخسارة")} className="w-28 rounded border border-line px-1 py-0.5 text-xs" />
                          <Btn variant="secondary" className="!px-2 !py-0.5 text-xs">{L("Move", "نقل")}</Btn>
                        </form>
                      </div>
                    </details>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <Card title={L("New opportunity", "فرصة جديدة")}>
        <form action={addOpportunity} className="grid gap-2 text-sm md:grid-cols-6">
          <input name="client" required placeholder={L("Client", "العميل")} className="rounded border border-line px-2 py-1.5" />
          <input name="title" required placeholder={L("Scope / title", "النطاق / العنوان")} className="rounded border border-line px-2 py-1.5 md:col-span-2" />
          <input name="valueSar" type="number" min={0} step={100000} placeholder={L("Value SAR", "القيمة")} className="rounded border border-line px-2 py-1.5" />
          <input name="bidDue" type="date" className="rounded border border-line px-2 py-1.5" aria-label={L("Bid due", "موعد العطاء")} />
          <Btn>{L("Add", "إضافة")}</Btn>
        </form>
      </Card>
    </div>
  );
}
