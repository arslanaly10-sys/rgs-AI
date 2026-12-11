/* Demo fleet, delivery notes, suppliers and purchase orders. The story: one trailer's Aramco entry pass has
   lapsed and the Hiab's registration has expired, so only some trucks can go to Aramco sites; the coupler
   supplier invoiced the whole order when only part arrived; a big tube order is over the manager's limit and
   waits for the administrator; a crane hire order is to a supplier not yet on the approved list.
   All supplier names and plates are invented. */
import type { PrismaClient } from "@prisma/client";
import { WEIGHT_KG } from "./transport";

export const TRANSPORT_TABLES = ["poLine", "purchaseOrder", "trip", "vehicle", "supplier"] as const;

const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY);

export async function seedTransport(prisma: PrismaClient) {
  for (const [id, w] of Object.entries(WEIGHT_KG)) await prisma.materialItem.updateMany({ where: { id, weightKg: 0 }, data: { weightKg: w } });

  await prisma.supplier.createMany({ data: [
    { id: "sup-gst", name: "Gulf Steel Tube Trading (sample)", nameAr: "الخليج لتجارة الأنابيب الفولاذية (عينة)", category: "MATERIALS", crNumber: "2050011111", vatNumber: "300111111100003", approved: true, aramcoApproved: true, paymentDays: 60, contact: "sales@gst.example", rating: 4 },
    { id: "sup-efc", name: "Eastern Fasteners and Couplers (sample)", nameAr: "الشرقية للمثبتات والوصلات (عينة)", category: "MATERIALS", crNumber: "2050022222", vatNumber: "300222222200003", approved: true, aramcoApproved: false, paymentDays: 30, contact: "orders@efc.example", rating: 3 },
    { id: "sup-wtb", name: "Al Waha Timber Boards (sample)", nameAr: "الواحة لألواح الخشب (عينة)", category: "MATERIALS", crNumber: "2050033333", vatNumber: "300333333300003", approved: true, aramcoApproved: false, paymentDays: 45, contact: "info@wtb.example", rating: 4 },
    { id: "sup-dht", name: "Dhahran Heavy Transport (sample)", nameAr: "الظهران للنقل الثقيل (عينة)", category: "TRANSPORT", crNumber: "2050044444", vatNumber: "300444444400003", approved: true, aramcoApproved: true, paymentDays: 30, contact: "dispatch@dht.example", rating: 4 },
    { id: "sup-nss", name: "Najd Safety Supplies (sample)", nameAr: "نجد لمستلزمات السلامة (عينة)", category: "PPE", crNumber: "1010055555", vatNumber: "300555555500003", approved: true, aramcoApproved: false, paymentDays: 30, contact: "sales@nss.example", rating: 5 },
    { id: "sup-cch", name: "Coastal Crane and Hiab Hire (sample)", nameAr: "الساحل لتأجير الرافعات والهياب (عينة)", category: "HIRE", crNumber: "2050066666", vatNumber: "300666666600003", approved: false, aramcoApproved: false, paymentDays: 30, contact: "hire@cch.example", rating: 0 },
  ] });

  await prisma.vehicle.createMany({ data: [
    { id: "v-1021", plate: "RGS 1021", kind: "FLATBED", capacityKg: 7000, driver: "Imran Khan", driverAr: "عمران خان", istimaraExpiry: days(210), sitePassExpiry: days(64), tripCostSar: 650 },
    { id: "v-1022", plate: "RGS 1022", kind: "TRAILER", capacityKg: 24000, driver: "Tariq Hussain", driverAr: "طارق حسين", istimaraExpiry: days(120), sitePassExpiry: days(-3), tripCostSar: 1100 },
    { id: "v-1030", plate: "RGS 1030", kind: "HIAB", capacityKg: 8000, driver: "Bikash Thapa", driverAr: "بيكاش ثابا", istimaraExpiry: days(-5), sitePassExpiry: days(40), tripCostSar: 900, status: "WORKSHOP" },
    { id: "v-1040", plate: "RGS 1040", kind: "PICKUP", capacityKg: 1000, driver: "Jun Santos", driverAr: "جون سانتوس", istimaraExpiry: days(41), sitePassExpiry: days(9), tripCostSar: 250 },
    { id: "v-7781", plate: "DHT 7781", kind: "TRAILER", capacityKg: 26000, owned: false, supplierId: "sup-dht", driver: "Mahmoud Salem", driverAr: "محمود سالم", istimaraExpiry: days(300), sitePassExpiry: days(90), tripCostSar: 1600, status: "ON_ROAD" },
  ] });

  // Delivery notes for the transfers already in the demo; on a live database the transfers are linked by number.
  const trips = [
    { number: "DN-26-0101", vehicleId: "v-1021", fromId: "yard-dmm", toId: "loc-abq", transfer: "TRF-26-0412", status: "DELIVERED", departedAt: days(-6), deliveredAt: days(-5.9), receivedBy: "Ahmed Al-Harbi", costSar: 650, contractId: "c-arc", siteId: "abq" },
    { number: "DN-26-0102", vehicleId: "v-1022", fromId: "yard-jub", toId: "loc-jub", transfer: "TRF-26-0415", status: "DELIVERED", departedAt: days(-4), deliveredAt: days(-3.9), receivedBy: "Site storeman, Unit 12", costSar: 1100, contractId: "c-sdr", siteId: "jub" },
    { number: "DN-26-0103", vehicleId: "v-7781", fromId: "yard-dmm", toId: "loc-saf", transfer: "TRF-26-0418", status: "ON_ROAD", departedAt: days(-1), deliveredAt: null, receivedBy: "", costSar: 0, contractId: null, siteId: null },
  ];
  for (const t of trips) {
    const tr = await prisma.transfer.findUnique({ where: { number: t.transfer }, include: {} });
    const item = tr ? await prisma.materialItem.findUnique({ where: { id: tr.itemId } }) : null;
    const trip = await prisma.trip.create({ data: { number: t.number, vehicleId: t.vehicleId, fromId: t.fromId, toId: t.toId, status: t.status, weightKg: tr && item ? Math.round(tr.qty * (item.weightKg || WEIGHT_KG[item.id] || 0)) : 0, departedAt: t.departedAt, deliveredAt: t.deliveredAt, receivedBy: t.receivedBy, costSar: t.costSar, createdById: "u-store" } });
    if (tr) await prisma.transfer.update({ where: { id: tr.id }, data: { tripId: trip.id } });
    if (t.contractId && t.costSar) await prisma.costEntry.create({ data: { contractId: t.contractId, siteId: t.siteId, date: t.deliveredAt!, category: "TRANSPORT", amountSar: t.costSar, description: `Delivery ${t.number}`, descriptionAr: `توصيل ${t.number}`, source: t.number } });
  }

  type L = { itemId?: string; description: string; descriptionAr: string; qty: number; unit: string; unitPriceSar: number; receivedQty?: number };
  const pos: { number: string; supplierId: string; contractId: string | null; deliverToId: string; status: string; requestedById: string; approvedById?: string; approvedAt?: Date; neededBy: Date; createdAt: Date; note?: string; invoiceNo?: string; invoiceSar?: number; invoiceAt?: Date; matchStatus?: string; lines: L[] }[] = [
    { number: "PO-26-0031", supplierId: "sup-gst", contractId: null, deliverToId: "yard-dmm", status: "RECEIVED", requestedById: "u-store", approvedById: "u-mgr", approvedAt: days(-20), neededBy: days(-12), createdAt: days(-21), note: "Yard stock top-up", invoiceNo: "GST-INV-88412", invoiceSar: 83720, invoiceAt: days(-9), matchStatus: "MATCHED",
      lines: [{ itemId: "TB-600", description: "Steel tube 6.0 m", descriptionAr: "أنبوب فولاذي 6.0 م", qty: 400, unit: "pc", unitPriceSar: 182, receivedQty: 400 }] },
    { number: "PO-26-0032", supplierId: "sup-efc", contractId: "c-sdr", deliverToId: "loc-jub", status: "PART_RECEIVED", requestedById: "u-sup", approvedById: "u-mgr", approvedAt: days(-8), neededBy: days(-2), createdAt: days(-9), note: "Couplers for the turnaround peak", invoiceNo: "EFC-2611-204", invoiceSar: 80040, invoiceAt: days(-1), matchStatus: "MISMATCH",
      lines: [
        { itemId: "CP-DBL", description: "Double coupler", descriptionAr: "وصلة مزدوجة", qty: 2000, unit: "pc", unitPriceSar: 24, receivedQty: 1500 },
        { itemId: "CP-SWV", description: "Swivel coupler", descriptionAr: "وصلة دوارة", qty: 800, unit: "pc", unitPriceSar: 27, receivedQty: 800 },
      ] },
    { number: "PO-26-0033", supplierId: "sup-wtb", contractId: "c-arc", deliverToId: "loc-abq", status: "APPROVED", requestedById: "u-sup", approvedById: "u-mgr", approvedAt: days(-3), neededBy: days(3), createdAt: days(-4),
      lines: [{ itemId: "BD-390", description: "Scaffold board 3.9 m", descriptionAr: "لوح سقالة 3.9 م", qty: 300, unit: "pc", unitPriceSar: 88 }] },
    { number: "PO-26-0034", supplierId: "sup-nss", contractId: "c-spm", deliverToId: "loc-dmp", status: "AWAITING_APPROVAL", requestedById: "u-store", neededBy: days(6), createdAt: days(-0.4), note: "Harnesses and hard hats for the fireproofing crew",
      lines: [
        { description: "Full body harness, double lanyard", descriptionAr: "حزام أمان كامل بحبلين", qty: 60, unit: "pc", unitPriceSar: 420 },
        { description: "Hard hat with chin strap", descriptionAr: "خوذة بحزام ذقن", qty: 120, unit: "pc", unitPriceSar: 35 },
      ] },
    { number: "PO-26-0035", supplierId: "sup-gst", contractId: "c-sdr", deliverToId: "yard-jub", status: "AWAITING_APPROVAL", requestedById: "u-mgr", neededBy: days(9), createdAt: days(-1), note: "Standards for weeks 2 and 3 of the turnaround",
      lines: [{ itemId: "RB-STD-300", description: "Resablok standard 3.0 m", descriptionAr: "قائم ريسابلوك 3.0 م", qty: 1500, unit: "pc", unitPriceSar: 228 }] },
    { number: "PO-26-0036", supplierId: "sup-cch", contractId: "c-arc", deliverToId: "loc-ngh", status: "AWAITING_APPROVAL", requestedById: "u-sup", neededBy: days(4), createdAt: days(-0.2), note: "Hiab while RGS 1030 is off the road",
      lines: [{ description: "Hiab truck with operator, daily hire", descriptionAr: "شاحنة هياب مع مشغل، إيجار يومي", qty: 10, unit: "day", unitPriceSar: 1800 }] },
  ];
  for (const { lines, ...po } of pos) {
    await prisma.purchaseOrder.create({ data: { ...po, lines: { create: lines.map((l) => ({ ...l, itemId: l.itemId ?? null })) } } });
  }
  // the part of PO-26-0032 that arrived is a cost to the Sadara job
  await prisma.costEntry.create({ data: { contractId: "c-sdr", siteId: "jub", date: days(-3), category: "MATERIALS", amountSar: 1500 * 24 + 800 * 27, description: "Couplers received on PO-26-0032", descriptionAr: "وصلات مستلمة على أمر الشراء PO-26-0032", source: "PO-26-0032" } });
}
