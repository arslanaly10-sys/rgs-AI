"use client";
import { useActionState, useEffect, useState } from "react";
import { Building2, KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { demoCodes, finishEnrol, passwordSignIn, ssoStart, twoStepEnrol, twoStepVerify } from "@/app/actions/signin";

const field = "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-base";
const primary = "inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60";

/** Email and password. Two-step follows on the next screen when the person or their organization uses it. */
export function PasswordForm({ ar, demoPassword }: { ar: boolean; demoPassword: string }) {
  return (
    <ActionForm action={passwordSignIn} className="space-y-3">
      <label className="block text-xs font-medium text-muted">{ar ? "البريد الإلكتروني للعمل" : "Work email"}
        <input id="signin-email" name="email" type="email" required autoComplete="username" dir="ltr" className={`mt-1 ${field}`} />
      </label>
      <label className="block text-xs font-medium text-muted">{ar ? "كلمة المرور" : "Password"}
        <input id="signin-password" name="password" type="password" required autoComplete="current-password" dir="ltr" className={`mt-1 ${field}`} />
      </label>
      <button className={primary}><KeyRound className="h-4 w-4" />{ar ? "تسجيل الدخول" : "Sign in"}</button>
      <p className="text-xs text-muted">{ar ? <>كلمة مرور العرض لكل الحسابات: <bdi dir="ltr" className="font-mono">{demoPassword}</bdi></> : <>Demo password for every account: <span className="font-mono">{demoPassword}</span></>}</p>
    </ActionForm>
  );
}

/** Demo only: what each sample account's authenticator app shows now, refreshed every 30 seconds. */
export function DemoCodes({ ar, demoPassword, initial }: { ar: boolean; demoPassword: string; initial: Awaited<ReturnType<typeof demoCodes>> }) {
  const [data, setData] = useState(initial);
  const [left, setLeft] = useState(initial.secondsLeft);
  useEffect(() => {
    let alive = true;
    const load = () => demoCodes().then((d) => { if (alive) { setData(d); setLeft(d.secondsLeft); } }).catch(() => {});
    const tick = setInterval(() => setLeft((s) => { if (s <= 1) { load(); return 30; } return s - 1; }), 1000);
    return () => { alive = false; clearInterval(tick); };
  }, []);
  const fill = (email: string) => {
    const e = document.getElementById("signin-email") as HTMLInputElement | null, p = document.getElementById("signin-password") as HTMLInputElement | null;
    if (e) e.value = email;
    if (p) { p.value = demoPassword; p.focus(); }
  };
  if (!data.codes.length) return null;
  return (
    <details className="rounded-lg bg-surface p-3 text-xs">
      <summary className="cursor-pointer font-medium text-ink">{ar ? "حسابات العرض ورموز التحقق" : "Demo accounts and their two-step codes"}</summary>
      <p className="mt-2 text-muted">{ar ? "في النظام الحقيقي يظهر الرمز في تطبيق المصادقة على هاتف الشخص فقط. هنا تُعرض رموز الحسابات التجريبية لتجربة الخطوتين دون هاتف." : "In real use the code only appears in the authenticator app on the person's own phone. Here the sample accounts' codes are shown so you can try two-step without one."}</p>
      <p className="mt-1 text-muted">{ar ? `تتغير الرموز خلال ${left} ثانية.` : `Codes change in ${left} seconds.`}</p>
      <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-white">
        {data.codes.map((c) => (
          <li key={c.email} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <button type="button" onClick={() => fill(c.email)} className="min-w-0 text-start hover:text-brand">
              <span className="block truncate font-medium">{ar ? c.nameAr : c.name}</span>
              <bdi dir="ltr" className="block truncate font-mono text-[11px] text-muted">{c.email}</bdi>
            </button>
            <bdi dir="ltr" className="font-mono text-sm font-semibold tabular">{c.code.slice(0, 3)} {c.code.slice(3)}</bdi>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-muted">{ar ? "اضغط اسماً لتعبئة البريد وكلمة المرور." : "Tap a name to fill in the email and password."}</p>
    </details>
  );
}

const CodeInput = ({ ar }: { ar: boolean }) => (
  <label className="block text-xs font-medium text-muted">{ar ? "الرمز من تطبيق المصادقة" : "Code from your authenticator app"}
    <input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} dir="ltr" autoFocus
      className={`mt-1 ${field} text-center font-mono text-2xl tracking-[0.3em]`} placeholder="000000" />
  </label>
);

/** The second step for someone who already has the app set up, with a recovery code as the way out. */
export function VerifyForm({ ar }: { ar: boolean }) {
  const [recovery, setRecovery] = useState(false);
  return (
    <ActionForm action={twoStepVerify} className="space-y-3">
      {recovery ? (
        <label className="block text-xs font-medium text-muted">{ar ? "رمز استرداد (يصلح مرة واحدة)" : "Recovery code (works once)"}
          <input name="recovery" required autoComplete="off" dir="ltr" autoFocus className={`mt-1 ${field} text-center font-mono uppercase`} placeholder="XXXX-XXXX" />
        </label>
      ) : <CodeInput ar={ar} />}
      <button className={primary}><ShieldCheck className="h-4 w-4" />{ar ? "تحقق وادخل" : "Verify and sign in"}</button>
      <button type="button" onClick={() => setRecovery(!recovery)} className="w-full text-center text-xs text-muted underline">
        {recovery ? (ar ? "استخدم رمز التطبيق" : "Use the app code instead") : (ar ? "لا يوجد هاتف؟ استخدم رمز استرداد" : "No phone? Use a recovery code")}
      </button>
    </ActionForm>
  );
}

/** Recovery codes shown once, after setting up the app. */
export function RecoveryCodes({ codes, ar, next }: { codes: string[]; ar: boolean; next?: boolean }) {
  return (
    <div role="status" className="space-y-3">
      <p className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="h-4 w-4 text-tgreen" />{ar ? "تم إعداد التحقق بخطوتين." : "Two-step sign-in is set up."}</p>
      <p className="text-xs text-muted">{ar ? "احفظ رموز الاسترداد هذه في مكان آمن. كل رمز يصلح مرة واحدة إذا فقدت هاتفك. لن تظهر مرة أخرى." : "Keep these recovery codes somewhere safe. Each works once if you lose your phone. They will not be shown again."}</p>
      <ul dir="ltr" className="grid grid-cols-2 gap-1.5 rounded-lg bg-surface p-3 font-mono text-sm">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      {next && <form action={finishEnrol}><button className={primary}>{ar ? "متابعة إلى البوابة" : "Continue to the portal"}</button></form>}
    </div>
  );
}

/** First-time set up during sign-in: scan, confirm with a code, get recovery codes. */
export function EnrolForm({ ar }: { ar: boolean }) {
  const [state, run, pending] = useActionState(twoStepEnrol, null);
  if (state?.codes) return <RecoveryCodes codes={state.codes} ar={ar} next={state.next} />;
  return (
    <form action={run} className="space-y-3" aria-busy={pending}>
      <CodeInput ar={ar} />
      <button className={primary} disabled={pending}><Smartphone className="h-4 w-4" />{ar ? "تأكيد التطبيق" : "Confirm the app"}</button>
      {state?.error && <p role="alert" className="text-xs font-medium text-tred">{state.error}</p>}
    </form>
  );
}

/** Company sign-in: the work email's domain picks the organization's own identity provider. */
export function CompanyForm({ ar }: { ar: boolean }) {
  return (
    <ActionForm action={ssoStart} className="flex flex-wrap gap-2">
      <input name="email" type="email" required autoComplete="username" dir="ltr" aria-label={ar ? "بريد العمل" : "Work email"} placeholder={ar ? "name@company.com" : "name@company.com"} className={`min-w-0 flex-1 ${field}`} />
      <button className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium hover:border-brand"><Building2 className="h-4 w-4" />{ar ? "دخول الشركة" : "Company sign-in"}</button>
    </ActionForm>
  );
}
