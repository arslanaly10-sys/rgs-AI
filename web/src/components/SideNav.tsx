"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  House, Radar, Monitor, Map, History, ChartPie, Sparkles, Folder, Route, TrendingUp, Building2, Handshake, Flag, Link2, Inbox, Megaphone, PenLine,
  PackageCheck, Layers, Wrench, Tag, ScanBarcode, ClipboardCheck, Truck, Siren, Droplets, ScanLine, Lock, FileCheck2, HardHat, ShieldPlus, TriangleAlert,
  CircleCheck, ListChecks, Files, Camera, Eye, Receipt, Banknote, ScrollText, LifeBuoy, Phone, Users, CircleHelp, FileClock, Bell, Trophy, Package,
  GraduationCap, Atom, Plug, ShieldCheck, Settings, ChevronDown, Search, Bot, MessageCircle, Target, Calculator, CalendarRange, ListFilter, BookCheck, Gauge, DraftingCompass,
  PanelLeftClose, PanelLeftOpen, X, Menu, CornerDownLeft, LogOut, LockKeyhole, Container, ShoppingCart, KeyRound } from "lucide-react";
import type { NavGroup } from "@/lib/nav";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  home: House, radar: Radar, monitor: Monitor, map: Map, history: History, pie: ChartPie, sparkles: Sparkles, bot: Bot, message: MessageCircle, folder: Folder, route: Route, trend: TrendingUp,
  building: Building2, handshake: Handshake, flag: Flag, link: Link2, inbox: Inbox, megaphone: Megaphone, pen: PenLine, "package-check": PackageCheck, layers: Layers,
  wrench: Wrench, tag: Tag, scan: ScanBarcode, clipboard: ClipboardCheck, truck: Truck, siren: Siren, droplets: Droplets, scanline: ScanLine, lock: Lock,
  filecheck: FileCheck2, hardhat: HardHat, shieldplus: ShieldPlus, alert: TriangleAlert, "check-circle": CircleCheck, list: ListChecks, files: Files, camera: Camera,
  eye: Eye, receipt: Receipt, banknote: Banknote, scroll: ScrollText, lifebuoy: LifeBuoy, phone: Phone, users: Users, help: CircleHelp, fileclock: FileClock,
  bell: Bell, trophy: Trophy, package: Package, lorry: Container, cart: ShoppingCart, grad: GraduationCap, atom: Atom, plug: Plug, target: Target, calculator: Calculator, calendarrange: CalendarRange, gauge: Gauge, ruler: DraftingCompass, triage: ListFilter, standards: BookCheck, shieldcheck: ShieldCheck, settings: Settings, lockkey: LockKeyhole, key: KeyRound,
};

const RAIL_COOKIE = "rgs_nav_rail";
const isActive = (path: string, href: string) => (href === "/" || href === "/client" ? path === href : path === href || path.startsWith(`${href}/`));

/** Grouped, collapsible left navigation. Open/closed groups are remembered per browser. In rail mode it shows
 *  icons only, each with a label on hover and focus; badges become a count on the icon. */
