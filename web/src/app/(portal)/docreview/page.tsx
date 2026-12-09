import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, Empty, fmtDate } from "@/components/ui";
import { svc } from "@/lib/services";
import { KIND_LABEL } from "@/lib/docs";
import { reviewDocument } from "@/app/actions/delivery";
import { none } from "@/lib/i18n";

const CODES = [
  ["A", "Approved: proceed", "معتمد: استمر", "good"],
  ["B", "Approved with comments: proceed, close comments in next revision", "معتمد بملاحظات: استمر وأغلق الملاحظات بالمراجعة التالية", "info"],
  ["C", "Not approved: revise and resubmit, work on hold", "غير معتمد: يعاد التقديم والعمل متوقف", "bad"],
] as const;

export default async function DocReview() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const [pending, done] = await Promise.all([
    prisma.docRecord.findMany({ where: { siteId: { in: siteIds }, status: "IFR" }, include: { site: true }, orderBy: { dueAt: "asc" } }),
    prisma.docRecord.findMany({ where: { siteId: { in: siteIds }, reviewedAt: { not: null } }, include: { site: true }, orderBy: { reviewedAt: "desc" }, take: 25 }),
  ]);
  const earlier = await prisma.docRecord.findMany({ where: { siteId: { in: siteIds }, number: { in: pending.map((p) => p.number) }, status: { in: ["SUPERSEDED", "REJECTED"] } }, orderBy: { issuedAt: "desc" } });
  const reviewer = client && s.user.clientRole !== "owner_viewer";
  const now = Date.now();
  const late = pending.filter((d) => d.dueAt && d.dueAt.getTime() < now);
  const days = done.map((d) => (d.reviewedAt!.getTime() - d.issuedAt.getTime()) / 86_400_000);
  const avg = days.length ? days.reduce((a, b) => a + b, 0) / days.length : 0;
  const codeShare = (c: string) => (done.length ? Math.round((done.filter((d) => d.code === c).length / done.length) * 100) : 0);
  return (
    <div className="space-y-6">
      <PageHeader
        title={client ? L("Documents for your review", "مستندات لمراجعتكم") : L("Documents with the client", "مستندات لدى العميل")}
        sub={L(
          "Return each document with a review code. B and C need a comment: it goes straight to the author, and the document-controller agent tracks the next revision. Late reviews hold up work, so the oldest are at the top.",
          "أعيدوا كل مستند برمز مراجعة. الرمزان B وC يحتاجان ملاحظة تصل للمؤلف مباشرة، ويتابع الوكيل المراجعة التالية. المراجعات المتأخرة تعطل العمل لذا الأقدم في الأعلى.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Waiting for review", "بانتظار المراجعة")} value={String(pending.length)} tone={pending.length ? "warn" : "good"} />
        <Kpi label={L("Past reply date", "تجاوزت موعد الرد")} value={String(late.length)} tone={late.length ? "bad" : "good"} />
        <Kpi label={L("Average turnaround", "متوسط زمن المراجعة")} value={`${avg.toFixed(1)} d`} sub={L("contract allows 5 days", "العقد يسمح بـ 5 أيام")} tone={avg <= 5 ? "good" : "warn"} />
        <Kpi label={L("Codes A, B, C", "الرموز A, B, C")} value={`${codeShare("A")}, ${codeShare("B")}, ${codeShare("C")} %`} />
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {CODES.map(([c, en, a, tone]) => <div key={c} className="flex items-start gap-2 rounded-lg border border-line bg-white p-2 text-xs"><Pill tone={tone}>{c}</Pill><span>{ar ? a : en}</span></div>)}
      </div>
      <Card title={L("Waiting", "بانتظار المراجعة")}>
        {pending.length === 0 && <Empty>{L("Nothing waiting for review.", "لا شيء بانتظار المراجعة.")}</Empty>}
        <ul className="divide-y divide-line">
          {pending.map((d) => {
            const prev = earlier.find((e) => e.number === d.number);
            const isLate = d.dueAt && d.dueAt.getTime() < now;
            return (
              <li key={d.id} id={d.id} className="scroll-mt-24 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted">{d.number} rev {d.rev}</span>
                  <span className="font-medium">{d.title}</span>
                  <Pill tone="neutral">{KIND_LABEL[d.kind]?.[ar ? 1 : 0] ?? d.kind}</Pill>
                  {isLate && <Pill tone="bad">{L("past reply date", "تجاوز موعد الرد")}</Pill>}
                  <span className="ms-auto text-xs text-muted">{d.site.code}{d.service && `, ${svc(d.service, s.lang)}`}, {L("issued", "صدر")} {fmtDate(d.issuedAt, s.lang)}, {L("reply by", "الرد قبل")} {fmtDate(d.dueAt, s.lang)}</span>
                </div>
                {prev && <p className="mt-1 text-xs text-slate-600">{L(`Previous rev ${prev.rev} was returned code ${prev.code || none(s.lang)}`, `المراجعة السابقة ${prev.rev} أعيدت برمز ${prev.code || none(s.lang)}`)}{prev.reviewer && ` (${prev.reviewer})`}. {L("Check the comments were closed.", "تحقق من إغلاق الملاحظات.")}</p>}
                {reviewer ? (
                  <form action={reviewDocument.bind(null, d.id)} className="mt-2 flex flex-wrap items-center gap-2">
                    {CODES.map(([c]) => <label key={c} className="flex items-center gap-1 rounded border border-line px-2 py-1 text-sm"><input type="radio" name="code" value={c} required />{c}</label>)}
                    <input name="comment" placeholder={L("Comments (required for B and C)", "الملاحظات (مطلوبة لـ B وC)")} className="min-w-72 flex-1 rounded border border-line px-2 py-1.5 text-sm" />
                    <Btn>{L("Return to RGS", "إعادة إلى RGS")}</Btn>
                  </form>
                ) : <p className="mt-1 text-xs text-muted">{L("With", "لدى")} {d.reviewer || L("the client", "العميل")}</p>}
              </li>
            );
          })}
        </ul>
      </Card>
      <Card title={L("Recently reviewed", "تمت مراجعتها مؤخراً")}>
        <Table head={[L("Document", "المستند"), L("Code", "الرمز"), L("Reviewer", "المراجع"), L("Turnaround", "المدة"), L("Site", "الموقع")]}>
          {done.map((d) => (
            <tr key={d.id} className="border-t border-line">
              <Td><span className="font-mono text-xs text-muted">{d.number} rev {d.rev}</span><div>{d.title}</div></Td>
              <Td><Pill tone={d.code === "A" ? "good" : d.code === "B" ? "info" : "bad"}>{d.code || none(s.lang)}</Pill></Td>
              <Td className="text-xs">{d.reviewer}<div className="text-muted">{fmtDate(d.reviewedAt, s.lang)}</div></Td>
              <Td className="text-xs">{((d.reviewedAt!.getTime() - d.issuedAt.getTime()) / 86_400_000).toFixed(1)} d</Td>
              <Td className="text-xs">{d.site.code}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
