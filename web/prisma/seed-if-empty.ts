// Used by the Vercel build: load the demo data only when the database is empty, so redeploys keep live changes.
import { PrismaClient } from "@prisma/client";
import { seed } from "../src/lib/seed";
import { seededTitleAr } from "../src/lib/seed-agents";
import { seedFinance } from "../src/lib/seed-history";
import { seedEstimates } from "../src/lib/seed-estimates";
import { seedManpower } from "../src/lib/seed-manpower";
import { seedDesigns } from "../src/lib/seed-designs";
import { recomputeAlerts } from "../src/lib/alerts";
import { seedSignIn } from "../src/lib/seed-signin";
import { seedTargets } from "../src/lib/seed-targets";
import { seedTransport } from "../src/lib/seed-transport";

const prisma = new PrismaClient();
(async () => {
  const users = await prisma.user.count().catch(() => 0);
  if (users > 0 && process.env.RGS_RESEED !== "1") {
    console.log(`Database has ${users} users, keeping data (set RGS_RESEED=1 to reload the demo).`);
    // Backfill Arabic titles on agent actions seeded before they were translated. Only fills empty ones.
    let filled = 0;
    for (const [title, titleAr] of seededTitleAr()) filled += (await prisma.agentAction.updateMany({ where: { title, titleAr: "" }, data: { titleAr } })).count;
    if (filled) console.log(`Filled Arabic titles on ${filled} agent actions.`);
    // The profit pages arrived after this database was seeded: add their cost ledger once. Nothing else changes.
    if ((await prisma.costEntry.count()) === 0) { await seedFinance(prisma); console.log("Added the cost ledger for the profit pages."); }
    if ((await prisma.estimate.count()) === 0) { await seedEstimates(prisma); console.log("Added the demo estimates."); }
    if ((await prisma.subcontractor.count()) === 0) { await seedManpower(prisma); console.log("Added the manpower plan and subcontractors."); }
    if ((await prisma.designEngineer.count()) === 0) { await seedDesigns(prisma); await recomputeAlerts(prisma); console.log("Added the scaffold design register."); }
    if ((await prisma.user.count({ where: { passwordHash: { not: null } } })) === 0) { await seedSignIn(prisma); console.log("Added passwords and two-step sign-in for the sample accounts."); }
    if ((await prisma.target.count()) === 0) { await seedTargets(prisma); console.log("Added the owner's starting targets."); }
    if ((await prisma.supplier.count()) === 0) { await seedTransport(prisma); console.log("Added the fleet, delivery notes, suppliers and purchase orders."); }
    // Alerts written before Arabic bodies existed: regenerate the rule-based ones (they are rebuilt from the records anyway).
    if ((await prisma.alert.count({ where: { kind: { startsWith: "AUTO_" }, bodyAr: "" } })) > 0) { await recomputeAlerts(prisma); console.log("Rebuilt the automatic alerts with Arabic wording."); }
    return;
  }
  await seed(prisma);
  console.log("Demo data loaded.");
})().finally(() => prisma.$disconnect());
