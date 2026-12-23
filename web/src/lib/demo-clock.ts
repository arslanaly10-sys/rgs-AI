// The demo data was loaded on one day, but the gate, the crew boards and the home page all ask about "today".
// Once a day this carries the latest crew roster forward to today and moves today's open work permits onto
// today's shift, so the demo keeps working without a reload. It never touches closed permits or history,
// and it never removes anything.
import type { PrismaClient } from "@prisma/client";

const DAY = 86_400_000;
/** At most this many missing days are filled; older gaps start from here (pages look back up to 3 days). */
const MAX_FILL = 4;

const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

/** Days to add a roster for: every day after the latest roster day up to today, at most the last MAX_FILL. */
export function daysToFill(latest: Date | null, now: Date): Date[] {
  if (!latest) return [];
  const today = startOfDay(now);
  const out: Date[] = [];
  for (let d = MAX_FILL - 1; d >= 0; d--) {
    const day = new Date(today.getTime() - d * DAY);
    if (day.getTime() > startOfDay(latest).getTime()) out.push(day);
  }
  return out;
}

/** A permit raised for one shift whose shift is over and that nobody closed: moved onto today's shift. */
export function rollPermitWindow(p: { validFrom: Date; validTo: Date }, now: Date) {
  const today = startOfDay(now);
  const shift = Math.min(Math.max(p.validTo.getTime() - p.validFrom.getTime(), 3_600_000), DAY);
  return { validFrom: today, validTo: new Date(today.getTime() + shift) };
}

let doneFor = "";

export async function keepDemoCurrent(prisma: PrismaClient, now = new Date()) {
  const key = startOfDay(now).toISOString();
  if (doneFor === key) return;
  const today = startOfDay(now);
  await prisma.$transaction(async (tx) => {
    // one server at a time; the second finds the work done
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(726354)");
    const latest = await tx.crewAssignment.findFirst({ orderBy: { date: "desc" }, select: { date: true } });
    const fill = daysToFill(latest?.date ?? null, now);
    if (latest && fill.length) {
      const roster = await tx.crewAssignment.findMany({ where: { date: latest.date }, select: { siteId: true, workerId: true, supervisorId: true, shift: true } });
      await tx.crewAssignment.createMany({ data: fill.flatMap((date) => roster.map((r) => ({ ...r, date }))) });
    }
    // the gate demo's "expect GRANTED" person is enrolled for face and thumb (consent recorded), once
    const demoBio = await tx.worker.findUnique({ where: { empNo: "RGS-E1002" }, select: { id: true, biometricOptIn: true } });
    if (demoBio && !demoBio.biometricOptIn) {
      await tx.worker.update({ where: { id: demoBio.id }, data: { biometricOptIn: true } });
      await tx.consent.create({ data: { workerId: demoBio.id, purpose: "BIOMETRIC_ATTENDANCE", givenAt: today } });
    }
    // timesheets: copy the latest day's badge records to each missing past day (today fills from real badges)
    const lastTe = await tx.timeEntry.findFirst({ orderBy: { date: "desc" }, select: { date: true } });
    const teDays = daysToFill(lastTe?.date ?? null, now);
    if (lastTe && teDays.length) {
      const rows = await tx.timeEntry.findMany({ where: { date: lastTe.date }, select: { workerId: true, siteId: true, badgeIn: true, badgeOut: true, hours: true, status: true, flagReason: true } });
      await tx.timeEntry.createMany({ data: teDays.flatMap((date) => {
        const shift = date.getTime() - lastTe.date.getTime();
        const isToday = date.getTime() >= today.getTime();
        return rows
          .map((r) => ({ ...r, date, badgeIn: new Date(r.badgeIn.getTime() + shift), badgeOut: r.badgeOut ? new Date(r.badgeOut.getTime() + shift) : null, status: r.status === "FLAGGED" ? "FLAGGED" : "PENDING" }))
          // today: only people who have badged in by now, still on site until they badge out
          .filter((r) => !isToday || r.badgeIn <= now)
          .map((r) => (isToday && (!r.badgeOut || r.badgeOut > now) ? { ...r, badgeOut: null, hours: 0, flagReason: null } : r))
          // a past day: someone still "on site" in the source day badged out after a 10 h shift
          .map((r) => (!isToday && !r.badgeOut ? { ...r, badgeOut: new Date(r.badgeIn.getTime() + 10.5 * 3_600_000), hours: 10 } : r));
      }) });
    }
    const stale = await tx.permit.findMany({ where: { status: { in: ["ISSUED", "SUSPENDED", "REQUESTED"] }, validTo: { lt: today } } });
    for (const p of stale) {
      const w = rollPermitWindow(p, now);
      const gas = p.gasTestRequired && p.status === "ISSUED" ? new Date(Math.max(w.validFrom.getTime() + 5 * 60_000, Math.min(w.validFrom.getTime() + 6.2 * 3_600_000, now.getTime() - 30 * 60_000))) : p.gasTestAt;
      await tx.permit.update({ where: { id: p.id }, data: { ...w, gasTestAt: gas } });
    }
  }, { timeout: 20_000 });
  doneFor = key;
}
