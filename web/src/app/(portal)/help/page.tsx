import Link from "next/link";
import { requireSession, isClient } from "@/lib/session";
import { Btn, Card, PageHeader } from "@/components/ui";
import { HELP, GLOSSARY } from "@/lib/help";

export default async function Help({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const topics = HELP.map((t) => ({ ...t, items: t.items.filter((i) => (!i.who || (i.who === "client") === client) && (!q || `${i.q} ${i.qa} ${i.a} ${i.aa}`.toLowerCase().includes(q))) })).filter((t) => t.items.length);
  return (
    <div className="space-y-6">
      <PageHeader title={L("Help centre", "مركز المساعدة")} sub={L("Short answers to the questions people ask most. Still stuck? Ask the agent (bottom corner) or raise a ticket — a person answers.", "إجابات مختصرة لأكثر الأسئلة شيوعاً. ما زلت بحاجة؟ اسأل الوكيل أو ارفع تذكرة.")} />
      <form className="flex max-w-xl gap-2">
        <input name="q" defaultValue={q} placeholder={L("Search help…", "ابحث في المساعدة…")} className="min-w-0 flex-1 rounded border border-line px-3 py-2 text-sm" />
        <Btn variant="secondary">{L("Search", "بحث")}</Btn>
        {q && <Link href="/help" className="self-center text-sm text-brand">{L("Clear", "مسح")}</Link>}
      </form>
      {topics.length === 0 && <Card><p className="text-sm">{L("No answer matches.", "لا توجد إجابة مطابقة.")} <Link href="/support" className="text-brand">{L("Raise a ticket", "ارفع تذكرة")}</Link></p></Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        {topics.map((t) => (
          <Card key={t.topic} title={ar ? t.topicAr : t.topic}>
            <div className="divide-y divide-line">
              {t.items.map((i) => (
                <details key={i.q} className="group py-2" open={!!q}>
                  <summary className="cursor-pointer list-none font-medium marker:hidden"><span className="me-1 inline-block transition group-open:rotate-90">›</span>{ar ? i.qa : i.q}</summary>
                  <p className="mt-1 ps-4 text-sm text-slate-600">{ar ? i.aa : i.a} {i.href && <Link href={i.href} className="text-brand">{L("Open", "فتح")} →</Link>}</p>
                </details>
              ))}
            </div>
          </Card>
        ))}
      </div>
      <Card title={L("Glossary", "المصطلحات")}>
        <dl className="grid gap-x-6 gap-y-1 text-sm md:grid-cols-2">{GLOSSARY.map(([k, en, a]) => <div key={k}><dt className="inline font-mono font-semibold">{k}</dt> — <dd className="inline text-slate-600">{ar ? a : en}</dd></div>)}</dl>
      </Card>
    </div>
  );
}
