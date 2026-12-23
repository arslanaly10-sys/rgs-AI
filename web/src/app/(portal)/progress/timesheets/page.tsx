import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { approveTimesheets, approveOne, rejectOne } from "@/app/actions/ops";
import { reconcileTimesheets, decideAi } from "@/app/actions/ai";
import { aiAvailable } from "@/lib/ai";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { AiBadge, AiRunButton } from "@/components/Ai";
import { ProgressTabs } from "../Tabs";
import { none } from "@/lib/i18n";
import { PROOF, proofFor, proofOf } from "@/lib/clock-proof";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
type Flag = { entryId: string; issue: string; issueAr: string; suggestion: string; confidence: number };

export default async function Timesheets() {
  const s = await requireSession();
  if (isClient(s)) redirect("/progress");
  const ar = s.lang === "ar";
  const canApprove = ["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role);
  const siteIds = await visibleSiteIds(s);
  const y = startOfDay(new Date(Date.now() - DAY));
  const entries = await prisma.timeEntry.findMany({ where: { siteId: { in: siteIds }, date: { gte: y } }, include: { worker: true, site: true }, orderBy: [{ date: "desc" }, { siteId: "asc" }, { badgeIn: "asc" }] });
  const roster = await prisma.crewAssignment.findMany({ where: { siteId: { in: siteIds }, date: y }, include: { site: true } });
  const rosterBy = new Map(roster.map((r) => [r.workerId, r.site]));

  // deterministic rule checks (always on, no AI needed)
  const yEntries = entries.filter((e) => e.date.getTime() === y.getTime());
  const perWorker = new Map<string, number>();
  yEntries.forEach((e) => perWorker.set(e.workerId, (perWorker.get(e.workerId) ?? 0) + 1));
  const rule = (e: (typeof entries)[number]) => {
    if (e.date.getTime() !== y.getTime()) return null;
    const r: string[] = [];
    if (e.hours > 12) r.push(ar ? "أكثر من 12 ساعة" : "> 12 h shift");
    if (!e.badgeOut) r.push(ar ? "لا يوجد تسجيل خروج" : "No badge-out");
    const rs = rosterBy.get(e.workerId);
    if (!rs || rs.id !== e.siteId) r.push(ar ? `غير مدرج في طاقم ${e.site.code}` : `Not on ${e.site.code} roster${rs ? ` (rostered ${rs.code})` : ""}`);
    if ((perWorker.get(e.workerId) ?? 0) > 1) r.push(ar ? "إدخال مكرر" : "Duplicate entry");
    return r.length ? r : null;
  };

  const recon = await prisma.aiAction.findFirst({ where: { kind: "TIMESHEET_RECON", createdAt: { gte: y } }, orderBy: { createdAt: "desc" } });
  const aiFlags = new Map(((recon?.output as { flags?: Flag[] } | null)?.flags ?? []).map((f) => [f.entryId, f]));
  const pendingY = yEntries.filter((e) => e.status === "PENDING");
  const clean = pendingY.filter((e) => !rule(e) && !aiFlags.has(e.id)).map((e) => e.id);
  const ruleCount = pendingY.filter((e) => rule(e)).length;
  const sorted = [...entries].sort((a, b) => Number(!!(rule(b) || aiFlags.has(b.id) || b.status === "FLAGGED")) - Number(!!(rule(a) || aiFlags.has(a.id) || a.status === "FLAGGED")));

  // live: today's granted reader scans, per worker (first in, last scan, how they proved it)
  const today0 = startOfDay(new Date());
  const scans = await prisma.accessEvent.findMany({ where: { at: { gte: today0 }, result: "GRANTED", workerId: { not: null }, zone: { siteId: { in: siteIds } } }, include: { worker: true, zone: true }, orderBy: { at: "asc" } });
  const live = new Map<string, { name: string; empNo: string; zone: string; first: Date; last: Date; dir: string; cred: string; n: number }>();
  for (const e of scans) {
    const w = e.worker!;
    const cur = live.get(w.id);
    if (cur) Object.assign(cur, { last: e.at, dir: e.direction, cred: e.credential, zone: e.zone.code, n: cur.n + 1 });
    else live.set(w.id, { name: ar && w.nameAr ? w.nameAr : w.name, empNo: w.empNo, zone: e.zone.code, first: e.at, last: e.at, dir: e.direction, cred: e.credential, n: 1 });
  }
  const todays = entries.filter((e) => e.date.getTime() >= today0.getTime());
  const methods = new Map<string, number>();
  for (const e of entries) { const k = proofFor(e.workerId, e.worker.biometricOptIn); methods.set(k, (methods.get(k) ?? 0) + 1); }
  const P = (k: keyof typeof PROOF) => (ar ? PROOF[k].ar : PROOF[k].en);

  return (
    <>
      <PageHeader title={ar ? "سجلات الدوام" : "Timesheets"} sub={ar ? "تسجيل الدخول/الخروج بالبطاقة، اعتماد المشرف، ومطابقة بالذكاء الاصطناعي" : "Every hour proved at a reader (RFID card, fingerprint or face), supervisor approval and AI reconciliation"} />
      <ProgressTabs active="timesheets" lang={s.lang} client={false} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={ar ? "بانتظار الاعتماد (أمس)" : "Pending (yesterday)"} value={String(pendingY.length)} tone={pendingY.length ? "warn" : "good"} />
        <Kpi label={ar ? "مخالفات القواعد" : "Rule exceptions"} value={String(ruleCount)} tone={ruleCount ? "bad" : "good"} />
        <Kpi label={ar ? "ملاحظات الذكاء الاصطناعي" : "AI flags"} value={String(aiFlags.size)} sub={recon ? recon.status : ar ? "لم يتم التشغيل" : "not run"} />
        <Kpi label={ar ? "داخل الموقع الآن" : "On site now"} value={String(entries.filter((e) => !e.badgeOut).length)} />
      </div>

      <Card title={ar ? "الحضور المباشر اليوم: من أجهزة القراءة" : "Live attendance today: from the readers"} className="mb-4"
        actions={<a href="/kiosk/gate" className="text-sm text-brand">{ar ? "افتح قارئ البوابة" : "Open the gate reader"}</a>}>
        <p className="mb-3 text-sm text-muted">{ar ? "لكل مدخل في الموقع قارئ، في المناطق العامة والمقيدة. لا تُحتسب ساعة إلا بإثبات إلكتروني: بطاقة RFID أو بصمة الإصبع أو بصمة الوجه أو شارة QR عند القارئ. الإدخال اليدوي يظهر كغير مثبت ويحتاج اعتماد المشرف." : "Every site entrance has a reader, in general and restricted areas alike. An hour only counts with electronic proof at a reader: RFID card, fingerprint, face scan or QR badge. A manual entry shows as not proved and needs a supervisor to approve it."}</p>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <Pill tone="info">{ar ? `${todays.length} سجلوا الدخول اليوم` : `${todays.length} badged in today`}</Pill>
          <Pill tone="info">{ar ? `${todays.filter((e) => !e.badgeOut).length} داخل الموقع الآن` : `${todays.filter((e) => !e.badgeOut).length} on site now`}</Pill>
          {[...methods].map(([k, n]) => <Pill key={k} tone={PROOF[k as keyof typeof PROOF].tone}>{P(k as keyof typeof PROOF)}: {n}</Pill>)}
        </div>
        {live.size > 0 ? (
          <Table head={[ar ? "العامل" : "Worker", ar ? "المنطقة" : "Zone", ar ? "أول دخول" : "First in", ar ? "آخر مسح" : "Last scan", ar ? "الإثبات" : "Proof", ar ? "الحالة" : "Now"]}>
            {[...live.values()].map((v) => (
              <tr key={v.empNo}>
                <Td><div className="font-medium">{v.name}</div><div className="text-xs text-muted">{v.empNo}</div></Td>
                <Td>{v.zone}</Td>
                <Td className="whitespace-nowrap tabular">{fmtDateTime(v.first, s.lang)}</Td>
                <Td className="whitespace-nowrap tabular">{fmtDateTime(v.last, s.lang)}</Td>
                <Td><Pill tone={PROOF[proofOf(v.cred)].tone}>{P(proofOf(v.cred))}</Pill> <span className="text-xs text-muted">{ar ? `${v.n} مسح` : v.n === 1 ? "1 scan" : `${v.n} scans`}</span></Td>
                <Td><Pill tone={v.dir === "IN" ? "good" : "neutral"}>{v.dir === "IN" ? (ar ? "داخل" : "inside") : (ar ? "خرج" : "left")}</Pill></Td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="text-sm text-muted">{ar ? "لا مسح عند القارئات بعد اليوم. امسح بطاقة في أي قارئ، في منطقة عامة أو مقيدة، وستظهر هنا فوراً." : "No reader scans yet today. Scan a card at any reader, general or restricted area, and it appears here straight away."}</p>
        )}
      </Card>

      <Card title={ar ? "مطابقة بالذكاء الاصطناعي" : "AI reconciliation"} className="mb-4"
        actions={canApprove ? <AiRunButton action={reconcileTimesheets} label={ar ? "طابق سجلات أمس" : "Reconcile yesterday"} busyLabel={ar ? "جارٍ التحليل…" : "Analysing…"} /> : undefined}>
        <p className="mb-2 text-sm text-muted">
          {ar ? "يقارن الذكاء الاصطناعي سجلات البطاقة بقائمة الطاقم وتقارير الموقع ويقترح ملاحظات. لا يتغير شيء حتى يعتمد المشرف." : "AI compares badge entries with the crew roster and site reports and proposes flags. Nothing changes until a supervisor approves."}
          {!aiAvailable() && <span className="ms-1 text-red-700">{ar ? "(الذكاء الاصطناعي غير مفعّل: لم يتم ضبط ANTHROPIC_API_KEY)" : "(Live AI unavailable: ANTHROPIC_API_KEY is not set.)"}</span>}
        </p>
        {recon && (
          <div className="rounded-md border border-indigo-200 bg-indigo-50/40 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <AiBadge confidence={recon.confidence} route={recon.route} lang={s.lang} status={recon.status} />
              <span className="text-xs text-muted">{fmtDateTime(recon.createdAt, s.lang)}, {ar ? "المصادر" : "Sources"}: {((recon.sources as { type: string; count: number }[]) ?? []).map((x) => `${x.type} (${x.count})`).join(", ")}</span>
            </div>
            <p className="mb-2 text-sm">{(recon.output as { summary: string }).summary}</p>
            {recon.status === "PENDING" && canApprove && (
              <div className="flex gap-2">
                <form action={decideAi.bind(null, recon.id, true)}><Btn>{ar ? "اعتماد الملاحظات" : "Apply flags"}</Btn></form>
                <form action={decideAi.bind(null, recon.id, false)}><Btn variant="secondary">{ar ? "رفض" : "Reject"}</Btn></form>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card title={ar ? "الإدخالات" : "Entries"} actions={canApprove && clean.length ? <form action={approveTimesheets.bind(null, clean)}><Btn>{ar ? `اعتماد ${clean.length} إدخالًا سليمًا` : `Approve ${clean.length} clean entries`}</Btn></form> : undefined}>
        <Table head={[ar ? "العامل" : "Worker", ar ? "الموقع" : "Site", ar ? "دخول" : "In", ar ? "خروج" : "Out", ar ? "ساعات" : "Hours", ar ? "الإثبات" : "Proof", ar ? "الحالة" : "Status", ar ? "ملاحظات" : "Checks", ""]}>
          {sorted.slice(0, 120).map((e) => {
            const rr = rule(e);
            const f = aiFlags.get(e.id);
            return (
              <tr key={e.id} className={rr || f || e.status === "FLAGGED" ? "bg-red-50/50" : ""}>
                <Td><div className="font-medium">{ar && e.worker.nameAr ? e.worker.nameAr : e.worker.name}</div><div className="text-xs text-muted">{e.worker.empNo}</div></Td>
                <Td>{e.site.code}</Td>
                <Td className="whitespace-nowrap tabular">{fmtDateTime(e.badgeIn, s.lang)}</Td>
                <Td className="whitespace-nowrap tabular">{e.badgeOut ? fmtDateTime(e.badgeOut, s.lang) : <Pill tone="info">{ar ? "داخل الموقع" : "on site"}</Pill>}</Td>
                <Td className="tabular">{e.hours || none(s.lang)}</Td>
                <Td className="whitespace-nowrap">{(() => { const k = proofFor(e.workerId, e.worker.biometricOptIn); return <Pill tone={PROOF[k].tone}>{P(k)}</Pill>; })()}</Td>
                <Td><Pill tone={e.status === "APPROVED" ? "good" : e.status === "FLAGGED" || e.status === "REJECTED" ? "bad" : "neutral"}>{e.status}</Pill></Td>
                <Td>
                  <div className="flex flex-col gap-1">
                    {rr?.map((x) => <Pill key={x} tone="bad">{x}</Pill>)}
                    {f && <div className="text-xs"><AiBadge confidence={f.confidence} lang={s.lang} /><div className="mt-1">{ar ? f.issueAr : f.issue}</div><div className="text-muted">{f.suggestion}</div></div>}
                    {e.flagReason && !f && <span className="text-xs text-red-700">{e.flagReason}</span>}
                  </div>
                </Td>
                <Td>
                  {canApprove && e.badgeOut && (e.status === "PENDING" || e.status === "FLAGGED") && (
                    <div className="flex gap-1">
                      <form action={approveOne.bind(null, e.id)}><Btn variant="secondary">{ar ? "اعتماد" : "Approve"}</Btn></form>
                      <form action={rejectOne.bind(null, e.id)}><Btn variant="ghost">{ar ? "رفض" : "Reject"}</Btn></form>
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
