// The agent workforce. Agents act on their own (no approval queue). Control is designed in instead:
//  1. every agent has a named, accountable human owner;
//  2. a per-agent switch and a global kill switch stop it instantly;
//  3. every action is sealed into the hash-chained audit log;
//  4. every action can be undone for 24 hours;
//  5. hard limits ("cannot") are enforced in code, not in prompts.
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import { appendAudit } from "./audit";

export type AgentGroup = "FIELD" | "QUALITY" | "COMMERCIAL" | "CLIENT";
export const GROUPS: Record<AgentGroup, { en: string; ar: string; color: string }> = {
  FIELD: { en: "Field & tags", ar: "الميدان والبطاقات", color: "var(--series-1)" },
  QUALITY: { en: "Quality & documents", ar: "الجودة والوثائق", color: "var(--series-3)" },
  COMMERCIAL: { en: "Commercial & finance", ar: "التجاري والمالي", color: "var(--series-2)" },
  CLIENT: { en: "Client-facing", ar: "خدمة العملاء", color: "var(--series-7)" },
};

export type AgentDef = {
  id: string; name: string; nameAr: string; group: AgentGroup; purpose: string; purposeAr: string;
  ownerId: string; ownerName: string; triggers: string[]; can: string[]; cannot: string[]; channels: string[]; systems: string[]; minutesPer: number; clientVisible?: boolean;
};

