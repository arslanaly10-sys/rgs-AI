import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { designNeeds, designProblem, newestFirst, waitDays, median, licenceDays, RULES, REASON, DAY, type Reason } from "@/lib/design";
import { Card, Kpi, PageHeader, Pill } from "@/components/ui";
import { label } from "@/lib/i18n";
import { DecideForm } from "@/components/DesignForms";
import { STATUS } from "@/lib/palette";

export const dynamic = "force-dynamic";

const RGS = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"];
const STANDING = ["ERECTING", "INSPECTION_PENDING", "ACTIVE", "MODIFICATION", "DISMANTLE_REQUESTED"];
type Todo = { tone: "bad" | "warn" | "info"; en: string; ar: string; href: string };

/** Every scaffold's design: what it needs, which revision it stands on, who checked it, and what is held up. */
export default async function Designs() {
  const s = await requireSession();
  if (isClient(s) || !RGS.includes(s.user.role)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const locale = ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
  const day = (d: Date) => d.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "Asia/Riyadh" });
  const days = (n: number) => (ar ? `${Math.round(n)} يوم` : `${Math.round(n)} ${Math.round(n) === 1 ? "day" : "days"}`);
  const canDecide = ["ADMIN", "RGS_MANAGER"].includes(s.user.role);
  const now = new Date();

  const [scaffolds, engineers] = await Promise.all([
    prisma.scaffold.findMany({ where: { siteId: { in: await visibleSiteIds(s) }, status: { not: "DISMANTLED" } }, include: { site: { select: { code: true, offshore: true } }, designs: { include: { engineer: true } } }, orderBy: { tagNo: "asc" } }),
    prisma.designEngineer.findMany({ orderBy: { sceExpiry: "desc" } }),
  ]);
  const rows = scaffolds.map((sc) => {
    const need = designNeeds(sc, sc.site.offshore);
    const revs = newestFirst(sc.designs);
    const approved = revs.find((d) => d.status === "APPROVED");
    return { sc, need, revs, latest: revs[0], approved, problem: designProblem(sc, sc.designs, sc.site.offshore) };
  });
  const waiting = rows.filter((r) => r.latest?.status === "SUBMITTED").sort((a, b) => a.latest!.submittedAt.getTime() - b.latest!.submittedAt.getTime());
  const breaches = rows.filter((r) => STANDING.includes(r.sc.status) && r.problem && (r.sc.status === "ERECTING" || r.problem.code !== "WAITING"));
  const live = rows.filter((r) => r.sc.status !== "REQUESTED");
  const engineered = live.filter((r) => r.need.category === "ENGINEERED").length;
  const decided = scaffolds.flatMap((x) => x.designs).filter((d) => d.decidedAt && d.decidedAt.getTime() > now.getTime() - 60 * DAY);
  const turn = median(decided.map((d) => waitDays(d)));
  const oldest = waiting[0] ? waitDays(waiting[0].latest!, now) : 0;

  // ---------- what to do ----------
  const todo: Todo[] = [];
  for (const r of breaches) {
    const p = r.problem!, tag = r.sc.tagNo, href = `/scaffolds/${r.sc.id}`;
    if (r.sc.status === "ERECTING") todo.push({ tone: "bad", href, en: `${tag} is being erected and ${p.en.charAt(0).toLowerCase()}${p.en.slice(1)}. Stop the erection crew until it is approved; the rule is no drawing, no build.`, ar: `${tag} قيد التركيب و${p.ar}. أوقف طاقم التركيب حتى الاعتماد؛ القاعدة: لا رسم، لا تركيب.` });
    else if (p.code === "NO_DESIGN") todo.push({ tone: "bad", href, en: `${tag} is standing with no design on file${r.need.category === "ENGINEERED" ? ` and it needs an engineered one (${r.need.reasons.map((x) => REASON[x].en).join(", ")})` : ""}. Get it checked against the drawing it was built to, or stop using it.`, ar: `${tag} قائمة دون تصميم مسجل${r.need.category === "ENGINEERED" ? ` وتحتاج تصميماً هندسياً (${r.need.reasons.map((x) => REASON[x].ar).join("، ")})` : ""}. راجعها مقابل الرسم الذي بُنيت عليه أو أوقف استخدامها.` });
    else todo.push({ tone: "bad", href, en: `${tag} is in use outside its design: ${p.en}. Submit a revision for the scaffold as built, or bring it back within the drawing.`, ar: `${tag} قيد الاستخدام خارج تصميمها: ${p.ar}. قدّم مراجعة للسقالة كما بُنيت أو أعدها ضمن الرسم.` });
  }
  for (const r of waiting.filter((x) => waitDays(x.latest!, now) > RULES.SLOW_DAYS)) {
    todo.push({ tone: "warn", href: `/scaffolds/${r.sc.id}`, en: `${r.sc.tagNo} rev ${r.latest!.rev} has waited ${days(waitDays(r.latest!, now))} for approval${r.sc.site.offshore ? ", and offshore crews and boat slots are booked around it" : ""}. Usual turnaround is ${days(turn)}.`, ar: `${r.sc.tagNo} المراجعة ${r.latest!.rev} تنتظر الاعتماد منذ ${days(waitDays(r.latest!, now))}${r.sc.site.offshore ? "، وطواقم البحر ومواعيد القوارب محجوزة حولها" : ""}. المعتاد ${days(turn)}.` });
  }
  for (const e of engineers) {
    const d = licenceDays(e, now);
    if (d < 0) todo.push({ tone: "warn", href: "#engineers", en: `${e.name}'s engineering licence (${e.sceNo}) ran out ${days(-d)} ago. Until it is renewed, the portal will not accept this engineer as checker on a new design.`, ar: `رخصة ${e.nameAr} الهندسية (${e.sceNo}) انتهت منذ ${days(-d)}. حتى التجديد، لن تقبل البوابة هذا المهندس مراجعاً لأي تصميم جديد.` });
    else if (d <= RULES.LICENCE_WARN_DAYS) todo.push({ tone: "info", href: "#engineers", en: `${e.name}'s engineering licence (${e.sceNo}) ends in ${days(d)}. Renew it now, or only ${((n) => (n === 1 ? "one engineer" : `${n} engineers`))(engineers.filter((x) => licenceDays(x, now) > RULES.LICENCE_WARN_DAYS).length)} will be left to check designs.`, ar: `رخصة ${e.nameAr} الهندسية (${e.sceNo}) تنتهي خلال ${days(d)}. جددها الآن، وإلا سيبقى ${engineers.filter((x) => licenceDays(x, now) > RULES.LICENCE_WARN_DAYS).length} مهندس فقط لمراجعة التصاميم.` });
  }
  const color = { bad: STATUS.critical, warn: STATUS.warning, info: STATUS.neutral };
  const statusPill = (st: string) => st === "APPROVED" ? <Pill tone="good">{L("approved", "معتمد")}</Pill> : st === "SUBMITTED" ? <Pill tone="warn">{L("waiting", "بانتظار الاعتماد")}</Pill> : st === "REJECTED" ? <Pill tone="bad">{L("rejected", "مرفوض")}</Pill> : <Pill>{L("superseded", "مستبدل")}</Pill>;
  const reasons = (rs: string[]) => rs.map((x) => (ar ? REASON[x as Reason]?.ar : REASON[x as Reason]?.en) ?? x).join(ar ? "، " : ", ");

  return (
    <div className="space-y-6">
      <PageHeader backdrop="topography"
        title={L("Scaffold design register", "سجل تصاميم السقالات")}
        sub={L("Every scaffold's drawing: whether it needs an engineer, the revision it stands on, who checked and approved it. No scaffold is erected until its latest revision is approved and covers it as it will be built.", "رسم كل سقالة: هل تحتاج مهندساً، والمراجعة التي تقوم عليها، ومن راجعها واعتمدها. لا تُركب سقالة حتى تُعتمد آخر مراجعة لها وتغطيها كما ستُبنى.")}
        actions={<Link href="/scaffolds" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Scaffold tags", "بطاقات السقالات")}</Link>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Outside their design", "خارج تصميمها")} value={String(breaches.length)} sub={L("erecting or standing without a covering approved design", "قيد التركيب أو قائمة دون تصميم معتمد يغطيها")} tone={breaches.length ? "bad" : "good"} />
        <Kpi label={L("Waiting for approval", "بانتظار الاعتماد")} value={String(waiting.length)} sub={waiting.length ? L(`oldest ${days(oldest)}`, `الأقدم ${days(oldest)}`) : L("none waiting", "لا شيء بانتظار")} tone={oldest > RULES.SLOW_DAYS ? "warn" : "neutral"} />
        <Kpi label={L("Approval time", "مدة الاعتماد")} value={days(turn)} sub={L(`median of ${decided.length} decisions, last 60 days`, `الوسيط لـ ${decided.length} قراراً، آخر 60 يوماً`)} />
        <Kpi label={L("Need an engineer", "تحتاج مهندساً")} value={ar ? `${engineered} من ${live.length}` : `${engineered} of ${live.length}`} sub={L("live scaffolds with an engineered design rule", "سقالات قائمة أو مخططة تنطبق عليها قاعدة التصميم الهندسي")} />
      </div>

      {todo.length > 0 && (
        <Card title={L("What to do", "ما يجب فعله")}>
          <ul className="space-y-3 text-sm">
            {todo.map((t, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: color[t.tone] }} />
                <div className="min-w-0 flex-1">{ar ? t.ar : t.en} <Link href={t.href} className="underline">{L("Open", "فتح")}</Link></div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={L(`Waiting for a decision (${waiting.length})`, `بانتظار القرار (${waiting.length})`)}>
        {waiting.length === 0 ? <p className="text-sm text-muted">{L("Nothing waiting.", "لا شيء بانتظار القرار.")}</p> : (
          <ul className="divide-y divide-line">
            {waiting.map(({ sc, latest, revs }) => {
              const d = latest!, prev = revs[1];
              return (
                <li key={d.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <Link href={`/scaffolds/${sc.id}`} className="font-medium underline-offset-2 hover:underline">{sc.tagNo}</Link>
                    <span className="font-mono text-xs text-muted">{d.drawingNo} rev {d.rev}</span>
                    {d.category === "ENGINEERED" ? <Pill tone="info">{L("engineered", "هندسي")}</Pill> : <Pill>{L("standard", "قياسي")}</Pill>}
                    <span className="text-xs text-muted">{L(`submitted ${day(d.submittedAt)} by ${d.designedBy}, waiting ${days(waitDays(d, now))}`, `قُدم ${day(d.submittedAt)} من ${d.designedBy}، ينتظر منذ ${days(waitDays(d, now))}`)}</span>
                  </div>
                  <div className="mt-1 text-xs text-muted"><bdi dir="ltr">{d.heightM} m</bdi>{ar ? "، " : ", "}{d.loadClass}{d.reasons.length > 0 && <>{ar ? "، " : ", "}{L("engineered because: ", "هندسي لأنه: ")}{reasons(d.reasons)}</>}</div>
                  {prev?.status === "REJECTED" && prev.comment && <div className="mt-1 text-xs">{L(`Rev ${prev.rev} was rejected: `, `رُفضت المراجعة ${prev.rev}: `)}<span className="italic">{prev.comment}</span></div>}
                  {canDecide && <DecideForm design={d} engineers={engineers} ar={ar} me={s.user.name} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title={L("Register", "السجل")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="border-b border-line text-xs text-muted">
              <th className="px-2 py-2 text-start font-medium">{L("Scaffold", "السقالة")}</th>
              <th className="px-2 py-2 text-start font-medium">{L("Needs", "يحتاج")}</th>
              <th className="px-2 py-2 text-start font-medium">{L("Latest revision", "آخر مراجعة")}</th>
              <th className="px-2 py-2 text-start font-medium">{L("Checked by", "راجعه")}</th>
              <th className="px-2 py-2 text-start font-medium">{L("Approved", "اعتُمد")}</th>
              <th className="px-2 py-2 text-start font-medium">{L("Can it be built or used?", "هل يمكن تركيبها أو استخدامها؟")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ sc, need, latest, approved, problem }) => {
                const breach = STANDING.includes(sc.status) && problem && (sc.status === "ERECTING" || problem.code !== "WAITING");
                return (
                  <tr key={sc.id}>
                    <td className="px-2 py-2"><Link href={`/scaffolds/${sc.id}`} className="font-medium underline-offset-2 hover:underline">{sc.tagNo}</Link><div className="text-[11px] text-muted"><bdi dir="ltr">{sc.heightM} m</bdi>{ar ? "، " : ", "}{sc.loadClass.replace(/ \(.*/, "")}{ar ? "، " : ", "}{label(sc.status, s.lang).toLowerCase()}</div></td>
                    <td className="px-2 py-2 text-xs">{need.category === "ENGINEERED" ? <><span className="font-medium">{L("Engineer", "مهندس")}</span><div className="text-muted">{reasons(need.reasons)}</div></> : <span className="text-muted">{L("Standard drawing", "رسم قياسي")}</span>}</td>
                    <td className="px-2 py-2 text-xs">{latest ? <><span className="font-mono">rev {latest.rev}</span> {statusPill(latest.status)}</> : <span className="text-muted">{L("none", "لا يوجد")}</span>}</td>
                    <td className="px-2 py-2 text-xs">{approved?.engineer ? <>{ar ? approved.engineer.nameAr : approved.engineer.name}<div className="font-mono text-muted">{approved.calcRef}</div></> : approved ? <span className="text-muted">{L("not needed", "غير مطلوب")}</span> : ""}</td>
                    <td className="px-2 py-2 text-xs">{approved?.decidedAt ? <>{day(approved.decidedAt)}<div className="text-muted">{approved.decidedBy}</div></> : ""}</td>
                    <td className="px-2 py-2 text-xs">{!problem ? <Pill tone="good">{L("yes", "نعم")}</Pill> : <span style={{ color: breach ? STATUS.critical : undefined }} className={breach ? "font-medium" : "text-muted"}>{ar ? problem.ar : problem.en}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("Design engineers", "مهندسو التصميم")}>
          <ul id="engineers" className="divide-y divide-line text-sm">
            {engineers.map((e) => {
              const d = licenceDays(e, now);
              const signed = scaffolds.flatMap((x) => x.designs).filter((x) => x.engineerId === e.id && x.status === "APPROVED").length;
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div><div className="font-medium">{ar ? e.nameAr : e.name}</div><div className="text-xs text-muted">{e.title}{ar ? "، " : ", "}<bdi dir="ltr">{e.sceNo}</bdi>{ar ? "، " : ", "}{L(`${signed} current designs`, `${signed} تصاميم سارية`)}</div></div>
                  {d < 0 ? <Pill tone="bad">{L(`licence expired ${day(e.sceExpiry)}`, `الرخصة منتهية ${day(e.sceExpiry)}`)}</Pill> : d <= RULES.LICENCE_WARN_DAYS ? <Pill tone="warn">{L(`licence ends ${day(e.sceExpiry)}`, `تنتهي الرخصة ${day(e.sceExpiry)}`)}</Pill> : <Pill tone="good">{L(`licence to ${day(e.sceExpiry)}`, `الرخصة حتى ${day(e.sceExpiry)}`)}</Pill>}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title={L("The rules", "القواعد")}>
          <ul className="list-disc space-y-1.5 ps-4 text-xs text-muted">
            <li>{L(`An engineered design, with a named engineer whose licence is in date and a calculation, is needed for scaffolds that are ${(Object.keys(REASON) as Reason[]).map((r) => REASON[r].en).join("; ")}. Everything else goes up to a standard drawing approved by the operations manager.`, `يلزم تصميم هندسي بمهندس مسمى برخصة سارية وحسابات للسقالات: ${(Object.keys(REASON) as Reason[]).map((r) => REASON[r].ar).join("؛ ")}. وغير ذلك يُبنى وفق رسم قياسي يعتمده مدير العمليات.`)}</li>
            <li>{L("Nobody approves a revision they drew.", "لا يعتمد أحد مراجعة أعدها بنفسه.")}</li>
            <li>{L(`Erection cannot start, and cannot be signed off, unless the latest revision is approved and covers the scaffold's type, load class and height (to within ${RULES.HEIGHT_TOLERANCE_M} m).`, `لا يبدأ التركيب ولا يُسلّم ما لم تُعتمد آخر مراجعة وتغطي نوع السقالة وفئة حملها وارتفاعها (بفارق ${RULES.HEIGHT_TOLERANCE_M} م).`)}</li>
            <li>{L("A standing scaffold that no longer matches its approved revision raises a critical alert for RGS and the client.", "السقالة القائمة التي لم تعد تطابق مراجعتها المعتمدة ترفع تنبيهاً حرجاً لـ RGS والعميل.")}</li>
            <li>{L("These thresholds are RGS settings meant to meet the client's scaffold standard; set them to match your procedure.", "هذه الحدود إعدادات لدى RGS لتلبية معيار العميل للسقالات؛ اضبطها وفق إجراءاتكم.")}</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
