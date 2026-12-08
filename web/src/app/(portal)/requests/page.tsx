import Link from "next/link";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { setRequestStatus } from "@/app/actions/ops";
import { Btn, Card, Empty, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";

const KIND: Record<string, { en: string; ar: string; tone: "info" | "warn" | "bad" | "neutral" }> = {
  NEW_SCAFFOLD: { en: "New scaffold", ar: "سقالة جديدة", tone: "info" },
  MODIFICATION: { en: "Modification", ar: "تعديل", tone: "warn" },
  DISMANTLE: { en: "Dismantle", ar: "فك", tone: "neutral" },
  SAFETY_OBSERVATION: { en: "Safety observation", ar: "ملاحظة سلامة", tone: "bad" },
};

export default async function Requests() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const client = isClient(s);
  const siteIds = await visibleSiteIds(s);
  const reqs = await prisma.clientRequest.findMany({ where: { siteId: { in: siteIds }, ...(client ? { orgId: s.user.orgId } : {}) }, include: { site: true, org: true }, orderBy: { createdAt: "desc" } });
  const users = new Map((await prisma.user.findMany({ where: { id: { in: reqs.map((r) => r.createdById) } } })).map((u) => [u.id, u.name]));
  const canRequest = client && (s.user.role === "CLIENT_ADMIN" || ["requester", "approver"].includes(s.user.clientRole ?? ""));
  const count = (st: string) => reqs.filter((r) => r.status === st).length;
  return (
    <>
      <PageHeader title={ar ? "طلبات العملاء" : "Client requests"}
        sub={ar ? "سقالات جديدة، تعديل، فك، وملاحظات السلامة" : "New scaffolds, modifications, dismantles and safety observations"}
        actions={canRequest ? <Btn href="/scaffolds/new"><Plus className="h-4 w-4" />{ar ? "طلب سقالة" : "Request scaffold"}</Btn> : undefined} />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Kpi label={ar ? "مفتوحة" : "Open"} value={String(count("OPEN"))} tone={count("OPEN") ? "warn" : "good"} />
        <Kpi label={ar ? "مقبولة" : "Accepted"} value={String(count("ACCEPTED"))} />
        <Kpi label={ar ? "مغلقة" : "Closed"} value={String(count("CLOSED"))} tone="good" />
      </div>
      <Card>
        {client && <p className="mb-3 text-xs text-muted">{ar ? "لطلب تعديل أو فك أو تسجيل ملاحظة سلامة، افتح السقالة ثم استخدم نموذج الطلب." : "To request a modification or dismantle, or to raise a safety observation, open the scaffold and use its request form."}</p>}
        {reqs.length === 0 ? <Empty>{ar ? "لا توجد طلبات" : "No requests"}</Empty> : (
          <Table head={["#", ar ? "النوع" : "Type", ar ? "الموقع" : "Site", ar ? "الوصف" : "Description", ar ? "مقدم الطلب" : "Raised by", ar ? "الحالة" : "Status", ""]}>
            {reqs.map((r) => (
              <tr key={r.id}>
                <Td className="font-mono text-xs">{r.number}</Td>
                <Td><Pill tone={KIND[r.kind]?.tone}>{ar ? KIND[r.kind]?.ar : KIND[r.kind]?.en}</Pill></Td>
                <Td>{r.site.code}{r.scaffoldId && <div><Link className="text-xs text-brand underline" href={`/scaffolds/${r.scaffoldId}`}>{r.scaffoldId.toUpperCase()}</Link></div>}</Td>
                <Td className="max-w-md text-sm"><span dir="auto">{r.description}</span></Td>
                <Td className="text-xs"><div>{users.get(r.createdById) ?? "—"}</div><div className="text-muted">{r.org.name} · {fmtDateTime(r.createdAt, s.lang)}</div></Td>
                <Td><Pill tone={r.status === "OPEN" ? "warn" : r.status === "CLOSED" ? "good" : "info"}>{r.status}</Pill></Td>
                <Td>{!client && r.status !== "CLOSED" && (
                  <div className="flex gap-1">
                    {r.status === "OPEN" && <form action={setRequestStatus.bind(null, r.id, "ACCEPTED")}><Btn variant="secondary">{ar ? "قبول" : "Accept"}</Btn></form>}
                    <form action={setRequestStatus.bind(null, r.id, "CLOSED")}><Btn variant="ghost">{ar ? "إغلاق" : "Close"}</Btn></form>
                  </div>
                )}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
