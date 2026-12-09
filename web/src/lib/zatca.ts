// ZATCA (Fatoora) simplified QR: TLV-encoded seller name, VAT number, timestamp, total incl. VAT and VAT amount,
// base64 encoded. Phase 2 adds the invoice hash, ECDSA signature and public key from the cryptographic stamp —
// those come from the e-invoicing solution in production and are not simulated here.
// Seller and buyer details below are FICTIONAL demo values in the ZATCA test-number format.

export const VAT_RATE = 0.15;
export const SELLER = { name: "Resa Gulf Scaffolding Co. (demo)", nameAr: "شركة ريسا الخليج للسقالات (تجريبي)", vat: "300000000000003", cr: "2050000000", address: "Dammam 2nd Industrial City, Eastern Province" };
export const BUYER_VAT: Record<string, string> = { "c-arc": "310000000000003", "c-sdr": "311000000000003", "c-sbc": "312000000000003", "c-spm": "313000000000003", "c-dev": "314000000000003" };

function tlv(tag: number, value: string): Buffer {
  const v = Buffer.from(value, "utf8");
  if (v.length > 255) throw new Error(`TLV value too long for tag ${tag}`);
  return Buffer.concat([Buffer.from([tag, v.length]), v]);
}

export function zatcaQr(p: { seller: string; vat: string; at: Date; total: number; vatAmount: number }): string {
  return Buffer.concat([
    tlv(1, p.seller), tlv(2, p.vat), tlv(3, p.at.toISOString().replace(/\.\d{3}Z$/, "Z")), tlv(4, p.total.toFixed(2)), tlv(5, p.vatAmount.toFixed(2)),
  ]).toString("base64");
}

/** Decode for verification (what a ZATCA-compliant reader app shows). */
export function decodeZatcaQr(b64: string): Record<number, string> {
  const buf = Buffer.from(b64, "base64");
  const out: Record<number, string> = {};
  for (let i = 0; i < buf.length; ) {
    const tag = buf[i], len = buf[i + 1];
    out[tag] = buf.subarray(i + 2, i + 2 + len).toString("utf8");
    i += 2 + len;
  }
  return out;
}

export const r2 = (n: number) => Math.round(n * 100) / 100;
/** Tax invoice amounts for a certified valuation: VAT on the amount invoiced (net of retention). */
export function invoiceAmounts(netSar: number) {
  const vat = r2(netSar * VAT_RATE);
  return { taxable: r2(netSar), vat, total: r2(netSar + vat) };
}

/** Aging bucket by days past due. */
export function agingBucket(daysPastDue: number): "CURRENT" | "1-30" | "31-60" | "61-90" | "90+" {
  if (daysPastDue <= 0) return "CURRENT";
  if (daysPastDue <= 30) return "1-30";
  if (daysPastDue <= 60) return "31-60";
  if (daysPastDue <= 90) return "61-90";
  return "90+";
}
