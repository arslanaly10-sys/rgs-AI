import Link from "next/link";
import { redirect } from "next/navigation";
import { RefreshCw, Truck } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { createTransfer, receiveTransfer, recordCount, runErpSync, resolveConflict } from "@/app/actions/materials";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime, sar } from "@/components/ui";
import { none } from "@/lib/i18n";

export default async function Materials({ searchParams }: { searchParams: Promise<{ loc?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  if (isClient(s)) redirect("/");
  const ar = s.lang === "ar";
  const canAct = ["STOREKEEPER", "RGS_MANAGER", "ADMIN", "SUPERVISOR"].includes(s.user.role);
  const siteIds = await visibleSiteIds(s);
  const locations = await prisma.location.findMany({ where: { OR: [{ kind: "YARD" }, { siteId: { in: siteIds } }] }, include: { stock: { include: { item: true } }, site: true }, orderBy: [{ kind: "desc" }, { name: "asc" }] });
  const items = await prisma.materialItem.findMany({ orderBy: { code: "asc" } });
  const locName = new Map(locations.map((l) => [l.id, l.site?.code ?? (ar ? l.nameAr : l.name)]));
  const itemName = new Map(items.map((i) => [i.id, i]));
  const transfers = await prisma.transfer.findMany({ orderBy: { dispatchAt: "desc" } });
  const syncs = await prisma.erpSync.findMany({ orderBy: { at: "desc" }, take: 10 });

  const lossOf = (l: (typeof locations)[number]) => l.stock.reduce((a, st) => a + (st.countedQty != null ? Math.max(0, st.expectedQty - st.countedQty) * st.item.unitCostSar : 0), 0);
  const valueOf = (l: (typeof locations)[number]) => l.stock.reduce((a, st) => a + (st.countedQty ?? st.expectedQty) * st.item.unitCostSar, 0);
  const totalLoss = locations.reduce((a, l) => a + lossOf(l), 0);
  const totalValue = locations.reduce((a, l) => a + valueOf(l), 0);
  const sel = locations.find((l) => l.id === sp.loc) ?? [...locations].sort((a, b) => lossOf(b) - lossOf(a))[0];
  const conflicts = syncs.filter((x) => x.status === "CONFLICT");

  return (
    <>
      <PageHeader title={ar ? "المواد" : "Materials"} sub={ar ? "المخزون حسب الموقع والساحة، النقل، الفقد بالريال، والمزامنة مع أوراكل" : "Stock by site and yard, transfers, loss in SAR and Oracle ERP sync"}
        actions={canAct ? <form action={runErpSync}><Btn variant="secondary"><RefreshCw className="h-4 w-4" />{ar ? "مزامنة أوراكل (محاكاة)" : "Sync Oracle ERP (simulated)"}</Btn></form> : undefined} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={ar ? "قيمة المخزون" : "Stock value"} value={sar(totalValue)} />
        <Kpi label={ar ? "الفقد المحدد" : "Identified loss"} value={sar(totalLoss)} tone={totalLoss > 20000 ? "bad" : "warn"} sub={ar ? "المتوقع − المعدود × تكلفة الوحدة" : "(expected − counted) × unit cost"} />
        <Kpi label={ar ? "نقل قيد التنفيذ" : "Transfers in transit"} value={String(transfers.filter((t) => t.status !== "RECEIVED").length)} />
        <Kpi label={ar ? "تعارضات ERP" : "ERP conflicts"} value={String(conflicts.length)} tone={conflicts.length ? "bad" : "good"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={ar ? "المواقع والساحات" : "Locations"}>
          <ul className="divide-y divide-line text-sm">
            {locations.map((l) => {
              const loss = lossOf(l);
              return (
                <li key={l.id}>
                  <Link href={`/materials?loc=${l.id}`} className={`flex items-center justify-between gap-2 px-2 py-2 hover:bg-surface ${sel?.id === l.id ? "bg-surface font-semibold" : ""}`}>
                    <span>{l.site?.code ?? (ar ? l.nameAr : l.name)} <span className="text-xs font-normal text-muted">{l.kind === "YARD" ? (ar ? "ساحة" : "yard") : ""}</span></span>
                    {loss > 0 ? <Pill tone={loss > 20000 ? "bad" : "warn"}>{sar(loss)}</Pill> : <Pill tone="good">{ar ? "لا فقد" : "no loss"}</Pill>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="lg:col-span-2" title={`${ar ? "المخزون:" : "Stock:"} ${sel ? locName.get(sel.id) : ""}`}>
          <Table head={[ar ? "الصنف" : "Item", ar ? "النظام" : "System", ar ? "المتوقع" : "Expected", ar ? "المعدود" : "Counted", ar ? "الفرق" : "Variance", ar ? "الفقد" : "Loss", ""]}>
            {sel?.stock.sort((a, b) => a.item.code.localeCompare(b.item.code)).map((st) => {
              const v = st.countedQty != null ? st.countedQty - st.expectedQty : null;
              return (
                <tr key={st.id}>
                  <Td><div className="font-medium">{ar ? st.item.nameAr : st.item.name}</div><div className="font-mono text-xs text-muted">{st.item.code}</div></Td>
                  <Td className="text-xs">{st.item.system.replace("_", " ")}</Td>
                  <Td className="tabular">{st.expectedQty}</Td>
                  <Td className="tabular">{st.countedQty ?? none(s.lang)}{st.countedAt && <div className="text-xs text-muted">{fmtDate(st.countedAt, s.lang)}</div>}</Td>
                  <Td className={`tabular ${v && v < 0 ? "text-red-700" : ""}`}>{v == null ? none(s.lang) : v}</Td>
                  <Td className="tabular">{v && v < 0 ? sar(-v * st.item.unitCostSar) : none(s.lang)}</Td>
                  <Td>{canAct && <form action={recordCount.bind(null, st.id)} className="flex gap-1"><input name="counted" type="number" min={0} required placeholder={ar ? "عدّ" : "count"} className="w-20 rounded border border-line px-1.5 py-1 text-xs" /><Btn variant="ghost">{ar ? "حفظ" : "Save"}</Btn></form>}</Td>
                </tr>
              );
            })}
          </Table>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={ar ? "النقل" : "Transfers"}>
          {canAct && (
            <form action={createTransfer} className="mb-3 flex flex-wrap items-end gap-2 rounded-md bg-surface p-2 text-sm">
              <Truck className="mb-1.5 h-4 w-4 text-muted" />
              <select name="itemId" className="rounded border border-line px-2 py-1">{items.map((i) => <option key={i.id} value={i.id}>{i.code}: {ar ? i.nameAr : i.name}</option>)}</select>
              <select name="fromId" className="rounded border border-line px-2 py-1">{locations.map((l) => <option key={l.id} value={l.id}>{ar ? "من " : "from "}{locName.get(l.id)}</option>)}</select>
              <select name="toId" defaultValue={locations[2]?.id} className="rounded border border-line px-2 py-1">{locations.map((l) => <option key={l.id} value={l.id}>{ar ? "إلى " : "to "}{locName.get(l.id)}</option>)}</select>
              <input name="qty" type="number" min={1} required placeholder={ar ? "الكمية" : "qty"} className="w-20 rounded border border-line px-2 py-1" />
              <Btn>{ar ? "إرسال" : "Dispatch"}</Btn>
            </form>
          )}
          <Table head={["#", ar ? "الصنف" : "Item", ar ? "من ← إلى" : "From → to", ar ? "الكمية" : "Qty", ar ? "الحالة" : "Status", ""]}>
            {transfers.map((t) => (
              <tr key={t.id}>
                <Td className="font-mono text-xs">{t.number}<div className="font-sans text-muted">{fmtDateTime(t.dispatchAt, s.lang)}</div></Td>
                <Td>{itemName.get(t.itemId)?.code}</Td>
                <Td className="whitespace-nowrap">{locName.get(t.fromId) ?? t.fromId} → {locName.get(t.toId) ?? t.toId}</Td>
                <Td className="tabular">{t.qty}{t.receivedQty != null && t.receivedQty < t.qty && <div className="text-xs text-red-700">{ar ? "استلم" : "recv"} {t.receivedQty} ({sar((t.qty - t.receivedQty) * (itemName.get(t.itemId)?.unitCostSar ?? 0))})</div>}</Td>
                <Td><Pill tone={t.status === "RECEIVED" ? "good" : "info"}>{t.status}</Pill></Td>
                <Td>{canAct && t.status !== "RECEIVED" && <form action={receiveTransfer.bind(null, t.id)} className="flex gap-1"><input name="received" type="number" defaultValue={t.qty} className="w-20 rounded border border-line px-1.5 py-1 text-xs" /><Btn variant="secondary">{ar ? "استلام" : "Receive"}</Btn></form>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title={ar ? "مزامنة Oracle ERP (محاكاة)" : "Oracle ERP sync (simulated)"}>
          <ul className="space-y-2 text-xs">
            {syncs.map((x) => (
              <li key={x.id} className={`rounded-md border p-2 ${x.status === "CONFLICT" ? "border-red-200 bg-red-50/60" : "border-line"}`}>
                <div className="flex items-center justify-between"><span className="font-medium">{x.direction === "OUTBOUND" ? "→ ERP" : "← ERP"}, {x.entity}</span><Pill tone={x.status === "OK" ? "good" : "bad"}>{x.status}</Pill></div>
                <div className="text-muted">{x.records} {ar ? "سجل" : "records"}, {fmtDateTime(x.at, s.lang)}</div>
                {x.message && <div className="mt-1">{x.message}</div>}
                {x.status === "CONFLICT" && canAct && (
                  <div className="mt-2 flex gap-1">
                    <form action={resolveConflict.bind(null, x.id, "PORTAL")}><Btn variant="secondary">{ar ? "اعتماد عدّ البوابة" : "Keep portal count"}</Btn></form>
                    <form action={resolveConflict.bind(null, x.id, "ERP")}><Btn variant="ghost">{ar ? "اعتماد ERP" : "Keep ERP"}</Btn></form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
