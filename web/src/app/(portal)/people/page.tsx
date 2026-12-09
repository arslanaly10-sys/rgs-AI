import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDate, fmtDateTime } from "@/components/ui";
import { inviteUser, setUserActive, setClientRole, setUserSites, confirmAccessReview } from "@/app/actions/admin";
import { none } from "@/lib/i18n";

const ROLES: [string, string, string][] = [["viewer", "Viewer", "مشاهد"], ["requester", "Requester", "مقدم طلبات"], ["approver", "Approver", "معتمِد"], ["finance", "Finance", "المالية"], ["site_inspector", "Site inspector", "مفتش موقع"]];
const CAN: [string, string, string[]][] = [
  ["See progress, tags, photos, reports", "عرض التقدم والبطاقات والصور والتقارير", ["viewer", "requester", "approver", "finance", "site_inspector", "admin"]],
  ["Raise requests, tickets and instructions", "رفع الطلبات والتذاكر والتعليمات", ["requester", "approver", "site_inspector", "admin"]],
  ["Approve quotes, variations, sign-offs, handover", "اعتماد العروض والأوامر التغييرية والتسليم", ["approver", "admin"]],
  ["Certify valuations, approve invoices for payment", "اعتماد المستخلصات والفواتير للدفع", ["finance", "approver", "admin"]],
  ["Co-sign scaffold inspections at the terminal", "التوقيع المشترك على الفحوصات", ["site_inspector"]],
  ["Invite people and set their access", "دعوة الأشخاص وتحديد صلاحياتهم", ["admin"]],
];

