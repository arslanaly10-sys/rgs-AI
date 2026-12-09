import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { setDeviceRegistered } from "@/app/actions/admin";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { AdminTabs } from "../AdminTabs";
import { none } from "@/lib/i18n";

export default async function Devices() {
  const s = await requireSession();
  if (isClient(s) || !["ADMIN", "RGS_MANAGER"].includes(s.user.role)) redirect("/admin");
  const ar = s.lang === "ar";
  const devices = await prisma.device.findMany({ include: { site: true }, orderBy: [{ registered: "asc" }, { kind: "asc" }, { id: "asc" }] });
  const blocked = await prisma.auditLog.findMany({ where: { action: "DEVICE_BLOCKED" }, orderBy: { at: "desc" }, take: 5 });
  return (
    <>
      <PageHeader title={ar ? "سجل الأجهزة" : "Device registry"} sub={ar ? "تتصل بالطبقة المقيدة الأجهزة المسجلة والمدارة فقط" : "Only registered, MDM-managed devices can reach the restricted tier"} />
      <AdminTabs active="devices" ar={ar} client={false} />
      <Card>
        <Table head={[ar ? "الجهاز" : "Device", ar ? "النوع" : "Kind", ar ? "الموقع" : "Site", "Ex", "MDM", ar ? "آخر ظهور" : "Last seen", ar ? "الحالة" : "Status", ""]}>
          {devices.map((d) => (
            <tr key={d.id} className={d.registered ? "" : "bg-red-50/60"}>
              <Td><div className="font-mono text-xs">{d.id}</div><div className="text-xs text-muted">{d.name}</div></Td>
              <Td className="text-xs">{d.kind.replace("_", " ")}</Td>
              <Td>{d.site?.code ?? none(s.lang)}</Td>
              <Td className="text-xs">{d.exRating ?? none(s.lang)}</Td>
              <Td>{d.mdm ? <Pill tone="good">MDM</Pill> : <Pill tone="bad">{ar ? "غير مُدار" : "unmanaged"}</Pill>}</Td>
              <Td className="text-xs">{fmtDateTime(d.lastSeen, s.lang)}</Td>
              <Td>{d.registered ? <Pill tone="good">{ar ? "مسجل" : "registered"}</Pill> : <Pill tone="bad">{ar ? "محظور" : "blocked"}</Pill>}</Td>
              <Td><form action={setDeviceRegistered.bind(null, d.id, !d.registered)}><Btn variant={d.registered ? "ghost" : "secondary"}>{d.registered ? (ar ? "إلغاء" : "Revoke") : (ar ? "تسجيل" : "Register")}</Btn></form></Td>
            </tr>
          ))}
        </Table>
      </Card>
      {blocked.length > 0 && (
        <Card title={ar ? "محاولات اتصال محظورة" : "Blocked connection attempts"} className="mt-4">
          <ul className="space-y-1 text-sm">{blocked.map((b) => <li key={b.id}><span className="font-mono text-xs">{b.entityId}</span>, {fmtDateTime(b.at, s.lang)} {b.badgeId && `(badge ${b.badgeId})`}</li>)}</ul>
        </Card>
      )}
    </>
  );
}
