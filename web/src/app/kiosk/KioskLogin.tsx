"use client";
import { useActionState, useState } from "react";
import { Lock, CreditCard, Delete } from "lucide-react";
import { kioskLogin, type KioskResult } from "@/app/actions/auth";

export function KioskLogin({ devices, lang }: { devices: { id: string; name: string; registered: boolean }[]; lang: "en" | "ar" }) {
  const [state, action, pending] = useActionState<KioskResult | null, FormData>(kioskLogin, null);
  const [badge, setBadge] = useState("");
  const [pin, setPin] = useState("");
  const [device, setDevice] = useState("TERM-ABQ-01");
  const ar = lang === "ar";
  const quick = ["RGS-2002", "RGS-2001", "ARC-9003", "RGS-3001"];
  return (
    <div className="flex min-h-screen flex-col bg-[#101826] text-white">
      <div className="flex items-center justify-between px-6 py-3 text-xs text-white/60">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-restricted px-3 py-1 font-semibold text-white"><Lock className="h-3.5 w-3.5" />{ar ? "مقيّد · داخل المنشأة" : "Restricted · on-premises"}</span>
        <label className="flex items-center gap-2">
          {ar ? "هذا الجهاز:" : "This device:"}
          <select value={device} onChange={(e) => setDevice(e.target.value)} className="rounded bg-white/10 px-2 py-1 text-white">
            {devices.map((d) => <option key={d.id} value={d.id} className="text-ink">{d.name}{d.registered ? "" : ar ? " (غير مسجل)" : " (unregistered)"}</option>)}
          </select>
        </label>
      </div>
      <form action={action} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-10">
        <input type="hidden" name="device" value={device} />
        <input type="hidden" name="pin" value={pin} />
        <div className="text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-xl bg-accent text-lg font-bold">RGS</div>
          <h1 className="mt-4 text-2xl font-semibold">{ar ? "مرّر بطاقتك" : "Tap your badge"}</h1>
          <p className="mt-1 text-sm text-white/60">{ar ? "ثم أدخل رقمك السري" : "then enter your PIN"}</p>
        </div>
        <div className="mt-6 flex items-center gap-2 rounded-xl bg-white/10 px-4 py-3">
          <CreditCard className="h-5 w-5 text-white/60" />
          <input name="badge" value={badge} onChange={(e) => setBadge(e.target.value)} placeholder={ar ? "رقم البطاقة" : "Badge number"} className="flex-1 bg-transparent text-lg tracking-wider outline-none placeholder:text-white/40" />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {quick.map((b) => <button type="button" key={b} onClick={() => setBadge(b)} className="rounded bg-white/10 px-2 py-1 font-mono text-[11px] text-white/70 hover:bg-white/20">{ar ? "محاكاة تمرير" : "simulate tap"} {b}</button>)}
        </div>
        <div className="mt-6 text-center font-mono text-3xl tracking-[0.5em]">{pin.replace(/./g, "•").padEnd(4, "–")}</div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
            <button type="button" key={n} onClick={() => setPin((p) => (p + n).slice(0, 6))} className="rounded-xl bg-white/10 py-4 text-2xl font-semibold hover:bg-white/20">{n}</button>
          ))}
          <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} className="grid place-items-center rounded-xl bg-white/5 py-4"><Delete className="h-6 w-6" /></button>
          <button type="button" onClick={() => setPin((p) => (p + "0").slice(0, 6))} className="rounded-xl bg-white/10 py-4 text-2xl font-semibold hover:bg-white/20">0</button>
          <button disabled={pending} className="rounded-xl bg-accent py-4 text-lg font-semibold hover:bg-accent/90">{ar ? "دخول" : "Enter"}</button>
        </div>
        {state && !state.ok && <div className="mt-4 rounded-lg bg-red-500/20 px-4 py-3 text-sm text-red-100">{state.error}</div>}
        <p className="mt-6 text-center text-[11px] text-white/40">{ar ? "لا تخزين محلي · خروج تلقائي بعد 90 ثانية من عدم النشاط · كل إجراء مسجل ببطاقتك" : "No local storage · auto sign-out after 90 s idle · every action is logged against your badge"}</p>
      </form>
    </div>
  );
}
