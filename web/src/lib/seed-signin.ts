// Web sign-in for the sample accounts: every account gets the demo password; RGS and the Aramco client
// require two-step, so their people start with an authenticator enrolled (the sign-in page shows the demo codes).
import type { PrismaClient } from "@prisma/client";
import { hashPin } from "./security";
import { DEMO_PASSWORD, hashRecovery, newRecoveryCodes, newTotpSecret, seal } from "./twostep";

export const TWO_STEP_ORGS = ["rgs", "aramco"];

export async function seedSignIn(prisma: PrismaClient) {
  const passwordHash = hashPin(DEMO_PASSWORD), now = new Date();
  await prisma.user.updateMany({ data: { passwordHash, passwordSetAt: now } });
  await prisma.organization.updateMany({ where: { id: { in: TWO_STEP_ORGS } }, data: { requireTwoStep: true } });
  const enrol = await prisma.user.findMany({ where: { orgId: { in: TWO_STEP_ORGS } }, select: { id: true } });
  for (const u of enrol) {
    await prisma.user.update({ where: { id: u.id }, data: { totpSecret: seal(newTotpSecret()), totpOn: now, totpLastStep: 0, recoveryHashes: newRecoveryCodes().map(hashRecovery) } });
  }
}
