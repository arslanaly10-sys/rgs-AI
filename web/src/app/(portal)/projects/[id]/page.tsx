import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { siteHealth, dimText, type Dim } from "@/lib/health";
import { pendingSignOffs } from "@/lib/signoffs";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, Empty, fmtDate, sar } from "@/components/ui";
import { RagPill, ContactCard } from "@/components/blocks";
import { AgentFeed } from "@/components/AgentFeed";
import { CommitmentTable } from "@/components/delivery";
import { SERVICES, svc } from "@/lib/services";
import { PHASES } from "@/lib/phases";
import { submitFeedback } from "@/app/actions/delivery";
import { imgOr } from "@/lib/img";
import { label } from "@/lib/i18n";

const DIMS = [["safety", "Safety", "السلامة"], ["quality", "Quality", "الجودة"], ["schedule", "Schedule", "الجدول"], ["access", "Access & permits", "الدخول والتصاريح"], ["scaffolds", "Scaffolds", "السقالات"], ["commercial", "Commercial", "التجاري"]] as const;

export default async function Project360({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const { id } = await params;
  if (!(await visibleSiteIds(s)).includes(id)) notFound();
  const client = isClient(s);
  const money = (await commercialSiteIds(s)).includes(id);
  const site = await prisma.site.findUniqueOrThrow({ where: { id }, include: { contract: { include: { client: true } } } });
  const owner = site.ownerId ? await prisma.organization.findUnique({ where: { id: site.ownerId } }) : null;
  const [[h], signoffs, pkgs, commits, instr, ncrs, punch, docs, mob, feedback, acts, rgsTeam, clientTeam, vos, vals] = await Promise.all([
    siteHealth(prisma, [id], { commercial: money }),
    pendingSignOffs(prisma, [id], money),
    prisma.workPackage.findMany({ where: { siteId: id }, include: { tests: true }, orderBy: { dueDate: "asc" } }),
    prisma.commitment.findMany({ where: { siteId: id }, include: { site: true }, orderBy: { dueAt: "asc" } }),
    prisma.instruction.findMany({ where: { siteId: id }, orderBy: { issuedAt: "desc" }, take: 6 }),
    prisma.ncr.findMany({ where: { siteId: id, status: { not: "CLOSED" } }, orderBy: { raisedAt: "desc" } }),
    prisma.punchItem.count({ where: { siteId: id, status: "OPEN" } }),
    prisma.docRecord.findMany({ where: { siteId: id, status: { not: "SUPERSEDED" } }, orderBy: { issuedAt: "desc" }, take: 8 }),
    prisma.mobilisationItem.findMany({ where: { siteId: id } }),
    prisma.clientFeedback.findMany({ where: { siteId: id }, orderBy: { period: "asc" } }),
    prisma.agentAction.findMany({ where: { siteId: id, ...(client ? { clientVisible: true } : {}), OR: [{ agentId: { notIn: ["tag-reader", "gate-agent"] } }, { status: "ESCALATED" }] }, include: { agent: true }, orderBy: { at: "desc" }, take: 8 }),
    prisma.user.findMany({ where: { id: { in: ["u-pm", "u-sup", "u-qa", "u-hse", "u-qs"] } } }),
    prisma.user.findMany({ where: { orgId: site.contract.clientId, active: true }, orderBy: { escalation: "asc" }, take: 4 }),
    money ? prisma.variation.findMany({ where: { siteId: id } }) : Promise.resolve([]),
    money ? prisma.valuation.findMany({ where: { contractId: site.contractId } }) : Promise.resolve([]),
  ]);
  const ph = PHASES.findIndex((p) => p.id === site.phase);
  const phasePct = (pid: string) => {
    const list = mob.filter((m) => m.phase === pid && m.status !== "NA");
    return list.length ? Math.round((list.filter((m) => m.status === "DONE").length / list.length) * 100) : null;
  };
  const openCommit = commits.filter((c) => c.status !== "DONE");
  const viewOnly = s.user.clientRole === "owner_viewer" || s.user.role === "CLIENT_INSPECTOR";
  const canAct = (c: { kind: string; party: string }) => (client ? c.kind === "DEPENDENCY" && c.party === "CLIENT" && !viewOnly : ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role));
  const last = feedback[feedback.length - 1];
  const avg = (f: (typeof feedback)[number]) => (f.safety + f.quality + f.schedule + f.comms) / 4;
  const period = new Date().toISOString().slice(0, 7);
  const ratedThisMonth = feedback.some((f) => f.period === period);
  const voApproved = vos.filter((v) => v.status === "CLIENT_APPROVED").reduce((a, v) => a + v.amountSar, 0);
  const certified = vals.filter((v) => ["CERTIFIED", "INVOICED", "PAID"].includes(v.status)).reduce((a, v) => a + v.grossSar, 0);
  const team = [...rgsTeam].sort((a, b) => ["u-pm", "u-sup", "u-qa", "u-hse", "u-qs"].indexOf(a.id) - ["u-pm", "u-sup", "u-qa", "u-hse", "u-qs"].indexOf(b.id));

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-xl border border-line bg-slate-800 text-white">
        {imgOr(h.photo, { offshore: h.offshore }) && <img src={imgOr(h.photo, { offshore: h.offshore })} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
        <div className="relative flex flex-wrap items-end gap-4 p-5">
          <div className="min-w-0 flex-1">
            <div className="font-mono text-xs opacity-80">{site.code}, {site.area}{site.offshore ? `, ${L("offshore", "بحري")}` : ""}</div>
            <h1 className="text-2xl font-semibold">{ar ? site.nameAr : site.name}</h1>
            <div className="text-sm opacity-90">
              {L("Contract", "العقد")} {site.contract.code}, {site.contract.client.name}
              {owner && <>, {L("asset owner", "مالك الأصل")} {ar ? owner.nameAr : owner.name}</>}
            </div>
          </div>
          <div className="text-end">
            <RagPill rag={h.overall} lang={s.lang} />
            <div className="mt-1 text-3xl font-semibold">{h.progressPct} %</div>
            <div className="text-xs opacity-80">{L("complete", "منجز")}</div>
          </div>
        </div>
        <div className="relative grid grid-cols-5 gap-1 bg-black/30 px-5 py-2 text-[11px]">
          {PHASES.map((p, i) => {
            const v = phasePct(p.id);
            return (
              <Link key={p.id} href={`/lifecycle?site=${id}`} className="block">
                <div className={`h-1.5 rounded ${i < ph ? "bg-emerald-400" : i === ph ? "bg-sky-300" : "bg-white/25"}`} />
                <div className={`mt-1 ${i === ph ? "font-semibold" : "opacity-80"}`}>{p.short[ar ? 1 : 0]}{v !== null && `, ${v}%`}</div>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {DIMS.map(([k, en, a]) => {
          const d = h[k] as Dim | null;
          if (!d) return null;
          return (
            <div key={k} className="rounded-xl border border-line bg-white p-3">
              <div className="text-xs text-muted">{L(en, a)}</div>
              <div className="mt-1"><RagPill rag={d.rag} lang={s.lang} text={dimText(d, s.lang).value} /></div>
              <div className="mt-1 text-[11px] leading-snug text-muted">{dimText(d, s.lang).why}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Waiting on your signature", "بانتظار توقيعكم")} value={String(signoffs.length)} href="/signoffs" tone={signoffs.length ? "warn" : "good"} />
        <Kpi label={L("Open promises (both ways)", "وعود مفتوحة (الطرفان)")} value={String(openCommit.length)} href="/milestones" />
        <Kpi label={L("Open NCRs, punch", "عدم مطابقة، ملاحظات")} value={`${ncrs.length}, ${punch}`} href="/handover" tone={ncrs.some((n) => n.severity !== "MINOR") ? "warn" : "neutral"} />
        {money ? <Kpi label={L("Certified to date", "المعتمد حتى الآن")} value={sar(certified)} sub={`${L("contract", "العقد")} ${sar(site.contract.valueSar)}, VO ${sar(voApproved)}`} href="/commercial" />
          : <Kpi label={L("Crew on site today", "الطاقم اليوم")} value={String(h.counts.crewToday)} sub={L("commercials not shown to the asset owner", "لا تعرض البيانات التجارية للمالك")} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L("Scope: work packages", "النطاق: حزم العمل")} className="lg:col-span-2">
          {pkgs.length ? (
            <Table head={[L("Package", "الحزمة"), L("Service", "الخدمة"), L("Progress", "التقدم"), L("ITP", "الفحص"), L("Due", "الموعد"), L("Status", "الحالة")]}>
              {pkgs.map((p) => {
                const pct = Math.round((Math.min(p.doneQty, p.plannedQty) / p.plannedQty) * 100);
                return (
                  <tr key={p.id} className="border-t border-line">
                    <Td><Link href={`/services/${p.id}`} className="font-mono text-xs text-brand">{p.number}</Link><div>{ar ? p.titleAr : p.title}</div></Td>
                    <Td><span className="inline-block h-2 w-2 rounded-full" style={{ background: SERVICES[p.service].color }} /> {svc(p.service, s.lang)}</Td>
                    <Td><div className="h-1.5 w-24 overflow-hidden rounded bg-slate-100"><div className="h-full bg-brand" style={{ width: `${pct}%` }} /></div><div className="text-xs text-muted">{p.doneQty}/{p.plannedQty} {p.unit}</div></Td>
                    <Td className="text-xs">{p.tests.filter((t) => t.result === "PASS").length}/{p.tests.length}{p.tests.some((t) => t.result === "FAIL") && <span className="ms-1 text-tred">✗</span>}</Td>
                    <Td className="text-xs">{fmtDate(p.dueDate, s.lang)}</Td>
                    <Td><Pill tone={p.status === "QA_HOLD" ? "bad" : p.status === "HANDED_OVER" ? "good" : p.status === "COMPLETED" ? "warn" : "neutral"}>{label(p.status, s.lang)}</Pill></Td>
                  </tr>
                );
              })}
            </Table>
          ) : <Empty>{L("Scaffolding-only project: see scaffold tags.", "مشروع سقالات فقط: راجع بطاقات السقالات.")}</Empty>}
          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            <Link href="/scaffolds" className="text-brand">{L("Scaffold tags", "بطاقات السقالات")} ({h.counts.tags})</Link>
            <Link href="/tags" className="text-brand">{L("Asset tags", "بطاقات الأصول")}</Link>
            <Link href={`/handover`} className="text-brand">{L("Handover & punch", "التسليم والملاحظات")}</Link>
            <Link href="/progress" className="text-brand">{L("Progress reports", "تقارير التقدم")}</Link>
          </div>
        </Card>
        <Card title={L("Needs a signature", "يحتاج توقيعاً")} actions={<Link href="/signoffs" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
          {signoffs.length ? (
            <ul className="space-y-2 text-sm">
              {signoffs.slice(0, 7).map((x) => (
                <li key={`${x.kind}-${x.id}`} className="flex gap-2">
                  <Pill tone={x.urgent ? "bad" : "neutral"}>{ar ? x.ar : x.en}</Pill>
                  <Link href={x.href} className="min-w-0 flex-1 truncate text-brand">{x.ref}, {x.title}</Link>
                </li>
              ))}
            </ul>
          ) : <Empty>{L("Nothing waiting.", "لا شيء بانتظار.")}</Empty>}
        </Card>
      </div>

      <Card title={L("Promises both ways: RGS commitments and client dependencies", "الوعود بين الطرفين: التزامات RGS واعتماديات العميل")}>
        {openCommit.length ? <CommitmentTable rows={openCommit} lang={s.lang} canAct={canAct} /> : <Empty>{L("All clear.", "لا شيء مفتوح.")}</Empty>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("Instructions & changes", "التعليمات والتغييرات")} actions={<Link href="/instructions" className="text-sm text-brand">{L("Log", "السجل")}</Link>}>
          {instr.length ? (
            <ul className="divide-y divide-line text-sm">
              {instr.map((i) => (
                <li key={i.id} className="flex items-center gap-2 py-1.5">
                  <span className="font-mono text-xs text-muted">{i.number}</span>
                  <Link href={`/instructions#${i.id}`} className="min-w-0 flex-1 truncate">{i.title}</Link>
                  {i.variationNo && <span className="font-mono text-[11px] text-violet-700">{i.variationNo}</span>}
                  <Pill tone={i.status === "ISSUED" ? "warn" : i.status === "DONE" ? "good" : "info"}>{label(i.status, s.lang)}</Pill>
                </li>
              ))}
            </ul>
          ) : <Empty>{L("No instructions.", "لا تعليمات.")}</Empty>}
        </Card>
        <Card title={L("Open findings (NCR)", "الملاحظات المفتوحة")} actions={<Link href="/findings" className="text-sm text-brand">{L("All", "الكل")}</Link>}>
          {ncrs.length ? (
            <ul className="divide-y divide-line text-sm">
              {ncrs.map((n) => (
                <li key={n.id} className="py-1.5">
                  <div className="flex items-center gap-2">
                    <Link href={`/findings#${n.number}`} className="font-mono text-xs text-brand">{n.number}</Link>
                    <span className="min-w-0 flex-1 truncate">{n.title}</span>
                    <Pill tone={n.severity === "MINOR" ? "neutral" : "bad"}>{n.severity.toLowerCase()}</Pill>
                  </div>
                  <div className="text-xs text-muted">{n.raisedName}, {n.status.replaceAll("_", " ").toLowerCase()}, {L("due", "الموعد")} {fmtDate(n.dueAt, s.lang)}</div>
                </li>
              ))}
            </ul>
          ) : <Empty>{L("No open findings.", "لا ملاحظات مفتوحة.")}</Empty>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("Latest documents, photos & videos", "أحدث المستندات والصور والفيديو")} actions={<Link href="/documents" className="text-sm text-brand">{L("Register", "السجل")}</Link>}>
          {docs.length ? (
            <ul className="divide-y divide-line text-sm">
              {docs.map((d) => (
                <li key={d.id} className="flex items-center gap-2 py-1.5">
                  <span className="w-20 shrink-0 text-[11px] text-muted first-letter:uppercase">{d.kind.replaceAll("_", " ").toLowerCase()}</span>
                  <span className="min-w-0 flex-1 truncate">{d.title}</span>
                  <span className="font-mono text-[11px] text-muted">{d.number} {d.rev}</span>
                  {d.code && <Pill tone={d.code === "A" ? "good" : d.code === "B" ? "info" : "bad"}>{d.code}</Pill>}
                  {d.status === "IFR" && <Pill tone="warn">{L("for review", "للمراجعة")}</Pill>}
                </li>
              ))}
            </ul>
          ) : <Empty>{L("No documents yet.", "لا مستندات.")}</Empty>}
        </Card>
        <Card title={L("What the agents did on this project", "ما قام به الوكلاء في هذا المشروع")} actions={<Link href="/agents" className="text-sm text-brand">{L("All agents", "كل الوكلاء")}</Link>}>
          {acts.length ? <AgentFeed actions={acts} lang={s.lang} canUndo={!client || s.user.clientRole === "approver" || s.user.role === "CLIENT_ADMIN"} compact /> : <Empty>{L("No agent actions yet.", "لا إجراءات بعد.")}</Empty>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L("Your client score for RGS", "تقييمكم لـ RGS")} className="lg:col-span-1">
          {feedback.length ? (
            <div>
              <div className="flex h-24 items-end gap-1" role="img" aria-label={L("Monthly average score", "متوسط التقييم الشهري")}>
                {feedback.slice(-6).map((f) => (
                  <div key={f.id} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[11px] text-slate-600">{avg(f).toFixed(1)}</span>
                    <div className="w-full rounded-t bg-brand" style={{ height: `${(avg(f) / 5) * 64}px` }} title={`${f.period}: ${avg(f).toFixed(1)} / 5, NPS ${f.nps}`} />
                    <span className="text-[11px] text-muted">{f.period.slice(5)}</span>
                  </div>
                ))}
              </div>
              {last && <p className="mt-2 text-xs text-slate-600">{L("Latest", "الأحدث")} {last.period}: {avg(last).toFixed(1)} / 5, {L("would recommend", "التوصية")} {last.nps}/10{last.comment && <>: “{last.comment}”</>}</p>}
            </div>
          ) : <Empty>{L("No scores yet.", "لا تقييمات بعد.")}</Empty>}
          {client && !viewOnly && (
            <details className="mt-3 rounded border border-line p-2 text-sm" open={!ratedThisMonth}>
              <summary className="cursor-pointer font-medium">{ratedThisMonth ? L("Update this month's score", "تحديث تقييم هذا الشهر") : L("Rate RGS this month (1 minute)", "قيّموا RGS هذا الشهر (دقيقة)")}</summary>
              <form action={submitFeedback} className="mt-2 grid grid-cols-2 gap-2">
                <input type="hidden" name="siteId" value={id} />
                {([["safety", "Safety", "السلامة"], ["quality", "Quality", "الجودة"], ["schedule", "Schedule", "الجدول"], ["comms", "Communication", "التواصل"]] as const).map(([k, en, a]) => (
                  <label key={k} className="text-xs">{L(en, a)}
                    <select name={k} defaultValue="4" className="mt-0.5 w-full rounded border border-line px-1 py-1">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select>
                  </label>
                ))}
                <label className="col-span-2 text-xs">{L("Would you recommend RGS? (0 to 10)", "هل توصون بـ RGS؟ (0 to 10)")}<input type="number" name="nps" min={0} max={10} defaultValue={8} className="mt-0.5 w-full rounded border border-line px-1 py-1" /></label>
                <textarea name="comment" rows={2} placeholder={L("Anything we should hear?", "ملاحظات؟")} className="col-span-2 rounded border border-line px-1 py-1 text-xs" />
                <div className="col-span-2"><Btn>{L("Send score", "إرسال التقييم")}</Btn></div>
              </form>
            </details>
          )}
        </Card>
        <Card title={L("Who to call", "بمن تتصلون")} className="lg:col-span-2">
          <div className="grid gap-2 md:grid-cols-2">
            {team.map((c) => <ContactCard key={c.id} lang={s.lang} c={{ ...c, org: "RGS" }} />)}
          </div>
          {!client && clientTeam.length > 0 && (
            <>
              <h3 className="mb-1 mt-3 text-sm font-semibold">{site.contract.client.name}</h3>
              <div className="grid gap-2 md:grid-cols-2">{clientTeam.map((c) => <ContactCard key={c.id} lang={s.lang} c={{ ...c, org: site.contract.client.name }} />)}</div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
