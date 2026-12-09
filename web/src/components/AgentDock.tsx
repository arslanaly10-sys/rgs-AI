"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Bot, X } from "lucide-react";
import { askDock } from "@/app/actions/dock";

export function AgentDock({ lang }: { lang: string }) {
  const ar = lang === "ar";
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [log, setLog] = useState<{ me: boolean; text: string; href?: string }[]>([]);
  const [pending, start] = useTransition();
  const send = (text: string) => {
    if (!text.trim()) return;
    setLog((l) => [...l, { me: true, text }]); setQ("");
    start(async () => { const r = await askDock(text, path); setLog((l) => [...l, { me: false, text: r.text, href: r.href }]); });
  };
  if (path.startsWith("/agents/photo") || path.startsWith("/channels")) return null;
  return (
    <div className="fixed bottom-5 end-5 z-40 print:hidden">
      {open && (
        <div className="mb-3 flex h-[440px] w-[360px] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-brand px-4 py-2.5 text-brand-ink"><span className="flex items-center gap-2 font-medium"><Bot className="h-4 w-4" />{ar ? "وكيل RGS" : "RGS agent"}</span><button onClick={() => setOpen(false)} aria-label="close"><X className="h-4 w-4" /></button></div>
          <div className="flex-1 space-y-2 overflow-auto p-3 text-sm">
            {!log.length && <div className="text-muted">{ar ? "اسأل عن رقم بطاقة، التقدم، التصاريح أو الفواتير، أو أعطِ تعليمات. أنا أعمل على مشاريعك فقط." : "Ask about a tag number, progress, permits or invoices, or give an instruction. I only see your projects."}
              <div className="mt-2 flex flex-wrap gap-1">{(ar ? ["متى يكتمل العمل؟", "التصاريح الحالية"] : ["When will insulation finish?", "Which permits are open?", "Send me the statement"]).map((c) => <button key={c} onClick={() => send(c)} className="rounded-full border border-line px-2 py-0.5 text-xs hover:border-brand">{c}</button>)}</div></div>}
            {log.map((m, i) => <div key={i} className={`flex ${m.me ? "justify-end" : ""}`}><div className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 ${m.me ? "bg-brand text-brand-ink" : "bg-surface"}`} dir="auto">{m.text}{m.href && <Link href={m.href} className="mt-1 block text-xs text-brand">{ar ? "فتح ←" : "Open →"}</Link>}</div></div>)}
            {pending && <div className="animate-pulse text-xs text-muted">{ar ? "يفكر…" : "Working…"}</div>}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(q); }} className="flex gap-2 border-t border-line p-2"><input value={q} onChange={(e) => setQ(e.target.value)} dir="auto" placeholder={ar ? "اكتب…" : "Type…"} className="min-w-0 flex-1 rounded-md border border-line px-2 py-1.5 text-sm" /><button className="rounded-md bg-brand px-3 text-sm text-brand-ink">{ar ? "إرسال" : "Send"}</button></form>
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} className="ms-auto flex items-center gap-2 rounded-full bg-brand px-4 py-3 text-sm font-medium text-brand-ink shadow-lg hover:bg-brand/90"><Bot className="h-4 w-4" />{ar ? "اسأل الوكيل" : "Ask the agent"}</button>
    </div>
  );
}
