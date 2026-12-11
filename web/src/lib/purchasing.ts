// Purchasing rules, kept pure so they can be unit-tested: VAT, approval limits, receipt, three-way match.

export const VAT = 0.15;

/** Who can approve a purchase order and up to what total, VAT included. */
export const APPROVAL_LIMIT: Record<string, number> = { RGS_MANAGER: 250_000, ADMIN: Infinity };
/** Who can raise one. */
export const PO_RAISERS = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "STOREKEEPER"];
/** An invoice within this share of the received value (VAT included) matches. */
export const MATCH_TOLERANCE = 0.01;

type Line = { qty: number; unitPriceSar: number; receivedQty?: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function totals(lines: Line[]) {
  const net = r2(lines.reduce((a, l) => a + l.qty * l.unitPriceSar, 0));
  const vat = r2(net * VAT);
  return { net, vat, gross: r2(net + vat) };
}

export function receivedTotals(lines: Line[]) {
  return totals(lines.map((l) => ({ qty: l.receivedQty ?? 0, unitPriceSar: l.unitPriceSar })));
}

export type Refusal = { en: string; ar: string };

/** Why this person cannot approve this order, or null when they can. */
export function approvalRefusal(o: { status: string; requestedById: string; gross: number; supplierApproved: boolean }, user: { id: string; role: string }): Refusal | null {
  if (o.status !== "AWAITING_APPROVAL") return { en: "This order is not waiting for approval.", ar: "هذا الأمر لا ينتظر الاعتماد." };
  const limit = APPROVAL_LIMIT[user.role];
  if (limit === undefined) return { en: "Only an RGS manager or the administrator can approve orders.", ar: "يعتمد الأوامر مدير RGS أو المسؤول فقط." };
  if (o.requestedById === user.id) return { en: "You raised this order, so someone else must approve it.", ar: "أنت من أنشأ هذا الأمر، لذا يجب أن يعتمده شخص آخر." };
  if (!o.supplierApproved) return { en: "This supplier is not on the approved vendor list. Get them approved before ordering.", ar: "هذا المورد ليس في قائمة الموردين المعتمدين. اعتمده قبل الطلب." };
  if (o.gross > limit) return { en: `This order is ${sarText(o.gross)} with VAT, over your approval limit of ${sarText(limit)}. The administrator must approve it.`, ar: `قيمة هذا الأمر ${sarText(o.gross)} شاملة الضريبة، أعلى من حد اعتمادك ${sarText(limit)}. يجب أن يعتمده المسؤول.` };
  return null;
}

/** Status after a goods receipt. */
export function statusAfterReceipt(lines: { qty: number; receivedQty: number }[]) {
  if (lines.every((l) => l.receivedQty >= l.qty)) return "RECEIVED";
  return lines.some((l) => l.receivedQty > 0) ? "PART_RECEIVED" : "APPROVED";
}

/** Three-way match: order, goods received, invoice. The invoice must equal what was received, VAT included. */
export function matchInvoice(invoiceSar: number, lines: Line[]) {
  const due = receivedTotals(lines).gross;
  const diff = r2(invoiceSar - due);
  const ok = due > 0 && Math.abs(diff) <= due * MATCH_TOLERANCE;
  return { status: ok ? "MATCHED" : "MISMATCH", due, diff } as const;
}

export const sarText = (n: number) => `SAR ${Math.round(n).toLocaleString("en-US")}`;

export const PO_STATUS: Record<string, { en: string; ar: string; tone: "warn" | "info" | "good" | "neutral" | "bad" }> = {
  AWAITING_APPROVAL: { en: "Waiting for approval", ar: "بانتظار الاعتماد", tone: "warn" },
  APPROVED: { en: "Sent to supplier", ar: "أُرسل إلى المورد", tone: "info" },
  PART_RECEIVED: { en: "Part received", ar: "استُلم جزئياً", tone: "info" },
  RECEIVED: { en: "Received", ar: "استُلم", tone: "good" },
  CANCELLED: { en: "Rejected", ar: "مرفوض", tone: "neutral" },
};

export const MATCH_LABEL: Record<string, { en: string; ar: string; tone: "good" | "bad" }> = {
  MATCHED: { en: "Invoice matches, ready to pay", ar: "الفاتورة مطابقة، جاهزة للدفع", tone: "good" },
  MISMATCH: { en: "Invoice does not match", ar: "الفاتورة غير مطابقة", tone: "bad" },
};

export const SUPPLIER_CAT: Record<string, { en: string; ar: string }> = {
  MATERIALS: { en: "Scaffold material", ar: "مواد السقالات" },
  HIRE: { en: "Equipment hire", ar: "تأجير المعدات" },
  TRANSPORT: { en: "Transport", ar: "النقل" },
  PPE: { en: "Safety equipment", ar: "معدات السلامة" },
};

/** Order lines as typed in the raise form: [item or "", description, qty, unit price]. Blank rows skipped. */
export function parsePoLines(rows: [string, string, string, string][]): { row: number; itemId: string | null; description: string; qty: number; unitPriceSar: number }[] | null {
  const out: { row: number; itemId: string | null; description: string; qty: number; unitPriceSar: number }[] = [];
  for (const [row, [item, desc, q, p]] of rows.entries()) {
    if (!item && !desc.trim() && !q.trim()) continue;
    const qty = Number(q), price = Number(p.replace(/,/g, ""));
    if (!(qty > 0) || !(price > 0) || qty > 1e6 || price > 1e7) return null;
    if (!item && !desc.trim()) return null;
    out.push({ row, itemId: item || null, description: desc.trim().slice(0, 120), qty, unitPriceSar: price });
  }
  return out.length ? out : null;
}
