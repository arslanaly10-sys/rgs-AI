import Link from "next/link";
import { Plus, QrCode, FileUp } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, label, none } from "@/lib/i18n";
import { Btn, Card, PageHeader, Pill, Table, Td, TagPill, fmtDate, Empty } from "@/components/ui";
import { DownloadSite } from "@/components/DownloadSite";

export default async function Scaffolds({ searchParams }: { searchParams: Promise<{ site?: string; tag?: string; status?: string; q?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const siteIds = await visibleSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  const where: Prisma.ScaffoldWhereInput = { siteId: sp.site && siteIds.includes(sp.site) ? sp.site : { in: siteIds } };
  if (sp.tag) where.tagColor = sp.tag as Prisma.EnumTagColorFilter["equals"];
  if (sp.status === "open") where.status = { not: "DISMANTLED" };
  else if (sp.status) where.status = sp.status as Prisma.EnumScaffoldStatusFilter["equals"];
  if (sp.q) where.OR = [{ tagNo: { contains: sp.q, mode: "insensitive" } }, { location: { contains: sp.q, mode: "insensitive" } }];
  const list = await prisma.scaffold.findMany({ where, include: { site: true }, orderBy: [{ siteId: "asc" }, { tagNo: "asc" }] });
  const now = new Date();
  const q = (k: string, v?: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, x]) => x) as [string, string][]);
    if (v) p.set(k, v); else p.delete(k);
    return `/scaffolds?${p.toString()}`;
  };
  // pages a field user takes out of signal: the site list, each standing scaffold and, for inspectors, its form
  const standing = isClient(s) ? [] : await prisma.scaffold.findMany({ where: { siteId: { in: siteIds }, status: { not: "DISMANTLED" } }, select: { id: true, siteId: true } });
  const offline = sites.filter((x) => standing.some((y) => y.siteId === x.id)).map((x) => ({ id: x.id, code: x.code, urls: ["/scaffolds", `/scaffolds?site=${x.id}`, ...standing.filter((y) => y.siteId === x.id).flatMap((y) => [`/scaffolds/${y.id}`, ...(s.user.role === "INSPECTOR" ? [`/scaffolds/${y.id}/inspect`] : [])])] }));
  const canRequest = !["STOREKEEPER", "HR", "CLIENT_INSPECTOR"].includes(s.user.role);
  return (
    <>
      <PageHeader
        title={t("scaffolds")}
        sub={ar ? "دورة حياة البطاقات حسب قواعد GI 8.001 (نسخة تجريبية)" : "Tag lifecycle per GI 8.001-style rules (demo)"}
        actions={<>
          <DownloadSite sites={offline} ar={ar} />
          <Btn href="/scaffolds/scan" variant="secondary"><QrCode className="h-4 w-4" />{t("scan")}</Btn>
          {["ADMIN", "RGS_MANAGER"].includes(s.user.role) && <Btn href="/scaffolds/import" variant="secondary"><FileUp className="h-4 w-4" />{ar ? "استيراد من جدول" : "Import from a spreadsheet"}</Btn>}
          {canRequest && <Btn href="/scaffolds/new"><Plus className="h-4 w-4" />{t("requestScaffold")}</Btn>}
        </>}
      />
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <Link href={q("site")} className={`rounded-full px-2.5 py-1 ${!sp.site ? "bg-brand text-white" : "bg-surface"}`}>{t("all")}</Link>
          {sites.map((x) => <Link key={x.id} href={q("site", x.id)} className={`rounded-full px-2.5 py-1 ${sp.site === x.id ? "bg-brand text-white" : "bg-surface"}`}>{x.code}</Link>)}
          <span className="mx-2 h-4 w-px bg-line" />
          {["GREEN", "YELLOW", "RED", "NONE"].map((c) => <Link key={c} href={q("tag", sp.tag === c ? undefined : c)} className={sp.tag === c ? "ring-2 ring-brand rounded" : ""}><TagPill color={c} text={label(c, s.lang)} /></Link>)}
          <form className="ms-auto"><input name="q" defaultValue={sp.q} placeholder={t("search")} className="rounded-md border border-line px-2 py-1" />{sp.site && <input type="hidden" name="site" value={sp.site} />}</form>
        </div>
        {list.length === 0 ? <Empty>{none(s.lang)}</Empty> : (
          <Table head={[t("tag"), t("site"), t("type"), t("location"), t("status"), t("tag"), t("expires"), ""]}>
            {list.map((x) => {
              const expired = x.inUse && x.tagExpiresAt && x.tagExpiresAt < now;
              const soon = x.inUse && x.tagExpiresAt && !expired && x.tagExpiresAt.getTime() - now.getTime() < 2 * 86_400_000;
              return (
                <tr key={x.id} className={expired ? "bg-red-50" : ""}>
                  <Td><Link href={`/scaffolds/${x.id}`} className="font-mono text-xs font-semibold text-brand">{x.tagNo}</Link></Td>
                  <Td>{x.site.code}</Td>
                  <Td>{label(x.type, s.lang)}</Td>
                  <Td className="max-w-56 truncate">{ar ? x.locationAr : x.location}</Td>
                  <Td>{label(x.status, s.lang)}{x.status === "ERECTING" && !x.designApproved && <> <Pill tone="bad">{t("designPending")}</Pill></>}</Td>
                  <Td><TagPill color={x.tagColor} text={label(x.tagColor, s.lang)} />{x.inspectionDue && <> <Pill tone="warn">{ar ? "إعادة فحص" : "re-inspect"}</Pill></>}</Td>
                  <Td className={expired ? "font-semibold text-tred-ink" : soon ? "font-semibold text-tyellow-ink" : ""}>{fmtDate(x.tagExpiresAt, s.lang)}{expired && (ar ? " (منتهية وقيد الاستخدام)" : " (expired, in use)")}</Td>
                  <Td>{s.user.role === "INSPECTOR" && x.status !== "DISMANTLED" && x.designApproved && <Link href={`/scaffolds/${x.id}/inspect`} className="text-xs font-medium text-brand">{t("inspect")}</Link>}</Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
