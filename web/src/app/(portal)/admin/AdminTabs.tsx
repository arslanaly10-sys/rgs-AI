import Link from "next/link";
export function AdminTabs({ active, ar, client }: { active: string; ar: boolean; client: boolean }) {
  const tabs = [
    { href: "/admin", k: "users", l: ar ? "المستخدمون" : "Users" },
    ...(!client ? [
      { href: "/admin/devices", k: "devices", l: ar ? "سجل الأجهزة" : "Device registry" },
      { href: "/admin/sync", k: "sync", l: ar ? "دون اتصال والمزامنة" : "Offline & sync" },
    ] : []),
  ];
  return <div className="mb-4 flex gap-1 border-b border-line">{tabs.map((t) => <Link key={t.k} href={t.href} className={`-mb-px border-b-2 px-3 py-2 text-sm ${active === t.k ? "border-brand font-semibold text-brand" : "border-transparent text-muted"}`}>{t.l}</Link>)}</div>;
}
