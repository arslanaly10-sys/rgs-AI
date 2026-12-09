import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Card, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { slaLeft, triage, CATEGORY_LABEL } from "@/lib/support";
import { none } from "@/lib/i18n";

type Row = { key: string; source: string; ref: string; title: string; client: string; site: string; at: Date; hoursLeft: number | null; owner: string; agent: string; href: string; priority: string };

export default async function Intake() {
  const s = await requireSession();
  if (isClient(s)) redirect("/support");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const now = Date.now();
  const [reqs, tickets, instr, queries, chats, orgs] = await Promise.all([
    prisma.clientRequest.findMany({ where: { status: "OPEN" }, include: { site: true, org: true } }),
    prisma.supportTicket.findMany({ where: { status: { in: ["NEW", "TRIAGED", "IN_PROGRESS"] } } }),
    prisma.instruction.findMany({ where: { status: "ISSUED" }, include: { site: { include: { contract: { include: { client: true } } } } } }),
    prisma.valuation.findMany({ where: { queryNote: { not: null } }, include: { contract: { include: { client: true } } } }),
    prisma.channelMessage.findMany({ where: { direction: "IN", at: { gte: new Date(now - 48 * 3_600_000) } }, orderBy: { at: "desc" }, take: 12 }),
    prisma.organization.findMany({ select: { id: true, name: true } }),
  ]);
  const sites = Object.fromEntries((await prisma.site.findMany({ select: { id: true, code: true } })).map((x) => [x.id, x.code]));
  const org = Object.fromEntries(orgs.map((o) => [o.id, o.name]));
  const h = (d: Date, sla: number) => Math.round(((d.getTime() + sla * 3_600_000 - now) / 3_600_000) * 10) / 10;
  const rows: Row[] = [
    ...tickets.map((t) => ({ key: t.id, source: "Ticket", ref: t.number, title: t.subject, client: org[t.orgId] ?? t.orgId, site: t.siteId ? sites[t.siteId] : none(s.lang), at: t.createdAt, hoursLeft: slaLeft(t), owner: t.assignee, agent: t.status === "TRIAGED" ? `Concierge: ${t.priority} ${CATEGORY_LABEL[t.category][0].toLowerCase()}` : "", href: `/support/${t.id}`, priority: t.priority })),
    ...reqs.map((r) => { const t = triage(r.description); return { key: r.id, source: "Request", ref: r.number, title: r.description, client: r.org.name, site: r.site.code, at: r.createdAt, hoursLeft: h(r.createdAt, r.slaHours), owner: "Sameer Khan (Project manager)", agent: `Quote drafted from contract rates, ${t.priority}`, href: "/requests", priority: r.kind === "SAFETY_OBSERVATION" ? "P1" : t.priority }; }),
    ...instr.map((i) => ({ key: i.id, source: "Instruction", ref: i.number, title: i.title, client: i.site.contract.client.name, site: i.site.code, at: i.issuedAt, hoursLeft: h(i.issuedAt, 24), owner: "Sameer Khan (Project manager)", agent: i.costImpact ? "Cost impact flagged: VO draft suggested" : "", href: "/instructions", priority: "P2" })),
    ...queries.map((v) => ({ key: v.id, source: "Invoice query", ref: v.invoiceNo ?? v.number, title: v.queryNote ?? "", client: v.contract.client.name, site: none(s.lang), at: v.queryAt ?? new Date(), hoursLeft: h(v.queryAt ?? new Date(), 48), owner: "Tariq Mahmood (Quantity surveyor)", agent: "Payment reminders paused", href: `/billing/${v.id}`, priority: "P3" })),
  ].sort((a, b) => (a.priority === b.priority ? (a.hoursLeft ?? 1e9) - (b.hoursLeft ?? 1e9) : a.priority.localeCompare(b.priority)));
  const breached = rows.filter((r) => (r.hoursLeft ?? 0) < 0);
  const SRC: Record<string, "info" | "ai" | "warn" | "neutral"> = { Ticket: "info", Request: "ai", Instruction: "warn", "Invoice query": "neutral" };
  return (
    <div className="space-y-6">
      <PageHeader title={L("Intake & triage", "الاستقبال والفرز")} sub={L("Everything clients have asked RGS for, from every channel, in one queue sorted by priority and time to target. Agents have already triaged, drafted or routed each item; a person owns every line.", "كل ما طلبه العملاء من كل القنوات في قائمة واحدة مرتبة بالأولوية والوقت المتبقي. فرزها الوكلاء مسبقاً ولكل بند مسؤول.")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("In the queue", "في القائمة")} value={String(rows.length)} />
        <Kpi label={L("Past target", "تجاوزت الهدف")} value={String(breached.length)} tone={breached.length ? "bad" : "good"} />
        <Kpi label={L("P1 / P2", "P1 / P2")} value={String(rows.filter((r) => r.priority <= "P2").length)} tone="warn" />
        <Kpi label={L("Pre-handled by agents", "عالجها الوكلاء مسبقاً")} value={`${rows.filter((r) => r.agent).length}`} />
        <Kpi label={L("Messages in (48 h)", "رسائل واردة (48 س)")} value={String(chats.length)} href="/channels" />
      </div>
      <Card title={L("Queue", "القائمة")}>
        <Table head={[L("Priority", "الأولوية"), L("Item", "البند"), L("Client, site", "العميل, الموقع"), L("Agent did", "ما فعله الوكيل"), L("Owner", "المسؤول"), L("Target", "الهدف")]}>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line">
              <Td><Pill tone={r.priority === "P1" ? "bad" : r.priority === "P2" ? "warn" : "neutral"}>{r.priority}</Pill></Td>
              <Td><Link href={r.href} className="font-medium text-brand">{r.title.slice(0, 110)}</Link><div className="text-xs text-muted"><Pill tone={SRC[r.source]}>{r.source}</Pill> <span className="font-mono">{r.ref}</span>, {fmtDateTime(r.at, s.lang)}</div></Td>
              <Td className="text-xs">{r.client}<div className="text-muted">{r.site}</div></Td>
              <Td className="text-xs text-violet-700">{r.agent || none(s.lang)}</Td>
              <Td className="text-xs">{r.owner.split(" (")[0]}</Td>
              <Td className={`text-xs tabular-nums ${(r.hoursLeft ?? 0) < 0 ? "font-semibold text-tred" : ""}`}>{r.hoursLeft === null ? none(s.lang) : r.hoursLeft >= 0 ? `${r.hoursLeft} h` : `${-r.hoursLeft} h ${L("over", "تأخير")}`}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title={L("Latest inbound messages", "آخر الرسائل الواردة")} actions={<Link href="/channels" className="text-sm text-brand">{L("All channels", "كل القنوات")}</Link>}>
        <ul className="divide-y divide-line text-sm">{chats.map((c) => <li key={c.id} className="py-1.5"><Pill>{c.channel}</Pill> <b>{c.threadName}</b>: <bdi>{c.text.slice(0, 140)}</bdi> <span className="text-xs text-muted">{fmtDateTime(c.at, s.lang)}{c.actionId ? `, ${L("handled by agent", "عالجه الوكيل")}` : ""}</span></li>)}</ul>
      </Card>
    </div>
  );
}
