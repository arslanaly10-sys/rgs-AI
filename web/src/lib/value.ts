// Editable board value case. Every assumption is a named input with a default the board can challenge.
export type ValueInputs = {
  sites: number; scaffoldsPerSite: number; inspectionsPerScaffoldMonth: number; minutesSavedPerInspection: number;
  supervisorRateSar: number; idleScaffoldDaysSavedPerMonth: number; scaffoldDayRateSar: number;
  invoiceValueMonthSar: number; dsoDaysBefore: number; dsoDaysAfter: number; costOfCapitalPct: number;
  ncrsPerMonth: number; reworkCostPerNcrSar: number; ncrReductionPct: number;
  tenderWinsExtraPerYear: number; avgContractSar: number; marginPct: number;
  platformCostYearSar: number; implementationSar: number;
};
export const DEFAULT_VALUE: ValueInputs = {
  sites: 7, scaffoldsPerSite: 120, inspectionsPerScaffoldMonth: 4, minutesSavedPerInspection: 6,
  supervisorRateSar: 95, idleScaffoldDaysSavedPerMonth: 260, scaffoldDayRateSar: 38,
  invoiceValueMonthSar: 4_200_000, dsoDaysBefore: 92, dsoDaysAfter: 64, costOfCapitalPct: 8,
  ncrsPerMonth: 22, reworkCostPerNcrSar: 6_500, ncrReductionPct: 30,
  tenderWinsExtraPerYear: 1, avgContractSar: 9_000_000, marginPct: 12,
  platformCostYearSar: 420_000, implementationSar: 350_000,
};
export function valueCase(v: ValueInputs) {
  const inspectionHours = (v.sites * v.scaffoldsPerSite * v.inspectionsPerScaffoldMonth * v.minutesSavedPerInspection * 12) / 60;
  const lines = [
    { key: "inspection", en: "Inspection & paperwork time", ar: "وقت الفحص والأوراق", sar: inspectionHours * v.supervisorRateSar, how: `${Math.round(inspectionHours).toLocaleString("en-US")} supervisor hours a year` },
    { key: "idle", en: "Idle scaffold hire avoided (client saving)", ar: "إيجار السقالات الخاملة الموفر (للعميل)", sar: v.idleScaffoldDaysSavedPerMonth * v.scaffoldDayRateSar * 12, how: `${v.idleScaffoldDaysSavedPerMonth} scaffold-days a month` },
    { key: "cash", en: "Faster cash (financing cost)", ar: "تحصيل أسرع (تكلفة التمويل)", sar: ((v.invoiceValueMonthSar * 12) / 365) * Math.max(0, v.dsoDaysBefore - v.dsoDaysAfter) * (v.costOfCapitalPct / 100), how: `DSO ${v.dsoDaysBefore} → ${v.dsoDaysAfter} days` },
    { key: "rework", en: "Rework avoided", ar: "إعادة العمل الموفرة", sar: v.ncrsPerMonth * 12 * v.reworkCostPerNcrSar * (v.ncrReductionPct / 100), how: `${v.ncrReductionPct}% fewer NCRs` },
    { key: "growth", en: "Extra tender wins (margin)", ar: "مناقصات إضافية (الهامش)", sar: v.tenderWinsExtraPerYear * v.avgContractSar * (v.marginPct / 100), how: `${v.tenderWinsExtraPerYear} extra win(s) a year` },
  ];
  const benefit = lines.reduce((a, l) => a + l.sar, 0);
  const net = benefit - v.platformCostYearSar;
  const year1 = net - v.implementationSar;
  const paybackMonths = net > 0 ? Math.ceil((v.implementationSar / net) * 12) : Infinity;
  const roiPct = v.platformCostYearSar + v.implementationSar > 0 ? Math.round((year1 / (v.platformCostYearSar + v.implementationSar)) * 100) : 0;
  return { lines, benefit, net, year1, paybackMonths, roiPct, threeYear: net * 3 - v.implementationSar };
}
