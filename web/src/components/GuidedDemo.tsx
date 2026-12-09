"use client";
import { useState, useTransition } from "react";
import { PlayCircle, X, ChevronLeft, ChevronRight } from "lucide-react";
import { GUIDE } from "@/lib/guide";
import { goToStep } from "@/app/actions/auth";

export function GuidedDemo({ step, lang }: { step: number; lang: "en" | "ar" }) {
  const [open, setOpen] = useState(step >= 0);
  const [pending, start] = useTransition();
  const L = lang === "ar" ? { title: "عرض موجّه: يوم في الموقع", start: "ابدأ", next: "التالي", back: "السابق", end: "إنهاء", of: "من" } : { title: "Guided demo: a day on site", start: "Start", next: "Next", back: "Back", end: "Finish", of: "of" };
  const cur = step >= 0 && step < GUIDE.length ? GUIDE[step] : null;
  return (
    <>
      <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 rounded-md bg-accent-strong px-2.5 py-1 text-xs font-semibold text-white hover:bg-accent-strong/90">
        <PlayCircle className="h-3.5 w-3.5" />{lang === "ar" ? "عرض موجّه" : "Guided demo"}
      </button>
      {open && (
        <div className="fixed bottom-4 end-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <div className="text-sm font-semibold">{L.title}</div>
            <button onClick={() => setOpen(false)} aria-label="close"><X className="h-4 w-4 text-muted" /></button>
          </div>
          <div className="p-4">
            {cur ? (
              <>
                <div className="text-[11px] font-medium text-accent">{step + 1} {L.of} {GUIDE.length}</div>
                <div className="mt-1 text-sm font-semibold">{cur[lang].title}</div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{cur[lang].text}</p>
              </>
            ) : (
              <ol className="list-decimal space-y-1 ps-4 text-xs text-muted">
                {GUIDE.map((g, i) => <li key={i}>{g[lang].title}</li>)}
              </ol>
            )}
            <div className="mt-4 flex items-center justify-between">
              <button disabled={pending || step <= 0} onClick={() => start(() => goToStep(step - 1))} className="inline-flex items-center gap-1 text-xs text-muted disabled:opacity-40">
                <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />{L.back}
              </button>
              {step < GUIDE.length - 1 ? (
                <button disabled={pending} onClick={() => start(() => goToStep(step + 1))} className="inline-flex items-center gap-1 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white">
                  {cur ? L.next : L.start}<ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </button>
              ) : (
                <button disabled={pending} onClick={() => start(async () => { await goToStep(-1); setOpen(false); })} className="rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white">{L.end}</button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
