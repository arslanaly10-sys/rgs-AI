"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";

const RGS_FIELD = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"];

async function pkgFor(id: string) {
  const s = await requireSession();
  const p = await prisma.workPackage.findUniqueOrThrow({ where: { id }, include: { tests: true } });
  if (!(await visibleSiteIds(s)).includes(p.siteId)) throw new Error("Not your site");
  return { s, p };
}

export async function recordProgress(id: string, form: FormData) {
  const { s, p } = await pkgFor(id);
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) throw new Error("Supervisors record progress");
  const qty = Math.max(0, Number(form.get("qty") ?? 0));
  const manHours = Math.max(0, Number(form.get("manHours") ?? 0));
  if (!qty) return;
  if (p.status === "QA_HOLD") throw new Error("Package is on a QA hold point");
  const done = Math.min(p.plannedQty, p.doneQty + qty);
  await prisma.packageProgress.create({ data: { packageId: id, date: new Date(), qty, manHours, note: String(form.get("note") ?? ""), byId: s.user.id } });
  await prisma.workPackage.update({ where: { id }, data: { doneQty: done, status: p.status === "PLANNED" || p.status === "PERMIT_PENDING" ? "IN_PROGRESS" : p.status } });
  await audit(s, "PACKAGE_PROGRESS", "WorkPackage", id, { qty, manHours });
  revalidatePath(`/services/${id}`);
}

export async function recordTest(testId: string, form: FormData) {
  const s = await requireSession();
  if (!RGS_FIELD.includes(s.user.role)) throw new Error("RGS QC records tests");
  const t = await prisma.qaTest.findUniqueOrThrow({ where: { id: testId }, include: { package: { include: { tests: true } } } });
  const result = String(form.get("result")) === "FAIL" ? "FAIL" : "PASS";
  const value = String(form.get("value") ?? "").slice(0, 200);
  await prisma.qaTest.update({ where: { id: testId }, data: { result, value: value || (result === "PASS" ? "Within criteria" : "Out of criteria"), at: new Date(), byId: s.user.id } });
  // a failed hold point or failed test stops the package; a passed hold point awaiting client witness keeps it on hold
  const pkg = t.package;
  if (result === "FAIL") {
    await prisma.workPackage.update({ where: { id: pkg.id }, data: { status: "QA_HOLD", holdReason: `${t.name}: ${value || "failed"}` } });
  } else if (t.holdPoint && t.clientWitness) {
    await prisma.workPackage.update({ where: { id: pkg.id }, data: { status: "QA_HOLD", holdReason: `${t.name} passed — awaiting client witness sign-off` } });
  } else if (pkg.status === "QA_HOLD") {
    const others = pkg.tests.filter((x) => x.id !== testId);
    if (!others.some((x) => x.result === "FAIL" || (x.result === "PASS" && x.clientWitness && !x.witnessedBy))) {
      await prisma.workPackage.update({ where: { id: pkg.id }, data: { status: pkg.doneQty >= pkg.plannedQty ? "COMPLETED" : "IN_PROGRESS", holdReason: null } });
    }
  }
  await audit(s, result === "PASS" ? "QA_TEST_PASSED" : "QA_TEST_FAILED", "WorkPackage", pkg.id, { test: t.name, value });
  revalidatePath(`/services/${pkg.id}`);
}

export async function witnessTest(testId: string) {
  const s = await requireSession();
  const t = await prisma.qaTest.findUniqueOrThrow({ where: { id: testId }, include: { package: { include: { tests: true } } } });
  if (!(await visibleSiteIds(s)).includes(t.package.siteId)) throw new Error("Not your site");
  if (!isClient(s) || !["CLIENT_INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP"].includes(s.user.role)) throw new Error("Client witness only");
  if (t.result !== "PASS") throw new Error("Only a passed test can be witnessed");
  await prisma.qaTest.update({ where: { id: testId }, data: { witnessedBy: `${s.user.name} (${s.user.org.name})` } });
  const pending = t.package.tests.filter((x) => x.id !== testId && (x.result === "FAIL" || (x.result === "PASS" && x.clientWitness && !x.witnessedBy)));
  if (t.package.status === "QA_HOLD" && pending.length === 0) {
    await prisma.workPackage.update({ where: { id: t.packageId }, data: { status: t.package.doneQty >= t.package.plannedQty ? "COMPLETED" : "IN_PROGRESS", holdReason: null } });
  }
  await audit(s, "QA_TEST_WITNESSED", "WorkPackage", t.packageId, { test: t.name });
  revalidatePath(`/services/${t.packageId}`);
}

export async function setPackageStatus(id: string, status: "IN_PROGRESS" | "COMPLETED") {
  const { s, p } = await pkgFor(id);
  if (!["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role)) throw new Error("Not allowed");
  if (status === "COMPLETED" && p.tests.some((t) => t.result !== "PASS")) throw new Error("All ITP tests must pass before completion");
  await prisma.workPackage.update({ where: { id }, data: { status, holdReason: null } });
  await audit(s, "PACKAGE_STATUS", "WorkPackage", id, { status });
  revalidatePath(`/services/${id}`);
}

export async function acceptHandover(id: string) {
  const { s, p } = await pkgFor(id);
  if (!isClient(s) || !(s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver")) throw new Error("Client approver accepts handover");
  if (p.status !== "COMPLETED") throw new Error("Package is not complete");
  const catA = await prisma.punchItem.count({ where: { packageId: id, category: "A", status: { not: "VERIFIED" } } });
  if (catA) throw new Error(`${catA} category A punch item(s) must be verified before handover`);
  await prisma.workPackage.update({ where: { id }, data: { status: "HANDED_OVER", handedOverAt: new Date(), handedOverBy: `${s.user.name} (${s.user.org.name})` } });
  await prisma.outboxMessage.create({ data: { channel: "EMAIL", to: "Omar Al-Qahtani (RGS operations)", subject: `${p.number} handed over`, body: `${s.user.name} accepted handover of ${p.title}.` } });
  await audit(s, "PACKAGE_HANDED_OVER", "WorkPackage", id);
  revalidatePath(`/services/${id}`);
  revalidatePath("/services");
}
