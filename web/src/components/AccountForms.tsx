"use client";
import { useActionState } from "react";
import { confirmEnrol, freshRecoveryCodes } from "@/app/actions/account";
import { RecoveryCodes } from "@/components/SignInForms";

const input = "w-36 rounded-lg border border-line bg-white px-3 py-2 text-center font-mono text-lg tracking-[0.2em]";
const btn = "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60";

/** Confirm a new authenticator app with its first code; recovery codes appear once. */
export function ConfirmEnrol({ ar }: { ar: boolean }) {
  const [state, run, pending] = useActionState(confirmEnrol, null);
  if (state?.codes) return <RecoveryCodes codes={state.codes} ar={ar} />;
  return (
    <form action={run} className="flex flex-wrap items-center gap-2">
      <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} dir="ltr" placeholder="000000" aria-label={ar ? "الرمز من التطبيق" : "Code from the app"} className={input} />
      <button className={btn} disabled={pending}>{ar ? "تأكيد" : "Confirm"}</button>
      {state?.error && <p role="alert" className="w-full text-xs font-medium text-tred">{state.error}</p>}
    </form>
  );
}

/** New recovery codes, after proving it is you with a current app code. */
export function FreshCodes({ ar }: { ar: boolean }) {
  const [state, run, pending] = useActionState(freshRecoveryCodes, null);
  if (state?.codes) return <RecoveryCodes codes={state.codes} ar={ar} />;
  return (
    <form action={run} className="flex flex-wrap items-center gap-2">
      <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} dir="ltr" placeholder="000000" aria-label={ar ? "الرمز من التطبيق" : "Code from the app"} className={input} />
      <button className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium hover:border-brand disabled:opacity-60" disabled={pending}>{ar ? "رموز استرداد جديدة" : "New recovery codes"}</button>
      {state?.error && <p role="alert" className="w-full text-xs font-medium text-tred">{state.error}</p>}
    </form>
  );
}
