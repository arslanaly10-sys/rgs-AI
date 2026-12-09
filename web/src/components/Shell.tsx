import { Motion } from "@/components/Motion";
import Link from "next/link";
import { Bell, Building2, ClipboardCheck, LogOut, Users, WifiOff, Lock, Cloud } from "lucide-react";
import type { Session } from "@/lib/session";
import { isClient, visibleSiteIds, commercialSiteIds, selectedSite } from "@/lib/session";
import { navFor } from "@/lib/nav";
import { SideNav, ProjectSwitcher } from "./SideNav";
import { pendingSignOffs } from "@/lib/signoffs";
import { prisma } from "@/lib/db";
import { tr, label } from "@/lib/i18n";
import { logout, setSite } from "@/app/actions/auth";
import { LangToggle, RoleSwitcher } from "./ShellClient";
import { GuidedDemo } from "./GuidedDemo";
import { AgentDock } from "./AgentDock";
import { cookies } from "next/headers";

export async function Shell({ s, children }: { s: Session; children: React.ReactNode }) {
  const t = tr(s.lang);
  const restricted = s.tier === "RESTRICTED";
  const alertCount = await prisma.alert.count({ where: { resolved: false, audience: { has: s.user.role } } });
  const users = await prisma.user.findMany({ orderBy: [{ orgId: "asc" }, { role: "asc" }], include: { org: true } });
  const guide = Number((await cookies()).get("rgs_guide")?.value ?? "-1");
  const client = isClient(s);
  const groups = navFor(s.user.role, s.user.clientRole ?? null, client);
  const siteIds = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  const pick = await selectedSite();
  const scope = pick && siteIds.includes(pick) ? [pick] : siteIds;
  const [signoffs, deps, findings, docreview] = await Promise.all([
    client ? pendingSignOffs(prisma, scope, (await commercialSiteIds(s)).length > 0).then((x) => x.length) : 0,
    prisma.commitment.count({ where: { siteId: { in: scope }, kind: "DEPENDENCY", status: { in: ["OPEN", "AT_RISK", "MISSED"] }, party: client ? "CLIENT" : undefined } }),
    prisma.ncr.count({ where: { siteId: { in: scope }, status: { not: "CLOSED" } } }),
    prisma.docRecord.count({ where: { siteId: { in: scope }, status: "IFR" } }),
  ]);
  const badges = { alerts: alertCount, signoffs, deps, findings, docreview };
  const name = s.lang === "ar" ? s.user.nameAr : s.user.name;
  const org = s.lang === "ar" ? s.user.org.nameAr : s.user.org.name;

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-brand text-brand-ink md:flex">
        <div className="border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded bg-accent text-sm font-bold">RGS</div>
            <div>
              <div className="text-sm font-semibold">{t("appName")}</div>
              <div className="text-[11px] text-white/60">{t("appSub")}</div>
            </div>
          </div>
        </div>
        <div className="pt-3">
          <ProjectSwitcher sites={sites.map((x) => ({ id: x.id, code: x.code, name: s.lang === "ar" ? x.nameAr : x.name }))} current={pick} lang={s.lang} action={setSite} />
        </div>
        <SideNav groups={groups} lang={s.lang} badges={badges} />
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
          <Link href={client ? "/client" : "/"} className="flex items-center gap-2 md:hidden">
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
          {groups.flatMap((g) => g.items).map((n) => (
            <Link key={n.href} href={n.href} className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-ink hover:bg-surface">
              {s.lang === "ar" ? n.ar : n.en}
            </Link>
          ))}
        </nav>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6"><Motion>{children}</Motion></main>
        <AgentDock lang={s.lang} />
        <footer className="no-print border-t border-line px-6 py-3 text-[11px] text-muted">
          <ClipboardCheck className="me-1 inline h-3 w-3" />
          Demo build · data is fictional · agents act automatically: every action signed, owned and undoable for 24 h · {s.tier === "RESTRICTED" ? "restricted tier: no internet egress (simulated)" : "commercial tier: in-Kingdom hosting (simulated)"} · <a href="/img/CREDITS.md" className="hover:underline">photo credits</a>
          <Users className="ms-2 me-1 inline h-3 w-3" />{s.user.email}
        </footer>
      </div>
    </div>
  );
}
