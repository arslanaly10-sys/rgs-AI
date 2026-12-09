import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, Empty, fmtDate } from "@/components/ui";
import { closeCapa } from "@/app/actions/hse";
import { none } from "@/lib/i18n";

type Row = { key: string; source: "NCR" | "HSE" | "PUNCH"; ref: string; href: string; site: string; action: string; owner: string; due: Date | null; status: "OPEN" | "VERIFY" | "DONE"; capaId?: string; doneAt?: Date | null };

export default async function Corrective() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const [ncrs, capas, punch] = await Promise.all([
    prisma.ncr.findMany({ where: { siteId: { in: siteIds }, status: { in: ["OPEN", "ROOT_CAUSE", "CORRECTIVE", "VERIFY", "CLOSED"] } }, include: { site: true } }),
    prisma.capa.findMany({ where: { incident: { siteId: { in: siteIds } } }, include: { incident: { include: { site: true } } } }),
    prisma.punchItem.findMany({ where: { siteId: { in: siteIds }, category: "A" }, include: { site: true } }),
  ]);
  const rows: Row[] = [
    ...ncrs.filter((n) => n.status !== "OPEN").map((n): Row => ({ key: n.id, source: "NCR", ref: n.number, href: `/findings#${n.number}`, site: n.site.code, action: n.correction || n.rootCause || n.title, owner: "RGS QA/QC", due: n.dueAt, status: n.status === "CLOSED" ? "DONE" : n.status === "VERIFY" ? "VERIFY" : "OPEN", doneAt: n.closedAt })),
    ...capas.map((c): Row => ({ key: c.id, source: "HSE", ref: c.incident.number, href: "/hse", site: c.incident.site.code, action: c.action, owner: c.owner, due: c.dueAt, status: c.status === "DONE" ? "DONE" : "OPEN", capaId: c.id, doneAt: c.closedAt })),
    ...punch.map((p): Row => ({ key: p.id, source: "PUNCH", ref: p.ref || L("punch", "ملاحظة"), href: `/handover?pkg=${p.packageId ?? ""}`, site: p.site.code, action: p.text, owner: p.raisedBy, due: null, status: p.status === "VERIFIED" ? "DONE" : p.status === "DONE" ? "VERIFY" : "OPEN", doneAt: p.doneAt })),
  ];
  const now = Date.now();
  const open = rows.filter((r) => r.status !== "DONE").sort((a, b) => (a.due?.getTime() ?? 9e15) - (b.due?.getTime() ?? 9e15));
  const done = rows.filter((r) => r.status === "DONE").sort((a, b) => (b.doneAt?.getTime() ?? 0) - (a.doneAt?.getTime() ?? 0)).slice(0, 20);
  const late = open.filter((r) => r.due && r.due.getTime() < now);
  const closable = rows.filter((r) => r.doneAt && r.due);
  const onTime = closable.length ? Math.round((closable.filter((r) => r.doneAt! <= r.due!).length / closable.length) * 100) : 100;
  const SRC = { NCR: ["Quality (NCR)", "الجودة"], HSE: ["Safety (CAPA)", "السلامة"], PUNCH: ["Punch cat A", "ملاحظات A"] } as const;
  const canClose = !client && ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const table = (list: Row[], actions: boolean) => (
    <Table head={[L("Source", "المصدر"), L("Ref", "المرجع"), L("Site", "الموقع"), L("Action", "الإجراء"), L("Owner", "المسؤول"), L("Due", "الموعد"), L("Status", "الحالة"), ""]}>
      {list.map((r) => (
        <tr key={r.key} className="border-t border-line">
          <Td><Pill tone={r.source === "HSE" ? "bad" : r.source === "NCR" ? "warn" : "neutral"}>{SRC[r.source][ar ? 1 : 0]}</Pill></Td>
          <Td><Link href={r.href} className="font-mono text-xs text-brand">{r.ref}</Link></Td>
          <Td className="text-xs">{r.site}</Td>
          <Td className="max-w-md">{r.action}</Td>
          <Td className="text-xs">{r.owner}</Td>
          <Td className={`text-xs ${r.status !== "DONE" && r.due && r.due.getTime() < now ? "font-semibold text-tred" : ""}`}>{r.due ? fmtDate(r.due, s.lang) : none(s.lang)}</Td>
          <Td><Pill tone={r.status === "DONE" ? "good" : r.status === "VERIFY" ? "info" : "warn"}>{r.status === "DONE" ? L("done", "منجز") : r.status === "VERIFY" ? L("to verify", "للتحقق") : L("open", "مفتوح")}</Pill>{r.doneAt && r.status === "DONE" && <div className="text-[11px] text-muted">{fmtDate(r.doneAt, s.lang)}</div>}</Td>
          <Td>{actions && r.capaId && canClose && r.status === "OPEN" && <form action={closeCapa.bind(null, r.capaId)}><Btn variant="secondary">{L("Close", "إغلاق")}</Btn></form>}</Td>
        </tr>
      ))}
    </Table>
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Corrective actions", "الإجراءات التصحيحية")}
        sub={L("One list of everything that has to be fixed or changed (from quality NCRs, safety incidents (CAPA) and handover punch lists) with an owner and a date. The escalation agent chases anything late.", "قائمة واحدة لكل ما يجب إصلاحه (من عدم المطابقة والحوادث وقوائم التسليم) بمسؤول وتاريخ. يتابع وكيل التصعيد أي تأخير.")}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Open actions", "إجراءات مفتوحة")} value={String(open.length)} />
        <Kpi label={L("Late", "متأخرة")} value={String(late.length)} tone={late.length ? "bad" : "good"} />
        <Kpi label={L("Waiting verification", "بانتظار التحقق")} value={String(open.filter((r) => r.status === "VERIFY").length)} />
        <Kpi label={L("Closed on time", "أُغلقت في موعدها")} value={`${onTime} %`} tone={onTime >= 85 ? "good" : "warn"} />
      </div>
      <Card title={L("Open", "المفتوحة")}>{open.length ? table(open, true) : <Empty>{L("Nothing open.", "لا شيء مفتوح.")}</Empty>}</Card>
      <Card title={L("Recently closed", "المغلقة مؤخراً")}>{done.length ? table(done, false) : <Empty>{L("None yet.", "لا شيء بعد.")}</Empty>}</Card>
    </div>
  );
}
