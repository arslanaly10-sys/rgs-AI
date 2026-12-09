// Demo data for asset tags and the project lifecycle (mobilisation → execution → close-out).
// All records are fictional.
import { rechainScans } from "./ledger";
import type { Prisma, PrismaClient, ServiceLine } from "@prisma/client";
import { TAG_PREFIX, demoEpc } from "./tags";

export const LIFECYCLE_TABLES = ["tagScan", "readBatch", "assetTag", "mobilisationItem", "ncr", "punchItem", "clientFeedback"] as const;

const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY);

// What each tag is physically fixed to, per package.
const ITEMS: Record<string, [string, string, string][]> = {
  "wp-abq-ins-1": [["E-301A shell, hot oil 260 °C", "غلاف المبادل E-301A", "100 mm calcium silicate + 0.8 mm Al cladding"], ["E-301B shell", "غلاف المبادل E-301B", "100 mm calcium silicate + 0.8 mm Al cladding"], ["E-301A/B channel heads (removable boxes)", "رؤوس القنوات (صناديق قابلة للفك)", "Removable insulation boxes, SS bands"], ["Line 8\"-HO-1203 inlet, 24 m", "الخط 8 بوصة HO-1203", "75 mm mineral wool + Al cladding"]],
  "wp-abq-ins-2": [["PR-3 east bay, lines 101–106", "الرف PR-3 الخطوط 101–106", "50 mm mineral wool, personnel protection"], ["PR-3 east bay, steam tracing loop ST-7", "دائرة التتبع البخاري ST-7", "Pre-formed sections + jacketing"], ["PR-3 valve boxes V-12 to V-18", "صناديق الصمامات V-12 إلى V-18", "Removable valve jackets"]],
  "wp-dmp-pfp-1": [["PR-2 columns C1–C6 (to 6 m)", "أعمدة الرف PR-2 من C1 إلى C6", "Cementitious PFP, 2 h UL1709, 38 mm"], ["PR-2 tier-1 beams grid A/1–A/6", "عوارض المستوى 1 الشبكة A/1–A/6", "Cementitious PFP, 2 h"], ["PR-2 bracing, bays 2–4", "التدعيم الأفقي الأجزاء 2–4", "Intumescent epoxy, 1.5 h"]],
  "wp-dmp-pfp-2": [["Crane rail supports CR-1 to CR-8", "دعامات سكة الرافعة CR-1 إلى CR-8", "Intumescent epoxy, 2 h"]],
  "wp-dmp-pfp-3": [["PR-2 columns C7–C12", "أعمدة الرف PR-2 من C7 إلى C12", "Cementitious PFP, 2 h"], ["PR-2 tier-2 beams grid B/1–B/6", "عوارض المستوى 2 الشبكة B/1–B/6", "Intumescent epoxy, 1.5 h"]],
  "wp-jsb-wpf-1": [["SS-5 roof bay R1 (240 m²)", "سطح المحطة SS-5 الجزء R1", "2-layer SBS bituminous membrane"], ["SS-5 roof bay R2 (210 m²)", "سطح المحطة SS-5 الجزء R2", "2-layer SBS bituminous membrane"], ["SS-5 parapets and upstands", "الجدران الحاجزة والقوائم", "Liquid PU detailing"]],
  "wp-jsb-wpf-2": [["T-14 roof walkway and platform", "ممر ومنصة سطح الخزان T-14", "PU liquid membrane + anti-slip"], ["T-14 roof nozzles N1–N6 detailing", "تفاصيل الفوهات N1–N6", "PU flashing"]],
  "wp-jsb-wpf-3": [["Cooling tower cell 3 basin", "حوض الخلية 3 لبرج التبريد", "Crystalline + PU topcoat"]],
  "wp-jub-ins-1": [["C-102 platform 4 shell, el. +32 m", "غلاف العمود C-102 منصة 4", "75 mm mineral wool + SS cladding"], ["C-102 nozzles N7–N12", "فوهات العمود N7–N12", "Removable boxes"], ["Line 6\"-P-1203 to C-102", "الخط 6 بوصة P-1203", "50 mm cellular glass, cold service"]],
  "wp-jub-ins-2": [["K-201 suction line 12\"-G-2210", "خط السحب 12 بوصة G-2210", "Acoustic insulation, 50 mm + mass-loaded vinyl"], ["K-201 discharge line 10\"-G-2215", "خط الطرد 10 بوصة G-2215", "Acoustic + thermal, 75 mm"]],
  "wp-ngh-ins-1": [["V-220 separator shell", "غلاف الفاصل V-220", "75 mm mineral wool + Al cladding"], ["V-220 heads and manway", "رؤوس الفاصل وفتحة الدخول", "Removable boxes"], ["Line 16\"-GO-4401 outlet", "خط المخرج 16 بوصة GO-4401", "50 mm mineral wool"]],
  "wp-saf-ins-1": [["Riser leg B2 splash zone, +6 to +14 m", "منطقة الرذاذ للساق B2", "Anti-corrosion wrap + 50 mm PIR + GRP"], ["Riser leg B2 clamps RC-1 to RC-4", "مشابك الرافع RC-1 إلى RC-4", "Removable GRP boxes"]],
};

