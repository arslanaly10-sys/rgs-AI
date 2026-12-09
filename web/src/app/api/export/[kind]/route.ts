import { prisma } from "@/lib/db";
import { getSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import type { ValLine } from "@/lib/commercial";
import { MATRIX_CERTS, TRADE_REQ, holds } from "@/lib/training";

const esc = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const csv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");

export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const { kind } = await params;
  const url = new URL(req.url);
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  let rows: unknown[][] = [];
  const role = s.user.role;

  if (kind === "valuations") {
    if (!client && !["ADMIN", "RGS_MANAGER"].includes(role)) return new Response("Forbidden", { status: 403 });
    const vals = await prisma.valuation.findMany({ where: { contractId: url.searchParams.get("c") ?? undefined, ...(client ? { contract: { clientId: s.user.orgId } } : {}) }, include: { contract: true }, orderBy: { periodStart: "asc" } });
    rows = [["valuation", "contract", "period_start", "status", "line_code", "description", "service", "qty", "unit", "rate_sar", "amount_sar", "gross_sar", "retention_sar", "net_sar", "invoice_no"]];
    for (const v of vals) for (const l of v.lines as ValLine[]) rows.push([v.number, v.contract.code, v.periodStart, v.status, l.code, l.description, l.service, l.qty, l.unit, l.rate, l.amount, v.grossSar, v.retentionSar, v.netSar, v.invoiceNo ?? ""]);
  } else if (kind === "wps") {
    // Wage Protection System style file from approved hours (demo layout, not the official bank/Mudad template)
    if (!["ADMIN", "HR", "RGS_MANAGER"].includes(role)) return new Response("Forbidden", { status: 403 });
    const from = new Date(Date.now() - 30 * 86_400_000);
    const ws = await prisma.worker.findMany({ include: { timeEntries: { where: { status: "APPROVED", date: { gte: from } } } }, orderBy: { empNo: "asc" } });
    rows = [["employee_no", "name", "id_number", "nationality", "basic_salary_sar", "approved_hours_30d", "overtime_hours", "overtime_pay_sar", "gosi_employee_sar", "net_pay_sar"]];
    for (const w of ws) {
      const hrs = w.timeEntries.reduce((a, t) => a + t.hours, 0);
      const ot = Math.max(0, w.timeEntries.reduce((a, t) => a + Math.max(0, t.hours - 8), 0));
      const hourly = w.basicSalarySar / 240;
      const otPay = Math.round(ot * hourly * 1.5 * 100) / 100; // Saudi Labour Law: overtime at basic hourly + 50 %
      const gosi = w.saudi ? Math.round(w.basicSalarySar * 0.0975 * 100) / 100 : 0;
      rows.push([w.empNo, w.name, s.tier === "RESTRICTED" ? w.iqamaNo : "•••••" + w.iqamaNo.slice(-4), w.nationality, w.basicSalarySar, hrs, ot, otPay, gosi, Math.round((w.basicSalarySar + otPay - gosi) * 100) / 100]);
    }
  } else if (kind === "access") {
    const ev = await prisma.accessEvent.findMany({ where: { zone: { siteId: { in: siteIds } } }, include: { zone: true, worker: true }, orderBy: { at: "desc" }, take: 2000 });
    rows = [["time", "zone", "direction", "result", "credential", "worker", "reasons"]];
    for (const e of ev) rows.push([e.at, e.zone.code, e.direction, e.result, e.credential, client ? (e.worker ? e.worker.empNo : "unknown") : e.worker?.name ?? "unknown card", e.reasons.join("; ")]);
  } else if (kind === "incidents") {
    const inc = await prisma.incident.findMany({ where: { siteId: { in: siteIds } }, include: { site: true, actions: true }, orderBy: { at: "desc" } });
    rows = [["number", "site", "date", "kind", "severity", "title", "status", "root_cause", "open_actions"]];
    for (const i of inc) rows.push([i.number, i.site.code, i.at, i.kind, i.severity, i.title, i.status, i.rootCause ?? "", i.actions.filter((a) => a.status === "OPEN").length]);
  } else if (kind === "training") {
    if (client) return new Response("Forbidden", { status: 403 });
    const ws = await prisma.worker.findMany({ include: { certifications: true }, orderBy: { empNo: "asc" } });
    rows = [["employee_no", "name", "trade", ...MATRIX_CERTS]];
    for (const w of ws) rows.push([w.empNo, w.name, w.trade, ...MATRIX_CERTS.map((c) => (holds(w.certifications, c) ? "valid" : (TRADE_REQ[w.trade] ?? []).includes(c) ? "GAP" : ""))]);
  } else return new Response("Unknown export", { status: 404 });

  await audit(s, "EXPORT_CSV", "Export", kind, { rows: rows.length - 1 });
  return new Response(csv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="rgs-${kind}-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
