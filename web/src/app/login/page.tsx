import { Motion } from "@/components/Motion";
import Link from "next/link";
import { Cloud, Lock, MousePointerClick } from "lucide-react";
import { prisma } from "@/lib/db";
import { getLang } from "@/lib/session";
import { tr, label } from "@/lib/i18n";
import { webLogin } from "@/app/actions/auth";
import { Hero } from "@/components/Hero";
import SpotlightCard from "@/components/bits/SpotlightCard";
import { CtaBand, ctaPrimary, ctaSecondary } from "@/components/CtaBand";
import { ForgetPages } from "@/components/ForgetPages";
import { CompanyForm, DemoCodes, PasswordForm } from "@/components/SignInForms";
import { DEMO_PASSWORD } from "@/lib/twostep";
import { demoCodes } from "@/app/actions/signin";

const SSO_NOTE: Record<string, [string, string]> = {
  expired: ["The company sign-in took too long. Try again.", "استغرق دخول الشركة وقتاً طويلاً. حاول مرة أخرى."],
  mismatch: ["That company sign-in answer did not belong to this browser, so it was refused.", "رُفض رد دخول الشركة لأنه لا يخص هذا المتصفح."],
  cancelled: ["Company sign-in was cancelled.", "أُلغي دخول الشركة."],
  off: ["Company sign-in has been switched off for this organization.", "أُوقف دخول الشركة لهذه الجهة."],
  failed: ["Your company's sign-in service did not confirm who you are. Try again or use your password.", "لم تؤكد خدمة الدخول لدى شركتك هويتك. حاول مرة أخرى أو استخدم كلمة المرور."],
  nouser: ["Your company confirmed who you are, but you do not have access to this portal yet. Ask your administrator to invite you.", "أكدت شركتك هويتك، لكن ليس لديك وصول إلى البوابة بعد. اطلب من المسؤول دعوتك."],
};

