// "A day on site" guided demo storyline (about 10 minutes).
export type GuideStep = {
  user: string;
  tier: "COMMERCIAL" | "RESTRICTED";
  device: string;
  href: string;
  en: { title: string; text: string };
  ar: { title: string; text: string };
};

export const GUIDE: GuideStep[] = [
  { user: "u-sup", tier: "RESTRICTED", device: "TERM-ABQ-01", href: "/kiosk/home",
    en: { title: "06:15 — Badge in at the Abqaiq site terminal", text: "Ahmed, the site supervisor, taps his badge and enters his PIN at the permit-desk terminal. The restricted tier opens; the kiosk banner shows today's critical alerts." },
    ar: { title: "06:15 — تسجيل الدخول بالبطاقة في جهاز موقع بقيق", text: "يمرر أحمد، مشرف الموقع، بطاقته ويدخل رقمه السري في جهاز مكتب التصاريح. يُفتح المستوى المقيّد ويعرض الشريط تنبيهات اليوم الحرجة." } },
  { user: "u-sup", tier: "RESTRICTED", device: "TERM-ABQ-01", href: "/scaffolds?site=abq",
    en: { title: "Tag alerts before work starts", text: "ABQ-P3-SC-0011 has an expired tag but is still marked in use — work must stop. ABQ-P3-SC-0007 expires tomorrow. Rules, not AI, raise these alerts." },
    ar: { title: "تنبيهات البطاقات قبل بدء العمل", text: "بطاقة السقالة ABQ-P3-SC-0011 منتهية وما زالت قيد الاستخدام — يجب إيقاف العمل. وبطاقة ABQ-P3-SC-0007 تنتهي غدًا. القواعد، لا الذكاء الاصطناعي، هي من تطلق هذه التنبيهات." } },
  { user: "u-insp", tier: "RESTRICTED", device: "TAB-ABQ-01", href: "/scaffolds/abq-p3-sc-0011/inspect",
    en: { title: "Inspection on the Zone 1 tablet", text: "Ramesh, the certified inspector, completes the base-supported checklist (demo replica of form 9614) on an ATEX/IECEx tablet and signs. The tag is renewed for 14 days." },
    ar: { title: "الفحص على جهاز لوحي للمنطقة 1", text: "يكمل راميش، المفتش المعتمد، قائمة فحص السقالات المرتكزة (نسخة تجريبية من النموذج 9614) على جهاز لوحي معتمد ATEX/IECEx ويوقّع. تُجدَّد البطاقة لمدة 14 يومًا." } },
  { user: "u-arc-insp", tier: "RESTRICTED", device: "TERM-ABQ-01", href: "/scaffolds/abq-p3-sc-0011",
    en: { title: "Aramco inspector co-signs at the terminal", text: "Hassan, Aramco's loss-prevention inspector, badges in (his badge is registered for ABQ-P3 only) and co-signs. Worker IDs stay masked for him." },
    ar: { title: "مفتش أرامكو يوقّع بشكل مشترك", text: "يسجّل حسن، مفتش منع الخسائر في أرامكو، دخوله ببطاقته (المسجلة لموقع ABQ-P3 فقط) ويوقّع بشكل مشترك. تبقى أرقام هويات العمال مخفية عنه." } },
  { user: "u-sup", tier: "RESTRICTED", device: "TERM-ABQ-01", href: "/workforce/crew?site=saf",
    en: { title: "Building the Safaniyah offshore crew", text: "Ahmed adds Bilal Khan to tomorrow's offshore crew. The eligibility rules block him: his BOSIET offshore certificate expired 3 days ago. The reason is shown and logged." },
    ar: { title: "تشكيل طاقم السفانية البحري", text: "يضيف أحمد بلال خان إلى طاقم الغد البحري. تمنعه قواعد الأهلية لأن شهادة BOSIET انتهت قبل 3 أيام. يظهر السبب ويُسجَّل." } },
  { user: "u-mgr", tier: "COMMERCIAL", device: "LAP-OFF-14", href: "/progress",
    en: { title: "Yesterday's delay in the site report", text: "Omar, the operations manager, sees that a gas-test alarm stopped work at Abqaiq for 4.5 hours, logged in yesterday's daily report with crew size and permit reference." },
    ar: { title: "تأخير الأمس في التقرير اليومي", text: "يرى عمر، مدير العمليات، أن إنذار اختبار الغاز أوقف العمل في بقيق 4.5 ساعات، مسجلًا في تقرير الأمس مع حجم الطاقم ومرجع التصريح." } },
  { user: "u-mgr", tier: "COMMERCIAL", device: "LAP-OFF-14", href: "/progress/variations",
    en: { title: "AI drafts the variation order", text: "The AI assistant drafts a standby variation from the report, timesheets and contract clause 7.1, with sources and confidence. Omar reviews and approves it for the client." },
    ar: { title: "الذكاء الاصطناعي يصيغ أمر التغيير", text: "يصيغ المساعد الذكي أمر تغيير لوقت الانتظار من التقرير وسجلات الدوام والبند 7.1 من العقد، مع المصادر ودرجة الثقة. يراجعه عمر ويعتمده لإرساله للعميل." } },
  { user: "u-arc-rep", tier: "COMMERCIAL", device: "WEB-BROWSER", href: "/progress/variations",
    en: { title: "Aramco approves in the portal", text: "Sara, Aramco's proponent engineer, sees only Aramco contracts. She opens the evidence and approves. Saipem and Sadara users cannot see any of this." },
    ar: { title: "أرامكو تعتمد عبر البوابة", text: "ترى سارة، مهندسة أرامكو، عقود أرامكو فقط. تفتح الأدلة وتعتمد. لا يستطيع مستخدمو سايبم وصدارة رؤية أي من ذلك." } },
  { user: "u-store", tier: "COMMERCIAL", device: "LAP-OFF-14", href: "/materials",
    en: { title: "Material loss caught", text: "Joseph, the storekeeper, sees the stock count at Jubail Unit 12 is 6% below expected — over SAR 20,000 — and an Oracle ERP sync conflict held for review." },
    ar: { title: "اكتشاف فقد المواد", text: "يرى جوزيف، أمين المستودع، أن جرد وحدة الجبيل 12 أقل من المتوقع بنسبة 6% — أكثر من 20,000 ريال — مع تعارض في مزامنة أوراكل محجوز للمراجعة." } },
  { user: "u-mgr", tier: "COMMERCIAL", device: "LAP-OFF-14", href: "/compliance",
    en: { title: "Compliance, PQC and the audit trail", text: "SACS-210, NCA ECC and PDPL control status, the post-quantum cryptography inventory, and every action of the day in the audit trail — including what AI did and who approved it." },
    ar: { title: "الامتثال والتشفير ما بعد الكم وسجل التدقيق", text: "حالة ضوابط SACS-210 وضوابط الهيئة الوطنية ونظام حماية البيانات، وجرد التشفير ما بعد الكم، وكل إجراءات اليوم في سجل التدقيق بما فيها ما قام به الذكاء الاصطناعي ومن اعتمده." } },
];
