import Link from "next/link";
import { requireSession } from "@/lib/session";
import { Card, Kpi, PageHeader, Pill, Table, Td } from "@/components/ui";
import { STANDARDS } from "@/lib/standards";

export default async function Standards() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const fam = [...new Set(STANDARDS.map((x) => x.family))];
  const ST = { BUILT: ["good", L("Built in", "مدمج")], PARTIAL: ["warn", L("Partly built in", "مدمج جزئياً")], PROCESS: ["neutral", L("Process step", "إجراء يدوي")] } as const;
  return (
    <div className="space-y-6">
      <PageHeader title={L("Standards & compliance map", "خريطة المعايير والامتثال")} sub={L("The standards you hold RGS to, and where in the portal each one is enforced or evidenced. Open the linked page to see the live records.", "المعايير التي تلزمون RGS بها وأين تُطبق أو تُثبت في البوابة. افتحوا الصفحة المرتبطة لرؤية السجلات.")} />
      <div className="grid grid-cols-3 gap-3">
        {(["BUILT", "PARTIAL", "PROCESS"] as const).map((k) => <Kpi key={k} label={ST[k][1]} value={String(STANDARDS.filter((x) => x.status === k).length)} tone={k === "BUILT" ? "good" : k === "PARTIAL" ? "warn" : "neutral"} />)}
      </div>
      {fam.map((f) => (
        <Card key={f} title={f}>
          <Table head={[L("Reference", "المرجع"), L("Topic", "الموضوع"), L("How the portal supports it", "كيف تدعمه البوابة"), L("Status", "الحالة"), ""]}>
            {STANDARDS.filter((x) => x.family === f).map((x) => (
              <tr key={x.ref} className="border-t border-line">
                <Td className="whitespace-nowrap font-mono text-xs">{x.ref}</Td>
                <Td className="text-sm">{ar ? x.topicAr : x.topic}</Td>
                <Td className="text-sm text-slate-600">{ar ? x.howAr : x.how}</Td>
                <Td><Pill tone={ST[x.status][0]}>{ST[x.status][1]}</Pill></Td>
                <Td><Link href={x.href} className="text-xs text-brand">{L("Evidence", "الدليل")} →</Link></Td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
      <p className="text-xs text-slate-500">{L("Indicative mapping for the demo. Clause references are to be confirmed by RGS QA against the current editions in your contract. Certification is by the accredited bodies, not by this portal.", "ربط إرشادي للعرض. تؤكد الجودة في RGS المراجع مقابل الإصدارات في عقدكم. الشهادات تصدرها الجهات المعتمدة وليس البوابة.")}</p>
    </div>
  );
}