export const AGENTS: AgentDef[] = [
  // ---------- field & tags ----------
  { id: "tag-reader", name: "Tag reader", nameAr: "وكيل قراءة البطاقات", group: "FIELD", purpose: "Resolves every RFID, barcode, QR, OCR, gate-portal and paper-log read to the asset register, seals it in the site ledger and flags lost or foreign tags.", purposeAr: "يربط كل قراءة RFID أو باركود أو QR أو OCR أو بوابة أو سجل ورقي بسجل الأصول ويختمها ويبلغ عن البطاقات المفقودة أو الغريبة.",
    ownerId: "u-qa", ownerName: "Hesham Nabil (QA/QC)", triggers: ["Any tag read", "Gate portal pass", "Ex reader docked", "Paper tag log scanned"], can: ["Seal reads in the ledger", "Auto-correct one unreadable digit when only one register entry fits", "Raise lost / unknown tag alerts"], cannot: ["Delete or edit a sealed read", "Re-activate a lost tag"], channels: ["PORTAL", "WHATSAPP"], systems: ["Site ledger", "Asset register"], minutesPer: 4 },
  { id: "photo-inspector", name: "Photo inspector", nameAr: "وكيل فحص الصور", group: "FIELD", purpose: "Looks at every uploaded or WhatsApp'd photo: reads tags and codes, spots scaffold defects, damaged insulation / fireproofing / membrane, PPE breaches and documents, and files each finding where it belongs.", purposeAr: "يفحص كل صورة مرفوعة أو مرسلة: يقرأ البطاقات ويكتشف عيوب السقالات والعزل والحماية من الحريق والعزل المائي ومخالفات معدات الوقاية والوثائق، ويسجل كل ملاحظة في مكانها.",
    ownerId: "u-qa", ownerName: "Hesham Nabil (QA/QC)", triggers: ["Photo uploaded in portal", "Photo sent on WhatsApp / Teams", "Email attachment"], can: ["Create NCRs, punch items and HSE observations", "Attach photos to tags and packages", "Red-flag a scaffold for re-inspection"], cannot: ["Change a scaffold tag to GREEN", "Close an NCR"], channels: ["PORTAL", "WHATSAPP", "TEAMS", "EMAIL"], systems: ["Vision model (in-Kingdom)", "NCR register", "HSE"], minutesPer: 18 },
  { id: "scaffold-inspector", name: "Scaffold inspection agent", nameAr: "وكيل فحص السقالات", group: "FIELD", purpose: "Tracks the 7-day inspection cycle and tag validity of every scaffold; reminds inspectors, and turns expired tags RED so no one climbs an uninspected scaffold.", purposeAr: "يتابع دورة الفحص كل 7 أيام وصلاحية البطاقات، ويذكّر المفتشين، ويحوّل البطاقات المنتهية إلى الأحمر.",
    ownerId: "u-sup", ownerName: "Ahmed Al-Harbi (Site supervisor)", triggers: ["Schedule 05:30 daily", "Inspection submitted", "Wind > 38 km/h"], can: ["Turn expired tags RED", "Schedule inspections", "Notify permit issuer"], cannot: ["Turn any tag GREEN — only a competent inspector can"], channels: ["PORTAL", "WHATSAPP"], systems: ["Scaffold register", "Permit system"], minutesPer: 12 },
  { id: "cui-monitor", name: "CUI monitor", nameAr: "وكيل مراقبة التآكل تحت العزل", group: "FIELD", purpose: "Watches moisture and temperature under insulation and opens an inspection request when CUI conditions persist for 48 hours.", purposeAr: "يراقب الرطوبة والحرارة تحت العزل ويفتح طلب فحص عند استمرار ظروف التآكل 48 ساعة.",
    ownerId: "u-qa", ownerName: "Hesham Nabil (QA/QC)", triggers: ["Sensor reading", "Portal / Ex reader read of moisture inlay"], can: ["Open inspection requests", "Notify the client's integrity engineer"], cannot: ["Order strip-back without the client"], channels: ["PORTAL", "TEAMS"], systems: ["CUI sensors"], minutesPer: 25 },
  { id: "gate-agent", name: "Gate & access agent", nameAr: "وكيل البوابة والدخول", group: "FIELD", purpose: "Applies the access rules at every restricted gate (gate pass, certificates, permit, headcount) and keeps the live muster list.", purposeAr: "يطبق قواعد الدخول عند كل بوابة مقيدة ويحافظ على قائمة التجمع المباشرة.",
    ownerId: "u-hse", ownerName: "Nasser Al-Qahtani (HSE)", triggers: ["Badge read at gate", "Muster alarm"], can: ["Deny entry", "Raise access alerts", "Book expired training"], cannot: ["Override a denial — a person must"], channels: ["PORTAL", "WHATSAPP"], systems: ["Gate readers", "Qiwa / Muqeem (sync)"], minutesPer: 3 },
  // ---------- quality & documents ----------
  { id: "ncr-drafter", name: "NCR & corrective-action agent", nameAr: "وكيل عدم المطابقة والإجراءات التصحيحية", group: "QUALITY", purpose: "Drafts NCRs from findings, proposes root cause and correction from past cases, and chases owners until the CAPA is verified.", purposeAr: "يصيغ تقارير عدم المطابقة ويقترح السبب الجذري والتصحيح ويتابع حتى التحقق.",
    ownerId: "u-qa", ownerName: "Hesham Nabil (QA/QC)", triggers: ["Finding from photo inspector", "Failed ITP test", "Client comment"], can: ["Raise NCRs", "Assign actions", "Send reminders"], cannot: ["Close an NCR — client or QA must verify"], channels: ["PORTAL", "TEAMS", "EMAIL"], systems: ["NCR register"], minutesPer: 35 },
  { id: "itp-scheduler", name: "ITP & witness scheduler", nameAr: "وكيل جدولة الفحص والاستلام", group: "QUALITY", purpose: "Watches inspection & test plans; when a hold or witness point is coming, books the client inspector and sends the notification 24 h ahead.", purposeAr: "يتابع خطط الفحص ويحجز مفتش العميل قبل 24 ساعة من نقاط التوقف والشهادة.",
    ownerId: "u-qa", ownerName: "Hesham Nabil (QA/QC)", triggers: ["Package progress update", "Schedule 14:00 daily"], can: ["Issue witness notifications", "Book inspection slots in Outlook / Teams"], cannot: ["Mark a test as witnessed"], channels: ["TEAMS", "EMAIL"], systems: ["Microsoft 365 calendar"], minutesPer: 15 },
  { id: "doc-controller", name: "Document controller", nameAr: "وكيل ضبط الوثائق", group: "QUALITY", purpose: "Numbers, revises and transmits documents; logs client review codes A/B/C; chases overdue reviews; keeps photos and videos filed against tags.", purposeAr: "يرقّم الوثائق ويرسلها ويسجل رموز المراجعة A/B/C ويتابع المراجعات المتأخرة.",
    ownerId: "u-dc", ownerName: "Mariam Al-Shehri (Document control)", triggers: ["Document uploaded", "Email with attachment", "Review due"], can: ["Issue transmittals", "Supersede revisions", "Send review reminders"], cannot: ["Approve a document on the client's behalf"], channels: ["PORTAL", "EMAIL", "TEAMS"], systems: ["SharePoint", "Client EDMS"], minutesPer: 12 },
  { id: "handover-builder", name: "Handover dossier builder", nameAr: "وكيل ملف التسليم", group: "QUALITY", purpose: "Assembles the handover dossier per package — ITPs, certificates, tag list, photos, punch status — and tells the client when it is ready to sign.", purposeAr: "يجمع ملف التسليم لكل حزمة ويبلغ العميل عند جاهزيته للتوقيع.",
    ownerId: "u-pm", ownerName: "Sameer Khan (Project manager)", triggers: ["Package reaches 100 %", "Last punch A item closed"], can: ["Compile dossiers", "Request client sign-off"], cannot: ["Sign on the client's behalf"], channels: ["PORTAL", "EMAIL"], systems: ["Document register"], minutesPer: 240 },
  // ---------- commercial ----------
  { id: "rental-meter", name: "Rental meter", nameAr: "وكيل عداد الإيجار", group: "COMMERCIAL", purpose: "Counts hire days for every scaffold and equipment item from erect to dismantle, and warns the client before idle scaffolds run up cost.", purposeAr: "يحسب أيام الإيجار لكل سقالة ومعدة وينبّه العميل قبل تراكم تكلفة السقالات غير المستخدمة.",
    ownerId: "u-qs", ownerName: "Tariq Mahmood (Quantity surveyor)", triggers: ["Schedule 00:05 daily", "Erect / dismantle recorded"], can: ["Update hire ledger", "Send idle-scaffold notices"], cannot: ["Change contract rates"], channels: ["PORTAL", "EMAIL"], systems: ["Hire ledger"], minutesPer: 20 },
  { id: "claim-builder", name: "Progress-claim builder", nameAr: "وكيل المستخلصات", group: "COMMERCIAL", purpose: "Builds the monthly valuation from measured progress, hire days and approved variations, with evidence links on every line.", purposeAr: "يعد المستخلص الشهري من الكميات المنفذة وأيام الإيجار والأوامر التغييرية مع الأدلة لكل بند.",
    ownerId: "u-qs", ownerName: "Tariq Mahmood (Quantity surveyor)", triggers: ["Month end", "Client request"], can: ["Draft and submit valuations"], cannot: ["Claim work without evidence", "Change rates"], channels: ["PORTAL", "EMAIL"], systems: ["Oracle ERP"], minutesPer: 300 },
  { id: "zatca-invoicer", name: "ZATCA e-invoice agent", nameAr: "وكيل الفوترة الإلكترونية", group: "COMMERCIAL", purpose: "Turns certified valuations into ZATCA phase-2 e-invoices (XML + QR), clears them and posts to Oracle and the client's Ariba / iSupplier.", purposeAr: "يحوّل المستخلصات المعتمدة إلى فواتير إلكترونية مرحلة 2 ويرسلها إلى أوراكل وأريبا.",
    ownerId: "u-qs", ownerName: "Tariq Mahmood (Quantity surveyor)", triggers: ["Valuation certified"], can: ["Generate, clear and submit invoices"], cannot: ["Issue an invoice without a certified valuation"], channels: ["PORTAL"], systems: ["ZATCA Fatoora", "Oracle ERP", "SAP Ariba / Oracle iSupplier"], minutesPer: 40 },
  { id: "erp-sync", name: "ERP & procurement sync", nameAr: "وكيل مزامنة الأنظمة", group: "COMMERCIAL", purpose: "Keeps Oracle ERP, the client's procurement portal and this portal in step: POs, service entry sheets, GRNs, payments.", purposeAr: "يزامن أوراكل وبوابة مشتريات العميل وهذه البوابة: أوامر الشراء وإدخالات الخدمة والمدفوعات.",
    ownerId: "u-qs", ownerName: "Tariq Mahmood (Quantity surveyor)", triggers: ["Every 30 min", "Webhook from Ariba / iSupplier"], can: ["Create service entry sheets", "Match payments"], cannot: ["Post journals in Oracle GL"], channels: ["PORTAL"], systems: ["Oracle ERP", "SAP Ariba", "Oracle iSupplier"], minutesPer: 15, clientVisible: false },
  { id: "payment-chaser", name: "Payment chaser", nameAr: "وكيل متابعة التحصيل", group: "COMMERCIAL", purpose: "Watches due dates and politely chases the right person at the client, in Arabic or English, with the invoice and certification attached.", purposeAr: "يتابع تواريخ الاستحقاق ويراسل الشخص المناسب لدى العميل بلطف مع إرفاق الفاتورة.",
    ownerId: "u-qs", ownerName: "Tariq Mahmood (Quantity surveyor)", triggers: ["Invoice 5 days before due", "Overdue"], can: ["Send reminders", "Escalate to the PM"], cannot: ["Offer discounts or change terms"], channels: ["EMAIL", "WHATSAPP"], systems: ["Oracle AR"], minutesPer: 10 },
  // ---------- client-facing ----------
  { id: "client-briefing", name: "Daily client briefing", nameAr: "الإحاطة اليومية للعميل", group: "CLIENT", purpose: "Every morning writes each client a short briefing: what changed, what needs their action, risks before / during / after the work.", purposeAr: "يكتب لكل عميل صباحاً إحاطة قصيرة: ما تغير وما يحتاج إجراءه والمخاطر.",
    ownerId: "u-pm", ownerName: "Sameer Khan (Project manager)", triggers: ["Schedule 06:00 daily"], can: ["Send briefings in portal, Teams and email"], cannot: ["Promise dates or costs"], channels: ["PORTAL", "TEAMS", "EMAIL", "WHATSAPP"], systems: ["Microsoft 365"], minutesPer: 30 },
  { id: "concierge", name: "WhatsApp / Teams concierge", nameAr: "وكيل المحادثات", group: "CLIENT", purpose: "Answers client and site messages on WhatsApp, Teams and email around the clock — tag status, progress, permits, invoices — and routes photos and instructions to the right agent.", purposeAr: "يجيب على رسائل العملاء والموقع على مدار الساعة ويحوّل الصور والتعليمات للوكيل المناسب.",
    ownerId: "u-pm", ownerName: "Sameer Khan (Project manager)", triggers: ["WhatsApp message", "Teams message", "Email"], can: ["Answer from portal data", "Hand over to the right agent or person"], cannot: ["Share another client's data", "Accept commercial changes"], channels: ["WHATSAPP", "TEAMS", "EMAIL", "PORTAL"], systems: ["WhatsApp Business", "Microsoft Teams", "Exchange"], minutesPer: 8 },
  { id: "instruction-intake", name: "Instruction intake", nameAr: "وكيل استلام التعليمات", group: "CLIENT", purpose: "Turns client instructions from email, Teams or WhatsApp into logged site instructions, acknowledges them, and flags cost or time impact for a variation.", purposeAr: "يحوّل تعليمات العميل إلى تعليمات موقع مسجلة ويقر باستلامها ويحدد أثرها على التكلفة والوقت.",
    ownerId: "u-pm", ownerName: "Sameer Khan (Project manager)", triggers: ["Email / Teams / WhatsApp from a client approver"], can: ["Log and acknowledge instructions", "Draft variation"], cannot: ["Accept a variation price"], channels: ["EMAIL", "TEAMS", "WHATSAPP"], systems: ["Exchange", "Teams"], minutesPer: 20 },
  { id: "escalation", name: "Escalation agent", nameAr: "وكيل التصعيد", group: "CLIENT", purpose: "Watches every commitment and dependency; when something slips it escalates up the agreed matrix — supervisor, PM, GM — before the client has to ask.", purposeAr: "يتابع كل التزام واعتماد ويصعّد حسب المصفوفة قبل أن يضطر العميل للسؤال.",
    ownerId: "u-gm", ownerName: "Fahad Al-Rashid (General manager)", triggers: ["Commitment overdue", "Red health dimension", "Unanswered client message > 2 h"], can: ["Escalate by Teams, WhatsApp and phone call request"], cannot: ["Close the issue itself"], channels: ["TEAMS", "WHATSAPP", "EMAIL"], systems: ["Microsoft Teams"], minutesPer: 15 },
];

