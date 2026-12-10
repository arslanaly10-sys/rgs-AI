"use client";
import { useActionState, type ReactNode } from "react";

export type ActionResult = { error?: string; ok?: string } | null;

/** A form whose server action can refuse with a reason. The reason shows under the form instead of an error page. */
export function ActionForm({ action, children, className }: { action: (prev: ActionResult, form: FormData) => Promise<ActionResult>; children: ReactNode; className?: string }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={className} aria-busy={pending}>
      {children}
      {state?.error && <p role="alert" className="w-full basis-full text-xs font-medium text-tred">{state.error}</p>}
      {state?.ok && <p role="status" className="w-full basis-full text-xs text-muted">{state.ok}</p>}
    </form>
  );
}
