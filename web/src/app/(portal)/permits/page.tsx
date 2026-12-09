import { Wind } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { Btn, Card, PageHeader, Pill, fmtDateTime } from "@/components/ui";
import { PERMIT_TYPE } from "@/lib/services";
import { windState } from "@/lib/hse";
import { permitAction, requestPermit } from "@/app/actions/hse";
import { none } from "@/lib/i18n";

const COLS = [
  { k: "REQUESTED", en: "Requested", ar: "مطلوب", tone: "warn" as const },
  { k: "ISSUED", en: "Issued: live", ar: "صادر: ساري", tone: "good" as const },
  { k: "SUSPENDED", en: "Suspended", ar: "معلّق", tone: "bad" as const },
  { k: "CLOSED", en: "Closed", ar: "مغلق", tone: "neutral" as const },
];

export default async function Permits() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  const [permits, sites, zones] = await Promise.all([
    prisma.permit.findMany({ where: { siteId: { in: siteIds } }, include: { site: true }, orderBy: { createdAt: "desc" } }),
    prisma.site.findMany({ where: { id: { in: siteIds } }, include: { wind: { orderBy: { at: "desc" }, take: 1 } }, orderBy: { code: "asc" } }),
    prisma.zone.findMany({ where: { siteId: { in: siteIds } } }),
  ]);
  const zoneName = new Map(zones.map((z) => [z.id, z.code]));
  const issuer = client && ["CLIENT_INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP"].includes(s.user.role);
  const rgs = ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const act = (id: string, a: "ISSUE" | "GAS" | "SUSPEND" | "RESUME" | "CLOSE", label: string, variant: "primary" | "secondary" | "danger" | "ghost" = "secondary") => (
    <form action={permitAction.bind(null, id, a)}><Btn variant={variant} className="!px-2 !py-1 text-xs">{label}</Btn></form>
  );

  return (
    <>
      <PageHeader title={L("Permits to work", "تصاريح العمل")} sub={L("Every scaffold job and work package runs under a client permit. Gas tests and wind limits gate issue; restricted-zone readers check for a live permit.", "كل أعمال السقالات وحزم العمل تتم بتصريح من العميل. اختبار الغاز وحدود الرياح شرط للإصدار، وقارئات المناطق المقيّدة تتحقق من وجود تصريح ساري.")} />
      <div className="mb-4 flex flex-wrap gap-2">
        {sites.map((x) => {
          const w = x.wind[0];
          const st = w ? windState(w.speedMs, w.gustMs, x.windLimitMs) : "OK";
          return <span key={x.id} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${st === "STOP" ? "border-red-300 bg-red-50 text-red-800" : st === "CAUTION" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-line bg-white"}`}><Wind className="h-3.5 w-3.5" />{x.code}, {w ? `${w.gustMs} m/s` : none(s.lang)} {st === "STOP" ? L("STOP", "إيقاف") : st === "CAUTION" ? L("caution", "تحذير") : ""}</span>;
        })}
      </div>

      {rgs && (
        <Card className="mb-4" title={L("Request a permit", "طلب تصريح")}>
          <form action={requestPermit} className="grid gap-2 md:grid-cols-[140px_190px_200px_1fr_auto_auto] md:items-end">
            <label className="text-xs">{L("Site", "الموقع")}<select name="siteId" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></label>
            <label className="text-xs">{L("Type", "النوع")}<select name="type" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm">{Object.entries(PERMIT_TYPE).map(([k, v]) => <option key={k} value={k}>{ar ? v.ar : v.en}</option>)}</select></label>
            <label className="text-xs">{L("Restricted zone (optional)", "منطقة مقيّدة (اختياري)")}<select name="zoneId" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm"><option value="">{none(s.lang)}</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.code}</option>)}</select></label>
            <label className="text-xs">{L("Scope of work", "نطاق العمل")}<input name="description" required dir="auto" className="mt-1 block w-full rounded-md border border-line px-2 py-1.5 text-sm" /></label>
            <label className="flex items-center gap-1 pb-2 text-xs"><input type="checkbox" name="gas" />{L("Gas test", "اختبار غاز")}</label>
            <Btn>{L("Request", "طلب")}</Btn>
          </form>
        </Card>
      )}

      <div className="grid gap-3 lg:grid-cols-4">
        {COLS.map((c) => {
          const list = permits.filter((p) => p.status === c.k);
          return (
            <section key={c.k} className="rounded-lg border border-line bg-surface/60 p-2">
              <div className="mb-2 flex items-center justify-between px-1"><Pill tone={c.tone}>{ar ? c.ar : c.en}</Pill><span className="tabular text-xs text-muted">{list.length}</span></div>
              <div className="space-y-2">
                {list.length === 0 && <div className="py-6 text-center text-xs text-muted">{none(s.lang)}</div>}
                {list.map((p) => (
                  <article key={p.id} className="rounded-md border border-line bg-white p-3 text-xs">
                    <div className="flex items-center justify-between"><span className="font-mono">{p.number}</span><span className="text-muted">{p.site.code}</span></div>
                    <div className="mt-1 font-semibold text-ink">{ar ? PERMIT_TYPE[p.type]?.ar : PERMIT_TYPE[p.type]?.en}</div>
                    <p className="mt-0.5 text-muted" dir="auto">{p.description}</p>
                    {p.zoneId && <div className="mt-1">{L("Zone", "المنطقة")}: <span className="font-mono">{zoneName.get(p.zoneId)}</span></div>}
                    <div className="mt-1 text-muted">{fmtDateTime(p.validFrom, s.lang)} → {fmtDateTime(p.validTo, s.lang)}</div>
                    <div className="text-muted">{L("Issuer", "المُصدر")}: {p.issuer}</div>
                    {p.gasTestRequired && <div className="mt-1">{p.gasTestAt ? <Pill tone="good">{L("Gas test", "اختبار الغاز")} {p.gasReading}</Pill> : <Pill tone="warn">{L("Gas test required", "اختبار الغاز مطلوب")}</Pill>}</div>}
                    {p.suspendedReason && <div className="mt-1 text-tred">{p.suspendedReason}</div>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {p.status === "REQUESTED" && p.gasTestRequired && !p.gasTestAt && (issuer || rgs) && act(p.id, "GAS", L("Record gas test", "تسجيل اختبار الغاز"))}
                      {p.status === "REQUESTED" && issuer && (!p.gasTestRequired || p.gasTestAt) && act(p.id, "ISSUE", L("Issue permit", "إصدار التصريح"), "primary")}
                      {p.status === "ISSUED" && (issuer || rgs) && act(p.id, "SUSPEND", L("Suspend", "تعليق"), "danger")}
                      {p.status === "SUSPENDED" && issuer && act(p.id, "RESUME", L("Re-validate & resume", "إعادة التحقق والاستئناف"), "primary")}
                      {["ISSUED", "SUSPENDED"].includes(p.status) && (issuer || rgs) && act(p.id, "CLOSE", L("Close out", "إغلاق"), "ghost")}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">{L("Demo: the client's own permit system (e.g. an e-permit platform) would be the source of truth; the portal mirrors permit status through the integration layer.", "عرض: نظام تصاريح العميل هو المرجع، وتعكس البوابة حالة التصريح عبر طبقة التكامل.")}</p>
    </>
  );
}
