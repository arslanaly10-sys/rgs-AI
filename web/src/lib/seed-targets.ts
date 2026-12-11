// The general manager's starting targets for the scorecard.
import type { PrismaClient } from "@prisma/client";
import { METRICS } from "./targets";

const START: Record<string, { value: number; amberBy: number; note: string; noteAr: string }> = {
  tags: { value: 95, amberBy: 3, note: "Aramco audit expects 95% or better", noteAr: "تدقيق أرامكو يتوقع 95% أو أكثر" },
  cashLow: { value: 1_000_000, amberBy: 500_000, note: "Keep one month of payroll in hand", noteAr: "إبقاء رواتب شهر واحد في متناول اليد" },
  margin: { value: 15, amberBy: 3, note: "Budget for this year", noteAr: "ميزانية هذا العام" },
};

export async function seedTargets(prisma: PrismaClient) {
  const setAt = new Date(Date.now() - 12 * 86_400_000);
  await prisma.target.createMany({ data: METRICS.map((m) => ({ key: m.key, value: START[m.key]?.value ?? m.target, amberBy: START[m.key]?.amberBy ?? m.amberBy, note: START[m.key]?.note ?? "", noteAr: START[m.key]?.noteAr ?? "", setById: "u-gm", setAt })), skipDuplicates: true });
}
export const TARGET_TABLES = ["target"] as const;
