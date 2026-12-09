// Shared pieces for the client-delivery pages (commitments, dependencies, instructions).
import type { Commitment, Site } from "@prisma/client";
import { Btn, Pill, Table, Td, fmtDate } from "@/components/ui";
import { setCommitmentStatus } from "@/app/actions/delivery";

export const C_TONE = { OPEN: "info", AT_RISK: "warn", DONE: "good", MISSED: "bad" } as const;
export const C_LABEL: Record<string, [string, string]> = { OPEN: ["Open", "مفتوح"], AT_RISK: ["At risk", "معرض للخطر"], DONE: ["Done", "منجز"], MISSED: ["Missed", "فائت"] };
export const PARTY: Record<string, [string, string]> = { RGS: ["RGS", "RGS"], CLIENT: ["Client", "العميل"], THIRD_PARTY: ["Third party", "طرف ثالث"] };

export function daysLeft(d: Date) {
  return Math.round((d.getTime() - Date.now()) / 86_400_000);
}

export function DueCell({ due, done, lang }: { due: Date; done: boolean; lang: string }) {
  const n = daysLeft(due);
  const ar = lang === "ar";
  const txt = done ? "" : n < 0 ? (ar ? `متأخر ${-n} يوم` : `${-n} d late`) : n === 0 ? (ar ? "اليوم" : "today") : ar ? `بعد ${n} يوم` : `in ${n} d`;
  return (
    <span>
      {fmtDate(due, lang)}
      {txt && <span className={`ms-1 text-xs ${n < 0 ? "text-tred" : n <= 1 ? "text-amber-600" : "text-slate-500"}`}>({txt})</span>}
    </span>
  );
}

export function CommitmentTable({ rows, lang, canAct }: { rows: (Commitment & { site: Site })[]; lang: string; canAct: (c: Commitment) => boolean }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  return (
    <Table head={[L("Site", "الموقع"), L("What", "البند"), L("Owner", "المسؤول"), L("Due", "الموعد"), L("Status", "الحالة"), L("If late", "أثر التأخير"), ""]}>
      {rows.map((c) => (
        <tr key={c.id} id={c.id} className="border-t border-line">
          <Td><a href={`/projects/${c.siteId}`} className="font-mono text-xs text-brand">{c.site.code}</a></Td>
          <Td>
            <div className="font-medium">{c.title}</div>
            {c.ref && <div className="font-mono text-xs text-slate-500">{c.ref}</div>}
          </Td>
          <Td>{c.owner}<div className="text-xs text-slate-500">{PARTY[c.party]?.[ar ? 1 : 0]}</div></Td>
          <Td><DueCell due={c.dueAt} done={c.status === "DONE"} lang={lang} /></Td>
          <Td><Pill tone={C_TONE[c.status as keyof typeof C_TONE] ?? "neutral"}>{C_LABEL[c.status]?.[ar ? 1 : 0] ?? c.status}</Pill>{c.doneAt && <div className="text-xs text-slate-500">{fmtDate(c.doneAt, lang)}</div>}</Td>
          <Td className="max-w-xs text-xs text-slate-600">{c.impact}</Td>
          <Td>
            {canAct(c) && c.status !== "DONE" && (
              <div className="flex flex-col gap-1">
                <form action={setCommitmentStatus.bind(null, c.id, "DONE")}><Btn variant="secondary" className="w-full">{L("Mark done", "تم الإنجاز")}</Btn></form>
                {c.status !== "AT_RISK" && (
                  <form action={setCommitmentStatus.bind(null, c.id, "AT_RISK")} className="flex gap-1">
                    <input name="note" placeholder={L("why (optional)", "السبب (اختياري)")} className="w-28 rounded border border-line px-1 text-xs" />
                    <Btn variant="ghost">{L("At risk", "معرض للخطر")}</Btn>
                  </form>
                )}
              </div>
            )}
          </Td>
        </tr>
      ))}
    </Table>
  );
}
