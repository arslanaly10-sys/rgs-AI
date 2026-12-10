"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { CloudOff, RefreshCw } from "lucide-react";
import { readQueue, savedAt, settle, type Waiting } from "@/lib/offline-client";
import { QUEUE_EVENT } from "@/lib/offline-queue";
import { sendQueuedInspections } from "@/app/actions/offline";

const MSG_KEY = "rgs-sync-message";
const done = () => sessionStorage.removeItem(MSG_KEY);

/** Shows when the phone has no signal or has inspections waiting, and sends them when signal returns. */
export function ConnectionBar({ userId, ar }: { userId: string; ar: boolean }) {
  const path = usePathname();
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<Waiting[]>([]);
  const [saved, setSaved] = useState<Date | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const L = (en: string, a: string) => (ar ? a : en);

  const send = useCallback(async () => {
    const mine = readQueue().filter((q) => q.userId === userId);
    if (!navigator.onLine || !mine.length) return;
    setSending(true);
    try {
      const r = await sendQueuedInspections(mine);
      const n = (s: string) => r.filter((x) => x.status === s).length;
      const parts = [
        n("APPLIED") && L(`${n("APPLIED")} sent`, `أُرسل ${n("APPLIED")}`),
        n("CONFLICT") && L(`${n("CONFLICT")} clashed with a newer inspection and went to Offline sync`, `${n("CONFLICT")} تعارض مع فحص أحدث وأُحيل إلى المزامنة`),
        n("REFUSED") && L(`${n("REFUSED")} refused, see below`, `رُفض ${n("REFUSED")}، انظر أدناه`),
      ].filter(Boolean);
      const m = parts.length ? L(`Inspections signed with no signal: ${parts.join(", ")}.`, `الفحوص الموقعة دون إشارة: ${parts.join("، ")}.`) : null;
      // kept for this visit too, because the refresh after sending can redraw the page
      if (m) sessionStorage.setItem(MSG_KEY, m);
      settle(r); // after the message is stored, so a redrawn bar picks both up together
      setMsg(m);
    } catch { /* still no real signal; try again on the next change */ }
    setSending(false);
  }, [userId, ar]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    const sync = () => { setOnline(navigator.onLine); setQueue(readQueue()); setMsg(sessionStorage.getItem(MSG_KEY)); };
    const back = () => { sync(); send(); };
    sync();
    send();
    window.addEventListener("online", back);
    window.addEventListener("offline", sync);
    window.addEventListener(QUEUE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("online", back); window.removeEventListener("offline", sync); window.removeEventListener(QUEUE_EVENT, sync); window.removeEventListener("storage", sync); };
  }, [send]);

  useEffect(() => { if (!online) savedAt(path + window.location.search).then(setSaved); else setSaved(null); }, [online, path]);

  const mine = queue.filter((q) => q.userId === userId), others = queue.length - mine.length;
  const refused = mine.filter((q) => q.lastError);
  if (online && !mine.length && !others && !msg) return null;
  const when = (d: Date) => d.toLocaleString(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <div role="status" className={`mb-4 rounded-lg px-4 py-3 text-sm ${online ? "border border-line bg-white" : "bg-ink text-white"}`}>
      {!online && (
        <div className="flex flex-wrap items-center gap-2 font-medium">
          <CloudOff className="h-4 w-4" />
          {L("No signal.", "لا توجد إشارة.")}{" "}
          <span className="font-normal">{saved ? L(`You are looking at the copy saved on this phone at ${when(saved)}.`, `تعرض النسخة المحفوظة على الهاتف في ${when(saved)}.`) : L("Pages you have opened or downloaded still work.", "الصفحات التي فتحتها أو نزّلتها ما زالت تعمل.")}</span>
        </div>
      )}
      {mine.length > 0 && (
        <div className={online ? "" : "mt-1"}>
          {online
            ? <span className="inline-flex items-center gap-1.5"><RefreshCw className={`h-3.5 w-3.5 ${sending ? "animate-spin" : ""}`} />{L(`${mine.length} ${mine.length === 1 ? "inspection" : "inspections"} signed with no signal ${sending ? "sending now" : "waiting to send"}.`, `${mine.length} فحص موقع دون إشارة ${sending ? "قيد الإرسال" : "بانتظار الإرسال"}.`)}</span>
            : L(`${mine.length} ${mine.length === 1 ? "inspection is" : "inspections are"} saved on this phone and will be sent when signal returns: ${mine.map((q) => q.tagNo).join(", ")}.`, `${mine.length} فحص محفوظ على الهاتف وسيُرسل عند عودة الإشارة: ${mine.map((q) => q.tagNo).join("، ")}.`)}
          {online && !sending && <button type="button" onClick={send} className="ms-2 underline">{L("Send now", "أرسل الآن")}</button>}
        </div>
      )}
      {refused.length > 0 && <ul className="mt-1 list-disc ps-5 text-xs">{refused.map((q) => <li key={q.clientId}>{q.tagNo}: {ar ? q.lastError!.ar : q.lastError!.en}</li>)}</ul>}
      {others > 0 && <div className="mt-1 text-xs opacity-80">{L(`${others} more signed by someone else on this phone; they go when that person signs in.`, `${others} أخرى وقّعها شخص آخر على هذا الهاتف؛ تُرسل عند دخوله.`)}</div>}
      {msg && <div className="mt-1">{msg} {msg.includes("Offline sync") || msg.includes("المزامنة") ? <Link href="/admin/sync" className="underline">{L("Offline sync", "المزامنة")}</Link> : null}
        <button type="button" onClick={() => { done(); setMsg(null); }} className="ms-2 underline">{L("OK", "حسناً")}</button></div>}
    </div>
  );
}
