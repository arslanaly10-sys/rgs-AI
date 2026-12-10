import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { contractPnl } from "@/lib/pnl";
import { CONDITIONS, type Condition, type EstLine } from "@/lib/estimate";
import { setEstimateStatus } from "@/app/actions/estimates";
import { Btn, PageHeader, Pill, fmtDate } from "@/components/ui";
import { EstimateEditor } from "@/components/EstimateEditor";

export const dynamic = "force-dynamic";

export default async function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) notFound();
  const { id } = await params;
  const e = await prisma.estimate.findUnique({ where: { id }, include: { opportunity: { select: { number: true, bidDue: true } } } });
  if (!e) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);

  // the client's own rate card, from this job's contract or the client's biggest running contract
  const contract = e.contractId
    ? await prisma.contract.findUnique({ where: { id: e.contractId }, select: { id: true, code: true } })
    : await prisma.contract.findFirst({ where: { client: { name: e.client } }, orderBy: { valueSar: "desc" }, select: { id: true, code: true } });
  const rates = contract ? Object.fromEntries((await prisma.rateLine.findMany({ where: { contractId: contract.id } })).map((r) => [r.code, r.rateSar])) : {};

  // what running jobs under the same site condition say about labour
  const pnl = await contractPnl(prisma);
  const won = await prisma.estimate.findMany({ where: { status: "WON", contractId: { not: null }, condition: e.condition } });
  const ratios = won.map((w) => pnl.find((r) => r.id === w.contractId)).filter((r) => r && r.pctDone >= 10).map((r) => {
    const earned = r!.budgetByCat.LABOUR * (r!.pctDone / 100);
    return { code: r!.code, ratio: earned > 0 ? r!.costByCat.LABOUR / earned : 1 };
  });
  const avg = ratios.length ? ratios.reduce((a, x) => a + x.ratio, 0) / ratios.length : 1;
  const learning = avg >= 1.05 ? { ratio: avg, jobs: ratios.map((x) => x.code), implied: CONDITIONS[e.condition as Condition].factor * avg } : null;

  const closed = e.status === "WON" || e.status === "LOST";
  const tone = { DRAFT: "neutral", SENT: "info", WON: "good", LOST: "bad" } as const;
  const label: Record<string, string> = { DRAFT: L("Draft", "مسودة"), SENT: L("Sent", "مرسل"), WON: L("Won", "فوز"), LOST: L("Lost", "خسارة") };

  return (
    <div className="space-y-5">
      <PageHeader title={`${e.number}: ${e.title}`}
        sub={`${e.client}${e.location ? `, ${e.location}` : ""}. ${L("Prepared by", "إعداد")} ${e.preparedBy}, ${fmtDate(e.createdAt, s.lang)}${e.opportunity ? `. ${L("Tender", "المناقصة")} ${e.opportunity.number}${e.opportunity.bidDue ? `, ${L("due", "الاستحقاق")} ${fmtDate(e.opportunity.bidDue, s.lang)}` : ""}` : ""}.`}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone[e.status as keyof typeof tone] ?? "neutral"}>{label[e.status] ?? e.status}</Pill>
          <Link href={`/quote/${e.id}`} target="_blank" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Quote to print", "عرض السعر للطباعة")}</Link>
          <Link href="/estimates" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("All estimates", "كل التقديرات")}</Link>
        </div>} />

      <EstimateEditor id={e.id} lang={s.lang} readOnly={closed} rates={rates} rateSource={contract?.code ?? null} learning={learning}
        initial={{ title: e.title, client: e.client, location: e.location, condition: e.condition as Condition, lines: e.lines as EstLine[], labourRateSar: e.labourRateSar, overheadPct: e.overheadPct, riskPct: e.riskPct, marginPct: e.marginPct }} />

      <div className="rounded-lg border border-line bg-white p-4 text-sm">
        <div className="mb-2 font-semibold">{L("Outcome", "النتيجة")}</div>
        {closed ? (
          <p>{e.status === "WON" ? L(`Won on ${fmtDate(e.decidedAt, s.lang)}.`, `فوز في ${fmtDate(e.decidedAt, s.lang)}.`) : L(`Lost on ${fmtDate(e.decidedAt, s.lang)}: ${e.lostReason ?? ""}`, `خسارة في ${fmtDate(e.decidedAt, s.lang)}: ${e.lostReason ?? ""}`)}{e.winnerPriceSar ? L(` The winning price was SAR ${Math.round(e.winnerPriceSar).toLocaleString("en-US")}.`, ` سعر الفائز ${Math.round(e.winnerPriceSar).toLocaleString("en-US")} ريال.`) : ""}{e.contractId ? <> <Link href="/profit" className="underline">{L("See how the job is doing.", "اطلع على أداء العمل.")}</Link></> : null}</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            {e.status === "DRAFT" && <form action={setEstimateStatus.bind(null, e.id)}><input type="hidden" name="status" value="SENT" /><Btn>{L("Mark as sent to the client", "تعليم كمرسل إلى العميل")}</Btn></form>}
            {e.status === "SENT" && <>
              <span className="text-muted">{L(`Sent ${fmtDate(e.sentAt, s.lang)}, valid until ${fmtDate(e.validUntil, s.lang)}.`, `أُرسل ${fmtDate(e.sentAt, s.lang)}، صالح حتى ${fmtDate(e.validUntil, s.lang)}.`)}</span>
              <form action={setEstimateStatus.bind(null, e.id)}><input type="hidden" name="status" value="WON" /><Btn>{L("Won", "فوز")}</Btn></form>
              <form action={setEstimateStatus.bind(null, e.id)} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="status" value="LOST" />
                <input name="lostReason" required placeholder={L("Why we lost", "سبب الخسارة")} className="rounded border border-line px-2 py-1.5" />
                <input name="winnerPriceSar" type="number" min={0} step={1000} placeholder={L("Winning price, SAR (if known)", "سعر الفائز (إن عُرف)")} className="w-56 rounded border border-line px-2 py-1.5" />
                <Btn variant="secondary">{L("Lost", "خسارة")}</Btn>
              </form>
              <form action={setEstimateStatus.bind(null, e.id)}><input type="hidden" name="status" value="DRAFT" /><Btn variant="ghost">{L("Back to draft", "إعادة إلى مسودة")}</Btn></form>
            </>}
          </div>
        )}
      </div>
    </div>
  );
}
