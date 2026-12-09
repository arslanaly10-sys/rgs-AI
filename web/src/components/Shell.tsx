import Link from "next/link";
import { Bell, Building2, ClipboardCheck, FileClock, HardHat, LayoutDashboard, Layers, LogOut, Package, ShieldCheck, Sparkles, TrendingUp, Users, WifiOff, Lock, Cloud, Inbox, Settings, Atom, PieChart, Wrench, Receipt, ShieldPlus, FileCheck2, ScanLine, GraduationCap } from "lucide-react";
import type { Session } from "@/lib/session";
import { isClient } from "@/lib/session";
import { prisma } from "@/lib/db";
import { tr, label } from "@/lib/i18n";
import { logout } from "@/app/actions/auth";
import { LangToggle, RoleSwitcher } from "./ShellClient";
import { GuidedDemo } from "./GuidedDemo";
import { cookies } from "next/headers";

type NavItem = { href: string; key: Parameters<ReturnType<typeof tr>>[0]; icon: React.ComponentType<{ className?: string }>; roles?: string[] };

const NAV: NavItem[] = [
  { href: "/", key: "dashboard", icon: LayoutDashboard },
  { href: "/insights", key: "insights", icon: PieChart, roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "CLIENT_ADMIN", "CLIENT_REP"] },
  { href: "/scaffolds", key: "scaffolds", icon: Layers },
  { href: "/services", key: "services", icon: Wrench },
  { href: "/commercial", key: "commercial", icon: Receipt, roles: ["ADMIN", "RGS_MANAGER", "CLIENT_ADMIN", "CLIENT_REP"] },
  { href: "/hse", key: "hse", icon: ShieldPlus },
  { href: "/permits", key: "permits", icon: FileCheck2, roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"] },
  { href: "/access", key: "access", icon: ScanLine, roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"] },
  { href: "/workforce", key: "workforce", icon: HardHat, roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP", "CLIENT_INSPECTOR"] },
  { href: "/progress", key: "progress", icon: TrendingUp, roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "CLIENT_ADMIN", "CLIENT_REP"] },
  { href: "/workforce/training", key: "training", icon: GraduationCap, roles: ["ADMIN", "RGS_MANAGER", "HR"] },
  { href: "/materials", key: "materials", icon: Package, roles: ["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"] },
  { href: "/requests", key: "requests", icon: Inbox },
  { href: "/assistant", key: "assistant", icon: Sparkles },
  { href: "/alerts", key: "alerts", icon: Bell },
  { href: "/audit", key: "audit", icon: FileClock },
  { href: "/optimizer", key: "optimizer", icon: Atom, roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR"] },
  { href: "/compliance", key: "compliance", icon: ShieldCheck, roles: ["ADMIN", "RGS_MANAGER", "HR"] },
  { href: "/admin", key: "admin", icon: Settings, roles: ["ADMIN", "RGS_MANAGER", "CLIENT_ADMIN"] },
];

export async function Shell({ s, children }: { s: Session; children: React.ReactNode }) {
  const t = tr(s.lang);
  const restricted = s.tier === "RESTRICTED";
  const alertCount = await prisma.alert.count({ where: { resolved: false, audience: { has: s.user.role } } });
  const users = await prisma.user.findMany({ orderBy: [{ orgId: "asc" }, { role: "asc" }], include: { org: true } });
  const guide = Number((await cookies()).get("rgs_guide")?.value ?? "-1");
  const nav = NAV.filter((n) => !n.roles || n.roles.includes(s.user.role));
  const name = s.lang === "ar" ? s.user.nameAr : s.user.name;
  const org = s.lang === "ar" ? s.user.org.nameAr : s.user.org.name;

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-brand text-brand-ink md:flex">
        <div className="border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded bg-accent text-sm font-bold">RGS</div>
            <div>
              <div className="text-sm font-semibold">{t("appName")}</div>
              <div className="text-[11px] text-white/60">{t("appSub")}</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-white/85 hover:bg-white/10 hover:text-white">
              <n.icon className="h-4 w-4" />
              <span className="flex-1">{t(n.key)}</span>
              {n.key === "alerts" && alertCount > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold">{alertCount}</span>}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3 text-xs text-white/70">
          <div className="font-medium text-white">{name}</div>
          <div>{label(s.user.role, s.lang)} · {org}</div>
          <div className="mt-1 font-mono text-[11px]">{s.user.badgeId} · {s.deviceId ?? "—"}</div>
          <form action={logout}>
            <button className="mt-2 inline-flex items-center gap-1 text-white/80 hover:text-white"><LogOut className="h-3.5 w-3.5" />{t("signOut")}</button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print bg-amber-100 px-4 py-1 text-center text-[11px] text-amber-900">{t("internalDemo")}</div>
        <header className="no-print sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-white/95 px-4 py-2 backdrop-blur">
          <Link href="/" className="flex items-center gap-2 md:hidden">
            <div className="grid h-7 w-7 place-items-center rounded bg-brand text-[10px] font-bold text-white">RGS</div>
          </Link>
          <span className={restricted ? "inline-flex items-center gap-1.5 rounded-full bg-restricted px-3 py-1 text-xs font-semibold text-white" : "inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white"}>
            {restricted ? <Lock className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
            {restricted ? t("tierRestricted") : t("tierCommercial")}
          </span>
          {isClient(s) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-muted"><Building2 className="h-3.5 w-3.5" />{org}</span>
          )}
          {s.offline && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700"><WifiOff className="h-3.5 w-3.5" />{t("offlineMode")}</span>}
          <div className="ms-auto flex items-center gap-2">
            <Link href="/alerts" className="relative rounded-md p-1.5 hover:bg-surface" aria-label={t("alerts")}>
              <Bell className="h-4 w-4" />
              {alertCount > 0 && <span className="absolute -end-0.5 -top-0.5 rounded-full bg-tred px-1 text-[10px] font-semibold text-white">{alertCount}</span>}
            </Link>
            <LangToggle lang={s.lang} labelText={t("language")} />
            <RoleSwitcher
              current={s.user.id}
              tier={s.tier}
              label={t("switchRole")}
              users={users.map((u) => ({ id: u.id, name: s.lang === "ar" ? u.nameAr : u.name, role: label(u.role, s.lang), org: s.lang === "ar" ? u.org.nameAr : u.org.name }))}
            />
            <GuidedDemo step={guide} lang={s.lang} />
          </div>
        </header>
        {/* mobile nav */}
        <nav className="no-print flex gap-1 overflow-x-auto border-b border-line bg-white px-2 py-1.5 md:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-ink hover:bg-surface">
              <n.icon className="h-3.5 w-3.5" />{t(n.key)}
            </Link>
          ))}
        </nav>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">{children}</main>
        <footer className="no-print border-t border-line px-6 py-3 text-[11px] text-muted">
          <ClipboardCheck className="me-1 inline h-3 w-3" />
          Demo build · data is fictional · AI outputs require human approval · {s.tier === "RESTRICTED" ? "restricted tier: no internet egress (simulated)" : "commercial tier: in-Kingdom hosting (simulated)"}
          <Users className="ms-2 me-1 inline h-3 w-3" />{s.user.email}
        </footer>
      </div>
    </div>
  );
}
