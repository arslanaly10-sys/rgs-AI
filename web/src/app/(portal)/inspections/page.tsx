import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, Empty, TagPill, fmtDate, fmtDateTime } from "@/components/ui";
import { SERVICES, svc } from "@/lib/services";
import { witnessTest } from "@/app/actions/services";
import { none } from "@/lib/i18n";


export default async function Inspections() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const now = Date.now();
  const soon = new Date(now + 2 * 86_400_000);
  const [scaff, recent, tests, users] = await Promise.all([
    prisma.scaffold.findMany({ where: { siteId: { in: siteIds }, status: { notIn: ["DISMANTLED", "REQUESTED", "DESIGN_PENDING", "DESIGN_APPROVED"] } }, include: { site: true } }),
    prisma.inspection.findMany({ where: { scaffold: { siteId: { in: siteIds } } }, include: { scaffold: { include: { site: true } } }, orderBy: { signedAt: "desc" }, take: 15 }),
    prisma.qaTest.findMany({ where: { package: { siteId: { in: siteIds } } }, include: { package: { include: { site: true } } }, orderBy: [{ seq: "asc" }] }),
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);
  const who = new Map(users.map((u) => [u.id, u.name]));
  const due = scaff
    .filter((x) => x.inspectionDue || (x.tagExpiresAt && x.tagExpiresAt < soon) || x.tagColor === "RED")
    .sort((a, b) => (a.tagExpiresAt?.getTime() ?? 0) - (b.tagExpiresAt?.getTime() ?? 0));
  // next ITP step per package: first test not yet passed
  const pkgIds = [...new Set(tests.map((t) => t.packageId))];
  const next = pkgIds.map((id) => tests.filter((t) => t.packageId === id).find((t) => t.result !== "PASS")).filter(Boolean) as typeof tests;
  const toWitness = tests.filter((t) => t.clientWitness && t.result === "PASS" && !t.witnessedBy);
  const fails = tests.filter((t) => t.result === "FAIL");
  const done = tests.filter((t) => t.result !== "PENDING");
  const firstPass = done.length ? Math.round((done.filter((t) => t.result === "PASS").length / done.length) * 100) : 100;
  const witness = client && s.user.clientRole !== "owner_viewer" && ["CLIENT_INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP"].includes(s.user.role);
  const lastWeek = recent.filter((r) => r.signedAt.getTime() > now - 7 * 86_400_000).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Inspections & tests", "الفحوصات والاختبارات")}
        sub={L(
          "Scaffold inspections and every ITP test across insulation, fireproofing and waterproofing: what is due, what failed, and the hold and witness points waiting for your inspector. The ITP scheduler agent books witness slots and reminds both sides.",
          "فحوصات السقالات وكل اختبارات خطط الفحص: المستحق والفاشل ونقاط التوقف والشهادة بانتظار مفتشكم. يحجز وكيل الجدولة مواعيد الشهادة ويذكّر الطرفين.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label={L("Scaffold inspections due", "فحوصات سقالات مستحقة")} value={String(due.length)} sub={L("expiring in 48 h, due or red", "تنتهي خلال 48 ساعة أو مستحقة أو حمراء")} tone={due.some((x) => x.tagColor === "RED") ? "bad" : due.length ? "warn" : "good"} />
        <Kpi label={L("Inspections signed (7 d)", "فحوصات موقعة (7 أيام)")} value={String(lastWeek)} />
        <Kpi label={L("Waiting for client witness", "بانتظار شهادة العميل")} value={String(toWitness.length)} tone={toWitness.length ? "warn" : "good"} href="/signoffs" />
        <Kpi label={L("Failed tests open", "اختبارات فاشلة")} value={String(fails.length)} tone={fails.length ? "bad" : "good"} />
        <Kpi label={L("ITP first-time pass", "النجاح من أول مرة")} value={`${firstPass} %`} tone={firstPass >= 90 ? "good" : "warn"} />
      </div>

      {toWitness.length > 0 && (
        <Card title={L("Hold & witness points waiting for the client", "نقاط التوقف والشهادة بانتظار العميل")}>
          <ul className="divide-y divide-line">
            {toWitness.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: SERVICES[t.package.service].color }} aria-hidden />
                <Link href={`/services/${t.packageId}`} className="font-mono text-xs text-brand">{t.package.number}</Link>
                <span className="font-medium">{ar ? t.nameAr : t.name}</span>
                {t.holdPoint && <Pill tone="bad">{L("hold point: work stopped", "نقطة توقف: العمل متوقف")}</Pill>}
                <span className="text-xs text-muted">{t.package.site.code}, {t.value ?? ""}, {L("passed by RGS", "نجح لدى RGS")} {fmtDate(t.at, s.lang)}</span>
                <span className="ms-auto">{witness && <form action={witnessTest.bind(null, t.id)}><Btn>{L("Sign as witnessed", "توقيع الشهادة")}</Btn></form>}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("Scaffolds needing inspection", "سقالات تحتاج فحصاً")}>
          {due.length ? (
            <Table head={[L("Tag", "البطاقة"), L("Where", "الموقع"), L("Tag", "اللون"), L("Expires", "تنتهي"), L("Why", "السبب")]}>
              {due.map((x) => (
                <tr key={x.id} className="border-t border-line">
                  <Td><Link href={`/scaffolds/${x.id}`} className="font-mono text-xs text-brand">{x.tagNo}</Link><div className="text-xs text-muted">{x.site.code}</div></Td>
                  <Td className="text-xs">{ar ? x.locationAr : x.location}</Td>
                  <Td><TagPill color={x.tagColor} text={x.tagColor.toLowerCase()} /></Td>
                  <Td className={`text-xs ${x.tagExpiresAt && x.tagExpiresAt.getTime() < now ? "font-semibold text-tred" : ""}`}>{x.tagExpiresAt ? fmtDateTime(x.tagExpiresAt, s.lang) : none(s.lang)}</Td>
                  <Td className="text-xs">{x.inspectionReason ?? (x.tagColor === "RED" ? L("failed last inspection", "فشل في آخر فحص") : L("7-day re-inspection", "إعادة فحص كل 7 أيام"))}</Td>
                </tr>
              ))}
            </Table>
          ) : <Empty>{L("All scaffolds in date.", "كل السقالات ضمن المدة.")}</Empty>}
        </Card>
        <Card title={L("Next ITP step per package", "الخطوة التالية في خطة الفحص لكل حزمة")}>
          {next.length ? (
            <Table head={[L("Package", "الحزمة"), L("Next test", "الاختبار التالي"), L("Acceptance", "معيار القبول"), ""]}>
              {next.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <Td><Link href={`/services/${t.packageId}`} className="font-mono text-xs text-brand">{t.package.number}</Link><div className="text-xs text-muted">{t.package.site.code}, {svc(t.package.service, s.lang)}</div></Td>
                  <Td>{ar ? t.nameAr : t.name}</Td>
                  <Td className="text-xs text-slate-600">{t.criteria}</Td>
                  <Td>{t.result === "FAIL" ? <Pill tone="bad">{L("failed", "فشل")}</Pill> : t.holdPoint ? <Pill tone="warn">{L("hold", "توقف")}</Pill> : t.clientWitness ? <Pill tone="info">{L("witness", "شهادة")}</Pill> : null}</Td>
                </tr>
              ))}
            </Table>
          ) : <Empty>{L("No open ITP steps.", "لا خطوات مفتوحة.")}</Empty>}
        </Card>
      </div>

      <Card title={L("Recent scaffold inspections (sealed, signed on device)", "أحدث فحوصات السقالات (مختومة وموقعة على الجهاز)")}>
        <Table head={[L("When", "الوقت"), L("Tag", "البطاقة"), L("Form", "النموذج"), L("Result", "النتيجة"), L("Inspector", "المفتش"), L("Co-signed", "التوقيع المشترك"), L("Notes", "ملاحظات")]}>
          {recent.map((r) => (
            <tr key={r.id} className="border-t border-line">
              <Td className="text-xs">{fmtDateTime(r.signedAt, s.lang)}{r.offline && <div><Pill tone="restricted">{L("offline, synced", "دون اتصال، تمت المزامنة")}</Pill></div>}</Td>
              <Td><Link href={`/scaffolds/${r.scaffoldId}`} className="font-mono text-xs text-brand">{r.scaffold.tagNo}</Link><div className="text-xs text-muted">{r.scaffold.site.code}</div></Td>
              <Td className="text-xs">{r.form}</Td>
              <Td><TagPill color={r.result} text={r.result.toLowerCase()} /></Td>
              <Td className="text-xs">{who.get(r.inspectorId) ?? r.inspectorId}{r.deviceId && <div className="font-mono text-[11px] text-muted">{r.deviceId}</div>}</Td>
              <Td className="text-xs">{r.coSignedById ? `${who.get(r.coSignedById) ?? ""}${r.coSignedAt ? `, ${fmtDate(r.coSignedAt, s.lang)}` : ""}` : none(s.lang)}</Td>
              <Td className="max-w-xs text-xs text-slate-600">{r.notes}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
