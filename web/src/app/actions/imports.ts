"use server";
// Scaffold register import. "Check" reads the file and reports every row; "Import" reads the same file again,
// re-checks it and saves only the rows without problems. Nothing the browser says about the rows is trusted.
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, isClient, visibleSiteIds } from "@/lib/session";
import { audit } from "@/lib/audit";
import { recomputeAlerts } from "@/lib/alerts";
import { readSheet } from "@/lib/sheet";
import { checkRows, IMPORTERS, MAX_ROWS, type RowResult } from "@/lib/scaffold-import";

export type ImportState = {
  error?: string;
  fileName?: string;
  rows?: RowResult[];
  count?: { NEW: number; UPDATE: number; SAME: number; ERROR: number };
  missing?: { en: string; ar: string }[];
  cut?: number;
  done?: { created: number; updated: number; skipped: number };
} | null;

async function load(fd: FormData) {
  const s = await requireSession();
  if (isClient(s) || !IMPORTERS.includes(s.user.role)) throw new Error("Not allowed");
  const ar = s.lang === "ar";
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { s, error: ar ? "اختر ملف CSV أو Excel أولاً." : "Choose a CSV or Excel file first." };
  let rows: string[][];
  try { rows = readSheet(file.name, new Uint8Array(await file.arrayBuffer())); }
  catch (e) { return { s, error: ar ? `تعذرت قراءة الملف: ${(e as Error).message}` : `Could not read the file: ${(e as Error).message}` }; }
  if (rows.length < 2) return { s, error: ar ? "الملف لا يحتوي صفوفاً تحت العناوين." : "The file has no rows under the header." };
  const ids = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: ids } }, select: { id: true, code: true }, orderBy: { code: "asc" } });
  const tags = rows.slice(1).map((r) => r.join(" ").toUpperCase());
  const existing = await prisma.scaffold.findMany({
    where: { tagNo: { in: rows.slice(1).flatMap((r) => r.map((c) => c.trim().toUpperCase())).filter((c) => /^[A-Z0-9][A-Z0-9-]{2,39}$/.test(c)) } },
    select: { tagNo: true, siteId: true, type: true, system: true, location: true, locationAr: true, heightM: true, volumeM3: true, loadClass: true, permitNo: true, workOrderNo: true },
  });
  const { results, missing } = checkRows(rows, sites, existing);
  return { s, file, results, missing, cut: Math.max(0, tags.length - MAX_ROWS) };
}

const tally = (rows: RowResult[]) => ({ NEW: 0, UPDATE: 0, SAME: 0, ERROR: 0, ...Object.fromEntries((["NEW", "UPDATE", "SAME", "ERROR"] as const).map((k) => [k, rows.filter((r) => r.action === k).length])) }) as NonNullable<NonNullable<ImportState>["count"]>;

export async function checkImport(_: ImportState, fd: FormData): Promise<ImportState> {
  const r = await load(fd);
  if ("error" in r) return { error: r.error };
  return { fileName: r.file.name, rows: r.results, count: tally(r.results), missing: r.missing, cut: r.cut };
}

export async function runImport(_: ImportState, fd: FormData): Promise<ImportState> {
  const r = await load(fd);
  if ("error" in r) return { error: r.error };
  if (r.missing.length) return { fileName: r.file.name, rows: [], count: tally([]), missing: r.missing };
  const ok = r.results.filter((x) => x.action === "NEW" || x.action === "UPDATE");
  const now = new Date();
  await prisma.$transaction(ok.map((x) => {
    const c = x.clean!;
    const fields = { type: c.type, system: c.system, location: c.location, locationAr: c.locationAr, heightM: c.heightM, volumeM3: c.volumeM3, loadClass: c.loadClass, ...(c.permitNo ? { permitNo: c.permitNo } : {}), ...(c.workOrderNo ? { workOrderNo: c.workOrderNo } : {}) };
    if (x.action === "UPDATE") return prisma.scaffold.update({ where: { tagNo: c.tagNo }, data: fields });
    const standing = c.status === "Standing";
    return prisma.scaffold.create({
      data: {
        id: c.tagNo.toLowerCase(), tagNo: c.tagNo, siteId: c.siteId, ...fields,
        status: c.status === "Requested" ? "REQUESTED" : c.status === "Dismantled" ? "DISMANTLED" : "INSPECTION_PENDING",
        tagColor: "NONE", inUse: false, inspectionDue: standing,
        inspectionReason: standing ? "Imported from an existing register: needs an RGS inspection before it is tagged" : null,
        dismantledAt: c.status === "Dismantled" ? now : null, requestedBy: r.s.user.name,
      },
    });
  }));
  const created = ok.filter((x) => x.action === "NEW").length, updated = ok.length - created, skipped = r.results.filter((x) => x.action === "ERROR").length;
  await audit(r.s, "SCAFFOLDS_IMPORTED", "Scaffold", r.file.name.slice(0, 80), { created, updated, skipped, unchanged: r.results.length - ok.length - skipped });
  await recomputeAlerts(prisma);
  revalidatePath("/scaffolds");
  return { fileName: r.file.name, done: { created, updated, skipped }, rows: r.results.filter((x) => x.action === "ERROR"), count: tally(r.results) };
}
