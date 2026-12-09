import { redirect } from "next/navigation";
import { RotateCcw, UserPlus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { inviteUser, setUserActive, setClientRole, resetDemo } from "@/app/actions/admin";
import { Btn, Card, PageHeader, Pill, Table, Td } from "@/components/ui";
import { AdminTabs } from "./AdminTabs";
import { none } from "@/lib/i18n";

const CLIENT_ROLES = [["viewer", "Viewer", "مشاهد"], ["approver", "Approver", "معتمِد"], ["requester", "Requester", "مقدم طلبات"], ["finance", "Finance (invoices)", "المالية (الفواتير)"], ["site_inspector", "Site inspector (terminal co-sign)", "مفتش موقع (توقيع مشترك)"]] as const;
const RGS_ROLES = ["SUPERVISOR", "INSPECTOR", "HR", "STOREKEEPER", "RGS_MANAGER"];

export default async function Admin() {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER", "CLIENT_ADMIN"].includes(s.user.role)) redirect("/");
  const ar = s.lang === "ar";
  const client = isClient(s);
  const canEdit = s.user.role === "ADMIN" || s.user.role === "CLIENT_ADMIN";
  const users = await prisma.user.findMany({ where: client ? { orgId: s.user.orgId } : {}, include: { org: true }, orderBy: [{ orgId: "asc" }, { role: "asc" }] });
  const sites = client ? await prisma.site.findMany({ where: { contract: { clientId: s.user.orgId } } }) : [];
  return (
    <>
      <PageHeader title={ar ? "الإدارة" : "Administration"}
        sub={client ? (ar ? `إدارة مستخدمي ${s.user.org.name}: يتحكم مسؤول العميل في مستخدميه` : `Manage ${s.user.org.name} users: the client admin controls their own people`) : (ar ? "المستخدمون والأجهزة والمزامنة" : "Users, devices and sync")}
        actions={!client ? <form action={resetDemo}><Btn variant="secondary"><RotateCcw className="h-4 w-4" />{ar ? "إعادة ضبط بيانات العرض" : "Reset demo data"}</Btn></form> : undefined} />
      <AdminTabs active="users" ar={ar} client={client} />
      {canEdit && (
        <Card title={ar ? "دعوة مستخدم" : "Invite a user"} className="mb-4">
          <form action={inviteUser} className="flex flex-wrap items-end gap-2 text-sm">
            <label>{ar ? "الاسم" : "Name"}<input name="name" required className="mt-1 block rounded border border-line px-2 py-1" /></label>
            <label>{ar ? "البريد" : "Email"}<input name="email" type="email" required className="mt-1 block rounded border border-line px-2 py-1" /></label>
            {client ? (
              <>
                <label>{ar ? "الدور" : "Client role"}<select name="clientRole" className="mt-1 block rounded border border-line px-2 py-1">{CLIENT_ROLES.map(([v, en, a]) => <option key={v} value={v}>{ar ? a : en}</option>)}</select></label>
                <fieldset className="flex gap-2">{sites.map((x) => <label key={x.id} className="flex items-center gap-1 text-xs"><input type="checkbox" name="siteIds" value={x.id} />{x.code}</label>)}</fieldset>
              </>
            ) : (
              <label>{ar ? "الدور" : "Role"}<select name="role" className="mt-1 block rounded border border-line px-2 py-1">{RGS_ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
            )}
            <Btn><UserPlus className="h-4 w-4" />{ar ? "دعوة" : "Invite"}</Btn>
            <span className="text-xs text-muted">{ar ? "الدخول عبر الدخول الموحد للشركة (محاكاة)." : "Sign-in via company SSO (simulated)."}</span>
          </form>
        </Card>
      )}
      <Card>
        <Table head={[ar ? "المستخدم" : "User", ar ? "المؤسسة" : "Organisation", ar ? "الدور" : "Role", ar ? "البطاقة" : "Badge", ar ? "المواقع" : "Sites", ar ? "الحالة" : "Status", ""]}>
          {users.map((u) => (
            <tr key={u.id} className={u.active ? "" : "opacity-50"}>
              <Td><div className="font-medium">{ar ? u.nameAr : u.name}</div><div className="text-xs text-muted">{u.email}</div></Td>
              <Td>{u.org.name}</Td>
              <Td>
                <Pill tone={u.org.type === "RGS" ? "info" : "neutral"}>{u.role}</Pill>
                {u.clientRole && (canEdit && client && u.role !== "CLIENT_ADMIN" ? (
                  <form action={setClientRole.bind(null, u.id)} className="mt-1 flex gap-1">
                    <select name="clientRole" defaultValue={u.clientRole} className="rounded border border-line px-1 py-0.5 text-xs">{CLIENT_ROLES.map(([v, en, a]) => <option key={v} value={v}>{ar ? a : en}</option>)}</select>
                    <button className="text-xs text-brand underline">{ar ? "حفظ" : "Save"}</button>
                  </form>
                ) : <div className="mt-1 text-xs text-muted">{u.clientRole}</div>)}
              </Td>
              <Td className="font-mono text-xs">{u.badgeId}</Td>
              <Td className="text-xs">{u.siteIds.join(", ") || none(s.lang)}</Td>
              <Td><Pill tone={u.active ? "good" : "neutral"}>{u.active ? (ar ? "نشط" : "active") : (ar ? "معطل" : "inactive")}</Pill></Td>
              <Td>{canEdit && u.id !== s.user.id && <form action={setUserActive.bind(null, u.id, !u.active)}><Btn variant="ghost">{u.active ? (ar ? "تعطيل" : "Deactivate") : (ar ? "تفعيل" : "Reactivate")}</Btn></form>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
