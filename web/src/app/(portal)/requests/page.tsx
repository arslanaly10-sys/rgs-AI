import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { commentRequest, createServiceRequest, setRequestStatus } from "@/app/actions/ops";
import { Btn, Card, Empty, Kpi, PageHeader, Pill, fmtDateTime } from "@/components/ui";
import { SERVICES, SERVICE_ORDER } from "@/lib/services";
import { none } from "@/lib/i18n";

const KIND: Record<string, { en: string; ar: string; tone: "info" | "warn" | "bad" | "neutral" }> = {
  NEW_SCAFFOLD: { en: "New scaffold", ar: "سقالة جديدة", tone: "info" },
  NEW_WORK: { en: "New work", ar: "عمل جديد", tone: "info" },
  MODIFICATION: { en: "Modification", ar: "تعديل", tone: "warn" },
  DISMANTLE: { en: "Dismantle", ar: "فك", tone: "neutral" },
  SAFETY_OBSERVATION: { en: "Safety observation", ar: "ملاحظة سلامة", tone: "bad" },
};
type Comment = { by: string; org: string; at: string; text: string };

/** SLA = time from request to RGS acceptance (response). */
function sla(r: { createdAt: Date; acceptedAt: Date | null; slaHours: number; status: string }) {
  const end = r.acceptedAt ?? (r.status === "OPEN" ? new Date() : r.createdAt);
  const h = (end.getTime() - r.createdAt.getTime()) / 3_600_000;
  return { h, breached: h > r.slaHours, open: !r.acceptedAt && r.status === "OPEN", left: r.slaHours - h };
}

