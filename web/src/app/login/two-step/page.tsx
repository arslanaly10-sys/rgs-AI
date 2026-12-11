import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { getLang } from "@/lib/session";
import { tr } from "@/lib/i18n";
import { otpauthUri, unseal } from "@/lib/twostep";
import { cancelSignIn, pendingUser } from "@/app/actions/signin";
import { DemoCodes, EnrolForm, VerifyForm } from "@/components/SignInForms";
import { DEMO_PASSWORD } from "@/lib/twostep";
import { demoCodes } from "@/app/actions/signin";

export const dynamic = "force-dynamic";

export default async function TwoStep() {
  const lang = await getLang(), ar = lang === "ar", t = tr(lang);
  const user = await pendingUser();
  if (!user) redirect("/login");
  const enrol = !user.totpOn;
  const secret = enrol ? unseal(user.totpPending) : null;
  if (enrol && !secret) redirect("/login");
  const qr = secret ? await QRCode.toString(otpauthUri(secret, user.email), { type: "svg", margin: 0, errorCorrectionLevel: "M" }) : "";
  return (
    <div className="min-h-screen bg-surface">
      <div className="bg-amber-100 px-4 py-1 text-center text-[11px] text-amber-900">{t("internalDemo")}</div>
      <main className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-xl border border-line bg-white p-6">
          <h1 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="h-5 w-5 text-brand" />{enrol ? (ar ? "إعداد التحقق بخطوتين" : "Set up two-step sign-in") : (ar ? "التحقق بخطوتين" : "Two-step sign-in")}</h1>
          <p className="mt-1 text-sm text-muted">
            {ar ? (user.nameAr) : user.name}, <bdi dir="ltr">{user.email}</bdi>
          </p>
          {enrol ? (
            <>
              <p className="mt-4 text-sm">{user.org.requireTwoStep
                ? (ar ? `${user.org.nameAr} تشترط التحقق بخطوتين. امسح الرمز بتطبيق مصادقة مثل Microsoft Authenticator أو Google Authenticator، ثم أدخل الرمز الذي يظهر.` : `${user.org.name} requires two-step sign-in. Scan this with an authenticator app such as Microsoft Authenticator or Google Authenticator, then type the code it shows.`)
                : (ar ? "امسح الرمز بتطبيق المصادقة ثم أدخل الرمز الذي يظهر." : "Scan this with your authenticator app, then type the code it shows.")}</p>
              <div className="mx-auto mt-4 w-44" dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="mt-3 text-center text-xs text-muted">{ar ? "لا يمكنك المسح؟ أدخل هذا المفتاح في التطبيق:" : "Cannot scan? Enter this key in the app:"}</p>
              <p dir="ltr" className="mt-1 break-all text-center font-mono text-sm">{secret!.match(/.{1,4}/g)!.join(" ")}</p>
              <div className="mt-5"><EnrolForm ar={ar} /></div>
            </>
          ) : (
            <>
              <p className="mt-4 text-sm">{ar ? "افتح تطبيق المصادقة على هاتفك وأدخل الرمز الحالي لبوابة RGS." : "Open the authenticator app on your phone and type the current code for RGS Portal."}</p>
              <div className="mt-4"><VerifyForm ar={ar} /></div>
            </>
          )}
          <form action={cancelSignIn} className="mt-4 text-center"><button className="text-xs text-muted underline">{ar ? "إلغاء والعودة" : "Cancel and go back"}</button></form>
        </div>
        {!enrol && <div className="mt-4"><DemoCodes ar={ar} demoPassword={DEMO_PASSWORD} initial={await demoCodes()} /></div>}
      </main>
    </div>
  );
}
