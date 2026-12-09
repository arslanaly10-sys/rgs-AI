// Used by the Vercel build: load the demo data only when the database is empty, so redeploys keep live changes.
import { PrismaClient } from "@prisma/client";
import { seed } from "../src/lib/seed";

const prisma = new PrismaClient();
(async () => {
  const users = await prisma.user.count().catch(() => 0);
  if (users > 0 && process.env.RGS_RESEED !== "1") { console.log(`Database has ${users} users — keeping data (set RGS_RESEED=1 to reload the demo).`); return; }
  await seed(prisma);
  console.log("Demo data loaded.");
})().finally(() => prisma.$disconnect());
