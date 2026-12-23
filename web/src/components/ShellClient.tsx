"use client";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Languages, UserRound } from "lucide-react";
import { setLang, switchUser } from "@/app/actions/auth";

export function LangToggle({ lang, labelText, className }: { lang: "en" | "ar"; labelText: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => start(async () => { await setLang(lang === "en" ? "ar" : "en"); router.refresh(); })}
      className={className ?? "inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs hover:bg-surface"}
    >
      <Languages className="h-3.5 w-3.5" />{labelText}
    </button>
  );
}

export function RoleSwitcher({ users, current, tier, label }: { users: { id: string; name: string; role: string; org: string }[]; current: string; tier: "COMMERCIAL" | "RESTRICTED"; label: string }) {
  const [pending, start] = useTransition();
  return (
    <label className="inline-flex items-center gap-1 rounded-md border border-[color:var(--field-edge)] px-2 py-1 text-xs has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-2 has-[select:focus-visible]:outline-[color:var(--focus)]">
      <UserRound className="h-3.5 w-3.5" />
      <span className="sr-only">{label}</span>
      <select
        disabled={pending}
        value={current}
        onChange={(e) => start(() => switchUser(e.target.value, tier))}
        className="max-w-48 bg-transparent focus-visible:outline-none"
      >
        {users.map((u) => (
          <option key={u.id} value={u.id}>{u.name}, {u.role} ({u.org})</option>
        ))}
      </select>
    </label>
  );
}

/** Entering the portal (after sign-in) starts at the top: a server-action redirect keeps the login page's scroll. */
export function ScrollTopOnEnter() {
  useEffect(() => {
    if (window.location.hash) return;
    // the page settles for a moment (fonts, charts, count-ups); keep it at the top until the person scrolls
    let user = false;
    const mark = () => { user = true; };
    const top = () => { if (!user) window.scrollTo(0, 0); };
    for (const e of ["wheel", "touchstart", "keydown", "mousedown"]) window.addEventListener(e, mark, { once: true, passive: true });
    top();
    const timers = [50, 250, 600, 1200].map((ms) => window.setTimeout(top, ms));
    return () => { timers.forEach(clearTimeout); for (const e of ["wheel", "touchstart", "keydown", "mousedown"]) window.removeEventListener(e, mark); };
  }, []);
  return null;
}
