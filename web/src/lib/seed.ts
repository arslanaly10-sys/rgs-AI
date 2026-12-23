/* Demo seed. All people, numbers and records are fictional demo data.
   Dates are relative to the moment the seed runs, so alerts are always "live". */
import { PrismaClient, ScaffoldStatus, TagColor, VariationStatus } from "@prisma/client";
import { hashPin } from "./security";
import { rechainAudit } from "./audit";
const DEMO_PIN_HASH = hashPin("1234"); // demo PIN for every badge; stored only as a scrypt hash
import { recomputeAlerts } from "./alerts";
import { DOCUMENTS } from "./sample-docs";
import { EXTRA_TABLES, seedExtra } from "./seed-extra";
import { AGENT_TABLES, seedAgents } from "./seed-agents";
import { seedQuality } from "./seed-quality";
import { STAGE15_TABLES, seedStage15 } from "./seed-stage15";
import { HISTORY_TABLES, seedHistory } from "./seed-history";
import { ESTIMATE_TABLES, seedEstimates } from "./seed-estimates";
import { MANPOWER_TABLES, seedManpower } from "./seed-manpower";
import { DESIGN_TABLES, seedDesigns } from "./seed-designs";
import { seedSignIn } from "./seed-signin";
import { seedTargets, TARGET_TABLES } from "./seed-targets";
import { seedTransport, TRANSPORT_TABLES } from "./seed-transport";
import { LIFECYCLE_TABLES, CLIENT_TABLES, seedLifecycle, seedClients } from "./seed-lifecycle";
import { none } from "@/lib/i18n";

const DAY = 86_400_000;
const now = () => new Date();
const days = (n: number) => new Date(Date.now() + n * DAY);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// deterministic PRNG so every reset gives the same demo
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const NAMES: Record<string, { saudi: boolean; first: [string, string][]; last: [string, string][]; country: string }> = {
  SA: { saudi: true, country: "Saudi Arabia", first: [["Abdullah", "عبدالله"], ["Mohammed", "محمد"], ["Fahad", "فهد"], ["Saad", "سعد"], ["Turki", "تركي"], ["Nasser", "ناصر"], ["Majed", "ماجد"], ["Bandar", "بندر"], ["Sultan", "سلطان"], ["Ali", "علي"]], last: [["Al-Qahtani", "القحطاني"], ["Al-Dossary", "الدوسري"], ["Al-Harbi", "الحربي"], ["Al-Shammari", "الشمري"], ["Al-Otaibi", "العتيبي"], ["Al-Zahrani", "الزهراني"], ["Al-Ghamdi", "الغامدي"], ["Al-Mutairi", "المطيري"]] },
  IN: { saudi: false, country: "India", first: [["Ramesh", "راميش"], ["Suresh", "سوريش"], ["Anil", "أنيل"], ["Vijay", "فيجاي"], ["Rajesh", "راجيش"], ["Manoj", "مانوج"]], last: [["Kumar", "كومار"], ["Nair", "ناير"], ["Pillai", "بيلاي"], ["Reddy", "ريدي"], ["Singh", "سينغ"]] },
  PK: { saudi: false, country: "Pakistan", first: [["Imran", "عمران"], ["Bilal", "بلال"], ["Asif", "آصف"], ["Tariq", "طارق"], ["Usman", "عثمان"]], last: [["Khan", "خان"], ["Hussain", "حسين"], ["Iqbal", "إقبال"], ["Malik", "مالك"]] },
  PH: { saudi: false, country: "Philippines", first: [["Jose", "خوسيه"], ["Mark", "مارك"], ["Ramon", "رامون"], ["Jun", "جون"]], last: [["Santos", "سانتوس"], ["Reyes", "رييس"], ["Cruz", "كروز"], ["Garcia", "غارسيا"]] },
  BD: { saudi: false, country: "Bangladesh", first: [["Rahim", "رحيم"], ["Karim", "كريم"], ["Shahid", "شهيد"]], last: [["Uddin", "الدين"], ["Ahmed", "أحمد"], ["Islam", "إسلام"]] },
  NP: { saudi: false, country: "Nepal", first: [["Bikash", "بيكاش"], ["Ram", "رام"], ["Hari", "هاري"]], last: [["Thapa", "ثابا"], ["Gurung", "غورونغ"], ["Rai", "راي"]] },
  EG: { saudi: false, country: "Egypt", first: [["Mahmoud", "محمود"], ["Mostafa", "مصطفى"], ["Hany", "هاني"]], last: [["Hassan", "حسن"], ["Fathy", "فتحي"], ["Salem", "سالم"]] },
};
const NAT_MIX = ["SA", "SA", "SA", "IN", "IN", "IN", "PK", "PK", "PH", "PH", "BD", "NP", "EG"];
const TRADES = ["SCAFFOLDER", "SCAFFOLDER", "SCAFFOLDER", "SCAFFOLD_FOREMAN", "INSULATOR", "INSULATOR", "FIREPROOFING_APPLICATOR", "WATERPROOFING_APPLICATOR", "HELPER", "RIGGER"];

