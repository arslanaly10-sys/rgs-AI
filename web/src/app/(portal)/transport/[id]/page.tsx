import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { fmtKg, TRIP_STATUS, VEHICLE_KIND } from "@/lib/transport";
import { receiveTrip } from "@/app/actions/transport";
import { ActionForm } from "@/components/ActionForm";
import { PrintButton } from "@/app/tag/[id]/PrintButton";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDateTime, sar } from "@/components/ui";

export default async function DeliveryNote({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"].includes(s.user.role)) notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const t = await prisma.trip.findUnique({ where: { id }, include: { vehicle: { include: { supplier: true } }, transfers: { orderBy: { number: "asc" } } } });
  if (!t) notFound();
  const [locs, items, by] = await Promise.all([
    prisma.location.findMany({ where: { id: { in: [t.fromId, t.toId] } }, include: { site: true } }),
    prisma.materialItem.findMany({ where: { id: { in: t.transfers.map((x) => x.itemId) } } }),
    prisma.user.findUnique({ where: { id: t.createdById } }),
  ]);
  const place = (lid: string) => { const l = locs.find((x) => x.id === lid); return l ? `${ar ? l.nameAr : l.name}${l.site ? ` (${l.site.code})` : ""}` : lid; };
  const item = (iid: string) => items.find((x) => x.id === iid);
  const short = t.transfers.reduce((a, x) => a + (x.receivedQty != null ? Math.max(0, x.qty - x.receivedQty) : 0), 0);
  const st = TRIP_STATUS[t.status === "DELIVERED" && short ? "SHORT" : t.status];
  const pct = Math.round((t.weightKg / t.vehicle.capacityKg) * 100);
  const field = "rounded-md border border-line bg-white px-2 py-1 text-sm";

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={`${L("Delivery note", "إشعار تسليم")} ${t.number}`} sub={`${place(t.fromId)} ${L("to", "إلى")} ${place(t.toId)}`}
        actions={<><PrintButton className="" label={L("Print", "طباعة")} /><Btn href="/transport" variant="secondary">{L("Back", "رجوع")}</Btn></>} />
      <Card>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted">{L("Status", "الحالة")}</dt><dd><Pill tone={st.tone}>{ar ? st.ar : st.en}</Pill></dd></div>
          <div><dt className="text-xs text-muted">{L("Truck", "الشاحنة")}</dt><dd><bdi dir="ltr" className="font-mono">{t.vehicle.plate}</bdi>, {ar ? VEHICLE_KIND[t.vehicle.kind]?.ar : VEHICLE_KIND[t.vehicle.kind]?.en}</dd></div>
          <div><dt className="text-xs text-muted">{L("Driver", "السائق")}</dt><dd>{ar ? t.vehicle.driverAr : t.vehicle.driver}{t.vehicle.owned ? "" : L(`, ${t.vehicle.supplier?.name ?? ""}`, `، ${t.vehicle.supplier?.nameAr ?? ""}`)}</dd></div>
          <div><dt className="text-xs text-muted">{L("Left", "غادرت")}</dt><dd>{fmtDateTime(t.departedAt, s.lang)}</dd></div>
          <div><dt className="text-xs text-muted">{L("Load", "الحمولة")}</dt><dd>{fmtKg(t.weightKg, ar)} {L(`of ${fmtKg(t.vehicle.capacityKg, ar)} (${pct}%)`, `من ${fmtKg(t.vehicle.capacityKg, ar)} (${pct}%)`)}</dd></div>
          <div><dt className="text-xs text-muted">{L("Issued by", "أصدره")}</dt><dd>{(ar ? by?.nameAr : by?.name) ?? ""}</dd></div>
          {t.status === "DELIVERED" && <>
            <div><dt className="text-xs text-muted">{L("Delivered", "سُلّمت")}</dt><dd>{fmtDateTime(t.deliveredAt, s.lang)}</dd></div>
            <div><dt className="text-xs text-muted">{L("Received by", "استلمها")}</dt><dd>{t.receivedBy}</dd></div>
            <div><dt className="text-xs text-muted">{L("Charged to the job", "حُمّلت على العقد")}</dt><dd>{sar(t.costSar)}</dd></div>
          </>}
        </dl>
      </Card>

      <Card className="mt-4" title={L("Items", "الأصناف")}>
        <ActionForm action={receiveTrip}>
          <input type="hidden" name="tripId" value={t.id} />
          <Table head={[L("Transfer", "النقل"), L("Item", "الصنف"), L("Sent", "المرسل"), L("Weight", "الوزن"), L("Received", "المستلم")]}>
            {t.transfers.map((x) => {
              const it = item(x.itemId);
              return (
                <tr key={x.id}>
                  <Td className="font-mono text-xs">{x.number}</Td>
                  <Td><div>{ar ? it?.nameAr : it?.name}</div><div className="font-mono text-xs text-muted">{it?.code}</div></Td>
                  <Td className="tabular">{x.qty}</Td>
                  <Td className="tabular">{fmtKg(x.qty * (it?.weightKg ?? 0), ar)}</Td>
                  <Td className="tabular">{t.status === "ON_ROAD"
                    ? <input name={`recv_${x.id}`} defaultValue={x.qty} inputMode="numeric" dir="ltr" aria-label={L(`Received ${it?.code ?? ""}`, `المستلم ${it?.code ?? ""}`)} className={`${field} w-24`} />
                    : <span className={x.receivedQty != null && x.receivedQty < x.qty ? "font-semibold text-red-700" : ""}>{x.receivedQty ?? ""}{x.receivedQty != null && x.receivedQty < x.qty ? L(`, ${x.qty - x.receivedQty} short`, `، ناقص ${x.qty - x.receivedQty}`) : ""}</span>}</Td>
                </tr>
              );
            })}
          </Table>
          {t.status === "ON_ROAD" && (
            <div className="no-print mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
              <label className="text-xs text-muted">{L("Received by", "استلمها")}
                <input name="receivedBy" required maxLength={80} defaultValue={ar ? s.user.nameAr ?? s.user.name : s.user.name} className={`${field} mt-0.5 block w-56`} />
              </label>
              <Btn>{L("Confirm receipt", "تأكيد الاستلام")}</Btn>
              <p className="w-full text-xs text-muted">{L("Count what came off the truck. Anything short is reported to the manager, and the run is charged to the job.", "عُدّ ما نزل من الشاحنة. يُبلّغ المدير بأي نقص، وتُحمّل الرحلة على العقد.")}</p>
            </div>
          )}
        </ActionForm>
      </Card>
      <p className="mt-6 hidden text-sm print:block">{L("Driver signature", "توقيع السائق")} ______________ &nbsp; {L("Receiver signature", "توقيع المستلم")} ______________</p>
    </div>
  );
}