export default async function People() {
  const s = await requireSession();
  if (s.user.role !== "CLIENT_ADMIN") redirect("/");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const users = await prisma.user.findMany({ where: { orgId: s.user.orgId }, orderBy: [{ active: "desc" }, { name: "asc" }] });
  const sites = await prisma.site.findMany({ where: { contract: { clientId: s.user.orgId } }, select: { id: true, code: true } });
  const review = (await prisma.setting.findUnique({ where: { key: `access-review:${s.user.orgId}` } }))?.value.split("|");
  const lastLogin = await prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { in: users.map((u) => u.id) } }, _max: { at: true } }).catch(() => []);
  const seen = Object.fromEntries(lastLogin.map((r) => [r.userId, r._max.at]));
  const reviewDue = !review || Date.now() - new Date(review[0]).getTime() > 90 * 86_400_000;
  const roleName = (r: string | null) => (r === "admin" ? L("Admin", "مدير") : ROLES.find((x) => x[0] === r)?.[ar ? 2 : 1] ?? r ?? none(s.lang));
  return (
    <div className="space-y-6">
      <PageHeader title={L("People & access", "الأشخاص والصلاحيات")} sub={L(
        `You decide who at ${s.user.org.name} sees and signs what. Invite colleagues, give each the smallest role they need, limit them to the sites they work on, and switch them off the day they leave. Every change is sealed in the audit trail; RGS cannot add people to your organisation.`,
        `أنتم تقررون من في ${s.user.org.name} يرى ويوقع ماذا. ادعوا الزملاء وامنحوا كل شخص أقل دور يحتاجه وحددوا مواقعه وأوقفوا حسابه يوم مغادرته. كل تغيير مسجل؛ ولا يمكن لـ RGS إضافة أشخاص إلى جهتكم.`)} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Active people", "أشخاص نشطون")} value={String(users.filter((u) => u.active).length)} />
        <Kpi label={L("Can approve", "يمكنهم الاعتماد")} value={String(users.filter((u) => u.active && ["approver", "admin"].includes(u.clientRole ?? "")).length)} />
        <Kpi label={L("Switched off", "موقوفون")} value={String(users.filter((u) => !u.active).length)} />
        <Kpi label={L("Quarterly access review", "مراجعة الصلاحيات الربعية")} value={reviewDue ? L("Due", "مستحقة") : L("Done", "تمت")} sub={review ? `${fmtDate(new Date(review[0]), s.lang)}, ${review[1]}` : L("never done", "لم تتم")} tone={reviewDue ? "warn" : "good"} />
      </div>
      <Card title={L("Invite a colleague", "دعوة زميل")}>
        <form action={inviteUser} className="grid gap-2 text-sm md:grid-cols-5">
          <input name="name" required placeholder={L("Full name", "الاسم الكامل")} className="rounded border border-line px-2 py-1.5" />
          <input name="email" type="email" required placeholder={L("Work email", "البريد الوظيفي")} className="rounded border border-line px-2 py-1.5" />
          <select name="clientRole" defaultValue="viewer" className="rounded border border-line px-2 py-1.5" aria-label={L("Role", "الدور")}>{ROLES.map(([v, en, a]) => <option key={v} value={v}>{ar ? a : en}</option>)}</select>
          <fieldset className="flex flex-wrap items-center gap-2 text-xs"><legend className="sr-only">{L("Sites", "المواقع")}</legend>{sites.map((x) => <label key={x.id} className="flex items-center gap-1"><input type="checkbox" name="siteIds" value={x.id} defaultChecked />{x.code}</label>)}</fieldset>
          <Btn>{L("Send invite", "إرسال الدعوة")}</Btn>
        </form>
        <p className="mt-2 text-xs text-muted">{L("They sign in with your company single sign-on (simulated in the demo). No passwords are created or emailed.", "يدخلون بنظام الدخول الموحد لشركتكم (محاكاة في العرض). لا تُنشأ كلمات مرور.")}</p>
      </Card>
      <Card title={L("People", "الأشخاص")}>
        <Table head={[L("Person", "الشخص"), L("Role", "الدور"), L("Sites", "المواقع"), L("Last activity", "آخر نشاط"), ""]}>
          {users.map((u) => {
            const self = u.id === s.user.id;
            return (
              <tr key={u.id} className={`border-t border-line ${u.active ? "" : "opacity-50"}`}>
                <Td><div className="font-medium">{ar ? u.nameAr : u.name}</div><div className="text-xs text-muted">{u.email}, {u.title}</div>{u.invitedBy && <div className="text-[11px] text-muted">{L("invited by", "دعاه")} {u.invitedBy}</div>}</Td>
                <Td>{self || u.role === "CLIENT_ADMIN" ? <Pill tone="info">{roleName(u.clientRole)}</Pill> : (
                  <form action={setClientRole.bind(null, u.id)} className="flex gap-1">
                    <select name="clientRole" defaultValue={u.clientRole ?? "viewer"} className="rounded border border-line px-1 py-0.5 text-xs" aria-label={L("Role", "الدور")}>{ROLES.map(([v, en, a]) => <option key={v} value={v}>{ar ? a : en}</option>)}</select>
                    <Btn variant="secondary" className="!px-2 !py-0.5 text-xs">{L("Set", "حفظ")}</Btn>
                  </form>
                )}</Td>
                <Td>{self ? <span className="text-xs">{L("all", "الكل")}</span> : (
                  <form action={setUserSites.bind(null, u.id)} className="flex flex-wrap items-center gap-1 text-xs">
                    {sites.map((x) => <label key={x.id} className="flex items-center gap-0.5"><input type="checkbox" name="siteIds" value={x.id} defaultChecked={!u.siteIds.length || u.siteIds.includes(x.id)} />{x.code}</label>)}
                    <Btn variant="ghost" className="!px-1 !py-0 text-xs">{L("Save", "حفظ")}</Btn>
                  </form>
                )}</Td>
                <Td className="text-xs">{seen[u.id] ? fmtDateTime(seen[u.id], s.lang) : <span className="text-muted">{L("not yet", "لم يدخل")}</span>}</Td>
                <Td>{!self && <form action={setUserActive.bind(null, u.id, !u.active)}><Btn variant={u.active ? "danger" : "secondary"} className="!px-2 !py-0.5 text-xs">{u.active ? L("Switch off", "إيقاف") : L("Reactivate", "إعادة تفعيل")}</Btn></form>}</Td>
              </tr>
            );
          })}
        </Table>
        <form action={confirmAccessReview} className="mt-3 flex items-center gap-3 border-t border-line pt-3 text-sm">
          <span>{L("I have checked every person above still needs their access.", "راجعت أن كل شخص أعلاه ما زال يحتاج صلاحياته.")}</span>
          <Btn variant="secondary">{L("Confirm access review", "تأكيد المراجعة")}</Btn>
          <span className="text-xs text-muted">NCA ECC 2-2-3, SACS-002</span>
        </form>
      </Card>
      <Card title={L("What each role can do", "صلاحيات كل دور")}>
        <Table head={["", ...ROLES.map((r) => (ar ? r[2] : r[1])), L("Admin", "مدير")]}>
          {CAN.map(([en, a, who]) => (
            <tr key={en} className="border-t border-line">
              <Td className="text-sm">{ar ? a : en}</Td>
              {[...ROLES.map((r) => r[0]), "admin"].map((r) => <Td key={r} className="text-center">{who.includes(r) ? <span aria-label={L("yes", "نعم")}>✓</span> : <span className="sr-only">{L("no", "لا")}</span>}</Td>)}
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
