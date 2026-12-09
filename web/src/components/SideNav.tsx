"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  House, Radar, Monitor, Map, History, ChartPie, Sparkles, Folder, Route, TrendingUp, Building2, Handshake, Flag, Link2, Inbox, Megaphone, PenLine,
  PackageCheck, Layers, Wrench, Tag, ScanBarcode, ClipboardCheck, Truck, Siren, Droplets, ScanLine, Lock, FileCheck2, HardHat, ShieldPlus, TriangleAlert,
  CircleCheck, ListChecks, Files, Camera, Eye, Receipt, Banknote, ScrollText, LifeBuoy, Phone, Users, CircleHelp, FileClock, Bell, Trophy, Package,
  GraduationCap, Atom, Plug, ShieldCheck, Settings, ChevronDown, Search, Bot, MessageCircle, Target, ListFilter, BookCheck } from "lucide-react";
import type { NavGroup } from "@/lib/nav";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  home: House, radar: Radar, monitor: Monitor, map: Map, history: History, pie: ChartPie, sparkles: Sparkles, bot: Bot, message: MessageCircle, folder: Folder, route: Route, trend: TrendingUp,
  building: Building2, handshake: Handshake, flag: Flag, link: Link2, inbox: Inbox, megaphone: Megaphone, pen: PenLine, "package-check": PackageCheck, layers: Layers,
  wrench: Wrench, tag: Tag, scan: ScanBarcode, clipboard: ClipboardCheck, truck: Truck, siren: Siren, droplets: Droplets, scanline: ScanLine, lock: Lock,
  filecheck: FileCheck2, hardhat: HardHat, shieldplus: ShieldPlus, alert: TriangleAlert, "check-circle": CircleCheck, list: ListChecks, files: Files, camera: Camera,
  eye: Eye, receipt: Receipt, banknote: Banknote, scroll: ScrollText, lifebuoy: LifeBuoy, phone: Phone, users: Users, help: CircleHelp, fileclock: FileClock,
  bell: Bell, trophy: Trophy, package: Package, grad: GraduationCap, atom: Atom, plug: Plug, target: Target, triage: ListFilter, standards: BookCheck, shieldcheck: ShieldCheck, settings: Settings,
};

/** Grouped, collapsible, searchable left navigation. Open/closed state is remembered per browser. */
export function SideNav({ groups, lang, badges }: { groups: NavGroup[]; lang: "en" | "ar"; badges: Record<string, number> }) {
  const path = usePathname();
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  useEffect(() => {
    try { setClosed(JSON.parse(localStorage.getItem("rgs_nav_closed") ?? "{}")); } catch {}
  }, []);
  const toggle = (id: string) => {
    const next = { ...closed, [id]: !closed[id] };
    setClosed(next);
    try { localStorage.setItem("rgs_nav_closed", JSON.stringify(next)); } catch {}
  };
  const active = (href: string) => (href === "/" || href === "/client" ? path === href : path === href || path.startsWith(`${href}/`));
  const needle = q.trim().toLowerCase();
  return (
    <nav className="flex-1 overflow-y-auto px-2 py-2" aria-label={lang === "ar" ? "التنقل الرئيسي" : "Main navigation"}>
      <label className="mb-2 flex items-center gap-2 rounded-md bg-white/10 px-2.5 py-1.5 text-sm">
        <Search className="h-3.5 w-3.5 text-white/60" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === "ar" ? "ابحث في القائمة…" : "Find a page…"} className="w-full bg-transparent text-white placeholder:text-white/50 focus:outline-none" />
      </label>
      {groups.map((g) => {
        const items = needle ? g.items.filter((i) => `${i.en} ${i.ar}`.toLowerCase().includes(needle)) : g.items;
        if (!items.length) return null;
        const isClosed = !needle && closed[g.id] && !items.some((i) => active(i.href));
        return (
          <div key={g.id} className="mb-1">
            <button type="button" onClick={() => toggle(g.id)} aria-expanded={!isClosed} className="flex w-full items-center justify-between rounded px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/50 hover:text-white/80">
              {lang === "ar" ? g.ar : g.en}
              <ChevronDown className={`h-3.5 w-3.5 transition ${isClosed ? "-rotate-90 rtl:rotate-90" : ""}`} />
            </button>
            {!isClosed &&
              items.map((n) => {
                const Icon = ICONS[n.icon] ?? Folder;
                const on = active(n.href);
                const b = n.badge ? badges[n.badge] ?? 0 : 0;
                return (
                  <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] ${on ? "bg-white/15 font-medium text-white" : "text-white/80 hover:bg-white/10 hover:text-white"}`}>
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 leading-tight">{lang === "ar" ? n.ar : n.en}</span>
                    {b > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">{b}</span>}
                  </Link>
                );
              })}
          </div>
        );
      })}
    </nav>
  );
}

/** Project switcher: scopes every page to one site, or all sites the user can see. */
export function ProjectSwitcher({ sites, current, lang, action }: { sites: { id: string; code: string; name: string }[]; current: string; lang: "en" | "ar"; action: (form: FormData) => Promise<void> }) {
  return (
    <form action={action} className="px-3 pb-3">
      <label className="mb-1 block text-[11px] uppercase tracking-wide text-white/50">{lang === "ar" ? "المشروع" : "Project"}</label>
      <select name="site" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="w-full rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-sm text-white [&>option]:text-ink">
        <option value="">{lang === "ar" ? "كل مشاريعي" : "All my projects"}</option>
        {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
      </select>
    </form>
  );
}