export default async function Requests() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, include: { contract: true }, orderBy: { code: "asc" } });
  const reqs = await prisma.clientRequest.findMany({ where: { siteId: { in: siteIds }, ...(client ? { orgId: s.user.orgId } : {}) }, include: { site: true, org: true }, orderBy: { createdAt: "desc" } });
  const users = new Map((await prisma.user.findMany({ where: { id: { in: reqs.map((r) => r.createdById) } } })).map((u) => [u.id, u.name]));
  const canRequest = !client || s.user.role === "CLIENT_ADMIN" || ["requester", "approver"].includes(s.user.clientRole ?? "");
  const count = (st: string) => reqs.filter((r) => r.status === st).length;
  const slas = reqs.map((r) => sla(r));
  const responded = reqs.filter((r) => r.acceptedAt);
  const onTime = responded.filter((r) => !sla(r).breached).length;
  const breaches = slas.filter((x) => x.breached).length;
  const avgResp = responded.length ? responded.reduce((a, r) => a + sla(r).h, 0) / responded.length : 0;
  const services = Array.from(new Set(sites.flatMap((x) => x.contract.services)));

  return (
    <>
      <PageHeader title={L("Client requests", "طلبات العملاء")} sub={L("Scaffolding, insulation, fireproofing and waterproofing requests, with response SLA and a comment thread", "طلبات السقالات والعزل ومقاومة الحريق والعزل المائي مع اتفاقية مستوى الخدمة وسلسلة التعليقات")} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Open", "مفتوحة")} value={String(count("OPEN"))} tone={count("OPEN") ? "warn" : "good"} />
        <Kpi label={L("In progress", "قيد التنفيذ")} value={String(count("ACCEPTED"))} />
        <Kpi label={L("Closed", "مغلقة")} value={String(count("CLOSED"))} tone="good" />
        <Kpi label={L("Response SLA met", "الالتزام بزمن الاستجابة")} value={responded.length ? `${Math.round((onTime / responded.length) * 100)}%` : none(s.lang)} sub={`${L("avg", "متوسط")} ${avgResp.toFixed(1)} h`} tone={onTime === responded.length ? "good" : "warn"} />
        <Kpi label={L("SLA breaches", "تجاوزات الاتفاقية")} value={String(breaches)} tone={breaches ? "bad" : "good"} />
      </div>

      {canRequest && (
        <Card className="mb-4" title={L("New request", "طلب جديد")}>
          <form action={createServiceRequest} className="grid gap-2 md:grid-cols-[180px_160px_1fr_auto_auto] md:items-end">
            <label className="text-xs">{L("Service", "الخدمة")}<select name="service" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm">{SERVICE_ORDER.filter((x) => services.includes(x)).map((x) => <option key={x} value={x}>{ar ? SERVICES[x].ar : SERVICES[x].en}</option>)}</select></label>
            <label className="text-xs">{L("Site", "الموقع")}<select name="siteId" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></label>
            <label className="text-xs">{L("What do you need, where, and by when?", "ماذا تحتاج، وأين، ومتى؟")}<input name="description" required dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
            <label className="flex items-center gap-1.5 pb-2 text-xs"><input type="checkbox" name="urgent" />{L("Urgent (24 h SLA)", "عاجل (24 ساعة)")}</label>
            <Btn>{L("Submit", "إرسال")}</Btn>
          </form>
          <p className="mt-2 text-xs text-muted">{L("Standard response SLA is 72 h; urgent 24 h. For a modification or dismantle of an existing scaffold, open the scaffold.", "زمن الاستجابة القياسي 72 ساعة والعاجل 24 ساعة. لتعديل أو فك سقالة قائمة افتح صفحة السقالة.")}</p>
        </Card>
      )}

      <Card>
        {reqs.length === 0 ? <Empty>{L("No requests", "لا توجد طلبات")}</Empty> : (
          <div className="divide-y divide-line">
            {reqs.map((r) => {
              const x = sla(r);
              const comments = (r.comments as Comment[]) ?? [];
              return (
                <div key={r.id} className="grid gap-3 py-3 md:grid-cols-[1fr_220px_160px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs">{r.number}</span>
                      <Pill tone={KIND[r.kind]?.tone}>{ar ? KIND[r.kind]?.ar : KIND[r.kind]?.en}</Pill>
                      <span className="inline-flex items-center gap-1 text-xs"><span className="h-2 w-2 rounded-full" style={{ background: SERVICES[r.service].color }} />{ar ? SERVICES[r.service].ar : SERVICES[r.service].en}</span>
                      <span className="text-xs text-muted">{r.site.code}</span>
                      {r.scaffoldId && <Link className="text-xs text-brand underline" href={`/scaffolds/${r.scaffoldId}`}>{r.scaffoldId.toUpperCase()}</Link>}
                      {r.workOrderNo && <span className="font-mono text-[11px] text-muted">{r.workOrderNo}</span>}
                    </div>
                    <p className="mt-1 text-sm" dir="auto">{r.description}</p>
                    <div className="text-xs text-muted">{users.get(r.createdById) ?? none(s.lang)}, {r.org.name}, {fmtDateTime(r.createdAt, s.lang)}</div>
                    {comments.length > 0 && (
                      <ul className="mt-2 space-y-1 border-s-2 border-line ps-3">
                        {comments.map((c, i) => <li key={i} className="text-xs"><b>{c.by}</b> <span className="text-muted">({c.org}, {fmtDateTime(new Date(c.at), s.lang)})</span> <span dir="auto">{c.text}</span></li>)}
                      </ul>
                    )}
                    {r.status !== "CLOSED" && (
                      <form action={commentRequest.bind(null, r.id)} className="mt-2 flex gap-2">
                        <input name="text" dir="auto" placeholder={L("Add a comment…", "أضف تعليقًا…")} className="flex-1 rounded-md border border-line px-2 py-1 text-xs" />
                        <Btn variant="ghost">{L("Post", "نشر")}</Btn>
                      </form>
                    )}
                  </div>
                  <div className="text-xs">
                    <div className="text-muted">{L("Response SLA", "زمن الاستجابة")}, {r.slaHours} h</div>
                    {x.open ? (
                      x.breached ? <Pill tone="bad">{L(`Breached by ${Math.round(-x.left)} h`, `متجاوز بـ ${Math.round(-x.left)} ساعة`)}</Pill> : <Pill tone="warn">{L(`${Math.round(x.left)} h left`, `متبقٍ ${Math.round(x.left)} ساعة`)}</Pill>
                    ) : r.acceptedAt ? (
                      <Pill tone={x.breached ? "bad" : "good"}>{L(`Responded in ${x.h.toFixed(1)} h`, `استجيب خلال ${x.h.toFixed(1)} ساعة`)}</Pill>
                    ) : <span className="text-muted">{none(s.lang)}</span>}
                    {r.closedAt && <div className="mt-1 text-muted">{L("Closed", "أغلق")} {fmtDateTime(r.closedAt, s.lang)}</div>}
                  </div>
                  <div className="flex flex-col items-start gap-1">
                    <Pill tone={r.status === "OPEN" ? "warn" : r.status === "CLOSED" ? "good" : "info"}>{r.status === "OPEN" ? L("Open", "مفتوح") : r.status === "ACCEPTED" ? L("In progress", "قيد التنفيذ") : L("Closed", "مغلق")}</Pill>
                    {!client && r.status !== "CLOSED" && (
                      <div className="flex gap-1">
                        {r.status === "OPEN" && <form action={setRequestStatus.bind(null, r.id, "ACCEPTED")}><Btn variant="secondary">{L("Accept → work order", "قبول ← أمر عمل")}</Btn></form>}
                        <form action={setRequestStatus.bind(null, r.id, "CLOSED")}><Btn variant="ghost">{L("Close", "إغلاق")}</Btn></form>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </>
  );
}
