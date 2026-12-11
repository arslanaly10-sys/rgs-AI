import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { docState, fmtKg, TRIP_STATUS, VEHICLE_KIND, VEHICLE_STATUS, type DocState } from "@/lib/transport";
import { planTrip, updateVehicle } from "@/app/actions/transport";
import { ActionForm } from "@/components/ActionForm";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime, sar } from "@/components/ui";

const DOC_TONE: Record<DocState, "good" | "warn" | "bad" | "neutral"> = { OK: "good", DUE: "warn", EXPIRED: "bad", NONE: "neutral" };

export default async function Transport() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const canFleet = ["ADMIN", "RGS_MANAGER", "STOREKEEPER"].includes(s.user.role);
  const [vehicles, trips, locations, items, monthCost] = await Promise.all([
    prisma.vehicle.findMany({ include: { supplier: true }, orderBy: { plate: "asc" } }),
    prisma.trip.findMany({ include: { vehicle: true, transfers: true }, orderBy: { departedAt: "desc" }, take: 30 }),
    prisma.location.findMany({ include: { site: { include: { contract: true } } }, orderBy: [{ kind: "desc" }, { name: "asc" }] }),
    prisma.materialItem.findMany({ orderBy: { code: "asc" } }),
    prisma.costEntry.aggregate({ _sum: { amountSar: true }, where: { category: "TRANSPORT", source: { startsWith: "DN-" }, date: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) } } }),
  ]);
  const place = new Map(locations.map((l) => [l.id, l.site?.code ?? (ar ? l.nameAr : l.name)]));
  const docLabel = (d: Date | null) => {
    const st = docState(d);
    const txt = { OK: "", DUE: L("due soon", "قريب الانتهاء"), EXPIRED: L("expired", "منتهية"), NONE: L("none", "لا يوجد") }[st];
    return <span className="whitespace-nowrap">{d ? fmtDate(d, s.lang) : ""} {st !== "OK" && <Pill tone={DOC_TONE[st]}>{txt}</Pill>}</span>;
  };
  const docIssues = vehicles.filter((v) => docState(v.istimaraExpiry) !== "OK" || ["EXPIRED", "DUE", "NONE"].includes(docState(v.sitePassExpiry))).length;
  const field = "rounded-md border border-line bg-white px-2 py-1.5 text-sm";
  const aramco = (l: (typeof locations)[number]) => l.site?.contract.clientId === "aramco";

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={L("Transport", "النقل")} sub={L("Our trucks and hired ones, their papers, and every delivery note from yard to site. A truck with lapsed papers cannot be sent, and a delivered run is charged to the job.", "شاحناتنا والمستأجرة، أوراقها، وكل إشعار تسليم من الساحة إلى الموقع. لا تُرسل شاحنة أوراقها منتهية، وتُحمّل الرحلة المسلّمة على العقد.")} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={L("Trucks available", "شاحنات متاحة")} value={`${vehicles.filter((v) => v.status === "AVAILABLE").length} ${L("of", "من")} ${vehicles.length}`} />
        <Kpi label={L("On the road now", "على الطريق الآن")} value={String(trips.filter((t) => t.status === "ON_ROAD").length)} />
        <Kpi label={L("Trucks with papers to renew", "شاحنات تحتاج تجديد أوراق")} value={String(docIssues)} tone={docIssues ? "bad" : "good"} sub={L("expired or due within 14 days", "منتهية أو تنتهي خلال 14 يوماً")} />
        <Kpi label={L("Transport charged to jobs this month", "النقل المحمّل على العقود هذا الشهر")} value={sar(monthCost._sum.amountSar ?? 0)} href="/profit" />
      </div>

      <Card title={L("Fleet", "الأسطول")}>
        <Table head={[L("Truck", "الشاحنة"), L("Carries", "الحمولة"), L("Driver", "السائق"), L("Registration", "الاستمارة"), L("Aramco entry pass", "تصريح دخول أرامكو"), L("Per run", "تكلفة الرحلة"), L("Status", "الحالة"), ""]}>
          {vehicles.map((v) => {
            const st = VEHICLE_STATUS[v.status] ?? VEHICLE_STATUS.AVAILABLE;
            return (
              <tr key={v.id}>
                <Td><div className="font-mono font-medium" dir="ltr">{v.plate}</div><div className="text-xs text-muted">{ar ? VEHICLE_KIND[v.kind]?.ar : VEHICLE_KIND[v.kind]?.en}{v.owned ? "" : L(`, hired from ${v.supplier?.name ?? ""}`, `، مستأجرة من ${v.supplier?.nameAr ?? ""}`)}</div></Td>
                <Td className="tabular">{fmtKg(v.capacityKg, ar)}</Td>
                <Td>{ar ? v.driverAr : v.driver}</Td>
                <Td className="text-xs">{docLabel(v.istimaraExpiry)}</Td>
                <Td className="text-xs">{docLabel(v.sitePassExpiry)}</Td>
                <Td className="tabular">{sar(v.tripCostSar)}</Td>
                <Td><Pill tone={st.tone}>{ar ? st.ar : st.en}</Pill></Td>
                <Td>{canFleet && (
                  <details>
                    <summary className="cursor-pointer text-xs font-medium text-brand">{L("Update", "تحديث")}</summary>
                    <ActionForm action={updateVehicle} className="mt-2 grid w-56 gap-1.5 text-xs">
                      <input type="hidden" name="vehicleId" value={v.id} />
                      <label className="text-muted">{L("New registration expiry", "انتهاء الاستمارة الجديد")}<input type="date" name="istimara" className={`${field} mt-0.5 w-full`} /></label>
                      <label className="text-muted">{L("New entry pass expiry", "انتهاء التصريح الجديد")}<input type="date" name="pass" className={`${field} mt-0.5 w-full`} /></label>
                      {v.status !== "ON_ROAD" && (
                        <label className="text-muted">{L("Status", "الحالة")}
                          <select name="status" defaultValue={v.status} className={`${field} mt-0.5 w-full`}>
                            <option value="AVAILABLE">{L("Available", "متاحة")}</option>
                            <option value="WORKSHOP">{L("In the workshop", "في الورشة")}</option>
                          </select>
                        </label>
                      )}
                      <Btn variant="secondary">{L("Save", "حفظ")}</Btn>
                    </ActionForm>
                  </details>
                )}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" title={L("Delivery notes", "إشعارات التسليم")}>
          <Table head={[L("Note", "الإشعار"), L("Truck", "الشاحنة"), L("From", "من"), L("To", "إلى"), L("Load", "الحمولة"), L("Left", "غادرت"), L("Status", "الحالة")]}>
            {trips.map((t) => {
              const short = t.transfers.some((x) => x.receivedQty != null && x.receivedQty < x.qty);
              const st = TRIP_STATUS[t.status === "DELIVERED" && short ? "SHORT" : t.status];
              return (
                <tr key={t.id}>
                  <Td><Link href={`/transport/${t.id}`} className="whitespace-nowrap font-mono font-medium text-brand underline">{t.number}</Link></Td>
                  <Td className="whitespace-nowrap font-mono text-xs"><bdi dir="ltr">{t.vehicle.plate}</bdi></Td>
                  <Td>{place.get(t.fromId)}</Td>
                  <Td>{place.get(t.toId)}</Td>
                  <Td className="whitespace-nowrap tabular">{fmtKg(t.weightKg, ar)}</Td>
                  <Td className="whitespace-nowrap text-xs">{fmtDateTime(t.departedAt, s.lang)}</Td>
                  <Td><Pill tone={st.tone}>{ar ? st.ar : st.en}</Pill></Td>
                </tr>
              );
            })}
          </Table>
        </Card>

        <Card className="xl:col-span-2" title={L("Plan a run", "تخطيط رحلة")}>
          <p className="mb-3 text-xs text-muted">{L("The truck's registration, its Aramco entry pass for Aramco sites, its load limit and the stock at the start are all checked before the delivery note is issued.", "تُفحص استمارة الشاحنة، وتصريح أرامكو لمواقع أرامكو، وحد الحمولة، والمخزون في نقطة الانطلاق قبل إصدار إشعار التسليم.")}</p>
          <ActionForm action={planTrip} className="grid gap-2 text-sm">
            <label className="text-xs text-muted">{L("Truck", "الشاحنة")}
              <select name="vehicleId" defaultValue={vehicles.find((v) => v.status === "AVAILABLE")?.id} className={`${field} mt-0.5 w-full`}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}, {fmtKg(v.capacityKg, ar)}{v.status !== "AVAILABLE" ? `, ${ar ? VEHICLE_STATUS[v.status]?.ar : VEHICLE_STATUS[v.status]?.en}` : ""}</option>)}</select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">{L("From", "من")}
                <select name="fromId" className={`${field} mt-0.5 w-full`}>{locations.map((l) => <option key={l.id} value={l.id}>{place.get(l.id)}</option>)}</select>
              </label>
              <label className="text-xs text-muted">{L("To", "إلى")}
                <select name="toId" defaultValue={locations.find((l) => l.kind === "SITE")?.id} className={`${field} mt-0.5 w-full`}>{locations.map((l) => <option key={l.id} value={l.id}>{place.get(l.id)}{aramco(l) ? L(" (Aramco gate)", " (بوابة أرامكو)") : ""}</option>)}</select>
              </label>
            </div>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-xs text-muted">{L("Load: item and pieces", "الحمولة: الصنف وعدد القطع")}</legend>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex gap-1.5">
                  <select name={`item${i}`} aria-label={L(`Item ${i + 1}`, `الصنف ${i + 1}`)} className={`${field} min-w-0 flex-1`} defaultValue="">
                    <option value="">{L("No item", "بلا صنف")}</option>
                    {items.map((it) => <option key={it.id} value={it.id}>{it.code}, {it.weightKg} kg</option>)}
                  </select>
                  <input name={`qty${i}`} aria-label={L(`Pieces ${i + 1}`, `القطع ${i + 1}`)} inputMode="numeric" placeholder={L("pcs", "قطع")} dir="ltr" className={`${field} w-20`} />
                </div>
              ))}
            </fieldset>
            <div><Btn>{L("Issue delivery note", "إصدار إشعار التسليم")}</Btn></div>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
