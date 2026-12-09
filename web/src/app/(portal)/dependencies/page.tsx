import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Card, Kpi, PageHeader, Empty } from "@/components/ui";
import { CommitmentTable, daysLeft } from "@/components/delivery";

export default async function Dependencies() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const rows = await prisma.commitment.findMany({ where: { siteId: { in: siteIds }, kind: "DEPENDENCY" }, include: { site: true }, orderBy: { dueAt: "asc" } });
  const open = rows.filter((c) => c.status !== "DONE");
  const mine = open.filter((c) => c.party === "CLIENT");
  const third = open.filter((c) => c.party !== "CLIENT");
  const late = open.filter((c) => c.status === "MISSED" || daysLeft(c.dueAt) < 0);
  // standby estimate: man-hours per day quoted in the impact text, else 8 per late item
  const mh = late.reduce((a, c) => a + (Number(/(\d+)\s*man-hours/.exec(c.impact)?.[1] ?? 0) || 8) * Math.max(1, -daysLeft(c.dueAt)), 0);
  const viewOnly = s.user.clientRole === "owner_viewer" || s.user.role === "CLIENT_INSPECTOR";
  const canAct = (c: { party: string }) => (client ? c.party === "CLIENT" && !viewOnly : ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role));
  return (
    <div className="space-y-6">
      <PageHeader
        title={client ? L("Dependencies — what RGS needs from you", "الاعتماديات — ما تحتاجه RGS منكم") : L("Dependencies on the client", "الاعتماديات على العميل")}
        sub={L(
          "Isolations, permits, gate passes, scope freezes and steel releases that RGS cannot start without. Mark one done and the escalation agent re-plans tomorrow's crews within minutes; while it is late, standby time is logged so the cost of waiting is visible to both sides.",
          "العزل والتصاريح وتصاريح البوابة وتجميد النطاق. عند إنجاز أحدها يعيد الوكيل تخطيط الطواقم خلال دقائق، وأثناء التأخير تُسجل ساعات الانتظار.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Waiting on client", "بانتظار العميل")} value={String(mine.length)} tone={mine.length ? "warn" : "good"} />
        <Kpi label={L("Late or missed", "متأخرة أو فائتة")} value={String(late.length)} tone={late.length ? "bad" : "good"} />
        <Kpi label={L("Standby so far", "ساعات الانتظار")} value={`${mh} h`} sub={L("man-hours, estimated", "ساعة عمل تقديرية")} tone={mh ? "warn" : "good"} />
        <Kpi label={L("Third parties", "أطراف ثالثة")} value={String(third.length)} sub={L("MEP, EPC, utilities", "المقاولون الآخرون")} />
      </div>
      <Card title={client ? L("Owed by your team", "مطلوبة من فريقكم") : L("Owed by the client", "مطلوبة من العميل")}>
        {mine.length ? <CommitmentTable rows={mine} lang={s.lang} canAct={canAct} /> : <Empty>{L("Nothing outstanding — thank you.", "لا شيء معلق — شكراً لكم.")}</Empty>}
      </Card>
      {third.length > 0 && (
        <Card title={L("Owed by third parties", "مطلوبة من أطراف ثالثة")}>
          <CommitmentTable rows={third} lang={s.lang} canAct={canAct} />
        </Card>
      )}
      <Card title={L("Cleared (history)", "المنجزة (السجل)")}>
        {rows.filter((c) => c.status === "DONE").length ? <CommitmentTable rows={rows.filter((c) => c.status === "DONE")} lang={s.lang} canAct={() => false} /> : <Empty>{L("None yet.", "لا شيء بعد.")}</Empty>}
      </Card>
    </div>
  );
}
