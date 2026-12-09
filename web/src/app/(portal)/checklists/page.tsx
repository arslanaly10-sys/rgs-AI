import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Card, PageHeader, Pill } from "@/components/ui";
import { CHECKLISTS } from "@/lib/checklists";
import { SERVICES, svc, itpFor } from "@/lib/services";
import type { ServiceLine } from "@prisma/client";

const ITP_SYSTEMS: [ServiceLine, string, string][] = [
  ["INSULATION", "Hot service — mineral wool + aluminium jacket", "عزل ساخن"],
  ["INSULATION", "Cold service — cellular glass, vapour barrier", "عزل بارد"],
  ["FIREPROOFING", "Cementitious, galvanised mesh", "أسمنتي مع شبكة"],
  ["FIREPROOFING", "Intumescent epoxy", "إيبوكسي منتفخ"],
  ["WATERPROOFING", "Torch-on bituminous membrane", "غشاء بيتوميني"],
  ["WATERPROOFING", "Liquid PU membrane", "غشاء بولي يوريثان سائل"],
];

export default async function Checklists() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const used = await prisma.inspection.groupBy({ by: ["form"], _count: true });
  const uses = new Map(used.map((u) => [u.form, u._count]));
  const tests = await prisma.qaTest.groupBy({ by: ["kind", "result"], _count: true });
  const passRate = (kind: string) => {
    const t = tests.filter((x) => x.kind === kind && x.result !== "PENDING");
    const n = t.reduce((a, x) => a + x._count, 0);
    return n ? `${Math.round((t.filter((x) => x.result === "PASS").reduce((a, x) => a + x._count, 0) / n) * 100)} % ${L("pass", "نجاح")} · ${n}` : "";
  };
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Checklist & ITP templates", "قوالب قوائم الفحص وخطط الفحص")}
        sub={L(
          "The checklists RGS inspectors and supervisors fill in on the phone (offline in restricted areas). Critical items cannot be passed with a defect — the tag stays red. Each contract can load its own official forms; the ones below are demo templates, not any client's official forms.",
          "قوائم الفحص التي يملؤها المفتشون على الهاتف (دون اتصال في المناطق المقيدة). البنود الحرجة لا تمر مع عيب — تبقى البطاقة حمراء. هذه قوالب تجريبية وليست نماذج رسمية لأي عميل.",
        )}
      />
      <h2 className="text-sm font-semibold text-slate-600">{L("Scaffold inspection (7-day and after any change or weather event)", "فحص السقالات (كل 7 أيام وبعد أي تغيير أو حدث جوي)")}</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        {Object.entries(CHECKLISTS).map(([k, c]) => (
          <Card key={k} title={ar ? c.ar : c.en} actions={<Pill tone="info">{uses.get(c.form) ?? 0} {L("uses", "استخدام")}</Pill>}>
            <ol className="list-decimal space-y-1 ps-5 text-sm">
              {c.items.map((i) => <li key={i.id}>{ar ? i.ar : i.en} {i.critical && <span className="ms-1 rounded bg-red-50 px-1 text-[10px] font-semibold text-tred">{L("critical", "حرج")}</span>}</li>)}
            </ol>
          </Card>
        ))}
      </div>
      <h2 className="text-sm font-semibold text-slate-600">{L("Inspection & test plans by service and system", "خطط الفحص والاختبار حسب الخدمة والنظام")}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {ITP_SYSTEMS.map(([sv, sys, sysAr]) => (
          <Card key={sys} title={`${svc(sv, s.lang)} — ${ar ? sysAr : sys}`}>
            <table className="w-full text-sm">
              <tbody>
                {itpFor(sv, sys).map((t, i) => (
                  <tr key={t.kind} className="border-t border-line align-top">
                    <td className="py-1.5 pe-2 text-xs text-slate-400">{i + 1}</td>
                    <td className="py-1.5 pe-2"><div className="font-medium">{ar ? t.nameAr : t.name}</div><div className="text-xs text-slate-500">{t.criteria}</div><div className="text-[11px] text-slate-400">{passRate(t.kind)}</div></td>
                    <td className="py-1.5 text-end">
                      {t.hold && <Pill tone="bad">{L("hold", "توقف")}</Pill>} {t.witness && <Pill tone="info">{L("client witness", "شهادة العميل")}</Pill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 h-1 rounded" style={{ background: SERVICES[sv].color }} />
          </Card>
        ))}
      </div>
    </div>
  );
}
