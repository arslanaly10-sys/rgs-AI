"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Camera, CheckCircle2, CreditCard, Nfc, ScanBarcode, QrCode, XCircle, LogIn, LogOut, AlertTriangle, ScanFace, Fingerprint } from "lucide-react";
import { scanAtReader, type ScanResult } from "@/app/actions/access";

type DemoCard = { label: string; raw: string; kind: "RFID" | "BARCODE" | "QR"; note: string };

// Minimal typings for browser APIs that TypeScript's DOM lib does not ship everywhere.
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type NdefReader = { scan: () => Promise<void>; onreading: ((e: { serialNumber: string }) => void) | null };

function beep(ok: boolean) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = ok ? "sine" : "square"; o.frequency.value = ok ? 1320 : 220;
    g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + (ok ? 0.15 : 0.5));
  } catch { /* audio not available */ }
}

export function GateReader({ zoneId, readerKind, cards, lang, occupancy, max, bio }: { zoneId: string; readerKind: string; cards: DemoCard[]; lang: "en" | "ar"; occupancy: number; max: number; bio: { name: string; empNo: string; enrolled: boolean }[] }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const [dir, setDir] = useState<"IN" | "OUT">("IN");
  const [res, setRes] = useState<ScanResult | null>(null);
  const [occ, setOcc] = useState(occupancy);
  const [err, setErr] = useState<string | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [nfcOn, setNfcOn] = useState(false);
  const [pending, start] = useTransition();
  const [who, setWho] = useState(bio[0]?.empNo ?? "");
  const [bioScan, setBioScan] = useState<"FACE" | "FINGERPRINT" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const lastRaw = useRef<{ v: string; t: number }>({ v: "", t: 0 });

  const present = useCallback((raw: string) => {
    const v = raw.trim();
    if (!v) return;
    // debounce the same credential read twice within 3 s (camera / NFC repeat reads)
    if (lastRaw.current.v === v && Date.now() - lastRaw.current.t < 3000) return;
    lastRaw.current = { v, t: Date.now() };
    setErr(null);
    start(async () => {
      try {
        const r = await scanAtReader(zoneId, dir, v);
        setRes(r); setOcc(r.occupancy); beep(r.granted);
      } catch (e) { setErr(String((e as Error).message)); beep(false); }
    });
  }, [zoneId, dir]);

  // keep the hidden reader input focused: USB/serial RFID and barcode readers type the code and press Enter
  useEffect(() => {
    const f = () => { if (document.activeElement?.tagName !== "INPUT" || document.activeElement === input.current) input.current?.focus(); };
    f(); const t = setInterval(f, 1500); return () => clearInterval(t);
  }, []);
  useEffect(() => { if (!res) return; const t = setTimeout(() => setRes(null), 7000); return () => clearTimeout(t); }, [res]);

  async function startCamera() {
    setErr(null);
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    if (!BD) { setErr(L("This browser has no built-in barcode detector. Use the site tablet (Chrome on Android) or a USB scanner.", "هذا المتصفح لا يدعم قراءة الرموز. استخدم جهاز الموقع اللوحي أو قارئًا عبر USB.")); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (video.current) { video.current.srcObject = stream.current; await video.current.play(); }
      setCamOn(true);
      const det = new BD({ formats: ["qr_code", "code_128"] });
      const loop = async () => {
        if (!stream.current || !video.current) return;
        try { const codes = await det.detect(video.current); if (codes[0]) present(codes[0].rawValue); } catch { /* frame not ready */ }
        setTimeout(loop, 350);
      };
      loop();
    } catch { setErr(L("Camera permission refused or no camera.", "تم رفض إذن الكاميرا أو لا توجد كاميرا.")); }
  }
  function stopCamera() { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCamOn(false); }
  useEffect(() => () => stopCamera(), []);

  async function startNfc() {
    setErr(null);
    const N = (window as unknown as { NDEFReader?: new () => NdefReader }).NDEFReader;
    if (!N) { setErr(L("Web NFC is only available in Chrome on Android. Fixed gates use a wall-mounted RFID reader.", "خاصية NFC متاحة فقط في كروم على أندرويد. البوابات الثابتة تستخدم قارئ RFID مثبتًا.")); return; }
    try {
      const r = new N(); await r.scan(); setNfcOn(true);
      r.onreading = (e) => present(e.serialNumber.replaceAll(":", ""));
    } catch { setErr(L("NFC permission refused.", "تم رفض إذن NFC.")); }
  }

  // The terminal matches the face or thumb on the device and sends only the employee number.
  function scanBio(kind: "FACE" | "FINGERPRINT") {
    if (!who || bioScan) return;
    setBioScan(kind); setRes(null);
    setTimeout(() => { setBioScan(null); present(`${kind === "FACE" ? "face" : "finger"}://${who}`); }, 1400);
  }

  const pct = Math.min(100, (occ / max) * 100);
  const KindIcon = (k: string) => (k === "QR" ? QrCode : k === "BARCODE" ? ScanBarcode : CreditCard);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div>
        <div className="mb-3 flex items-center gap-2">
          <button onClick={() => setDir("IN")} className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-lg font-semibold ${dir === "IN" ? "bg-emerald-600" : "bg-white/10"}`}><LogIn className="h-5 w-5" />{L("Entry", "دخول")}</button>
          <button onClick={() => setDir("OUT")} className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-lg font-semibold ${dir === "OUT" ? "bg-sky-600" : "bg-white/10"}`}><LogOut className="h-5 w-5" />{L("Exit", "خروج")}</button>
        </div>

        <div className={`relative grid min-h-[320px] place-items-center overflow-hidden rounded-2xl border-4 p-6 text-center transition ${res ? (res.granted ? "border-emerald-400 bg-emerald-600/90" : "border-red-400 bg-red-700/90") : "border-white/15 bg-white/5"}`} aria-live="assertive">
          {!res && !pending && (
            <div>
              <Nfc className="mx-auto h-16 w-16 animate-pulse text-white/70" />
              <div className="mt-3 text-2xl font-semibold">{L("Tap badge, scan code, or use face or thumb", "مرّر البطاقة أو امسح الرمز أو استخدم الوجه أو الإبهام")}</div>
              <div className="mt-1 text-sm text-white/60">{readerKind === "RFID" ? L("RFID reader (13.56 MHz MIFARE / DESFire)", "قارئ RFID (13.56 ميغاهرتز)") : readerKind === "BARCODE" ? L("Barcode reader (Code 128 on badge)", "قارئ باركود (Code 128 على البطاقة)") : readerKind === "QR" ? L("QR reader", "قارئ QR") : L("RFID, barcode and QR", "RFID وباركود وQR")}</div>
            </div>
          )}
          {bioScan && !pending && (
            <div className="absolute inset-0 grid place-items-center bg-slate-900">
              <div className="relative grid h-40 w-40 place-items-center overflow-hidden rounded-full border-4 border-emerald-300/70">
                {bioScan === "FACE" ? <ScanFace className="h-24 w-24 text-emerald-200" /> : <Fingerprint className="h-24 w-24 text-emerald-200" />}
                <div className="absolute inset-x-0 h-1 animate-[scanline_1.4s_ease-in-out_infinite] bg-emerald-300 shadow-[0_0_12px_2px] shadow-emerald-300" />
              </div>
              <div className="absolute bottom-6 text-lg">{bioScan === "FACE" ? L("Matching face…", "مطابقة الوجه…") : L("Reading thumb…", "قراءة البصمة…")}</div>
            </div>
          )}
          {pending && <div className="text-xl">{L("Checking…", "جارٍ التحقق…")}</div>}
          {res && !pending && (
            <div className="w-full">
              <div className="flex items-center justify-center gap-3">
                {res.granted ? <CheckCircle2 className="h-14 w-14" /> : <XCircle className="h-14 w-14" />}
                <div className="text-4xl font-bold tracking-wide">{res.granted ? (res.direction === "IN" ? L("ACCESS GRANTED", "مسموح بالدخول") : L("EXIT RECORDED", "تم تسجيل الخروج")) : L("ACCESS DENIED", "الدخول مرفوض")}</div>
              </div>
              {res.worker ? (
                <div className="mx-auto mt-4 flex max-w-md items-center gap-4 rounded-xl bg-black/20 p-3 text-start">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-white/90 text-2xl font-bold text-slate-800">{res.worker.initials}</div>
                  <div><div className="text-xl font-semibold">{ar ? res.worker.nameAr : res.worker.name}</div><div className="text-sm opacity-80">{res.worker.empNo}, {res.worker.trade.replaceAll("_", " ").toLowerCase()}</div><div className="text-xs opacity-70">{res.credential}, {res.raw}</div></div>
                </div>
              ) : <div className="mt-3 text-sm opacity-80">{res.credential}, {res.raw}</div>}
              {res.reasons.length > 0 && <ul className="mx-auto mt-3 max-w-md space-y-1 text-start text-base">{res.reasons.map((r) => <li key={r.code} className="flex gap-2"><XCircle className="mt-1 h-4 w-4 shrink-0" />{ar ? r.ar : r.en}</li>)}</ul>}
              {res.warnings.length > 0 && <ul className="mx-auto mt-2 max-w-md space-y-1 text-start text-sm">{res.warnings.map((r) => <li key={r.code} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{ar ? r.ar : r.en}</li>)}</ul>}
            </div>
          )}
        </div>
        {err && <div className="mt-2 rounded-lg bg-amber-500/20 px-3 py-2 text-sm text-amber-100">{err}</div>}

        <form onSubmit={(e) => { e.preventDefault(); const v = input.current?.value ?? ""; if (input.current) input.current.value = ""; present(v); }} className="mt-3 flex gap-2">
          <input ref={input} autoComplete="off" aria-label={L("Reader input", "مدخل القارئ")} placeholder={L("Reader input: RFID UID, employee barcode or QR payload, then Enter", "مدخل القارئ: رقم RFID أو باركود الموظف أو QR ثم Enter")} className="flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 font-mono text-sm text-white placeholder:text-white/40" />
          <button className="rounded-lg bg-white/15 px-4 text-sm">{L("Read", "قراءة")}</button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {!camOn ? <button onClick={startCamera} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/20"><Camera className="h-4 w-4" />{L("Scan with camera (QR / barcode)", "المسح بالكاميرا (QR / باركود)")}</button>
            : <button onClick={stopCamera} className="inline-flex items-center gap-2 rounded-lg bg-white/20 px-3 py-2 text-sm"><Camera className="h-4 w-4" />{L("Stop camera", "إيقاف الكاميرا")}</button>}
          <button onClick={startNfc} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/20"><Nfc className="h-4 w-4" />{nfcOn ? L("NFC listening…", "NFC يستمع…") : L("Read NFC badge (Android)", "قراءة بطاقة NFC (أندرويد)")}</button>
        </div>
        <video ref={video} muted playsInline className={camOn ? "mt-3 max-h-64 w-full rounded-xl bg-black object-cover" : "hidden"} />
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl bg-white/5 p-4">
          <div className="text-sm text-white/60">{L("Inside this zone now", "داخل المنطقة الآن")}</div>
          <div className="tabular text-4xl font-bold">{occ} <span className="text-lg font-normal text-white/50">/ {max}</span></div>
          <div className="mt-2 h-2 rounded-full bg-white/10"><div className={`h-2 rounded-full ${pct >= 100 ? "bg-red-500" : pct > 80 ? "bg-amber-400" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} /></div>
        </div>
        {bio.length > 0 && (
          <div className="rounded-2xl bg-white/5 p-4">
            <div className="mb-1 text-sm font-semibold">{L("Face and thumb terminal", "جهاز بصمة الوجه والإصبع")}</div>
            <p className="mb-3 text-xs text-white/60">{L("Matching happens on the terminal; only the employee number is sent. Works for enrolled people only.", "تتم المطابقة على الجهاز ويُرسل رقم الموظف فقط. للمسجلين فقط.")}</p>
            <label className="mb-1 block text-xs text-white/70" htmlFor="bio-who">{L("Person at the terminal", "الشخص أمام الجهاز")}</label>
            <select id="bio-who" value={who} onChange={(e) => setWho(e.target.value)} className="mb-3 w-full rounded-lg bg-white/10 px-3 py-2 text-sm text-white [&>option]:text-slate-900">
              {bio.map((b) => <option key={b.empNo} value={b.empNo}>{b.name}, {b.enrolled ? L("enrolled", "مسجل") : L("not enrolled", "غير مسجل")}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => scanBio("FACE")} disabled={pending || !!bioScan} className="flex flex-col items-center gap-1 rounded-xl bg-white/10 py-3 text-sm font-medium hover:bg-white/20 disabled:opacity-50"><ScanFace className="h-7 w-7 text-accent" />{L("Face scan", "بصمة الوجه")}</button>
              <button onClick={() => scanBio("FINGERPRINT")} disabled={pending || !!bioScan} className="flex flex-col items-center gap-1 rounded-xl bg-white/10 py-3 text-sm font-medium hover:bg-white/20 disabled:opacity-50"><Fingerprint className="h-7 w-7 text-accent" />{L("Thumb scan", "بصمة الإبهام")}</button>
            </div>
          </div>
        )}
        <div className="rounded-2xl bg-white/5 p-4">
          <div className="mb-2 text-sm font-semibold">{L("Demo badges: tap to present", "بطاقات تجريبية: اضغط لتقديمها")}</div>
          <div className="space-y-2">
            {cards.map((c) => {
              const I = KindIcon(c.kind);
              return (
                <button key={c.raw} onClick={() => present(c.raw)} disabled={pending} className="flex w-full items-start gap-3 rounded-lg bg-white/10 px-3 py-2 text-start hover:bg-white/20 disabled:opacity-50">
                  <I className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                  <div><div className="text-sm font-medium">{c.label}</div><div className="font-mono text-[11px] text-white/50">{c.kind}, {c.raw}</div><div className="text-[11px] text-white/60">{c.note}</div></div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
