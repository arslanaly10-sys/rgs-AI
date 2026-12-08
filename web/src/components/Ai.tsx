"use client";
import { useTransition, useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { Pill } from "./ui";

/** The visible guardrail strip on every AI output: AI-draft badge, confidence, route, sources. */
export function AiBadge({ confidence, route, lang = "en", status }: { confidence?: number | null; route?: string; lang?: "en" | "ar"; status?: string }) {
  const ar = lang === "ar";
  const pct = confidence == null ? null : Math.round(confidence * 100);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Pill tone="ai"><Sparkles className="h-3 w-3" />{ar ? "مسودة ذكاء اصطناعي" : "AI draft"}</Pill>
      {pct != null && <Pill tone={pct >= 80 ? "good" : pct >= 60 ? "warn" : "bad"}>{ar ? "الثقة" : "Confidence"} {pct}%</Pill>}
      {route && <Pill tone={route === "LOCAL_MODEL" ? "restricted" : "info"}>{route === "LOCAL_MODEL" ? (ar ? "نموذج محلي" : "Local model route") : (ar ? "سحابة داخل المملكة" : "KSA cloud route")}</Pill>}
      {status && status !== "PENDING" && status !== "INFO" && <Pill tone={status === "APPROVED" ? "good" : "bad"}>{status}</Pill>}
    </span>
  );
}

/** Button that runs a server action returning {ok,message}, with spinner and result message. */
export function AiRunButton({ action, label, busyLabel }: { action: () => Promise<{ ok: boolean; message: string } | null>; label: string; busyLabel: string }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" disabled={pending} onClick={() => start(async () => setRes(await action()))}
        className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{pending ? busyLabel : label}
      </button>
      {res && <span className={`max-w-md text-xs ${res.ok ? "text-muted" : "text-red-700"}`}>{res.message}</span>}
    </span>
  );
}
