// Arabic wording for the demo's sample records (titles, owners, reasons), so the home page, command centre,
// wall screen and activity feed read in one language. Records people type later stay in the language they used:
// tx() returns the original text when there is no translation. Codes, drawing numbers and people's names are kept
// as written, which is how Saudi sites write them.

const AR: Record<string, string> = {
  // commitments, dependencies and their owners
  "3 pending gate passes (Sadara security)": "3 تصاريح بوابة معلقة (أمن صدارة)",
  "Aramco aviation": "طيران أرامكو",
  "Aramco gas tester": "فاحص الغاز في أرامكو",
  "Aramco marine": "الخدمات البحرية في أرامكو",
  "Aramco operations": "عمليات أرامكو",
  "Aramco offshore HSE": "السلامة البحرية في أرامكو",
  "Asset tags printed and readers registered": "طباعة بطاقات الأصول وتسجيل القارئات",
  "BOSIET certificates verified for crew change": "التحقق من شهادات BOSIET لتبديل الطاقم",
  "Close punch cat-A and submit dossier": "إغلاق ملاحظات الفئة A وتقديم ملف التسليم",
  "Crane rail steel released by EPC": "تسليم حديد سكة الرافعة من مقاول EPC",
  "Crew boat slot for 6 BOSIET-valid workers": "موعد قارب الطاقم لـ 6 عمال بشهادة BOSIET سارية",
  "Crew of 24 mobilised with H2S cards": "تعبئة طاقم من 24 عاملاً ببطاقات H2S",
  "DFT gauge calibration certificates": "شهادات معايرة جهاز قياس سماكة الطلاء",
  "Flood test of SS-3 roof witnessed": "حضور اختبار الغمر لسطح SS-3",
  "Gas test cover for night shift": "تغطية فحص الغاز للوردية الليلية",
  "Helideck slot for scaffold inspector": "موعد مهبط الطائرات لمفتش السقالات",
  "ITP for hot insulation issued": "إصدار خطة الفحص والاختبار للعزل الساخن",
  "Inspection of 18 scaffolds after sandstorm": "فحص 18 سقالة بعد العاصفة الرملية",
  "Isolation certificate for E-301B (operations)": "شهادة عزل E-301B (العمليات)",
  "Isolation of V-220 for insulation strip-out": "عزل V-220 لإزالة العزل الحراري",
  "Laydown area handed over": "تسليم منطقة التخزين",
  "Laydown at TA area 3 allocated": "تخصيص منطقة تخزين في منطقة الصيانة 3",
  "MEP contractor": "مقاول الأعمال الكهروميكانيكية",
  "Membrane MTCs and warranty draft submitted": "تقديم شهادات مواد الغشاء ومسودة الضمان",
  "October valuation submitted with measured quantities": "تقديم مستخلص أكتوبر بالكميات المقاسة",
  "PFP mock-up on test column for Saipem approval": "نموذج الحماية من الحريق على عمود اختبار لاعتماد سايبم",
  "PFP on PR-2 columns C7 to C12": "الحماية من الحريق على أعمدة PR-2 من C7 إلى C12",
  "Podium MEP penetrations sealed by MEP contractor": "إغلاق فتحات الخدمات في المنصة من مقاول الكهروميكانيك",
  "Podium roof primer applied ahead of rain": "دهان الأساس لسطح المنصة قبل المطر",
  "Re-inspect deck scaffolds after wind stand-down": "إعادة فحص سقالات السطح بعد توقف الرياح",
  "Re-insulate E-301A after hydrotest": "إعادة عزل E-301A بعد الاختبار الهيدروستاتيكي",
  "Roof flood test 48 h and report": "اختبار غمر السطح 48 ساعة وتقريره",
  "SABIC QA": "ضمان الجودة في سابك",
  "SABIC engineer": "مهندس سابك",
  "Sadara construction": "إنشاءات صدارة",
  "Sadara security": "أمن صدارة",
  "Sadara QA": "ضمان الجودة في صدارة",
  "Saipem construction": "إنشاءات سايبم",
  "Scaffold design for E-301 bay submitted": "تقديم تصميم سقالة خليج E-301",
  "Separator V-220 access scaffold erected": "تركيب سقالة الوصول للفاصل V-220",
  "Steel released for PR-1 columns": "تسليم حديد أعمدة PR-1",
  "Strip and re-insulate C-102 non-conforming area": "إزالة وإعادة عزل المنطقة غير المطابقة في C-102",
  "TA scaffold scope priced in 48 h": "تسعير نطاق سقالات الصيانة خلال 48 ساعة",
  "Tower crane hire certificates submitted": "تقديم شهادات استئجار الرافعة البرجية",
  "Turnaround scaffold scope freeze": "تثبيت نطاق سقالات الصيانة الشاملة",
  "Weekly scaffold register to Aramco LP": "سجل السقالات الأسبوعي إلى الحماية من الخسائر في أرامكو",
  "Witness of SS-5 roof flood re-test": "حضور إعادة اختبار الغمر لسطح SS-5",

  // findings and NCRs
  'Banding spacing above 300 mm on line 6"-P-3011': 'مسافة الأحزمة أكثر من 300 مم على الخط 6"-P-3011',
  "Base plates on loose sand at separator V-220": "ألواح القاعدة على رمل غير متماسك عند الفاصل V-220",
  "Cladding overlaps facing upward on V-220": "تراكبات الكسوة متجهة للأعلى على V-220",
  "Facade ties missing at level 9": "روابط الواجهة مفقودة في المستوى 9",
  "Flood test failed at SS-5 roof drain": "فشل اختبار الغمر عند مصرف سطح SS-5",
  "Inspection plugs missing on E-301 inlet": "سدادات الفحص مفقودة على مدخل E-301",
  "Insulation thickness below spec on C-102": "سماكة العزل أقل من المواصفة على C-102",
  "Ladder not extending 1 m above platform": "السلم لا يرتفع مترًا فوق المنصة",
  "Membrane laps 70 mm (spec 100 mm) at parapet": "تراكب الغشاء 70 مم (المواصفة 100 مم) عند الحاجز",
  "Mineral wool exposed to rain before cladding": "الصوف المعدني تعرض للمطر قبل الكسوة",
  "Missing toe board on ABQ-P3 scaffold": "لوح القدم مفقود على سقالة ABQ-P3",
  "Netting missing on deck-edge scaffold": "الشبك مفقود على سقالة حافة السطح",
  "PFP DFT readings low on 2 columns": "قراءات سماكة الحماية من الحريق منخفضة على عمودين",
  "Primer applied on damp screed": "دهان الأساس على طبقة تسوية رطبة",
  "Scaffold erected without permit endorsement": "تركيب سقالة دون تظهير التصريح",
  "Scaffold inspection overdue on platform deck": "فحص السقالة متأخر على سطح المنصة",
  "Scaffold tag not signed at access point": "بطاقة السقالة غير موقعة عند نقطة الوصول",
  "Surface profile below 50 µm on 3 beams": "خشونة السطح أقل من 50 ميكرون على 3 كمرات",
  "Torch used near stored timber": "استخدام الشعلة قرب أخشاب مخزنة",
  'Vapour barrier gaps on cold line 4"-C-220': 'فجوات في حاجز البخار على الخط البارد 4"-C-220',

  // HSE reports
  "Dropped coupler from 9 m": "سقوط وصلة من ارتفاع 9 أمتار",
  "Eye irritation from insulation fibre": "تهيج العين من ألياف العزل",
  "Hand injury during board handling": "إصابة يد أثناء مناولة الألواح",
  "Minor burn during torch-on": "حرق بسيط أثناء لحام الغشاء بالشعلة",
  "Missing toe board after weather": "لوح القدم مفقود بعد سوء الطقس",
  "Use of scaffold with yellow tag without harness": "استخدام سقالة ببطاقة صفراء دون حزام أمان",
  "Vehicle reversing near material laydown": "مركبة ترجع للخلف قرب منطقة تخزين المواد",

  // site instructions
  "Add removable boxes on 4 additional valves": "إضافة صناديق قابلة للفك على 4 صمامات إضافية",
  "Additional hanging scaffold under pipe bridge PB-4": "سقالة معلقة إضافية تحت جسر الأنابيب PB-4",
  "Change roof colour to light grey (RAL 7035)": "تغيير لون السطح إلى رمادي فاتح (RAL 7035)",
  "Extend barricade at E-301 drop zone": "تمديد الحاجز عند منطقة السقوط في E-301",
  "Extra upstand at roof hatch": "حافة إضافية عند فتحة السطح",
  "Increase PFP rating on PR-2 tier-1 to 2.5 h": "رفع تصنيف الحماية من الحريق على PR-2 المستوى 1 إلى 2.5 ساعة",
  "Inspection windows on V-220 insulation (6 no.)": "نوافذ فحص في عزل V-220 (6 عدد)",
  "Night-shift lighting on all access scaffolds": "إنارة الوردية الليلية على جميع سقالات الوصول",
  "Prioritise C-102 platform 4 over K-201": "تقديم منصة C-102 رقم 4 على K-201",
  "Re-tag scaffolds with Arabic/English tags": "إعادة وضع بطاقات عربية وإنجليزية على السقالات",

  // permits to work
  "Bracket welding for scaffold anchors": "لحام الكتائف لمثبتات السقالات",
  "Cold insulation K-201: adhesive heating": "العزل البارد K-201: تسخين المادة اللاصقة",
  "Column C-102 internals access (turnaround)": "الوصول إلى داخل العمود C-102 (صيانة شاملة)",
  "Exchanger E-301 B channel-head access": "الوصول إلى رأس قناة المبادل E-301 B",
  "Fireproofing on PR-2 from scaffold": "الحماية من الحريق على PR-2 من السقالة",
  "Fireproofing touch-up on steel": "ترميم الحماية من الحريق على الحديد",
  "Insulation cladding from scaffold": "كسوة العزل من السقالة",
  "Re-insulation of V-220 nozzles after CUI inspection": "إعادة عزل فوهات V-220 بعد فحص التآكل تحت العزل",
  "Scaffold erection & insulation, Plant Area 3 stabilizer section": "تركيب سقالات وعزل، قسم المثبت في منطقة المعمل 3",
  "Scaffold erection, pipe rack bay": "تركيب سقالة، خليج حامل الأنابيب",
  "Scaffold modification for access to valves": "تعديل سقالة للوصول إلى الصمامات",
  "Torch-on membrane, substation SS-5 roof": "غشاء ملحوم بالشعلة، سطح المحطة الفرعية SS-5",
  "Underhung scaffold, riser deck leg B2": "سقالة معلقة، سطح الصاعد الرجل B2",

  // documents
  "Cellular glass data sheet & batch certificates": "نشرة بيانات الزجاج الخلوي وشهادات الدفعة",
  "Cementitious PFP spray application": "رش الحماية الإسمنتية من الحريق",
  "Cold insulation with cellular glass": "العزل البارد بالزجاج الخلوي",
  "DFT survey PR-1 columns C1 to C6": "مسح سماكة الطلاء لأعمدة PR-1 من C1 إلى C6",
  "Deck scaffold after wind stand-down": "سقالة السطح بعد توقف الرياح",
  "Deck scaffold walk-down after wind stand-down (3 min)": "جولة على سقالة السطح بعد توقف الرياح (3 دقائق)",
  "E-301 bay birdcage: handover walk-down (12 photos)": "سقالة القفص في خليج E-301: جولة التسليم (12 صورة)",
  "E-301A cladding: before/after set (24 photos)": "كسوة E-301A: صور قبل وبعد (24 صورة)",
  "Handover dossier T-14 roof (ITPs, MTCs, warranty)": "ملف تسليم سطح T-14 (خطط الفحص وشهادات المواد والضمان)",
  "Handover dossier WP-NGH-GOSP2-001": "ملف تسليم WP-NGH-GOSP2-001",
  "Hot insulation of heat exchangers E-301A/B": "العزل الساخن للمبادلات الحرارية E-301A/B",
  "Hot work (torch-on) on podium roof": "أعمال ساخنة (لحام بالشعلة) على سطح المنصة",
  "ITP: cementitious PFP": "خطة الفحص والاختبار: الحماية الإسمنتية من الحريق",
  "ITP: cold service cellular glass": "خطة الفحص والاختبار: الزجاج الخلوي للخدمة الباردة",
  "ITP: hot insulation H-101 outlet lines": "خطة الفحص والاختبار: العزل الساخن لخطوط مخرج H-101",
  "ITP: hot service insulation": "خطة الفحص والاختبار: عزل الخدمة الساخنة",
  "ITP: torch-on membrane roofs": "خطة الفحص والاختبار: أسطح الغشاء الملحوم بالشعلة",
  "Membrane manufacturer warranty: 10 years": "ضمان مصنع الغشاء: 10 سنوات",
  "Mill certificates: mineral wool batch MW-2611": "شهادات المصنع: دفعة الصوف المعدني MW-2611",
  "Monthly quality report: November": "تقرير الجودة الشهري: نوفمبر",
  "North facade scaffold tie pattern": "نمط روابط سقالة الواجهة الشمالية",
  "PFP DFT measurement procedure (training clip)": "إجراء قياس سماكة الحماية من الحريق (مقطع تدريبي)",
  "PU liquid membrane on tower roof": "غشاء البولي يوريثان السائل على سطح البرج",
  "Photo inspected by agent: 1 finding(s): tag ABQ-P3-INS-0001 read, cladding OK": "صورة فحصها الوكيل: ملاحظة واحدة: قُرئت البطاقة ABQ-P3-INS-0001، الكسوة سليمة",
  "Photo inspected by agent: 2 finding(s): mobile tower outriggers, PPE": "صورة فحصها الوكيل: ملاحظتان: مساند البرج المتحرك ومعدات الوقاية",
  "Photo inspected by agent: membrane lap check, no defect": "صورة فحصها الوكيل: فحص تراكب الغشاء، لا عيوب",
  "Reactor structure access: TA preparation": "الوصول إلى هيكل المفاعل: التحضير للصيانة الشاملة",
  "Roof PU membrane: day 18 progress": "غشاء البولي يوريثان للسطح: تقدم اليوم 18",
  "SS-5 roof flood test: drain D-3 leak": "اختبار غمر سطح SS-5: تسرب المصرف D-3",
  "Scaffold design: E-301 bay, 18 m birdcage": "تصميم سقالة: خليج E-301، قفص بارتفاع 18 مترًا",
  "Scaffold erection in H2S area HZ1": "تركيب سقالات في منطقة H2S رقم HZ1",
  "Scaffold work over sea: deck edges": "أعمال سقالات فوق البحر: حواف السطح",
  "Thermography survey H-101 at operating temperature": "مسح حراري لـ H-101 عند درجة حرارة التشغيل",
  "Thickness survey C-102 (NCR-JUB-0007)": "مسح السماكة C-102 (NCR-JUB-0007)",
  "Third-party inspection: scaffold couplers lot 44": "فحص طرف ثالث: وصلات السقالات الدفعة 44",
  "Transmittal: weekly scaffold register wk 48": "خطاب إرسال: سجل السقالات الأسبوعي الأسبوع 48",
  "UL 1709 listing: cementitious PFP": "إدراج UL 1709: الحماية الإسمنتية من الحريق",
  "Underhung scaffold under pipe rack PR-3": "سقالة معلقة تحت حامل الأنابيب PR-3",

  // gate refusals
  "BOSIET (offshore) expired": "انتهت شهادة BOSIET (البحرية)",
  "Card not registered to any worker": "البطاقة غير مسجلة لأي عامل",
  "H2S awareness expired": "انتهت شهادة التوعية بـ H2S",
  "Induction not valid for this zone": "التعريف بالموقع غير ساري لهذه المنطقة",
  "Not on today's crew for this site": "ليس ضمن طاقم اليوم لهذا الموقع",
  "Zone at maximum occupancy": "المنطقة بلغت الحد الأقصى للإشغال",
  "unregistered card": "بطاقة غير مسجلة",

  // why a scaffold needs inspecting
  "Imported from an existing register: needs an RGS inspection before it is tagged": "مستوردة من سجل قائم: تحتاج فحصًا من RGS قبل وضع البطاقة",
  "Modified: platform extended 2 bays on Column C-102: re-inspection required before use": "معدلة: تمديد المنصة خليجين على العمود C-102: يلزم إعادة الفحص قبل الاستخدام",
  "Wind gusts above 38 knots recorded overnight: post-weather inspection required": "سُجلت هبات رياح فوق 38 عقدة ليلاً: يلزم الفحص بعد الطقس",
  "Re-inspection required.": "يلزم إعادة الفحص.",

  // client requests
  "Access to valve MOV-3301 at 7 m for actuator replacement; window 3 days.": "الوصول إلى الصمام MOV-3301 على ارتفاع 7 أمتار لاستبدال المشغل؛ المهلة 3 أيام.",
  "Damaged jacketing on steam line SL-1204 at grade: replace 12 m and reseal.": "تلف الغلاف على خط البخار SL-1204 عند مستوى الأرض: استبدال 12 مترًا وإعادة الإحكام.",
  "Fireproofing complete at PR-2; dismantle scaffold.": "اكتملت الحماية من الحريق في PR-2؛ فك السقالة.",
  "Fireproofing damage at PR-2 column C4 from crane contact: patch repair, 6 m².": "تلف الحماية من الحريق عند عمود PR-2 رقم C4 بسبب ملامسة الرافعة: ترميم 6 م².",
  "Leak at substation SS-5 parapet after rain: inspect and repair membrane upstand.": "تسرب عند حاجز المحطة الفرعية SS-5 بعد المطر: فحص وإصلاح حافة الغشاء.",
  "Missing toe board on platform level 3, north side.": "لوح القدم مفقود على المنصة في المستوى 3، الجهة الشمالية.",

  // who did it, when it was not a person
  "Fixed reader (no operator)": "قارئ ثابت (دون مشغل)",
  "Tag-reader agent (OCR)": "وكيل قراءة البطاقات (OCR)",
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Gate pass (\S+) expired$/, (m) => `انتهى تصريح البوابة ${m[1]}`],
  [/^Photo inspector agent \(uploaded by (.+)\)$/, (m) => `وكيل فحص الصور (رفعها ${m[1]})`],
  [/^Tag-reader agent \(OCR\), checked by (.+)$/, (m) => `وكيل قراءة البطاقات (OCR)، راجعه ${m[1]}`],
];

/** The Arabic wording of a sample record's text when the screen is in Arabic; otherwise the text as written. */
export function tx(text: string, ar: boolean): string {
  if (!ar || !text) return text;
  const hit = AR[text];
  if (hit) return hit;
  for (const [re, f] of PATTERNS) {
    const m = text.match(re);
    if (m) return f(m);
  }
  return text;
}

/** For tests: how many sample strings have Arabic. */
export const SAMPLE_AR_COUNT = Object.keys(AR).length;
