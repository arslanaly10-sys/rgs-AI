import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Card, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { aiAvailable, MODEL } from "@/lib/ai";
import { AGENTS } from "@/lib/agents";

type Sys = { name: string; group: string; purpose: string; direction: string; mode: "SIMULATED" | "LIVE" | "READY"; agents: string[]; data: string };
const SYSTEMS: Sys[] = [
  { name: "Oracle ERP (Fusion)", group: "RGS back office", purpose: "Items, stock, transfers, timesheets, AR invoices and receipts", direction: "Both ways · every 30 min", mode: "SIMULATED", agents: ["erp-sync", "zatca-invoicer"], data: "Commercial" },
  { name: "ZATCA Fatoora (phase 2)", group: "Government", purpose: "E-invoice clearance, cryptographic stamp and QR", direction: "Out · per invoice", mode: "SIMULATED", agents: ["zatca-invoicer"], data: "Commercial" },
  { name: "SAP Ariba", group: "Client procurement", purpose: "POs, service entry sheets, invoice status (Aramco, Sadara)", direction: "Both ways · webhook", mode: "SIMULATED", agents: ["erp-sync", "payment-chaser"], data: "Commercial" },
  { name: "Oracle iSupplier", group: "Client procurement", purpose: "PO flip, invoice submission and payment status (SABIC)", direction: "Both ways · hourly", mode: "SIMULATED", agents: ["erp-sync", "payment-chaser"], data: "Commercial" },
  { name: "Microsoft 365 / Teams", group: "Collaboration", purpose: "SSO, Teams channels per project, email, calendar for witness points", direction: "Both ways · Graph API", mode: "SIMULATED", agents: ["concierge", "client-briefing", "itp-scheduler"], data: "Commercial" },
  { name: "WhatsApp Business", group: "Collaboration", purpose: "Site chat with clients and supervisors; photos into the photo inspector", direction: "Both ways · Cloud API", mode: "SIMULATED", agents: ["concierge", "photo-inspector"], data: "Commercial" },
  { name: "Qiwa · Muqeem · GOSI · Mudad (WPS)", group: "Government", purpose: "Work permits, iqama expiry, social insurance and wage protection checks", direction: "In · daily", mode: "SIMULATED", agents: ["gate-agent"], data: "Personal (local only)" },
  { name: "RFID / QR readers and gate terminals", group: "Field", purpose: "Tag reads, gate access and muster at restricted sites", direction: "In · real time (offline buffer)", mode: "SIMULATED", agents: ["tag-reader", "gate-agent"], data: "Restricted (local only)" },
  { name: "Weather (wind) feed", group: "Field", purpose: "Wind stop-work for scaffolds and gondolas", direction: "In · 10 min", mode: "SIMULATED", agents: ["scaffold-inspector"], data: "Public" },
];

