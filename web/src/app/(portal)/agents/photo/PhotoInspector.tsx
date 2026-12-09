"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { inspectPhoto, undoAgentAction, type InspectResult } from "@/app/actions/agents";

type Demo = { id: string; file: string; title: string; site: string };
const SEV: Record<string, string> = { CRITICAL: "var(--tag-red-ink)", MAJOR: "var(--brand-accent-strong)", MINOR: "var(--tag-yellow-ink)", INFO: "var(--label-blue)" };
const KIND: Record<string, [string, string]> = { TAG: ["Tag", "بطاقة"], SCAFFOLD: ["Scaffold", "سقالة"], INSULATION: ["Insulation", "عزل"], FIREPROOFING: ["Fireproofing", "حماية حريق"], WATERPROOFING: ["Waterproofing", "عزل مائي"], PPE: ["PPE / safety", "السلامة"], DOCUMENT: ["Document", "وثيقة"], OK: ["OK", "سليم"] };

export function PhotoInspector({ demos, sites, lang, live, restricted }: { demos: Demo[]; sites: { id: string; code: string; name: string }[]; lang: string; live: boolean; restricted: boolean }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const [site, setSite] = useState(sites[0]?.id ?? "");
  const [img, setImg] = useState<string>("");
  const [res, setRes] = useState<InspectResult | null>(null);
  const [undone, setUndone] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();

  const run = (fd: FormData, preview: string) => {
    fd.set("siteId", site);
    setImg(preview); setRes(null); setUndone(new Set());
    start(async () => setRes(await inspectPhoto(fd)));
  };

  if (restricted) return <div className="rounded-xl border border-restricted/40 bg-restricted/10 p-4 text-sm">{L("Photos are not processed on restricted terminals — cameras are not allowed in these areas. Use the restricted-site ledger (portal, Ex reader, paper log).", "لا تتم معالجة الصور في الأجهزة المقيدة. استخدم سجل المواقع المقيدة.")}</div>;

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
      <div className="space-y-4">
        <label className="block text-sm">{L("Site", "الموقع")}
          <select value={site} onChange={(e) => setSite(e.target.value)} className="mt-1 w-full rounded-md border border-line px-2 py-1.5">{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select>
        </label>
        <div className="rounded-xl border border-dashed border-line bg-white p-4">
          <div className="text-sm font-medium">{L("Upload a photo", "ارفع صورة")}</div>
          <p className="text-xs text-muted">{live ? L("Live vision model (in-Kingdom endpoint).", "نموذج رؤية مباشر.") : L("Live vision is off on this demo (no API key) — use the samples below for the full flow.", "الرؤية المباشرة غير مفعلة — استخدم العينات.")}</p>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 text-xs" disabled={pending}
            onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.set("photo", f); run(fd, URL.createObjectURL(f)); }} />
        </div>
        <div>
          <div className="mb-2 text-sm font-medium">{L("Or try a sample site photo", "أو جرّب صورة نموذجية")}</div>
          <div className="grid grid-cols-2 gap-2">
            {demos.map((d) => (
              <button key={d.id} type="button" disabled={pending} onClick={() => { const fd = new FormData(); fd.set("demo", d.id); if (sites.some((s) => s.id === d.site)) setSite(d.site); fd.set("siteId", sites.some((s) => s.id === d.site) ? d.site : site); setImg(d.file); setRes(null); setUndone(new Set()); start(async () => setRes(await inspectPhoto(fd))); }}
                className="group overflow-hidden rounded-lg border border-line bg-white text-start hover:border-brand disabled:opacity-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.file} alt="" className="h-24 w-full object-cover" />
                <div className="p-1.5 text-xs">{d.title}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {!img && <div className="flex h-72 items-center justify-center rounded-xl border border-line bg-white text-sm text-muted">{L("The photo and what the agent finds will appear here.", "ستظهر الصورة والنتائج هنا.")}</div>}
        {img && (
          <div className="flex justify-center overflow-hidden rounded-xl border border-line bg-black">
            <div className="relative inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img} alt="" className="block max-h-[520px] w-auto" />
              {pending && <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white"><span className="animate-pulse">{L("Agent is looking…", "الوكيل يفحص…")}</span></div>}
              {res?.detections?.map((d, i) => d.box && (
                <div key={i} className="absolute rounded border-2" style={{ left: `${d.box[0] * 100}%`, top: `${d.box[1] * 100}%`, width: `${d.box[2] * 100}%`, height: `${d.box[3] * 100}%`, borderColor: SEV[d.severity] }}>
                  <span className={`absolute left-0 whitespace-nowrap rounded px-1 text-[11px] font-semibold text-white ${d.box[1] < 0.06 ? "top-0" : "-top-5"}`} style={{ background: SEV[d.severity] }}>{i + 1} · {KIND[d.kind]?.[ar ? 1 : 0]}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {res && (
          <div className="rounded-xl border border-line bg-white p-4">
            <div className={`text-sm ${res.ok ? "" : "text-tred"}`}>{res.message} {res.ok && <span className="ms-1 rounded bg-surface px-1.5 py-0.5 text-xs">{res.live ? L("live model", "نموذج مباشر") : L("scripted demo analysis", "تحليل تجريبي")}</span>}</div>
            <ol className="mt-3 space-y-3">
              {res.outcomes?.map((o, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: SEV[o.detection.severity] }}>{i + 1}</span>
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium">{o.detection.label}</div>
                    <div className="text-xs text-muted">{KIND[o.detection.kind]?.[ar ? 1 : 0]} · {o.detection.severity.toLowerCase()} · {Math.round(o.detection.confidence * 100)}%{o.detection.suggestion && ` · ${o.detection.suggestion}`}</div>
                    <div className={`mt-1 ${o.actionId && undone.has(o.actionId) ? "text-muted line-through" : "text-tgreen-strong"}`}>→ {o.did} {o.href && <Link href={o.href} className="text-brand">{L("open", "فتح")}</Link>}</div>
                  </div>
                  {o.actionId && !undone.has(o.actionId) && (
                    <button type="button" className="self-start rounded border border-line px-2 py-1 text-xs hover:bg-surface" onClick={() => start(async () => { await undoAgentAction(o.actionId!); setUndone((u) => new Set(u).add(o.actionId!)); })}>{L("Undo", "تراجع")}</button>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
