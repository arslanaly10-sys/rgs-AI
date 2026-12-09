import { notFound } from "next/navigation";
import { Fingerprint, ScanLine, ShieldAlert } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { evaluate, certEn, certAr } from "@/lib/eligibility";
import { maskId, canSeeMedicalDetail, canSeePII } from "@/lib/mask";
import { setBiometricConsent } from "@/app/actions/ops";
import { Btn, Card, PageHeader, Pill, Table, Td, fmtDate } from "@/components/ui";
import { none } from "@/lib/i18n";

const TONE = { GREEN: "good", AMBER: "warn", RED: "bad" } as const;

export default async function WorkerProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  if (isClient(s)) notFound(); // clients never see worker profiles
  const ar = s.lang === "ar";
  const w = await prisma.worker.findUnique({ where: { id }, include: { certifications: { orderBy: { expiresAt: "asc" } }, crew: { include: { site: true }, orderBy: { date: "desc" }, take: 8 }, consents: { orderBy: { givenAt: "desc" } } } });
  if (!w) notFound();
  const sites = await prisma.site.findMany({ orderBy: { code: "asc" } });
  const now = new Date();
  const isHR = ["HR", "ADMIN"].includes(s.user.role);
  const activeConsent = w.consents.find((c) => c.purpose === "BIOMETRIC_ATTENDANCE" && !c.withdrawnAt);

  return (
    <>
      <PageHeader title={ar ? w.nameAr : w.name} sub={`${w.empNo}, ${w.trade.replaceAll("_", " ").toLowerCase()}, ${w.nationality}`} actions={<>{!isClient(s) && <Btn href={`/workforce/${w.id}/badge`} variant="secondary">{ar ? "طباعة بطاقة الهوية (RFID / باركود / QR)" : "Print ID badge (RFID / barcode / QR)"}</Btn>}{isHR && <Btn href={`/assistant/extract?worker=${w.id}`} variant="secondary"><ScanLine className="h-4 w-4" />{ar ? "إضافة شهادة من صورة (ذكاء اصطناعي)" : "Add certificate from image (AI)"}</Btn>}</>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title={ar ? "الأهلية حسب الموقع (قواعد ثابتة)" : "Eligibility by site (deterministic rules)"}>
            <Table head={[ar ? "الموقع" : "Site", ar ? "الشهادات المطلوبة" : "Required", ar ? "النتيجة" : "Result", ar ? "الأسباب" : "Reasons"]}>
              {sites.map((st) => {
                const e = evaluate(w, st);
                return (
                  <tr key={st.id}>
                    <Td className="font-medium">{st.code}{st.offshore && <div className="text-[11px] text-muted">{ar ? "بحري" : "offshore"}</div>}</Td>
                    <Td className="text-xs">{st.requiredCerts.map((c) => (ar ? certAr(c) : certEn(c))).join(", ")}</Td>
                    <Td><Pill tone={TONE[e.status]}>{e.status === "GREEN" ? (ar ? "مؤهل" : "Eligible") : e.status === "AMBER" ? (ar ? "تحذير" : "Warning") : (ar ? "محظور" : "Blocked")}</Pill></Td>
                    <Td className="text-xs text-muted">{e.reasons.map((r) => (ar ? r.ar : r.en)).join(", ") || none(s.lang)}</Td>
                  </tr>
                );
              })}
            </Table>
          </Card>
          <Card title={ar ? "الشهادات والتدريب" : "Certificates and training"}>
            <Table head={[ar ? "الشهادة" : "Certificate", ar ? "الرقم" : "Number", ar ? "الإصدار" : "Issued", ar ? "الانتهاء" : "Expires", ar ? "المصدر" : "Source"]}>
              {w.certifications.map((c) => {
                const d = Math.round((c.expiresAt.getTime() - now.getTime()) / 86_400_000);
                return (
                  <tr key={c.id}>
                    <Td className="font-medium">{ar ? certAr(c.type) : certEn(c.type)}</Td>
                    <Td className="font-mono text-xs">{c.number}</Td>
                    <Td>{fmtDate(c.issuedAt, s.lang)}</Td>
                    <Td className={d < 0 ? "font-semibold text-tred-ink" : d < 14 ? "font-semibold text-tyellow-ink" : ""}>{fmtDate(c.expiresAt, s.lang)}{d < 0 ? (ar ? " (منتهية)" : " (expired)") : d < 14 ? ` (${d}d)` : ""}</Td>
                    <Td>{c.source === "ai_extracted" ? <Pill tone="ai">{ar ? "مستخرج بالذكاء الاصطناعي ومعتمد" : "AI-extracted, approved"}</Pill> : <Pill>{ar ? "يدوي" : "manual"}</Pill>}</Td>
                  </tr>
                );
              })}
            </Table>
          </Card>
          <Card title={ar ? "سجل الطواقم" : "Crew history"}>
            <ul className="divide-y divide-line text-sm">
              {w.crew.map((c) => <li key={c.id} className="flex justify-between py-1.5"><span>{c.site.code}, {ar ? c.site.nameAr : c.site.name}</span><span className="text-muted">{fmtDate(c.date, s.lang)}</span></li>)}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={ar ? "الهوية" : "Identity"}>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">{ar ? "الإقامة / الهوية" : "Iqama / ID"}</dt><dd className="font-mono text-xs">{maskId(w.iqamaNo, s)}</dd>
              <dt className="text-muted">{ar ? "انتهاء الإقامة" : "Iqama expiry"}</dt><dd>{fmtDate(w.iqamaExpiry, s.lang)}</dd>
              <dt className="text-muted">{ar ? "جواز السفر" : "Passport"}</dt><dd className="font-mono text-xs">{maskId(w.passportNo, s)}</dd>
              <dt className="text-muted">{ar ? "الجنسية" : "Nationality"}</dt><dd>{w.nationality}</dd>
              <dt className="text-muted">{ar ? "السعودة" : "Saudization"}</dt><dd>{w.saudi ? (ar ? "سعودي" : "Saudi national") : (ar ? "غير سعودي" : "Non-Saudi")}</dd>
            </dl>
            {!canSeePII(s) && <p className="mt-3 flex gap-1.5 text-[11px] text-purple-800"><ShieldAlert className="h-3.5 w-3.5 shrink-0" />{ar ? "مخفي: البيانات الكاملة في المستوى المقيّد للموارد البشرية فقط." : "Masked: full values only in the restricted tier, for HR."}</p>}
          </Card>
          <Card title={ar ? "اللياقة الطبية" : "Medical fitness"}>
            <div className="flex items-center gap-2"><Pill tone={w.medicalStatus === "FIT" && w.medicalExpiry > now ? "good" : "bad"}>{w.medicalStatus === "FIT" ? (ar ? "لائق" : "Fit") : (ar ? "غير لائق" : "Unfit")}</Pill><span className="text-sm text-muted">{ar ? "حتى" : "until"} {fmtDate(w.medicalExpiry, s.lang)}</span></div>
            {canSeeMedicalDetail(s) ? (
              <p className="mt-2 text-sm">{w.medicalNotes || (ar ? "لا توجد ملاحظات سريرية." : "No clinical notes.")}</p>
            ) : (
              <p className="mt-2 text-[11px] text-muted">{ar ? "التفاصيل السريرية مرئية لدور الموارد البشرية الطبية في المستوى المقيّد فقط (نظام حماية البيانات الشخصية)." : "Clinical detail is visible only to the HR-medical role in the restricted tier (PDPL)."}</p>
            )}
          </Card>
          <Card title={ar ? "الحضور الحيوي (وحدة اختيارية)" : "Biometric attendance (optional module)"}>
            <div className="flex items-start gap-3">
              <Fingerprint className="h-8 w-8 text-restricted" />
              <div className="text-xs text-muted">
                {ar ? "يُخزَّن قالب رقمي فقط، لا صورة. بديل غير حيوي (بطاقة + رقم سري) متاح دائمًا. يُحذف القالب عند انتهاء الخدمة." : "Only a template is stored, never an image. A non-biometric fallback (badge + PIN) is always available. Templates are deleted on exit."}
              </div>
            </div>
            <div className="mt-3 text-sm">{activeConsent ? <Pill tone="good">{ar ? "موافقة صريحة منذ" : "Explicit consent since"} {fmtDate(activeConsent.givenAt, s.lang)}</Pill> : <Pill>{ar ? "لا توجد موافقة: يستخدم البطاقة والرقم السري" : "No consent: uses badge + PIN"}</Pill>}</div>
            {isHR && s.tier === "RESTRICTED" && (
              <form action={setBiometricConsent.bind(null, w.id, !activeConsent)} className="mt-3">
                <Btn variant={activeConsent ? "secondary" : "primary"}>{activeConsent ? (ar ? "تسجيل سحب الموافقة" : "Record consent withdrawal") : (ar ? "تسجيل الموافقة الصريحة" : "Record explicit consent")}</Btn>
              </form>
            )}
            {isHR && s.tier !== "RESTRICTED" && <p className="mt-2 text-[11px] text-muted">{ar ? "إدارة الموافقات متاحة في المستوى المقيّد فقط." : "Consent management is available in the restricted tier only."}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
