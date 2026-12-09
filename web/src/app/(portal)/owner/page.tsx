import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { siteHealth } from "@/lib/health";
import { cuiFor } from "@/lib/cui";
import { Card, Kpi, PageHeader, Table, Td, Pill, fmtDate } from "@/components/ui";
import { RagPill } from "@/components/blocks";
import { SERVICES, SERVICE_ORDER, svc } from "@/lib/services";
import { ShieldCheck } from "lucide-react";

/** The asset owner's lens: what was built into the plant, how safely, to what quality, and what protects it —
 *  never the commercial terms between RGS and the EPC contractor. */
export default async function OwnerView() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const ownerSites = isClient(s) ? (await prisma.site.findMany({ where: { id: { in: siteIds }, ownerId: s.user.orgId }, select: { id: true } })).map((x) => x.id) : [];
  const ids = ownerSites.length ? ownerSites : siteIds;
  const rows = await siteHealth(prisma, ids, { commercial: false });
  const [pkgs, tags, docs, incidents, ncrs] = await Promise.all([
    prisma.workPackage.findMany({ where: { siteId: { in: ids } }, include: { tests: true, site: true } }),
    prisma.assetTag.findMany({ where: { siteId: { in: ids }, status: { not: "REMOVED" } } }),
    prisma.docRecord.findMany({ where: { siteId: { in: ids }, kind: { in: ["CERTIFICATE", "HANDOVER", "ITP", "REPORT"] }, status: { not: "SUPERSEDED" } }, orderBy: { issuedAt: "desc" }, take: 12 }),
    prisma.incident.findMany({ where: { siteId: { in: ids }, at: { gte: new Date(Date.now() - 90 * 86_400_000) } } }),
    prisma.ncr.findMany({ where: { siteId: { in: ids } } }),
  ]);
  const zones = new Map((await prisma.zone.findMany({ where: { siteId: { in: ids } } })).map((z) => [z.id, z]));
  const wet = new Set([...ncrs.filter((n) => n.status !== "CLOSED").map((n) => n.ref)].filter(Boolean));
  const cui = tags.filter((t) => t.service === "INSULATION").map((t) => cuiFor(t, wet, zones.get(t.zoneId ?? "")?.deviceRule === "NO_ELECTRONICS"));
  const built = SERVICE_ORDER.filter((k) => k !== "SCAFFOLDING").map((k) => {
    const list = pkgs.filter((p) => p.service === k);
    return { k, qty: list.reduce((a, p) => a + Math.min(p.doneQty, p.plannedQty), 0), planned: list.reduce((a, p) => a + p.plannedQty, 0), handed: list.filter((p) => p.status === "HANDED_OVER").length, n: list.length, tags: tags.filter((t) => t.service === k).length };
  });
  const tested = pkgs.flatMap((p) => p.tests);
  const firstPass = tested.length ? Math.round((tested.filter((t) => t.result === "PASS").length / tested.length) * 100) : 100;
  const recordable = incidents.filter((i) => ["MEDICAL_TREATMENT", "RESTRICTED_WORK", "LTI"].includes(i.kind)).length;
  return (
    <div className="space-y-6">
      <PageHeader backdrop="waves"
        title={L("Asset owner view", "عرض مالك الأصل")}
        sub={ownerSites.length
          ? L("You own the plant; RGS works for your EPC contractor. You see what goes into your asset — scope, quality, safety and the integrity record — but never the commercial terms between RGS and the contractor.", "أنتم مالكو المنشأة وRGS تعمل لدى مقاول EPC. ترون ما يدخل في أصلكم — النطاق والجودة والسلامة وسجل السلامة الهيكلية — دون الشروط التجارية بين RGS والمقاول.")
          : L("How your projects look to the people who will own and operate the plant for the next 25 years: what was built in, how it was tested, and what protects it. No commercials on this page.", "كيف تبدو مشاريعكم لمن سيمتلك المنشأة ويشغلها 25 عاماً: ما بُني وكيف اختُبر وما يحميه. لا بيانات تجارية هنا.")}
      />
      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        {L("Commercial data (rates, claims, invoices, variations) is withheld by role — enforced on the server, not just hidden in the menu.", "البيانات التجارية محجوبة حسب الدور — يُطبق ذلك على الخادم وليس بإخفاء القائمة فقط.")}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Items tagged in your plant", "البنود الموسومة في منشأتكم")} value={String(tags.length)} sub={L("each with a sealed read history", "لكل منها سجل قراءة مختوم")} href="/tags" />
        <Kpi label={L("ITP tests passed first time", "اختبارات ناجحة من أول مرة")} value={`${firstPass} %`} tone={firstPass >= 90 ? "good" : "warn"} />
        <Kpi label={L("Recordable injuries (90 d)", "إصابات مسجلة (90 يوماً)")} value={String(recordable)} tone={recordable ? "bad" : "good"} sub={`${incidents.length} ${L("reports incl. near misses", "بلاغ مع الحوادث الوشيكة")}`} href="/hse" />
        <Kpi label={L("Insulated items at CUI risk", "بنود معرضة للتآكل تحت العزل")} value={String(cui.filter((c) => c.level === "RISK").length)} tone={cui.some((c) => c.level === "RISK") ? "warn" : "good"} href="/cui" />
      </div>
      <Card title={L("What has been built into your asset", "ما بُني في أصلكم")}>
        <div className="grid gap-3 md:grid-cols-3">
          {built.map((b) => (
            <div key={b.k} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: SERVICES[b.k].color }} />{svc(b.k, s.lang)}</div>
              <div className="mt-1 text-2xl font-semibold">{Math.round(b.qty).toLocaleString("en-US")} <span className="text-sm font-normal text-slate-500">{SERVICES[b.k].unit}</span></div>
              <div className="text-xs text-slate-500">{L("of", "من")} {Math.round(b.planned).toLocaleString("en-US")} {SERVICES[b.k].unit} · {b.n} {L("packages", "حزم")} · {b.handed} {L("handed over", "مسلّمة")} · {b.tags} {L("tags", "بطاقات")}</div>
            </div>
          ))}
        </div>
      </Card>
      <Card title={L("Projects", "المشاريع")}>
        <Table head={[L("Project", "المشروع"), L("Progress", "التقدم"), L("Safety", "السلامة"), L("Quality", "الجودة"), L("Schedule", "الجدول"), L("Scaffolds", "السقالات")]}>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-line">
              <Td><Link href={`/projects/${r.id}`} className="font-medium text-brand">{r.code}</Link><div className="text-xs text-slate-500">{ar ? r.nameAr : r.name}</div></Td>
              <Td>{r.progressPct} %</Td>
              {(["safety", "quality", "schedule", "scaffolds"] as const).map((k) => <Td key={k}><RagPill rag={r[k].rag} lang={s.lang} text={r[k].value} /></Td>)}
            </tr>
          ))}
        </Table>
      </Card>
      <Card title={L("Integrity record — certificates, ITPs and reports you will keep", "سجل السلامة الهيكلية — الشهادات وخطط الفحص والتقارير")}>
        <Table head={[L("Document", "المستند"), L("Type", "النوع"), L("Status", "الحالة"), L("Issued", "الإصدار")]}>
          {docs.map((d) => (
            <tr key={d.id} className="border-t border-line">
              <Td><div className="font-mono text-xs text-slate-500">{d.number} rev {d.rev}</div>{d.title}</Td>
              <Td className="text-xs">{d.kind.toLowerCase()}</Td>
              <Td><Pill tone={d.status.startsWith("APPROVED") ? "good" : d.status === "IFR" ? "warn" : "neutral"}>{d.code || d.status.toLowerCase()}</Pill></Td>
              <Td className="text-xs">{fmtDate(d.issuedAt, s.lang)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
