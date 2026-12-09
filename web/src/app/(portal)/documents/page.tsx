import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";
import { SERVICE_ORDER, svc } from "@/lib/services";
import { issueDocument } from "@/app/actions/quality";
import { KIND_LABEL } from "@/lib/docs";
import { none } from "@/lib/i18n";


const ST: Record<string, [string, string, "good" | "info" | "bad" | "warn" | "neutral"]> = {
  APPROVED: ["Approved", "معتمد", "good"], APPROVED_COMMENTS: ["Approved w/ comments", "معتمد بملاحظات", "info"], REJECTED: ["Revise & resubmit", "يعاد التقديم", "bad"],
  IFR: ["With client for review", "لدى العميل للمراجعة", "warn"], DRAFT: ["Draft", "مسودة", "neutral"], SUPERSEDED: ["Superseded", "ملغى بمراجعة أحدث", "neutral"],
};

export default async function Documents({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string; site?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const { kind, q, site } = await searchParams;
  const all = await scopedSiteIds(s);
  const siteIds = site && all.includes(site) ? [site] : all;
  const sites = await prisma.site.findMany({ where: { id: { in: all } }, orderBy: { code: "asc" } });
  const docs = await prisma.docRecord.findMany({
    where: { siteId: { in: siteIds }, ...(kind ? { kind } : {}), ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { number: { contains: q, mode: "insensitive" } }, { ref: { contains: q, mode: "insensitive" } }] } : {}), ...(isClient(s) ? { status: { not: "DRAFT" } } : {}) },
    include: { site: true }, orderBy: [{ number: "asc" }, { issuedAt: "desc" }],
  });
  // one row per document number: the current revision, with earlier revisions folded under it
  const groups = new Map<string, typeof docs>();
  for (const d of docs) groups.set(`${d.siteId}|${d.number}`, [...(groups.get(`${d.siteId}|${d.number}`) ?? []), d]);
  const rows = [...groups.values()].map((g) => ({ cur: g.find((d) => d.status !== "SUPERSEDED") ?? g[0], old: g.filter((d) => d.status === "SUPERSEDED") }));
  rows.sort((a, b) => b.cur.issuedAt.getTime() - a.cur.issuedAt.getTime());
  const reviewed = docs.filter((d) => d.reviewedAt);
  const turnaround = reviewed.length ? reviewed.reduce((a, d) => a + (d.reviewedAt!.getTime() - d.issuedAt.getTime()) / 86_400_000, 0) / reviewed.length : 0;
  const firstTimeA = rows.filter((r) => r.cur.code).length ? Math.round((rows.filter((r) => r.cur.code === "A" && r.old.length === 0).length / rows.filter((r) => r.cur.code).length) * 100) : 0;
  const canIssue = !isClient(s) && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);
  const qs = (k: string, v?: string) => { const p = new URLSearchParams({ ...(kind ? { kind } : {}), ...(q ? { q } : {}), ...(site ? { site } : {}) }); if (v) p.set(k, v); else p.delete(k); const x = p.toString(); return `/documents${x ? `?${x}` : ""}`; };

  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Document register", "سجل المستندات")}
        sub={L(
          "Every controlled document on your projects (drawings, method statements, risk assessments, ITPs, certificates, reports, photos and videos) with its current revision, review code and full history. The document-controller agent numbers, transmits and supersedes automatically.",
          "كل المستندات المضبوطة (الرسومات وبيانات الطريقة وتقييمات المخاطر وخطط الفحص والشهادات والتقارير والصور والفيديو) بالمراجعة الحالية ورمز المراجعة والسجل الكامل.",
        )}
        actions={<div className="flex gap-2"><Btn href="/docreview" variant="secondary">{L("To review", "للمراجعة")}</Btn><Btn href="/evidence" variant="secondary">{L("Photos & videos", "الصور والفيديو")}</Btn></div>}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Documents (current)", "المستندات (الحالية)")} value={String(rows.length)} sub={`${docs.length} ${L("revisions in total", "مراجعة إجمالاً")}`} />
        <Kpi label={L("With client for review", "لدى العميل للمراجعة")} value={String(rows.filter((r) => r.cur.status === "IFR").length)} tone={rows.some((r) => r.cur.status === "IFR" && r.cur.dueAt && r.cur.dueAt.getTime() < Date.now()) ? "warn" : "neutral"} href="/docreview" />
        <Kpi label={L("Average review turnaround", "متوسط زمن المراجعة")} value={`${turnaround.toFixed(1)} d`} />
        <Kpi label={L("Approved first time (code A)", "اعتماد من أول مرة")} value={`${firstTimeA} %`} />
      </div>

      {canIssue && (
        <Card title={L("Issue a document or a new revision", "إصدار مستند أو مراجعة جديدة")}>
          <form action={issueDocument} className="grid gap-2 md:grid-cols-6">
            <select name="siteId" aria-label={L("Site", "الموقع")} className="rounded border border-line px-2 py-1.5 text-sm">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
            <select name="kind" aria-label={L("Type", "النوع")} className="rounded border border-line px-2 py-1.5 text-sm">{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v[ar ? 1 : 0]}</option>)}</select>
            <select name="service" aria-label={L("Service", "الخدمة")} className="rounded border border-line px-2 py-1.5 text-sm"><option value="">{L("General", "عام")}</option>{SERVICE_ORDER.map((k) => <option key={k} value={k}>{svc(k, s.lang)}</option>)}</select>
            <input name="number" placeholder={L("Existing no. → new revision", "رقم موجود ← مراجعة جديدة")} className="rounded border border-line px-2 py-1.5 font-mono text-xs md:col-span-2" />
            <input name="ref" placeholder={L("Tag / package", "بطاقة / حزمة")} className="rounded border border-line px-2 py-1.5 text-sm" />
            <input name="title" required minLength={4} placeholder={L("Title", "العنوان")} className="rounded border border-line px-2 py-1.5 text-sm md:col-span-3" />
            <input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4" aria-label={L("File", "الملف")} className="text-xs md:col-span-2" />
            <div className="md:text-end"><Btn>{L("Issue", "إصدار")}</Btn></div>
          </form>
          <p className="mt-2 text-xs text-muted">{L("Leave the number empty for a new document. Photos and videos are filed as evidence; everything else goes to the client for review with a 5-day reply date.", "اترك الرقم فارغاً لمستند جديد. الصور والفيديو تُحفظ كأدلة؛ والباقي يُرسل للعميل للمراجعة خلال 5 أيام.")}</p>
        </Card>
      )}

      <form className="flex flex-wrap items-center gap-2" action="/documents">
        {site && <input type="hidden" name="site" value={site} />}
        {kind && <input type="hidden" name="kind" value={kind} />}
        <input name="q" defaultValue={q} placeholder={L("Search number, title or tag…", "ابحث بالرقم أو العنوان أو البطاقة…")} className="w-72 rounded border border-line px-2 py-1.5 text-sm" />
        <Btn variant="secondary">{L("Search", "بحث")}</Btn>
        <div className="flex flex-wrap gap-1 text-xs">
          <Link href={qs("kind")} className={`rounded-full border px-2 py-1 ${!kind ? "border-brand bg-brand text-white" : "border-line"}`}>{L("All types", "كل الأنواع")}</Link>
          {Object.entries(KIND_LABEL).map(([k, v]) => <Link key={k} href={qs("kind", k)} className={`rounded-full border px-2 py-1 ${kind === k ? "border-brand bg-brand text-white" : "border-line"}`}>{v[ar ? 1 : 0]}</Link>)}
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          <Link href={qs("site")} className={`rounded-full border px-2 py-1 ${!site ? "border-brand bg-brand text-white" : "border-line"}`}>{L("All sites", "كل المواقع")}</Link>
          {sites.map((x) => <Link key={x.id} href={qs("site", x.id)} className={`rounded-full border px-2 py-1 ${site === x.id ? "border-brand bg-brand text-white" : "border-line"}`}>{x.code}</Link>)}
        </div>
      </form>

      <Card>
        <Table head={[L("Number", "الرقم"), L("Rev", "المراجعة"), L("Title", "العنوان"), L("Type", "النوع"), L("Site", "الموقع"), L("Status", "الحالة"), L("Reviewer", "المراجع"), L("Issued", "الإصدار"), ""]}>
          {rows.map(({ cur: d, old }) => {
            const st = ST[d.status] ?? [d.status, d.status, "neutral"];
            return (
              <tr key={d.id} id={d.id} className="border-t border-line">
                <Td><span className="font-mono text-xs">{d.number}</span></Td>
                <Td><span className="font-mono text-xs">{d.rev}</span>{old.length > 0 && <details className="text-[11px] text-muted"><summary className="cursor-pointer">{old.length} {L("earlier", "سابقة")}</summary>{old.map((o) => <div key={o.id}>rev {o.rev}, {o.code || none(s.lang)}, {fmtDate(o.issuedAt, s.lang)}</div>)}</details>}</Td>
                <Td>{d.title}{d.ref && <div className="font-mono text-[11px] text-muted">{d.ref}</div>}</Td>
                <Td className="text-xs">{KIND_LABEL[d.kind]?.[ar ? 1 : 0] ?? d.kind}</Td>
                <Td className="text-xs">{d.site.code}</Td>
                <Td><Pill tone={st[2]}>{d.code ? `${d.code}, ` : ""}{ar ? st[1] : st[0]}</Pill>{d.status === "IFR" && d.dueAt && <div className={`text-[11px] ${d.dueAt.getTime() < Date.now() ? "text-tred" : "text-muted"}`}>{L("reply by", "الرد قبل")} {fmtDate(d.dueAt, s.lang)}</div>}</Td>
                <Td className="text-xs">{d.reviewer || none(s.lang)}{d.reviewedAt && <div className="text-muted">{fmtDate(d.reviewedAt, s.lang)}</div>}</Td>
                <Td className="text-xs">{fmtDate(d.issuedAt, s.lang)}<div className="text-muted">{d.author}</div></Td>
                <Td className="text-xs">{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-brand">{L("Open", "فتح")}</a> : <span className="text-muted">{Math.round(d.sizeKb / 1024 * 10) / 10 || "<0.1"} MB</span>}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
