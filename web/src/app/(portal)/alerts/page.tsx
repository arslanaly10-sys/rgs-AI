import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { tr } from "@/lib/i18n";
import { Card, PageHeader, Pill, fmtDateTime, Empty } from "@/components/ui";

export default async function Alerts() {
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const siteIds = await visibleSiteIds(s);
  const alerts = await prisma.alert.findMany({
    where: { resolved: false, audience: { has: s.user.role }, OR: [{ siteId: { in: siteIds } }, { siteId: null }] },
    include: { site: true },
    orderBy: [{ severity: "asc" }, { createdAt: "desc" }],
  });
  const outbox = await prisma.outboxMessage.findMany({ orderBy: { createdAt: "desc" }, take: 12 });
  const sev = (x: string) => (x === "CRITICAL" ? t("critical") : x === "WARNING" ? t("warning") : t("info"));
  return (
    <>
      <PageHeader title={t("alerts")} sub={ar ? "تنبيهات مبنية على قواعد ثابتة: ليست ذكاءً اصطناعيًا" : "Rule-based alerts: deterministic, not AI"} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {alerts.length === 0 ? <Empty>{t("noAlerts")}</Empty> : (
            <ul className="divide-y divide-line">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link href={a.scaffoldId ? `/scaffolds/${a.scaffoldId}` : a.workerId ? `/workforce/${a.workerId}` : a.kind.includes("MATERIAL") || a.kind.includes("ERP") ? "/materials" : a.kind.includes("DEVICE") ? "/admin/devices" : "/alerts"} className="flex gap-3 py-3 hover:bg-surface">
                    <AlertTriangle className={`mt-0.5 h-5 w-5 shrink-0 ${a.severity === "CRITICAL" ? "text-tred" : a.severity === "WARNING" ? "text-tyellow-ink" : "text-blue-500"}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{ar ? a.titleAr : a.title}</span><Pill tone={a.severity === "CRITICAL" ? "bad" : a.severity === "WARNING" ? "warn" : "info"}>{sev(a.severity)}</Pill>{a.site && <Pill>{a.site.code}</Pill>}</div>
                      <div className="text-sm text-muted">{ar ? a.bodyAr || a.body : a.body}</div>
                    </div>
                    <div className="shrink-0 text-xs text-muted">{fmtDateTime(a.createdAt, s.lang)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t("outbox")}>
          <p className="mb-3 text-xs text-muted">{ar ? "محاكاة: البريد والرسائل القصيرة وواتساب للمكتب فقط، ولافتات الأجهزة في المواقع. لا يُرسل شيء فعليًا." : "Simulated: email, SMS and WhatsApp go to office users only; site terminals show banners. Nothing is actually sent."}</p>
          <ul className="space-y-2">
            {outbox.map((m) => (
              <li key={m.id} className="rounded-md border border-line p-2 text-xs">
                <div className="flex items-center justify-between"><Pill tone={m.channel === "KIOSK" ? "restricted" : "info"}>{m.channel}</Pill><span className="text-muted">{fmtDateTime(m.createdAt, s.lang)}</span></div>
                <div className="mt-1 font-medium">{m.subject}</div>
                <div className="text-muted">→ {m.to}</div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
