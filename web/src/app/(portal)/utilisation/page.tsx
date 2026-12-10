import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { utilisation, suggestMoves, loads, encodeLines, idleCostPerWeek, kitAdvice, NORMS, SPARE, HIRE_PER_WEEK, SHIFT_HOURS, MIN_MOVE_SAR, type Load } from "@/lib/utilisation";
import { burnPerDay } from "@/lib/rental";
import { dispatchLoad } from "@/app/actions/materials";
import { Btn, Card, Kpi, PageHeader } from "@/components/ui";
import { Columns } from "@/components/charts";
import { ActionForm } from "@/components/ActionForm";
import { SERIES, STATUS } from "@/lib/palette";
import { none } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const k = (v: number) => (Math.abs(v) >= 1e6 ? `SAR ${(v / 1e6).toFixed(2)}m` : `SAR ${Math.round(v / 1000)}k`);
const n = (v: number) => v.toLocaleString("en-US");
const KIT_AR: Record<string, string> = { ON_HIRE: "في الخدمة", STANDBY: "انتظار", BREAKDOWN: "معطلة", OFF_HIRE: "منتهية الإيجار", IN_YARD: "في الساحة" };
const STORES = ["STOREKEEPER", "RGS_MANAGER", "ADMIN", "SUPERVISOR"];

type Todo = { tone: "bad" | "warn" | "info"; en: string; ar: string; load?: Load; href?: { to: string; en: string; ar: string } };

