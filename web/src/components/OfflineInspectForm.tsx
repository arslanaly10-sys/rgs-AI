"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, CloudOff } from "lucide-react";
import { enqueue, isNetworkError, newId, readQueue } from "@/lib/offline-client";
import { cleanFields, QUEUE_EVENT } from "@/lib/offline-queue";

/**
 * The inspection form. In signal it signs as usual. With no signal the signed inspection is kept on the phone
 * and sent by itself when signal returns; the server grades it again and keeps the phone's signing time.
 */
export function OfflineInspectForm({ action, scaffoldId, tagNo, userId, ar, children }: { action: (fd: FormData) => Promise<void>; scaffoldId: string; tagNo: string; userId: string; ar: boolean; children: ReactNode }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // once the phone's copy has left the queue, say so instead of "waiting for signal"
  useEffect(() => {
    if (!id) return;
    const check = () => { const q = readQueue().find((x) => x.clientId === id); setSent(!q); };
    window.addEventListener(QUEUE_EVENT, check);
    return () => window.removeEventListener(QUEUE_EVENT, check);
  }, [id]);
  const keep = (fd: FormData) => {
    const signedAt = new Date();
    const clientId = newId();
    setId(clientId);
    enqueue({ clientId, userId, scaffoldId, tagNo, signedAt: signedAt.toISOString(), fields: cleanFields(fd.entries()) });
    setSaved(signedAt.toLocaleTimeString(ar ? "ar-SA-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" }));
  };
  const submit = async (fd: FormData) => {
    if (!navigator.onLine) return keep(fd);
    try { await action(fd); } catch (e) { if (isNetworkError(e)) keep(fd); else throw e; }
  };
  if (saved && sent) return (
    <div role="status" className="rounded-lg border border-line bg-white p-5 text-sm">
      <div className="flex items-center gap-2 font-medium"><CheckCircle2 className="h-4 w-4 text-tgreen" />{ar ? `أُرسل فحص ${tagNo} الموقّع الساعة ${saved}` : `${tagNo} inspection signed at ${saved} has been sent`}</div>
      <p className="mt-1 text-muted">{ar ? "الإشارة عادت واستُلم الفحص. الشريط أعلى الصفحة يبين النتيجة." : "Signal is back and the inspection was received. The bar at the top of the page shows the outcome."}{" "}
        <Link href={`/scaffolds/${scaffoldId}`} className="underline">{ar ? "افتح السقالة" : "Open the scaffold"}</Link></p>
    </div>
  );
  if (saved) return (
    <div role="status" className="rounded-lg border border-line bg-white p-5 text-sm">
      <div className="flex items-center gap-2 font-medium"><CloudOff className="h-4 w-4" />{ar ? `حُفظ فحص ${tagNo} على هذا الهاتف الساعة ${saved}` : `${tagNo} inspection saved on this phone at ${saved}`}</div>
      <p className="mt-1 text-muted">{ar ? "لا توجد إشارة. سيُرسل تلقائياً عند عودة الإشارة بوقت توقيعك الأصلي. ولا تتغير البطاقة في اللوحة إلا بعد استلامه." : "No signal. It will be sent by itself when signal returns, with your original signing time. The tag on the board only changes once it is received."}</p>
    </div>
  );
  return <form action={submit} className="space-y-4">{children}</form>;
}
