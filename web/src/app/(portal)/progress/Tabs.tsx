import Link from "next/link";
export function ProgressTabs({ active, lang, client }: { active: string; lang: "en" | "ar"; client: boolean }) {
  const ar = lang === "ar";
  const tabs = [
    { href: "/progress", key: "reports", l: ar ? "التقارير اليومية" : "Daily reports" },
    ...(!client ? [{ href: "/progress/timesheets", key: "timesheets", l: ar ? "سجلات الدوام" : "Timesheets" }] : []),
    { href: "/progress/variations", key: "variations", l: ar ? "أوامر التغيير" : "Variations" },
  ];
  return (
    <div className="mb-4 flex gap-1 border-b border-line">
      {tabs.map((t) => <Link key={t.key} href={t.href} className={`-mb-px border-b-2 px-3 py-2 text-sm ${active === t.key ? "border-brand font-semibold text-brand" : "border-transparent text-muted"}`}>{t.l}</Link>)}
    </div>
  );
}
