import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Card, Kpi, PageHeader, Empty } from "@/components/ui";
import { CommitmentTable, daysLeft } from "@/components/delivery";

export default async function Milestones() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const rows = await prisma.commitment.findMany({ where: { siteId: { in: siteIds }, kind: "COMMITMENT" }, include: { site: true }, orderBy: { dueAt: "asc" } });
  const open = rows.filter((c) => c.status !== "DONE");
  const done = rows.filter((c) => c.status === "DONE");
  const onTime = done.filter((c) => c.doneAt && c.doneAt <= c.dueAt).length;
  const pct = done.length ? Math.round((onTime / done.length) * 100) : 100;
  const canAct = () => !isClient(s) && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Commitments & milestones", "الالتزامات والمراحل")}
        sub={L(
          "Everything RGS has promised you, with a date and a named owner. Nothing is hidden when a date slips: it turns amber, the escalation agent tells the project manager, and you see why.",
          "كل ما وعدت به RGS، بتاريخ ومسؤول محدد. لا يُخفى أي تأخير: يتحول إلى اللون الأصفر ويبلغ وكيل التصعيد مدير المشروع وترون السبب.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Open promises", "وعود مفتوحة")} value={String(open.length)} />
        <Kpi label={L("At risk / late", "معرضة / متأخرة")} value={String(open.filter((c) => c.status === "AT_RISK" || daysLeft(c.dueAt) < 0).length)} tone={open.some((c) => c.status === "AT_RISK" || daysLeft(c.dueAt) < 0) ? "warn" : "good"} />
        <Kpi label={L("Due in 7 days", "خلال 7 أيام")} value={String(open.filter((c) => daysLeft(c.dueAt) <= 7).length)} />
        <Kpi label={L("Kept on time", "أُنجزت في موعدها")} value={`${pct} %`} sub={L(`${onTime} of ${done.length} closed`, `${onTime} من ${done.length}`)} tone={pct >= 90 ? "good" : pct >= 75 ? "warn" : "bad"} />
      </div>
      <Card title={L("Open", "مفتوحة")}>
        {open.length ? <CommitmentTable rows={open} lang={s.lang} canAct={canAct} /> : <Empty>{L("No open commitments.", "لا توجد التزامات مفتوحة.")}</Empty>}
      </Card>
      <Card title={L("Kept (history)", "المنجزة (السجل)")}>
        {done.length ? <CommitmentTable rows={done.reverse()} lang={s.lang} canAct={() => false} /> : <Empty>{L("None yet.", "لا شيء بعد.")}</Empty>}
      </Card>
    </div>
  );
}
