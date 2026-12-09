// The WhatsApp / Teams / email concierge. Deterministic intent routing on live portal data, so it works
// with no API key; with a key, open questions get a model-written answer grounded in the same facts.
import { prisma } from "./db";
import { recordAction } from "./agents";
import { actOnDetections } from "./photo-agent";
import { PHOTO_DEMOS } from "./photo-demos";
import { parseTag } from "./tags";
import { aiAvailable, askJson, obj, str } from "./ai";
import { none } from "@/lib/i18n";

export type Sender = { id: string; name: string; role: string; clientRole: string | null; orgId: string };

export async function sitesForUser(u: Sender) {
  if (u.orgId === "rgs") return (await prisma.site.findMany({ select: { id: true } })).map((s) => s.id);
  return (await prisma.site.findMany({ where: { OR: [{ contract: { clientId: u.orgId } }, { ownerId: u.orgId }] }, select: { id: true } })).map((s) => s.id);
}

const isAr = (t: string) => /[؀-ۿ]/.test(t);
const pct = (d: number, p: number) => Math.round((Math.min(d, p) / Math.max(p, 1)) * 100);
const d = (x: Date | null | undefined, ar: boolean) => (x ? x.toLocaleDateString(ar ? "ar-SA-u-nu-latn" : "en-GB", { day: "2-digit", month: "short" }) : none(ar));

export type Reply = { text: string; agentId: string; actionTitle: string; actionTitleAr: string; href?: string };
const CH_AR: Record<string, string> = { WHATSAPP: "واتساب", TEAMS: "Teams", EMAIL: "البريد", PORTAL: "البوابة" };
const chAr = (c: string) => CH_AR[c] ?? c;

