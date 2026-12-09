"use client";
import { useRef, useState } from "react";
import { sendChannelMessage } from "@/app/actions/channels";

export function Composer({ personas, photos, defaultAs, defaultChannel, chips, lang }: { personas: { id: string; label: string }[]; photos: { file: string; title: string }[]; defaultAs: string; defaultChannel: string; chips: string[]; lang: string }) {
  const ar = lang === "ar";
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={async (fd) => { setBusy(true); await sendChannelMessage(fd); setText(""); setBusy(false); }} className="space-y-2">
      <div className="flex flex-wrap gap-2 text-xs">
        <select name="channel" defaultValue={defaultChannel} className="rounded border border-line px-2 py-1"><option value="WHATSAPP">WhatsApp</option><option value="TEAMS">Teams</option><option value="EMAIL">Email</option></select>
        {personas.length > 1 ? <select name="as" defaultValue={defaultAs} className="max-w-[16rem] rounded border border-line px-2 py-1">{personas.map((p) => <option key={p.id} value={p.id}>{ar ? "كـ " : "as "}{p.label}</option>)}</select> : <input type="hidden" name="as" value={defaultAs} />}
        <select name="attachment" defaultValue="" className="max-w-[14rem] rounded border border-line px-2 py-1"><option value="">{ar ? "بدون صورة" : "no photo"}</option>{photos.map((p) => <option key={p.file} value={p.file}>📷 {p.title}</option>)}</select>
      </div>
      <div className="flex flex-wrap gap-1">{chips.map((c) => <button key={c} type="button" onClick={() => setText(c)} className="rounded-full border border-line bg-white px-2 py-0.5 text-xs hover:border-brand">{c}</button>)}</div>
      <div className="flex gap-2">
        <input name="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={ar ? "اكتب رسالة…" : "Type a message…"} className="min-w-0 flex-1 rounded-full border border-line px-3 py-2 text-sm" dir="auto" />
        <button disabled={busy} className="rounded-full bg-[#00a884] px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? "…" : ar ? "إرسال" : "Send"}</button>
      </div>
    </form>
  );
}