export function SideNav({ groups, lang, badges, rail = false, onNavigate }: { groups: NavGroup[]; lang: "en" | "ar"; badges: Record<string, number>; rail?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setClosed(JSON.parse(localStorage.getItem("rgs_nav_closed") ?? "{}")); } catch {}
  }, []);
  const [tip, setTip] = useState<{ text: string; y: number; x: number; rtl: boolean } | null>(null);
  const showTip = (e: React.SyntheticEvent<HTMLElement>, text: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    setTip({ text, y: r.top + r.height / 2, x: rtl ? r.left - 10 : r.right + 10, rtl });
  };
  const toggle = (id: string) => {
    const next = { ...closed, [id]: !closed[id] };
    setClosed(next);
    try { localStorage.setItem("rgs_nav_closed", JSON.stringify(next)); } catch {}
  };
  return (
    <nav className={`flex-1 overflow-y-auto py-2 ${rail ? "px-2" : "px-2"}`} aria-label={lang === "ar" ? "التنقل الرئيسي" : "Main navigation"}>
      {groups.map((g, gi) => {
        const isClosed = !rail && closed[g.id] && !g.items.some((i) => isActive(path, i.href));
        return (
          <div key={g.id} className="mb-1">
            {rail ? (
              gi > 0 && <div className="mx-2 my-2 h-px bg-white/10" role="separator" />
            ) : (
              <button type="button" onClick={() => toggle(g.id)} aria-expanded={!isClosed} className="flex w-full items-center justify-between rounded px-2 py-1.5 text-[11px] font-semibold text-white/50 hover:text-white/80">
                {lang === "ar" ? g.ar : g.en}
                <ChevronDown className={`h-3.5 w-3.5 transition ${isClosed ? "-rotate-90 rtl:rotate-90" : ""}`} />
              </button>
            )}
            {!isClosed &&
              g.items.map((n) => {
                const Icon = ICONS[n.icon] ?? Folder;
                const on = isActive(path, n.href);
                const b = n.badge ? badges[n.badge] ?? 0 : 0;
                const text = lang === "ar" ? n.ar : n.en;
                return rail ? (
                  <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={on ? "page" : undefined} aria-label={b ? `${text} (${b})` : text}
                    onMouseEnter={(e) => showTip(e, text)} onMouseLeave={() => setTip(null)} onFocus={(e) => showTip(e, text)} onBlur={() => setTip(null)}
                    className={`group relative mx-auto my-0.5 grid h-9 w-9 place-items-center rounded-md ${on ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
                    <Icon className="h-[18px] w-[18px]" />
                    {b > 0 && <span className="absolute -end-1 -top-1 min-w-4 rounded-full bg-accent-strong px-1 text-center text-[11px] font-semibold leading-4 text-white">{b > 99 ? "99+" : b}</span>}
                  </Link>
                ) : (
                  <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={on ? "page" : undefined} className={`relative flex items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] ${on ? "bg-white/15 font-medium text-white before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-accent" : "text-white/80 hover:bg-white/10 hover:text-white"}`}>
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 leading-tight">{text}</span>
                    {b > 0 && <span className="rounded-full bg-accent-strong px-1.5 text-[11px] font-semibold text-white">{b}</span>}
                  </Link>
                );
              })}
          </div>
        );
      })}
      {rail && tip && (
        <span role="tooltip" className="pointer-events-none fixed z-[70] -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-medium text-white shadow-lg"
          style={{ top: tip.y, left: tip.x, transform: `translate(${tip.rtl ? "-100%" : "0"}, -50%)` }}>{tip.text}</span>
      )}
    </nav>
  );
}

/** Go-to-page finder: Ctrl/Cmd+K anywhere, or the search button. Arrow keys, Enter, Escape. */
function CommandPalette({ groups, lang, badges, open, onClose }: { groups: NavGroup[]; lang: "en" | "ar"; badges: Record<string, number>; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: lang === "ar" ? g.ar : g.en }))), [groups, lang]);
  const needle = q.trim().toLowerCase();
  const hits = needle ? list.filter((i) => `${i.en} ${i.ar} ${i.group} ${i.href}`.toLowerCase().includes(needle)) : list;
  useEffect(() => { if (open) { setQ(""); setAt(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  useEffect(() => { setAt(0); }, [q]);
  if (!open) return null;
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/40 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={lang === "ar" ? "الانتقال إلى صفحة" : "Go to a page"} className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-white text-ink shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="h-4 w-4 text-muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setAt((a) => Math.min(hits.length - 1, a + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
              else if (e.key === "Enter" && hits[at]) { e.preventDefault(); go(hits[at].href); }
              else if (e.key === "Escape") { e.preventDefault(); onClose(); }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={hits[at] ? `palette-${at}` : undefined}
            placeholder={lang === "ar" ? "اكتب اسم صفحة…" : "Type a page name…"}
            className="h-12 w-full bg-transparent text-sm"
          />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-[11px] text-muted">Esc</kbd>
        </div>
        <ul id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
          {hits.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{lang === "ar" ? "لا توجد صفحة بهذا الاسم" : "No page by that name"}</li>}
          {hits.map((h, i) => {
            const Icon = ICONS[h.icon] ?? Folder;
            const b = h.badge ? badges[h.badge] ?? 0 : 0;
            return (
              <li key={h.href} id={`palette-${i}`} role="option" aria-selected={i === at}>
                <button type="button" onMouseMove={() => setAt(i)} onClick={() => go(h.href)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm ${i === at ? "bg-surface" : ""}`}>
                  <Icon className="h-4 w-4 shrink-0 text-muted" />
                  <span className="flex-1">{lang === "ar" ? h.ar : h.en}</span>
                  {b > 0 && <span className="rounded-full bg-accent-strong px-1.5 text-[11px] font-semibold text-white">{b}</span>}
                  <span className="text-xs text-muted">{h.group}</span>
                  {i === at && <CornerDownLeft className="h-3.5 w-3.5 text-muted rtl:-scale-x-100" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** The whole left sidebar: brand, project switcher, page finder, navigation and account card. Collapses to an
 *  icon rail (remembered in a cookie so the server renders it the same way) and becomes a full-screen drawer on
 *  small screens, opened by MobileMenuButton in the top bar. */
export function Sidebar({
  groups, lang, badges, initialRail, brand, project, account, signOut,
}: {
  groups: NavGroup[]; lang: "en" | "ar"; badges: Record<string, number>; initialRail: boolean;
  brand: { name: string; sub: string; home: string }; project: ReactNode;
  account: { name: string; role: string; org: string; ids: string }; signOut: { label: string; action: () => Promise<void> };
}) {
  const [rail, setRail] = useState(initialRail);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const path = usePathname();
  const ar = lang === "ar";
  const toggleRail = () => {
    const next = !rail;
    setRail(next);
    document.cookie = `${RAIL_COOKIE}=${next ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
  };
  const openPalette = useCallback(() => { setDrawer(false); setPalette(true); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    const onOpen = () => setDrawer(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("rgs:nav-open", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("rgs:nav-open", onOpen); };
  }, []);
  useEffect(() => { setDrawer(false); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [drawer]);
  const initials = account.name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("");

  const finder = (compact: boolean) => (
    <button type="button" onClick={openPalette} aria-label={ar ? "ابحث عن صفحة" : "Find a page"} aria-keyshortcuts="Control+K Meta+K" title={compact ? (ar ? "ابحث عن صفحة (⌘K)" : "Find a page (⌘K)") : undefined}
      className={compact ? "group relative mx-auto grid h-9 w-9 place-items-center rounded-md text-white/75 hover:bg-white/10 hover:text-white" : "mx-2 mb-1 flex w-[calc(100%-1rem)] items-center gap-2 rounded-md bg-white/10 px-2.5 py-1.5 text-sm text-white/60 hover:bg-white/15 hover:text-white/80"}>
      <Search className={compact ? "h-[18px] w-[18px]" : "h-3.5 w-3.5"} />
      {!compact && <><span className="flex-1 text-start">{ar ? "ابحث عن صفحة…" : "Find a page…"}</span><kbd className="rounded border border-white/20 px-1 text-[11px] text-white/60">⌘K</kbd></>}
    </button>
  );
  const accountCard = (compact: boolean) => (
    <div className={`border-t border-white/10 ${compact ? "flex flex-col items-center gap-2 py-3" : "p-3"}`}>
      <div className={`flex items-center gap-2.5 ${compact ? "" : "rounded-lg bg-white/5 p-2"}`} title={compact ? `${account.name}, ${account.role}` : undefined}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-strong text-xs font-semibold text-white" aria-hidden>{initials}</span>
        {!compact && (
          <div className="min-w-0 flex-1 text-xs">
            <div className="truncate font-medium text-white">{account.name}</div>
            <div className="truncate text-white/60">{account.role}, {account.org}</div>
            <div className="truncate font-mono text-[11px] text-white/45">{account.ids}</div>
          </div>
        )}
        {!compact && (
          <form action={signOut.action}>
            <button aria-label={signOut.label} title={signOut.label} className="grid h-7 w-7 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4 rtl:-scale-x-100" /></button>
          </form>
        )}
      </div>
      {compact && (
        <form action={signOut.action}>
          <button aria-label={signOut.label} title={signOut.label} className="grid h-8 w-8 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4 rtl:-scale-x-100" /></button>
        </form>
      )}
    </div>
  );

  return (
    <>
      <aside data-band="dark" className={`no-print sticky top-0 hidden h-screen shrink-0 flex-col bg-brand text-brand-ink md:flex ${rail ? "w-16" : "w-64"}`}>
        <div className={`flex items-center border-b border-white/10 ${rail ? "flex-col gap-2 px-2 py-3" : "gap-2 px-4 py-4"}`}>
          <Link href={brand.home} className="flex min-w-0 flex-1 items-center gap-2" aria-label={brand.name}>
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded bg-accent-strong text-sm font-bold text-white">RGS</div>
            {!rail && <div className="min-w-0"><div className="truncate text-sm font-semibold">{brand.name}</div><div className="truncate text-[11px] text-white/60">{brand.sub}</div></div>}
          </Link>
          <button type="button" onClick={toggleRail} aria-pressed={rail} aria-label={rail ? (ar ? "توسيع القائمة" : "Expand sidebar") : (ar ? "طي القائمة" : "Collapse sidebar")} title={rail ? (ar ? "توسيع القائمة" : "Expand sidebar") : (ar ? "طي القائمة" : "Collapse sidebar")}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white">
            {rail ? <PanelLeftOpen className="h-4 w-4 rtl:-scale-x-100" /> : <PanelLeftClose className="h-4 w-4 rtl:-scale-x-100" />}
          </button>
        </div>
        {!rail && <div className="pt-3">{project}</div>}
        <div className={rail ? "pt-2" : ""}>{finder(rail)}</div>
        <SideNav groups={groups} lang={lang} badges={badges} rail={rail} />
        {accountCard(rail)}
      </aside>

      {drawer && (
        <div data-band="dark" className="no-print fixed inset-0 z-50 flex flex-col bg-brand text-brand-ink md:hidden" role="dialog" aria-modal="true" aria-label={ar ? "القائمة" : "Menu"}>
          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
            <div className="grid h-8 w-8 place-items-center rounded bg-accent-strong text-sm font-bold text-white">RGS</div>
            <div className="flex-1 text-sm font-semibold">{brand.name}</div>
            <button type="button" onClick={() => setDrawer(false)} aria-label={ar ? "إغلاق القائمة" : "Close menu"} className="grid h-9 w-9 place-items-center rounded-md hover:bg-white/10"><X className="h-5 w-5" /></button>
          </div>
          <div className="pt-3">{project}</div>
          {finder(false)}
          <SideNav groups={groups} lang={lang} badges={badges} onNavigate={() => setDrawer(false)} />
          {accountCard(false)}
        </div>
      )}

      <CommandPalette groups={groups} lang={lang} badges={badges} open={palette} onClose={() => setPalette(false)} />
    </>
  );
}

/** Top-bar button that opens the sidebar as a full-screen drawer on small screens. */
export function MobileMenuButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event("rgs:nav-open"))} aria-label={label} className="grid h-8 w-8 place-items-center rounded-md hover:bg-surface md:hidden">
      <Menu className="h-5 w-5" />
    </button>
  );
}

/** Project switcher: scopes every page to one site, or all sites the user can see. */
export function ProjectSwitcher({ sites, current, lang, action }: { sites: { id: string; code: string; name: string }[]; current: string; lang: "en" | "ar"; action: (form: FormData) => Promise<void> }) {
  return (
    <form action={action} className="px-3 pb-3">
      <label className="mb-1 block text-[11px] text-white/50">{lang === "ar" ? "المشروع" : "Project"}</label>
      <select name="site" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="w-full rounded-md border border-white/50 bg-white/10 px-2 py-1.5 text-sm text-white [&>option]:text-ink">
        <option value="">{lang === "ar" ? "كل مشاريعي" : "All my projects"}</option>
        {sites.map((s) => <option key={s.id} value={s.id}>{s.code}: {s.name}</option>)}
      </select>
    </form>
  );
}
