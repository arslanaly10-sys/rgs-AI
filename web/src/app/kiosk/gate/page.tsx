import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock, ShieldAlert } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { decideAccess } from "@/lib/access";
import { activeMuster, insideNow } from "@/lib/access-db";
import { Photo } from "@/components/Photo";
import { GateReader } from "./GateReader";

const LEVEL: Record<string, { en: string; ar: string; cls: string }> = {
  GENERAL: { en: "General area", ar: "منطقة عامة", cls: "bg-slate-500" },
  RESTRICTED: { en: "Restricted area", ar: "منطقة مقيّدة", cls: "bg-amber-500 text-slate-900" },
  HAZARDOUS: { en: "Hazardous area", ar: "منطقة خطرة", cls: "bg-red-600" },
};

export default async function Gate({ searchParams }: { searchParams: Promise<{ zone?: string }> }) {
  const s = await requireSession();
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "CLIENT_INSPECTOR", "CLIENT_ADMIN"].includes(s.user.role)) redirect("/access");
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await visibleSiteIds(s);
  const zones = await prisma.zone.findMany({ where: { siteId: { in: siteIds } }, include: { site: true }, orderBy: { code: "asc" } });
  const sp = await searchParams;
  const zone = zones.find((z) => z.id === sp.zone) ?? zones.find((z) => z.level !== "GENERAL") ?? zones[0];
  if (!zone) redirect("/access");
  const inside = (await insideNow(prisma, [zone.id])).get(zone.id) ?? [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const crew = await prisma.crewAssignment.findMany({ where: { siteId: zone.siteId, date: today }, include: { worker: { include: { certifications: true } } } });
  const permits = await prisma.permit.findMany({ where: { zoneId: zone.id, status: { in: ["ISSUED", "SUSPENDED"] } } });
  const muster = await activeMuster(prisma, zone.siteId);
  const insideIds = new Set(inside.map((x) => x.workerId));
  const cred = (w: { rfidUid: string | null; empNo: string }) => (zone.readerKind === "BARCODE" ? { raw: w.empNo, kind: "BARCODE" as const } : zone.readerKind === "QR" ? { raw: `rgs-badge://w/${w.empNo}`, kind: "QR" as const } : { raw: w.rfidUid ?? w.empNo, kind: "RFID" as const });
  const crewIds = new Set(crew.map((c) => c.workerId));
  const ctx = (w: (typeof crew)[number]["worker"], dir: "IN" | "OUT") => decideAccess({ worker: w, zone, onCrewToday: crewIds.has(w.id), inside: insideIds.has(w.id), occupancy: inside.length, permits, musterActive: !!muster, direction: dir });

  const cards: { label: string; raw: string; kind: "RFID" | "BARCODE" | "QR"; note: string }[] = [];
  const ok = crew.find((c) => !insideIds.has(c.workerId) && ctx(c.worker, "IN").granted);
  if (ok) cards.push({ label: ok.worker.name, ...cred(ok.worker), note: L("On today's crew, all checks valid → expect GRANTED", "ضمن طاقم اليوم وكل الشروط سارية ← متوقع: مسموح") });
  const bad = crew.find((c) => !insideIds.has(c.workerId) && !ctx(c.worker, "IN").granted);
  if (bad) cards.push({ label: bad.worker.name, ...cred(bad.worker), note: `${L("Expect DENIED", "متوقع: مرفوض")}: ${ctx(bad.worker, "IN").reasons.map((r) => (ar ? r.ar : r.en)).join("; ")}` });
  const inW = crew.find((c) => insideIds.has(c.workerId));
  if (inW) cards.push({ label: inW.worker.name, ...cred(inW.worker), note: L("Already inside → use Exit, or Entry shows anti-passback", "داخل المنطقة ← استخدم الخروج، أو سيظهر منع التمرير المزدوج") });
  const story = await prisma.worker.findMany({ where: { rfidUid: { in: ["04BADC0DE00001", "04A1B2C3D4E5F6"] } }, include: { certifications: true } });
  for (const w of story) if (!cards.some((c) => c.label === w.name)) cards.push({ label: w.name, ...cred(w), note: (() => { const d = ctx(w, "IN"); return d.granted ? L("Expect GRANTED", "متوقع: مسموح") : `${L("Expect DENIED", "متوقع: مرفوض")}: ${d.reasons.map((x) => (ar ? x.ar : x.en)).join("; ")}`; })() });
  const outsider = await prisma.worker.findFirst({ where: { crew: { none: { siteId: zone.siteId } }, rotation: "ON" }, orderBy: { empNo: "desc" }, include: { certifications: true } });
  if (outsider) cards.push({ label: outsider.name, ...cred(outsider), note: `${L("Not rostered at this site", "غير مدرج في هذا الموقع")}: ${ctx(outsider, "IN").reasons.map((x) => (ar ? x.ar : x.en)).join("; ")}` });
  cards.push({ label: L("Unregistered card", "بطاقة غير مسجلة"), raw: "04FFFF00AA11", kind: "RFID", note: L("Lost or cloned card → DENIED and alert", "بطاقة مفقودة أو مستنسخة ← رفض وتنبيه") });

  // people to present at the face and fingerprint terminal: the demo badge holders, enrolled ones first
  const bioIds = new Set<string>();
  const bioPeople: { name: string; empNo: string; enrolled: boolean }[] = [];
  for (const w of [...crew.map((c) => c.worker), ...story, ...(outsider ? [outsider] : [])]) {
    if (!cards.some((c) => c.label === w.name) || bioIds.has(w.id)) continue;
    bioIds.add(w.id);
    bioPeople.push({ name: ar && w.nameAr ? w.nameAr : w.name, empNo: w.empNo, enrolled: w.biometricOptIn });
  }
  const enrolledOk = crew.find((c) => c.worker.biometricOptIn && !insideIds.has(c.workerId) && ctx(c.worker, "IN").granted);
  if (enrolledOk && !bioIds.has(enrolledOk.workerId)) bioPeople.unshift({ name: ar && enrolledOk.worker.nameAr ? enrolledOk.worker.nameAr : enrolledOk.worker.name, empNo: enrolledOk.worker.empNo, enrolled: true });
  bioPeople.sort((a, b) => Number(b.enrolled) - Number(a.enrolled));
  const lv = LEVEL[zone.level];
  return (
    <div className="min-h-screen bg-[#0d1522] text-white" dir={ar ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-restricted px-3 py-1 font-semibold"><Lock className="h-3.5 w-3.5" />{zone.level === "GENERAL" ? L("General area, attendance reader", "منطقة عامة، قارئ حضور") : L("Restricted, on-premises access control", "مقيّد، تحكم بالدخول داخل المنشأة")}, {zone.readerId}</span>
        <div className="flex flex-wrap gap-1">
          {zones.map((z) => <Link key={z.id} href={`/kiosk/gate?zone=${z.id}`} className={`rounded-full px-3 py-1 ${z.id === zone.id ? "bg-white text-slate-900" : "bg-white/10 hover:bg-white/20"}`}>{z.code}</Link>)}
          <Link href="/access" className="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">{L("Back to portal", "العودة للبوابة")}</Link>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-6 pb-10">
        <div className="mb-5 grid gap-4 md:grid-cols-[280px_1fr]">
          <Photo src={zone.photo} alt={zone.name} className="h-40 rounded-2xl" />
          <div>
            <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${lv.cls}`}>{ar ? lv.ar : lv.en}</span>
            <h1 className="mt-2 text-2xl font-semibold">{ar ? zone.nameAr : zone.name}</h1>
            <p className="text-sm text-white/60">{zone.code}, {ar ? zone.site.nameAr : zone.site.name}</p>
            <p className="mt-2 text-sm text-white/80">{L("Entry checks:", "شروط الدخول:")} {[L("client gate pass", "تصريح بوابة العميل"), L("site induction", "التعريف بالموقع"), L("medical & iqama", "الطبي والإقامة"), ...Array.from(new Set([...zone.site.requiredCerts, ...zone.requiredCerts])).map((c) => c.replaceAll("_", " ")), ...(zone.level !== "GENERAL" ? [L("on today's crew", "ضمن طاقم اليوم")] : []), ...(zone.requiresPermit ? [L("live permit", "تصريح ساري")] : []), L(`max ${zone.maxOccupancy} inside`, `حد أقصى ${zone.maxOccupancy}`), L("anti-passback", "منع التمرير المزدوج")].join(", ")}</p>
            {muster && <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold"><ShieldAlert className="h-4 w-4" />{L("MUSTER IN PROGRESS: entry closed", "تجمع طوارئ: الدخول مغلق")}</div>}
          </div>
        </div>
        <GateReader bio={bioPeople} zoneId={zone.id} readerKind={zone.readerKind} cards={cards} lang={s.lang} occupancy={inside.length} max={zone.maxOccupancy} />
        <p className="mt-6 text-xs text-white/40">{L("The reader decides with fixed rules, never AI. Every read (granted or denied) is logged with the reader id for the client's security audit and the emergency muster list.", "يقرر القارئ بقواعد ثابتة وليس بالذكاء الاصطناعي. تُسجل كل قراءة مقبولة أو مرفوضة مع رقم القارئ لتدقيق أمن العميل وقائمة التجمع.")}</p>
      </div>
    </div>
  );
}
