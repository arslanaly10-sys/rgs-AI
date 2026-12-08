import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { tr } from "@/lib/i18n";
import { Card, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";

export default async function Audit({ searchParams }: { searchParams: Promise<{ ai?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  let entityFilter: object = {};
  if (isClient(s)) {
    // clients see the audit trail of their own records only
    const siteIds = await visibleSiteIds(s);
    const sc = (await prisma.scaffold.findMany({ where: { siteId: { in: siteIds } }, select: { id: true } })).map((x) => x.id);
    const vo = (await prisma.variation.findMany({ where: { siteId: { in: siteIds } }, select: { id: true } })).map((x) => x.id);
    entityFilter = { entityId: { in: [...sc, ...vo] } };
  }
  const rows = await prisma.auditLog.findMany({ where: { ...entityFilter, ...(sp.ai ? { ai: true } : {}) }, orderBy: { at: "desc" }, take: 200 });
  return (
    <>
      <PageHeader title={t("audit")} sub={ar ? "من فعل ماذا ومتى ومن أي جهاز وبأي بطاقة. إجراءات الذكاء الاصطناعي معلّمة." : "Who did what, when, from which device and badge. AI actions are flagged."} actions={<a href={sp.ai ? "/audit" : "/audit?ai=1"} className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{sp.ai ? t("all") : ar ? "إجراءات الذكاء الاصطناعي فقط" : "AI actions only"}</a>} />
      <Card>
        <Table head={[ar ? "الوقت" : "Time", ar ? "المستخدم" : "User", ar ? "البطاقة" : "Badge", ar ? "الجهاز" : "Device", ar ? "المستوى" : "Tier", ar ? "الإجراء" : "Action", ar ? "السجل" : "Record", ar ? "التفاصيل" : "Detail"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.at, s.lang)}</Td>
              <Td>{r.ai && <Pill tone="ai">AI</Pill>} {r.userName}</Td>
              <Td className="font-mono text-xs">{r.badgeId ?? "—"}</Td>
              <Td className="font-mono text-xs">{r.deviceId ?? "—"}</Td>
              <Td><Pill tone={r.tier === "RESTRICTED" ? "restricted" : "info"}>{r.tier.toLowerCase()}</Pill></Td>
              <Td className="text-xs font-medium">{r.action}</Td>
              <Td className="font-mono text-xs">{r.entity}:{r.entityId}</Td>
              <Td className="max-w-64 truncate font-mono text-[11px] text-muted">{r.detail ? JSON.stringify(r.detail) : ""}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