export default async function Login({ searchParams }: { searchParams: Promise<{ sso?: string }> }) {
  const lang = await getLang();
  const ssoNote = SSO_NOTE[(await searchParams).sso ?? ""];
  const t = tr(lang);
  const users = await prisma.user.findMany({ include: { org: true }, orderBy: [{ orgId: "desc" }, { role: "asc" }] });
  const rgs = users.filter((u) => u.org.type === "RGS");
  const clients = users.filter((u) => u.org.type === "CLIENT");
  const [sites, scaffolds, inspections] = await Promise.all([prisma.site.count(), prisma.scaffold.count(), prisma.inspection.count()]);
  const ar = lang === "ar";
  const pick = (id: string) => users.find((u) => u.id === id);
  // The three people a board member most wants to be: the client, the field, and the office.
  const quick = [
    { u: pick("u-arc-admin"), en: "the Aramco client", ar: "عميل أرامكو" },
    { u: pick("u-insp"), en: "an inspector", ar: "مفتش" },
    { u: pick("u-admin"), en: "the RGS admin", ar: "مدير نظام RGS" },
  ].filter((q) => q.u);
  const UserBtn = ({ u }: { u: (typeof users)[number] }) => (
    <form data-anim="item" action={webLogin.bind(null, u.id)}>
      <button className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-start hover:border-brand hover:bg-surface">
        <div className="text-sm font-medium">{lang === "ar" ? u.nameAr : u.name}</div>
        <div className="text-xs text-muted">{label(u.role, lang)}, {lang === "ar" ? u.org.nameAr : u.org.name}</div>
      </button>
    </form>
  );
  return (
    <div className="min-h-screen bg-surface">
      <ForgetPages />
      <div className="bg-amber-100 px-4 py-1 text-center text-[11px] text-amber-900">{t("internalDemo")}</div>
      <Hero lang={lang} appName={t("appName")} appSub={t("appSub")} langLabel={t("language")} />
      <Motion className="mx-auto max-w-5xl px-4 py-12">
        <div id="signin" data-anim="head" className="mb-6 scroll-mt-6">
          <h2 className="text-xl font-semibold text-ink">{lang === "ar" ? "اختر طريقة الدخول" : "Choose how to sign in"}</h2>
          <p className="mt-1 text-sm text-muted">{lang === "ar" ? "كل الأسماء والبيانات وهمية. اختر أي شخص لترى البوابة من منظوره." : "Every name and number is fictional. Pick anyone to see the portal through their eyes."}</p>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <SpotlightCard data-anim="card" theme="light" spotlightColor="var(--brand)" intensity={0.35} spotlightSize={320} className="rounded-xl p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Cloud className="h-4 w-4 text-brand" />{t("loginWeb")}</h2>
            <p className="mt-1 text-xs text-muted">{lang === "ar" ? "للعملاء وموظفي المكتب. يُعرض المستوى التجاري فقط مع إخفاء البيانات الشخصية." : "For clients and office staff. Commercial tier only; personal data is masked."}</p>
            <div className="mt-4"><PasswordForm ar={ar} demoPassword={DEMO_PASSWORD} /></div>
            <div className="mt-3"><DemoCodes ar={ar} demoPassword={DEMO_PASSWORD} initial={await demoCodes()} /></div>
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 text-xs font-medium text-muted">{ar ? "أو عبر نظام الدخول في شركتك" : "Or through your company's own sign-in"}</h3>
              <CompanyForm ar={ar} />
              {ssoNote && <p role="alert" className="mt-2 text-xs font-medium text-tred">{ar ? ssoNote[1] : ssoNote[0]}</p>}
            </div>
            <details className="mt-5 border-t border-line pt-4">
              <summary className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted"><MousePointerClick className="h-3.5 w-3.5" />{ar ? "اختصار العرض: الدخول كأي شخص دون كلمة مرور" : "Presenter shortcut: go in as anyone, no password"}</summary>
              <p className="mt-2 text-xs text-muted">{ar ? "للعرض التجريبي فقط؛ لا يوجد في النظام الحقيقي." : "For the demo only; the real build has no such shortcut."}</p>
              <h3 className="mt-3 mb-2 text-xs font-medium text-muted">RGS</h3>
              <div className="grid gap-2">{rgs.map((u) => <UserBtn key={u.id} u={u} />)}</div>
              <h3 className="mt-4 mb-2 text-xs font-medium text-muted">{lang === "ar" ? "العملاء" : "Clients"}</h3>
              <div className="grid gap-2">{clients.map((u) => <UserBtn key={u.id} u={u} />)}</div>
            </details>
          </SpotlightCard>
          <SpotlightCard data-anim="card" theme="light" spotlightColor="var(--brand)" intensity={0.35} spotlightSize={320} className="rounded-xl p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Lock className="h-4 w-4 text-restricted" />{t("loginKiosk")}</h2>
            <p className="mt-1 text-xs text-muted">{lang === "ar" ? "أجهزة ثابتة وأجهزة لوحية معتمدة للمنطقة 1 فقط. لا أجهزة شخصية. البطاقة + الرقم السري." : "Fixed terminals and registered Zone 1 tablets only. No personal devices. Badge + PIN."}</p>
            <Link href="/kiosk" className="mt-4 inline-flex w-full items-center justify-center rounded-lg bg-restricted px-4 py-3 text-sm font-semibold text-white hover:opacity-90">
              {lang === "ar" ? "فتح شاشة جهاز الموقع" : "Open site terminal screen"}
            </Link>
            <div className="mt-4 rounded-lg bg-surface p-3 text-xs text-muted">
              <div className="font-medium text-ink">{lang === "ar" ? "بطاقات تجريبية (الرقم السري 1234)" : "Demo badges (PIN 1234)"}</div>
              <ul className="mt-1 space-y-0.5 font-mono">
                {users.filter((u) => !["CLIENT_REP", "CLIENT_ADMIN"].includes(u.role)).map((u) => (
                  <li key={u.id}>{u.badgeId}: {lang === "ar" ? u.nameAr : u.name}</li>
                ))}
              </ul>
            </div>
          </SpotlightCard>
        </div>
        <div data-anim="card" className="mt-12">
          <CtaBand id="tour"
            title={ar ? "شاهد البوابة كما يراها من سيستخدمها." : "See the portal as the people who would use it."}
            sub={ar ? "ادخل مباشرة كعميل أو مفتش ميداني أو مدير المكتب. يمكنك الخروج والتبديل في أي وقت." : "Go straight in as the client, a field inspector or the office admin. Sign out and switch at any time."}
            stats={[
              { value: String(sites), label: ar ? "مواقع" : "Sites" },
              { value: scaffolds.toLocaleString("en-US"), label: ar ? "سقالات موسومة" : "Tagged scaffolds" },
              { value: inspections.toLocaleString("en-US"), label: ar ? "فحوصات مسجلة" : "Inspections logged" },
              { value: String(users.length), label: ar ? "أشخاص تجريبيون" : "Demo people" },
            ]}
            note={ar ? "بيانات تجريبية وهمية بالكامل؛ الأرقام أعلاه تُحسب من قاعدة بيانات العرض." : "Entirely fictional demo data; the figures above are counted live from the demo database."}>
            {quick.map((q, i) => (
              <form key={q.u!.id} action={webLogin.bind(null, q.u!.id)}>
                <button className={i === 0 ? ctaPrimary : ctaSecondary}>{ar ? `ادخل ك${q.ar}` : `Enter as ${q.en}`}</button>
              </form>
            ))}
          </CtaBand>
        </div>
      </Motion>
    </div>
  );
}
