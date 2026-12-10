"use client";
// Phone side of the no-signal queue: keep signed inspections in the browser's storage until they are sent.
import { QUEUE_EVENT, QUEUE_KEY, PAGE_CACHE, STATIC_CACHE, type Queued, type SyncResult } from "./offline-queue";

export type Waiting = Queued & { lastError?: { en: string; ar: string } };

export function readQueue(): Waiting[] {
  try { const v = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeQueue(q: Waiting[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  window.dispatchEvent(new Event(QUEUE_EVENT));
}
export function enqueue(item: Queued) { writeQueue([...readQueue().filter((x) => x.clientId !== item.clientId), item]); }

/** Apply a send's results: sent, duplicate and conflict records leave the phone; refused ones stay with the reason. */
export function settle(results: SyncResult[]) {
  const by = new Map(results.map((r) => [r.clientId, r]));
  writeQueue(readQueue().flatMap((q) => {
    const r = by.get(q.clientId);
    if (!r) return [q];
    return r.status === "REFUSED" ? [{ ...q, lastError: { en: r.en, ar: r.ar } }] : [];
  }));
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/** Network failures (no signal), as opposed to the server answering with a refusal. */
export const isNetworkError = (e: unknown) => !navigator.onLine || e instanceof TypeError || /fetch|network|load failed/i.test(String((e as Error)?.message ?? ""));

/**
 * Save pages on the phone ahead of going out of signal: each page, and the code and styles it needs.
 * Returns how many pages were saved; a page that sends you to sign in is skipped.
 */
export async function savePages(urls: string[], onProgress?: (done: number) => void) {
  const pages = await caches.open(PAGE_CACHE), statics = await caches.open(STATIC_CACHE);
  const assets = new Set<string>();
  let saved = 0, done = 0;
  for (const u of urls) {
    try {
      const res = await fetch(u, { credentials: "same-origin" });
      if (res.ok && !res.redirected) {
        const html = await res.clone().text();
        for (const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) assets.add(m[1]);
        const h = new Headers(res.headers);
        h.set("x-rgs-saved-at", new Date().toISOString());
        await pages.put(u, new Response(html, { status: 200, headers: h }));
        saved++;
      }
    } catch { /* keep going; the count says how many made it */ }
    onProgress?.(++done);
  }
  await Promise.all([...assets].map(async (a) => { if (!(await statics.match(a))) await statics.add(a).catch(() => {}); }));
  return saved;
}

/** When the copy of this page on the phone was saved, if it came from the phone. */
export async function savedAt(path: string): Promise<Date | null> {
  if (!("caches" in window)) return null;
  const hit = await caches.match(path, { cacheName: PAGE_CACHE });
  const t = hit?.headers.get("x-rgs-saved-at");
  return t ? new Date(t) : null;
}

export async function forgetPages() { if ("caches" in window) await caches.delete(PAGE_CACHE); }
