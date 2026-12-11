// The import template, as Excel or CSV, filled with two example rows for the first site the person can see.
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSession, isClient, visibleSiteIds } from "@/lib/session";
import { IMPORTERS, templateRows } from "@/lib/scaffold-import";
import { toCsv, writeXlsx } from "@/lib/sheet";

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || isClient(s) || !IMPORTERS.includes(s.user.role)) return new NextResponse("Not allowed", { status: 403 });
  const site = await prisma.site.findFirst({ where: { id: { in: await visibleSiteIds(s) } }, orderBy: { code: "asc" } });
  const rows = templateRows(site?.code ?? "ABQ-P3");
  if (req.nextUrl.searchParams.get("format") === "csv")
    return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="scaffold-register-template.csv"' } });
  return new NextResponse(Buffer.from(writeXlsx(rows, "Scaffolds")), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="scaffold-register-template.xlsx"' } });
}