/** Scaffold material: what is out on each site against what its scaffolds actually use, what is idle, and where it should go. */
export default async function Utilisation({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  if (isClient(s) || !STORES.includes(s.user.role)) notFound();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const nil = none(s.lang);

  const [items, scaffolds, stock, locations, inTransit, sites, kit] = await Promise.all([
    prisma.materialItem.findMany({ orderBy: { code: "asc" } }),
    prisma.scaffold.findMany({ select: { siteId: true, system: true, status: true, volumeM3: true } }),
    prisma.stock.findMany(),
    prisma.location.findMany(),
    prisma.transfer.findMany({ where: { status: { not: "RECEIVED" } } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true, nameAr: true, offshore: true } }),
    prisma.equipment.findMany({ orderBy: { dayRateSar: "desc" } }),
  ]);
  const use = utilisation({ siteIds: sites.map((x) => x.id), items, scaffolds, stock, locations, inTransit })
    .filter((u) => u.locationId || u.standingM3 || u.plannedM3);
  const yardFree = new Map(locations.filter((l) => l.kind === "YARD").map((l) => [l.id, new Map(stock.filter((r) => r.locationId === l.id).map((r) => [r.itemId, (r.countedQty ?? r.expectedQty) - r.reservedQty]))]));
  const moves = suggestMoves(use, yardFree, new Set(sites.filter((x) => x.offshore).map((x) => x.id)));
  const trucks = loads(moves);

  const site = new Map(sites.map((x) => [x.id, x]));
  const locName = (id: string) => {
    const l = locations.find((x) => x.id === id);
    return l?.siteId ? site.get(l.siteId)?.code ?? l.name : ar ? l?.nameAr ?? id : l?.name ?? id;
  };
  const tot = (f: (u: (typeof use)[number]) => number) => use.reduce((a, u) => a + f(u), 0);
  const onSite = tot((u) => u.value.onSite), inUse = tot((u) => u.value.inUse), idle = tot((u) => u.value.idle), short = tot((u) => u.value.short);
  const yardValue = locations.filter((l) => l.kind === "YARD").reduce((a, l) => a + stock.filter((r) => r.locationId === l.id).reduce((b, r) => b + (r.countedQty ?? r.expectedQty) * (items.find((i) => i.id === r.itemId)?.unitCostSar ?? 0), 0), 0);
  const owned = onSite + yardValue;
  const rate = onSite ? inUse / onSite : 0;
  const advice = kitAdvice(kit);
  const kitWaste = advice.reduce((a, x) => a + x.savePerDay, 0);
  const kitById = new Map(kit.map((x) => [x.id, x]));

  // ---------- what to do, most money first ----------
  const todo: Todo[] = [];
  const lend = trucks.filter((t) => t.kind !== "RETURN_TO_YARD");
  // isolate the item list so Arabic text does not reorder its numbers and codes
  const lines = (t: Load) => { const x = t.lines.map((l) => `${n(l.qty)} ${l.code}`).join(", "); return ar ? `\u2066${x}\u2069` : x; };
  for (const t of lend.slice(0, 5)) {
    const to = locName(t.toId), from = locName(t.fromId);
    todo.push({ tone: "bad", load: t,
      en: t.kind === "SITE_TO_SITE"
        ? `${to} is short for the scaffolds standing and planned there; ${from} has the same pieces lying idle. Send ${lines(t)} (${k(t.valueSar)}) instead of buying or hiring.`
        : `${to} is short and no site nearby has spare. Send ${lines(t)} (${k(t.valueSar)}) from ${from}.`,
      ar: t.kind === "SITE_TO_SITE"
        ? `${to} ينقصه ما تحتاجه السقالات القائمة والمخططة؛ و${from} لديه القطع نفسها دون استخدام. أرسل ${lines(t)} (${k(t.valueSar)}) بدلاً من الشراء أو الاستئجار.`
        : `${to} ينقصه مواد ولا يوجد فائض في موقع قريب. أرسل ${lines(t)} (${k(t.valueSar)}) من ${from}.` });
  }
  if (lend.length > 5) todo.push({ tone: "info", en: `${lend.length - 5} smaller top-ups worth ${k(lend.slice(5).reduce((a, t) => a + t.valueSar, 0))} in all are in the site detail below.`, ar: `${lend.length - 5} عمليات تزويد أصغر بقيمة ${k(lend.slice(5).reduce((a, t) => a + t.valueSar, 0))} إجمالاً في تفاصيل المواقع أدناه.` });
  for (const u of use.filter((x) => !x.locationId && x.standingM3 > 0)) {
    const c = site.get(u.siteId)!.code;
    todo.push({ tone: "bad", en: `${c} has ${n(u.standingM3)} m³ of scaffold standing, about ${k(u.value.short)} of material, but no stock location: nothing out there is on the books. Open a site store and count it this week, or it cannot be billed, insured or recovered.`,
      ar: `${c} لديه ${n(u.standingM3)} م³ من السقالات القائمة، بمواد تقارب ${k(u.value.short)}، لكن بلا موقع مخزون: لا شيء منها مسجل. افتح مخزناً للموقع وعدّه هذا الأسبوع، وإلا فلا يمكن فوترتها أو تأمينها أو استرجاعها.`,
      href: { to: "/materials", en: "Materials and yard", ar: "المواد والساحة" } });
  }
  for (const a of advice) {
    const e = kitById.get(a.id)!, c = e.siteId ? site.get(e.siteId)?.code ?? "" : "";
    if (a.why === "SWAP_FOR_OWN") { const own = kitById.get(a.ownId!)!; todo.push({ tone: "bad", en: `${c}: we rent a ${e.make} (${e.regNo}) from ${e.supplier || "a hire firm"} at SAR ${n(e.dayRateSar)} a day while our own ${own.make} (${own.regNo}) sits ${own.status === "IN_YARD" ? "in the yard" : "off hire"}. Swap them and off-hire the rental: SAR ${n(a.savePerDay)} a day.`, ar: `${c}: نستأجر ${e.make} (${e.regNo}) بـ ${n(e.dayRateSar)} ريال يومياً بينما ${own.make} (${own.regNo}) الخاصة بنا متوقفة. بدّلها وأنهِ الإيجار: توفير ${n(a.savePerDay)} ريال يومياً.`, href: { to: "/equipment", en: "Equipment", ar: "المعدات" } }); }
    if (a.why === "STANDBY") todo.push({ tone: "warn", en: `${c}: rented ${e.make} (${e.regNo}) on standby, paying SAR ${n(a.savePerDay)} a day for nothing. Off-hire it or give it work.`, ar: `${c}: ${e.make} (${e.regNo}) المستأجرة في وضع الانتظار، ندفع ${n(a.savePerDay)} ريال يومياً بلا عمل. أنهِ إيجارها أو شغّلها.`, href: { to: "/equipment", en: "Equipment", ar: "المعدات" } });
    if (a.why === "BREAKDOWN") todo.push({ tone: "warn", en: `${c}: rented ${e.make} (${e.regNo}) broken down. Hire stops while it is down; hold ${e.supplier || "the supplier"} to a replacement inside 24 hours.`, ar: `${c}: ${e.make} (${e.regNo}) المستأجرة معطلة. يتوقف الإيجار أثناء العطل؛ ألزم المورد ببديل خلال 24 ساعة.`, href: { to: "/equipment", en: "Equipment", ar: "المعدات" } });
    if (a.why === "UNDERUSED") todo.push({ tone: "warn", en: `${c}: rented ${e.make} (${e.regNo}) ran ${e.hoursToday} of ${SHIFT_HOURS} hours today at SAR ${n(e.dayRateSar)} a day. Share it with another crew or hire it by the hour.`, ar: `${c}: ${e.make} (${e.regNo}) المستأجرة عملت ${e.hoursToday} من ${SHIFT_HOURS} ساعات اليوم بـ ${n(e.dayRateSar)} ريال يومياً. شاركها مع طاقم آخر أو استأجرها بالساعة.`, href: { to: "/equipment", en: "Equipment", ar: "المعدات" } });
  }
  const back = trucks.filter((t) => t.kind === "RETURN_TO_YARD");
  for (const t of back.slice(0, 3)) {
    const from = locName(t.fromId), to = locName(t.toId);
    todo.push({ tone: "info", load: t, en: `${from} holds ${k(t.valueSar)} more than its standing and planned scaffolds need, after a ${Math.round(SPARE * 100)}% spare. Bring it back to ${to} so the next job draws from stock, not a purchase order.`, ar: `${from} يحتفظ بـ ${k(t.valueSar)} أكثر مما تحتاجه سقالاته القائمة والمخططة، بعد احتياطي ${Math.round(SPARE * 100)}%. أعده إلى ${to} ليسحب العمل التالي من المخزون بدلاً من أمر شراء.` });
  }
  for (const u of use.filter((x) => x.value.onSite && x.value.loss / x.value.onSite > 0.02)) {
    const c = site.get(u.siteId)!.code, pct = ((u.value.loss / u.value.onSite) * 100).toFixed(1);
    todo.push({ tone: "warn", en: `${c}: the last count came up ${k(u.value.loss)} short of the books (${pct}% of what is there). Check the gate log and recent dismantles before writing it off.`, ar: `${c}: آخر جرد أظهر نقصاً بـ ${k(u.value.loss)} عن الدفاتر (${pct}% مما هناك). راجع سجل البوابة وأعمال الفك الأخيرة قبل شطبه.`, href: { to: `/materials?loc=${u.locationId}`, en: "Count sheet", ar: "ورقة الجرد" } });
  }
  const color = { bad: STATUS.critical, warn: STATUS.warning, info: STATUS.neutral };

  const tracked = use.filter((u) => u.locationId);
  const sel = tracked.find((u) => u.siteId === sp.site) ?? [...tracked].sort((a, b) => b.value.idle - a.value.idle)[0];
  const selMoves = trucks.filter((t) => sel && (t.toId === sel.locationId || t.fromId === sel.locationId));
  const canAct = STORES.includes(s.user.role);
  const LoadForm = ({ t, label }: { t: Load; label: string }) => canAct ? (
    <ActionForm action={dispatchLoad} className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
      <input type="hidden" name="fromId" value={t.fromId} /><input type="hidden" name="toId" value={t.toId} /><input type="hidden" name="lines" value={encodeLines(t.lines)} />
      <Btn className="!px-2 !py-0.5 text-xs">{label}</Btn>
      <span className="text-muted">{L(`${t.lines.length} ${t.lines.length === 1 ? "transfer" : "transfers"}, ${n(t.pieces)} pieces`, `${t.lines.length} نقل، ${n(t.pieces)} قطعة`)}</span>
    </ActionForm>
  ) : null;

  return (
    <div className="space-y-6">
      <PageHeader backdrop="topography"
        title={L("Material utilisation", "استغلال المواد")}
        sub={L("Scaffold stock out on each site against what its standing and planned scaffolds actually take, what is lying idle, where it should go, and the access kit we pay for and do not use.", "مخزون السقالات في كل موقع مقابل ما تحتاجه سقالاته القائمة والمخططة فعلاً، وما هو متوقف، وأين يجب أن يذهب، ومعدات الوصول التي ندفع لها ولا نستخدمها.")}
        actions={<div className="flex gap-2"><Link href="/materials" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Stock and counts", "المخزون والجرد")}</Link><Link href="/equipment" className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{L("Equipment", "المعدات")}</Link></div>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:h-full [&>a>div]:h-full">
        <Kpi label={L("Site stock in standing scaffolds", "مخزون المواقع في سقالات قائمة")} value={`${Math.round(rate * 100)}%`} sub={L(`${k(inUse)} of ${k(onSite)} on sites; ${k(owned)} owned in all`, `${k(inUse)} من ${k(onSite)} في المواقع؛ ${k(owned)} مملوكة إجمالاً`)} tone={rate >= 0.7 ? "good" : rate >= 0.5 ? "warn" : "bad"} />
        <Kpi label={L("Idle on sites", "متوقف في المواقع")} value={k(idle)} sub={L(`could earn about ${k(idleCostPerWeek(idle))} a week on hire`, `يمكن أن يدر نحو ${k(idleCostPerWeek(idle))} أسبوعياً بالتأجير`)} tone={idle > 500_000 ? "bad" : "warn"} />
        <Kpi label={L("Short for the work there", "نقص للأعمال القائمة")} value={k(short)} sub={L(`${lend.length} loads cover it from idle stock and the yards`, `${lend.length} حمولات تغطيه من المخزون المتوقف والساحات`)} tone={short > 0 ? "bad" : "good"} />
        <Kpi label={L("Hired kit not earning", "معدات مستأجرة بلا عائد")} value={L(`SAR ${n(Math.round(kitWaste))}/day`, `${n(Math.round(kitWaste))} ريال/يوم`)} sub={L(`${advice.length} rented machines to act on`, `${advice.length} آلات مستأجرة تحتاج إجراء`)} tone={kitWaste > 0 ? "warn" : "good"} href="/equipment" />
      </div>

      {todo.length > 0 && (
        <Card title={L("What to do", "ما يجب فعله")}>
          <ul className="space-y-3 text-sm">
            {todo.map((t, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: color[t.tone] }} />
                <div className="min-w-0 flex-1">
                  <div>{ar ? t.ar : t.en}{t.href && <> <Link href={t.href.to} className="underline">{ar ? t.href.ar : t.href.en}</Link></>}</div>
                  {t.load && <LoadForm t={t.load} label={t.load.kind === "RETURN_TO_YARD" ? L("Dispatch the return", "إرسال الإرجاع") : L("Dispatch this load", "إرسال هذه الحمولة")} />}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={L("Material on each site, by what it is doing", "المواد في كل موقع حسب استخدامها")} className="xl:col-span-2">
          <Columns stacked labels={tracked.map((u) => site.get(u.siteId)!.code)} width={420} height={230} tableLabel={L("View as table", "عرض كجدول")}
            series={[
              { name: L("In standing scaffolds", "في سقالات قائمة"), color: SERIES[0], values: tracked.map((u) => Math.round(u.value.inUse / 1000)) },
              { name: L("Held for planned work and spares", "محجوز لأعمال مخططة واحتياط"), color: SERIES[1], values: tracked.map((u) => Math.round(u.value.planned / 1000)) },
              { name: L("Idle", "متوقف"), color: SERIES[4], values: tracked.map((u) => Math.round(u.value.idle / 1000)) },
            ]} />
          <p className="mt-2 text-xs text-muted">{L("SAR thousands at replacement cost. Counted quantities where a count exists, book quantities otherwise.", "بآلاف الريالات بتكلفة الاستبدال. الكميات المعدودة حيث يوجد جرد، وإلا كميات الدفاتر.")}</p>
        </Card>

        <Card title={L("By site", "حسب الموقع")} className="xl:col-span-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead><tr className="border-b border-line text-xs text-muted">
                <th className="px-2 py-2 text-start font-medium">{L("Site", "الموقع")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Standing / planned m³", "قائمة / مخططة م³")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("On site", "في الموقع")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("In use", "مستخدم")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Idle", "متوقف")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Short", "نقص")}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {use.map((u) => {
                  const x = site.get(u.siteId)!;
                  return (
                    <tr key={u.siteId} className={sel?.siteId === u.siteId ? "bg-surface" : ""}>
                      <td className="px-2 py-2">{u.locationId ? <Link href={`/utilisation?site=${u.siteId}`} className="font-medium underline-offset-2 hover:underline">{x.code}</Link> : <span className="font-medium">{x.code}</span>}<div className="max-w-[14rem] truncate text-[11px] text-muted">{ar ? x.nameAr : x.name}</div></td>
                      <td className="px-2 py-2 text-end tabular-nums"><bdi dir="ltr">{n(u.standingM3)} / {n(u.plannedM3)}</bdi></td>
                      <td className="px-2 py-2 text-end tabular-nums">{u.locationId ? k(u.value.onSite) : <span className="text-tred">{L("not tracked", "غير مسجل")}</span>}</td>
                      <td className="px-2 py-2 text-end tabular-nums">{u.locationId ? `${Math.round(u.utilisation * 100)}%` : nil}</td>
                      <td className="px-2 py-2 text-end tabular-nums">{u.value.idle ? k(u.value.idle) : nil}</td>
                      <td className="px-2 py-2 text-end tabular-nums" style={{ color: u.value.short ? STATUS.critical : undefined }}>{u.value.short ? k(u.value.short) : nil}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">{L("In use is the share of the material on site that is in standing scaffolds. Scaffold firms that run well keep it above 70%.", "المستخدم هو نسبة المواد في الموقع الموجودة في سقالات قائمة. الشركات الجيدة الإدارة تبقيها فوق 70%.")}</p>
        </Card>
      </div>

      {sel && (
        <Card title={L(`${site.get(sel.siteId)!.code}: piece by piece`, `${site.get(sel.siteId)!.code}: قطعة بقطعة`)}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-line text-xs text-muted">
                <th className="px-2 py-2 text-start font-medium">{L("Item", "الصنف")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("On site", "في الموقع")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("On the way", "في الطريق")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("In standing scaffolds", "في سقالات قائمة")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Planned + spare", "مخطط + احتياط")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Spare / short", "فائض / نقص")}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {sel.lines.map((l) => (
                  <tr key={l.itemId}>
                    <td className="px-2 py-1.5 font-mono text-xs">{l.code}</td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{n(l.onSite)}</td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{n(l.incoming)}</td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{n(l.inUse)}</td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{n(l.planned + l.spare)}</td>
                    <td className="px-2 py-1.5 text-end font-medium tabular-nums" style={{ color: l.balance < 0 ? STATUS.critical : undefined }}><bdi dir="ltr">{l.balance > 0 ? `+${n(l.balance)}` : n(l.balance)}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selMoves.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 text-sm font-medium">{L("Loads in and out of this site", "الحمولات من وإلى هذا الموقع")}</div>
              <ul className="space-y-2 text-sm">
                {selMoves.map((t, i) => (
                  <li key={i}>
                    <span className="font-medium">{locName(t.fromId)} → {locName(t.toId)}</span>
                    <span className="text-muted">{L(`, ${k(t.valueSar)}: `, `، ${k(t.valueSar)}: `)}{lines(t)}</span>
                    <LoadForm t={t} label={L("Dispatch", "إرسال")} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={L("Access kit: hours used against what we pay", "معدات الوصول: الساعات المستخدمة مقابل ما ندفعه")} className="xl:col-span-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-line text-xs text-muted">
                <th className="px-2 py-2 text-start font-medium">{L("Machine", "الآلة")}</th>
                <th className="px-2 py-2 text-start font-medium">{L("Where", "الموقع")}</th>
                <th className="px-2 py-2 text-start font-medium">{L("Status", "الحالة")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Hours today", "ساعات اليوم")}</th>
                <th className="px-2 py-2 text-end font-medium">{L("Paying a day", "التكلفة اليومية")}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {kit.map((e) => (
                  <tr key={e.id}>
                    <td className="px-2 py-1.5">{e.make}<div className="text-[11px] text-muted">{e.regNo}, {e.owned ? L("ours", "مملوكة") : L(`rented${e.supplier ? ` from ${e.supplier}` : ""}`, "مستأجرة")}</div></td>
                    <td className="px-2 py-1.5">{e.siteId ? site.get(e.siteId)?.code : L("Yard", "الساحة")}</td>
                    <td className="px-2 py-1.5 text-xs">{ar ? KIT_AR[e.status] ?? e.status : e.status.replaceAll("_", " ").toLowerCase()}</td>
                    <td className="px-2 py-1.5 text-end tabular-nums"><bdi dir="ltr">{e.hoursToday} / {SHIFT_HOURS}</bdi></td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{e.owned ? L("Owned", "مملوكة") : `SAR ${n(burnPerDay(e))}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title={L("How these figures are worked out", "كيف تُحسب هذه الأرقام")} className="xl:col-span-2">
          <ul className="list-disc space-y-1.5 ps-4 text-xs text-muted">
            <li>{L("Material in use comes from the volume of each standing scaffold (erecting to dismantle requested) times RGS's takeoff norm for its system.", "المواد المستخدمة = حجم كل سقالة قائمة (من التركيب حتى طلب الفك) × معيار الحصر لنظامها.")}</li>
            <li>{L(`Planned scaffolds (requested, in design) hold their material, and ${Math.round(SPARE * 100)}% of the standing amount stays as a spare for repairs.`, `السقالات المخططة (مطلوبة، قيد التصميم) تحجز موادها، ويبقى ${Math.round(SPARE * 100)}% من الكمية القائمة احتياطاً للإصلاحات.`)}</li>
            <li>{L(`Idle stock could earn about ${Math.round(HIRE_PER_WEEK * 100)}% of its value a week on hire. Lines under SAR ${n(MIN_MOVE_SAR)} are not worth a truck back.`, `يمكن للمخزون المتوقف أن يدر نحو ${Math.round(HIRE_PER_WEEK * 100)}% من قيمته أسبوعياً بالتأجير. البنود الأقل من ${n(MIN_MOVE_SAR)} ريال لا تستحق شاحنة.`)}</li>
            <li>{L("Offshore sites do not lend to other sites; their spare goes back by boat through the yard.", "المواقع البحرية لا تُعير مواقع أخرى؛ فائضها يعود بالقارب عبر الساحة.")}</li>
          </ul>
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer font-medium">{L("Takeoff norms, pieces per 100 m³", "معايير الحصر، قطعة لكل 100 م³")}</summary>
            <table className="mt-2 w-full">
              <thead><tr className="text-muted"><th className="py-1 text-start font-medium">{L("Item", "الصنف")}</th>{Object.keys(NORMS).map((sy) => <th key={sy} className="py-1 text-end font-medium">{sy.replace("_", " ")}</th>)}</tr></thead>
              <tbody>{items.map((i) => <tr key={i.id}><td className="py-0.5 font-mono">{i.code}</td>{Object.values(NORMS).map((m, j) => <td key={j} className="py-0.5 text-end tabular-nums">{m[i.code] ?? nil}</td>)}</tr>)}</tbody>
            </table>
          </details>
        </Card>
      </div>
    </div>
  );
}
