"use client";
import { useActionState } from "react";
import { ShieldX, CheckCircle2 } from "lucide-react";
import { addToCrew, type CrewResult } from "@/app/actions/ops";

export function AddCrew({ siteId, candidates, lang, defaultWorker }: { siteId: string; candidates: { id: string; label: string }[]; lang: "en" | "ar"; defaultWorker?: string }) {
  const [state, action, pending] = useActionState<CrewResult, FormData>(addToCrew, null);
  const ar = lang === "ar";
  return (
    <div>
      <form action={action} className="flex flex-wrap gap-2">
        <input type="hidden" name="siteId" value={siteId} />
        <select name="workerId" defaultValue={defaultWorker} className="min-w-72 flex-1 rounded-md border border-line px-3 py-2 text-sm">
          {candidates.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <button disabled={pending} className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white">{ar ? "إضافة إلى الطاقم" : "Add to crew"}</button>
      </form>
      {state && (
        <div className={`mt-3 rounded-lg px-4 py-3 text-sm ${state.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-900"}`}>
          <div className="flex items-center gap-2 font-semibold">{state.ok ? <CheckCircle2 className="h-4 w-4" /> : <ShieldX className="h-4 w-4" />}{state.ok ? state.message : (ar ? "تم الحظر: " : "Blocked: ") + state.message}</div>
          {state.reasons && state.reasons.length > 0 && <ul className="mt-1 list-disc ps-6">{state.reasons.map((r, i) => <li key={i}>{ar ? r.ar : r.en}</li>)}</ul>}
          {!state.ok && <div className="mt-1 text-xs opacity-80">{ar ? "سُجّل في سجل التدقيق وأُبلغت الموارد البشرية." : "Logged in the audit trail; HR notified."}</div>}
        </div>
      )}
    </div>
  );
}
