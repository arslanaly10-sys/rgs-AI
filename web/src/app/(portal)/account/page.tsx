import QRCode from "qrcode";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { otpauthUri, PASSWORD_MIN, unseal } from "@/lib/twostep";
import { cancelEnrol, changePassword, startEnrol, twoStepOff } from "@/app/actions/account";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmEnrol, FreshCodes } from "@/components/AccountForms";
import { Btn, Card, Empty, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";

const SIGN_INS = ["SIGN_IN_PASSWORD", "SIGN_IN_SSO", "SIGN_IN_WEB", "SIGN_IN_BADGE", "SIGN_IN_FAILED", "TWO_STEP_FAILED", "SIGN_IN_LOCKED", "TWO_STEP_ON", "TWO_STEP_OFF", "TWO_STEP_REPLACED", "RECOVERY_CODES_NEW", "PASSWORD_CHANGED"];
const WHAT: Record<string, [string, string]> = {
  SIGN_IN_PASSWORD: ["Signed in with password", "دخول بكلمة المرور"],
  SIGN_IN_SSO: ["Signed in through company sign-in", "دخول عبر نظام الشركة"],
  SIGN_IN_WEB: ["Signed in with the presenter shortcut", "دخول باختصار العرض"],
  SIGN_IN_BADGE: ["Signed in with badge and PIN", "دخول بالبطاقة والرقم السري"],
  SIGN_IN_FAILED: ["Wrong password", "كلمة مرور خاطئة"],
  TWO_STEP_FAILED: ["Wrong two-step code", "رمز تحقق خاطئ"],
  SIGN_IN_LOCKED: ["Refused: account locked", "رُفض: الحساب مقفل"],
  TWO_STEP_ON: ["Two-step turned on", "تفعيل التحقق بخطوتين"],
  TWO_STEP_OFF: ["Two-step turned off", "إيقاف التحقق بخطوتين"],
  TWO_STEP_REPLACED: ["Authenticator app replaced", "استبدال تطبيق المصادقة"],
  RECOVERY_CODES_NEW: ["New recovery codes", "رموز استرداد جديدة"],
  PASSWORD_CHANGED: ["Password changed", "تغيير كلمة المرور"],
};
const field = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-base";

export default async function Account() {
  const s = await requireSession();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: s.user.id }, include: { org: true } });
  const pending = unseal(u.totpPending);
  const qr = pending ? await QRCode.toString(otpauthUri(pending, u.email), { type: "svg", margin: 0, errorCorrectionLevel: "M" }) : "";
  const log = await prisma.auditLog.findMany({ where: { userId: u.id, action: { in: SIGN_INS } }, orderBy: { at: "desc" }, take: 12 });
  const ssoOn = u.org.ssoOn && !!u.org.ssoDomain && u.email.endsWith(`@${u.org.ssoDomain}`);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={L("My sign-in", "دخولي")} sub={L("How you prove it is you: password, two-step code and recovery codes.", "كيف تثبت أنك أنت: كلمة المرور ورمز التحقق ورموز الاسترداد.")} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title={L("Two-step sign-in", "التحقق بخطوتين")}
          actions={u.totpOn ? <Pill tone="good"><ShieldCheck className="h-3.5 w-3.5" />{L("On", "مفعّل")}</Pill> : <Pill tone="warn"><ShieldAlert className="h-3.5 w-3.5" />{L("Off", "متوقف")}</Pill>}>
          <p className="text-sm text-muted">
            {u.org.requireTwoStep
              ? L(`${u.org.name} requires a code from an authenticator app after your password.`, `${u.org.nameAr} تشترط رمزاً من تطبيق المصادقة بعد كلمة المرور.`)
              : L("After your password, ask for a code from an authenticator app on your phone. Recommended.", "بعد كلمة المرور، اطلب رمزاً من تطبيق المصادقة على هاتفك. يُنصح به.")}
          </p>
          {u.totpOn && <p className="mt-2 text-sm">{L(`Set up ${fmtDateTime(u.totpOn, "en")}. ${u.recoveryHashes.length} recovery codes left.`, `أُعدّ في ${fmtDateTime(u.totpOn, "ar")}. بقي ${u.recoveryHashes.length} من رموز الاسترداد.`)}</p>}
          {pending ? (
            <div className="mt-4 rounded-lg bg-surface p-4">
              <p className="text-sm">{L("Scan with your authenticator app, then type the code it shows.", "امسح الرمز بتطبيق المصادقة ثم أدخل الرمز الذي يظهر.")}</p>
              <div className="mx-auto mt-3 w-40 rounded bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
              <p dir="ltr" className="mt-2 break-all text-center font-mono text-xs">{pending.match(/.{1,4}/g)!.join(" ")}</p>
              <div className="mt-3"><ConfirmEnrol ar={ar} /></div>
              <form action={cancelEnrol} className="mt-2"><button className="text-xs text-muted underline">{L("Cancel", "إلغاء")}</button></form>
            </div>
          ) : (
            <form action={startEnrol} className="mt-4"><Btn variant={u.totpOn ? "secondary" : "primary"}>{u.totpOn ? L("Move to a new phone", "نقل إلى هاتف جديد") : L("Set up the app", "إعداد التطبيق")}</Btn></form>
          )}
          {u.totpOn && !pending && (
            <div className="mt-4 space-y-3 border-t border-line pt-4">
              <div>
                <p className="mb-2 text-xs text-muted">{L("Replace your recovery codes. Type a current app code first.", "استبدل رموز الاسترداد. أدخل رمزاً حالياً من التطبيق أولاً.")}</p>
                <FreshCodes ar={ar} />
              </div>
              {!u.org.requireTwoStep && (
                <ActionForm action={twoStepOff} className="flex flex-wrap items-center gap-2">
                  <input name="code" required inputMode="numeric" maxLength={7} dir="ltr" placeholder="000000" aria-label={L("Code from the app", "الرمز من التطبيق")} className="w-36 rounded-lg border border-line px-3 py-2 text-center font-mono" />
                  <Btn variant="secondary">{L("Turn two-step off", "إيقاف التحقق بخطوتين")}</Btn>
                </ActionForm>
              )}
            </div>
          )}
        </Card>
        <Card title={L("Password", "كلمة المرور")}>
          {ssoOn && <p className="mb-3 rounded-lg bg-surface p-3 text-sm">{L(`${u.org.name} signs you in through its own system. Your password here is only a fallback.`, `${u.org.nameAr} تُدخلك عبر نظامها. كلمة المرور هنا احتياطية فقط.`)}</p>}
          <p className="text-sm text-muted">{u.passwordSetAt ? L(`Last set ${fmtDateTime(u.passwordSetAt, "en")}.`, `آخر تعيين ${fmtDateTime(u.passwordSetAt, "ar")}.`) : L("No password set.", "لا توجد كلمة مرور.")}</p>
          <ActionForm action={changePassword} className="mt-3 space-y-2">
            <label className="block text-xs font-medium text-muted">{L("Current password", "كلمة المرور الحالية")}<input name="current" type="password" required autoComplete="current-password" dir="ltr" className={field} /></label>
            <label className="block text-xs font-medium text-muted">{L(`New password, at least ${PASSWORD_MIN} characters`, `كلمة مرور جديدة، ${PASSWORD_MIN} حرفاً على الأقل`)}<input name="next" type="password" required minLength={PASSWORD_MIN} autoComplete="new-password" dir="ltr" className={field} /></label>
            <label className="block text-xs font-medium text-muted">{L("New password again", "كلمة المرور الجديدة مرة أخرى")}<input name="again" type="password" required autoComplete="new-password" dir="ltr" className={field} /></label>
            <Btn>{L("Change password", "تغيير كلمة المرور")}</Btn>
          </ActionForm>
        </Card>
      </div>
      <Card title={L("Recent sign-ins and changes", "آخر عمليات الدخول والتغييرات")} className="mt-4">
        {log.length ? (
          <Table head={[L("When", "متى"), L("What", "ماذا"), L("Device", "الجهاز")]}>
            {log.map((r) => (
              <tr key={r.id} className={/FAILED|LOCKED/.test(r.action) ? "text-tred" : ""}>
                <Td className="tabular whitespace-nowrap">{fmtDateTime(r.at, s.lang)}</Td>
                <Td>{WHAT[r.action] ? (ar ? WHAT[r.action][1] : WHAT[r.action][0]) : r.action}</Td>
                <Td><bdi dir="ltr" className="font-mono text-xs">{r.deviceId ?? ""}</bdi></Td>
              </tr>
            ))}
          </Table>
        ) : <Empty>{L("No sign-ins recorded yet.", "لا توجد عمليات دخول مسجلة بعد.")}</Empty>}
        <p className="mt-2 text-xs text-muted">{L("If you see a sign-in you do not recognise, change your password and tell your administrator.", "إن رأيت دخولاً لا تعرفه، غيّر كلمة المرور وأبلغ المسؤول.")}</p>
      </Card>
    </div>
  );
}
