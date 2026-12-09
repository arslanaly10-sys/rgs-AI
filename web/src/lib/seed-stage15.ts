// Support desk and business-development history so the pages open on a lived-in state.
import type { PrismaClient } from "@prisma/client";
import { SLA_HOURS, ASSIGNEE, type TicketMsg } from "./support";

const H = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * H);
export const STAGE15_TABLES = ["supportTicket", "opportunity"] as const;

export async function seedStage15(prisma: PrismaClient) {
  type T = [string, string, string | null, string, string, string, string, string, number, number | null, number | null, number | null, string[]];
  // number, org, site, channel, category, priority, subject, raisedBy, ageHours, firstResponseAfterH, resolvedAfterH, rating, extra RGS replies
  const rows: T[] = [
    ["TCK-2026-0141", "aramco", "abq", "PORTAL", "SITE", "P2", "Platform 3 handrail loose after the night shift — please re-inspect before 07:00", "Hassan Al-Zahrani", 5, 0.3, null, null, ["Inspector Ramesh on his way, tag set to YELLOW until checked."]],
    ["TCK-2026-0140", "aramco", null, "EMAIL", "COMMERCIAL", "P3", "Need the October valuation backup sheets for our cost engineer", "Abeer Al-Qahtani", 26, 1.5, null, null, ["Backup pack attached on the valuation page; the hire-day detail export follows today."]],
    ["TCK-2026-0139", "aramco", "saf", "WHATSAPP", "ACCESS", "P2", "Two new riggers cannot pass the SAF-OP7 gate — badges show expired H2S", "Sara Al-Ghamdi", 30, 0.4, 6, 5, ["H2S refresher booked for 13:00; badges re-issued at 18:10."]],
    ["TCK-2026-0137", "sadara", "jub", "TEAMS", "SITE", "P1", "Scaffold SC-JUB-0042 partially struck without permit — area barricaded", "Yousef Al-Otaibi", 52, 0.2, 3, 5, ["Stop-work applied, crew stood down, incident INC raised. Re-erected and inspected 15:40."]],
    ["TCK-2026-0135", "sadara", "jub", "PORTAL", "DOCUMENTS", "P3", "Please re-issue the C-102 insulation ITP with our hold points", "Yousef Al-Otaibi", 80, 3, 30, 4, ["Rev C issued with Sadara hold points H3 and H5."]],
    ["TCK-2026-0133", "saipem", "dmp", "EMAIL", "PORTAL", "P4", "How do I add our site engineer to the portal?", "Marco Rossi", 100, 6, 9, 5, ["Your contract administrator can invite people from People & access — guide link sent."]],
    ["TCK-2026-0131", "dev", "khb", "PORTAL", "HSE", "P2", "Gondola on east elevation swaying in wind — confirm it is grounded", "Dana Khalil", 120, 0.5, 2, 4, ["Gondola grounded and tagged out; wind 41 km/h above limit. Supplier replacing the damaged hoist."]],
    ["TCK-2026-0128", "aramco", "ngh", "PHONE", "SITE", "P3", "Request extra 2-man crew for valve-box insulation next week", "Sara Al-Ghamdi", 170, 2, 40, 5, ["Crew of 2 confirmed from 14 Dec; quoted under the existing rate line INS-04."]],
    ["TCK-2026-0125", "sabic", "jsb", "EMAIL", "COMMERCIAL", "P3", "PO number missing on INV-RGS-26009", "SABIC AP team", 200, 8, 50, 3, ["Credit note and re-issue with PO 4500123456 sent through iSupplier."]],
    ["TCK-2026-0122", "aramco", "abq", "PORTAL", "PORTAL", "P3", "Arabic PDF report shows boxes instead of text", "Khalid Al-Mutairi", 260, 4, 70, 4, ["Font fix deployed; reports now embed the Arabic font."]],
    ["TCK-2026-0119", "dev", "khb", "WHATSAPP", "SITE", "P3", "Waterproofing on roof level 2 blistering at the drains", "Faris Al-Ghamdi", 330, 1, 96, 4, ["Moisture test done, 3 patches re-applied; NCR raised and closed with photos."]],
  ];
  await prisma.supportTicket.createMany({
    data: rows.map(([number, orgId, siteId, channel, category, priority, subject, raisedByName, age, fr, res, rating, replies]) => {
      const created = ago(age);
      const msgs: TicketMsg[] = [
        { at: created.toISOString(), from: raisedByName, side: "CLIENT", text: subject },
        { at: new Date(created.getTime() + Math.min(fr ?? 0.1, 0.05) * H).toISOString(), from: "Concierge agent", side: "AGENT", text: `Logged as ${priority} ${category.toLowerCase()} — assigned to ${ASSIGNEE[category]}. Target fix within ${SLA_HOURS[priority].resolve} h.` },
        ...replies.map((t, i) => ({ at: new Date(created.getTime() + ((fr ?? 1) + i * 2) * H).toISOString(), from: ASSIGNEE[category].split(" (")[0], side: "RGS" as const, text: t })),
      ];
      return {
        number, orgId, siteId, channel, category, priority, subject, raisedByName, raisedById: "seed", assignee: ASSIGNEE[category], slaHours: SLA_HOURS[priority].resolve, createdAt: created,
        firstResponseAt: fr === null ? null : new Date(created.getTime() + fr * H), resolvedAt: res === null ? null : new Date(created.getTime() + res * H),
        status: res !== null ? (rating ? "CLOSED" : "RESOLVED") : fr !== null ? "IN_PROGRESS" : "NEW", rating, messages: msgs,
      };
    }),
  });

  // sign-in history for client people (shown as "last activity" on People & access)
  const signins: [string, string, number][] = [["u-arc-rep", "Sara Al-Ghamdi", 2], ["u-arc-fin", "Abeer Al-Qahtani", 20], ["u-arc-insp", "Hassan Al-Zahrani", 5], ["u-arc-admin", "Khalid Al-Mutairi", 30], ["u-arc-exec", "Waleed Al-Shammari", 190], ["u-sdr-rep", "Yousef Al-Otaibi", 3], ["u-spm-rep", "Marco Rossi", 26], ["u-dev-adm", "Faris Al-Ghamdi", 8], ["u-dev-hse", "Dana Khalil", 50], ["u-own-rep", "Abdulaziz Al-Faraj", 400]];
  await prisma.auditLog.createMany({ data: signins.map(([userId, userName, h]) => ({ at: ago(h), userId, userName, tier: "COMMERCIAL" as const, action: "SIGN_IN_WEB", entity: "User", entityId: userId, detail: { method: "SSO" } })) });

  const CHECK = ["Saudi Aramco vendor registration (category)", "IKTVA score submitted", "Nitaqat band (Platinum / High Green)", "ZATCA & Zakat certificates valid", "ISO 9001 / 45001 / 14001 certificates", "HSE plan and last-3-year TRIR", "Scaffold inspector CITB / CISRS certificates", "Technical proposal and method statements", "Commercial: rates, hire and VO schedule", "Bid bond / bank guarantee"];
  const cl = (done: number) => CHECK.map((item, i) => ({ item, done: i < done }));
  const D = 86_400_000, inDays = (n: number) => new Date(Date.now() + n * D);
  type O = [string, string, string | null, string, string, number, number, string, number | null, string, string, number, string?];
  const opps: O[] = [
    ["OPP-26-031", "Saudi Aramco", "aramco", "Tanajib gas plant — 3-year scaffolding & insulation maintenance", "Scaffolding + insulation", 48_000_000, 45, "BID", 12, "Sameer Khan", "Ariba event", 7],
    ["OPP-26-030", "Sadara Chemical Company", "sadara", "2027 turnaround — Units 12 & 14 access and re-insulation", "Turnaround access", 14_500_000, 70, "NEGOTIATE", 5, "Omar Al-Qahtani", "Repeat client", 10],
    ["OPP-26-029", "SABIC", "sabic", "Jubail UB5 — heat-tracing and cladding replacement", "Insulation", 6_200_000, 35, "SUBMITTED", -3, "Tariq Mahmood", "Tender board", 10],
    ["OPP-26-028", "Ma'aden (sample)", null, "Ras Al-Khair phosphate — fireproofing (PFP) package", "Fireproofing", 9_800_000, 25, "QUALIFY", 30, "Omar Al-Qahtani", "Referral", 3],
    ["OPP-26-027", "Khobar Waterfront Developments (sample)", "dev", "Tower T2 façade access & waterproofing", "Waterproofing + access", 7_300_000, 60, "BID", 18, "Sameer Khan", "Portal request", 6],
    ["OPP-26-026", "Saipem (EPC)", "saipem", "Marjan offshore increment — rope access & scaffolding", "Offshore access", 21_000_000, 30, "QUALIFY", 40, "Fahad Al-Rashid", "Ariba event", 2],
    ["OPP-26-025", "Saudi Electricity Co. (sample)", null, "Qurayyah power plant outage — boiler scaffolding", "Scaffolding", 5_400_000, 15, "LEAD", null, "Omar Al-Qahtani", "Tender board", 0],
    ["OPP-26-022", "Saudi Aramco", "aramco", "Abqaiq Plant 3 — CUI inspection access (extension)", "Scaffolding", 3_900_000, 100, "WON", -40, "Sameer Khan", "Repeat client", 10],
    ["OPP-26-020", "SATORP (sample)", null, "Jubail refinery — insulation framework", "Insulation", 12_000_000, 0, "LOST", -60, "Tariq Mahmood", "Tender board", 10, "Price 7% above the winner; IKTVA score lower"],
    ["OPP-26-018", "Sadara Chemical Company", "sadara", "Cracker furnace re-refractory access", "Turnaround access", 2_800_000, 100, "WON", -75, "Omar Al-Qahtani", "Repeat client", 10],
  ];
  await prisma.opportunity.createMany({
    data: opps.map(([number, client, orgId, title, service, valueSar, probability, stage, due, owner, source, done, lostReason]) => ({
      number, client, orgId, title, service, valueSar, probability, stage, bidDue: due === null ? null : inDays(due), owner, source, checklist: cl(done), lostReason: lostReason ?? null,
      notes: stage === "BID" ? "Tender-writer agent drafted the technical volume from 14 past method statements; owner reviewing." : "",
    })),
  });
}
