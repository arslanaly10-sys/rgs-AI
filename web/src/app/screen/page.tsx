import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds } from "@/lib/session";
import { siteHealth, dimText, RAG_STYLE } from "@/lib/health";
import { activityFeed } from "@/lib/activity";

export const dynamic = "force-dynamic";

/** Wall screen for a client control room or the RGS operations room. Refreshes every 60 s; no interaction needed. */
export default async function Screen() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const [rows, feed, wind] = await Promise.all([
    siteHealth(prisma, siteIds, { commercial }),
    activityFeed(prisma, siteIds, 1, commercial),
    prisma.windReading.findMany({ where: { siteId: { in: siteIds } }, orderBy: { at: "desc" }, distinct: ["siteId"] }),
  ]);
  const sum = (k: keyof (typeof rows)[number]["counts"]) => rows.reduce((a, r) => a + r.counts[k], 0);
  const now = new Date();
  return (
    <div dir={ar ? "rtl" : "ltr"} className="min-h-screen bg-[#0b1420] p-6 text-white">
      <meta httpEquiv="refresh" content="60" />
      <header className="mb-5 flex flex-wrap items-center gap-4">
        <div className="grid h-10 w-10 place-items-center rounded bg-accent font-bold">RGS</div>
        <div>
          <div className="text-xl font-semibold">{L("Control room", "غرفة التحكم")}, {s.user.org.name}</div>
          <div className="text-sm text-white/60">{now.toLocaleString(ar ? "ar-SA" : "en-GB", { weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" })}, {L("Riyadh time, refreshes every minute", "بتوقيت الرياض، تحديث كل دقيقة")}</div>
        </div>
        <Link href={s.user.org.type === "RGS" ? "/command" : "/client"} className="ms-auto rounded border border-white/20 px-3 py-1.5 text-sm text-white/80 hover:bg-white/10">{L("Exit screen", "خروج")}</Link>
      </header>
      <section className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-6">
        {[
          [L("On site now", "في الموقع الآن"), sum("inside")],
          [L("Rostered today", "مجدولون اليوم"), sum("crewToday")],
          [L("Live permits", "تصاريح سارية"), sum("permitsLive")],
          [L("Red / expired tags", "بطاقات حمراء"), sum("redTags")],
          [L("Open NCRs", "عدم مطابقة"), sum("openNcr")],
          [L("HSE reports 30 d", "بلاغات السلامة"), sum("incidents30")],
        ].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl bg-white/5 p-4">
            <div className="text-xs text-white/50">{k}</div>
            <div className="mt-1 text-4xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </section>
      <section className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => {
          const w = wind.find((x) => x.siteId === r.id);
          return (
            <div key={r.id} className="rounded-xl border-s-8 bg-white/5 p-4" style={{ borderColor: RAG_STYLE[r.overall].dot }}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-lg font-semibold">{r.code}</div>
                <div className="text-sm font-medium" style={{ color: RAG_STYLE[r.overall].dot }}>{ar ? RAG_STYLE[r.overall].ar : RAG_STYLE[r.overall].en}</div>
              </div>
              <div className="text-sm text-white/60">{ar ? r.nameAr : r.name}, {r.client}</div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-sky-400" style={{ width: `${r.progressPct}%` }} /></div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                {[[L("progress", "التقدم"), `${r.progressPct}%`], [L("on site", "بالموقع"), r.counts.inside], [L("red tags", "حمراء"), r.counts.redTags], [L("NCR", "عدم مطابقة"), r.counts.openNcr]].map(([k, v]) => (
                  <div key={String(k)} className="rounded bg-white/5 py-1.5"><div className="text-lg font-semibold tabular-nums">{v}</div><div className="text-white/50">{k}</div></div>
                ))}
              </div>
              <div className="mt-2 text-xs text-white/60">{dimText(r.schedule, ar ? "ar" : "en").why}{w ? `, ${L("wind", "الرياح")} ${w.speedMs} / ${L("gust", "هبات")} ${w.gustMs} m/s` : ""}</div>
            </div>
          );
        })}
      </section>
      <section className="rounded-xl bg-white/5 p-4">
        <div className="mb-2 text-sm font-semibold text-white/70">{L("Last 24 hours", "آخر 24 ساعة")}</div>
        <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
          {feed.slice(0, 16).map((a, i) => (
            <li key={i} className="flex gap-2">
              <span className="w-12 shrink-0 tabular-nums text-white/50">{a.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
              <span className={a.tone === "bad" ? "text-red-300" : a.tone === "warn" ? "text-amber-300" : a.tone === "good" ? "text-emerald-300" : "text-white/80"}>{ar ? a.ar : a.en}</span>
              <span className="truncate text-white/50">{a.title}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
