import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { Card, PageHeader } from "@/components/ui";
import { ContactCard } from "@/components/blocks";

// Which RGS people stand behind which client site (escalation ladder).
const RGS_FOR: Record<string, string[]> = {
  aramco: ["u-sup", "u-pm", "u-qa", "u-hse", "u-qs", "u-mgr", "u-gm"], sadara: ["u-pm", "u-qa", "u-hse", "u-qs", "u-mgr", "u-gm"],
  sabic: ["u-mgr", "u-qa", "u-qs", "u-gm"], saipem: ["u-mgr", "u-hse", "u-qs", "u-gm"], ports: ["u-mgr", "u-gm"], dev: ["u-pm", "u-hse", "u-qs", "u-gm"],
};

export default async function Contacts() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const sel = { id: true, name: true, nameAr: true, title: true, email: true, phone: true, escalation: true, orgId: true, org: { select: { name: true } } } as const;
  const rgs = await prisma.user.findMany({ where: { orgId: "rgs", active: true, ...(client ? { id: { in: RGS_FOR[s.user.orgId] ?? [] } } : {}) }, select: sel, orderBy: [{ escalation: "asc" }, { name: "asc" }] });
  const mine = client
    ? await prisma.user.findMany({ where: { orgId: s.user.orgId, active: true }, select: sel, orderBy: { escalation: "asc" } })
    : await prisma.user.findMany({ where: { orgId: { not: "rgs" }, active: true }, select: sel, orderBy: [{ orgId: "asc" }, { escalation: "asc" }] });
  const sites = await prisma.site.findMany({ where: { id: { in: await visibleSiteIds(s) } }, select: { code: true, name: true } });
  const ladder = [1, 2, 3].map((lvl) => ({ lvl, people: rgs.filter((u) => u.escalation === lvl) }));
  const toP = (u: (typeof rgs)[number]) => ({ ...u, phone: u.phone || "+966 13 000 0000", org: u.org.name });
  const LVL: Record<number, [string, string, string, string]> = {
    1: ["Level 1 — first call", "المستوى 1 — الاتصال الأول", "Day-to-day site questions. Answer within 30 minutes in working hours.", "أسئلة الموقع اليومية. رد خلال 30 دقيقة."],
    2: ["Level 2 — managers", "المستوى 2 — المدراء", "If level 1 has not fixed it within a day, or for anything commercial or HSE.", "إذا لم يُحل خلال يوم، أو لأي أمر تجاري أو سلامة."],
    3: ["Level 3 — executive", "المستوى 3 — الإدارة العليا", "Contract-level issues. The GM calls back the same day.", "قضايا على مستوى العقد. يعاود المدير العام الاتصال في نفس اليوم."],
  };
  return (
    <div className="space-y-6">
      <PageHeader title={L("Contact directory", "دليل جهات الاتصال")} sub={client
        ? L(`Who to call at RGS for ${sites.map((x) => x.code).join(", ")} — in the order to call them. Phone, email and WhatsApp are one tap away; the support desk is open 24/7 for P1 safety issues.`, `من تتصل به في RGS لمواقعكم — بالترتيب. الهاتف والبريد وواتساب بنقرة واحدة؛ ومكتب الدعم متاح 24/7 لمسائل السلامة.`)
        : L("RGS escalation ladder and every client contact, by organisation.", "سلم التصعيد في RGS وكل جهات اتصال العملاء حسب الجهة.")} />
      <Card title={L("RGS escalation ladder", "سلم التصعيد في RGS")}>
        <div className="grid gap-4 lg:grid-cols-3">
          {ladder.map(({ lvl, people }) => (
            <div key={lvl}>
              <div className="font-semibold">{LVL[lvl][ar ? 1 : 0]}</div>
              <p className="mb-2 text-xs text-slate-500">{LVL[lvl][ar ? 3 : 2]}</p>
              <div className="space-y-2">{people.map((u) => <ContactCard key={u.id} c={toP(u)} lang={s.lang} />)}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm"><b>{L("24/7 emergency (P1 safety)", "طوارئ 24/7 (سلامة P1)")}:</b> <span dir="ltr">+966 13 000 0911</span> · {L("or raise a P1 ticket — the duty manager is phoned automatically.", "أو ارفع تذكرة P1 — يُتصل بمدير المناوبة تلقائياً.")}</div>
      </Card>
      <Card title={client ? L("Your team on the portal", "فريقكم على البوابة") : L("Client contacts", "جهات اتصال العملاء")}>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{mine.map((u) => <ContactCard key={u.id} c={toP(u)} lang={s.lang} />)}</div>
      </Card>
      <p className="text-xs text-slate-500">{L("Demo: names, emails and phone numbers are fictional.", "عرض تجريبي: الأسماء والبريد والهواتف وهمية.")}</p>
    </div>
  );
}
