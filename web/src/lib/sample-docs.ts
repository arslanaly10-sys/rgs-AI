// Sample knowledge documents for the cited assistant.
// These are DEMO documents written for this prototype. They are modelled loosely on public
// descriptions of industry practice and are NOT official Aramco, SABIC or Sadara documents.

export const DOCUMENTS = [
  {
    id: "doc-scaff-proc",
    title: "SAMPLE — Scaffold Safety Procedure (GI 8.001-style)",
    titleAr: "نموذج — إجراء سلامة السقالات (على غرار GI 8.001)",
    kind: "PROCEDURE",
    sharedWith: ["*"],
    body: `§1 Scope. This sample procedure covers the design, erection, inspection, modification and dismantling of base-supported, mobile and underhung scaffolds on client sites.
§2 Design approval. Scaffolds above 10 m, underhung scaffolds and any scaffold carrying loads above medium duty require an approved drawing before erection starts. Erection without an approved drawing must be stopped.
§3 Tagging. Every scaffold carries a tag holder. A green tag means safe for use. A yellow tag means restricted use with conditions written on the tag, such as harness use. A red tag means do not use; the scaffold is incomplete or unsafe.
§4 Tag validity. Green and yellow tags are valid for a maximum of 14 days from inspection. An expired tag means the scaffold must be treated as red until re-inspected.
§5 Inspection forms. Base-supported scaffolds use checklist 9614, mobile scaffolds use 9615 and underhung scaffolds use 9616 (demo replicas in this portal).
§6 Re-inspection triggers. Re-inspect before use after any modification, after winds above 35 knots, after heavy rain or sandstorm, after an incident, and at tag expiry.
§7 Inspector competence. Only a certified scaffold inspector may sign an inspection. Client loss-prevention inspectors may co-sign but do not replace the certified inspector's signature.
§8 Dismantling. Dismantling requires a request, removal of the tag and a red "do not use" insert before work starts.`,
  },
  {
    id: "doc-ms-erect",
    title: "SAMPLE — Method Statement: Scaffold Erection in Process Areas",
    titleAr: "نموذج — بيان طريقة العمل: تركيب السقالات في مناطق المعالجة",
    kind: "METHOD_STATEMENT",
    sharedWith: ["*"],
    body: `§1 Permits. Work in process areas requires a valid cold-work permit issued under the client's work-permit system. The permit receiver must hold a current permit-receiver certificate.
§2 Gas testing. A gas test must be completed before work and repeated every 2 hours or after any alarm. If the gas test alarms, stop work, evacuate and wait for the permit issuer to re-authorise.
§3 Crew competence. Every crew member must hold valid work-at-height and H2S awareness certificates. Offshore crews also need a valid BOSIET certificate.
§4 Medical fitness. Workers must have a valid fit-for-work medical. Workers marked unfit may not work at height.
§5 Exclusion zone. Barricade the area below the scaffold during erection and dismantling.
§6 Weather. Stop erection when wind exceeds 35 knots or visibility falls below 50 m.`,
  },
  {
    id: "doc-arc-contract",
    title: "SAMPLE — Contract ARC-MS-2026-014 extract (maintenance scaffolding)",
    titleAr: "نموذج — مقتطف العقد ARC-MS-2026-014 (سقالات الصيانة)",
    kind: "CONTRACT",
    sharedWith: ["rgs", "aramco"],
    body: `§7.1 Standby. Where the company suspends work for reasons not attributable to the contractor, standby is payable at SAR 300 per person-hour after the first 2 hours of each occurrence.
§7.2 Marine logistics. Standby caused by cancelled company-provided crew transfers is payable from the first hour.
§7.3 Evidence. Every standby or variation claim must include the daily site report, timesheets and the permit or marine-logistics record.
§9.4 Approval. Variations are submitted through the contractor portal and approved by the company representative within 10 working days.
§12.2 Lost material. The contractor bears the cost of scaffold material lost on site unless loss is caused by the company.`,
  },
  {
    id: "doc-sdr-contract",
    title: "SAMPLE — Contract SDR-TA-2026-03 extract (turnaround)",
    titleAr: "نموذج — مقتطف العقد SDR-TA-2026-03 (الإيقاف الدوري)",
    kind: "CONTRACT",
    sharedWith: ["rgs", "sadara"],
    body: `§7.3 Allowance. The first 4 hours of standby per occurrence are included in the lump sum and are not claimable.
§7.4 Isolation. The company provides isolation certificates by 06:00 on the planned day.
§10.1 Insulation. Insulation is measured in square metres of finished surface.`,
  },
  {
    id: "doc-ar-summary",
    title: "SAMPLE — ملخص قواعد البطاقات (Arabic tag rules summary)",
    titleAr: "نموذج — ملخص قواعد بطاقات السقالات",
    kind: "PROCEDURE",
    sharedWith: ["*"],
    body: `§1 البطاقة الخضراء تعني أن السقالة آمنة للاستخدام.
§2 البطاقة الصفراء تعني استخدامًا مقيدًا بشروط مكتوبة على البطاقة مثل استخدام حزام الأمان.
§3 البطاقة الحمراء تعني عدم الاستخدام.
§4 صلاحية البطاقة الخضراء أو الصفراء 14 يومًا كحد أقصى من تاريخ الفحص.`,
  },
];
