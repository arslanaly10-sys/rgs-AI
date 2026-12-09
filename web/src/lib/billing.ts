// Invoice view-model shared by billing, statement and Project 360: due dates, procurement-portal status, aging.
import type { Contract, Valuation } from "@prisma/client";
import { agingBucket, invoiceAmounts } from "./zatca";

export const PORTAL: Record<string, string> = { "c-arc": "SAP Ariba", "c-sdr": "SAP Ariba", "c-sbc": "Oracle iSupplier", "c-spm": "Client AP mailbox (PDF + XML)", "c-dev": "Client AP mailbox (PDF + XML)" };

export function invoiceView(v: Valuation & { contract: Contract }, now = new Date()) {
  const amt = invoiceAmounts(v.netSar);
  const issued = v.invoicedAt ?? now;
  const due = new Date(issued.getTime() + v.contract.paymentTermsDays * 86_400_000);
  const daysPastDue = Math.floor((now.getTime() - due.getTime()) / 86_400_000);
  const paid = v.status === "PAID";
  const portalStatus = paid ? "Paid" : v.queryNote ? "On hold — query raised" : v.payApprovedAt ? "Approved for payment" : "Submitted — awaiting client approval";
  const tone: "good" | "info" | "warn" | "bad" = paid ? "good" : v.queryNote ? "warn" : daysPastDue > 0 ? "bad" : v.payApprovedAt ? "info" : "warn";
  return { ...amt, issued, due, daysPastDue: paid ? 0 : daysPastDue, bucket: paid ? "PAID" : agingBucket(daysPastDue), paid, portal: PORTAL[v.contractId] ?? "Email", portalStatus, tone };
}
