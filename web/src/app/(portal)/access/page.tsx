import Link from "next/link";
import { Download, ScanLine, ShieldAlert, CheckCircle2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { canSeePII } from "@/lib/mask";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { Photo } from "@/components/Photo";
import { insideNow } from "@/lib/access-db";
import { accountFor, endMuster, startMuster } from "@/app/actions/access";
import { none } from "@/lib/i18n";
import { Columns } from "@/components/charts";
import { STATUS } from "@/lib/palette";

export default async function Access({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  const sp = await searchParams;
  const zones = await prisma.zone.findMany({ where: { siteId: { in: siteIds } }, include: { site: true }, orderBy: { code: "asc" } });
  const sites = Array.from(new Map(zones.map((z) => [z.siteId, z.site])).values());
  const site = sites.find((x) => x.id === sp.site) ?? sites[0];
  if (!site) return <PageHeader title={L("Access control", "التحكم بالدخول")} sub={L("No controlled zones on your sites", "لا توجد مناطق خاضعة للتحكم في مواقعك")} />;
  const siteZones = zones.filter((z) => z.siteId === site.id);
  const inside = await insideNow(prisma, siteZones.map((z) => z.id));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const events = await prisma.accessEvent.findMany({ where: { zoneId: { in: siteZones.map((z) => z.id) }, at: { gte: today } }, include: { worker: true, zone: true }, orderBy: { at: "desc" } });
  const workers = new Map((await prisma.worker.findMany({ where: { id: { in: Array.from(inside.values()).flat().map((x) => x.workerId) } } })).map((w) => [w.id, w]));
  const muster = await prisma.muster.findFirst({ where: { siteId: site.id }, orderBy: { startedAt: "desc" } });
  // entries at this project's gates over the last 14 days, granted against refused
  const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const keys14 = Array.from({ length: 14 }, (_, i) => dayKey(new Date(Date.now() - (13 - i) * 86_400_000)));
  const hist = await prisma.accessEvent.findMany({ where: { zoneId: { in: siteZones.map((z) => z.id) }, direction: "IN", at: { gte: new Date(Date.now() - 14 * 86_400_000) } }, select: { at: true, result: true } });
  const perDay = (res: string) => keys14.map((k) => hist.filter((e) => e.result === res && dayKey(e.at) === k).length);
  const live = muster && !muster.endedAt ? muster : null;
  const pii = canSeePII(s) || (!client && s.tier === "COMMERCIAL" && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR"].includes(s.user.role));
  const who = (w?: { name: string; empNo: string; trade: string } | null) => (w ? (pii ? w.name : `${w.empNo}, ${w.trade.replaceAll("_", " ").toLowerCase()}`) : L("Unregistered card", "بطاقة غير مسجلة"));
  const allInside = Array.from(inside.entries()).flatMap(([z, l]) => l.map((x) => ({ ...x, zoneId: z })));
  const denied = events.filter((e) => e.result === "DENIED");
  const canOperate = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "CLIENT_INSPECTOR", "CLIENT_ADMIN"].includes(s.user.role);
  const canMuster = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "CLIENT_INSPECTOR", "CLIENT_ADMIN"].includes(s.user.role);
  const LEVEL: Record<string, { en: string; ar: string; tone: "neutral" | "warn" | "bad" }> = { GENERAL: { en: "General", ar: "عامة", tone: "neutral" }, RESTRICTED: { en: "Restricted", ar: "مقيّدة", tone: "warn" }, HAZARDOUS: { en: "Hazardous", ar: "خطرة", tone: "bad" } };

  return (
    <>
      <PageHeader title={L("Access control: restricted zones", "التحكم بالدخول: المناطق المقيّدة")} sub={L("RFID, barcode and QR badge readers at client gates and process areas. Rules check gate pass, induction, certificates, medical, crew roster, live permit, occupancy and anti-passback.", "قارئات بطاقات RFID والباركود وQR عند بوابات العميل ومناطق المعالجة. تتحقق القواعد من تصريح البوابة والتعريف والشهادات والطبي والطاقم والتصريح والسعة ومنع التمرير المزدوج.")}
        actions={<>{canOperate && <Btn href={`/kiosk/gate?zone=${siteZones.find((z) => z.level !== "GENERAL")?.id ?? siteZones[0].id}`}><ScanLine className="h-4 w-4" />{L("Open gate reader", "فتح قارئ البوابة")}</Btn>}<Btn href="/api/export/access" variant="secondary"><Download className="h-4 w-4" />{L("Access log CSV", "سجل الدخول CSV")}</Btn></>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {sites.map((x) => <Link key={x.id} href={`/access?site=${x.id}`} className={`rounded-full border px-3 py-1 text-xs ${x.id === site.id ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{x.code}</Link>)}
      </div>

      {live ? (
        <Card className="mb-4 border-red-300" title={`${L("MUSTER IN PROGRESS", "تجمع طوارئ جارٍ")}: ${site.code}`}
          actions={canMuster ? <form action={endMuster.bind(null, live.id)}><Btn variant="danger">{L("End muster", "إنهاء التجمع")}</Btn></form> : undefined}>
          <div className="mb-3 flex flex-wrap items-center gap-6">
            <div><div className="text-xs text-muted">{L("Inside zones at alarm", "داخل المناطق عند الإنذار")}</div><div className="tabular text-3xl font-bold">{allInside.length}</div></div>
            <div><div className="text-xs text-muted">{L("Accounted for", "تم حصرهم")}</div><div className="tabular text-3xl font-bold text-green-700">{allInside.filter((x) => live.accountedIds.includes(x.workerId)).length}</div></div>
            <div><div className="text-xs text-muted">{L("MISSING", "مفقودون")}</div><div className="tabular text-3xl font-bold text-tred">{allInside.filter((x) => !live.accountedIds.includes(x.workerId)).length}</div></div>
            <div className="text-xs text-muted">{live.reason}, {L("started", "بدأ")} {fmtDateTime(live.startedAt, s.lang)}, {live.startedBy}</div>
          </div>
          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {allInside.map((x) => {
              const ok = live.accountedIds.includes(x.workerId);
              const w = workers.get(x.workerId);
              return (
                <div key={x.zoneId + x.workerId} className={`flex items-center justify-between rounded border px-2 py-1.5 text-xs ${ok ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
                  <div><div className="font-medium">{who(w)}</div><div className="text-muted">{zones.find((z) => z.id === x.zoneId)?.code}</div></div>
                  {ok ? <CheckCircle2 className="h-4 w-4 text-green-700" /> : canMuster && <form action={accountFor.bind(null, live.id, x.workerId)}><button className="rounded bg-white px-2 py-0.5 ring-1 ring-line">{L("At muster point", "في نقطة التجمع")}</button></form>}
                </div>
              );
            })}
          </div>
        </Card>
      ) : canMuster && (
        <form action={startMuster.bind(null, site.id)} className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
          <ShieldAlert className="h-4 w-4 text-tred" />
          <span className="text-sm text-red-900">{L("Emergency muster: lists everyone the readers show inside, and closes entry.", "تجمع الطوارئ: يعرض كل من تُظهر القارئات وجوده بالداخل ويغلق الدخول.")}</span>
          <input name="reason" placeholder={L("Reason (e.g. H₂S alarm, drill)", "السبب (مثل إنذار H₂S أو تمرين)")} className="rounded border border-line bg-white px-2 py-1 text-xs" />
          <Btn variant="danger">{L("Start muster", "بدء التجمع")}</Btn>
        </form>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Inside controlled zones", "داخل المناطق الخاضعة للتحكم")} value={String(allInside.length)} />
        <Kpi label={L("Entries today", "دخول اليوم")} value={String(events.filter((e) => e.direction === "IN" && e.result === "GRANTED").length)} />
        <Kpi label={L("Denied today", "رفض اليوم")} value={String(denied.length)} tone={denied.length ? "warn" : "good"} />
        <Kpi label={L("Readers online", "القارئات المتصلة")} value={`${siteZones.length}/${siteZones.length}`} tone="good" sub={Array.from(new Set(siteZones.map((z) => z.readerKind))).join(", ")} />
      </div>

      <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {siteZones.map((z) => {
          const n = inside.get(z.id)?.length ?? 0;
          const pct = Math.min(100, (n / z.maxOccupancy) * 100);
          return (
            <section key={z.id} className="overflow-hidden rounded-lg border border-line bg-white">
              <Photo src={z.photo} alt={z.name} className="h-32" caption={`${z.code}, ${z.readerKind}`} />
              <div className="p-4">
                <div className="flex items-start justify-between gap-2"><div className="font-medium">{ar ? z.nameAr : z.name}</div><Pill tone={LEVEL[z.level].tone}>{ar ? LEVEL[z.level].ar : LEVEL[z.level].en}</Pill></div>
                <div className="mt-2 flex items-end justify-between"><span className="tabular text-2xl font-semibold">{n}<span className="text-sm font-normal text-muted"> / {z.maxOccupancy}</span></span><span className="text-xs text-muted">{L("inside now", "بالداخل الآن")}</span></div>
                <div className="mt-1 h-2 rounded-full bg-gray-100"><div className={`h-2 rounded-full ${pct >= 100 ? "bg-tred" : pct > 80 ? "bg-tyellow" : "bg-tgreen"}`} style={{ width: `${pct}%` }} /></div>
                <div className="mt-2 text-[11px] text-muted">{[...z.requiredCerts.map((c) => c.replaceAll("_", " ")), z.requiresPermit ? L("permit", "تصريح") : null].filter(Boolean).join(", ") || L("gate pass + induction", "تصريح بوابة + تعريف")}</div>
                {canOperate && <Btn href={`/kiosk/gate?zone=${z.id}`} variant="ghost" className="mt-2 !px-0 text-xs">{L("Open reader", "فتح القارئ")}</Btn>}
              </div>
            </section>
          );
        })}
      </div>

      <Card className="mb-4" title={L(`Gate entries at ${site.code}, last 14 days`, `الدخول عبر بوابات ${site.code}، آخر 14 يوماً`)}>
        <Columns stacked height={190} width={1000} tableLabel={L("View as table", "عرض كجدول")}
          labels={keys14.map((k) => new Date(`${k}T12:00:00Z`).toLocaleDateString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "short" }))}
          series={[{ name: L("Entry granted", "دخول مسموح"), color: STATUS.good, values: perDay("GRANTED") }, { name: L("Entry refused", "دخول مرفوض"), color: STATUS.critical, values: perDay("DENIED") }]} />
        <p className="mt-2 text-xs text-muted">{L("Fridays are rest days, so the gates are quiet.", "الجمعة يوم راحة، لذا تهدأ البوابات.")}</p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("Denied attempts today", "محاولات مرفوضة اليوم")}>
          {denied.length === 0 ? <p className="text-sm text-muted">{none(s.lang)}</p> : (
            <Table head={[L("Time", "الوقت"), L("Zone", "المنطقة"), L("Badge", "البطاقة"), L("Why", "السبب")]}>
              {denied.map((e) => <tr key={e.id}><Td className="whitespace-nowrap text-xs">{fmtDateTime(e.at, s.lang)}</Td><Td className="text-xs">{e.zone.code}</Td><Td className="text-xs">{who(e.worker)}<div className="font-mono text-[11px] text-muted">{e.credential} {e.raw}</div></Td><Td className="text-xs text-tred">{e.reasons.join("; ")}</Td></tr>)}
            </Table>
          )}
        </Card>
        <Card title={L("Reader log (latest)", "سجل القارئات (الأحدث)")}>
          <Table head={[L("Time", "الوقت"), L("Zone", "المنطقة"), "", L("Worker", "العامل"), L("Via", "عبر")]}>
            {events.slice(0, 14).map((e) => <tr key={e.id}><Td className="whitespace-nowrap text-xs">{fmtDateTime(e.at, s.lang)}</Td><Td className="text-xs">{e.zone.code}</Td><Td>{e.result === "DENIED" ? <Pill tone="bad">{L("Denied", "مرفوض")}</Pill> : <Pill tone={e.direction === "IN" ? "good" : "info"}>{e.direction === "IN" ? L("In", "دخول") : L("Out", "خروج")}</Pill>}</Td><Td className="text-xs">{who(e.worker)}</Td><Td className="text-xs">{e.credential}</Td></tr>)}
          </Table>
          {!pii && <p className="mt-2 text-[11px] text-muted">{L("Names are masked for your role; employee numbers and trades are shown.", "الأسماء مخفية لدورك؛ تظهر أرقام الموظفين والمهن.")}</p>}
        </Card>
      </div>
    </>
  );
}
