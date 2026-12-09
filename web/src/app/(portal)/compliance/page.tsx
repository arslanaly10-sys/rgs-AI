import Link from "next/link";
import { none } from "@/lib/i18n";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { closeDataRequest } from "@/app/actions/admin";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";

const ST = { MET: "good", PARTIAL: "warn", GAP: "bad" } as const;
const PQC = { HYBRID_ENABLED: ["good", "Hybrid PQC on", "مفعّل هجين"], HYBRID_READY: ["info", "Hybrid-ready", "جاهز هجين"], PLANNED: ["warn", "Migration planned", "ترحيل مخطط"], CLASSICAL: ["neutral", "Classical", "تقليدي"] } as const;
const RETENTION = [
  ["Scaffold inspections & tags", "سجلات الفحص والبطاقات", "10 years after dismantle", "10 سنوات بعد الفك", "Safety record"],
  ["Timesheets & attendance", "سجلات الدوام والحضور", "5 years", "5 سنوات", "Labour law / payroll"],
  ["Medical fitness detail", "تفاصيل اللياقة الطبية", "Employment + 2 years, HR only", "مدة العمل + سنتان، الموارد البشرية فقط", "PDPL sensitive data"],
  ["Biometric templates", "القوالب الحيوية", "Deleted on consent withdrawal or exit", "تُحذف عند سحب الموافقة أو المغادرة", "PDPL consent"],
  ["Audit trail", "سجل التدقيق", "7 years, append-only", "7 سنوات، إضافة فقط", "NCA ECC 2-12"],
];

export default async function Compliance() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER", "HR"].includes(s.user.role)) redirect("/");
  const ar = s.lang === "ar";
  const controls = await prisma.complianceControl.findMany({ orderBy: [{ framework: "asc" }, { code: "asc" }] });
  const crypto = await prisma.cryptoAsset.findMany({ orderBy: { id: "asc" } });
  const dsrs = await prisma.dataRequest.findMany({ orderBy: { receivedAt: "desc" } });
  const consents = await prisma.consent.findMany({ where: { purpose: "BIOMETRIC_ATTENDANCE" } });
  const workers = await prisma.worker.count();
  const devices = await prisma.device.findMany();
  const met = controls.filter((c) => c.status === "MET").length;
  const fw = [...new Set(controls.map((c) => c.framework))];
  return (
    <>
      <PageHeader title={ar ? "الامتثال" : "Compliance"} sub={ar ? "ضوابط SACS-210 و NCA ECC، أدوات نظام حماية البيانات الشخصية، وجرد التشفير ما بعد الكم" : "SACS-210 and NCA ECC controls, PDPL tools and the post-quantum crypto inventory"} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={ar ? "الضوابط المستوفاة" : "Controls met"} value={`${met}/${controls.length}`} tone={met === controls.length ? "good" : "warn"} />
        <Kpi label={ar ? "طلبات أصحاب البيانات المفتوحة" : "Open data-subject requests"} value={String(dsrs.filter((d) => d.status !== "CLOSED").length)} />
        <Kpi label={ar ? "موافقات القياسات الحيوية" : "Biometric consents"} value={`${consents.filter((c) => !c.withdrawnAt).length}/${workers}`} sub={ar ? "اختياري" : "opt-in only"} />
        <Kpi label={ar ? "أجهزة غير مسجلة" : "Unregistered devices"} value={String(devices.filter((d) => !d.registered).length)} tone={devices.some((d) => !d.registered) ? "bad" : "good"} href="/admin/devices" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {fw.map((f) => (
          <Card key={f} title={f}>
            <ul className="divide-y divide-line text-sm">
              {controls.filter((c) => c.framework === f).map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-2">
                  <div><span className="font-mono text-xs text-muted">{c.code}</span> {c.title}{c.evidence && <div className="text-xs text-muted">{c.evidence}</div>}</div>
                  <div className="shrink-0 text-end"><Pill tone={ST[c.status as keyof typeof ST] ?? "neutral"}>{c.status}</Pill><div className="mt-0.5 text-xs text-muted">{c.owner}</div></div>
                </li>
              ))}
            </ul>
          </Card>
        ))}

        <Card title={ar ? "نظام حماية البيانات: طلبات أصحاب البيانات" : "PDPL: data-subject requests"}>
          <Table head={["#", ar ? "صاحب البيانات" : "Subject", ar ? "النوع" : "Type", ar ? "الاستحقاق" : "Due", ar ? "الحالة" : "Status", ""]}>
            {dsrs.map((d) => (
              <tr key={d.id}>
                <Td className="font-mono text-xs">{d.number}</Td>
                <Td><Link href={`/workforce/${d.subject}`} className="text-brand underline">{d.subject}</Link></Td>
                <Td>{d.kind}</Td>
                <Td className="text-xs">{fmtDate(d.dueAt, s.lang)}</Td>
                <Td><Pill tone={d.status === "CLOSED" ? "good" : "warn"}>{d.status}</Pill></Td>
                <Td>{d.status !== "CLOSED" && ["HR", "ADMIN"].includes(s.user.role) && <form action={closeDataRequest.bind(null, d.id)}><Btn variant="ghost">{ar ? "إغلاق" : "Close"}</Btn></form>}</Td>
              </tr>
            ))}
          </Table>
          <h4 className="mb-1 mt-4 text-xs font-semibold text-muted">{ar ? "مدد الاحتفاظ" : "Retention schedule"}</h4>
          <ul className="space-y-1 text-xs">{RETENTION.map((r) => <li key={r[0]} className="flex justify-between gap-2"><span>{ar ? r[1] : r[0]}</span><span className="text-muted">{ar ? r[3] : r[2]}, {r[4]}</span></li>)}</ul>
        </Card>
      </div>

      <Card className="mt-4" title={ar ? "جرد التشفير والاستعداد لما بعد الكم" : "Crypto inventory & post-quantum readiness"}>
        <p className="mb-3 text-sm text-muted">{ar ? "كل رابط مشفر في المنصة مع خوارزميته وحالة الترحيل إلى خوارزميات ما بعد الكم (ML-KEM / ML-DSA)." : "Every encrypted link in the platform, its algorithm and its migration status to post-quantum algorithms (ML-KEM / ML-DSA). Crypto-agile configuration lets each link switch without a code change."}</p>
        <Table head={[ar ? "الرابط" : "Link", ar ? "الخوارزمية" : "Algorithm", ar ? "المفتاح" : "Key", ar ? "حالة ما بعد الكم" : "PQC status", ar ? "ملاحظة" : "Note"]}>
          {crypto.map((k) => { const p = PQC[k.pqcStatus as keyof typeof PQC] ?? PQC.CLASSICAL; return (
            <tr key={k.id}><Td className="font-medium">{k.link}</Td><Td className="text-xs">{k.algorithm}</Td><Td className="text-xs">{k.keyBits && k.keyBits !== "\u2014" ? k.keyBits : none(s.lang)}</Td><Td><Pill tone={p[0]}>{ar ? p[2] : p[1]}</Pill></Td><Td className="text-xs text-muted">{k.note}</Td></tr>
          ); })}
        </Table>
      </Card>
    </>
  );
}
