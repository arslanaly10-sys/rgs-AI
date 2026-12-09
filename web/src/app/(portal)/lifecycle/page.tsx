import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, PageHeader, Pill, Kpi, fmtDate } from "@/components/ui";
import { SiteChips } from "@/components/blocks";
import { PHASES, OWNER_LABEL } from "@/lib/phases";
import { setMobItem } from "@/app/actions/delivery";
import { none } from "@/lib/i18n";

const TONE = { OPEN: "neutral", IN_PROGRESS: "info", DONE: "good", BLOCKED: "bad", NA: "neutral" } as const;

export default async function Lifecycle({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, orderBy: { code: "asc" } });
  const { site: pick } = await searchParams;
  const cur = sites.find((x) => x.id === pick) ?? sites[0];
  const all = await prisma.mobilisationItem.findMany({ where: { siteId: { in: siteIds } }, orderBy: { sort: "asc" } });
  const items = all.filter((m) => m.siteId === cur?.id);
  const viewOnly = s.user.clientRole === "owner_viewer" || s.user.role === "CLIENT_INSPECTOR";
  const canAct = (owner: string) => (client ? owner !== "RGS" && !viewOnly : ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "STOREKEEPER"].includes(s.user.role));
  const pctOf = (list: typeof all) => {
    const live = list.filter((m) => m.status !== "NA");
    return live.length ? Math.round((live.filter((m) => m.status === "DONE").length / live.length) * 100) : 100;
  };
  const blocked = all.filter((m) => m.status === "BLOCKED");
  const clientOpen = all.filter((m) => m.owner === "CLIENT" && m.status !== "DONE" && m.status !== "NA" && m.dueAt && m.dueAt < new Date());
  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Before, during, after", "قبل, أثناء, بعد")}
        sub={L(
          "One checklist per project from contract award to retention release, with who owns each step. Client steps are yours to tick here; RGS steps update themselves from the portal (tags printed, crew deployed, punch cleared).",
          "قائمة واحدة لكل مشروع من الترسية حتى الإفراج عن المحتجزات، مع مالك كل خطوة. خطوات العميل تؤشرونها هنا؛ وخطوات RGS تتحدث تلقائياً من البوابة.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Projects", "المشاريع")} value={String(sites.length)} />
        <Kpi label={L("Steps complete", "الخطوات المنجزة")} value={`${pctOf(all)} %`} />
        <Kpi label={L("Blocked", "متوقفة")} value={String(blocked.length)} tone={blocked.length ? "bad" : "good"} />
        <Kpi label={L("Client steps overdue", "خطوات العميل المتأخرة")} value={String(clientOpen.length)} tone={clientOpen.length ? "warn" : "good"} />
      </div>
      <Card title={L("All projects by phase", "كل المشاريع حسب المرحلة")}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted"><th className="p-2 text-start">{L("Project", "المشروع")}</th>{PHASES.map((p) => <th key={p.id} className="p-2 text-start">{p.short[ar ? 1 : 0]}</th>)}</tr></thead>
            <tbody>
              {sites.map((site) => (
                <tr key={site.id} className={`border-t border-line ${site.id === cur?.id ? "bg-brand/5" : ""}`}>
                  <td className="p-2"><Link href={`/lifecycle?site=${site.id}`} className="font-mono text-xs text-brand">{site.code}</Link><div className="text-xs text-muted">{ar ? site.nameAr : site.name}</div></td>
                  {PHASES.map((p) => {
                    const list = all.filter((m) => m.siteId === site.id && m.phase === p.id);
                    const v = pctOf(list);
                    const bad = list.some((m) => m.status === "BLOCKED");
                    const cur = site.phase === p.id;
                    return (
                      <td key={p.id} className="p-2 align-middle">
                        <div className="h-2 w-full min-w-16 overflow-hidden rounded bg-slate-100" title={`${v} %`}>
                          <div className={`h-full ${bad ? "bg-tred" : v === 100 ? "bg-tgreen" : "bg-brand"}`} style={{ width: `${list.length ? v : 0}%` }} />
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted">{list.length ? `${v} %` : none(s.lang)}{cur && <span className="ms-1 font-semibold text-brand">● {L("now", "الآن")}</span>}</div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {cur && (
        <>
          <SiteChips sites={sites} current={cur.id} base="/lifecycle" lang={s.lang} />
          <div className="grid gap-4 lg:grid-cols-2">
            {PHASES.map((p) => {
              const list = items.filter((m) => m.phase === p.id);
              if (!list.length) return null;
              return (
                <Card key={p.id} title={`${ar ? p.ar : p.en}, ${pctOf(list)} %`}>
                  <p className="mb-2 text-xs text-muted">{p.hint[ar ? 1 : 0]}</p>
                  <ul className="divide-y divide-line">
                    {list.map((m) => (
                      <li key={m.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                        <span className="w-12 font-mono text-[11px] text-muted">{m.code}</span>
                        <div className="min-w-0 flex-1">
                          <div>{ar && m.titleAr ? m.titleAr : m.title}</div>
                          <div className="text-xs text-muted">
                            {OWNER_LABEL[m.owner]?.[ar ? 1 : 0]}
                            {m.dueAt && m.status !== "DONE" && <>, {L("due", "الموعد")} {fmtDate(m.dueAt, s.lang)}</>}
                            {m.doneAt && <>, {fmtDate(m.doneAt, s.lang)}</>}
                            {m.evidence && <>, {m.evidence}</>}
                          </div>
                        </div>
                        <Pill tone={TONE[m.status as keyof typeof TONE] ?? "neutral"}>{m.status.replaceAll("_", " ").toLowerCase()}</Pill>
                        {canAct(m.owner) && m.status !== "DONE" && (
                          <div className="flex gap-1">
                            <form action={setMobItem.bind(null, m.id, "DONE")}><Btn variant="secondary">{L("Done", "تم")}</Btn></form>
                            {m.status !== "BLOCKED" && <form action={setMobItem.bind(null, m.id, "BLOCKED")}><Btn variant="ghost">{L("Blocked", "متوقف")}</Btn></form>}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