export async function seedLifecycle(prisma: PrismaClient) {
  const sites = await prisma.site.findMany({ include: { zones: true } });
  const siteById = Object.fromEntries(sites.map((s) => [s.id, s]));
  const zoneFor = (siteId: string, pref?: string) => siteById[siteId].zones.find((z) => z.id === pref)?.id ?? siteById[siteId].zones.find((z) => z.level !== "GENERAL")?.id ?? null;

  // ---------- scaffold tags (one per scaffold; the scaffold's own tag number) ----------
  const scaffolds = await prisma.scaffold.findMany({ select: { id: true, tagNo: true, siteId: true, location: true, locationAr: true, system: true, heightM: true, status: true, dismantledAt: true } });
  const tags: Prisma.AssetTagCreateManyInput[] = [];
  for (const sc of scaffolds) {
    tags.push({
      id: `tag-${sc.id}`, tagNo: sc.tagNo, epc: demoEpc(sc.tagNo), service: "SCAFFOLDING", siteId: sc.siteId, zoneId: zoneFor(sc.siteId), scaffoldId: sc.id,
      item: sc.location, itemAr: sc.locationAr, detail: `${sc.system.replace("_", " ")} · ${sc.heightM} m`,
      status: sc.dismantledAt || sc.status === "DISMANTLED" ? "REMOVED" : "ACTIVE", installedAt: days(-60),
    });
  }

  // ---------- insulation / fireproofing / waterproofing tags ----------
  const pkgs = await prisma.workPackage.findMany({ orderBy: { id: "asc" } });
  const counters: Record<string, number> = {};
  for (const p of pkgs) {
    const items = ITEMS[p.id] ?? [[p.location, p.location, p.system]];
    for (const [i, [item, itemAr, detail]] of items.entries()) {
      const key = `${siteById[p.siteId].code}-${TAG_PREFIX[p.service]}`;
      counters[key] = (counters[key] ?? 0) + 1;
      const tagNo = `${key}-${String(counters[key]).padStart(4, "0")}`;
      const status = p.status === "HANDED_OVER" ? "ACCEPTED" : p.status === "QA_HOLD" && i === 0 ? "QA_HOLD" : "ACTIVE";
      const zonePref = p.id === "wp-abq-ins-1" ? "z-abq-e301" : p.id === "wp-ngh-ins-1" ? "z-ngh-v220" : p.id === "wp-saf-ins-1" ? "z-saf-deck" : undefined;
      tags.push({ id: `tag-${p.id}-${i + 1}`, tagNo, epc: demoEpc(tagNo), service: p.service, siteId: p.siteId, zoneId: zoneFor(p.siteId, zonePref), packageId: p.id, item, itemAr, detail, status, installedAt: p.startDate });
    }
  }
  await prisma.assetTag.createMany({ data: tags });

  // a lost scaffold tag (reported, now blocked)
  const lost = tags.find((t) => t.service === "SCAFFOLDING" && t.siteId === "ngh" && t.status === "ACTIVE");
  if (lost) await prisma.assetTag.update({ where: { id: lost.id }, data: { status: "LOST" } });

  // ---------- scan history ----------
  const scans: Prisma.TagScanCreateManyInput[] = [];
  const methods = ["RFID", "RFID", "RFID", "BARCODE", "QR", "NFC", "OCR"];
  const who = [["u-insp", "Ramesh Kumar", "TAB-ABQ-01", "RESTRICTED"], ["u-sup", "Ahmed Al-Harbi", "TAB-ABQ-01", "RESTRICTED"], ["u-arc-insp", "Hassan Al-Zahrani", "TERM-ABQ-01", "RESTRICTED"]] as const;
  let k = 0;
  for (const t of tags.filter((x) => x.status !== "REMOVED").slice(0, 140)) {
    const n = 1 + (k % 3);
    for (let j = 0; j < n; j++) {
      const m = methods[(k + j) % methods.length];
      const w = who[(k + j) % who.length];
      const purpose = t.service === "SCAFFOLDING" ? (j === 0 ? "INSPECTION" : "LOOKUP") : j === 0 ? "PROGRESS" : "LOOKUP";
      scans.push({ tagId: t.id, raw: m === "RFID" ? t.epc : m === "QR" ? `rgs-portal://t/${t.tagNo}` : t.tagNo, method: m, userId: w[0], userName: w[1], deviceId: w[2], tier: w[3], purpose, result: "FOUND", at: new Date(Date.now() - ((k * 7 + j * 31) % (6 * 24)) * 3600000) });
    }
    k++;
  }
  scans.push({ tagId: null, raw: "E28011700000020A9F3C11B0", method: "RFID", userId: "u-insp", userName: "Ramesh Kumar", deviceId: "TAB-ABQ-01", tier: "RESTRICTED", purpose: "LOOKUP", result: "UNKNOWN", note: "Unregistered EPC — tag from another contractor?", at: days(-0.3) });
  scans.push({ tagId: null, raw: "rgs-portal://t/ABQ-P3-SC-0003", method: "QR", userId: "u-sup", userName: "Ahmed Al-Harbi", deviceId: "TERM-ABQ-01", tier: "RESTRICTED", purpose: "LOOKUP", result: "BLOCKED", note: "Camera read attempted on restricted terminal", at: days(-1.2) });
  if (lost) scans.push({ tagId: lost.id, raw: lost.epc, method: "RFID", userId: "u-sup", userName: "Ahmed Al-Harbi", deviceId: "TAB-ABQ-01", tier: "RESTRICTED", purpose: "LOOKUP", result: "BLOCKED", note: "Tag reported lost — replacement tag required", at: days(-0.15) });
  // ---------- reads from no-electronics zones: portal, docked Ex reader, paper log, visual ----------
  const offline = [
    { id: "rb-abq-portal-1", site: "abq", zone: "z-abq-e301", source: "GATE_PORTAL", device: "PORTAL-ABQ-HZ1", ref: "PORTAL-ABQ-HZ1 · exit lane 2", by: "Fixed reader (no operator)", h: 3, note: "Crew exit — 6 tagged items passed the portal antenna" },
    { id: "rb-abq-ex-1", site: "abq", zone: "z-abq-e301", source: "EX_READER", device: "EXR-ABQ-02", ref: "EXR-ABQ-02 (ATEX Zone 1, no camera, no radio)", by: "Ramesh Kumar", h: 7, note: "Reader used under hot-work permit PTW-ABQ-0412, docked at the gate cabin and synced" },
    { id: "rb-abq-paper-1", site: "abq", zone: "z-abq-e301", source: "PAPER_LOG", device: null, ref: "Paper tag log sheet PL-ABQ-0412", by: "Tag-reader agent (OCR) · checked by Ahmed Al-Harbi", h: 26, note: "Sheet photographed at the gate cabin; agent read 7 numbers, 1 smudged digit auto-corrected and confirmed", uncertain: 1 },
    { id: "rb-jub-paper-1", site: "jub", zone: "z-jub-u12", source: "PAPER_LOG", device: null, ref: "Paper tag log sheet PL-JUB-0087", by: "Tag-reader agent (OCR)", h: 5, note: "1 number unreadable — waiting for supervisor to confirm", uncertain: 1, review: true },
    { id: "rb-jub-visual-1", site: "jub", zone: "z-jub-u12", source: "VISUAL", device: null, ref: "Permit holder exit declaration", by: "Saleh Al-Ghamdi", h: 9, note: "All scaffold tags in Unit 12 seen GREEN on walk-down; recorded at gate on exit" },
    { id: "rb-jub-portal-1", site: "jub", zone: "z-jub-u12", source: "GATE_PORTAL", device: "PORTAL-JUB-U12", ref: "PORTAL-JUB-U12 · material gate", by: "Fixed reader (no operator)", h: 1.5, note: "Insulation & scaffold material in/out" },
  ];
  for (const b of offline) {
    const pool = tags.filter((t) => t.siteId === b.site && t.status !== "REMOVED");
    const n = Math.min(pool.length, b.source === "PAPER_LOG" ? 7 : b.source === "VISUAL" ? 5 : 6);
    const at = days(-b.h / 24);
    await prisma.readBatch.create({ data: { id: b.id, siteId: b.site, zoneId: b.zone, source: b.source, deviceId: b.device, ref: b.ref, by: b.by, startedAt: new Date(at.getTime() - 3 * 3600000), syncedAt: at, count: n, uncertain: b.uncertain ?? 0, status: b.review ? "NEEDS_REVIEW" : "SYNCED", note: b.note, agent: b.source === "PAPER_LOG" } });
    pool.slice(0, n).forEach((t, i) => scans.push({ tagId: t.id, raw: b.source === "PAPER_LOG" ? t.tagNo : b.source === "VISUAL" ? `${t.tagNo} seen` : t.epc, method: b.source, userName: b.by, deviceId: b.device, tier: "RESTRICTED", purpose: b.source === "VISUAL" ? "INSPECTION" : "AUDIT", result: "FOUND", zoneId: b.zone, batchId: b.id, syncedAt: at, note: b.review && i === n - 1 ? "Uncertain read: digit 3 or 8 — confirm" : "", at: new Date(at.getTime() - (n - i) * 600000) }));
  }
  await prisma.tagScan.createMany({ data: scans });
  await rechainScans(prisma);
  const last = new Map<string, Date>();
  for (const s of scans) if (s.tagId && s.at && (!last.get(s.tagId) || last.get(s.tagId)! < (s.at as Date))) last.set(s.tagId, s.at as Date);
  for (const [id, at] of last) await prisma.assetTag.update({ where: { id }, data: { lastScanAt: at } });

  // ---------- mobilisation → close-out checklist per site ----------
  const CHECK: [string, string, string, string, string][] = [
    // phase, code, title, titleAr, owner
    ["PRE_MOB", "PO", "Contract / PO and work order received", "استلام العقد / أمر الشراء وأمر العمل", "CLIENT"],
    ["PRE_MOB", "KOM", "Kick-off meeting held, contacts and escalation matrix agreed", "اجتماع الانطلاق ومصفوفة التصعيد", "JOINT"],
    ["PRE_MOB", "HSEP", "Project HSE plan approved by client", "اعتماد خطة السلامة من العميل", "JOINT"],
    ["PRE_MOB", "MS", "Method statements & risk assessments approved", "اعتماد بيانات الطريقة وتقييم المخاطر", "JOINT"],
    ["PRE_MOB", "ITP", "Quality plan and ITPs approved (hold / witness points)", "اعتماد خطة الجودة ونقاط الفحص", "JOINT"],
    ["PRE_MOB", "MAT", "Material submittals approved (data sheets, MTCs, fire ratings)", "اعتماد المواد (نشرات، شهادات، تصنيف الحريق)", "JOINT"],
    ["PRE_MOB", "INS", "Insurance: CAR / third-party liability / GOSI certificates", "التأمين: جميع الأخطار / الطرف الثالث / التأمينات", "RGS"],
    ["PRE_MOB", "GP", "Gate passes & ID badges issued for the crew", "إصدار تصاريح البوابة والبطاقات للطاقم", "CLIENT"],
    ["PRE_MOB", "IND", "Site induction & H2S training completed", "التعريف بالموقع وتدريب H2S", "JOINT"],
    ["PRE_MOB", "MED", "Medicals & certificates verified (matrix green)", "التحقق من الفحوص والشهادات", "RGS"],
    ["PRE_MOB", "ERP", "Emergency response & rescue plan (work at height) approved", "اعتماد خطة الطوارئ والإنقاذ من المرتفعات", "JOINT"],
    ["MOBILISE", "LAY", "Laydown area & site office handed over", "تسليم ساحة التخزين ومكتب الموقع", "CLIENT"],
    ["MOBILISE", "TPI", "Equipment third-party inspection certificates (cranes, MEWPs, hoists)", "شهادات فحص المعدات من طرف ثالث", "RGS"],
    ["MOBILISE", "TAG", "Asset tags printed & RFID readers registered", "طباعة بطاقات الأصول وتسجيل القارئات", "RGS"],
    ["MOBILISE", "CREW", "Crew deployed & first toolbox talk", "نشر الطاقم وأول اجتماع سلامة", "RGS"],
    ["EXECUTE", "WPM", "Weekly progress meeting & 3-week look-ahead", "اجتماع التقدم الأسبوعي والخطة لثلاثة أسابيع", "JOINT"],
    ["EXECUTE", "VAL", "Monthly valuation certified", "اعتماد المستخلص الشهري", "CLIENT"],
    ["EXECUTE", "INSP", "7-day scaffold inspections up to date", "فحوصات السقالات كل 7 أيام محدثة", "RGS"],
    ["CLOSE_OUT", "PUNA", "Punch list category A cleared", "إغلاق قائمة الملاحظات فئة A", "RGS"],
    ["CLOSE_OUT", "DOS", "Handover dossier: ITPs, test records, as-built, MTCs, warranties", "ملف التسليم: الفحوص والسجلات والرسومات والضمانات", "RGS"],
    ["CLOSE_OUT", "ACC", "Client acceptance certificate signed", "توقيع شهادة استلام العميل", "CLIENT"],
    ["CLOSE_OUT", "FA", "Final account agreed (all VOs closed)", "الاتفاق على الحساب الختامي", "JOINT"],
    ["DEMOB", "DIS", "Scaffolds dismantled, tags retired, materials returned", "فك السقالات وإيقاف البطاقات وإرجاع المواد", "RGS"],
    ["DEMOB", "GPR", "Gate passes and badges returned / cancelled", "إعادة / إلغاء التصاريح والبطاقات", "JOINT"],
    ["DEMOB", "RET", "Retention released after defects liability period", "الإفراج عن المحتجزات بعد فترة الضمان", "CLIENT"],
    ["DEMOB", "LL", "Lessons learned & client feedback captured", "الدروس المستفادة وتقييم العميل", "JOINT"],
  ];
  // how far each site has progressed through the list
  const reach: Record<string, number> = { abq: 18, saf: 17, ngh: 16, jub: 13, jsb: 19, dmp: 15 };
  const items: Prisma.MobilisationItemCreateManyInput[] = [];
  for (const s of sites) {
    const r = reach[s.id] ?? 15;
    CHECK.forEach(([phase, code, title, titleAr, owner], i) => {
      let status = i < r ? "DONE" : i < r + 2 ? "IN_PROGRESS" : "OPEN";
      let evidence = status === "DONE" ? `${code}-${s.code}-rev0.pdf` : "";
      if (s.id === "jub" && code === "GP") { status = "BLOCKED"; evidence = "3 gate passes pending with client security (since 4 days)"; }
      if (s.id === "saf" && code === "MED") { status = "IN_PROGRESS"; evidence = "1 BOSIET expired — refresher booked"; }
      if (s.id === "jsb" && code === "PUNA") { status = "IN_PROGRESS"; evidence = "2 of 5 cat-A items open"; }
      if (["EXECUTE"].includes(phase) && i < r) status = "DONE";
      items.push({ siteId: s.id, phase, code, title, titleAr, owner, status, sort: i, dueAt: days(i * 3 - 30), doneAt: status === "DONE" ? days(i * 3 - 32) : null, evidence });
    });
  }
  await prisma.mobilisationItem.createMany({ data: items });

  // ---------- NCRs ----------
  const ncr = (number: string, siteId: string, service: ServiceLine, raisedBy: string, raisedName: string, title: string, description: string, severity: string, status: string, ref: string, raised: number, due: number, extra: { rootCause?: string; correction?: string; costSar?: number; closed?: number } = {}) => ({
    number, siteId, service, raisedBy, raisedName, title, description, severity, status, ref, raisedAt: days(raised), dueAt: days(due), rootCause: extra.rootCause ?? "", correction: extra.correction ?? "", costSar: extra.costSar ?? 0, closedAt: extra.closed !== undefined ? days(extra.closed) : null,
  });
  await prisma.ncr.createMany({
    data: [
      ncr("NCR-JUB-0007", "jub", "INSULATION", "CLIENT", "Sadara QA inspector", "Insulation thickness below spec on C-102", "Pin gauge readings 61–66 mm against 75 mm specified on platform 4 shell, 3 of 8 points.", "MAJOR", "CORRECTIVE", "JUB-U12-INS-0001", -3, 4, { rootCause: "Wrong slab thickness issued from store (50+15 mm instead of 75 mm).", correction: "Strip and re-insulate affected area; store issue check added to ITP step 2." , costSar: 8400 }),
      ncr("NCR-JSB-0003", "jsb", "WATERPROOFING", "RGS", "RGS QA/QC", "Flood test failed at SS-5 roof drain", "Water ingress at drain D-3 after 24 h flood test.", "MAJOR", "VERIFY", "JUB-UB5-WPF-0001", -6, 1, { rootCause: "Drain clamping ring not torqued; membrane lap below ring.", correction: "Membrane re-lapped, clamping ring re-fitted; retest scheduled.", costSar: 2100 }),
      ncr("NCR-DMP-0002", "dmp", "FIREPROOFING", "THIRD_PARTY", "TPI inspector", "PFP DFT readings low on 2 columns", "Dry film thickness below 38 mm on C3 and C4 flange tips.", "MINOR", "CLOSED", "DMP-B4-PFP-0001", -20, -10, { rootCause: "Spray pass missed flange tips.", correction: "Additional coat applied, re-measured OK.", costSar: 1300, closed: -9 }),
      ncr("NCR-ABQ-0011", "abq", "SCAFFOLDING", "CLIENT", "Aramco inspector", "Missing toe board on ABQ-P3 scaffold", "Toe board missing on working platform lift 3.", "MINOR", "CLOSED", "ABQ-P3-SC-0004", -12, -10, { rootCause: "Removed by another trade for access.", correction: "Re-fitted, scaffold re-inspected and tag re-signed.", closed: -11 }),
      ncr("NCR-NGH-0004", "ngh", "INSULATION", "RGS", "RGS QA/QC", "Cladding overlaps facing upward on V-220", "Lap orientation allows water ingress (CUI risk).", "MINOR", "ROOT_CAUSE", "NGH-GOSP2-INS-0001", -2, 5),
      ncr("NCR-SAF-0002", "saf", "SCAFFOLDING", "CLIENT", "Aramco offshore HSE", "Scaffold inspection overdue on platform deck", "Two scaffolds past 7-day inspection during wind stand-down.", "MAJOR", "OPEN", "SAF-OP7-SC-0003", -1, 2),
    ],
  });

  // ---------- punch list ----------
  await prisma.punchItem.createMany({
    data: [
      { siteId: "jsb", packageId: "wp-jsb-wpf-2", service: "WATERPROOFING", ref: "JUB-UB5-WPF-0004", text: "Seal termination bar at north parapet", category: "A", status: "OPEN", raisedBy: "SABIC engineer" },
      { siteId: "jsb", packageId: "wp-jsb-wpf-2", service: "WATERPROOFING", ref: "JUB-UB5-WPF-0004", text: "Anti-slip topcoat missing 2 m² near hatch", category: "A", status: "DONE", raisedBy: "SABIC engineer", doneAt: days(-1) },
      { siteId: "jsb", packageId: "wp-jsb-wpf-2", service: "WATERPROOFING", ref: "JUB-UB5-WPF-0005", text: "Nozzle N4 flashing — trim excess PU", category: "A", status: "OPEN", raisedBy: "SABIC engineer" },
      { siteId: "jsb", packageId: "wp-jsb-wpf-2", service: "WATERPROOFING", ref: "JUB-UB5-WPF-0005", text: "Clean overspray from handrail", category: "B", status: "OPEN", raisedBy: "RGS supervisor" },
      { siteId: "jsb", packageId: "wp-jsb-wpf-2", service: "WATERPROOFING", ref: "", text: "Submit 10-year membrane warranty certificate", category: "A", status: "VERIFIED", raisedBy: "SABIC engineer", doneAt: days(-2) },
      { siteId: "abq", packageId: "wp-abq-ins-2", service: "INSULATION", ref: "ABQ-P3-INS-0007", text: "Valve box V-15 band missing", category: "A", status: "OPEN", raisedBy: "Aramco inspector" },
      { siteId: "abq", packageId: "wp-abq-ins-2", service: "INSULATION", ref: "ABQ-P3-INS-0005", text: "Seal cladding penetration at support S-22", category: "A", status: "DONE", raisedBy: "Aramco inspector", doneAt: days(-1) },
      { siteId: "dmp", packageId: "wp-dmp-pfp-1", service: "FIREPROOFING", ref: "DMP-B4-PFP-0002", text: "Touch-up topcoat on beam A/3 after clash", category: "B", status: "OPEN", raisedBy: "Saipem QC" },
    ],
  });

  // ---------- monthly client feedback ----------
  const fb: Prisma.ClientFeedbackCreateManyInput[] = [];
  const base: Record<string, number[]> = { abq: [4, 4, 4, 5], saf: [4, 3, 3, 4], ngh: [5, 4, 4, 4], jub: [4, 3, 3, 3], jsb: [4, 4, 4, 4], dmp: [4, 4, 3, 4] };
  for (const s of sites) {
    for (let m = 4; m >= 1; m--) {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - m);
      const b = base[s.id] ?? [4, 4, 4, 4];
      const wob = (m + s.id.length) % 2;
      fb.push({ siteId: s.id, period: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, safety: Math.min(5, b[0] + (m === 1 ? 0 : wob ? 0 : -1) + (m === 1 ? 0 : 0)), quality: b[1], schedule: Math.max(1, b[2] - (m === 2 && s.id === "jub" ? 1 : 0)), comms: b[3], nps: s.id === "jub" ? 6 + (4 - m) % 2 : 8 + (m % 2), comment: s.id === "jub" && m === 1 ? "Thickness NCR handled well but we need earlier warning of material issues." : s.id === "saf" && m === 2 ? "Wind stand-downs were communicated quickly." : "", byName: "Client site representative", at: new Date(d.getFullYear(), d.getMonth() + 1, 3) });
    }
  }
  await prisma.clientFeedback.createMany({ data: fb });
}

