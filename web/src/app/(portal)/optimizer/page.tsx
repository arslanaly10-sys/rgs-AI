import { redirect } from "next/navigation";
import { Atom } from "lucide-react";
import { requireSession, isClient } from "@/lib/session";
import { prisma } from "@/lib/db";
import { optimiseCrews } from "@/lib/optimizer";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td } from "@/components/ui";

export default async function Optimizer({ searchParams }: { searchParams: Promise<{ site?: string; extra?: string; run?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) redirect("/");
  const ar = s.lang === "ar";
  const sites = await prisma.site.findMany({ orderBy: { code: "asc" } });
  const siteId = sp.site ?? "ngh"; const extra = Math.max(0, Math.min(30, Number(sp.extra ?? 8)));
  const res = sp.run ? await optimiseCrews({ siteId, extra }) : null;
  const code = new Map(sites.map((x) => [x.id, x.code]));
  return (
    <>
      <PageHeader title={ar ? "محسّن الطواقم (تجريبي)" : "Crew optimiser (pilot)"} sub={ar ? "تحسين مستوحى من الحوسبة الكمية على أجهزة تقليدية — اقتراحات فقط" : "Quantum-inspired optimisation on classical hardware — suggestions only, a supervisor decides"} />
      <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <b>{ar ? "تجريبي: " : "Pilot: "}</b>
        {ar ? "تُصاغ مسألة التوزيع كدالة طاقة (QUBO) وتُحل بالتلدين المحاكى، النظير التقليدي للتلدين الكمي. لا توجد أجهزة كمية. الأهلية قيد صارم: لا يُقترح أي عامل غير مؤهل." : "The allocation is written as a QUBO-style energy function and solved by simulated annealing, the classical analogue of quantum annealing. No quantum hardware is used. Eligibility is a hard constraint: an ineligible worker is never proposed."}
      </div>
      <Card className="mb-4" title={ar ? "السيناريو" : "Scenario"}>
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <input type="hidden" name="run" value="1" />
          <label>{ar ? "طلب إضافي في" : "Extra demand at"}<select name="site" defaultValue={siteId} className="mt-1 block rounded border border-line px-2 py-1">{sites.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></label>
          <label>{ar ? "عمال إضافيون غدًا" : "Extra workers tomorrow"}<input name="extra" type="number" min={0} max={30} defaultValue={extra} className="mt-1 block w-24 rounded border border-line px-2 py-1" /></label>
          <Btn><Atom className="h-4 w-4" />{ar ? "تشغيل المحسّن" : "Run optimiser"}</Btn>
          <span className="text-xs text-muted">{ar ? "الهدف: أقل مسافة تنقل، تلبية الطلب، تقليل التحذيرات، دعم نسبة السعودة" : "Objective: least travel, demand met, fewest eligibility warnings, Saudization share"}</span>
        </form>
      </Card>
      {res && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label={ar ? "كم التنقل" : "Travel km"} value={`${res.optimised.km.toLocaleString("en-US")}`} sub={`${ar ? "الطريقة الحالية" : "greedy"}: ${res.greedy.km.toLocaleString("en-US")}`} tone={res.optimised.km < res.greedy.km ? "good" : "neutral"} />
            <Kpi label={ar ? "طلب غير ملبى" : "Unmet demand"} value={String(res.optimised.unmet)} sub={`${ar ? "الحالية" : "greedy"}: ${res.greedy.unmet}`} tone={res.optimised.unmet ? "bad" : "good"} />
            <Kpi label={ar ? "تعيينات بتحذير" : "Assignments with warnings"} value={String(res.optimised.amber)} sub={`${ar ? "الحالية" : "greedy"}: ${res.greedy.amber}`} tone={res.optimised.amber ? "warn" : "good"} />
            <Kpi label={ar ? "خفض الطاقة" : "Energy reduction"} value={`${Math.round((1 - res.optimised.energy / Math.max(1, res.greedy.energy)) * 100)}%`} sub={`${res.steps.toLocaleString("en-US")} ${ar ? "خطوة" : "annealing steps"}`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title={ar ? "الطلب والتغطية" : "Demand vs cover"}>
              <Table head={[ar ? "الموقع" : "Site", ar ? "الطلب" : "Demand", ar ? "الحالية" : "Greedy", ar ? "المحسّن" : "Optimised"]}>
                {res.sites.map((x) => { const c = (a: Record<string, string | null>) => Object.values(a).filter((v) => v === x.id).length; return (
                  <tr key={x.id}><Td>{x.code}</Td><Td className="tabular">{res.demand[x.id]}</Td><Td className="tabular">{c(res.greedy.assign)}</Td><Td className="tabular font-semibold">{c(res.optimised.assign)}</Td></tr>
                ); })}
              </Table>
              <p className="mt-2 text-xs text-muted">{ar ? `${res.blocked} عامل في الطواقم الحالية غير مؤهل للغد واستُبعد.` : `${res.blocked} worker(s) on today's crews are ineligible for tomorrow and were excluded.`}</p>
            </Card>
            <Card className="lg:col-span-2" title={`${ar ? "التغييرات المقترحة مقابل طاقم اليوم" : "Proposed changes vs today's roster"} (${res.changes.length})`}>
              <Table head={[ar ? "العامل" : "Worker", ar ? "اليوم" : "Today", ar ? "غدًا (مقترح)" : "Tomorrow (proposed)", ""]}>
                {res.changes.slice(0, 40).map((c) => (
                  <tr key={c.id}><Td><div className="font-medium">{c.name}</div><div className="text-xs text-muted">{c.empNo}</div></Td><Td>{c.from ? code.get(c.from) : <span className="text-muted">{ar ? "احتياط" : "bench"}</span>}</Td><Td>{c.to ? code.get(c.to) : <span className="text-muted">{ar ? "احتياط" : "bench"}</span>}</Td><Td>{c.amber && <Pill tone="warn">{ar ? "تحذير أهلية" : "eligibility warning"}</Pill>}</Td></tr>
                ))}
              </Table>
              <p className="mt-2 text-xs text-muted">{ar ? "لتطبيق أي تغيير، يستخدم المشرف منشئ الطاقم حيث تُفحص الأهلية مرة أخرى." : "To apply a change, a supervisor uses the crew builder, where eligibility is checked again."}</p>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
