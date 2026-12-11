import Link from "next/link";
import { AlertTriangle, Layers, HardHat, LayoutDashboard, Bell, Lock } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { label } from "@/lib/i18n";
import { logout } from "@/app/actions/auth";
import { IdleLogout } from "./IdleLogout";
import { GuidedDemo } from "@/components/GuidedDemo";
import { cookies } from "next/headers";

export default async function KioskHome() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const device = s.deviceId ? await prisma.device.findUnique({ where: { id: s.deviceId }, include: { site: true } }) : null;
  const site = device?.site;
  const alerts = await prisma.alert.findMany({ where: { resolved: false, siteId: site?.id, audience: { has: s.user.role } }, orderBy: { severity: "asc" }, take: 5 });
  const guide = Number((await cookies()).get("rgs_guide")?.value ?? "-1");
  await prisma.outboxMessage.create({ data: { channel: "KIOSK", to: device?.name ?? "terminal", subject: `Banner for ${s.user.name}`, body: alerts.map((a) => a.title).join(" | ") || "No alerts" } });
  const tiles = [
    { href: `/scaffolds?site=${site?.id ?? ""}`, icon: Layers, en: "Scaffolds & tags", ar: "السقالات والبطاقات" },
    { href: `/workforce/crew?site=${site?.id ?? ""}`, icon: HardHat, en: "Crew & eligibility", ar: "الطاقم والأهلية" },
    { href: "/alerts", icon: Bell, en: "Site alerts", ar: "تنبيهات الموقع" },
    { href: "/", icon: LayoutDashboard, en: "Full portal", ar: "البوابة الكاملة" },
  ];
  return (
    <div className="min-h-screen bg-[#101826] text-white">
      {guide < 0 && <IdleLogout seconds={90} />}
      <div className="flex items-center justify-between px-6 py-3 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-restricted px-3 py-1 font-semibold"><Lock className="h-3.5 w-3.5" />{ar ? "مقيّد، داخل المنشأة" : "Restricted, on-premises"}, {device?.name}</span>
        <div className="flex items-center gap-2">
          <GuidedDemo step={guide} lang={s.lang} />
          <form action={logout}><button className="rounded bg-white/10 px-3 py-1.5 hover:bg-white/20">{ar ? "خروج" : "Sign out"}</button></form>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-6 py-6">
        <h1 className="text-2xl font-semibold">{ar ? `صباح الخير، ${s.user.nameAr}` : `Good morning, ${s.user.name}`}</h1>
        <p className="text-sm text-white/60">{label(s.user.role, s.lang)}, {ar ? site?.nameAr : site?.name}, {s.user.badgeId}</p>
        <div className="mt-6 space-y-2">
          {alerts.length === 0 && <div className="rounded-lg bg-white/10 px-4 py-3 text-sm">{ar ? "لا توجد تنبيهات لهذا الموقع" : "No alerts for this site"}</div>}
          {alerts.map((a) => (
            <Link key={a.id} href={a.scaffoldId ? `/scaffolds/${a.scaffoldId}` : "/alerts"} className={`flex items-start gap-3 rounded-lg px-4 py-3 text-sm ${a.severity === "CRITICAL" ? "bg-red-600" : a.severity === "WARNING" ? "bg-amber-500 text-ink" : "bg-white/10"}`}>
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div><div className="font-semibold">{ar ? a.titleAr : a.title}</div><div className="opacity-80">{ar ? a.bodyAr || a.body : a.body}</div></div>
            </Link>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-2 gap-4">
          {tiles.map((t) => (
            <Link key={t.href} href={t.href} className="flex flex-col items-center gap-3 rounded-2xl bg-white/10 py-8 text-lg font-semibold hover:bg-white/20">
              <t.icon className="h-9 w-9 text-accent" />{ar ? t.ar : t.en}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
