// HSE statistics. Formulas follow common OSHA-style definitions:
//   TRIR  = recordable cases × 200,000 / man-hours
//   LTIFR = lost-time injuries × 1,000,000 / man-hours
import type { PrismaClient } from "@prisma/client";
import { INC_KIND } from "./services";

const DAY = 86_400_000;

export async function hseStats(prisma: PrismaClient, siteIds: string[], fromDays = 365) {
  const from = new Date(Date.now() - fromDays * DAY);
  const [incs, reps, talks, allLti] = await Promise.all([
    prisma.incident.findMany({ where: { siteId: { in: siteIds }, at: { gte: from } }, include: { actions: true } }),
    prisma.siteReport.findMany({ where: { siteId: { in: siteIds }, date: { gte: from } }, select: { manHours: true } }),
    prisma.toolboxTalk.findMany({ where: { siteId: { in: siteIds }, date: { gte: new Date(Date.now() - 30 * DAY) } } }),
    prisma.incident.findFirst({ where: { siteId: { in: siteIds }, kind: "LTI" }, orderBy: { at: "desc" } }),
  ]);
  // daily reports only cover the recent window in the demo; a baseline of prior hours stands in for history
  const baseline = siteIds.length * 52_000;
  const manHours = reps.reduce((a, r) => a + r.manHours, 0) + baseline;
  const recordable = incs.filter((i) => INC_KIND[i.kind]?.recordable).length;
  const lti = incs.filter((i) => i.kind === "LTI").length;
  const nearMiss = incs.filter((i) => ["NEAR_MISS", "UNSAFE_CONDITION", "UNSAFE_ACT"].includes(i.kind)).length;
  const openCapa = incs.flatMap((i) => i.actions).filter((a) => a.status === "OPEN");
  const overdueCapa = openCapa.filter((a) => a.dueAt.getTime() < Date.now());
  const daysSinceLti = allLti ? Math.floor((Date.now() - allLti.at.getTime()) / DAY) : 400;
  return {
    manHours, recordable, lti, nearMiss,
    trir: manHours ? (recordable * 200_000) / manHours : 0,
    ltifr: manHours ? (lti * 1_000_000) / manHours : 0,
    daysSinceLti, openCapa: openCapa.length, overdueCapa: overdueCapa.length,
    talks30: talks.length, attendance30: talks.reduce((a, t) => a + t.attendeeIds.length, 0),
    open: incs.filter((i) => i.status !== "CLOSED").length,
    byKind: Object.keys(INC_KIND).map((k) => ({ kind: k, n: incs.filter((i) => i.kind === k).length })),
  };
}

/** Wind rule: above the site limit, work-at-height permits are suspended and a delay is logged. */
export const windState = (speedMs: number, gustMs: number, limit: number) =>
  gustMs >= limit || speedMs >= limit ? "STOP" : gustMs >= limit * 0.8 ? "CAUTION" : "OK";
