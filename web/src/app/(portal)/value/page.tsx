import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { ValueEditor } from "@/components/ValueEditor";
import { DEFAULT_VALUE, type ValueInputs } from "@/lib/value";
import { AGENTS } from "@/lib/agents";
import { saveValueBaseline } from "@/app/actions/value";

export default async function Value() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER"].includes(s.user.role)) redirect("/");
  const ar = s.lang === "ar";
  const saved = await prisma.setting.findUnique({ where: { key: "value-baseline" } });
  const base = saved ? (JSON.parse(saved.value) as { inputs: ValueInputs; by: string; at: string }) : null;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const counts = await prisma.agentAction.groupBy({ by: ["agentId"], where: { at: { gte: since } }, _count: { _all: true } }).catch(() => []);
  const measured = counts.reduce((a, c) => { const m = AGENTS.find((g) => g.id === c.agentId)?.minutesPer ?? 10; return { actions: a.actions + c._count._all, hours: a.hours + (c._count._all * m) / 60 }; }, { actions: 0, hours: 0 });
  return (
    <div className="space-y-6">
      <PageHeader backdrop="dots" title={ar ? "دراسة القيمة لمجلس الإدارة" : "Board value case"} sub={ar
        ? `كل رقم هنا افتراض قابل للتعديل — غيّره وشاهد الأثر فوراً. ${base ? `خط الأساس المحفوظ: ${base.by}، ${base.at.slice(0, 10)}.` : ""}`
        : `Every number here is an assumption you can change — edit it and watch the case move. ${base ? `Saved baseline: ${base.by}, ${base.at.slice(0, 10)}.` : "Defaults are conservative estimates for a seven-site contractor."}`} />
      <ValueEditor initial={{ ...DEFAULT_VALUE, ...(base?.inputs ?? {}) }} lang={s.lang} canSave measured={measured} save={saveValueBaseline} />
    </div>
  );
}