export async function conciergeReply(u: Sender, text: string, channel: string, attachment?: string | null, noCloud = false): Promise<Reply> {
  const ar = isAr(text);
  const sites = await sitesForUser(u);
  const client = u.orgId !== "rgs";

  // 1) a photo → the photo inspector acts on it
  const demo = attachment ? PHOTO_DEMOS.find((p) => p.file === attachment) : undefined;
  if (demo) {
    const siteId = sites.includes(demo.site) ? demo.site : sites[0];
    const out = await actOnDetections({ siteId, detections: demo.detections, photo: demo.file, who: `${u.name} (${channel.toLowerCase()})`, userId: u.id, trigger: channel, live: false, restricted: false });
    const lines = out.map((o, i) => `(${i + 1}) ${o.detection.label}: ${o.did}`).join("\n");
    return { text: ar ? `شكراً. نتائج فحص الصورة:\n${lines}` : `Thanks. Photo inspector findings:\n${lines}`, agentId: "photo-inspector", actionTitle: `Inspected photo from ${u.name} on ${channel}`, actionTitleAr: `فُحصت صورة من ${u.name} عبر ${chAr(channel)}` };
  }

  // 2) a tag number
  const m = text.toUpperCase().match(/\b[A-Z]{3}-[A-Z0-9]{2,6}-(SC|INS|PFP|WPF)-\d{4}\b/);
  if (m) {
    const tag = await prisma.assetTag.findFirst({ where: { tagNo: parseTag(m[0], "OCR").key, siteId: { in: sites } } });
    if (!tag) return { text: ar ? `لا توجد بطاقة ${m[0]} في مشاريعك.` : `No tag ${m[0]} on your projects.`, agentId: "concierge", actionTitle: `Tag lookup ${m[0]} (not found)`, actionTitleAr: `بحث عن البطاقة ${m[0]} (غير موجودة)` };
    const sc = tag.scaffoldId ? await prisma.scaffold.findUnique({ where: { id: tag.scaffoldId }, include: { inspections: { orderBy: { signedAt: "desc" }, take: 1 } } }) : null;
    const pkg = tag.packageId ? await prisma.workPackage.findUnique({ where: { id: tag.packageId } }) : null;
    const permit = sc ? await prisma.permit.findFirst({ where: { scaffoldId: sc.id, status: "ISSUED" } }) : null;
    const body = sc
      ? ar ? `${tag.tagNo} (${tag.itemAr}): البطاقة ${sc.tagColor === "GREEN" ? "خضراء ✅" : sc.tagColor === "RED" ? "حمراء ⛔ لا تستخدم" : sc.tagColor}، آخر فحص ${d(sc.inspections[0]?.signedAt, ar)}، صالحة حتى ${d(sc.tagExpiresAt, ar)}.${permit ? ` التصريح ${permit.number} ساري.` : ""}`
        : `${tag.tagNo} (${tag.item}): tag ${sc.tagColor}${sc.tagColor === "GREEN" ? " ✅" : sc.tagColor === "RED" ? " ⛔ do not use" : ""}, last inspected ${d(sc.inspections[0]?.signedAt, ar)}, valid to ${d(sc.tagExpiresAt, ar)}. ${sc.loadClass}.${permit ? ` Permit ${permit.number} issued.` : ""}`
      : pkg ? ar ? `${tag.tagNo} (${tag.itemAr}): ضمن الحزمة ${pkg.number} بنسبة إنجاز ${pct(pkg.doneQty, pkg.plannedQty)}٪. الحالة: ${tag.status}.` : `${tag.tagNo} (${tag.item}): part of ${pkg.number}, ${pct(pkg.doneQty, pkg.plannedQty)} % complete. Tag status ${tag.status.toLowerCase()}.`
      : `${tag.tagNo}: ${tag.status}`;
    return { text: body, agentId: "concierge", actionTitle: `Answered tag status ${tag.tagNo} on ${channel}`, actionTitleAr: `رُدّ على حالة البطاقة ${tag.tagNo} عبر ${chAr(channel)}`, href: `/tags/${tag.tagNo}` };
  }

  const t = text.toLowerCase();
  // 3) a client instruction from an approver → logged as a site instruction
  if (client && ["approver", "admin"].includes(u.clientRole ?? "") && /\b(please (add|change|remove|install|extend|relocate)|instruct|we need you to)\b|يرجى|الرجاء/.test(t)) {
    const siteId = sites[0];
    const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    const n = await prisma.instruction.count({ where: { siteId } });
    const number = `SI-${site.code.split("-")[0]}-${String(n + 40).padStart(4, "0")}`;
    const cost = /add|extend|install|additional|إضافة/.test(t);
    const ins = await prisma.instruction.create({ data: { number, siteId, issuedBy: `${u.name} (via ${channel.toLowerCase()})`, title: text.slice(0, 80), body: text, service: "SCAFFOLDING", status: "ACKNOWLEDGED", costImpact: cost, ackAt: new Date(), ackBy: "Instruction-intake agent" } });
    await recordAction({ agentId: "instruction-intake", siteId, trigger: channel, title: `Logged ${number} from ${u.name} and acknowledged`, titleAr: `سُجلت ${number} من ${u.name} وأُكّد استلامها`, entity: "Instruction", entityRef: number, href: "/instructions", undo: [{ model: "instruction", id: ins.id, op: "delete" }] });
    return { text: ar ? `تم تسجيل التعليمات برقم ${number} والإقرار بها.${cost ? " لها أثر على التكلفة، وسيُعد أمر تغيير لموافقتكم." : ""}` : `Logged as site instruction ${number} and acknowledged.${cost ? " It has a cost impact, so a variation will be drafted for your approval before work starts." : ""}`, agentId: "instruction-intake", actionTitle: `Logged ${number}`, actionTitleAr: `سُجلت ${number}`, href: "/instructions" };
  }

  // 4) progress
  if (/progress|status|when|finish|complete|percent|متى|نسبة|الإنجاز|يكتمل/.test(t)) {
    const pk = await prisma.workPackage.findMany({ where: { siteId: { in: sites }, status: { not: "COMPLETED" } }, include: { site: true }, take: 4, orderBy: { number: "asc" } });
    const lines = pk.map((p) => `• ${p.number}: ${ar ? p.titleAr : p.title}: ${pct(p.doneQty, p.plannedQty)}%`).join("\n");
    return { text: ar ? `آخر تقدم في مشاريعكم:\n${lines}\nالتفاصيل الكاملة في البوابة ← التقدم.` : `Latest progress on your projects:\n${lines}\nFull detail in the portal → Progress & reports.`, agentId: "concierge", actionTitle: `Answered progress question on ${channel}`, actionTitleAr: `رُدّ على سؤال عن التقدم عبر ${chAr(channel)}`, href: "/progress" };
  }

  // 5) money
  if (/invoice|statement|payment|paid|balance|فاتورة|كشف|دفع|مستحق/.test(t)) {
    const contracts = (await prisma.site.findMany({ where: { id: { in: sites } }, select: { contractId: true } })).map((s) => s.contractId);
    const v = await prisma.valuation.findMany({ where: { contractId: { in: contracts } } });
    const billed = v.filter((x) => x.invoicedAt).reduce((a, x) => a + x.netSar, 0);
    const open = v.filter((x) => x.invoicedAt && !x.paidAt).reduce((a, x) => a + x.netSar, 0);
    const f = (n: number) => `SAR ${Math.round(n).toLocaleString("en-US")}`;
    if (u.clientRole === "owner_viewer") return { text: "Commercial figures are not shared with the asset-owner view.", agentId: "concierge", actionTitle: "Declined commercial question (owner view)", actionTitleAr: "اعتُذر عن سؤال تجاري (عرض المالك)" };
    return { text: ar ? `كشف الحساب: المفوتر ${f(billed)}، المفتوح ${f(open)}. النسخة المحدثة دائماً في البوابة ← التجاري ← كشف الحساب.` : `Statement of account: billed ${f(billed)}, open ${f(open)}. The live statement is always in the portal → Commercial → Statement.`, agentId: "payment-chaser", actionTitle: `Sent statement summary on ${channel}`, actionTitleAr: `أُرسل ملخص كشف الحساب عبر ${chAr(channel)}`, href: "/statement" };
  }

  // 6) permits
  if (/permit|ptw|تصريح/.test(t)) {
    const p = await prisma.permit.findMany({ where: { siteId: { in: sites }, status: { in: ["ISSUED", "REQUESTED", "SUSPENDED"] } }, take: 5, orderBy: { validTo: "asc" } });
    return { text: (ar ? "التصاريح الحالية:\n" : "Current permits:\n") + p.map((x) => `• ${x.number} ${x.type.replace("_", " ").toLowerCase()}: ${x.status.toLowerCase()} to ${d(x.validTo, ar)}`).join("\n"), agentId: "concierge", actionTitle: `Answered permits question on ${channel}`, actionTitleAr: `رُدّ على سؤال عن التصاريح عبر ${chAr(channel)}`, href: "/permits" };
  }

  // 7) open question → model if configured (never from a restricted terminal)
  if (aiAvailable() && !noCloud) {
    try {
      const pk = await prisma.workPackage.findMany({ where: { siteId: { in: sites } }, select: { number: true, title: true, status: true, doneQty: true, plannedQty: true }, take: 8 });
      const r = await askJson<{ reply: string }>({ system: `You are the RGS client concierge on ${channel}. Answer briefly and politely, in ${ar ? "Arabic" : "English"}, ONLY from the facts given. If unsure, say a person will follow up within 2 hours. Never promise prices or dates not in the facts.`, content: `Facts: ${JSON.stringify(pk)}\n\nMessage from ${u.name}: ${text}`, schema: obj({ reply: str }), maxTokens: 600 });
      return { text: r.reply, agentId: "concierge", actionTitle: `Answered open question on ${channel}`, actionTitleAr: `رُدّ على سؤال مفتوح عبر ${chAr(channel)}` };
    } catch { /* fall through */ }
  }
  await recordAction({ agentId: "escalation", siteId: sites[0], trigger: channel, title: `Open question from ${u.name} handed to the project manager`, titleAr: `أُحيل سؤال مفتوح من ${u.name} إلى مدير المشروع`, status: "ESCALATED", href: "/channels" });
  return { text: ar ? "شكراً لرسالتك. أستطيع الإجابة فوراً عن: رقم بطاقة، التقدم، التصاريح، الفواتير، أو أرسل صورة. سؤالك أُحيل إلى مدير المشروع وسيرد خلال ساعتين." : "Thanks. I can answer instantly about a tag number, progress, permits or invoices, or you can send a photo. I've passed your question to the project manager, who will reply within 2 hours.", agentId: "concierge", actionTitle: `Handed open question to PM`, actionTitleAr: "أُحيل سؤال مفتوح إلى مدير المشروع" };
}
