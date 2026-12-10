"use client";
import { useEffect, useState } from "react";
import { PAGE_CACHE, pageName } from "@/lib/offline-queue";

/** The field pages kept on this phone, in order, so a user with no signal can still reach them. */
export function SavedPages() {
  const [pages, setPages] = useState<{ path: string; at: string }[] | null>(null);
  useEffect(() => {
    (async () => {
      if (!("caches" in window)) return setPages([]);
      const c = await caches.open(PAGE_CACHE);
      const keys = await c.keys();
      const rows = await Promise.all(keys.map(async (k) => ({ path: new URL(k.url).pathname + new URL(k.url).search, at: (await c.match(k))?.headers.get("x-rgs-saved-at") ?? "" })));
      setPages(rows.sort((a, b) => a.path.localeCompare(b.path)));
    })();
  }, []);
  if (!pages) return null;
  if (!pages.length) return <div className="mt-6 rounded-lg border border-line bg-white p-4 text-sm"><p>Nothing is saved on this phone yet. In signal, open Scaffold tags and use Download for no signal.</p><p dir="rtl" className="mt-1 text-muted">لا شيء محفوظ على هذا الهاتف بعد. عند توفر الإشارة افتح بطاقات السقالات واضغط تنزيل للعمل دون إشارة.</p></div>;
  return (
    <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-white text-sm">
      {pages.map((p) => (
        <li key={p.path}><a href={p.path} className="flex justify-between gap-3 px-4 py-2.5 hover:bg-surface"><span><span className="block font-medium">{pageName(p.path).en}</span><span dir="rtl" className="block text-xs text-muted">{pageName(p.path).ar}</span></span><span className="text-xs text-muted">{p.at ? new Date(p.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span></a></li>
      ))}
    </ul>
  );
}