export const agentDef = (id: string) => AGENTS.find((a) => a.id === id);
export const UNDO_HOURS = 24;

export async function agentsPaused(db: PrismaClient = prisma) {
  return (await db.setting.findUnique({ where: { key: "agents.paused" } }))?.value === "1";
}

export async function agentCanRun(agentId: string, db: PrismaClient = prisma) {
  if (await agentsPaused(db)) return false;
  return (await db.agent.findUnique({ where: { id: agentId } }))?.enabled ?? false;
}

export type UndoStep = { model: "ncr" | "punchItem" | "docRecord" | "alert" | "incident" | "instruction" | "commitment" | "scaffold" | "tagScan" | "channelMessage" | "variation" | "mobilisationItem" | "outboxMessage" | "equipment" | "valuation" | "taMilestone" | "supportTicket" | "opportunity"; id: string; op: "delete" | "update"; data?: Record<string, unknown> };

/** Record what an agent did: audit-sealed, client-visible where allowed, undoable for 24 h. */
export async function recordAction(a: {
  agentId: string; siteId?: string | null; trigger: string; title: string; titleAr?: string; detail?: string; entity?: string; entityRef?: string; href?: string;
  undo?: UndoStep[]; confidence?: number; live?: boolean; status?: string; at?: Date;
}, db: PrismaClient = prisma) {
  const def = agentDef(a.agentId);
  const at = a.at ?? new Date();
  const row = await db.agentAction.create({
    data: {
      agentId: a.agentId, siteId: a.siteId ?? null, trigger: a.trigger, title: a.title, titleAr: a.titleAr ?? "", detail: a.detail ?? "", entity: a.entity ?? "", entityRef: a.entityRef ?? "", href: a.href ?? "",
      status: a.status ?? "DONE", confidence: a.confidence, live: !!a.live, minutesSaved: def?.minutesPer ?? 0, at,
      undo: (a.undo?.length ? a.undo : undefined) as Prisma.InputJsonValue | undefined, undoUntil: a.undo?.length ? new Date(at.getTime() + UNDO_HOURS * 3600000) : null,
      clientVisible: def?.clientVisible ?? true,
    },
  });
  await appendAudit({ userName: `Agent: ${def?.name ?? a.agentId} (owner ${def?.ownerName ?? "?"})`, tier: "COMMERCIAL", action: "AGENT_ACTION", entity: a.entity || "AgentAction", entityId: a.entityRef || row.id, detail: { agent: a.agentId, title: a.title, trigger: a.trigger, live: !!a.live }, ai: true }, db);
  return row;
}
