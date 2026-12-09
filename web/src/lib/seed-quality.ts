// Quality history for the demo: NCRs closed over the past six months (so close-out times and cost of quality
// mean something) and more document revisions, certificates and transmittals.
import type { PrismaClient, ServiceLine } from "@prisma/client";

const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY);

export async function seedQuality(prisma: PrismaClient) {
  type N = [string, string, ServiceLine, string, string, string, string, string, string, number, number, number, number];
  // number, site, service, raisedBy, raisedName, title, severity, rootCause, correction, raised, due, closed, cost
  const hist: N[] = [
    ["NCR-ABQ-0003", "abq", "SCAFFOLDING", "CLIENT", "Aramco inspector", "Scaffold tag not signed at access point", "MINOR", "Tag holder missing on second access.", "Holder fitted, tag re-signed; daily tag walk added.", -170, -156, -160, 0],
    ["NCR-ABQ-0005", "abq", "INSULATION", "RGS", "RGS QA/QC", "Banding spacing above 300 mm on line 6\"-P-3011", "MINOR", "New crew not briefed on ITP step 3.", "Re-banded 14 m; toolbox talk on ITP.", -140, -126, -131, 600],
    ["NCR-ABQ-0007", "abq", "SCAFFOLDING", "CLIENT", "Aramco LP", "Ladder not extending 1 m above platform", "MAJOR", "Ladder cut short to clear pipe.", "Ladder replaced, access re-designed.", -118, -111, -113, 900],
    ["NCR-ABQ-0009", "abq", "INSULATION", "CLIENT", "Aramco inspector", "Inspection plugs missing on E-301 inlet", "MINOR", "Plugs not on material list.", "8 plugs fitted; added to standard kit.", -64, -50, -55, 1200],
    ["NCR-NGH-0002", "ngh", "SCAFFOLDING", "CLIENT", "Aramco inspector", "Base plates on loose sand at separator V-220", "MAJOR", "Sole boards omitted after sandstorm clean-up.", "Sole boards fitted, scaffold re-inspected.", -95, -88, -90, 700],
    ["NCR-NGH-0003", "ngh", "INSULATION", "RGS", "RGS QA/QC", "Mineral wool exposed to rain before cladding", "MAJOR", "Weather forecast not checked at shift start.", "Wet slabs replaced (22 m²); daily weather check in pre-start.", -60, -53, -54, 3400],
    ["NCR-SAF-0001", "saf", "SCAFFOLDING", "CLIENT", "Aramco offshore HSE", "Netting missing on deck-edge scaffold", "CRITICAL", "Netting removed for crane lift, not refitted.", "Refitted same shift; crane lift checklist updated.", -80, -78, -79, 400],
    ["NCR-JUB-0003", "jub", "INSULATION", "CLIENT", "Sadara QA inspector", "Vapour barrier gaps on cold line 4\"-C-220", "MAJOR", "Sealant cured below ambient limit.", "Barrier redone with heated sealant; ambient check added.", -75, -68, -66, 5200],
    ["NCR-JUB-0005", "jub", "SCAFFOLDING", "CLIENT", "Sadara security", "Scaffold erected without permit endorsement", "MAJOR", "Permit expired overnight, not re-endorsed.", "Work stopped, permit re-issued; permit expiry alert by agent.", -40, -33, -35, 0],
    ["NCR-JSB-0001", "jsb", "WATERPROOFING", "CLIENT", "SABIC engineer", "Membrane laps 70 mm (spec 100 mm) at parapet", "MAJOR", "Template not used by crew.", "Strip and re-lay 18 m; lap template mandatory.", -110, -103, -101, 2800],
    ["NCR-JSB-0002", "jsb", "WATERPROOFING", "RGS", "RGS QA/QC", "Primer applied on damp screed", "MINOR", "Moisture meter not used in early morning.", "Area re-primed after drying; moisture reading logged in ITP.", -50, -36, -42, 900],
    ["NCR-DMP-0001", "dmp", "FIREPROOFING", "THIRD_PARTY", "TPI inspector", "Surface profile below 50 µm on 3 beams", "MAJOR", "Abrasive reused beyond limit.", "Re-blasted; abrasive change log introduced.", -70, -63, -64, 4100],
    ["NCR-KHB-0001", "khb", "WATERPROOFING", "CLIENT", "KWD project HSE", "Torch used near stored timber", "CRITICAL", "Hot-work area not cleared.", "Hot work stopped; fire watch and 10 m clearance enforced.", -30, -28, -29, 0],
    ["NCR-KHB-0002", "khb", "SCAFFOLDING", "CLIENT", "KWD site engineer", "Facade ties missing at level 9", "MAJOR", "Ties removed for window install by another trade.", "Ties reinstated; coordination with facade contractor.", -15, -8, -9, 650],
  ];
  await prisma.ncr.createMany({
    data: hist.map(([number, siteId, service, raisedBy, raisedName, title, severity, rootCause, correction, raised, due, closed, costSar]) => ({
      number, siteId, service, raisedBy, raisedName, title, description: title, severity, status: "CLOSED", rootCause, correction, ref: "", raisedAt: days(raised), dueAt: days(due), closedAt: days(closed), costSar,
    })),
  });

  // more document history: revisions, certificates, transmittals, reports
  const D = (number: string, rev: string, siteId: string, service: ServiceLine | null, kind: string, title: string, status: string, author: string, issued: number, x: Partial<{ code: string; reviewer: string; reviewed: number; due: number; ref: string; url: string; sizeKb: number }> = {}) => ({
    number, rev, siteId, service, kind, title, status, author, issuedAt: days(issued), code: x.code ?? "", reviewer: x.reviewer ?? "", reviewedAt: x.reviewed !== undefined ? days(x.reviewed) : null, dueAt: x.due !== undefined ? days(x.due) : null, ref: x.ref ?? "", url: x.url ?? "", sizeKb: x.sizeKb ?? 760,
  });
  await prisma.docRecord.createMany({
    data: [
      D("RGS-ABQ-CRT-0004", "0", "abq", "INSULATION", "CERTIFICATE", "Mill certificates — mineral wool batch MW-2611", "APPROVED", "Joseph Mathew", -30, { code: "A", reviewer: "Sara Al-Ghamdi", reviewed: -28 }),
      D("RGS-ABQ-CRT-0005", "0", "abq", "SCAFFOLDING", "CERTIFICATE", "Third-party inspection — scaffold couplers lot 44", "APPROVED", "Ramesh Kumar", -45, { code: "A", reviewer: "Hassan Al-Zahrani", reviewed: -44 }),
      D("RGS-ABQ-TR-0021", "0", "abq", null, "TRANSMITTAL", "Transmittal — weekly scaffold register wk 48", "APPROVED", "Mariam Al-Shehri", -8, { code: "A", reviewer: "Sara Al-Ghamdi", reviewed: -8 }),
      D("RGS-ABQ-RPT-0031", "0", "abq", "SCAFFOLDING", "REPORT", "Monthly quality report — November", "APPROVED_COMMENTS", "Hesham Nabil", -7, { code: "B", reviewer: "Sara Al-Ghamdi", reviewed: -5 }),
      D("RGS-ABQ-MS-0006", "0", "abq", "SCAFFOLDING", "METHOD_STATEMENT", "Underhung scaffold under pipe rack PR-3", "IFR", "Sameer Khan", -2, { due: 3, reviewer: "Sara Al-Ghamdi" }),
      D("RGS-NGH-ITP-0004", "0", "ngh", "INSULATION", "ITP", "ITP — hot insulation H-101 outlet lines", "APPROVED", "Hesham Nabil", -64, { code: "A", reviewer: "Sara Al-Ghamdi", reviewed: -61 }),
      D("RGS-NGH-HO-0001", "0", "ngh", "INSULATION", "HANDOVER", "Handover dossier WP-NGH-GOSP2-001", "APPROVED", "Mariam Al-Shehri", -19, { code: "A", reviewer: "Sara Al-Ghamdi", reviewed: -18, ref: "WP-NGH-GOSP2-001" }),
      D("RGS-NGH-RPT-0008", "0", "ngh", "INSULATION", "REPORT", "Thermography survey H-101 at operating temperature", "APPROVED", "Hesham Nabil", -21, { code: "A", reviewer: "Hassan Al-Zahrani", reviewed: -20, ref: "WP-NGH-GOSP2-001" }),
      D("RGS-SAF-RA-0003", "1", "saf", "SCAFFOLDING", "RISK_ASSESSMENT", "Scaffold work over sea — deck edges", "APPROVED", "Nasser Al-Qahtani", -50, { code: "A", reviewer: "Aramco offshore HSE", reviewed: -47 }),
      D("RGS-SAF-RA-0003", "0", "saf", "SCAFFOLDING", "RISK_ASSESSMENT", "Scaffold work over sea — deck edges", "SUPERSEDED", "Nasser Al-Qahtani", -60, { code: "B", reviewer: "Aramco offshore HSE", reviewed: -56 }),
      D("RGS-JUB-MS-0004", "A", "jub", "INSULATION", "METHOD_STATEMENT", "Cold insulation with cellular glass", "SUPERSEDED", "Hesham Nabil", -72, { code: "C", reviewer: "Yousef Al-Otaibi", reviewed: -69 }),
      D("RGS-JUB-MS-0004", "B", "jub", "INSULATION", "METHOD_STATEMENT", "Cold insulation with cellular glass", "APPROVED_COMMENTS", "Hesham Nabil", -66, { code: "B", reviewer: "Yousef Al-Otaibi", reviewed: -62 }),
      D("RGS-JUB-CRT-0007", "0", "jub", "INSULATION", "CERTIFICATE", "Cellular glass data sheet & batch certificates", "APPROVED", "Joseph Mathew", -65, { code: "A", reviewer: "Sadara QA", reviewed: -63 }),
      D("RGS-JSB-ITP-0002", "0", "jsb", "WATERPROOFING", "ITP", "ITP — torch-on membrane roofs", "APPROVED", "Hesham Nabil", -120, { code: "A", reviewer: "SABIC engineer", reviewed: -116 }),
      D("RGS-DMP-ITP-0003", "1", "dmp", "FIREPROOFING", "ITP", "ITP — cementitious PFP", "APPROVED", "Hesham Nabil", -86, { code: "A", reviewer: "Marco Rossi", reviewed: -83 }),
      D("RGS-DMP-RPT-0014", "0", "dmp", "FIREPROOFING", "REPORT", "DFT survey PR-1 columns C1–C6", "IFR", "Hesham Nabil", -6, { due: -1, reviewer: "Marco Rossi", ref: "DMP-B4-PFP-0001" }),
      D("RGS-KHB-RA-0002", "0", "khb", "WATERPROOFING", "RISK_ASSESSMENT", "Hot work (torch-on) on podium roof", "APPROVED", "Nasser Al-Qahtani", -40, { code: "A", reviewer: "Dana Khalil", reviewed: -38 }),
      D("RGS-ABQ-PH-0212", "0", "abq", "SCAFFOLDING", "PHOTO", "E-301 bay birdcage — handover walk-down (12 photos)", "APPROVED", "Ramesh Kumar", -3, { url: "/img/scaffold-1.jpg", sizeKb: 11200, ref: "ABQ-P3-SC-0004" }),
      D("RGS-SAF-PH-0019", "0", "saf", "SCAFFOLDING", "PHOTO", "Deck scaffold after wind stand-down", "APPROVED", "Ramesh Kumar", -1, { url: "/img/scaffold-offshore.jpg", sizeKb: 8800, ref: "SAF-OP7-SC-0003" }),
      D("RGS-ABQ-PH-1001", "0", "abq", "INSULATION", "PHOTO", "Photo inspected by agent — 1 finding(s): tag ABQ-P3-INS-0001 read, cladding OK", "APPROVED", "Photo inspector agent (uploaded by Ahmed Al-Harbi)", -2, { url: "/img/photos/tag-on-cladding.jpg", sizeKb: 2100, ref: "ABQ-P3-INS-0001" }),
      D("RGS-ABQ-PH-1002", "0", "abq", "SCAFFOLDING", "PHOTO", "Photo inspected by agent — 2 finding(s): mobile tower outriggers, PPE", "APPROVED", "Photo inspector agent (uploaded by Hassan Al-Zahrani)", -5, { url: "/img/photos/ppe.jpg", sizeKb: 3300 }),
      D("RGS-KHB-PH-1001", "0", "khb", "WATERPROOFING", "PHOTO", "Photo inspected by agent — membrane lap check, no defect", "APPROVED", "Photo inspector agent (uploaded by Dana Khalil)", -3, { url: "/img/photos/wpf-flat.jpg", sizeKb: 2700 }),
      D("RGS-JUB-PH-0050", "0", "jub", "SCAFFOLDING", "PHOTO", "Reactor structure access — TA preparation", "APPROVED", "Ahmed Al-Harbi", -4, { url: "/img/site-petrochem.jpg", sizeKb: 7600 }),
    ],
  });
}