export default async function Integrations() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) redirect("/");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const ai = aiAvailable();
  const syncs = await prisma.erpSync.findMany({ orderBy: { at: "desc" }, take: 8 });
  const agents = await prisma.agent.findMany().catch(() => []);
  const enabled = agents.filter((a) => a.enabled).length;
  const all = [{ name: "Claude (Anthropic API)", group: "AI", purpose: "Vision for photo checks, drafting NCRs, briefings, chat answers — commercial tier only", direction: "Out · per request", mode: (ai ? "LIVE" : "READY") as Sys["mode"], agents: ["photo-inspector", "ncr-drafter", "client-briefing", "concierge"], data: "Commercial (PII → on-prem route, simulated)" }, ...SYSTEMS];
  const MODE = { LIVE: ["good", L("Live", "مباشر")], READY: ["warn", L("Ready — add key", "جاهز — أضف المفتاح")], SIMULATED: ["info", L("Simulated in demo", "محاكاة في العرض")] } as const;
  return (
    <div className="space-y-6">
      <PageHeader title={L("Integrations & AI agents", "التكاملات ووكلاء الذكاء")} sub={L("Every system the portal talks to, which agents use it, what data crosses and how often. In this demo the connections are simulated with realistic payloads; each has a named production connector.", "كل نظام تتصل به البوابة والوكلاء الذين يستخدمونه ونوع البيانات وتكرارها. الاتصالات في العرض محاكاة.")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Connected systems", "أنظمة متصلة")} value={String(all.length)} />
        <Kpi label={L("Agents enabled", "وكلاء مفعّلون")} value={`${enabled} / ${agents.length || AGENTS.length}`} href="/agents" />
        <Kpi label={L("Live AI", "الذكاء المباشر")} value={ai ? L("On", "مفعّل") : L("Scripted fallback", "بديل مبرمج")} sub={ai ? MODEL : L("set ANTHROPIC_API_KEY on the server", "اضبط ANTHROPIC_API_KEY على الخادم")} tone={ai ? "good" : "warn"} />
        <Kpi label={L("Sync conflicts", "تعارضات المزامنة")} value={String(syncs.filter((x) => x.status !== "OK").length)} tone={syncs.some((x) => x.status !== "OK") ? "warn" : "good"} href="/materials" />
      </div>
      <Card>
        <Table head={[L("System", "النظام"), L("Used for", "الاستخدام"), L("Direction", "الاتجاه"), L("Data class", "تصنيف البيانات"), L("Agents", "الوكلاء"), L("Status", "الحالة")]}>
          {all.map((x) => (
            <tr key={x.name} className="border-t border-line">
              <Td><div className="font-medium">{x.name}</div><div className="text-xs text-slate-500">{x.group}</div></Td>
              <Td className="text-sm">{x.purpose}</Td>
              <Td className="text-xs">{x.direction}</Td>
              <Td><Pill tone={x.data.includes("local") ? "restricted" : "neutral"}>{x.data}</Pill></Td>
              <Td className="text-xs">{x.agents.map((a) => <Link key={a} href={`/agents/${a}`} className="me-1 inline-block text-brand">{AGENTS.find((g) => g.id === a)?.name ?? a}</Link>)}</Td>
              <Td><Pill tone={MODE[x.mode][0]}>{MODE[x.mode][1]}</Pill></Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title={L("Recent Oracle sync runs", "آخر عمليات مزامنة أوراكل")}>
        <Table head={[L("When", "الوقت"), L("Entity", "الكيان"), L("Direction", "الاتجاه"), L("Records", "السجلات"), L("Result", "النتيجة")]}>
          {syncs.map((x) => (
            <tr key={x.id} className="border-t border-line text-sm">
              <Td>{fmtDateTime(x.at, s.lang)}</Td><Td>{x.entity}</Td><Td>{x.direction.toLowerCase()}</Td><Td className="tabular-nums">{x.records}</Td>
              <Td><Pill tone={x.status === "OK" ? "good" : x.status === "CONFLICT" ? "warn" : "bad"}>{x.status}</Pill>{x.message && <div className="text-xs text-slate-500">{x.message}</div>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title={L("Going live", "التشغيل الفعلي")}>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-slate-700">
          <li>{L("Set ANTHROPIC_API_KEY in the hosting environment (never in the code or chat). Agents switch from scripted answers to live AI at once. In production, restricted-tier and personal data go to an on-premises model instead; in this demo that route is a recorded label.", "اضبط ANTHROPIC_API_KEY في بيئة الاستضافة. تنتقل الوكلاء إلى الذكاء المباشر فوراً. في التشغيل الفعلي تُوجّه البيانات المقيدة والشخصية إلى نموذج محلي؛ وفي العرض هذا التوجيه مسجل فقط.")}</li>
          <li>{L("Register the Oracle Fusion integration user and Ariba / iSupplier supplier API credentials; switch each connector from simulated to live one at a time.", "سجّل مستخدم تكامل أوراكل وبيانات اعتماد أريبا / آي سبلاير؛ وفعّل كل موصل على حدة.")}</li>
          <li>{L("Onboard the ZATCA e-invoicing solution unit (CSID) and run the compliance invoices in the sandbox first.", "سجّل وحدة الفوترة الإلكترونية لدى هيئة الزكاة وشغّل فواتير الامتثال في البيئة التجريبية أولاً.")}</li>
          <li>{L("Connect the Microsoft 365 tenant for SSO and Teams, and the WhatsApp Business number.", "اربط بيئة مايكروسوفت 365 للدخول الموحد وتيمز ورقم واتساب للأعمال.")}</li>
        </ol>
      </Card>
    </div>
  );
}
