/* Demo seed for service lines, commercial, HSE, permits and access control. All data fictional. */
import type { PrismaClient, ServiceLine } from "@prisma/client";
import { itpFor } from "./services";
import { buildValuation, monthStart } from "./commercial";

const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const EXTRA_TABLES = ["accessEvent", "muster", "renewalTask", "zone", "windReading", "toolboxTalk", "capa", "incident", "permit", "valuation", "qaTest", "packageProgress", "workPackage", "rateLine"] as const;

export async function seedExtra(prisma: PrismaClient, r: () => number) {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const today = startOfDay(new Date());

  // ---------- contracts: value, term, services ----------
  const CT: Record<string, { value: number; start: number; end: number; services: ServiceLine[]; ret: number }> = {
    "c-arc": { value: 18_500_000, start: -340, end: 390, services: ["SCAFFOLDING", "INSULATION"], ret: 10 },
    "c-sdr": { value: 6_200_000, start: -95, end: 85, services: ["SCAFFOLDING", "INSULATION"], ret: 5 },
    "c-sbc": { value: 2_900_000, start: -150, end: 120, services: ["SCAFFOLDING", "WATERPROOFING"], ret: 10 },
    "c-spm": { value: 9_400_000, start: -210, end: 300, services: ["SCAFFOLDING", "FIREPROOFING"], ret: 10 },
  };
  for (const [id, c] of Object.entries(CT)) {
    await prisma.contract.update({ where: { id }, data: { valueSar: c.value, startDate: days(c.start), endDate: days(c.end), services: c.services, retentionPct: c.ret, paymentTermsDays: id === "c-spm" ? 45 : 60 } });
  }

  // ---------- rate cards ----------
  const RATES: Record<ServiceLine, [string, string, string, string, number][]> = {
    SCAFFOLDING: [
      ["SCF-ERECT", "Erect system scaffold", "تركيب سقالة نظامية", "m3", 38],
      ["SCF-DISM", "Dismantle scaffold", "فك سقالة", "m3", 14],
      ["SCF-HIRE", "Scaffold hire", "إيجار سقالة", "m3-week", 6.5],
      ["SCF-MOD", "Modify scaffold", "تعديل سقالة", "m3", 22],
      ["STBY", "Crew standby (client delay)", "انتظار الطاقم (تأخير العميل)", "h", 85],
    ],
    INSULATION: [
      ["INS-HOT", "Hot insulation incl. aluminium jacketing", "عزل ساخن مع تغليف ألومنيوم", "m2", 145],
      ["INS-COLD", "Cold insulation (cellular glass) incl. vapour barrier", "عزل بارد (زجاج خلوي) مع حاجز بخار", "m2", 265],
      ["INS-PP", "Personnel-protection insulation / guards", "عزل حماية الأفراد", "m2", 95],
      ["INS-REM", "Remove & dispose old insulation", "إزالة العزل القديم والتخلص منه", "m2", 35],
    ],
    FIREPROOFING: [
      ["PFP-CEM", "Cementitious fireproofing incl. mesh", "مقاومة حريق أسمنتية مع شبكة", "m2", 420],
      ["PFP-INT", "Intumescent epoxy fireproofing", "مقاومة حريق إيبوكسي منتفخ", "m2", 690],
      ["PFP-REP", "Fireproofing repair / patching", "إصلاح طبقة مقاومة الحريق", "m2", 310],
    ],
    WATERPROOFING: [
      ["WPF-TORCH", "Torch-on bituminous membrane, 2 layers", "غشاء بيتوميني بالحرارة طبقتان", "m2", 85],
      ["WPF-PU", "Liquid PU membrane, reinforced", "غشاء بولي يوريثان سائل مسلح", "m2", 120],
      ["WPF-FLOOD", "Flood test & certificate", "اختبار الغمر والشهادة", "m2", 4],
    ],
  };
  for (const [cid, c] of Object.entries(CT)) {
    for (const sv of c.services) {
      for (const [code, d, dAr, unit, rate] of RATES[sv]) {
        await prisma.rateLine.create({ data: { id: `${cid}-${code}`, contractId: cid, service: sv, code, description: d, descriptionAr: dAr, unit, rateSar: Math.round(rate * (cid === "c-arc" ? 1 : cid === "c-sdr" ? 1.08 : 1.04) * 100) / 100 } });
      }
    }
  }

  // ---------- scaffold hire clock, permits, work orders ----------
  const scs = await prisma.scaffold.findMany();
  let wo = 1200;
  for (const s of scs) {
    const standing = ["ACTIVE", "MODIFICATION", "DISMANTLE_REQUESTED", "INSPECTION_PENDING", "DISMANTLED"].includes(s.status);
    const erectedAt = standing ? days(-Math.floor(8 + r() * 110)) : s.status === "ERECTING" ? days(-1) : null;
    const dismantledAt = s.status === "DISMANTLED" && erectedAt ? new Date(erectedAt.getTime() + Math.floor(20 + r() * 40) * DAY) : null;
    await prisma.scaffold.update({
      where: { id: s.id },
      data: {
        erectedAt, dismantledAt: dismantledAt && dismantledAt.getTime() < Date.now() ? dismantledAt : s.status === "DISMANTLED" ? days(-2) : null,
        workOrderNo: `WO-${s.tagNo.slice(0, 3)}-${wo++}`,
        permitNo: standing ? `PTW-${s.tagNo.slice(0, 3)}-${Math.floor(40000 + r() * 9999)}` : null,
      },
    });
  }

  // ---------- work packages (insulation / fireproofing / waterproofing) ----------
  type P = { id: string; site: string; contract: string; service: ServiceLine; title: string; titleAr: string; location: string; system: string; spec: object; planned: number; done: number; rate: string; status: string; start: number; due: number; photo: string; hold?: string; testsPassed: number; failAt?: number; failValue?: string };
  const PK: P[] = [
    { id: "wp-abq-ins-1", site: "abq", contract: "c-arc", service: "INSULATION", title: "Hot insulation — E-301 A/B inlet & outlet lines", titleAr: "عزل ساخن — خطوط دخول وخروج المبادل E-301 A/B", location: "Heat exchanger E-301 A/B", system: "Mineral wool 75 mm + 0.8 mm aluminium jacketing", spec: { kind: "HOT", thicknessMm: 75, opTempC: 280, nps: '6"–12"', jacketing: "Aluminium 0.8 mm" }, planned: 420, done: 268, rate: "INS-HOT", status: "IN_PROGRESS", start: -26, due: 12, photo: "/img/svc-insulation.jpg", testsPassed: 3 },
    { id: "wp-abq-ins-2", site: "abq", contract: "c-arc", service: "INSULATION", title: "Personnel-protection guards — steam tracing manifold", titleAr: "عزل حماية الأفراد — مجمع تتبع البخار", location: "Pipe rack PR-3, east bay", system: "Perforated aluminium guards on stand-offs", spec: { kind: "PERSONNEL_PROTECTION", opTempC: 165 }, planned: 85, done: 85, rate: "INS-PP", status: "COMPLETED", start: -40, due: -6, photo: "/img/svc-insulation-2.jpg", testsPassed: 5 },
    { id: "wp-ngh-ins-1", site: "ngh", contract: "c-arc", service: "INSULATION", title: "Re-insulation after CUI inspection — separator V-220 nozzles", titleAr: "إعادة العزل بعد فحص التآكل تحت العزل — فوهات الفاصل V-220", location: "Separator V-220", system: "Calcium silicate 50 mm + stainless jacketing", spec: { kind: "HOT", thicknessMm: 50, opTempC: 140, jacketing: "SS316 0.5 mm" }, planned: 160, done: 40, rate: "INS-HOT", status: "IN_PROGRESS", start: -9, due: 20, photo: "/img/svc-insulation.jpg", testsPassed: 1 },
    { id: "wp-saf-ins-1", site: "saf", contract: "c-arc", service: "INSULATION", title: "Personnel protection — riser deck hot lines", titleAr: "عزل حماية الأفراد — خطوط سطح الرافع الساخنة", location: "Riser deck, leg B2", system: "Mineral wool 50 mm + aluminium jacketing (marine grade)", spec: { kind: "PERSONNEL_PROTECTION", thicknessMm: 50, opTempC: 120 }, planned: 140, done: 52, rate: "INS-PP", status: "IN_PROGRESS", start: -14, due: 30, photo: "/img/svc-insulation-2.jpg", testsPassed: 2 },
    { id: "wp-jub-ins-1", site: "jub", contract: "c-sdr", service: "INSULATION", title: "Turnaround re-insulation — column C-102 shell", titleAr: "إعادة عزل الإيقاف الدوري — جسم العمود C-102", location: "Column C-102 platform 4", system: "Mineral wool 100 mm (2 × 50) + aluminium jacketing", spec: { kind: "HOT", thicknessMm: 100, opTempC: 320, layers: 2 }, planned: 680, done: 410, rate: "INS-HOT", status: "QA_HOLD", start: -30, due: 6, photo: "/img/svc-insulation.jpg", hold: "Thickness check failed on bays 7–9 (measured 82 mm vs 100 mm). Rework before jacketing.", testsPassed: 1, failAt: 1, failValue: "82 mm at bays 7–9" },
    { id: "wp-jub-ins-2", site: "jub", contract: "c-sdr", service: "INSULATION", title: "Cold insulation — propylene refrigeration line", titleAr: "عزل بارد — خط تبريد البروبيلين", location: "Compressor house K-201", system: "Cellular glass 80 mm + vapour barrier + aluminium", spec: { kind: "COLD", thicknessMm: 80, opTempC: -42 }, planned: 220, done: 0, rate: "INS-COLD", status: "PERMIT_PENDING", start: 2, due: 28, photo: "/img/svc-insulation-2.jpg", testsPassed: 0 },
    { id: "wp-dmp-pfp-1", site: "dmp", contract: "c-spm", service: "FIREPROOFING", title: "Cementitious fireproofing — pipe rack PR-2 columns & beams (2 h)", titleAr: "مقاومة حريق أسمنتية — أعمدة وكمرات رف الأنابيب PR-2 (ساعتان)", location: "Pipe rack PR-2", system: "Cementitious, 2-hour hydrocarbon rating, galvanised mesh", spec: { product: "Cementitious", ratingMin: 120, curve: "Hydrocarbon (demo spec)", thicknessMm: 38 }, planned: 960, done: 615, rate: "PFP-CEM", status: "IN_PROGRESS", start: -35, due: 18, photo: "/img/svc-fireproofing.jpg", testsPassed: 3 },
    { id: "wp-dmp-pfp-2", site: "dmp", contract: "c-spm", service: "FIREPROOFING", title: "Intumescent epoxy — vessel skirts V-401/402", titleAr: "إيبوكسي منتفخ — قواعد الأوعية V-401/402", location: "Berth crane rail", system: "Intumescent epoxy, 90-min, carbon mesh", spec: { product: "Intumescent epoxy", ratingMin: 90, thicknessMm: 7.5 }, planned: 180, done: 0, rate: "PFP-INT", status: "PLANNED", start: 10, due: 45, photo: "/img/svc-fireproofing-2.jpg", testsPassed: 0 },
    { id: "wp-dmp-pfp-3", site: "dmp", contract: "c-spm", service: "FIREPROOFING", title: "Scope increase — PR-2 extension bays (VO-SPM-007-001)", titleAr: "زيادة النطاق — امتداد رف PR-2", location: "Pipe rack PR-2", system: "Cementitious, 2-hour, galvanised mesh", spec: { product: "Cementitious", ratingMin: 120, thicknessMm: 38 }, planned: 140, done: 30, rate: "PFP-CEM", status: "IN_PROGRESS", start: -5, due: 15, photo: "/img/svc-fireproofing-2.jpg", testsPassed: 2 },
    { id: "wp-jsb-wpf-1", site: "jsb", contract: "c-sbc", service: "WATERPROOFING", title: "Substation roof — torch-on membrane, 2 layers", titleAr: "سطح المحطة الفرعية — غشاء بيتوميني طبقتان", location: "Substation SS-5 roof", system: "Torch-on SBS bituminous membrane, 2 × 4 mm", spec: { membrane: "SBS 4 mm", layers: 2, substrate: "Concrete slab" }, planned: 1250, done: 1250, rate: "WPF-TORCH", status: "QA_HOLD", start: -24, due: 2, photo: "/img/svc-waterproofing.jpg", hold: "48-hour flood test running — client witness booked for tomorrow 08:00.", testsPassed: 3 },
    { id: "wp-jsb-wpf-2", site: "jsb", contract: "c-sbc", service: "WATERPROOFING", title: "Firewater tank roof — liquid PU membrane", titleAr: "سطح خزان مياه الحريق — غشاء بولي يوريثان سائل", location: "Tank T-14 roof access", system: "Liquid PU membrane, reinforced, 2 coats", spec: { membrane: "Liquid PU 1.5 mm", layers: 2, substrate: "Steel roof (primed)" }, planned: 340, done: 340, rate: "WPF-PU", status: "COMPLETED", start: -38, due: -4, photo: "/img/svc-waterproofing-2.jpg", testsPassed: 5 },
    { id: "wp-jsb-wpf-3", site: "jsb", contract: "c-sbc", service: "WATERPROOFING", title: "Utility trench & basement walls", titleAr: "خندق المرافق وجدران القبو", location: "Cooling tower cell 3", system: "Torch-on SBS membrane + protection board", spec: { membrane: "SBS 4 mm", layers: 1, substrate: "Concrete walls" }, planned: 460, done: 0, rate: "WPF-TORCH", status: "PLANNED", start: 6, due: 34, photo: "/img/svc-waterproofing.jpg", testsPassed: 0 },
  ];
  let n = 1;
  for (const p of PK) {
    const site = await prisma.site.findUniqueOrThrow({ where: { id: p.site } });
    await prisma.workPackage.create({
      data: {
        id: p.id, number: `WP-${site.code}-${String(n++).padStart(3, "0")}`, siteId: p.site, contractId: p.contract, service: p.service, title: p.title, titleAr: p.titleAr,
        location: p.location, system: p.system, spec: p.spec, unit: "m2", plannedQty: p.planned, doneQty: p.done, rateCode: p.rate, status: p.status,
        permitNo: p.status === "PLANNED" ? null : `PTW-${site.code.slice(0, 3)}-${Math.floor(50000 + r() * 9999)}`, workOrderNo: `WO-${site.code.slice(0, 3)}-${2200 + n}`,
        startDate: days(p.start), dueDate: days(p.due), photo: p.photo, holdReason: p.hold ?? null,
      },
    });
    const itp = itpFor(p.service, p.system);
    for (let i = 0; i < itp.length; i++) {
      const t = itp[i];
      const passed = i < p.testsPassed;
      const failed = p.failAt === i + 1 || (p.failAt !== undefined && i === p.failAt);
      const isFail = p.failAt !== undefined && i === p.failAt;
      await prisma.qaTest.create({
        data: {
          packageId: p.id, seq: i + 1, kind: t.kind, name: t.name, nameAr: t.nameAr, criteria: t.criteria, holdPoint: !!t.hold, clientWitness: !!t.witness,
          result: isFail ? "FAIL" : passed ? "PASS" : "PENDING",
          value: isFail ? p.failValue : passed ? "Within criteria" : null,
          at: passed || failed ? days(p.start + 2 + i * 3) : null, byId: passed || isFail ? "u-insp" : null,
          witnessedBy: passed && t.witness ? "Client QC (demo)" : null,
        },
      });
    }
    // progress spread over elapsed days (last ≤ 30 days)
    if (p.done > 0) {
      const span = Math.max(1, Math.min(30, -p.start));
      let left = p.done;
      for (let d = span; d >= 1 && left > 0; d--) {
        const q = d === 1 ? left : Math.min(left, Math.round((p.done / span) * (0.6 + r() * 0.8)));
        if (q <= 0) continue;
        left -= q;
        await prisma.packageProgress.create({ data: { packageId: p.id, date: new Date(today.getTime() - d * DAY), qty: q, manHours: Math.round(q * (p.service === "FIREPROOFING" ? 1.6 : p.service === "WATERPROOFING" ? 0.5 : 1.1)), note: "", byId: "u-sup" } });
      }
    }
  }

  // ---------- valuations: two past months + current ----------
  const ms = monthStart(new Date());
  const prev = (k: number) => new Date(ms.getFullYear(), ms.getMonth() - k, 1);
  let vn = 1;
  for (const [cid, c] of Object.entries(CT)) {
    // opening balance: work certified before the portal's first monthly valuation
    const openTo = prev(3), openFrom = days(c.start);
    if (openTo.getTime() > openFrom.getTime()) {
      const frac = (openTo.getTime() - openFrom.getTime()) / ((c.end - c.start) * DAY);
      const gross = Math.round(c.value * frac * 0.93);
      const ret = Math.round((gross * c.ret) / 100);
      await prisma.valuation.create({ data: { id: `val-${cid}-open`, number: `VAL-${cid.slice(2).toUpperCase()}-OPENING`, contractId: cid, periodStart: openFrom, periodEnd: openTo, status: "PAID", lines: [{ code: "OPENING", description: "Certified to date before portal go-live (opening balance)", service: c.services[0], unit: "lot", qty: 1, rate: gross, amount: gross }], grossSar: gross, retentionSar: ret, netSar: gross - ret, submittedAt: openTo, certifiedAt: openTo, certifiedById: "client", invoiceNo: `INV-RGS-OB-${vn}`, invoicedAt: openTo, paidAt: openTo } });
    }
    for (const k of [3, 2, 1]) {
      const from = prev(k), to = prev(k - 1);
      const gross = Math.round(c.value * (0.035 + r() * 0.03));
      const share = c.services.length === 2 ? [0.62, 0.38] : [1];
      const lines = c.services.map((sv, i) => ({ code: `${sv.slice(0, 3)}-SUM`, description: `${sv === "SCAFFOLDING" ? "Scaffolding erect / dismantle / hire" : sv === "INSULATION" ? "Insulation works" : sv === "FIREPROOFING" ? "Fireproofing works" : "Waterproofing works"} — summary`, service: sv, unit: "lot", qty: 1, rate: Math.round(gross * share[i]), amount: Math.round(gross * share[i]) }));
      const ret = Math.round((gross * c.ret) / 100);
      const status = k === 3 ? "PAID" : k === 2 ? (cid === "c-spm" || cid === "c-arc" ? "INVOICED" : "PAID") : cid === "c-sbc" ? "INVOICED" : "CERTIFIED";
      const past = (d: Date) => new Date(Math.min(d.getTime(), Date.now() - 2 * DAY)); // never in the future
      const certifiedAt = past(new Date(to.getTime() + 9 * DAY));
      const invoicedAt = status === "INVOICED" || status === "PAID" ? past(new Date(to.getTime() + 12 * DAY)) : null;
      await prisma.valuation.create({
        data: {
          id: `val-${cid}-${k}`, number: `VAL-${cid.slice(2).toUpperCase()}-${from.getFullYear()}${String(from.getMonth() + 1).padStart(2, "0")}`, contractId: cid, periodStart: from, periodEnd: to,
          status, lines, grossSar: gross, retentionSar: ret, netSar: gross - ret, submittedAt: past(new Date(to.getTime() + 3 * DAY)), certifiedAt, certifiedById: "client",
          invoiceNo: invoicedAt ? `INV-RGS-${26000 + vn}` : null, invoicedAt: cid === "c-spm" && k === 2 ? days(-58) : invoicedAt, paidAt: status === "PAID" ? new Date(Math.max(past(new Date(to.getTime() + 55 * DAY)).getTime(), (invoicedAt ?? to).getTime() + DAY)) : null,
        },
      });
      vn++;
    }
  }
  for (const cid of ["c-arc", "c-spm"]) {
    const v = await buildValuation(prisma, cid, ms, new Date());
    await prisma.valuation.create({
      data: {
        id: `val-${cid}-0`, number: `VAL-${cid.slice(2).toUpperCase()}-${ms.getFullYear()}${String(ms.getMonth() + 1).padStart(2, "0")}`, contractId: cid, periodStart: ms, periodEnd: new Date(ms.getFullYear(), ms.getMonth() + 1, 1),
        status: cid === "c-spm" ? "SUBMITTED" : "DRAFT", lines: v.lines, grossSar: v.gross, retentionSar: v.retention, netSar: v.net, submittedAt: cid === "c-spm" ? days(-1) : null,
      },
    });
  }

  // ---------- permits ----------
  const PERMITS = [
    { id: "pt1", site: "abq", type: "COLD_WORK", desc: "Scaffold erection & insulation, Plant Area 3 stabilizer section", zone: "z-abq-unit3", issuer: "Aramco operations (demo)", st: "ISSUED", gas: true },
    { id: "pt2", site: "abq", type: "CONFINED_SPACE", desc: "Exchanger E-301 B channel-head access", zone: "z-abq-e301", issuer: "Aramco operations (demo)", st: "ISSUED", gas: true },
    { id: "pt3", site: "saf", type: "WORK_AT_HEIGHT", desc: "Underhung scaffold, riser deck leg B2", zone: "z-saf-deck", issuer: "Platform OIM (demo)", st: "SUSPENDED", gas: false, why: "Wind gusts above site limit" },
    { id: "pt4", site: "ngh", type: "COLD_WORK", desc: "Re-insulation of V-220 nozzles after CUI inspection", zone: "z-ngh-v220", issuer: "Aramco operations (demo)", st: "ISSUED", gas: true },
    { id: "pt5", site: "jub", type: "CONFINED_SPACE", desc: "Column C-102 internals access (turnaround)", zone: "z-jub-u12", issuer: "Sadara turnaround (demo)", st: "ISSUED", gas: true },
    { id: "pt6", site: "jsb", type: "HOT_WORK", desc: "Torch-on membrane, substation SS-5 roof", zone: null, issuer: "SABIC utilities (demo)", st: "CLOSED", gas: false },
    { id: "pt7", site: "dmp", type: "WORK_AT_HEIGHT", desc: "Fireproofing on PR-2 from scaffold", zone: null, issuer: "Saipem HSE (demo)", st: "ISSUED", gas: false },
    { id: "pt8", site: "jub", type: "HOT_WORK", desc: "Cold insulation K-201 — adhesive heating", zone: null, issuer: "Sadara turnaround (demo)", st: "REQUESTED", gas: true },
  ];
  for (const p of PERMITS) {
    const site = await prisma.site.findUniqueOrThrow({ where: { id: p.site } });
    await prisma.permit.create({
      data: {
        id: p.id, number: `PTW-${site.code.slice(0, 3)}-${Math.floor(60000 + r() * 9999)}`, siteId: p.site, type: p.type, description: p.desc, issuer: p.issuer, receiverId: "u-sup",
        validFrom: today, validTo: new Date(today.getTime() + 24 * 3600000 - 60000), status: p.st, // day + night shift
        gasTestRequired: p.gas, gasTestAt: p.gas && p.st === "ISSUED" ? new Date(Math.max(today.getTime() + 5 * 60000, Math.min(today.getTime() + 6.2 * 3600000, Date.now() - 30 * 60000))) : null, gasReading: p.gas && p.st === "ISSUED" ? "O₂ 20.9 % · LEL 0 % · H₂S 0 ppm" : null,
        zoneId: p.zone, suspendedReason: p.why ?? null,
      },
    });
  }

  // ---------- incidents & CAPA ----------
  const INC = [
    { site: "jub", d: -212, kind: "LTI", sev: "HIGH", t: "Hand injury during board handling", desc: "Scaffolder's finger caught between boards while passing up the lift. 4 days lost.", root: "No designated landing point; manual passing above shoulder height.", st: "CLOSED", capa: [["Introduce gin-wheel / rope for lifts above 2 m", "Site supervisor", -190, "DONE"]] },
    { site: "abq", d: -64, kind: "MEDICAL_TREATMENT", sev: "MEDIUM", t: "Eye irritation from insulation fibre", desc: "Insulator required eye irrigation at clinic after cutting mineral wool in wind.", root: "Goggles not worn; cutting downwind.", st: "CLOSED", capa: [["Mandatory goggles + cutting station out of wind", "HSE advisor", -50, "DONE"]] },
    { site: "dmp", d: -21, kind: "NEAR_MISS", sev: "HIGH", t: "Dropped coupler from 9 m", desc: "Swivel coupler fell from PR-2 scaffold into barricaded zone. No one hurt.", root: "Tool tethering not enforced on top lift.", st: "INVESTIGATING", capa: [["Tool tethering audit on all lifts > 4 m", "Scaffold foreman", -7, "OPEN"], ["Extend drop zone barricade to 1:1 height ratio", "Site supervisor", 5, "OPEN"]] },
    { site: "saf", d: -9, kind: "UNSAFE_CONDITION", sev: "MEDIUM", t: "Missing toe board after weather", desc: "Toe board displaced by wind on underhung scaffold, found on pre-use check.", root: "Weather event; fixings checked weekly only.", st: "OPEN", capa: [["Post-weather inspection trigger in portal (wind > limit)", "Operations manager", 10, "OPEN"]] },
    { site: "jsb", d: -16, kind: "FIRST_AID", sev: "LOW", t: "Minor burn during torch-on", desc: "Applicator touched hot membrane edge; first aid on site.", root: "Gloves removed for detailing.", st: "CLOSED", capa: [["Heat-resistant detailing gloves issued", "Storekeeper", -12, "DONE"]] },
    { site: "abq", d: -4, kind: "UNSAFE_ACT", sev: "MEDIUM", t: "Use of scaffold with yellow tag without harness", desc: "Client inspector observed worker on restricted-use scaffold without harness tied off.", root: "Toolbox talk did not cover yellow-tag rules.", st: "OPEN", capa: [["Yellow-tag rules toolbox talk at all Aramco sites", "HSE advisor", 2, "OPEN"]] },
    { site: "ngh", d: -2, kind: "NEAR_MISS", sev: "LOW", t: "Vehicle reversing near material laydown", desc: "Pickup reversed without banksman near scaffold material stack.", root: "Laydown not segregated from traffic route.", st: "OPEN", capa: [["Barrier and banksman for laydown area", "Site supervisor", 4, "OPEN"]] },
  ];
  let inc = 1;
  for (const i of INC) {
    const site = await prisma.site.findUniqueOrThrow({ where: { id: i.site } });
    await prisma.incident.create({
      data: {
        id: `inc${inc}`, number: `HSE-${site.code.slice(0, 3)}-${String(inc).padStart(4, "0")}`, siteId: i.site, at: days(i.d), kind: i.kind, severity: i.sev, title: i.t, description: i.desc,
        reportedById: "u-sup", immediateAction: "Area made safe; supervisor informed.", rootCause: i.root, status: i.st, clientNotified: i.sev !== "LOW",
        actions: { create: i.capa.map(([a, o, due, st]) => ({ action: a as string, owner: o as string, dueAt: days(due as number), status: st as string, closedAt: st === "DONE" ? days((due as number) - 1) : null })) },
      },
    });
    inc++;
  }

  // ---------- toolbox talks ----------
  const TOPICS: [string, string][] = [
    ["Yellow-tag scaffolds: harness and tie-off rules", "السقالات ذات البطاقة الصفراء: قواعد الحزام والربط"],
    ["H2S alarms and escape routes", "إنذارات H2S ومسارات الهروب"],
    ["Heat stress: water, rest, shade", "الإجهاد الحراري: الماء والراحة والظل"],
    ["Dropped objects and tool tethering", "الأجسام المتساقطة وربط الأدوات"],
    ["Manual handling of boards and tubes", "المناولة اليدوية للألواح والأنابيب"],
    ["Mineral wool handling and PPE", "التعامل مع الصوف المعدني ومعدات الوقاية"],
    ["Torch-on safety and fire watch", "سلامة اللحام بالحرارة ومراقبة الحريق"],
  ];
  const crews = await prisma.crewAssignment.findMany({ where: { date: today } });
  for (const s of ["abq", "saf", "ngh", "jub", "jsb", "dmp"]) {
    const ids = crews.filter((c) => c.siteId === s).map((c) => c.workerId);
    for (let d = 0; d < 10; d += 1 + Math.floor(r() * 2)) {
      const [t, tAr] = pick(TOPICS);
      await prisma.toolboxTalk.create({ data: { siteId: s, date: new Date(today.getTime() - d * DAY + 6 * 3600000), topic: t, topicAr: tAr, conductedBy: "Ahmed Al-Harbi", attendeeIds: ids.filter(() => r() < 0.92) } });
    }
  }

  // ---------- wind (last 24 h, hourly) ----------
  for (const s of ["abq", "saf", "ngh", "jub", "jsb", "dmp"]) {
    for (let h = 24; h >= 0; h--) {
      const base = s === "saf" ? 9 + Math.sin(h / 4) * 3 + (h >= 8 && h <= 14 ? 5 : 0) : 4 + r() * 3;
      const speed = Math.round(base * 10) / 10;
      const gust = Math.round((speed * (1.25 + r() * 0.2)) * 10) / 10;
      await prisma.windReading.create({ data: { siteId: s, at: new Date(Date.now() - h * 3600000), speedMs: speed, gustMs: gust, source: "SENSOR", action: s === "saf" && gust >= 12 && h === 10 ? "Work-at-height permit suspended automatically" : null } });
    }
  }

  // ---------- access-control zones (client restricted areas) ----------
  const ZONES = [
    { id: "z-abq-gate", site: "abq", code: "ABQ-P3-G1", name: "Plant Area 3 — main gate", nameAr: "منطقة المصنع 3 — البوابة الرئيسية", level: "GENERAL", certs: [], permit: false, max: 120, reader: "MIXED", photo: "/img/zone-gate.jpg" },
    { id: "z-abq-unit3", site: "abq", code: "ABQ-P3-RZ3", name: "Stabilizer section — restricted process area", nameAr: "قسم التثبيت — منطقة معالجة مقيّدة", level: "RESTRICTED", certs: ["H2S"], permit: true, max: 30, reader: "RFID", photo: "/img/zone-process.jpg" },
    { id: "z-abq-e301", site: "abq", code: "ABQ-P3-HZ1", name: "Exchanger bay E-301 — H₂S hazardous zone", nameAr: "حجرة المبادل E-301 — منطقة خطرة H₂S", level: "HAZARDOUS", certs: ["H2S", "CSE"], permit: true, max: 8, reader: "RFID", photo: "/img/zone-exchanger.jpg" },
    { id: "z-saf-deck", site: "saf", code: "SAF-OP7-HZ1", name: "Platform 7 process deck", nameAr: "سطح المعالجة في المنصة 7", level: "HAZARDOUS", certs: ["OFFSHORE_BOSIET", "H2S"], permit: true, max: 20, reader: "RFID", photo: "/img/zone-offshore.jpg" },
    { id: "z-ngh-v220", site: "ngh", code: "NGH-G2-RZ1", name: "GOSP-2 separator area", nameAr: "منطقة فواصل معمل الغاز 2", level: "RESTRICTED", certs: ["H2S"], permit: true, max: 16, reader: "QR", photo: "/img/zone-process.jpg" },
    { id: "z-jub-u12", site: "jub", code: "JUB-U12-RZ1", name: "Unit 12 battery limit (turnaround)", nameAr: "حدود الوحدة 12 (الإيقاف الدوري)", level: "RESTRICTED", certs: ["CSE"], permit: true, max: 40, reader: "BARCODE", photo: "/img/zone-gate.jpg" },
  ];
  for (const z of ZONES) {
    await prisma.zone.create({ data: { id: z.id, siteId: z.site, code: z.code, name: z.name, nameAr: z.nameAr, level: z.level, requiredCerts: z.certs, requiresPermit: z.permit, maxOccupancy: z.max, readerId: `RDR-${z.code}`, readerKind: z.reader, photo: z.photo, deviceRule: z.level === "GENERAL" ? "ANY" : z.id === "z-abq-e301" || z.id === "z-jub-u12" ? "NO_ELECTRONICS" : "CAMERA_FREE" } });
  }

  // ---------- worker credentials: RFID, gate passes, inductions ----------
  const workers = await prisma.worker.findMany({ include: { crew: true } });
  const hex = () => Array.from({ length: 4 }, () => Math.floor(r() * 256).toString(16).padStart(2, "0")).join("").toUpperCase();
  const ARAMCO = new Set(["abq", "saf", "ngh"]);
  for (const w of workers) {
    const sitesWorked = Array.from(new Set(w.crew.map((c) => c.siteId)));
    const onAramco = sitesWorked.some((s) => ARAMCO.has(s)) || r() < 0.3;
    const gpExp = r() < 0.05 ? days(-Math.floor(r() * 20) - 1) : days(Math.floor(r() * 300) + 10);
    await prisma.worker.update({
      where: { id: w.id },
      data: {
        rfidUid: `04${hex()}${hex().slice(0, 4)}`,
        gatePassNo: onAramco ? `GP-${Math.floor(200000 + r() * 99999)}` : null,
        gatePassExpiry: onAramco ? gpExp : null,
        inductionSites: sitesWorked.length ? sitesWorked : r() < 0.5 ? ["dmp"] : [],
        ...(sitesWorked.length === 0 && r() < 0.25
          ? { rotation: "LEAVE", rotationUntil: days(5 + (Number(w.id.replace(/\D/g, "")) % 24)) } // back from leave in 5–28 days
          : { rotation: "ON", rotationUntil: null }),
        basicSalarySar: w.saudi ? 6500 + Math.floor(r() * 3500) : 1800 + Math.floor(r() * 1800),
      },
    });
  }
  // storyline badges with fixed RFID UIDs, easy to type in the demo
  await prisma.worker.update({ where: { id: "W-0007" }, data: { rfidUid: "04A1B2C3D4E5F6", gatePassNo: "GP-261007", gatePassExpiry: days(140), inductionSites: ["saf", "abq"], rotation: "ON" } });
  const abqCrew = crews.filter((c) => c.siteId === "abq").map((c) => c.workerId);
  const okWorker = abqCrew[1];
  if (okWorker) await prisma.worker.update({ where: { id: okWorker }, data: { rfidUid: "04C0FFEE123456", gatePassNo: "GP-260412", gatePassExpiry: days(200), inductionSites: ["abq"] } });
  const noGp = abqCrew[5];
  if (noGp) await prisma.worker.update({ where: { id: noGp }, data: { rfidUid: "04BADC0DE00001", gatePassExpiry: days(-6), gatePassNo: "GP-259930", inductionSites: ["abq"] } });

  // ---------- new trade certificates (training matrix) ----------
  const TRADE_CERT: Record<string, string> = { INSULATOR: "INSULATION_TECH", FIREPROOFING_APPLICATOR: "PFP_APPLICATOR", WATERPROOFING_APPLICATOR: "HOT_WORK_SAFETY", RIGGER: "RIGGER_L2" };
  for (const w of workers) {
    const t = TRADE_CERT[w.trade];
    if (!t || r() < 0.12) continue; // ~12 % gaps on purpose
    const exp = r() < 0.08 ? -Math.floor(r() * 30) - 1 : Math.floor(r() * 600) + 20;
    await prisma.certification.create({ data: { workerId: w.id, type: t, number: `${t.slice(0, 3)}-${Math.floor(r() * 1e6)}`, issuedAt: days(exp - 730), expiresAt: days(exp) } });
  }

  // ---------- access events today ----------
  // entries in the last ~2.5 h (but today), exits shortly before now — so "inside now" is true whenever the seed runs
  const entryBase = Math.max(today.getTime() + 10 * 60000, Date.now() - 2.6 * 3600000);
  const H = (h: number) => new Date(Math.min(entryBase + (h - 6.3) * 3600000, Date.now() - 60000));
  const zoneSite: Record<string, string> = Object.fromEntries(ZONES.map((z) => [z.id, z.site]));
  const evs: { zoneId: string; workerId: string | null; credential: string; raw: string; direction: string; result: string; reasons: string[]; at: Date; deviceId: string }[] = [];
  const crewOf = (s: string) => crews.filter((c) => c.siteId === s).map((c) => c.workerId);
  const ws = new Map((await prisma.worker.findMany()).map((w) => [w.id, w]));
  for (const z of ZONES) {
    if (z.level === "GENERAL") continue;
    const list = crewOf(zoneSite[z.id]).slice(0, Math.min(z.max - 2, z.id === "z-abq-e301" ? 5 : 14));
    for (const [i, wid] of list.entries()) {
      const w = ws.get(wid)!;
      if (wid === noGp) continue; // expired gate pass: the reader would never have let them in
      const kind = z.reader === "MIXED" ? "RFID" : z.reader;
      const raw = kind === "RFID" ? w.rfidUid ?? "" : kind === "QR" ? `rgs-badge://w/${w.empNo}` : w.empNo;
      const at = H(6.4 + i * 0.05);
      if (z.id === "z-saf-deck") {
        evs.push({ zoneId: z.id, workerId: wid, credential: kind, raw, direction: "IN", result: "GRANTED", reasons: [], at, deviceId: `RDR-${z.code}` });
        if (i < 10) evs.push({ zoneId: z.id, workerId: wid, credential: kind, raw, direction: "OUT", result: "GRANTED", reasons: [], at: H(9.6), deviceId: `RDR-${z.code}` });
        continue;
      }
      evs.push({ zoneId: z.id, workerId: wid, credential: kind, raw, direction: "IN", result: "GRANTED", reasons: [], at, deviceId: `RDR-${z.code}` });
      if (i % 6 === 5) evs.push({ zoneId: z.id, workerId: wid, credential: kind, raw, direction: "OUT", result: "GRANTED", reasons: [], at: new Date(Math.min(at.getTime() + 2.5 * 3600000, Date.now() - 120000)), deviceId: `RDR-${z.code}` });
    }
  }
  if (noGp) evs.push({ zoneId: "z-abq-unit3", workerId: noGp, credential: "RFID", raw: "04BADC0DE00001", direction: "IN", result: "DENIED", reasons: ["Gate pass GP-259930 expired"], at: H(6.55), deviceId: "RDR-ABQ-P3-RZ3" });
  evs.push({ zoneId: "z-abq-unit3", workerId: null, credential: "RFID", raw: "04FFFF00AA11", direction: "IN", result: "DENIED", reasons: ["Card not registered to any worker"], at: H(7.1), deviceId: "RDR-ABQ-P3-RZ3" });
  evs.push({ zoneId: "z-saf-deck", workerId: "W-0007", credential: "RFID", raw: "04A1B2C3D4E5F6", direction: "IN", result: "DENIED", reasons: ["BOSIET (offshore) expired", "Not on today's crew for this site"], at: H(6.3), deviceId: "RDR-SAF-OP7-HZ1" });
  await prisma.accessEvent.createMany({ data: evs });

  // ---------- renewal tasks ----------
  const soon = await prisma.worker.findMany({ where: { OR: [{ iqamaExpiry: { lt: days(45) } }, { medicalExpiry: { lt: days(14) } }] }, take: 12 });
  for (const w of soon) {
    const iq = w.iqamaExpiry.getTime() < days(45).getTime();
    await prisma.renewalTask.create({ data: { workerId: w.id, kind: iq ? "IQAMA" : "MEDICAL", dueAt: iq ? w.iqamaExpiry : w.medicalExpiry, status: r() < 0.3 ? "SUBMITTED" : "OPEN", owner: "Noura Al-Shehri", costSar: iq ? 650 + (w.saudi ? 0 : 9600) : 350 } });
  }
  await prisma.renewalTask.create({ data: { workerId: "W-0007", kind: "CERT", certType: "OFFSHORE_BOSIET", dueAt: days(-3), status: "OPEN", owner: "Noura Al-Shehri", costSar: 3200, note: "Booked: BOSIET refresher (FOET), training centre in Dammam" } });

  // ---------- client requests for other service lines ----------
  await prisma.clientRequest.updateMany({ where: { number: "REQ-ARC-0091" }, data: { slaHours: 24 } });
  await prisma.clientRequest.updateMany({ where: { number: "REQ-SPM-0017" }, data: { acceptedAt: days(-1.6), slaHours: 48, workOrderNo: "WO-DMP-2290" } });
  await prisma.clientRequest.createMany({
    data: [
      { number: "REQ-SBC-0022", kind: "NEW_WORK", service: "WATERPROOFING", orgId: "sabic", siteId: "jsb", description: "Leak at substation SS-5 parapet after rain — inspect and repair membrane upstand.", status: "OPEN", createdById: "u-mgr", createdAt: days(-2.2), slaHours: 48 },
      { number: "REQ-SDR-0041", kind: "NEW_WORK", service: "INSULATION", orgId: "sadara", siteId: "jub", description: "Damaged jacketing on steam line SL-1204 at grade — replace 12 m and reseal.", status: "ACCEPTED", createdById: "u-sdr-rep", createdAt: days(-3), acceptedAt: days(-2.6), slaHours: 72, workOrderNo: "WO-JUB-2301" },
      { number: "REQ-SPM-0019", kind: "NEW_WORK", service: "FIREPROOFING", orgId: "saipem", siteId: "dmp", description: "Fireproofing damage at PR-2 column C4 from crane contact — patch repair, 6 m².", status: "CLOSED", createdById: "u-spm-rep", createdAt: days(-9), acceptedAt: days(-8.7), closedAt: days(-6), slaHours: 72, workOrderNo: "WO-DMP-2284" },
    ],
  });

  // ---------- photos on sites & some scaffolds ----------
  const SITE_PHOTO: Record<string, string> = { abq: "/img/site-plant.jpg", saf: "/img/site-offshore.jpg", ngh: "/img/site-gosp.jpg", jub: "/img/site-petrochem.jpg", jsb: "/img/site-utilities.jpg", dmp: "/img/site-port.jpg" };
  for (const [id, photo] of Object.entries(SITE_PHOTO)) await prisma.site.update({ where: { id }, data: { photo } });
  const scPhotos = ["/img/scaffold-1.jpg", "/img/scaffold-2.jpg", "/img/scaffold-3.jpg", "/img/scaffold-4.jpg"];
  const active = await prisma.scaffold.findMany({ where: { status: { not: "DISMANTLED" } }, orderBy: { id: "asc" } });
  for (const [i, s] of active.entries()) await prisma.scaffold.update({ where: { id: s.id }, data: { photo: s.type === "UNDERHUNG" ? "/img/scaffold-offshore.jpg" : scPhotos[i % scPhotos.length] } });
}
