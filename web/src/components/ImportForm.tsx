"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { FileSpreadsheet, Upload } from "lucide-react";
import { checkImport, runImport, type ImportState } from "@/app/actions/imports";
import { COLUMNS } from "@/lib/scaffold-import";

const SHOWN = 200;

/** Choose a file, see every row checked, then import the rows that passed. The file is read again on import. */
export function ImportForm({ ar }: { ar: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<ImportState>(null);
  const [busy, start] = useTransition();
  const L = (en: string, a: string) => (ar ? a : en);
  const send = (fn: typeof checkImport) => {
    if (!file) return;
    const fd = new FormData(); fd.set("file", file);
    start(async () => setState(await fn(null, fd)));
  };
  const c = state?.count, ready = (c?.NEW ?? 0) + (c?.UPDATE ?? 0);
  const col = (k: string) => { const x = COLUMNS.find((y) => y.key === k); return x ? (ar ? x.ar : x.en) : k; };
  const ACT: Record<string, [string, string, string]> = { NEW: ["New", "جديدة", "bg-emerald-50 text-emerald-800"], UPDATE: ["Update", "تحديث", "bg-sky-50 text-sky-800"], SAME: ["No change", "دون تغيير", "bg-surface text-muted"], ERROR: ["Problem", "مشكلة", "bg-red-50 text-red-800"] };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-line bg-white p-4">
        <FileSpreadsheet className="h-5 w-5 text-brand" />
        <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label={L("Spreadsheet file", "ملف الجدول")}
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setState(null); }} className="min-w-0 flex-1 text-sm" />
        <button type="button" disabled={!file || busy} onClick={() => send(checkImport)} className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium hover:border-brand disabled:opacity-50">{busy ? L("Reading…", "جارٍ القراءة…") : L("Check the file", "افحص الملف")}</button>
      </div>
      {state?.error && <p role="alert" className="text-sm font-medium text-tred">{state.error}</p>}
      {state?.missing && state.missing.length > 0 && (
        <p role="alert" className="text-sm font-medium text-tred">{L("These columns are missing from the header row: ", "هذه الأعمدة غير موجودة في صف العناوين: ")}{state.missing.map((m) => (ar ? m.ar : m.en)).join(ar ? "، " : ", ")}.</p>
      )}
      {state?.done && (
        <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          {L(`Imported from ${state.fileName}: ${state.done.created} new, ${state.done.updated} updated, ${state.done.skipped} skipped because of problems. New standing scaffolds are waiting for an RGS inspection before they get a tag.`,
            `استُورد من ${state.fileName}: ${state.done.created} جديدة، ${state.done.updated} محدّثة، ${state.done.skipped} تُركت بسبب مشكلات. السقالات القائمة الجديدة بانتظار فحص RGS قبل إصدار البطاقة.`)}{" "}
          <Link href="/scaffolds" className="underline">{L("Open Scaffold tags", "افتح بطاقات السقالات")}</Link>
        </p>
      )}
      {c && !state?.done && state?.rows && state.rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {(["NEW", "UPDATE", "SAME", "ERROR"] as const).map((k) => <span key={k} className={`rounded-full px-2.5 py-1 text-xs font-medium ${ACT[k][2]}`}>{ar ? ACT[k][1] : ACT[k][0]}: <span className="tabular">{c[k]}</span></span>)}
          <button type="button" disabled={!ready || busy} onClick={() => send(runImport)} className="ms-auto inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            <Upload className="h-4 w-4" />{ready ? L(`Import ${ready} ${ready === 1 ? "row" : "rows"}`, `استيراد ${ready} صف`) : L("Nothing to import", "لا شيء للاستيراد")}
          </button>
        </div>
      )}
      {c && c.ERROR > 0 && !state?.done && <p className="text-xs text-muted">{L("Rows with problems are left out. Fix them in the file and check it again, or import the rest now.", "تُترك الصفوف التي فيها مشكلات. أصلحها في الملف وافحصه مجدداً، أو استورد الباقي الآن.")}</p>}
      {(state?.cut ?? 0) > 0 && <p className="text-xs text-tred">{L(`Only the first 2000 rows are read; ${state!.cut} more were left out.`, `تُقرأ أول 2000 صف فقط؛ تُرك ${state!.cut} صفاً.`)}</p>}
      {state?.rows && state.rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="w-full text-sm">
            <thead className="bg-surface text-xs text-muted"><tr><th className="px-3 py-2 text-start">{L("Line", "السطر")}</th><th className="px-3 py-2 text-start">{L("Tag", "البطاقة")}</th><th className="px-3 py-2 text-start">{L("Result", "النتيجة")}</th><th className="px-3 py-2 text-start">{L("Details", "التفاصيل")}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[...state.rows].sort((a, b) => Number(b.action === "ERROR") - Number(a.action === "ERROR") || a.line - b.line).slice(0, SHOWN).map((r) => (
                <tr key={r.line} className="align-top">
                  <td className="px-3 py-2 tabular">{r.line}</td>
                  <td className="px-3 py-2"><bdi dir="ltr" className="font-mono text-xs">{r.tagNo || "?"}</bdi></td>
                  <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ACT[r.action][2]}`}>{ar ? ACT[r.action][1] : ACT[r.action][0]}</span></td>
                  <td className="px-3 py-2 text-xs">{r.problems.length ? <ul className="list-disc ps-4 text-red-800">{r.problems.map((p, i) => <li key={i}>{ar ? p.ar : p.en}</li>)}</ul> : r.changes.length ? L(`Changes: ${r.changes.map(col).join(", ")}`, `تتغير: ${r.changes.map(col).join("، ")}`) : r.action === "NEW" ? L(`${r.clean?.status === "Standing" ? "Standing, needs an RGS inspection" : r.clean?.status === "Requested" ? "Requested" : "Dismantled"}`, r.clean?.status === "Standing" ? "قائمة، تحتاج فحص RGS" : r.clean?.status === "Requested" ? "مطلوبة" : "مفككة") : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {state.rows.length > SHOWN && <p className="px-3 py-2 text-xs text-muted">{L(`Showing ${SHOWN} of ${state.rows.length} rows, problems first.`, `يُعرض ${SHOWN} من ${state.rows.length} صفاً، المشكلات أولاً.`)}</p>}
        </div>
      )}
    </div>
  );
}
