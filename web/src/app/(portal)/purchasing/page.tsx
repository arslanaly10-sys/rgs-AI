import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { APPROVAL_LIMIT, MATCH_LABEL, PO_RAISERS, PO_STATUS, SUPPLIER_CAT, sarText, totals } from "@/lib/purchasing";
import { raisePo } from "@/app/actions/purchasing";
import { ActionForm } from "@/components/ActionForm";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, sar } from "@/components/ui";

export default async function Purchasing() {
  const s = await requireSession();
  if (isClient(s) || !PO_RAISERS.includes(s.user.role)) notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const [pos, suppliers, contracts, locations, items, users] = await Promise.all([
    prisma.purchaseOrder.findMany({ include: { lines: true, supplier: true, contract: true }, orderBy: { createdAt: "desc" } }),
    prisma.supplier.findMany({ include: { orders: { include: { lines: true } } }, orderBy: { name: "asc" } }),
    prisma.contract.findMany({ orderBy: { code: "asc" } }),
    prisma.location.findMany({ include: { site: true }, orderBy: [{ kind: "desc" }, { name: "asc" }] }),
    prisma.materialItem.findMany({ orderBy: { code: "asc" } }),
    prisma.user.findMany({ where: { orgId: "rgs" }, select: { id: true, name: true, nameAr: true } }),
  ]);
  const who = (id: string) => { const u = users.find((x) => x.id === id); return u ? (ar ? u.nameAr : u.name) : ""; };
  const place = (id: string) => { const l = locations.find((x) => x.id === id); return l ? l.site?.code ?? (ar ? l.nameAr : l.name) : id; };
  const gross = (p: (typeof pos)[number]) => totals(p.lines).gross;
  const waiting = pos.filter((p) => p.status === "AWAITING_APPROVAL");
  const open = pos.filter((p) => ["APPROVED", "PART_RECEIVED"].includes(p.status));
  const mismatched = pos.filter((p) => p.matchStatus === "MISMATCH");
  const limit = APPROVAL_LIMIT[s.user.role];
  const field = "rounded-md border border-line bg-white px-2 py-1.5 text-sm";
  const neededDefault = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={L("Purchasing", "المشتريات")} sub={L("Purchase orders from request to approval, goods received and the supplier's invoice checked against both. Goods bought for a job are charged to it.", "أوامر الشراء من الطلب إلى الاعتماد واستلام البضاعة ومطابقة فاتورة المورد بهما. ما يُشترى لعقد يُحمّل عليه.")} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={L("Waiting for approval", "بانتظار الاعتماد")} value={String(waiting.length)} sub={sarText(waiting.reduce((a, p) => a + gross(p), 0))} tone={waiting.length ? "warn" : "neutral"} />
        <Kpi label={L("Ordered, not all delivered", "مطلوبة ولم تُسلّم كلها")} value={String(open.length)} sub={sarText(open.reduce((a, p) => a + gross(p), 0))} />
        <Kpi label={L("Invoices that do not match", "فواتير غير مطابقة")} value={String(mismatched.length)} tone={mismatched.length ? "bad" : "good"} sub={L("hold payment", "أوقف الدفع")} />
        <Kpi label={L("Your approval limit", "حد اعتمادك")} value={limit === undefined ? L("None", "لا يوجد") : limit === Infinity ? L("No limit", "بلا حد") : sar(limit)} sub={L("with VAT", "شامل الضريبة")} />
      </div>

      <Card title={L("Purchase orders", "أوامر الشراء")}>
        <Table head={[L("Order", "الأمر"), L("Supplier", "المورد"), L("For", "لصالح"), L("Total with VAT", "الإجمالي مع الضريبة"), L("Needed by", "مطلوب في"), L("Raised by", "أنشأه"), L("Status", "الحالة"), L("Invoice", "الفاتورة")]}>
          {pos.map((p) => {
            const st = PO_STATUS[p.status], m = MATCH_LABEL[p.matchStatus];
            return (
              <tr key={p.id}>
                <Td><Link href={`/purchasing/${p.id}`} className="whitespace-nowrap font-mono font-medium text-brand underline">{p.number}</Link></Td>
                <Td>{ar ? p.supplier.nameAr : p.supplier.name}{!p.supplier.approved && <div><Pill tone="bad">{L("not approved", "غير معتمد")}</Pill></div>}</Td>
                <Td className="text-xs">{p.contract ? <span className="font-mono">{p.contract.code}</span> : L("Yard stock", "مخزون الساحة")}<div className="text-muted">{L("to", "إلى")} {place(p.deliverToId)}</div></Td>
                <Td className="tabular">{sar(gross(p))}</Td>
                <Td className="text-xs">{fmtDate(p.neededBy, s.lang)}</Td>
                <Td className="text-xs">{who(p.requestedById)}</Td>
                <Td><Pill tone={st.tone}>{ar ? st.ar : st.en}</Pill></Td>
                <Td>{m ? <Pill tone={m.tone}>{ar ? m.ar : m.en}</Pill> : ""}</Td>
              </tr>
            );
          })}
        </Table>
        <p className="mt-3 text-xs text-muted">{L("Orders numbered PO-4100 and up in the cost ledger were raised in Oracle before purchasing moved to the portal.", "الأوامر المرقمة PO-4100 فما فوق في سجل التكاليف أُنشئت في أوراكل قبل نقل المشتريات إلى البوابة.")}</p>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3" title={L("Suppliers", "الموردون")}>
          <Table head={[L("Supplier", "المورد"), L("Supplies", "يورّد"), L("Approved", "معتمد"), L("Pays in", "الدفع خلال"), L("Ordered", "المطلوب")]}>
            {suppliers.map((x) => (
              <tr key={x.id}>
                <Td><div className="font-medium">{ar ? x.nameAr : x.name}</div><div className="text-xs text-muted" dir="ltr">CR {x.crNumber}, VAT {x.vatNumber}</div></Td>
                <Td className="text-xs">{ar ? SUPPLIER_CAT[x.category]?.ar : SUPPLIER_CAT[x.category]?.en}</Td>
                <Td>{x.approved ? <Pill tone="good">{L("RGS approved", "معتمد لدى RGS")}</Pill> : <Pill tone="bad">{L("Not yet", "ليس بعد")}</Pill>}{x.aramcoApproved && <div className="mt-1"><Pill tone="info">{L("Aramco approved", "معتمد لدى أرامكو")}</Pill></div>}</Td>
                <Td className="text-xs tabular">{L(`${x.paymentDays} days`, `${x.paymentDays} يوماً`)}</Td>
                <Td className="tabular">{sar(x.orders.filter((o) => o.status !== "CANCELLED").reduce((a, o) => a + totals(o.lines).gross, 0))}</Td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card className="lg:col-span-2" title={L("Raise a purchase order", "إنشاء أمر شراء")}>
          <p className="mb-3 text-xs text-muted">{L(`An RGS manager approves up to ${sarText(APPROVAL_LIMIT.RGS_MANAGER)} with VAT; above that the administrator does. Nobody approves their own order, and only approved suppliers can be ordered from.`, `يعتمد مدير RGS حتى ${sarText(APPROVAL_LIMIT.RGS_MANAGER)} شاملة الضريبة، وما فوق ذلك يعتمده المسؤول. لا يعتمد أحد أمره بنفسه، ولا يُطلب إلا من موردين معتمدين.`)}</p>
          <ActionForm action={raisePo} className="grid gap-2 text-sm">
            <label className="text-xs text-muted">{L("Supplier", "المورد")}
              <select name="supplierId" className={`${field} mt-0.5 w-full`}>{suppliers.map((x) => <option key={x.id} value={x.id}>{ar ? x.nameAr : x.name}{x.approved ? "" : L(", not approved", "، غير معتمد")}</option>)}</select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">{L("For", "لصالح")}
                <select name="contractId" className={`${field} mt-0.5 w-full`}><option value="">{L("Yard stock", "مخزون الساحة")}</option>{contracts.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select>
              </label>
              <label className="text-xs text-muted">{L("Deliver to", "التسليم إلى")}
                <select name="deliverToId" className={`${field} mt-0.5 w-full`}>{locations.map((l) => <option key={l.id} value={l.id}>{place(l.id)}</option>)}</select>
              </label>
            </div>
            <label className="text-xs text-muted">{L("Needed by", "مطلوب في")}<input type="date" name="neededBy" required defaultValue={neededDefault} className={`${field} mt-0.5 w-full`} /></label>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-xs text-muted">{L("Lines: a stock item, or describe anything else", "الأسطر: صنف من المخزون، أو صِف غير ذلك")}</legend>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="grid grid-cols-[1fr_4rem_4rem] gap-1.5">
                  <select name={`item${i}`} defaultValue="" aria-label={L(`Item ${i + 1}`, `الصنف ${i + 1}`)} className={field}>
                    <option value="">{L("Not a stock item", "ليس صنف مخزون")}</option>
                    {items.map((it) => <option key={it.id} value={it.id}>{it.code}</option>)}
                  </select>
                  <input name={`qty${i}`} inputMode="decimal" dir="ltr" placeholder={L("qty", "كمية")} aria-label={L(`Quantity ${i + 1}`, `الكمية ${i + 1}`)} className={field} />
                  <input name={`price${i}`} inputMode="decimal" dir="ltr" placeholder={L("SAR each", "ريال للوحدة")} aria-label={L(`Unit price ${i + 1}`, `سعر الوحدة ${i + 1}`)} className={field} />
                  {i < 2 && <>
                    <input name={`desc${i}`} maxLength={120} placeholder={L("Description, if not a stock item", "الوصف، إن لم يكن صنف مخزون")} aria-label={L(`Description ${i + 1}`, `الوصف ${i + 1}`)} className={`${field} col-span-2`} />
                    <select name={`unit${i}`} aria-label={L(`Unit ${i + 1}`, `الوحدة ${i + 1}`)} className={field}><option value="pc">{L("pc", "قطعة")}</option><option value="day">{L("day", "يوم")}</option><option value="lot">{L("lot", "دفعة")}</option></select>
                  </>}
                </div>
              ))}
            </fieldset>
            <label className="text-xs text-muted">{L("Note for the approver (optional)", "ملاحظة للمعتمد (اختياري)")}<input name="note" maxLength={200} className={`${field} mt-0.5 w-full`} /></label>
            <div><Btn>{L("Send for approval", "إرسال للاعتماد")}</Btn></div>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
