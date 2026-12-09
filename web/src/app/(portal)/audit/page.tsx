import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { tr, none } from "@/lib/i18n";
import { Card, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { verifyChain } from "@/lib/security";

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
  // tamper-evidence: recompute the whole hash chain (RGS staff only — clients see a filtered view)
  let chain: { ok: boolean; total: number; brokenAt?: Date } | null = null;
  if (!isClient(s)) {
    const all = await prisma.auditLog.findMany({ orderBy: [{ at: "asc" }, { id: "asc" }] });
    const i = verifyChain(all);
    chain = { ok: i === -1, total: all.length, brokenAt: i === -1 ? undefined : all[i].at };
  }
  return (
    <>
      <PageHeader title={t("audit")} sub={ar ? "من فعل ماذا ومتى ومن أي جهاز وبأي بطاقة. إجراءات الذكاء الاصطناعي معلّمة." : "Who did what, when, from which device and badge. AI actions are flagged."} actions={<a href={sp.ai ? "/audit" : "/audit?ai=1"} className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{sp.ai ? t("all") : ar ? "إجراءات الذكاء الاصطناعي فقط" : "AI actions only"}</a>} />
      {chain && (
        <div role="status" className={`mb-4 flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm ${chain.ok ? "border-tgreen/40 bg-tgreen/10" : "border-tred/40 bg-tred/10"}`}>
          <Pill tone={chain.ok ? "good" : "bad"}>{chain.ok ? (ar ? "السلسلة سليمة" : "Chain intact") : ar ? "السلسلة مكسورة" : "Chain broken"}</Pill>
          {chain.ok
            ? ar ? `تم التحقق من ${chain.total} سجلاً: كل سجل يحمل بصمة SHA-256 للسجل السابق، فأي تعديل أو حذف يظهر هنا.` : `${chain.total} entries verified: each entry carries the SHA-256 hash of the one before, so any edit or deletion shows up here.`
            : ar ? `أول سجل غير مطابق بتاريخ ${fmtDateTime(chain.brokenAt, s.lang)}: أبلغ مسؤول الأمن.` : `First mismatching entry at ${fmtDateTime(chain.brokenAt, s.lang)}: report to the security officer.`}
        </div>
      )}
      <Card>
        <Table head={[ar ? "الوقت" : "Time", ar ? "المستخدم" : "User", ar ? "البطاقة" : "Badge", ar ? "الجهاز" : "Device", ar ? "المستوى" : "Tier", ar ? "الإجراء" : "Action", ar ? "السجل" : "Record", ar ? "التفاصيل" : "Detail"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.at, s.lang)}</Td>
              <Td>{r.ai && <Pill tone="ai">AI</Pill>} {r.userName}</Td>
              <Td className="font-mono text-xs">{r.badgeId ?? none(s.lang)}</Td>
              <Td className="font-mono text-xs">{r.deviceId ?? none(s.lang)}</Td>
              <Td><Pill tone={r.tier === "RESTRICTED" ? "restricted" : "info"}>{r.tier.toLowerCase()}</Pill></Td>
              <Td className="text-xs font-medium">{r.action}</Td>
              <Td className="font-mono text-xs">{r.entity}:{r.entityId}</Td>
              <Td className="max-w-64 truncate font-mono text-[11px] text-muted">{r.detail ? JSON.stringify(r.detail) : ""}{r.hash && <div title={r.hash}>#{r.hash.slice(0, 10)}</div>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