export async function seed(prisma: PrismaClient) {
  const r = rng(2011);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  // wipe (order matters for FKs)
  const tables = [
    "offlineItem", "cryptoAsset", "complianceControl", "dataRequest", "consent", "aiAction", "document", "device", "auditLog", "outboxMessage", "alert",
    "clientRequest", "erpSync", "transfer", "stock", "location", "materialItem", "variation", "timeEntry", "siteReport", "inspection", "scaffold",
    "crewAssignment", "certification", "worker", "user", "site", "contract", "organization",
  ] as const;
  // transfers point at delivery notes: unhook them before the notes go
  await prisma.transfer.updateMany({ data: { tripId: null } }).catch(() => undefined);
  for (const t of [...TRANSPORT_TABLES, ...TARGET_TABLES, ...DESIGN_TABLES, ...MANPOWER_TABLES, ...ESTIMATE_TABLES, ...HISTORY_TABLES, ...STAGE15_TABLES, ...AGENT_TABLES, ...LIFECYCLE_TABLES, ...CLIENT_TABLES, ...EXTRA_TABLES, ...tables]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any)[t].deleteMany();
  }

  // ---------- organizations & contracts ----------
  await prisma.organization.createMany({
    data: [
      { id: "rgs", name: "Resa Gulf Scaffolding (RGS)", nameAr: "ريسا الخليج للسقالات", type: "RGS" },
      { id: "aramco", name: "Saudi Aramco", nameAr: "أرامكو السعودية", type: "CLIENT", ssoDomain: "aramco.com" },
      { id: "sadara", name: "Sadara Chemical Company", nameAr: "شركة صدارة للكيميائيات", type: "CLIENT", ssoDomain: "sadara.com" },
      { id: "sabic", name: "SABIC", nameAr: "سابك", type: "CLIENT", ssoDomain: "sabic.com" },
      { id: "saipem", name: "Saipem (EPC)", nameAr: "سايبم (مقاول هندسة وتوريد وإنشاء)", type: "CLIENT", ssoDomain: "saipem.com" },
    ],
  });
  await prisma.contract.createMany({
    data: [
      { id: "c-arc", code: "ARC-MS-2026-014", title: "Maintenance scaffolding: Southern Area & offshore", titleAr: "سقالات الصيانة: المنطقة الجنوبية والمناطق البحرية", clientId: "aramco" },
      { id: "c-sdr", code: "SDR-TA-2026-03", title: "Unit 12 turnaround access & insulation", titleAr: "سقالات وعزل الإيقاف الدوري للوحدة 12", clientId: "sadara" },
      { id: "c-sbc", code: "SBC-UT-2026-05", title: "Utilities block waterproofing & access", titleAr: "عزل مائي وسقالات مجمع المرافق", clientId: "sabic" },
      { id: "c-spm", code: "SPM-EPC-2026-07", title: "Port expansion EPC: access & fireproofing", titleAr: "توسعة الميناء: سقالات ومقاومة الحريق", clientId: "saipem" },
    ],
  });

  const BASE = ["WORK_AT_HEIGHT", "H2S"];
  const sites = [
    { id: "abq", code: "ABQ-P3", name: "Abqaiq Plant Area 3", nameAr: "بقيق: منطقة المصنع 3", area: "Abqaiq", offshore: false, contractId: "c-arc", requiredCerts: [...BASE] },
    { id: "saf", code: "SAF-OP7", name: "Safaniyah Offshore Platform 7", nameAr: "منصة السفانية البحرية 7", area: "Safaniyah (offshore)", offshore: true, contractId: "c-arc", requiredCerts: [...BASE, "OFFSHORE_BOSIET"] },
    { id: "ngh", code: "NGH-GOSP2", name: "North Ghawar GOSP-2", nameAr: "شمال الغوار: معمل فصل الغاز 2", area: "North Ghawar", offshore: false, contractId: "c-arc", requiredCerts: [...BASE] },
    { id: "jub", code: "JUB-U12", name: "Jubail Petrochem Unit 12", nameAr: "الجبيل: وحدة البتروكيماويات 12", area: "Jubail", offshore: false, contractId: "c-sdr", requiredCerts: [...BASE, "CSE"] },
    { id: "jsb", code: "JUB-UB5", name: "Jubail Utilities Block 5", nameAr: "الجبيل: مجمع المرافق 5", area: "Jubail", offshore: false, contractId: "c-sbc", requiredCerts: ["WORK_AT_HEIGHT"] },
    { id: "dmp", code: "DMP-B4", name: "Dammam Port Berth 4", nameAr: "ميناء الدمام: الرصيف 4", area: "Dammam", offshore: false, contractId: "c-spm", requiredCerts: ["WORK_AT_HEIGHT"] },
  ];
  await prisma.site.createMany({ data: sites });

  // ---------- users (fictional) ----------
  const U = (id: string, name: string, nameAr: string, role: string, orgId: string, badgeId: string, title: string, extra: object = {}) => ({
    id, name, nameAr, role, orgId, badgeId, pin: DEMO_PIN_HASH, title, email: `${id}@demo.local`, ...extra,
  });
  const users = [
    U("u-admin", "Faisal Al-Dossary", "فيصل الدوسري", "ADMIN", "rgs", "RGS-0001", "Portal administrator"),
    U("u-mgr", "Omar Al-Qahtani", "عمر القحطاني", "RGS_MANAGER", "rgs", "RGS-1001", "Operations manager"),
    U("u-insp", "Ramesh Kumar", "راميش كومار", "INSPECTOR", "rgs", "RGS-2001", "Certified scaffold inspector"),
    U("u-sup", "Ahmed Al-Harbi", "أحمد الحربي", "SUPERVISOR", "rgs", "RGS-2002", "Site supervisor, Abqaiq & Safaniyah"),
    U("u-hr", "Noura Al-Shehri", "نورة الشهري", "HR", "rgs", "RGS-3001", "HR & training lead"),
    U("u-store", "Joseph Mathew", "جوزيف ماثيو", "STOREKEEPER", "rgs", "RGS-4001", "Storekeeper, Dammam yard"),
    U("u-arc-admin", "Khalid Al-Mutairi", "خالد المطيري", "CLIENT_ADMIN", "aramco", "ARC-9001", "Contract administrator", { clientRole: "admin" }),
    U("u-arc-rep", "Sara Al-Ghamdi", "سارة الغامدي", "CLIENT_REP", "aramco", "ARC-9002", "Proponent engineer", { clientRole: "approver" }),
    U("u-arc-insp", "Hassan Al-Zahrani", "حسن الزهراني", "CLIENT_INSPECTOR", "aramco", "ARC-9003", "Loss prevention inspector", { clientRole: "site_inspector", siteIds: ["abq"] }),
    U("u-sdr-rep", "Yousef Al-Otaibi", "يوسف العتيبي", "CLIENT_REP", "sadara", "SDR-9201", "Turnaround coordinator", { clientRole: "approver" }),
    U("u-spm-rep", "Marco Rossi", "ماركو روسي", "CLIENT_REP", "saipem", "SPM-9101", "Construction manager", { clientRole: "requester" }),
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await prisma.user.createMany({ data: users as any });

  // ---------- workers ----------
  const workers: { id: string; trade: string; nat: string; certs: Record<string, number>; medOk: boolean }[] = [];
  for (let i = 1; i <= 150; i++) {
    const nat = pick(NAT_MIX);
    const n = NAMES[nat];
    const f = pick(n.first), l = pick(n.last);
    const trade = i <= 4 ? "SCAFFOLD_FOREMAN" : pick(TRADES);
    const id = `W-${String(i).padStart(4, "0")}`;
    const medExpired = r() < 0.04;
    await prisma.worker.create({
      data: {
        id, empNo: `RGS-E${String(1000 + i)}`, name: `${f[0]} ${l[0]}`, nameAr: `${f[1]} ${l[1]}`,
        nationality: n.country, saudi: n.saudi, trade,
        iqamaNo: n.saudi ? `1${Math.floor(r() * 1e9).toString().padStart(9, "0")}` : `2${Math.floor(r() * 1e9).toString().padStart(9, "0")}`,
        iqamaExpiry: days(Math.floor(r() * 600) + 20),
        passportNo: n.saudi ? "" : `${nat}${Math.floor(r() * 1e7)}`,
        medicalStatus: i === 23 ? "UNFIT" : "FIT",
        medicalExpiry: medExpired ? days(-Math.floor(r() * 20) - 1) : days(Math.floor(r() * 300) + 15),
        medicalNotes: i === 23 ? "Restricted from work at height pending specialist review (demo)" : "",
        // RGS-E1002 is the demo gate's "expect GRANTED" person, enrolled so face and thumb scans can be shown
        biometricOptIn: r() < 0.6 || i === 2,
      },
    });
    const certs: { type: string; exp: number }[] = [
      { type: "WORK_AT_HEIGHT", exp: Math.floor(r() * 500) + 30 },
      { type: "H2S", exp: Math.floor(r() * 400) + 30 },
    ];
    if (trade.startsWith("SCAFFOLD")) certs.push({ type: trade === "SCAFFOLD_FOREMAN" ? "SCAFFOLDER_L3" : pick(["SCAFFOLDER_L1", "SCAFFOLDER_L2"]), exp: Math.floor(r() * 700) + 60 });
    if (r() < 0.45) certs.push({ type: "OFFSHORE_BOSIET", exp: Math.floor(r() * 600) + 30 });
    if (r() < 0.3) certs.push({ type: "CSE", exp: Math.floor(r() * 400) + 30 });
    if (r() < 0.12) certs.push({ type: "PERMIT_RECEIVER", exp: Math.floor(r() * 700) + 30 });
    // sprinkle expiring / expired
    for (const c of certs) {
      const x = r();
      if (x < 0.05) c.exp = -Math.floor(r() * 30) - 1;
      else if (x < 0.12) c.exp = Math.floor(r() * 25) + 1;
    }
    workers.push({ id, trade, nat, certs: Object.fromEntries(certs.map((c) => [c.type, c.exp])), medOk: !medExpired && i !== 23 });
    for (const c of certs) {
      await prisma.certification.create({
        data: { workerId: id, type: c.type, number: `${c.type.slice(0, 3)}-${Math.floor(r() * 1e6)}`, issuedAt: days(c.exp - 730), expiresAt: days(c.exp) },
      });
    }
  }
  // Storyline worker: Bilal Khan, offshore BOSIET expired -> blocked from Safaniyah crew
  await prisma.worker.update({ where: { id: "W-0007" }, data: { name: "Bilal Khan", nameAr: "بلال خان", nationality: "Pakistan", saudi: false, trade: "SCAFFOLDER", medicalStatus: "FIT", medicalExpiry: days(200) } });
  await prisma.certification.deleteMany({ where: { workerId: "W-0007" } });
  await prisma.certification.createMany({
    data: [
      { workerId: "W-0007", type: "WORK_AT_HEIGHT", number: "WOR-551203", issuedAt: days(-300), expiresAt: days(430) },
      { workerId: "W-0007", type: "H2S", number: "H2S-118842", issuedAt: days(-200), expiresAt: days(165) },
      { workerId: "W-0007", type: "SCAFFOLDER_L2", number: "SCA-774310", issuedAt: days(-400), expiresAt: days(330) },
      { workerId: "W-0007", type: "OFFSHORE_BOSIET", number: "OFF-902114", issuedAt: days(-1462), expiresAt: days(-3) },
    ],
  });

  // ---------- crew assignments (today + 3 days back) ----------
  const today = startOfDay(now());
  const siteCrewSize: Record<string, number> = { abq: 22, saf: 16, ngh: 12, jub: 26, jsb: 8, dmp: 14 };
  const eligible = (w: (typeof workers)[number], req: string[]) => w.medOk && req.every((t) => (w.certs[t] ?? -1) > 0);
  const used = new Set<string>(["W-0007"]); // Bilal is proposed later in the storyline
  const crewBySite: Record<string, string[]> = {};
  for (const s of sites) {
    crewBySite[s.id] = [];
    for (const w of workers) {
      if (crewBySite[s.id].length >= siteCrewSize[s.id]) break;
      if (used.has(w.id) || !eligible(w, s.requiredCerts)) continue;
      used.add(w.id);
      crewBySite[s.id].push(w.id);
    }
  }
  // deliberate exceptions for the demo: one ineligible worker each at JUB-U12 and ABQ-P3
  const badJub = workers.find((w) => !used.has(w.id) && w.medOk && (w.certs.CSE ?? 1) < 0);
  if (badJub) { used.add(badJub.id); crewBySite.jub.push(badJub.id); }
  const badAbq = workers.find((w) => !used.has(w.id) && !w.medOk);
  if (badAbq) { used.add(badAbq.id); crewBySite.abq.push(badAbq.id); }
  for (let d = 0; d < 4; d++) {
    const date = new Date(today.getTime() - d * DAY);
    for (const s of sites) {
      for (const wid of crewBySite[s.id]) {
        await prisma.crewAssignment.create({ data: { siteId: s.id, workerId: wid, date, supervisorId: "u-sup" } });
      }
    }
  }

  // ---------- time entries ----------
  for (let d = 1; d < 4; d++) {
    const date = new Date(today.getTime() - d * DAY);
    for (const s of sites) {
      for (const wid of crewBySite[s.id]) {
        const inAt = new Date(date.getTime() + (6 * 60 + Math.floor(r() * 30)) * 60000);
        const hrs = Math.round((9 + r() * 2) * 4) / 4;
        await prisma.timeEntry.create({
          data: { workerId: wid, siteId: s.id, date, badgeIn: inAt, badgeOut: new Date(inAt.getTime() + hrs * 3600000), hours: hrs, status: d > 1 ? "APPROVED" : "PENDING" },
        });
      }
    }
  }
  // today: in-progress badge-ins plus mismatches for AI reconciliation
  for (const s of sites) {
    for (const wid of crewBySite[s.id].slice(0, 8)) {
      await prisma.timeEntry.create({ data: { workerId: wid, siteId: s.id, date: today, badgeIn: new Date(today.getTime() + 6.25 * 3600000), hours: 0, status: "PENDING" } });
    }
  }
  const y = new Date(today.getTime() - DAY);
  const mism = [
    { workerId: crewBySite.jub[0], siteId: "abq", hours: 10, why: "Badge-in at ABQ-P3 but crew roster assigns worker to JUB-U12" },
    { workerId: crewBySite.abq[3], siteId: "abq", hours: 15.5, why: "15.5 h shift exceeds 12 h limit; badge-out may be missing" },
    { workerId: crewBySite.saf[2], siteId: "saf", hours: 11, why: "Two overlapping entries on the same day (offshore node resync)" },
  ];
  for (const m of mism) {
    await prisma.timeEntry.create({ data: { workerId: m.workerId, siteId: m.siteId, date: y, badgeIn: new Date(y.getTime() + 6 * 3600000), badgeOut: new Date(y.getTime() + (6 + m.hours) * 3600000), hours: m.hours, status: "PENDING", flagReason: null } });
  }

  // ---------- scaffolds ----------
  const LOC: [string, string][] = [
    ["Pipe rack PR-3, east bay", "رف الأنابيب PR-3، الجهة الشرقية"], ["Heat exchanger E-301 A/B", "المبادل الحراري E-301 A/B"], ["Column C-102 platform 4", "العمود C-102 المنصة 4"],
    ["Compressor house K-201", "مبنى الضاغط K-201"], ["Tank T-14 roof access", "الوصول لسطح الخزان T-14"], ["Flare header support", "دعامة رأس الشعلة"],
    ["Cable tray CT-9", "مجرى الكابلات CT-9"], ["Furnace F-110 convection", "الفرن F-110 قسم الحمل"], ["Riser deck, leg B2", "سطح الرافع، الساق B2"],
    ["Separator V-220", "الفاصل V-220"], ["Cooling tower cell 3", "برج التبريد الخلية 3"], ["Berth crane rail", "سكة رافعة الرصيف"],
  ];
  const TYPES = ["BASE_SUPPORTED", "BASE_SUPPORTED", "BASE_SUPPORTED", "MOBILE", "UNDERHUNG"];
  const sc: { id: string; siteId: string; tagNo: string }[] = [];
  const perSite: Record<string, number> = { abq: 12, saf: 8, ngh: 6, jub: 10, jsb: 4, dmp: 6 };
  for (const s of sites) {
    for (let k = 1; k <= perSite[s.id]; k++) {
      const tagNo = `${s.code}-SC-${String(k).padStart(4, "0")}`;
      const id = tagNo.toLowerCase();
      const type = s.offshore && k % 3 === 0 ? "UNDERHUNG" : pick(TYPES);
      const loc = pick(LOC);
      const x = r();
      let status: ScaffoldStatus = "ACTIVE";
      let tagColor: TagColor = "GREEN";
      if (x < 0.08) { status = "REQUESTED"; tagColor = "NONE"; }
      else if (x < 0.14) { status = "DESIGN_PENDING"; tagColor = "NONE"; }
      else if (x < 0.2) { status = "ERECTING"; tagColor = "RED"; }
      else if (x < 0.26) { status = "DISMANTLED"; tagColor = "NONE"; }
      else if (x < 0.36) { tagColor = "YELLOW"; }
      const issued = days(-Math.floor(r() * 10) - 1);
      const isTagged = status === "ACTIVE";
      await prisma.scaffold.create({
        data: {
          id, tagNo, siteId: s.id, type, system: pick(["RESABLOK", "RESABLOK", "R70", "TUBE_COUPLER"]),
          location: loc[0], locationAr: loc[1], heightM: Math.round((3 + r() * 25) * 10) / 10, volumeM3: Math.round(20 + r() * 400),
          loadClass: pick(["Light duty (1.5 kN/m²)", "Medium duty (2.0 kN/m²)", "Heavy duty (3.0 kN/m²)"]),
          status, tagColor, designApproved: status !== "REQUESTED" && status !== "DESIGN_PENDING",
          drawingRef: status === "REQUESTED" ? null : `DWG-${s.code}-${k}`,
          tagIssuedAt: isTagged ? issued : null, tagExpiresAt: isTagged ? new Date(issued.getTime() + 14 * DAY) : null,
          inUse: isTagged, requestedBy: pick(["u-sup", "u-arc-rep", "u-mgr"]),
        },
      });
      sc.push({ id, siteId: s.id, tagNo });
    }
  }
  // storyline scaffolds
  await prisma.scaffold.update({ where: { id: "abq-p3-sc-0007" }, data: { status: "ACTIVE", tagColor: "GREEN", designApproved: true, inUse: true, type: "BASE_SUPPORTED", location: "Heat exchanger E-301 A/B", locationAr: "المبادل الحراري E-301 A/B", tagIssuedAt: days(-13), tagExpiresAt: days(1) } });
  await prisma.scaffold.update({ where: { id: "abq-p3-sc-0011" }, data: { status: "ACTIVE", tagColor: "GREEN", designApproved: true, inUse: true, location: "Pipe rack PR-3, east bay", locationAr: "رف الأنابيب PR-3، الجهة الشرقية", tagIssuedAt: days(-16), tagExpiresAt: days(-2) } });
  await prisma.scaffold.update({ where: { id: "jub-u12-sc-0003" }, data: { status: "ACTIVE", tagColor: "YELLOW", designApproved: true, inUse: true, tagIssuedAt: days(-5), tagExpiresAt: days(9), inspectionDue: true, inspectionReason: "Modified: platform extended 2 bays on Column C-102: re-inspection required before use" } });
  await prisma.scaffold.update({ where: { id: "dmp-b4-sc-0002" }, data: { status: "ERECTING", tagColor: "RED", designApproved: false, inUse: false, drawingRef: "DWG-DMP-B4-2 (rev A, not approved)", tagIssuedAt: null, tagExpiresAt: null } });
  await prisma.scaffold.update({ where: { id: "saf-op7-sc-0003" }, data: { status: "ACTIVE", tagColor: "GREEN", designApproved: true, inUse: true, type: "UNDERHUNG", tagIssuedAt: days(-4), tagExpiresAt: days(10), inspectionDue: true, inspectionReason: "Wind gusts above 38 knots recorded overnight: post-weather inspection required" } });

  // inspection history
  const allSc = await prisma.scaffold.findMany({ where: { tagIssuedAt: { not: null } } });
  for (const s of allSc) {
    await prisma.inspection.create({
      data: {
        scaffoldId: s.id, inspectorId: "u-insp", form: s.type === "MOBILE" ? "9615" : s.type === "UNDERHUNG" ? "9616" : "9614",
        checklist: { items: 18, passed: s.tagColor === "YELLOW" ? 16 : 18 }, result: s.tagColor, notes: s.tagColor === "YELLOW" ? "Restricted use: harness required, see tag" : "",
        signedAt: s.tagIssuedAt!, coSignedById: s.siteId === "abq" && r() < 0.5 ? "u-arc-insp" : null, coSignedAt: null, deviceId: `TAB-${s.siteId.toUpperCase()}-01`,
      },
    });
  }

  // ---------- site reports (14 days) ----------
  for (let d = 1; d <= 14; d++) {
    const date = new Date(today.getTime() - d * DAY);
    for (const s of sites) {
      let delayHours = 0, delayReason = "";
      if (s.id === "abq" && d === 1) { delayHours = 4.5; delayReason = "Permit suspended by operator after gas-test alarm at E-301; crew of 9 on standby 06:30 to 11:00"; }
      if (s.id === "saf" && (d === 2 || d === 6)) { delayHours = 6; delayReason = "Crew transfer cancelled: sea state above limit"; }
      if (s.id === "jub" && d === 4) { delayHours = 3; delayReason = "Late handover of Unit 12 isolation certificate"; }
      await prisma.siteReport.create({
        data: {
          siteId: s.id, date, supervisorId: "u-sup",
          erectedM3: Math.round(40 + r() * 160), dismantledM3: Math.round(r() * 90), insulationM2: s.id === "jub" || s.id === "abq" ? Math.round(r() * 120) : 0,
          manHours: siteCrewSize[s.id] * 10, delayHours, delayReason,
          notes: delayHours ? "Delay logged with operator acknowledgement." : "Work progressed as planned.",
          photos: d <= 2 ? [`/demo/photo-${s.id}-${d}.svg`] : [],
        },
      });
    }
  }

  // ---------- variations ----------
  const V = (id: string, number: string, contractId: string, siteId: string, title: string, description: string, amountSar: number, hours: number, status: VariationStatus, ai: boolean, evidence: object, clientComment?: string) =>
    ({ id, number, contractId, siteId, title, description, amountSar, hours, status, aiGenerated: ai, evidence, clientComment });
  await prisma.variation.createMany({
    data: [
      V("vo1", "VO-ARC-014-001", "c-arc", "ngh", "Additional access to GOSP-2 separator V-220", "Client-instructed scaffold (186 m³) for unplanned separator inspection.", 48_600, 0, "CLIENT_APPROVED", false, { reports: 2, photos: 4 }),
      V("vo2", "VO-ARC-014-002", "c-arc", "saf", "Standby: crew transfer cancelled (sea state)", "16-person crew on standby for 6 h on two days due to cancelled crew boat.", 57_600, 192, "RGS_APPROVED", true, { reports: 2, delays: 2, timesheets: 32 }),
      V("vo3", "VO-SDR-003-001", "c-sdr", "jub", "Late isolation handover: Unit 12", "Standby 3 h, crew of 26, awaiting isolation certificate.", 23_400, 78, "CLIENT_REJECTED", false, { reports: 1 }, "Delay falls within the 4-hour contractual allowance (clause 7.3)."),
      V("vo4", "VO-SPM-007-001", "c-spm", "dmp", "Fireproofing scope increase: pipe rack PR-2", "Additional 140 m² cementitious fireproofing at the client's request.", 61_250, 0, "RGS_APPROVED", false, { reports: 3, photos: 6 }),
    ],
  });
  // link seeded claims to the delay reports they cover (so they are not offered for AI drafting again)
  for (const [vid, site] of [["vo2", "saf"], ["vo3", "jub"]] as const) {
    const reps = await prisma.siteReport.findMany({ where: { siteId: site, delayHours: { gt: 0 } }, select: { id: true } });
    const v = await prisma.variation.findUniqueOrThrow({ where: { id: vid } });
    await prisma.variation.update({ where: { id: vid }, data: { evidence: { ...(v.evidence as object), reportIds: reps.map((r) => r.id) } } });
  }

  // ---------- materials ----------
  const items = [
    ["RB-STD-200", "Resablok standard 2.0 m", "قائم ريسابلوك 2.0 م", "RESABLOK", "pc", 185],
    ["RB-STD-300", "Resablok standard 3.0 m", "قائم ريسابلوك 3.0 م", "RESABLOK", "pc", 240],
    ["RB-LED-157", "Resablok ledger 1.57 m", "عارضة ريسابلوك 1.57 م", "RESABLOK", "pc", 120],
    ["RB-LED-257", "Resablok ledger 2.57 m", "عارضة ريسابلوك 2.57 م", "RESABLOK", "pc", 160],
    ["R70-DIA-257", "R-70 diagonal brace 2.57 m", "دعامة قطرية R-70 2.57 م", "R70", "pc", 140],
    ["TB-600", "Steel tube 6.0 m", "أنبوب فولاذي 6.0 م", "TUBE_COUPLER", "pc", 210],
    ["TB-300", "Steel tube 3.0 m", "أنبوب فولاذي 3.0 م", "TUBE_COUPLER", "pc", 110],
    ["CP-DBL", "Double coupler", "وصلة مزدوجة", "TUBE_COUPLER", "pc", 28],
    ["CP-SWV", "Swivel coupler", "وصلة دوارة", "TUBE_COUPLER", "pc", 32],
    ["BD-390", "Scaffold board 3.9 m", "لوح سقالة 3.9 م", "COMMON", "pc", 95],
    ["BP-STD", "Base plate", "قاعدة", "COMMON", "pc", 22],
    ["TO-BRD", "Toe board 2.57 m", "لوح حافة 2.57 م", "COMMON", "pc", 45],
  ] as const;
  for (const [code, name, nameAr, system, unit, cost] of items) {
    await prisma.materialItem.create({ data: { id: code, code, name, nameAr, system, unit, unitCostSar: cost } });
  }
  await prisma.location.createMany({
    data: [
      { id: "yard-dmm", name: "Dammam main yard", nameAr: "ساحة الدمام الرئيسية", kind: "YARD" },
      { id: "yard-jub", name: "Jubail yard", nameAr: "ساحة الجبيل", kind: "YARD" },
      ...sites.map((s) => ({ id: `loc-${s.id}`, name: s.name, nameAr: s.nameAr, kind: "SITE", siteId: s.id })),
    ],
  });
  const locs = ["yard-dmm", "yard-jub", ...sites.map((s) => `loc-${s.id}`)];
  for (const l of locs) {
    for (const [code] of items) {
      const base = l.startsWith("yard") ? 2500 : 600;
      const expected = Math.round(base * (0.4 + r()));
      let counted: number | null = null;
      let countedAt: Date | null = null;
      if (r() < 0.6) {
        countedAt = days(-Math.floor(r() * 10));
        const lossRate = l === "loc-jub" ? 0.06 : l === "loc-saf" ? 0.045 : r() * 0.012;
        counted = Math.round(expected * (1 - lossRate));
      }
      await prisma.stock.create({ data: { itemId: code, locationId: l, expectedQty: expected, countedQty: counted, countedAt } });
    }
  }
  await prisma.transfer.createMany({
    data: [
      { number: "TRF-26-0412", itemId: "RB-STD-300", fromId: "yard-dmm", toId: "loc-abq", qty: 320, receivedQty: 320, status: "RECEIVED", dispatchAt: days(-6), receivedAt: days(-5) },
      { number: "TRF-26-0415", itemId: "TB-600", fromId: "yard-jub", toId: "loc-jub", qty: 450, receivedQty: 431, status: "RECEIVED", dispatchAt: days(-4), receivedAt: days(-3) },
      { number: "TRF-26-0418", itemId: "CP-DBL", fromId: "yard-dmm", toId: "loc-saf", qty: 1200, status: "IN_TRANSIT", dispatchAt: days(-1) },
      { number: "TRF-26-0419", itemId: "BD-390", fromId: "loc-ngh", toId: "yard-dmm", qty: 260, status: "DISPATCHED", dispatchAt: now() },
    ],
  });
  await prisma.erpSync.createMany({
    data: [
      { at: days(-0.02), direction: "OUTBOUND", entity: "Material transfers", records: 4, status: "OK" },
      { at: days(-0.05), direction: "INBOUND", entity: "Item master", records: 12, status: "OK" },
      { at: days(-0.3), direction: "OUTBOUND", entity: "Approved timesheets", records: 284, status: "OK" },
      { at: days(-1), direction: "OUTBOUND", entity: "Stock counts", records: 31, status: "CONFLICT", message: "TB-600 at JUB-U12: ERP shows 612, portal count 575: held for storekeeper review" },
    ],
  });

  // ---------- client requests ----------
  await prisma.clientRequest.createMany({
    data: [
      { number: "REQ-ARC-0091", kind: "NEW_SCAFFOLD", orgId: "aramco", siteId: "abq", description: "Access to valve MOV-3301 at 7 m for actuator replacement; window 3 days.", status: "OPEN", createdById: "u-arc-rep" },
      { number: "REQ-SPM-0017", kind: "DISMANTLE", orgId: "saipem", siteId: "dmp", scaffoldId: "dmp-b4-sc-0004", description: "Fireproofing complete at PR-2; dismantle scaffold.", status: "ACCEPTED", createdById: "u-spm-rep" },
      { number: "OBS-ARC-0034", kind: "SAFETY_OBSERVATION", orgId: "aramco", siteId: "abq", scaffoldId: "abq-p3-sc-0004", description: "Missing toe board on platform level 3, north side.", status: "OPEN", createdById: "u-arc-insp" },
    ],
  });

  // ---------- devices ----------
  const devs = [];
  for (const s of sites) {
    devs.push({ id: `TERM-${s.id.toUpperCase()}-01`, name: `${s.code} permit-desk terminal`, kind: "TERMINAL", siteId: s.id, registered: true, mdm: true, exRating: null, lastSeen: days(-0.01) });
    devs.push({ id: `TAB-${s.id.toUpperCase()}-01`, name: `${s.code} inspector tablet`, kind: "ZONE1_TABLET", siteId: s.id, registered: true, mdm: true, exRating: "ATEX/IECEx Zone 1 (demo)", lastSeen: days(-0.04) });
  }
  devs.push({ id: "NODE-SAF-01", name: "SAF-OP7 offshore site node", kind: "SITE_NODE", siteId: "saf", registered: true, mdm: true, exRating: null, lastSeen: days(-0.08) });
  devs.push({ id: "LAP-OFF-14", name: "Khobar office laptop 14", kind: "LAPTOP", siteId: null, registered: true, mdm: true, exRating: null, lastSeen: days(-0.002) });
  devs.push({ id: "UNKNOWN-7F3A", name: "Unregistered Android phone", kind: "LAPTOP", siteId: "abq", registered: false, mdm: false, exRating: null, lastSeen: days(-0.2) });
  await prisma.device.createMany({ data: devs });

  // ---------- documents (sample) ----------
  await prisma.document.createMany({ data: DOCUMENTS });

  // ---------- compliance ----------
  await prisma.complianceControl.createMany({
    data: [
      { id: "s1", framework: "SACS-210", code: "TPC-1", title: "Cybersecurity Compliance Certificate (CCC+) covers portal data classes", status: "MET", owner: "Vendor CISO", evidence: "CCC+ certificate on file" },
      { id: "s2", framework: "SACS-210", code: "TPC-4", title: "Multi-factor authentication for all privileged and remote access", status: "MET", owner: "IAM lead", evidence: "Badge+PIN, FIDO2 for admins" },
      { id: "s3", framework: "SACS-210", code: "TPC-7", title: "Data classified and encrypted at rest and in transit", status: "MET", owner: "Platform lead" },
      { id: "s4", framework: "SACS-210", code: "TPC-11", title: "Media sanitization on device return", status: "PARTIAL", owner: "IT operations", evidence: "Procedure drafted; Zone 1 tablet wipe test pending" },
      { id: "s5", framework: "SACS-210", code: "TPC-15", title: "Security event logging retained and reviewed", status: "MET", owner: "SOC" },
      { id: "e1", framework: "NCA-ECC", code: "1-3", title: "Cybersecurity policies and procedures", status: "MET", owner: "GRC" },
      { id: "e2", framework: "NCA-ECC", code: "2-2", title: "Identity and access management", status: "MET", owner: "IAM lead" },
      { id: "e3", framework: "NCA-ECC", code: "2-8", title: "Cryptography (aligned to NCS)", status: "PARTIAL", owner: "Security architect", evidence: "Hybrid PQC on internal links planned" },
      { id: "e4", framework: "NCA-ECC", code: "2-13", title: "Penetration testing before go-live", status: "GAP", owner: "Vendor CISO", evidence: "Scheduled before pilots" },
      { id: "e5", framework: "NCA-ECC", code: "4-2", title: "Cloud and hosting cybersecurity (in-Kingdom)", status: "MET", owner: "Platform lead" },
      { id: "p1", framework: "PDPL", code: "Art. 5/6", title: "Lawful basis and consent records for sensitive data", status: "MET", owner: "DPO" },
      { id: "p2", framework: "PDPL", code: "Art. 29", title: "No cross-border transfer of personal data", status: "MET", owner: "DPO", evidence: "All personal data in restricted tier, KSA" },
      { id: "p3", framework: "PDPL", code: "Impl. Reg.", title: "Data protection impact assessment (DPIA)", status: "PARTIAL", owner: "DPO", evidence: "Biometrics section in review" },
      { id: "p4", framework: "PDPL", code: "Art. 4", title: "Data-subject rights handled within 30 days", status: "MET", owner: "HR" },
    ],
  });
  await prisma.cryptoAsset.createMany({
    data: [
      { id: "k1", link: "Browser ↔ commercial tier", algorithm: "TLS 1.3, X25519 + ML-KEM-768 (hybrid)", keyBits: "", pqcStatus: "HYBRID_ENABLED", note: "Hybrid key exchange where browser supports it" },
      { id: "k2", link: "Commercial ↔ integration layer", algorithm: "mTLS 1.3, ECDHE P-256", keyBits: "256", pqcStatus: "HYBRID_READY" },
      { id: "k3", link: "Integration ↔ restricted tier", algorithm: "mTLS 1.3, ECDHE P-384", keyBits: "384", pqcStatus: "HYBRID_READY", note: "Crypto-agile config; switch on when NCS-2 final" },
      { id: "k4", link: "Offshore node ↔ restricted tier (sync)", algorithm: "IPsec IKEv2, AES-256-GCM", keyBits: "256", pqcStatus: "PLANNED" },
      { id: "k5", link: "Data at rest (restricted)", algorithm: "AES-256-GCM, HSM-held keys", keyBits: "256", pqcStatus: "CLASSICAL", note: "Symmetric: quantum-resistant at 256 bits" },
      { id: "k6", link: "Inspection e-signatures", algorithm: "ECDSA P-256", keyBits: "256", pqcStatus: "PLANNED", note: "Migrate to ML-DSA once NCS-2 is final" },
      { id: "k7", link: "Badge PKI (supervisors)", algorithm: "RSA-2048 smart cards", keyBits: "2048", pqcStatus: "PLANNED" },
      { id: "k8", link: "Oracle ERP API", algorithm: "TLS 1.2, ECDHE RSA", keyBits: "2048", pqcStatus: "CLASSICAL", note: "Depends on RGS Oracle upgrade" },
    ],
  });
  const opted = await prisma.worker.findMany({ where: { biometricOptIn: true }, select: { id: true } });
  await prisma.consent.createMany({ data: opted.map((w) => ({ workerId: w.id, purpose: "BIOMETRIC_ATTENDANCE", givenAt: days(-40) })) });
  await prisma.dataRequest.createMany({
    data: [
      { number: "DSR-2026-011", subject: "W-0042", kind: "ACCESS", status: "IN_PROGRESS", receivedAt: days(-6), dueAt: days(24) },
      { number: "DSR-2026-009", subject: "W-0118", kind: "CORRECTION", status: "CLOSED", receivedAt: days(-20), dueAt: days(10) },
    ],
  });

  // ---------- notifications & audit ----------
  await prisma.outboxMessage.createMany({
    data: [
      { channel: "EMAIL", to: "sara.alghamdi@aramco (demo)", subject: "VO-ARC-014-002 awaiting your approval", body: "A variation order with evidence is ready for review in the RGS portal." },
      { channel: "WHATSAPP", to: "Omar Al-Qahtani (office)", subject: "Daily summary", body: "2 critical scaffold alerts, 1 variation pending client approval." },
    ],
  });
  await prisma.auditLog.createMany({
    data: [
      { at: days(-1.1), userId: "u-insp", userName: "Ramesh Kumar", badgeId: "RGS-2001", deviceId: "TAB-ABQ-01", tier: "RESTRICTED", action: "INSPECTION_SIGNED", entity: "Scaffold", entityId: "abq-p3-sc-0004" },
      { at: days(-0.9), userId: "u-mgr", userName: "Omar Al-Qahtani", badgeId: "RGS-1001", deviceId: "LAP-OFF-14", tier: "COMMERCIAL", action: "VARIATION_APPROVED_RGS", entity: "Variation", entityId: "vo2" },
      { at: days(-0.5), userId: null, userName: "AI assistant", tier: "COMMERCIAL", action: "AI_DRAFT_VARIATION", entity: "Variation", entityId: "vo2", ai: true },
      { at: days(-0.2), userId: null, userName: "System", deviceId: "UNKNOWN-7F3A", tier: "RESTRICTED", action: "DEVICE_BLOCKED", entity: "Device", entityId: "UNKNOWN-7F3A", detail: { reason: "Not in device registry" } },
    ],
  });

  // ---------- offshore offline queue (SAF-OP7 node) ----------
  const safSc = await prisma.scaffold.findMany({ where: { siteId: "saf", status: "ACTIVE", id: { not: "saf-op7-sc-0003" } }, orderBy: { id: "asc" }, take: 2 });
  if (safSc.length === 2) {
    const mk = (sc: (typeof safSc)[number], hoursAgo: number, result: "GREEN" | "YELLOW", notes: string) => ({
      siteId: "saf", kind: "INSPECTION", createdAt: new Date(Date.now() - hoursAgo * 3600000),
      payload: { scaffoldId: sc.id, tagNo: sc.tagNo, form: sc.type === "UNDERHUNG" ? "9616" : "9614", checklist: {}, result, notes, signedAt: new Date(Date.now() - hoursAgo * 3600000).toISOString(), inspectorId: "u-insp", deviceId: "NODE-SAF-01" },
    });
    await prisma.offlineItem.createMany({ data: [
      mk(safSc[0], 3, "GREEN", "Weekly inspection signed on the offshore node while the link was down."),
      mk(safSc[1], 5, "YELLOW", "Signed offline: harness required at the cantilever bay."),
    ] });
    // conflict: the second scaffold was ALSO inspected online after the offline signature
    await prisma.inspection.create({ data: { scaffoldId: safSc[1].id, inspectorId: "u-insp", form: "9614", checklist: {}, result: "GREEN", notes: "Re-inspected after crew change (online).", signedAt: new Date(Date.now() - 1 * 3600000), deviceId: "TAB-SAF-01" } });
  }

  await seedClients(prisma, hashPin);
  await seedExtra(prisma, r);
  await seedLifecycle(prisma);
  await seedQuality(prisma);
  await seedStage15(prisma);
  await seedAgents(prisma);

  await recomputeAlerts(prisma);
  await seedHistory(prisma);
  await seedEstimates(prisma);
  await seedManpower(prisma);
  await seedDesigns(prisma);
  await recomputeAlerts(prisma);
  await seedSignIn(prisma);
  await seedTargets(prisma);
  await seedTransport(prisma);
  await rechainAudit(prisma);
}
