// Demo history for the agent workforce: ~2 weeks of actions and channel conversations. All fictional.
import type { Prisma, PrismaClient } from "@prisma/client";
import { AGENTS } from "./agents";

export const AGENT_TABLES = ["agentAction", "channelMessage", "agent", "setting"] as const;

const H = 3600000;
const ago = (h: number) => new Date(Date.now() - h * H);

type T = { site: string; title: string; titleAr?: string; detail?: string; entity?: string; ref?: string; href?: string; trigger: string; status?: string };
const SITES = ["abq", "ngh", "saf", "jub", "jsb", "dmp", "khb"];
const CODE: Record<string, string> = { abq: "ABQ-P3", ngh: "NGH-GOSP2", saf: "SAF-OP7", jub: "JUB-U12", jsb: "JUB-UB5", dmp: "DMP-B4", khb: "KHB-T1" };
const SVC: Record<string, string> = { abq: "INS", ngh: "INS", saf: "INS", jub: "INS", jsb: "WPF", dmp: "PFP", khb: "WPF" };
const pad = (n: number) => String(n).padStart(4, "0");

const TEMPLATES: Record<string, { perDay: number; make: (site: string, i: number) => T }> = {
  "tag-reader": { perDay: 9, make: (s, i) => (i % 9 === 0
    ? { site: s, title: `Sealed ${6 + (i % 5)} reads from the ${CODE[s]} gate portal`, titleAr: `ختم ${6 + (i % 5)} قراءات من بوابة ${CODE[s]}`, trigger: "GATE", entity: "ReadBatch", href: "/ledger" }
    : i % 13 === 0 ? { site: s, title: `Unregistered EPC read at ${CODE[s]} — supervisor alerted`, titleAr: `قراءة EPC غير مسجلة في ${CODE[s]} — تم تنبيه المشرف`, trigger: "GATE", status: "ESCALATED", href: "/ledger" }
    : { site: s, title: `Resolved ${["RFID", "barcode", "QR", "NFC"][i % 4]} read of ${CODE[s]}-${i % 3 ? "SC" : SVC[s]}-${pad(1 + (i % 9))}`, titleAr: `تمت مطابقة قراءة ${["RFID", "باركود", "QR", "NFC"][i % 4]} للبطاقة ${CODE[s]}-${i % 3 ? "SC" : SVC[s]}-${pad(1 + (i % 9))}`, trigger: "PORTAL", entity: "AssetTag", ref: `${CODE[s]}-${i % 3 ? "SC" : SVC[s]}-${pad(1 + (i % 9))}`, href: `/tags/${CODE[s]}-${i % 3 ? "SC" : SVC[s]}-${pad(1 + (i % 9))}` }) },
  "photo-inspector": { perDay: 5, make: (s, i) => [
    { site: s, title: "Photo from WhatsApp: missing toe board on lift 3 — punch item added", titleAr: "صورة من واتساب: لوح القدم ناقص في الطابق 3 — أُضيف بند ملاحظات", trigger: "WHATSAPP", entity: "PunchItem", href: "/handover" },
    { site: s, title: `Photo matched to tag ${CODE[s]}-${SVC[s]}-${pad(1 + (i % 5))} and filed as progress evidence`, titleAr: `طوبقت الصورة مع البطاقة ${CODE[s]}-${SVC[s]}-${pad(1 + (i % 5))} وحُفظت كدليل على التقدم`, trigger: "PHOTO", entity: "DocRecord", href: "/evidence" },
    { site: s, title: "Worker without glasses near grinding — HSE observation opened, supervisor told on WhatsApp", titleAr: "عامل بلا نظارات قرب أعمال الجلخ — فُتحت ملاحظة سلامة وأُبلغ المشرف عبر واتساب", trigger: "WHATSAPP", entity: "Incident", href: "/hse" },
    { site: s, title: "Delivery note read: 120 tubes, 400 couplers — booked to laydown stock", titleAr: "قُرئ إشعار التسليم: 120 أنبوبًا و400 وصلة — أُضيفت إلى مخزون منطقة التخزين", trigger: "PHOTO", entity: "DocRecord", href: "/materials" },
    { site: s, title: "Cladding lap facing up on line — NCR drafted (CUI risk)", titleAr: "تراكب الغلاف متجه للأعلى على الخط — صيغ تقرير عدم مطابقة (خطر تآكل تحت العزل)", trigger: "TEAMS", entity: "Ncr", href: "/findings" },
  ][i % 5] },
  "scaffold-inspector": { perDay: 4, make: (s, i) => [
    { site: s, title: `7-day inspection due tomorrow on ${CODE[s]}-SC-${pad(1 + (i % 8))} — inspector booked 07:00`, titleAr: `فحص الأيام السبعة مستحق غدًا على ${CODE[s]}-SC-${pad(1 + (i % 8))} — حُجز المفتش 07:00`, trigger: "SCHEDULE", href: "/scaffolds" },
    { site: s, title: `Tag expired on ${CODE[s]}-SC-${pad(2 + (i % 6))} — turned RED, permit issuer notified`, titleAr: `انتهت بطاقة ${CODE[s]}-SC-${pad(2 + (i % 6))} — أصبحت حمراء وأُبلغ مُصدر التصاريح`, trigger: "SCHEDULE", entity: "Scaffold", href: "/scaffolds" },
    { site: s, title: "Wind 41 km/h — sheeted scaffolds flagged for post-wind inspection", titleAr: "رياح 41 كم/س — وُسمت السقالات المغطاة لفحص ما بعد الرياح", trigger: "SENSOR", href: "/hse" },
    { site: s, title: `Inspection report signed for ${CODE[s]}-SC-${pad(1 + (i % 8))} — tag GREEN valid 7 days`, titleAr: `وُقّع تقرير الفحص لـ ${CODE[s]}-SC-${pad(1 + (i % 8))} — بطاقة خضراء سارية 7 أيام`, trigger: "PORTAL", href: "/inspections" },
  ][i % 4] },
  "cui-monitor": { perDay: 1, make: (s, i) => (i % 4 === 0
    ? { site: s, title: `Moisture > 20 % for 48 h under ${CODE[s]}-INS-${pad(1 + (i % 4))} — inspection request opened`, titleAr: `رطوبة أعلى من 20 % لمدة 48 ساعة تحت ${CODE[s]}-INS-${pad(1 + (i % 4))} — فُتح طلب فحص`, trigger: "SENSOR", status: "ESCALATED", href: "/cui" }
    : { site: s, title: `Daily CUI sweep: ${10 + (i % 7)} sensors dry, 0 new risks`, titleAr: `المسح اليومي للتآكل تحت العزل: ${10 + (i % 7)} حساسات جافة، لا مخاطر جديدة`, trigger: "SCHEDULE", href: "/cui" }) },
  "gate-agent": { perDay: 6, make: (s, i) => (i % 7 === 0
    ? { site: s, title: "Entry denied: H₂S certificate expired — renewal booked for Thursday", titleAr: "رُفض الدخول: شهادة H₂S منتهية — حُجز التجديد يوم الخميس", trigger: "GATE", status: "ESCALATED", href: "/access" }
    : { site: s, title: `Muster list updated: ${18 + (i % 15)} on site, ${2 + (i % 5)} in restricted zone`, titleAr: `حُدّثت قائمة التجمع: ${18 + (i % 15)} في الموقع، ${2 + (i % 5)} في المنطقة المقيدة`, trigger: "GATE", href: "/access" }) },
  "ncr-drafter": { perDay: 1.2, make: (s, i) => [
    { site: s, title: `Proposed root cause for NCR-${CODE[s].split("-")[0]}-000${1 + (i % 6)} from 3 similar past cases`, titleAr: `اقتُرح سبب جذري لـ NCR-${CODE[s].split("-")[0]}-000${1 + (i % 6)} من 3 حالات سابقة مشابهة`, trigger: "PORTAL", href: "/findings" },
    { site: s, title: "Corrective action overdue 2 days — reminder sent to owner on Teams", titleAr: "إجراء تصحيحي متأخر يومين — أُرسل تذكير للمسؤول عبر Teams", trigger: "SCHEDULE", href: "/corrective" },
    { site: s, title: "NCR closure evidence complete — sent to client QA for verification", titleAr: "اكتملت أدلة إغلاق تقرير عدم المطابقة — أُرسلت لجودة العميل للتحقق", trigger: "PORTAL", href: "/findings" },
  ][i % 3] },
  "itp-scheduler": { perDay: 1.5, make: (s, i) => [
    { site: s, title: `Witness point tomorrow 09:00 (WP-${CODE[s]}) — client inspector booked in Outlook`, titleAr: `نقطة شهود غدًا 09:00 (WP-${CODE[s]}) — حُجز مفتش العميل في Outlook`, trigger: "SCHEDULE", href: "/inspections" },
    { site: s, title: "Hold point reached on insulation thickness check — work held, client notified", titleAr: "بلغ العمل نقطة توقف لفحص سماكة العزل — أُوقف العمل وأُبلغ العميل", trigger: "PORTAL", status: "ESCALATED", href: "/inspections" },
  ][i % 2] },
  "doc-controller": { perDay: 2, make: (s, i) => [
    { site: s, title: `Transmittal TR-${CODE[s].split("-")[0]}-0${40 + (i % 50)} issued: method statement rev ${1 + (i % 3)}`, titleAr: `صدر خطاب الإرسال TR-${CODE[s].split("-")[0]}-0${40 + (i % 50)}: بيان طريقة العمل، المراجعة ${1 + (i % 3)}`, trigger: "PORTAL", entity: "DocRecord", href: "/documents" },
    { site: s, title: "Client review code B logged — comments routed to author", titleAr: "سُجل رمز مراجعة العميل B — وُجهت الملاحظات إلى المُعد", trigger: "EMAIL", href: "/docreview" },
    { site: s, title: "Review overdue 3 days — polite reminder sent to client reviewer", titleAr: "المراجعة متأخرة 3 أيام — أُرسل تذكير لطيف لمراجع العميل", trigger: "SCHEDULE", href: "/docreview" },
    { site: s, title: `24 progress photos indexed against tags on ${CODE[s]}`, titleAr: `فُهرست 24 صورة تقدم مقابل البطاقات في ${CODE[s]}`, trigger: "PHOTO", href: "/evidence" },
  ][i % 4] },
  "handover-builder": { perDay: 0.3, make: (s) => ({ site: s, title: `Handover dossier compiled for ${CODE[s]} package — 38 documents, 0 open category-A punch items. Client asked to sign.`, titleAr: `جُمع ملف التسليم لحزمة ${CODE[s]} — 38 مستندًا، ولا بنود ملاحظات مفتوحة من الفئة A. طُلب من العميل التوقيع.`, trigger: "PORTAL", href: "/handover" }) },
  "rental-meter": { perDay: 1, make: (s, i) => (i % 3 === 0
    ? { site: s, title: `${2 + (i % 3)} scaffolds idle 10+ days on ${CODE[s]} — client told how to save hire (est. SAR ${(1800 + i * 37) % 6000 + 900})`, titleAr: `${2 + (i % 3)} سقالات خاملة لأكثر من 10 أيام في ${CODE[s]} — أُبلغ العميل بطريقة توفير الإيجار (تقديريًا ${(1800 + i * 37) % 6000 + 900} ريال)`, trigger: "SCHEDULE", href: "/equipment" }
    : { site: s, title: `Hire ledger updated: ${30 + (i % 40)} scaffold-days today`, titleAr: `حُدّث سجل الإيجار: ${30 + (i % 40)} يوم-سقالة اليوم`, trigger: "SCHEDULE", href: "/equipment" }) },
  "claim-builder": { perDay: 0.15, make: (s) => ({ site: s, title: `Progress claim drafted for ${CODE[s]} with evidence on every line — submitted for certification`, titleAr: `صيغت مطالبة التقدم لـ ${CODE[s]} مع دليل لكل بند — قُدمت للاعتماد`, trigger: "SCHEDULE", href: "/commercial" }) },
  "zatca-invoicer": { perDay: 0.2, make: (s, i) => ({ site: s, title: `E-invoice INV-26-${pad(300 + i)} cleared by ZATCA and posted to Oracle + client portal`, titleAr: `اعتمدت هيئة الزكاة الفاتورة الإلكترونية INV-26-${pad(300 + i)} ورُحّلت إلى Oracle وبوابة العميل`, trigger: "ERP", href: "/billing" }) },
  "erp-sync": { perDay: 3, make: (s, i) => [
    { site: s, title: "Service entry sheet created in client procurement portal", titleAr: "أُنشئت ورقة إدخال الخدمة في بوابة مشتريات العميل", trigger: "ERP", href: "/integrations" },
    { site: s, title: "Payment matched in Oracle AR", titleAr: "طوبقت الدفعة في حسابات القبض في Oracle", trigger: "ERP", href: "/statement" },
    { site: s, title: "PO line quantities synced from Oracle", titleAr: "زُومنت كميات بنود أمر الشراء من Oracle", trigger: "ERP", href: "/integrations" },
  ][i % 3] },
  "payment-chaser": { perDay: 0.4, make: (s, i) => ({ site: s, title: i % 2 ? "Invoice due in 5 days — courtesy reminder sent (Arabic + English)" : "Invoice 12 days overdue — escalated to project manager", titleAr: i % 2 ? "فاتورة مستحقة خلال 5 أيام — أُرسل تذكير ودي (عربي وإنجليزي)" : "فاتورة متأخرة 12 يومًا — صُعّدت إلى مدير المشروع", trigger: "SCHEDULE", status: i % 2 ? "DONE" : "ESCALATED", href: "/statement" }) },
  "client-briefing": { perDay: 1, make: (s) => ({ site: s, title: `Morning briefing sent for ${CODE[s]}: 3 changes, 2 actions for you, 1 risk`, titleAr: `أُرسل الملخص الصباحي لـ ${CODE[s]}: 3 تغييرات، إجراءان لك، خطر واحد`, trigger: "SCHEDULE", href: "/client" }) },
  "concierge": { perDay: 4, make: (s, i) => [
    { site: s, title: `Answered on WhatsApp: status of ${CODE[s]}-SC-${pad(1 + (i % 8))} (green, valid 4 more days)`, titleAr: `رُدّ عبر واتساب: حالة ${CODE[s]}-SC-${pad(1 + (i % 8))} (خضراء، سارية 4 أيام أخرى)`, trigger: "WHATSAPP", href: "/channels" },
    { site: s, title: "Answered on Teams: insulation progress 72 %, finish forecast 18 Dec", titleAr: "رُدّ عبر Teams: تقدم العزل 72 %، والإنجاز المتوقع 18 ديسمبر", trigger: "TEAMS", href: "/channels" },
    { site: s, title: "Answered email: statement of account sent", titleAr: "رُدّ على البريد: أُرسل كشف الحساب", trigger: "EMAIL", href: "/channels" },
    { site: s, title: "متى ينتهي العمل؟ — answered in Arabic with the forecast", titleAr: "متى ينتهي العمل؟ — رُدّ بالعربية مع موعد الإنجاز المتوقع", trigger: "WHATSAPP", href: "/channels" },
  ][i % 4] },
  "instruction-intake": { perDay: 0.4, make: (s, i) => ({ site: s, title: `Client email logged as site instruction SI-${CODE[s].split("-")[0]}-00${30 + i} and acknowledged in 4 min`, titleAr: `سُجل بريد العميل كتعليمات موقع SI-${CODE[s].split("-")[0]}-00${30 + i} وأُكّد استلامه خلال 4 دقائق`, trigger: "EMAIL", entity: "Instruction", href: "/instructions" }) },
  "escalation": { perDay: 0.5, make: (s, i) => ({ site: s, title: i % 2 ? "Client dependency (permit) overdue 1 day — escalated to client PM on Teams" : "Unanswered client message > 2 h — escalated to RGS project manager", titleAr: i % 2 ? "متطلب على العميل (تصريح) متأخر يومًا — صُعّد إلى مدير مشروع العميل عبر Teams" : "رسالة عميل دون رد لأكثر من ساعتين — صُعّدت إلى مدير مشروع RGS", trigger: "SCHEDULE", status: "ESCALATED", href: "/dependencies" }) },
};

