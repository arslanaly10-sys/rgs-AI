// Login hero: headline, live numbers from the demo database, and product cards floating over a site photo.
// Original design; motion in HeroFx. Photo: Wikimedia Commons, CC BY-SA 3.0 (credited on the image).
import Magnet from "@/components/bits/Magnet";
import ShinyText from "@/components/bits/ShinyText";
import Link from "next/link";
import { ArrowDown, Bot, MonitorSmartphone, ShieldCheck, Undo2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { HeroFx } from "@/components/HeroFx";
import { LangToggle } from "@/components/ShellClient";

const DAY = 86_400_000;

export async function Hero({ lang, appName, appSub, langLabel }: { lang: "en" | "ar"; appName: string; appSub: string; langLabel: string }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const now = new Date();
  const since = new Date(now.getTime() - 30 * DAY);
  const [live, inUse, valid, workers, actions, lastAction, tag] = await Promise.all([
    prisma.scaffold.count({ where: { status: { not: "DISMANTLED" } } }),
    prisma.scaffold.count({ where: { inUse: true } }),
    // Same rule as the dashboard (lib/insights.ts): unexpired, not red, not due for re-inspection.
    prisma.scaffold.count({ where: { inUse: true, tagExpiresAt: { gte: now }, tagColor: { not: "RED" }, inspectionDue: false } }),
    prisma.worker.count(),
    prisma.agentAction.findMany({ where: { at: { gte: since }, status: { not: "UNDONE" } }, select: { minutesSaved: true } }),
    prisma.agentAction.findFirst({ where: { status: "DONE" }, orderBy: { at: "desc" }, include: { agent: true } }),
    prisma.scaffold.findFirst({ where: { inUse: true, tagColor: "GREEN", inspectionDue: false, tagExpiresAt: { gte: now } }, orderBy: { tagIssuedAt: "desc" }, include: { site: true } }),
  ]);
  const compliance = inUse ? Math.round((valid / inUse) * 100) : 0;
  const hours = Math.round(actions.reduce((a, x) => a + x.minutesSaved, 0) / 60);
  const fmtDate = (d: Date) => d.toLocaleDateString(ar ? "ar-SA-u-nu-latn" : "en-GB", { day: "numeric", month: "short" });
  const R = 22, C = 2 * Math.PI * R;
  const ago = (d: Date) => {
    const m = Math.max(1, Math.round((Date.now() - d.getTime()) / 60_000));
    if (m < 60) return L(`${m} min ago`, `قبل ${m} دقيقة`);
    const h = Math.round(m / 60);
    if (h < 48) return L(`${h} h ago`, `قبل ${h} ساعة`);
    return L(`${Math.round(h / 24)} d ago`, `قبل ${Math.round(h / 24)} يوم`);
  };

  const stats = [
    { v: String(live), l: L("Live scaffolds", "سقالات قائمة") },
    { v: `${compliance}%`, l: L("Tag compliance", "امتثال البطاقات") },
    { v: workers.toLocaleString("en-US"), l: L("Workers on record", "عامل مسجّل") },
    { v: String(hours), l: L("Hours saved by agents · 30 d", "ساعات وفّرها الوكلاء · 30 يومًا") },
  ];

  return (
    <HeroFx className="relative isolate overflow-hidden bg-brand text-white">
      {/* backdrop: faint site grid + safety-orange glow */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:48px_48px]" />
      <div aria-hidden className="pointer-events-none absolute -end-40 -top-40 -z-10 h-[34rem] w-[34rem] rounded-full bg-accent/25 blur-3xl" />

      <div className="mx-auto max-w-6xl px-4 pb-14 pt-6 md:pb-20">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-white text-sm font-bold text-brand">RGS</div>
            <div>
              <div className="font-semibold leading-tight">{appName}</div>
              <div className="text-xs text-white/65">{appSub}</div>
            </div>
          </div>
          <LangToggle lang={lang} labelText={langLabel} className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs ring-1 ring-white/25 hover:bg-white/10" />
        </div>

        <div className="mt-10 grid items-center gap-12 md:mt-14 md:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span data-hero="eyebrow" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs ring-1 ring-white/15">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:hidden" /><span className="relative inline-flex h-2 w-2 rounded-full bg-accent" /></span>
              <ShinyText color="rgba(255,255,255,0.8)" shineColor="#ffffff" speed={3} delay={2}>{L("Client portal · Eastern Province demo", "بوابة العملاء · عرض المنطقة الشرقية")}</ShinyText>
            </span>
            <h1 data-split className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight md:text-6xl">
              {L("Every scaffold, crew and permit.", "كل سقالة وطاقم وتصريح.")} <span className="text-accent">{L("Live.", "مباشرة.")}</span>
            </h1>
            <p data-hero="lead" className="mt-5 max-w-xl text-base text-white/75 md:text-lg">
              {L(
                "One portal for RGS and its clients: tag status, inspections, progress, invoices — and AI agents that act for you, with undo and a full audit trail.",
                "بوابة واحدة لـ RGS وعملائها: حالة البطاقات والفحوصات والتقدم والفواتير — ووكلاء ذكاء اصطناعي يعملون نيابةً عنك، مع التراجع وسجل تدقيق كامل.",
              )}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              {/* GSAP animates the wrappers, never the buttons: the buttons keep their own CSS hover transitions. */}
              <span data-hero="cta" className="inline-flex">
                <Magnet padding={40} magnetStrength={6} maxOffset={6} exclusive>
                <a href="#signin" className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-ink shadow-lg shadow-black/20 transition-transform hover:-translate-y-0.5">
                  {L("Choose a demo user", "اختر مستخدمًا تجريبيًا")}<ArrowDown className="h-4 w-4" />
                </a>
              </Magnet>
              </span>
              <span data-hero="cta" className="inline-flex">
                <Magnet padding={40} magnetStrength={6} maxOffset={6} exclusive>
                <Link href="/kiosk" className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold ring-1 ring-white/30 transition-colors hover:bg-white/10">
                  <MonitorSmartphone className="h-4 w-4" />{L("Open site terminal", "افتح جهاز الموقع")}
                </Link>
              </Magnet>
              </span>
            </div>
            <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-white/10 pt-6 sm:grid-cols-4">
              {stats.map((s) => (
                <div key={s.l} data-hero="stat">
                  <dd data-hero-count className="tabular text-2xl font-semibold md:text-3xl">{s.v}</dd>
                  <dt className="mt-1 text-xs text-white/65">{s.l}</dt>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <figure data-hero-photo className="relative aspect-[4/5] overflow-hidden rounded-2xl ring-1 ring-white/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img data-hero-img src="/img/site-petrochem.jpg" alt={L("Scaffolding around a refinery reactor", "سقالات حول مفاعل في مصفاة")} className="h-full w-full object-cover" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-brand/80 via-brand/10 to-transparent" />
              <figcaption className="absolute end-3 top-2 rounded bg-black/35 px-1.5 py-0.5 text-[10px] text-white/80">
                {L("Photo", "صورة")}: <a className="underline" href="https://commons.wikimedia.org/wiki/File:Shellhaven_HCU-Reactor_under-scaffolding.jpg">CEphoto, Uwe Aranas</a> · CC BY-SA 3.0
              </figcaption>
            </figure>

            {tag && (
              <div data-depth="1.6" className="absolute -start-4 top-8 w-56 sm:-start-10">
                <div data-float className="rounded-xl bg-white p-3 text-ink shadow-2xl shadow-black/30">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{L("Scaffold tag", "بطاقة السقالة")}</span>
                    <span className="rounded bg-tgreen px-1.5 py-0.5 text-[10px] font-semibold text-white">{L("GREEN", "أخضر")}</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold">{tag.tagNo}</div>
                  <div className="text-xs text-muted">{tag.site.code} · {L("valid to", "سارية حتى")} {fmtDate(tag.tagExpiresAt!)}</div>
                </div>
              </div>
            )}

            <div data-depth="2.2" className="absolute -end-3 top-[42%] sm:-end-8">
              <div data-float className="flex items-center gap-3 rounded-xl bg-white p-3 text-ink shadow-2xl shadow-black/30">
                <svg viewBox="0 0 56 56" className="h-12 w-12 -rotate-90" aria-hidden>
                  <circle cx="28" cy="28" r={R} fill="none" stroke="#e3e6eb" strokeWidth="6" />
                  <circle data-ring cx="28" cy="28" r={R} fill="none" stroke="var(--tag-green)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(C * compliance) / 100} ${C}`} />
                </svg>
                <div>
                  <div className="tabular text-lg font-semibold leading-none">{compliance}%</div>
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-muted"><ShieldCheck className="h-3 w-3" />{L("tags valid", "بطاقات سارية")}</div>
                </div>
              </div>
            </div>

            {lastAction && (
              <div data-depth="1.2" className="absolute -bottom-6 start-6 w-72 sm:-start-6">
                <div data-float className="rounded-xl bg-white p-3 text-ink shadow-2xl shadow-black/30">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span className="grid h-6 w-6 place-items-center rounded-md bg-brand text-white"><Bot className="h-3.5 w-3.5" /></span>
                    <span className="font-medium text-ink">{ar ? lastAction.agent.nameAr : lastAction.agent.name}</span>
                    <span className="ms-auto">{ago(lastAction.at)}</span>
                  </div>
                  <div className="mt-2 line-clamp-2 text-sm">{ar && lastAction.titleAr ? lastAction.titleAr : lastAction.title}</div>
                  <div className="mt-2 flex gap-1.5 text-[11px]">
                    <span className="rounded-full bg-green-50 px-2 py-0.5 font-medium text-green-800">{L("Done", "تم")}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-muted"><Undo2 className="h-3 w-3" />{L("Undo available", "التراجع متاح")}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </HeroFx>
  );
}