export const CLIENT_TABLES = ["commitment", "instruction", "docRecord", "equipment", "taMilestone"] as const;

/** New clients (asset owner, developer), contact directory, and the client-workspace registers. Runs BEFORE seedExtra/seedLifecycle tags. */
export async function seedClients(prisma: PrismaClient, hashPin: (p: string) => string) {
  // ---- organisations: an asset owner (RGS works for its EPC contractor) and a non-oil developer ----
  await prisma.organization.createMany({
    data: [
      { id: "ports", name: "Eastern Ports Authority (sample)", nameAr: "هيئة الموانئ الشرقية (عينة)", type: "CLIENT", ssoDomain: "ports.example" },
      { id: "dev", name: "Khobar Waterfront Developments (sample)", nameAr: "تطوير واجهة الخبر البحرية (عينة)", type: "CLIENT", ssoDomain: "kwd.example" },
    ],
  });
  await prisma.site.update({ where: { id: "dmp" }, data: { ownerId: "ports" } });
  await prisma.contract.create({ data: { id: "c-dev", code: "KWD-TWR-2026-02", title: "Corniche Tower 1 — roof & podium waterproofing, facade access", titleAr: "برج الكورنيش 1 — عزل مائي للسطح والمنصة وسقالات الواجهة", clientId: "dev", valueSar: 3_650_000, retentionPct: 10, paymentTermsDays: 45, startDate: days(-70), endDate: days(160), services: ["SCAFFOLDING", "WATERPROOFING"] } });
  await prisma.site.create({ data: { id: "khb", code: "KHB-T1", name: "Corniche Tower 1, Al Khobar", nameAr: "برج الكورنيش 1، الخبر", area: "Al Khobar", contractId: "c-dev", requiredCerts: ["WORK_AT_HEIGHT"], phase: "EXECUTE" } });
  const coords: Record<string, [number, number, string]> = { abq: [25.937, 49.67, "EXECUTE"], saf: [27.97, 48.76, "EXECUTE"], ngh: [25.65, 49.35, "EXECUTE"], jub: [27.02, 49.58, "EXECUTE"], jsb: [26.99, 49.63, "CLOSE_OUT"], dmp: [26.5, 50.2, "EXECUTE"], khb: [26.29, 50.22, "EXECUTE"] };
  for (const [id, [lat, lng, phase]] of Object.entries(coords)) await prisma.site.update({ where: { id }, data: { lat, lng, phase } });
  await prisma.rateLine.createMany({
    data: [
      { id: "r-dev-1", contractId: "c-dev", service: "WATERPROOFING", code: "WPF-PU-ROOF", description: "PU liquid membrane, roof, incl. primer & topcoat", descriptionAr: "غشاء بولي يوريثان سائل للسطح", unit: "m2", rateSar: 118 },
      { id: "r-dev-2", contractId: "c-dev", service: "WATERPROOFING", code: "WPF-PODIUM", description: "Podium deck hot-applied membrane + protection board", descriptionAr: "غشاء ساخن لسطح المنصة مع لوح حماية", unit: "m2", rateSar: 164 },
      { id: "r-dev-3", contractId: "c-dev", service: "SCAFFOLDING", code: "SCF-FACADE", description: "Facade access scaffold, erect + dismantle", descriptionAr: "سقالة الواجهة تركيب وفك", unit: "m3", rateSar: 21 },
      { id: "r-dev-4", contractId: "c-dev", service: "SCAFFOLDING", code: "SCF-HIRE", description: "Scaffold hire", descriptionAr: "إيجار السقالات", unit: "m3-week", rateSar: 3.1 },
    ],
  });
  const sc = (k: number, location: string, locationAr: string, h: number, v: number, color: "GREEN" | "YELLOW") => ({
    id: `khb-t1-sc-000${k}`, tagNo: `KHB-T1-SC-000${k}`, siteId: "khb", type: "BASE_SUPPORTED", system: "RESABLOK", location, locationAr, heightM: h, volumeM3: v, loadClass: "Class 3 (2.0 kN/m²)",
    status: "ACTIVE" as const, tagColor: color, tagIssuedAt: days(-3), tagExpiresAt: days(4), designApproved: true, inUse: true, erectedAt: days(-40), workOrderNo: `WO-KWD-${100 + k}`,
  });
  await prisma.scaffold.createMany({ data: [sc(1, "North facade, levels 1–6", "الواجهة الشمالية، الطوابق 1–6", 22, 610, "GREEN"), sc(2, "Podium east edge", "الحافة الشرقية للمنصة", 8, 140, "GREEN"), sc(3, "Roof parapet, plant area", "جدار السطح، منطقة المعدات", 4, 60, "YELLOW")] });
  await prisma.workPackage.createMany({
    data: [
      { id: "wp-khb-wpf-1", number: "WP-KHB-WPF-01", siteId: "khb", contractId: "c-dev", service: "WATERPROOFING", title: "Tower roof PU membrane", titleAr: "غشاء بولي يوريثان لسطح البرج", location: "Roof level 32", system: "PU liquid membrane 2 mm", spec: { thicknessMm: 2, floodTestH: 48, warrantyYears: 10 }, unit: "m2", plannedQty: 1450, doneQty: 980, rateCode: "WPF-PU-ROOF", status: "IN_PROGRESS", startDate: days(-30), dueDate: days(20) },
      { id: "wp-khb-wpf-2", number: "WP-KHB-WPF-02", siteId: "khb", contractId: "c-dev", service: "WATERPROOFING", title: "Podium deck hot-applied membrane", titleAr: "غشاء ساخن لسطح المنصة", location: "Podium level 3", system: "Hot rubberised bitumen 6 mm + protection board", spec: { thicknessMm: 6, floodTestH: 72, warrantyYears: 15 }, unit: "m2", plannedQty: 3200, doneQty: 640, rateCode: "WPF-PODIUM", status: "IN_PROGRESS", startDate: days(-12), dueDate: days(55) },
    ],
  });

  // ---- users: full contact directory on both sides (fictional names and numbers) ----
  const phone = (n: number) => `+966 5${(n % 9) + 1} ${String(100 + (n * 37) % 900)} ${String(1000 + (n * 7919) % 9000)}`;
  const pin = hashPin("1234");
  const U = (id: string, name: string, nameAr: string, role: string, orgId: string, badgeId: string, title: string, escalation: number, extra: object = {}) => ({ id, name, nameAr, role, orgId, badgeId, pin, title, email: `${id}@demo.local`, escalation, ...extra });
  await prisma.user.createMany({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: [
      U("u-gm", "Fahad Al-Rashid", "فهد الراشد", "RGS_MANAGER", "rgs", "RGS-0100", "General Manager", 3),
      U("u-pm", "Sameer Khan", "سمير خان", "RGS_MANAGER", "rgs", "RGS-1002", "Project Manager — Aramco & Sadara", 1),
      U("u-qa", "Hesham Nabil", "هشام نبيل", "INSPECTOR", "rgs", "RGS-2003", "QA/QC Manager", 2),
      U("u-hse", "Nasser Al-Qahtani", "ناصر القحطاني", "SUPERVISOR", "rgs", "RGS-2004", "HSE Manager", 2),
      U("u-qs", "Tariq Mahmood", "طارق محمود", "RGS_MANAGER", "rgs", "RGS-1003", "Commercial Manager / QS", 2),
      U("u-dc", "Mariam Al-Shehri", "مريم الشهري", "SUPERVISOR", "rgs", "RGS-2005", "Document Controller", 1),
      U("u-own-rep", "Abdulaziz Al-Faraj", "عبدالعزيز الفرج", "CLIENT_REP", "ports", "PRT-9301", "Asset owner engineer (view only)", 1, { clientRole: "owner_viewer" }),
      U("u-dev-adm", "Faris Al-Ghamdi", "فارس الغامدي", "CLIENT_ADMIN", "dev", "KWD-9401", "Client project manager", 1, { clientRole: "admin" }),
      U("u-dev-hse", "Dana Khalil", "دانة خليل", "CLIENT_REP", "dev", "KWD-9402", "Client HSE / QA", 2, { clientRole: "approver" }),
      U("u-arc-fin", "Abeer Al-Qahtani", "عبير القحطاني", "CLIENT_REP", "aramco", "ARC-9004", "Contracts & finance (invoices)", 2, { clientRole: "finance" }),
      U("u-arc-exec", "Waleed Al-Shammari", "وليد الشمري", "CLIENT_REP", "aramco", "ARC-9005", "Executive sponsor (view only)", 3, { clientRole: "viewer" }),
    ] as any,
  });
  const all = await prisma.user.findMany({ orderBy: { id: "asc" } });
  const esc: Record<string, number> = { "u-admin": 2, "u-mgr": 2, "u-insp": 1, "u-sup": 1, "u-hr": 2, "u-store": 1, "u-arc-admin": 2, "u-arc-rep": 1, "u-arc-insp": 1, "u-sdr-rep": 1, "u-spm-rep": 1 };
  for (const [i, u] of all.entries()) await prisma.user.update({ where: { id: u.id }, data: { phone: phone(i + 3), ...(esc[u.id] ? { escalation: esc[u.id] } : {}) } });

  // ---- commitments (RGS → client) and dependencies (client → RGS) ----
  const C = (siteId: string, kind: string, title: string, owner: string, party: string, due: number, status: string, impact = "", ref = "") => ({ siteId, kind, title, owner, party, dueAt: days(due), status, impact, ref, doneAt: status === "DONE" ? days(due - 1) : null });
  await prisma.commitment.createMany({
    data: [
      C("abq", "COMMITMENT", "Re-insulate E-301A after hydrotest", "Sameer Khan", "RGS", 3, "OPEN", "Unit 3 restart on day 6", "ABQ-P3-INS-0001"),
      C("abq", "COMMITMENT", "Weekly scaffold register to Aramco LP", "Ramesh Kumar", "RGS", -1, "DONE"),
      C("abq", "DEPENDENCY", "Isolation certificate for E-301B (operations)", "Aramco operations", "CLIENT", 1, "AT_RISK", "Insulation crew of 8 idle from day 2", "PTW-ABQ"),
      C("abq", "DEPENDENCY", "Gas test cover for night shift", "Aramco gas tester", "CLIENT", 0, "OPEN", "Night shift cannot start"),
      C("saf", "COMMITMENT", "Re-inspect deck scaffolds after wind stand-down", "Ramesh Kumar", "RGS", 0, "AT_RISK", "Scaffolds unusable until re-tagged", "SAF-OP7"),
      C("saf", "DEPENDENCY", "Crew boat slot for 6 BOSIET-valid workers", "Aramco marine", "CLIENT", 2, "OPEN", "Offshore crew change slips"),
      C("jub", "COMMITMENT", "Strip and re-insulate C-102 non-conforming area", "Hesham Nabil", "RGS", 4, "OPEN", "NCR-JUB-0007 closure", "JUB-U12-INS-0001"),
      C("jub", "DEPENDENCY", "3 pending gate passes (Sadara security)", "Sadara security", "CLIENT", -2, "MISSED", "3 insulators held at gate, 24 man-hours lost/day"),
      C("jub", "DEPENDENCY", "Turnaround scaffold scope freeze", "Yousef Al-Otaibi", "CLIENT", 5, "OPEN", "Late scope = premium crew rates"),
      C("jsb", "COMMITMENT", "Close punch cat-A and submit dossier", "Mariam Al-Shehri", "RGS", 3, "OPEN", "Handover and retention release"),
      C("jsb", "DEPENDENCY", "Witness of SS-5 roof flood re-test", "SABIC QA", "CLIENT", 1, "OPEN", "QA hold stays on"),
      C("dmp", "COMMITMENT", "PFP on PR-2 columns C7–C12", "Sameer Khan", "RGS", 12, "OPEN", "", "WP-DMP-PFP-03"),
      C("dmp", "DEPENDENCY", "Crane rail steel released by EPC", "Saipem construction", "CLIENT", 6, "AT_RISK", "WP-DMP-PFP-02 cannot start"),
      C("khb", "COMMITMENT", "Roof flood test 48 h and report", "Hesham Nabil", "RGS", 8, "OPEN", "", "WP-KHB-WPF-01"),
      C("khb", "DEPENDENCY", "Podium MEP penetrations sealed by MEP contractor", "MEP contractor", "THIRD_PARTY", 4, "AT_RISK", "Membrane cannot be laid around 42 sleeves"),
    ],
  });

  // ---- a package already handed over, so the handover page shows the end state ----
  await prisma.workPackage.create({
    data: {
      id: "wp-ngh-ins-0", number: "WP-NGH-GOSP2-001", siteId: "ngh", contractId: "c-arc", service: "INSULATION",
      title: "Hot insulation — crude heater H-101 outlet lines", titleAr: "عزل ساخن — خطوط مخرج السخان H-101", location: "GOSP-2 heater area", system: "Mineral wool 100 mm + aluminium jacket",
      spec: { material: "Mineral wool", thicknessMm: 100, jacket: "Aluminium 0.8 mm" }, unit: "m²", plannedQty: 210, doneQty: 210, rateCode: "INS-HOT", status: "HANDED_OVER",
      startDate: days(-62), dueDate: days(-20), photo: "/img/svc-insulation.jpg", handedOverAt: days(-18), handedOverBy: "Sara Al-Ghamdi (Saudi Aramco)",
      tests: { create: [
        { seq: 1, kind: "SURFACE_PREP", name: "Surface clean & dry", nameAr: "نظافة وجفاف السطح", criteria: "No rust, oil or moisture", value: "OK", result: "PASS", at: days(-55) },
        { seq: 2, kind: "VISUAL", name: "Thickness check (pin gauge)", nameAr: "فحص السماكة", criteria: "≥ 100 mm", value: "102 mm avg", result: "PASS", holdPoint: true, clientWitness: true, witnessedBy: "Hassan Al-Zahrani (Saudi Aramco)", at: days(-30) },
        { seq: 3, kind: "JACKET_SEAL", name: "Jacket laps & sealing", nameAr: "تراكب وإحكام الغلاف", criteria: "Laps shed water, sealed", value: "OK", result: "PASS", clientWitness: true, witnessedBy: "Hassan Al-Zahrani (Saudi Aramco)", at: days(-24) },
        { seq: 4, kind: "THERMOGRAPHY", name: "Thermographic survey at operating temp", nameAr: "مسح حراري", criteria: "Skin ≤ 60 °C", value: "48 °C max", result: "PASS", at: days(-21) },
      ] },
    },
  });

  // ---- history: commitments kept (and a few kept late) over the past months, so on-time rates mean something ----
  const kept: [string, string, string, string, number, number][] = [
    // site, title, owner, kind, due (days), doneOffset (days after due; negative = early)
    ["abq", "Scaffold design for E-301 bay submitted", "Sameer Khan", "COMMITMENT", -60, -2], ["abq", "Crew of 24 mobilised with H2S cards", "Ahmed Al-Harbi", "COMMITMENT", -55, 0],
    ["abq", "Asset tags printed and readers registered", "Mariam Al-Shehri", "COMMITMENT", -50, -1], ["abq", "ITP for hot insulation issued", "Hesham Nabil", "COMMITMENT", -45, 1],
    ["abq", "October valuation submitted with measured quantities", "Tariq Mahmood", "COMMITMENT", -38, 0], ["abq", "Laydown area handed over", "Aramco operations", "DEPENDENCY", -58, 2],
    ["ngh", "Separator V-220 access scaffold erected", "Ahmed Al-Harbi", "COMMITMENT", -30, -1], ["ngh", "Inspection of 18 scaffolds after sandstorm", "Ramesh Kumar", "COMMITMENT", -21, 0],
    ["ngh", "Isolation of V-220 for insulation strip-out", "Aramco operations", "DEPENDENCY", -25, 0], ["saf", "BOSIET certificates verified for crew change", "Nasser Al-Qahtani", "COMMITMENT", -18, -1],
    ["saf", "Helideck slot for scaffold inspector", "Aramco aviation", "DEPENDENCY", -16, 1], ["jub", "TA scaffold scope priced in 48 h", "Tariq Mahmood", "COMMITMENT", -40, 0],
    ["jub", "Tower crane hire certificates submitted", "Sameer Khan", "COMMITMENT", -33, 2], ["jub", "Laydown at TA area 3 allocated", "Sadara construction", "DEPENDENCY", -35, 3],
    ["jsb", "Flood test of SS-3 roof witnessed", "SABIC QA", "DEPENDENCY", -20, 0], ["jsb", "Membrane MTCs and warranty draft submitted", "Mariam Al-Shehri", "COMMITMENT", -24, -1],
    ["dmp", "PFP mock-up on test column for Saipem approval", "Hesham Nabil", "COMMITMENT", -44, 0], ["dmp", "DFT gauge calibration certificates", "Hesham Nabil", "COMMITMENT", -42, -3],
    ["dmp", "Steel released for PR-1 columns", "Saipem construction", "DEPENDENCY", -36, 4], ["khb", "Podium roof primer applied ahead of rain", "Ahmed Al-Harbi", "COMMITMENT", -12, -1],
  ];
  await prisma.commitment.createMany({
    data: kept.map(([siteId, title, owner, kind, due, off]) => ({ siteId, kind, title, owner, party: kind === "COMMITMENT" ? "RGS" : "CLIENT", dueAt: days(due), status: "DONE", impact: "", ref: "", doneAt: days(due + off), createdAt: days(due - 14) })),
  });

  // ---- site instructions (client → RGS), some turned into variation orders ----
  await prisma.instruction.createMany({
    data: [
      { number: "SI-ABQ-0031", siteId: "abq", issuedBy: "Sara Al-Ghamdi (Aramco)", title: "Add removable boxes on 4 additional valves", body: "Valves HV-118 to HV-121 to get removable insulation boxes for inspection access.", service: "INSULATION", status: "VO_RAISED", costImpact: true, variationNo: "VO-ARC-014-002", issuedAt: days(-6), ackAt: days(-6), ackBy: "Sameer Khan" },
      { number: "SI-ABQ-0032", siteId: "abq", issuedBy: "Hassan Al-Zahrani (Aramco LP)", title: "Extend barricade at E-301 drop zone", body: "Barricade to 1:1 of working height during cladding.", service: "SCAFFOLDING", status: "DONE", issuedAt: days(-4), ackAt: days(-4), ackBy: "Ahmed Al-Harbi" },
      { number: "SI-JUB-0012", siteId: "jub", issuedBy: "Yousef Al-Otaibi (Sadara)", title: "Prioritise C-102 platform 4 over K-201", body: "Re-sequence crews; C-102 is on the TA critical path.", service: "INSULATION", status: "ACKNOWLEDGED", timeImpact: true, issuedAt: days(-1), ackAt: days(-1), ackBy: "Sameer Khan" },
      { number: "SI-JUB-0013", siteId: "jub", issuedBy: "Yousef Al-Otaibi (Sadara)", title: "Additional hanging scaffold under pipe bridge PB-4", body: "Access for TA valve work, approx. 120 m³.", service: "SCAFFOLDING", status: "ISSUED", costImpact: true, timeImpact: true, issuedAt: days(-0.2) },
      { number: "SI-KHB-0004", siteId: "khb", issuedBy: "Faris Al-Ghamdi (KWD)", title: "Change roof colour to light grey (RAL 7035)", body: "Architect instruction; topcoat colour change.", service: "WATERPROOFING", status: "IN_PROGRESS", costImpact: false, issuedAt: days(-3), ackAt: days(-3), ackBy: "Sameer Khan" },
      { number: "SI-ABQ-0029", siteId: "abq", issuedBy: "Sara Al-Ghamdi (Aramco)", title: "Night-shift lighting on all access scaffolds", body: "Add 2 x LED floodlights per access scaffold at E-301 bay.", service: "SCAFFOLDING", status: "DONE", issuedAt: days(-21), ackAt: days(-20.98), ackBy: "Instruction-intake agent" },
      { number: "SI-ABQ-0030", siteId: "abq", issuedBy: "Hassan Al-Zahrani (Aramco LP)", title: "Re-tag scaffolds with Arabic/English tags", body: "Bilingual tags on all scaffolds in Unit 3 by end of week.", service: "SCAFFOLDING", status: "DONE", issuedAt: days(-14), ackAt: days(-13.99), ackBy: "Instruction-intake agent" },
      { number: "SI-NGH-0007", siteId: "ngh", issuedBy: "Sara Al-Ghamdi (Aramco)", title: "Inspection windows on V-220 insulation (6 no.)", body: "Removable plugs for UT thickness checks at 6 marked points.", service: "INSULATION", status: "IN_PROGRESS", costImpact: true, variationNo: "VO-ARC-014-001", issuedAt: days(-9), ackAt: days(-8.99), ackBy: "Instruction-intake agent" },
      { number: "SI-JSB-0005", siteId: "jsb", issuedBy: "SABIC engineer", title: "Extra upstand at roof hatch", body: "150 mm upstand membrane detail at hatch H-2.", service: "WATERPROOFING", status: "DONE", issuedAt: days(-11), ackAt: days(-10.95), ackBy: "Mariam Al-Shehri" },
      { number: "SI-DMP-0009", siteId: "dmp", issuedBy: "Marco Rossi (Saipem)", title: "Increase PFP rating on PR-2 tier-1 to 2.5 h", body: "Revised fire study; ~18% thicker coat on tier-1 beams.", service: "FIREPROOFING", status: "ISSUED", costImpact: true, timeImpact: true, issuedAt: days(-1) },
    ],
  });

  // ---- document control (incl. photos and videos) ----
  const D = (number: string, rev: string, siteId: string, service: ServiceLine | null, kind: string, title: string, status: string, author: string, issued: number, extra: Partial<{ code: string; reviewer: string; reviewed: number; due: number; ref: string; url: string; sizeKb: number }> = {}) => ({
    number, rev, siteId, service, kind, title, status, author, issuedAt: days(issued), code: extra.code ?? "", reviewer: extra.reviewer ?? "", reviewedAt: extra.reviewed !== undefined ? days(extra.reviewed) : null, dueAt: extra.due !== undefined ? days(extra.due) : null, ref: extra.ref ?? "", url: extra.url ?? "", sizeKb: extra.sizeKb ?? 820,
  });
  await prisma.docRecord.createMany({
    data: [
      D("RGS-ABQ-MS-0003", "B", "abq", "INSULATION", "METHOD_STATEMENT", "Hot insulation of heat exchangers E-301A/B", "APPROVED", "Hesham Nabil", -40, { code: "A", reviewer: "Sara Al-Ghamdi", reviewed: -36 }),
      D("RGS-ABQ-MS-0003", "A", "abq", "INSULATION", "METHOD_STATEMENT", "Hot insulation of heat exchangers E-301A/B", "SUPERSEDED", "Hesham Nabil", -48, { code: "B", reviewer: "Sara Al-Ghamdi", reviewed: -44 }),
      D("RGS-ABQ-RA-0007", "0", "abq", "SCAFFOLDING", "RISK_ASSESSMENT", "Scaffold erection in H2S area HZ1", "APPROVED", "Nasser Al-Qahtani", -38, { code: "A", reviewer: "Hassan Al-Zahrani", reviewed: -35 }),
      D("RGS-ABQ-ITP-0002", "1", "abq", "INSULATION", "ITP", "ITP — hot service insulation", "APPROVED_COMMENTS", "Hesham Nabil", -37, { code: "B", reviewer: "Sara Al-Ghamdi", reviewed: -33 }),
      D("RGS-ABQ-DWG-0014", "C", "abq", "SCAFFOLDING", "DRAWING", "Scaffold design — E-301 bay, 18 m birdcage", "IFR", "Sameer Khan", -1, { due: 2, reviewer: "Sara Al-Ghamdi" }),
      D("RGS-ABQ-PH-0211", "0", "abq", "INSULATION", "PHOTO", "E-301A cladding — before/after set (24 photos)", "APPROVED", "Ahmed Al-Harbi", -2, { ref: "ABQ-P3-INS-0001", url: "/img/svc-insulation.jpg", sizeKb: 18400 }),
      D("RGS-SAF-VID-0004", "0", "saf", "SCAFFOLDING", "VIDEO", "Deck scaffold walk-down after wind stand-down (3 min)", "APPROVED", "Ramesh Kumar", -0.5, { ref: "SAF-OP7-SC-0003", url: "/img/scaffold-offshore.jpg", sizeKb: 92000 }),
      D("RGS-JUB-ITP-0005", "0", "jub", "INSULATION", "ITP", "ITP — cold service cellular glass", "IFR", "Hesham Nabil", -3, { due: -1, reviewer: "Yousef Al-Otaibi" }),
      D("RGS-JUB-RPT-0019", "0", "jub", "INSULATION", "REPORT", "Thickness survey C-102 (NCR-JUB-0007)", "IFR", "Hesham Nabil", -1, { due: 3, reviewer: "Sadara QA", ref: "JUB-U12-INS-0001" }),
      D("RGS-JSB-HO-0002", "0", "jsb", "WATERPROOFING", "HANDOVER", "Handover dossier T-14 roof (ITPs, MTCs, warranty)", "DRAFT", "Mariam Al-Shehri", 0, { due: 3 }),
      D("RGS-JSB-CRT-0006", "0", "jsb", "WATERPROOFING", "CERTIFICATE", "Membrane manufacturer warranty — 10 years", "APPROVED", "Mariam Al-Shehri", -2, { code: "A", reviewer: "SABIC engineer", reviewed: -1 }),
      D("RGS-JSB-PH-0044", "0", "jsb", "WATERPROOFING", "PHOTO", "SS-5 roof flood test — drain D-3 leak", "APPROVED", "Hesham Nabil", -6, { ref: "JUB-UB5-WPF-0001", url: "/img/svc-waterproofing.jpg", sizeKb: 6400 }),
      D("RGS-DMP-MS-0002", "1", "dmp", "FIREPROOFING", "METHOD_STATEMENT", "Cementitious PFP spray application", "APPROVED", "Hesham Nabil", -90, { code: "A", reviewer: "Marco Rossi", reviewed: -86 }),
      D("RGS-DMP-CRT-0011", "0", "dmp", "FIREPROOFING", "CERTIFICATE", "UL 1709 listing — cementitious PFP", "APPROVED", "Mariam Al-Shehri", -88, { code: "A", reviewer: "Marco Rossi", reviewed: -85 }),
      D("RGS-DMP-VID-0002", "0", "dmp", "FIREPROOFING", "VIDEO", "PFP DFT measurement procedure (training clip)", "APPROVED", "Hesham Nabil", -20, { url: "/img/svc-fireproofing.jpg", sizeKb: 54000 }),
      D("RGS-KHB-MS-0001", "0", "khb", "WATERPROOFING", "METHOD_STATEMENT", "PU liquid membrane on tower roof", "APPROVED", "Hesham Nabil", -60, { code: "A", reviewer: "Dana Khalil", reviewed: -55 }),
      D("RGS-KHB-DWG-0003", "B", "khb", "SCAFFOLDING", "DRAWING", "North facade scaffold tie pattern", "REJECTED", "Sameer Khan", -5, { code: "C", reviewer: "Faris Al-Ghamdi", reviewed: -4 }),
      D("RGS-KHB-DWG-0003", "C", "khb", "SCAFFOLDING", "DRAWING", "North facade scaffold tie pattern", "IFR", "Sameer Khan", -1, { due: 2, reviewer: "Faris Al-Ghamdi" }),
      D("RGS-KHB-PH-0031", "0", "khb", "WATERPROOFING", "PHOTO", "Roof PU membrane — day 18 progress", "APPROVED", "Ahmed Al-Harbi", -1, { url: "/img/svc-waterproofing-2.jpg", sizeKb: 9400 }),
    ],
  });

  // ---- access equipment & rental ----
  const E = (id: string, siteId: string | null, kind: string, make: string, regNo: string, owned: boolean, dayRateSar: number, onHire: number | null, tpiDays: number, status: string, extra: Partial<{ supplier: string; operator: string; chargeable: boolean; hoursToday: number; offHire: number }> = {}) => ({
    id, siteId, kind, make, regNo, owned, dayRateSar, onHireFrom: onHire === null ? null : days(onHire), offHireAt: extra.offHire !== undefined ? days(extra.offHire) : null, tpiNo: `TPI-${regNo.slice(-4)}`, tpiExpiry: days(tpiDays), status, supplier: extra.supplier ?? "", operator: extra.operator ?? "", chargeable: extra.chargeable ?? true, hoursToday: extra.hoursToday ?? 0,
  });
  await prisma.equipment.createMany({
    data: [
      E("eq-1", "abq", "MEWP_BOOM", "JLG 600AJ (18 m boom)", "RGS-MEWP-0012", true, 950, -34, 120, "ON_HIRE", { operator: "Anil Singh", hoursToday: 6.5 }),
      E("eq-2", "abq", "MEWP_SCISSOR", "Genie GS-3246", "RGS-MEWP-0019", true, 420, -21, 9, "ON_HIRE", { operator: "Jun Santos", hoursToday: 5 }),
      E("eq-3", "jub", "MEWP_BOOM", "Haulotte HA20 (20 m)", "HIRE-NES-4471", false, 1150, -12, 60, "ON_HIRE", { supplier: "NESMA Equipment (sample)", operator: "Ravi Kumar", hoursToday: 7 }),
      E("eq-4", "jub", "HOIST", "Alimak Scando 650", "HIRE-NES-4490", false, 1600, -12, 4, "STANDBY", { supplier: "NESMA Equipment (sample)" }),
      E("eq-5", "khb", "MAST_CLIMBER", "Alimak MC 650 twin mast", "RGS-MCW-0003", true, 1300, -38, 75, "ON_HIRE", { operator: "Faisal Ahmed", hoursToday: 8 }),
      E("eq-6", "khb", "GONDOLA", "Temporary gondola 7.5 m", "HIRE-GLF-0211", false, 650, -15, -2, "BREAKDOWN", { supplier: "Gulf Access Rentals (sample)" }),
      E("eq-7", "dmp", "CRANE", "Mobile crane 50 t", "HIRE-ALM-5003", false, 3800, -6, 40, "ON_HIRE", { supplier: "Al Mutlaq Cranes (sample)", operator: "Third-party", hoursToday: 4, chargeable: false }),
      E("eq-8", "saf", "ROPE_ACCESS_KIT", "IRATA rope-access kit ×4", "RGS-RAK-0007", true, 300, -60, 33, "ON_HIRE", { hoursToday: 3 }),
      E("eq-9", "jsb", "MEWP_SCISSOR", "Skyjack SJ4632", "RGS-MEWP-0021", true, 420, -50, 88, "OFF_HIRE", { offHire: -3 }),
      E("eq-10", null, "MEWP_BOOM", "JLG 450AJ", "RGS-MEWP-0008", true, 850, null, 140, "IN_YARD"),
    ],
  });

  // ---- turnaround war room (Sadara Unit 12) ----
  const T = (code: string, title: string, titleAr: string, planned: number, forecast: number, actual: number | null, critical: boolean, owner: string, sort: number) => ({ siteId: "jub", code, title, titleAr, plannedAt: days(planned), forecastAt: days(forecast), actualAt: actual === null ? null : days(actual), critical, owner, sort });
  await prisma.taMilestone.createMany({
    data: [
      T("M01", "Pre-TA scaffolds 100% erected and tagged", "اكتمال وترخيص سقالات ما قبل الإيقاف", -10, -9, -9, true, "RGS", 1),
      T("M02", "Unit shutdown & handover to maintenance", "إيقاف الوحدة وتسليمها للصيانة", -6, -6, -6, true, "Sadara", 2),
      T("M03", "Insulation strip on C-102 / E-1204 complete", "إكمال إزالة العزل عن C-102 و E-1204", -3, -2, -2, true, "RGS", 3),
      T("M04", "Inspection & repairs window (NDT)", "نافذة الفحص والإصلاح", 1, 2, null, true, "Sadara / NDT", 4),
      T("M05", "Re-insulation C-102 platform 4 (NCR closure)", "إعادة العزل للعمود C-102 (إغلاق عدم المطابقة)", 4, 5, null, true, "RGS", 5),
      T("M06", "Hanging scaffold under PB-4 (SI-JUB-0013)", "سقالة معلقة تحت الجسر PB-4", 2, 3, null, false, "RGS", 6),
      T("M07", "Box-up & leak test", "الإغلاق واختبار التسرب", 7, 8, null, true, "Sadara", 7),
      T("M08", "Scaffold dismantle 80% before start-up", "فك 80% من السقالات قبل التشغيل", 9, 10, null, true, "RGS", 8),
      T("M09", "Unit start-up", "تشغيل الوحدة", 11, 12, null, true, "Sadara", 9),
    ],
  });
}
