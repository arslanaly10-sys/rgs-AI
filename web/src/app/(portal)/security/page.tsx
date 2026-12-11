import { notFound } from "next/navigation";
import { Building2, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { setRequireTwoStep, saveSso } from "@/app/actions/account";
import { callbackUrl } from "@/app/actions/signin";
import { ActionForm } from "@/components/ActionForm";
import { Btn, Card, Kpi, PageHeader, Pill, fmtDateTime } from "@/components/ui";

const field = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm";

export default async function Security() {
  const s = await requireSession();
  const admin = s.user.role === "ADMIN";
  if (!admin && s.user.role !== "CLIENT_ADMIN") notFound();
  const ar = s.lang === "ar", L = (en: string, a: string) => (ar ? a : en);
  const orgs = (await prisma.organization.findMany({
    where: admin ? {} : { id: s.user.orgId },
    orderBy: { name: "asc" },
    include: { users: { where: { active: true }, select: { id: true, name: true, nameAr: true, totpOn: true, email: true } } },
  })).sort((a, b) => Number(b.type === "RGS") - Number(a.type === "RGS")); // RGS first, then clients A to Z
  const since = new Date(Date.now() - 30 * 864e5);
  const ids = orgs.flatMap((o) => o.users.map((u) => u.id));
  const [pw, sso, shortcut, failed] = await Promise.all(["SIGN_IN_PASSWORD", "SIGN_IN_SSO", "SIGN_IN_WEB", "SIGN_IN_FAILED"].map((action) => prisma.auditLog.count({ where: { action, userId: { in: ids }, at: { gte: since } } })));
  const people = orgs.reduce((n, o) => n + o.users.length, 0), withApp = orgs.reduce((n, o) => n + o.users.filter((u) => u.totpOn).length, 0);
  const redirect = await callbackUrl();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={L("Sign-in and security", "الدخول والأمان")}
        sub={admin ? L("Sign-in rules for RGS and every client organization: two-step codes and each organization's own company sign-in.", "قواعد الدخول لـ RGS ولكل جهة عميلة: رموز التحقق بخطوتين ونظام الدخول الخاص بكل جهة.")
          : L("Sign-in rules for your organization: two-step codes and your company's own sign-in.", "قواعد الدخول لجهتك: رموز التحقق بخطوتين ونظام الدخول الخاص بشركتك.")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Kpi label={L("People with two-step", "أشخاص بالتحقق بخطوتين")} value={ar ? `${withApp} من ${people}` : `${withApp} of ${people}`} tone={withApp === people ? "good" : "warn"} />
        <Kpi label={L("Password sign-ins, 30 days", "دخول بكلمة المرور، 30 يوماً")} value={String(pw)} />
        <Kpi label={L("Company sign-ins, 30 days", "دخول عبر الشركة، 30 يوماً")} value={String(sso)} />
        <Kpi label={L("Wrong passwords, 30 days", "كلمات مرور خاطئة، 30 يوماً")} value={String(failed)} tone={failed ? "warn" : "neutral"} sub={shortcut ? L(`${shortcut} presenter shortcut sign-ins`, `${shortcut} دخول باختصار العرض`) : undefined} />
      </div>
      <div className="space-y-4">
        {orgs.map((o) => {
          const missing = o.users.filter((u) => !u.totpOn);
          const status = o.ssoOn ? <Pill tone="good">{L("Company sign-in on", "دخول الشركة مفعّل")}</Pill> : o.ssoIssuer ? <Pill tone="warn">{L("Company sign-in off", "دخول الشركة متوقف")}</Pill> : <Pill>{L("Company sign-in not connected", "دخول الشركة غير مربوط")}</Pill>;
          return (
            <Card key={o.id} title={ar ? o.nameAr : o.name} actions={<div className="flex flex-wrap gap-1.5">{o.requireTwoStep && <Pill tone="good"><ShieldCheck className="h-3.5 w-3.5" />{L("Two-step required", "التحقق بخطوتين إلزامي")}</Pill>}{status}</div>}>
              <div className="grid gap-6 md:grid-cols-2">
                <section>
                  <h3 className="text-sm font-semibold">{L("Two-step sign-in", "التحقق بخطوتين")}</h3>
                  <p className="mt-1 text-sm text-muted">{ar ? `${o.users.length - missing.length} من ${o.users.length} أشخاص أعدّوا تطبيق المصادقة.` : `${o.users.length - missing.length} of ${o.users.length} people have an authenticator app set up.`}</p>
                  {missing.length > 0 && <p className="mt-1 text-xs text-muted">{L("Not yet: ", "لم يُعدّ بعد: ")}{missing.map((u) => (ar ? u.nameAr : u.name)).join(ar ? "، " : ", ")}</p>}
                  <ActionForm action={setRequireTwoStep} className="mt-3 flex flex-wrap items-center gap-3">
                    <input type="hidden" name="orgId" value={o.id} />
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="require" defaultChecked={o.requireTwoStep} className="h-4 w-4" />{L("Require it for everyone", "إلزامه للجميع")}</label>
                    <Btn variant="secondary">{L("Save", "حفظ")}</Btn>
                  </ActionForm>
                  <p className="mt-2 text-xs text-muted">{L("Required means people without the app must set it up at their next password sign-in. Company sign-in relies on the organization's own checks instead.", "الإلزام يعني أن من لم يُعدّ التطبيق يُعدّه عند دخوله التالي بكلمة المرور. أما دخول الشركة فيعتمد على تحقق الجهة نفسها.")}</p>
                </section>
                <section>
                  <h3 className="flex items-center gap-2 text-sm font-semibold"><Building2 className="h-4 w-4" />{L("Company sign-in", "دخول الشركة")}</h3>
                  <p className="mt-1 text-sm text-muted">{L("People type their work email and sign in through their own company's system, for example Microsoft Entra ID or Google Workspace. Only people already invited here get in.", "يكتب الشخص بريد العمل ويدخل عبر نظام شركته، مثل Microsoft Entra ID أو Google Workspace. لا يدخل إلا من دُعي مسبقاً.")}</p>
                  {o.ssoCheckedAt && <p className={`mt-1 text-xs ${o.ssoCheckNote === "OK" ? "text-tgreen" : "text-tred"}`}>{o.ssoCheckNote === "OK" ? L(`Provider reached ${fmtDateTime(o.ssoCheckedAt, "en")}.`, `تم الوصول إلى المزود ${fmtDateTime(o.ssoCheckedAt, "ar")}.`) : L(`Last check failed: ${o.ssoCheckNote}`, `فشل آخر فحص: ${o.ssoCheckNote}`)}</p>}
                  <ActionForm action={saveSso} className="mt-3 space-y-2">
                    <input type="hidden" name="orgId" value={o.id} />
                    <label className="block text-xs font-medium text-muted">{L("Email domain", "نطاق البريد")}
                      <input name="domain" defaultValue={o.ssoDomain ?? ""} readOnly={!admin} dir="ltr" placeholder="company.com" className={`${field} ${!admin ? "bg-surface" : ""}`} />
                    </label>
                    <label className="block text-xs font-medium text-muted">{L("Issuer address", "عنوان المُصدر")}
                      <input name="issuer" defaultValue={o.ssoIssuer ?? ""} dir="ltr" placeholder="https://login.microsoftonline.com/<tenant>/v2.0" className={field} />
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block text-xs font-medium text-muted">{L("Client ID", "معرّف التطبيق")}
                        <input name="clientId" defaultValue={o.ssoClientId ?? ""} dir="ltr" autoComplete="off" className={field} />
                      </label>
                      <label className="block text-xs font-medium text-muted">{L("Client secret", "سر التطبيق")}
                        <input name="secret" type="password" dir="ltr" autoComplete="new-password" placeholder={o.ssoSecret ? L("Saved; type to replace", "محفوظ؛ اكتب للاستبدال") : ""} className={field} />
                      </label>
                    </div>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="on" defaultChecked={o.ssoOn} className="h-4 w-4" />{L("Switch company sign-in on", "تشغيل دخول الشركة")}</label>
                    <Btn variant="secondary">{L("Check and save", "افحص واحفظ")}</Btn>
                  </ActionForm>
                  <p className="mt-2 text-xs text-muted">{L("In the provider, register a web app with this return address:", "في مزود الهوية، سجّل تطبيق ويب بعنوان العودة هذا:")}</p>
                  <p dir="ltr" className="mt-1 break-all rounded bg-surface px-2 py-1 font-mono text-xs">{redirect}</p>
                  <p className="mt-2 text-xs text-muted">{L("The secret is stored encrypted and never shown again.", "يُحفظ السر مشفراً ولا يظهر مرة أخرى.")}</p>
                </section>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
