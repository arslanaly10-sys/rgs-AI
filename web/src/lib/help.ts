// Help centre content (bilingual). Kept as data so the assistant can quote it too.
export type HelpItem = { q: string; qa: string; a: string; aa: string; href?: string; who?: "client" | "rgs" };
export const HELP: { topic: string; topicAr: string; items: HelpItem[] }[] = [
  { topic: "Getting started", topicAr: "البداية", items: [
    { q: "How do I sign in?", qa: "كيف أدخل؟", a: "With your company single sign-on. On a restricted site you sign in on the registered terminal with your badge and PIN; nothing is stored on personal phones.", aa: "عبر الدخول الموحد لشركتكم. في المواقع المقيدة تدخل من الجهاز المسجل بالبطاقة والرمز؛ لا يُخزن شيء على الهواتف الشخصية." },
    { q: "Which project am I looking at?", qa: "أي مشروع أشاهد؟", a: "The project picker at the top of the menu. 'All my projects' rolls everything up; pick one site to filter every page.", aa: "منتقي المشروع أعلى القائمة. 'كل مشاريعي' يجمع كل شيء؛ اختر موقعاً لتصفية كل الصفحات." },
    { q: "Can I use the portal in Arabic?", qa: "هل يمكن استخدام البوابة بالعربية؟", a: "Yes — the language button in the top bar switches every page, report and invoice to Arabic, right-to-left.", aa: "نعم — زر اللغة في الشريط العلوي يحول كل الصفحات والتقارير والفواتير إلى العربية." },
    { q: "Take the guided tour", qa: "الجولة الإرشادية", a: "The orange 'Guided demo' button walks you through the main jobs in five minutes.", aa: "زر 'عرض موجّه' البرتقالي يأخذك في جولة على المهام الرئيسية خلال خمس دقائق." },
  ] },
  { topic: "Scaffold tags & safety", topicAr: "بطاقات السقالات والسلامة", items: [
    { q: "What do GREEN, YELLOW and RED tags mean?", qa: "ماذا تعني البطاقات الخضراء والصفراء والحمراء؟", a: "GREEN: inspected, safe for use. YELLOW: usable with a stated restriction (e.g. harness required). RED: do not use. Tags expire 7 days after inspection.", aa: "الأخضر: مفحوصة وآمنة. الأصفر: قابلة للاستخدام بقيد محدد. الأحمر: يمنع الاستخدام. تنتهي البطاقة بعد 7 أيام من الفحص.", href: "/scaffolds" },
    { q: "How do I check a tag on site?", qa: "كيف أتحقق من بطاقة في الموقع؟", a: "Scan the QR or RFID on the tag with any phone, or type the tag number on 'Scan a tag'. Sites with no electronics use the paper ledger and the daily sheet.", aa: "امسح رمز QR أو RFID بأي هاتف، أو اكتب رقم البطاقة. المواقع بلا أجهزة تستخدم السجل الورقي.", href: "/scan" },
    { q: "Something is unsafe — what now?", qa: "هناك خطر — ماذا أفعل؟", a: "Stop work, then raise a P1 ticket or call the 24/7 line. The duty manager is phoned automatically and the tag is set to RED until re-inspected.", aa: "أوقف العمل ثم ارفع تذكرة P1 أو اتصل بخط الطوارئ. يُتصل بمدير المناوبة تلقائياً.", href: "/support" },
  ] },
  { topic: "Requests, approvals & sign-offs", topicAr: "الطلبات والاعتمادات والتوقيعات", items: [
    { q: "How do I order a new scaffold or insulation work?", qa: "كيف أطلب سقالة أو أعمال عزل جديدة؟", a: "Requests & quotes → New request. You get a priced quote from the contract rates; approve it and a work order is issued.", aa: "الطلبات وعروض الأسعار ← طلب جديد. تحصل على عرض من أسعار العقد؛ اعتمده ويصدر أمر العمل.", href: "/requests" },
    { q: "What needs my signature?", qa: "ما الذي يحتاج توقيعي؟", a: "My sign-offs lists everything waiting for you: quotes, variations, ITP witness points, documents and handovers, oldest first.", aa: "صفحة توقيعاتي تعرض كل ما ينتظرك مرتباً من الأقدم.", href: "/signoffs" },
    { q: "Why can't I accept a handover?", qa: "لماذا لا يمكنني قبول التسليم؟", a: "Handover is blocked while any category A punch item is open. Verify or reject them on Handover & punch list first.", aa: "يُمنع التسليم ما دامت هناك ملاحظات فئة A مفتوحة.", href: "/handover" },
  ] },
  { topic: "Invoices & payment", topicAr: "الفواتير والدفع", items: [
    { q: "Where do invoices come from?", qa: "من أين تأتي الفواتير؟", a: "Only from valuations you certified. Each is a ZATCA e-invoice with its QR code, posted to Oracle and your procurement portal.", aa: "فقط من مستخلصات اعتمدتموها. كل فاتورة إلكترونية متوافقة مع هيئة الزكاة.", href: "/billing" },
    { q: "I disagree with an invoice line", qa: "لا أوافق على بند في الفاتورة", a: "Open the invoice and raise a query. Payment reminders pause and the quantity surveyor answers within 2 working days.", aa: "افتح الفاتورة وأرسل استفساراً. تتوقف التذكيرات ويرد المساح خلال يومي عمل.", href: "/billing" },
  ] },
  { topic: "AI agents", topicAr: "الوكلاء الأذكياء", items: [
    { q: "What do the agents do on my project?", qa: "ماذا يفعل الوكلاء في مشروعي؟", a: "They do routine work automatically — triage, reminders, drafting NCRs and invoices, checking photos — and log every action with the human who owns that agent.", aa: "ينجزون الأعمال الروتينية تلقائياً ويسجلون كل إجراء مع الشخص المسؤول عن الوكيل.", href: "/agents" },
    { q: "Can an agent sign or approve for me?", qa: "هل يمكن للوكيل التوقيع نيابة عني؟", a: "No. Agents never sign, certify, pay or close anything on a client's behalf. Every agent action can be undone for 24 hours.", aa: "لا. لا يوقع الوكلاء ولا يعتمدون ولا يدفعون نيابة عن العميل. ويمكن التراجع عن أي إجراء خلال 24 ساعة." },
    { q: "Is our data sent outside the Kingdom?", qa: "هل تُرسل بياناتنا خارج المملكة؟", a: "In production, commercial-tier data is processed in in-Kingdom cloud and restricted-site or personal data is routed to an on-premises model. In this demo that routing is recorded on every AI action but simulated. See the standards map.", aa: "في التشغيل الفعلي تُعالج بيانات المستوى التجاري في سحابة داخل المملكة وتُوجّه بيانات المواقع المقيدة والبيانات الشخصية إلى نموذج محلي. في هذا العرض يُسجل التوجيه لكنه محاكاة.", href: "/standards" },
  ] },
  { topic: "Your team & access", topicAr: "فريقكم والصلاحيات", items: [
    { q: "How do I add a colleague?", qa: "كيف أضيف زميلاً؟", a: "Your organisation's admin invites people from People & access and picks their role and sites. RGS cannot add people to your organisation.", aa: "مدير جهتكم يدعو الأشخاص من صفحة الأشخاص والصلاحيات.", href: "/people", who: "client" },
    { q: "Someone left the company", qa: "غادر شخص الشركة", a: "Your admin switches them off in one click; access stops immediately and the change is sealed in the audit trail.", aa: "يوقف المدير حسابه بنقرة واحدة فوراً.", href: "/people", who: "client" },
  ] },
];
export const GLOSSARY: [string, string, string][] = [
  ["ITP", "Inspection and test plan — the hold and witness points for a package.", "خطة الفحص والاختبار"], ["NCR", "Non-conformance report — something not built to spec, with its fix.", "تقرير عدم المطابقة"],
  ["VO", "Variation order — a priced change to the contract scope.", "أمر تغييري"], ["SI", "Site instruction — a written instruction from the client.", "تعليمات الموقع"],
  ["PTW", "Permit to work.", "تصريح العمل"], ["TPI", "Third-party inspection certificate for lifting / access equipment.", "شهادة فحص طرف ثالث"],
  ["CUI", "Corrosion under insulation.", "التآكل تحت العزل"], ["PFP", "Passive fire protection (fireproofing).", "الحماية السلبية من الحريق"],
  ["TA", "Turnaround — a planned plant shutdown.", "إيقاف مخطط"], ["DSO", "Days sales outstanding — average days to get paid.", "متوسط أيام التحصيل"],
];
