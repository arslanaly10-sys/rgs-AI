import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds } from "@/lib/session";
import { activityFeed, ACT_KINDS } from "@/lib/activity";
import { Card, PageHeader, Pill, fmtDateTime } from "@/components/ui";

export default async function Activity({ searchParams }: { searchParams: Promise<{ k?: string; d?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const days = [1, 7, 30].includes(Number(sp.d)) ? Number(sp.d) : 7;
  const commercial = (await commercialSiteIds(s)).length > 0;
  const all = await activityFeed(prisma, siteIds, days, commercial);
  const sites = Object.fromEntries((await prisma.site.findMany({ where: { id: { in: siteIds } } })).map((x) => [x.id, x.code]));
  const rows = sp.k ? all.filter((a) => a.kind === sp.k) : all;
  const counts = Object.fromEntries(Object.keys(ACT_KINDS).map((k) => [k, all.filter((a) => a.kind === k).length]));
  const q = (o: Record<string, string | undefined>) => `?${new URLSearchParams(Object.entries({ k: sp.k, d: String(days), ...o }).filter(([, v]) => v) as [string, string][])}`;
  // group by day
  const byDay = new Map<string, typeof rows>();
  for (const a of rows) { const k = a.at.toLocaleDateString(ar ? "ar-SA" : "en-GB", { weekday: "long", day: "2-digit", month: "short" }); byDay.set(k, [...(byDay.get(k) ?? []), a]); }
  return (
    <div className="space-y-5">
      <PageHeader title={L("What changed", "ما الذي تغيّر")} sub={L("Everything that happened on your projects, from the records themselves: inspections, scans, findings, instructions, documents, HSE, access, progress and claims.", "كل ما حدث في مشاريعك من السجلات نفسها: الفحوصات والمسح والملاحظات والتعليمات والمستندات والسلامة والدخول والتقدم والمستخلصات.")} />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[1, 7, 30].map((d) => <Link key={d} href={q({ d: String(d) })} className={`rounded-full border px-3 py-1 ${days === d ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{d === 1 ? L("24 h", "24 ساعة") : L(`${d} days`, `${d} يوم`)}</Link>)}
        <span className="mx-2 h-4 w-px bg-line" />
        <Link href={q({ k: "" })} className={`rounded-full border px-3 py-1 ${!sp.k ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{L("All", "الكل")} ({all.length})</Link>
        {Object.entries(ACT_KINDS).filter(([k]) => counts[k]).map(([k, v]) => <Link key={k} href={q({ k })} className={`rounded-full border px-3 py-1 ${sp.k === k ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{ar ? v.ar : v.en} ({counts[k]})</Link>)}
      </div>
      {[...byDay.entries()].map(([day, list]) => (
        <Card key={day} title={day}>
          <ul className="divide-y divide-line text-sm">
            {list.map((a, i) => (
              <li key={i} className="flex flex-wrap items-start gap-2 py-2">
                <span className="w-14 shrink-0 text-xs tabular-nums text-muted">{fmtDateTime(a.at, s.lang).split(/,\s*/).pop()}</span>
                <Pill tone={a.tone}>{ar ? ACT_KINDS[a.kind].ar : ACT_KINDS[a.kind].en}</Pill>
                <span className="rounded bg-surface px-1.5 text-xs">{sites[a.siteId] ?? ""}</span>
                <Link href={a.href} className="min-w-0 flex-1 hover:underline"><span className="font-medium">{ar ? a.ar : a.en}</span><span className="text-muted">{ar ? "، " : ", "}{ar ? a.titleAr : a.title}</span></Link>
                {a.who && <span className="text-xs text-muted">{ar ? a.whoAr ?? a.who : a.who}</span>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {!rows.length && <p className="text-sm text-muted">{L("Nothing in this period.", "لا شيء في هذه الفترة.")}</p>}
    </div>
  );
}
