"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { savePages } from "@/lib/offline-client";

/** Save one site's scaffold pages and inspection forms on the phone before going out of signal. */
export function DownloadSite({ sites, ar }: { sites: { id: string; code: string; urls: string[] }[]; ar: boolean }) {
  const [ready, setReady] = useState(false);
  const [site, setSite] = useState(sites[0]?.id ?? "");
  const [state, setState] = useState<{ done: number; total: number; saved?: number } | null>(null);
  useEffect(() => setReady("caches" in window && "serviceWorker" in navigator), []);
  if (!ready || !sites.length) return null;
  const go = async () => {
    const s = sites.find((x) => x.id === site);
    if (!s) return;
    setState({ done: 0, total: s.urls.length });
    const saved = await savePages(s.urls, (done) => setState({ done, total: s.urls.length }));
    setState({ done: s.urls.length, total: s.urls.length, saved });
  };
  const busy = state && state.saved === undefined;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <select value={site} onChange={(e) => { setSite(e.target.value); setState(null); }} className="rounded border border-line bg-white px-2 py-1.5" aria-label={ar ? "الموقع" : "Site"}>
        {sites.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
      </select>
      <button type="button" onClick={go} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-surface disabled:opacity-50">
        <Download className="h-4 w-4" />{ar ? "تنزيل للعمل دون إشارة" : "Download for no signal"}
      </button>
      {state && <span role="status" className="text-muted">{busy ? (ar ? `جارٍ الحفظ ${state.done} من ${state.total}` : `Saving ${state.done} of ${state.total}`) : (ar ? `حُفظت ${state.saved} صفحة على هذا الهاتف` : `${state.saved} pages saved on this phone`)}</span>}
    </div>
  );
}
