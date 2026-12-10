import Link from "next/link";
import { redirect } from "next/navigation";
import { Wifi, WifiOff, RefreshCw } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { setSiteOnline, syncSite, resolveOffline } from "@/app/actions/admin";
import { Btn, Card, PageHeader, Pill, TagPill, fmtDateTime } from "@/components/ui";
import { AdminTabs } from "../AdminTabs";

type P = { scaffoldId: string; tagNo: string; result: string; notes: string; signedAt: string; deviceId: string; source?: string };

export default async function Sync() {
  const s = await requireSession();
  if (isClient(s)) redirect("/admin");
  const ar = s.lang === "ar";
  const sites = await prisma.site.findMany({ where: { OR: [{ offshore: true }, { offlineQueue: { some: {} } }] }, include: { offlineQueue: { orderBy: { createdAt: "asc" } } } });
  const latest = async (scaffoldId: string) => prisma.inspection.findFirst({ where: { scaffoldId }, orderBy: { signedAt: "desc" } });
  return (
    <>
      <PageHeader title={ar ? "العمل دون اتصال والمزامنة" : "Offline operation & sync"} sub={ar ? "تستمر عُقد المواقع البحرية في العمل عند انقطاع الاتصال وتزامن لاحقًا" : "Offshore site nodes keep working when the link drops and sync later: conflicts never silently overwrite a tag decision"} />
      <AdminTabs active="sync" ar={ar} client={false} />
      {await Promise.all(sites.map(async (site) => {
        const queued = site.offlineQueue.filter((i) => !i.syncedAt && !i.conflict);
        const conflicts = site.offlineQueue.filter((i) => !i.syncedAt && i.conflict);
        const synced = site.offlineQueue.filter((i) => i.syncedAt);
        return (
          <Card key={site.id} className="mb-4" title={`${site.code}: ${ar ? site.nameAr : site.name}`}
            actions={
              <div className="flex gap-2">
                <form action={setSiteOnline.bind(null, site.id, !site.online)}>
                  <Btn variant={site.online ? "secondary" : "danger"}>{site.online ? <><WifiOff className="h-4 w-4" />{ar ? "محاكاة انقطاع" : "Simulate link down"}</> : <><Wifi className="h-4 w-4" />{ar ? "استعادة الاتصال" : "Restore link"}</>}</Btn>
                </form>
                {site.online && queued.length > 0 && <form action={syncSite.bind(null, site.id)}><Btn><RefreshCw className="h-4 w-4" />{ar ? `مزامنة ${queued.length}` : `Sync ${queued.length} item(s)`}</Btn></form>}
              </div>
            }>
            <div className="mb-3 flex items-center gap-2 text-sm">
              {site.online ? <Pill tone="good"><Wifi className="h-3 w-3" />{ar ? "متصل" : "online"}</Pill> : <Pill tone="bad"><WifiOff className="h-3 w-3" />{ar ? "دون اتصال: تُحفظ التوقيعات في العقدة" : "offline: signatures stored on the site node"}</Pill>}
              <span className="text-muted">{ar ? "عند الانقطاع: افتح سقالة في هذا الموقع كمفتش وقّع الفحص، فيُضاف إلى الطابور." : "While offline, sign an inspection here as the inspector and it joins this queue."}</span>
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              <div>
                <h4 className="mb-1 text-xs font-semibold text-muted">{ar ? "في الطابور" : "Queued"} ({queued.length})</h4>
                {queued.map((i) => { const p = i.payload as P; return <div key={i.id} className="mb-1 rounded border border-line p-2 text-xs"><Link className="font-mono text-brand underline" href={`/scaffolds/${p.scaffoldId}`}>{p.tagNo}</Link> <TagPill color={p.result} text={p.result} /><div className="text-muted">{fmtDateTime(new Date(p.signedAt), s.lang)}, {p.deviceId}</div></div>; })}
              </div>
              <div>
                <h4 className="mb-1 text-xs font-semibold text-red-700">{ar ? "تعارضات" : "Conflicts"} ({conflicts.length})</h4>
                {await Promise.all(conflicts.map(async (i) => {
                  const p = i.payload as P;
                  const l = await latest(p.scaffoldId);
                  return (
                    <div key={i.id} className="mb-2 rounded border border-red-200 bg-red-50/50 p-2 text-xs">
                      <div className="font-mono font-medium">{p.tagNo} {p.source === "PHONE" && <Pill tone="info">{ar ? "من هاتف دون إشارة" : "from a phone with no signal"}</Pill>}</div>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        <div><div className="text-muted">{ar ? "دون اتصال" : "Offline"}</div><TagPill color={p.result} text={p.result} /><div>{fmtDateTime(new Date(p.signedAt), s.lang)}</div></div>
                        <div><div className="text-muted">{ar ? "الأحدث عبر الإنترنت" : "Newer online"}</div>{l && <><TagPill color={l.result} text={l.result} /><div>{fmtDateTime(l.signedAt, s.lang)}</div></>}</div>
                      </div>
                      <p className="mt-1 text-muted">{ar ? "يبقى قرار البطاقة الأحدث. اختر كيفية التعامل مع السجل القديم." : "The newer tag decision stands. Choose what to do with the older record."}</p>
                      <div className="mt-1 flex gap-1">
                        <form action={resolveOffline.bind(null, i.id, true)}><Btn variant="secondary">{ar ? "حفظ كسجل" : "Keep as history"}</Btn></form>
                        <form action={resolveOffline.bind(null, i.id, false)}><Btn variant="ghost">{ar ? "تجاهل" : "Discard"}</Btn></form>
                      </div>
                    </div>
                  );
                }))}
              </div>
              <div>
                <h4 className="mb-1 text-xs font-semibold text-muted">{ar ? "تمت المزامنة" : "Synced"} ({synced.length})</h4>
                {synced.map((i) => { const p = i.payload as P; return <div key={i.id} className="mb-1 text-xs"><span className="font-mono">{p.tagNo}</span>, {fmtDateTime(i.syncedAt, s.lang)}</div>; })}
              </div>
            </div>
          </Card>
        );
      }))}
    </>
  );
}
