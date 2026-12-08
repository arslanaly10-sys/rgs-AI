import { PrismaClient } from "@prisma/client";
import { seed } from "../src/lib/seed";
const prisma = new PrismaClient();
seed(prisma).then(() => { console.log("Seeded demo data"); return prisma.$disconnect(); }).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