/** Every seeded action as (agent, index, template output). Deterministic, so the backfill can rebuild titles. */
function* seededActions() {
  for (const a of AGENTS) {
    const t = TEMPLATES[a.id];
    if (!t) continue;
    const total = Math.round(t.perDay * 14 * 3);
    for (let i = 0; i < total; i++) yield { a, i, x: t.make(SITES[(i * 7 + a.id.length) % SITES.length], i) };
  }
}

/** English → Arabic for every seeded action title (used to backfill databases seeded before titles were translated). */
export function seededTitleAr(): Map<string, string> {
  const m = new Map<string, string>();
  for (const { x } of seededActions()) if (x.titleAr) m.set(x.title, x.titleAr);
  return m;
}

export async function seedAgents(prisma: PrismaClient) {
  for (const a of AGENTS) {
    await prisma.agent.create({ data: { id: a.id, name: a.name, nameAr: a.nameAr, group: a.group, purpose: a.purpose, purposeAr: a.purposeAr, ownerId: a.ownerId, ownerName: a.ownerName, triggers: a.triggers, can: a.can, cannot: a.cannot, channels: a.channels, systems: a.systems, minutesPer: a.minutesPer, clientVisible: a.clientVisible ?? true } });
  }
  await prisma.setting.create({ data: { key: "agents.paused", value: "0" } });

  const rows: Prisma.AgentActionCreateManyInput[] = [];
  let seq = 0;
  for (const { a, i, x } of seededActions()) {
    {
      const h = ((i * 53 + a.id.length * 11 + seq++ * 7) % (14 * 24)) + 0.3 + ((i * 37 + seq * 13) % 60) / 60;
      const at = ago(h);
      const undone = i % 47 === 5;
      rows.push({
        agentId: a.id, siteId: x.site, trigger: x.trigger, title: x.title, titleAr: x.titleAr ?? "", detail: x.detail ?? "", entity: x.entity ?? "", entityRef: x.ref ?? "", href: x.href ?? "",
        status: undone ? "UNDONE" : x.status ?? "DONE", confidence: a.id === "photo-inspector" || a.id === "tag-reader" ? 0.7 + ((i * 13) % 30) / 100 : null, live: ["photo-inspector", "concierge", "client-briefing", "ncr-drafter", "instruction-intake"].includes(a.id),
        minutesSaved: a.minutesPer, at, undoUntil: h < 24 && x.entity && !['AssetTag', 'ReadBatch'].includes(x.entity) ? new Date(at.getTime() + 24 * H) : null,
        undoneAt: undone ? new Date(at.getTime() + 2 * H) : null, undoneBy: undone ? (i % 2 ? "Hesham Nabil" : "Sara Al-Ghamdi (Aramco)") : null, clientVisible: a.clientVisible ?? true,
      });
    }
  }
  await prisma.agentAction.createMany({ data: rows });

  // ---------- channel conversations (WhatsApp Business, Teams, email) ----------
  const M: Prisma.ChannelMessageCreateManyInput[] = [];
  const thread = (channel: string, thread: string, threadName: string, siteId: string, msgs: [number, string, string, "IN" | "OUT", string, string?][]) =>
    msgs.forEach(([h, fromName, fromRole, direction, text, attachment]) => M.push({ channel, thread, threadName, siteId, fromName, fromRole, direction, text, attachment, at: ago(h) }));

  thread("WHATSAPP", "wa:u-sup", "Ahmed Al-Harbi · RGS supervisor ABQ", "abq", [
    [5.2, "Ahmed Al-Harbi", "RGS", "IN", "Photo from E-301 bay, check please", "/img/photos/tag-on-cladding.jpg"],
    [5.19, "RGS Agent", "agent", "OUT", "Read tag ABQ-P3-INS-0001 (E-301A shell, hot oil 260 °C). In service, package WP-ABQ-P3-001 at 3 of 5 ITP steps. Photo attached to the tag record and filed as evidence. ✅"],
    [3.1, "Ahmed Al-Harbi", "RGS", "IN", "ABQ-P3-SC-0004 still ok for tomorrow?"],
    [3.09, "RGS Agent", "agent", "OUT", "ABQ-P3-SC-0004 (riser deck, leg B2): GREEN, inspected 06 Dec, valid to 20 Dec. Medium duty 2.0 kN/m². Permit PTW-ABQ-0412 issued. Good for tomorrow."],
  ]);
  thread("WHATSAPP", "wa:u-arc-insp", "Hassan Al-Zahrani · Aramco inspector", "abq", [
    [26, "Hassan Al-Zahrani", "client", "IN", "Send me the list of tags in HZ1 with last read time"],
    [25.98, "RGS Agent", "agent", "OUT", "ABQ-P3-HZ1 (no-electronics zone): 4 insulation tags, last sealed reads 07:28 today via the fence portal and the paper log PL-ABQ-0412. Full list with hashes: portal → Restricted-site ledger. Paper log had 1 smudged digit, auto-corrected and confirmed by A. Al-Harbi."],
  ]);
  thread("WHATSAPP", "wa:u-sdr-rep", "يوسف العتيبي · صدارة", "jub", [
    [8, "Yousef Al-Otaibi", "client", "IN", "السلام عليكم، متى يكتمل العزل في الوحدة 12؟"],
    [7.98, "RGS Agent", "agent", "OUT", "وعليكم السلام. العزل في الوحدة 12: الحزمة WP-JUB-U12-005 مكتملة بنسبة 68٪ والحزمة 006 بنسبة 41٪. التوقع للإنجاز 19 ديسمبر. يوجد تقرير عدم مطابقة واحد مفتوح (سماكة العزل على C-102) وإعادة العمل مجدولة غداً. هل تريد حجز موعد للمعاينة؟"],
    [7.5, "Yousef Al-Otaibi", "client", "IN", "نعم الخميس ٩ صباحاً"],
    [7.49, "RGS Agent", "agent", "OUT", "تم. حُجزت المعاينة يوم الخميس 9:00 صباحاً مع مهندس الجودة هشام نبيل، وأُرسلت دعوة Teams. 📅"],
  ]);
  thread("WHATSAPP", "wa:u-spm-rep", "Marco Rossi · Saipem", "dmp", [
    [30, "Marco Rossi", "client", "IN", "Found damaged fireproofing on column C-14, berth 4 — photo in the site album"],
    [29.97, "RGS Agent", "agent", "OUT", "Thanks Marco. Photo inspector found: (1) fireproofing delaminated with bare steel at the flange — MAJOR, NCR-DMP-A0001 raised, repair due in 5 days; (2) hairline cracking on the web — punch item added. QA (Hesham Nabil) is notified and will confirm the repair method today."],
  ]);
  thread("TEAMS", "teams:u-sdr-rep", "Sadara × RGS · QA channel", "jub", [
    [20, "RGS Agent", "agent", "OUT", "📋 Witness notification: WP-JUB-U12-005 step 4 (metal jacketing overlaps) ready for client witness tomorrow 09:00, C-102 platform 4. Reply ✅ to confirm or propose a time."],
    [19, "Yousef Al-Otaibi", "client", "IN", "✅ confirmed"],
    [18.98, "RGS Agent", "agent", "OUT", "Booked. Outlook invite sent to Yousef Al-Otaibi and Hesham Nabil. Gate pass for the RGS QA engineer checked — valid."],
  ]);
  thread("TEAMS", "teams:u-pm", "RGS operations", "abq", [
    [2.5, "RGS Agent", "agent", "OUT", "⚠️ Escalation: client dependency 'Hot-work permit for E-301B' is 1 day overdue (owner: Aramco operations). Impact: insulation crew idle from 13:00 (est. SAR 4,200/day). I have messaged Sara Al-Ghamdi on Teams. @Sameer Khan please call if not resolved by 14:00."],
    [2.2, "Sameer Khan", "RGS", "IN", "Calling her now"],
  ]);
  thread("EMAIL", "mail:u-arc-fin", "Abeer Al-Qahtani · Aramco finance", "abq", [
    [50, "Abeer Al-Qahtani", "client", "IN", "Subject: Statement request — Please send the latest statement of account for contract ARC-014."],
    [49.95, "RGS Agent", "agent", "OUT", "Dear Abeer, please find the statement of account for ARC-014 attached (6 invoices, SAR 1.42 M billed, SAR 0.31 M open, nothing overdue). The live version is always in the client portal under Commercial → Statement. Kind regards, RGS"],
  ]);
  thread("EMAIL", "mail:u-arc-rep", "Sara Al-Ghamdi · Aramco", "abq", [
    [150, "Sara Al-Ghamdi", "client", "IN", "Subject: Removable boxes — Please add removable insulation boxes on valves HV-118 to HV-121 for inspection access."],
    [149.93, "RGS Agent", "agent", "OUT", "Dear Sara, logged as site instruction SI-ABQ-0031 and acknowledged. It has a cost impact (4 additional removable boxes), so variation VO-ARC-014-002 has been drafted for your approval in the portal. Work can start on your go-ahead. Kind regards, RGS"],
  ]);
  await prisma.channelMessage.createMany({ data: M });
  return { actions: rows.length, messages: M.length };
}
