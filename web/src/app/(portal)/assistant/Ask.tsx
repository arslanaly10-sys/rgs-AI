"use client";
import { useActionState } from "react";
import { Loader2, Send } from "lucide-react";
import { askAssistant, type AssistantResult } from "@/app/actions/ai";
import { AiBadge } from "@/components/Ai";

export function Ask({ lang, examples }: { lang: "en" | "ar"; examples: string[] }) {
  const ar = lang === "ar";
  const [res, act, pending] = useActionState<AssistantResult, FormData>(askAssistant, null);
  return (
    <div>
      <form action={act} className="flex gap-2">
        <input id="q" name="q" dir="auto" required placeholder={ar ? "اسأل عن الإجراءات أو العقد…" : "Ask about procedures or your contract…"} className="flex-1 rounded-md border border-line px-3 py-2" />
        <button disabled={pending} className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{ar ? "اسأل" : "Ask"}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {examples.map((e) => (
          <button key={e} type="button" dir="auto" className="rounded-full bg-surface px-2.5 py-1 text-xs hover:bg-indigo-50"
            onClick={() => { const i = document.getElementById("q") as HTMLInputElement; i.value = e; i.form?.requestSubmit(); }}>{e}</button>
        ))}
      </div>
      {res && !res.ok && <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{res.message}</p>}
      {res?.ok && res.data && (
        <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/30 p-4">
          <AiBadge confidence={res.data.confidence} route={res.route} lang={lang} />
          <p dir="auto" className="mt-3 whitespace-pre-line">{res.data.answer}</p>
          {res.data.citations.length > 0 ? (
            <div className="mt-3 space-y-1.5">
              <div className="text-xs font-semibold uppercase text-muted">{ar ? "المصادر" : "Sources"}</div>
              {res.data.citations.map((c, i) => (
                <div key={i} className="rounded border border-line bg-white p-2 text-xs">
                  <div className="font-medium">{res.docTitles?.[c.docId] ?? c.docId} · {c.section}</div>
                  <div dir="auto" className="mt-0.5 text-muted">“{c.quote}”</div>
                </div>
              ))}
            </div>
          ) : <p className="mt-2 text-xs text-muted">{ar ? "لا توجد مصادر — لا يُعتمد على هذه الإجابة." : "No sources — this answer must not be relied on."}</p>}
          <p className="mt-3 text-xs text-muted">{ar ? "سُجّل هذا السؤال والإجابة في سجل التدقيق." : "This question and answer were logged to the audit trail."}</p>
        </div>
      )}
    </div>
  );
}
