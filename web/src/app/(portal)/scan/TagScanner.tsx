"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Nfc, Camera, ScanBarcode, Type, Radio, ShieldAlert, CircleCheck, CircleX, CircleHelp, Lock } from "lucide-react";
import { scanTag, ocrTagPhoto, type ScanResult } from "@/app/actions/tags";
import { none } from "@/lib/i18n";

type Demo = { label: string; raw: string; method: string; note: string };
const SVC: Record<string, { en: string; ar: string; color: string }> = {
  SCAFFOLDING: { en: "Scaffold", ar: "سقالة", color: "var(--label-blue)" },
  INSULATION: { en: "Insulation", ar: "عزل حراري", color: "var(--label-teal)" },
  FIREPROOFING: { en: "Fireproofing", ar: "حماية من الحريق", color: "var(--brand-accent-strong)" },
  WATERPROOFING: { en: "Waterproofing", ar: "عزل مائي", color: "var(--series-7)" },
};

export function TagScanner({ lang, restricted, demos, initial }: { lang: "en" | "ar"; restricted: boolean; demos: Demo[]; initial?: string }) {
  const ar = lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const [mode, setMode] = useState<"READER" | "CAMERA" | "PHOTO" | "MANUAL">("READER");
  const [purpose, setPurpose] = useState("LOOKUP");
  const [res, setRes] = useState<ScanResult | null>(null);
  const [msg, setMsg] = useState("");
  const [manual, setManual] = useState("");
  const [pending, start] = useTransition();
  const wedge = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const run = (raw: string, method: string) => {
    if (!raw.trim()) return;
    setMsg("");
    start(async () => {
      const r = await scanTag(raw, method, purpose);
      setRes(r);
      try { const a = new AudioContext(); const o = a.createOscillator(); o.frequency.value = r.ok ? 880 : 220; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.12); } catch {}
    });
  };
  useEffect(() => { if (initial) run(initial, "QR"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // keep the hidden keyboard-wedge input focused for USB/Bluetooth RFID and laser barcode readers
  useEffect(() => {
    if (mode !== "READER") return;
    const f = () => wedge.current?.focus();
    f();
    const id = setInterval(() => { if (document.activeElement?.tagName !== "SELECT" && document.activeElement?.tagName !== "INPUT") f(); }, 1500);
    return () => clearInterval(id);
  }, [mode]);
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  async function nfc() {
    // Web NFC (Android Chrome): reads the NFC chip's serial number from an RGS tag
    const W = window as unknown as { NDEFReader?: new () => { scan: () => Promise<void>; onreading: (e: { serialNumber: string }) => void } };
    if (!W.NDEFReader) { setMsg(L("This browser has no Web NFC. Use the RFID reader or Android Chrome.", "هذا المتصفح لا يدعم NFC. استخدم قارئ RFID أو كروم أندرويد.")); return; }
    try { const r = new W.NDEFReader(); await r.scan(); setMsg(L("Hold the phone to the tag…", "قرّب الهاتف من البطاقة…")); r.onreading = (e) => run(e.serialNumber, "NFC"); } catch (e) { setMsg(String(e)); }
  }
  async function camera() {
    setMode("CAMERA");
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string; format: string }[]> } }).BarcodeDetector;
    if (!BD) { setMsg(L("Camera barcode reading is not supported in this browser: use a reader or type the number.", "قراءة الباركود بالكاميرا غير مدعومة: استخدم القارئ أو اكتب الرقم.")); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (video.current) { video.current.srcObject = stream.current; await video.current.play(); }
      const det = new BD({ formats: ["qr_code", "code_128", "data_matrix"] });
      const tick = async () => {
        if (!video.current || !stream.current) return;
        const found = await det.detect(video.current).catch(() => []);
        if (found[0]) { stream.current.getTracks().forEach((t) => t.stop()); stream.current = null; run(found[0].rawValue, found[0].format === "qr_code" ? "QR" : "BARCODE"); setMode("READER"); return; }
        requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { setMsg(String(e)); }
  }
  async function photo(file: File) {
    setMsg(L("Reading the printed number…", "جارٍ قراءة الرقم المطبوع…"));
    // 1) on-device text detection where the browser offers it; 2) otherwise server-side AI reading
    const TD = (window as unknown as { TextDetector?: new () => { detect: (b: ImageBitmap) => Promise<{ rawValue: string }[]> } }).TextDetector;
    if (TD) {
      try { const bmp = await createImageBitmap(file); const t = await new TD().detect(bmp); const text = t.map((x) => x.rawValue).join(" "); if (text) { setManual(text); setMsg(L("Text found on the device: confirm and press Look up.", "تم العثور على نص: أكّد واضغط بحث.")); return; } } catch {}
    }
    const dataUrl = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(file); });
    const r = await ocrTagPhoto(dataUrl);
    setManual(r.text);
    setMsg(r.message);
  }

  const t = res?.tag;
  const tone = !res ? "idle" : res.ok ? "ok" : res.result === "BLOCKED" ? "block" : "unknown";
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setMode("READER")} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${mode === "READER" ? "border-brand bg-brand text-white" : "border-line bg-white"}`}><Radio className="h-4 w-4" />{L("RFID / laser reader", "قارئ RFID / ليزر")}</button>
          <button onClick={nfc} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-sm"><Nfc className="h-4 w-4" />{L("Phone NFC", "NFC الهاتف")}</button>
          <button onClick={camera} disabled={restricted} title={restricted ? L("Cameras are not allowed in restricted areas", "الكاميرات غير مسموحة في المناطق المقيدة") : undefined} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-sm disabled:opacity-40"><Camera className="h-4 w-4" />{L("Camera QR / barcode", "QR / باركود بالكاميرا")}</button>
          <label className={`inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-sm ${restricted ? "pointer-events-none opacity-40" : "cursor-pointer"}`}>
            <ScanBarcode className="h-4 w-4" />{L("Photo → OCR", "صورة ← قراءة النص")}
            <input type="file" accept="image/*" capture="environment" className="hidden" disabled={restricted} onChange={(e) => e.target.files?.[0] && photo(e.target.files[0])} />
          </label>
          <button onClick={() => setMode("MANUAL")} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${mode === "MANUAL" ? "border-brand bg-brand text-white" : "border-line bg-white"}`}><Type className="h-4 w-4" />{L("Type number", "كتابة الرقم")}</button>
          <select value={purpose} onChange={(e) => setPurpose(e.target.value)} className="ms-auto rounded-lg border border-line bg-white px-2 py-2 text-sm" aria-label={L("Purpose", "الغرض")}>
            <option value="LOOKUP">{L("Look up", "استعلام")}</option>
            <option value="INSPECTION">{L("Inspection walk-down", "جولة فحص")}</option>
            <option value="PROGRESS">{L("Progress check", "متابعة التقدم")}</option>
            <option value="HANDOVER">{L("Handover walk-down", "جولة التسليم")}</option>
            <option value="AUDIT">{L("Client audit", "تدقيق العميل")}</option>
          </select>
        </div>
        {restricted && <p className="flex items-center gap-2 rounded-lg bg-restricted/10 p-2 text-sm text-restricted"><Lock className="h-4 w-4" />{L("Restricted terminal: camera-free reads only (UHF RFID, NFC, laser barcode). Every read is signed into the site ledger.", "جهاز مقيد: قراءة بدون كاميرا فقط (RFID، NFC، باركود ليزر). كل قراءة تُسجّل في سجل الموقع.")}</p>}
        <input ref={wedge} aria-label={L("Reader input", "مدخل القارئ")} className="sr-only" onKeyDown={(e) => { if (e.key === "Enter") { run(e.currentTarget.value, /^[0-9A-F\s:]{12,}$/i.test(e.currentTarget.value) ? "RFID" : "BARCODE"); e.currentTarget.value = ""; } }} />
        {mode === "CAMERA" && <video ref={video} className="aspect-video w-full rounded-xl bg-black object-cover" muted playsInline />}
        {(mode === "MANUAL" || manual) && (
          <form onSubmit={(e) => { e.preventDefault(); run(manual, manual && mode !== "MANUAL" ? "OCR" : "MANUAL"); }} className="flex gap-2">
            <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="e.g. JUB-U12-INS-0003" className="flex-1 rounded-lg border border-line px-3 py-2 font-mono text-sm" />
            <button className="rounded-lg bg-brand px-4 py-2 text-sm text-white">{L("Look up", "بحث")}</button>
          </form>
        )}
        {msg && <p className="text-sm text-muted">{msg}</p>}

        <div aria-live="polite" className={`rounded-2xl border-2 p-5 ${tone === "ok" ? "border-tgreen bg-tgreen/5" : tone === "block" ? "border-tred bg-tred/5" : tone === "unknown" ? "border-amber-400 bg-amber-50" : "border-dashed border-line bg-white"}`}>
          {pending && <p className="text-sm text-muted">{L("Reading…", "جارٍ القراءة…")}</p>}
          {!pending && !res && <p className="text-sm text-muted">{L("Present a tag to the reader, tap with the phone, or pick a demo tag. Readers act as a keyboard: no setup needed.", "قدّم البطاقة للقارئ أو المس بالهاتف أو اختر بطاقة تجريبية. القارئ يعمل كلوحة مفاتيح بدون إعداد.")}</p>}
          {!pending && res && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-lg font-semibold">
                {res.ok ? <CircleCheck className="h-6 w-6 text-tgreen-strong" /> : res.result === "BLOCKED" ? <CircleX className="h-6 w-6 text-tred" /> : <CircleHelp className="h-6 w-6 text-amber-600" />}
                {res.ok ? t?.tagNo : res.message}
                <span className="ms-auto rounded bg-white px-2 py-0.5 font-mono text-xs text-muted">{res.method}</span>
              </div>
              {t && (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded px-2 py-0.5 text-xs font-semibold text-white" style={{ background: SVC[t.service].color }}>{ar ? SVC[t.service].ar : SVC[t.service].en}</span>
                    <span className="font-medium">{ar ? t.itemAr : t.item}</span>
                    <span className="text-muted">({t.site}{t.zone ? `, ${t.zone}` : ""})</span>
                    {t.restricted && <span className="inline-flex items-center gap-1 rounded bg-restricted/10 px-1.5 text-xs text-restricted"><ShieldAlert className="h-3 w-3" />{L("restricted zone", "منطقة مقيدة")}</span>}
                  </div>
                  <p className="text-sm text-muted">{t.detail}</p>
                  {t.scaffold && (
                    <div className="grid gap-2 rounded-lg bg-white p-3 text-sm sm:grid-cols-4">
                      <div><div className="text-xs text-muted">{L("Tag", "البطاقة")}</div><b className={t.scaffold.tagColor === "GREEN" ? "text-tgreen-strong" : t.scaffold.tagColor === "RED" ? "text-tred" : "text-amber-600"}>{t.scaffold.tagColor}</b></div>
                      <div><div className="text-xs text-muted">{L("Tag valid to", "صالحة حتى")}</div>{t.scaffold.tagExpiresAt ? new Date(t.scaffold.tagExpiresAt).toLocaleDateString("en-GB") : none(lang)}</div>
                      <div><div className="text-xs text-muted">{L("Last inspection", "آخر فحص")}</div>{t.scaffold.lastInspection ? new Date(t.scaffold.lastInspection).toLocaleDateString("en-GB") : none(lang)}</div>
                      <div><div className="text-xs text-muted">{L("Load class", "فئة الحمل")}</div>{t.scaffold.loadClass}</div>
                      {(t.scaffold.inspectionDue || t.scaffold.tagColor !== "GREEN") && <p className="col-span-full font-medium text-tred">{L("Do not use until re-inspected and re-tagged by a competent inspector.", "لا تستخدم حتى يُعاد الفحص والترخيص من فاحص مختص.")}</p>}
                    </div>
                  )}
                  {t.pkg && (
                    <div className="grid gap-2 rounded-lg bg-white p-3 text-sm sm:grid-cols-4">
                      <div><div className="text-xs text-muted">{L("Package", "الحزمة")}</div>{t.pkg.number}</div>
                      <div><div className="text-xs text-muted">{L("Status", "الحالة")}</div>{t.pkg.status.replaceAll("_", " ").toLowerCase()}</div>
                      <div><div className="text-xs text-muted">{L("Installed", "منجز")}</div>{t.pkg.pct}%</div>
                      <div><div className="text-xs text-muted">{L("ITP", "خطة الفحص")}</div>{t.pkg.holds} {L("failed", "فاشل")}, {t.pkg.pendingTests} {L("pending", "معلق")}</div>
                    </div>
                  )}
                  {t.permit && <p className="text-sm">{L("Permit", "التصريح")}: <b>{t.permit.number}</b>, {t.permit.status === "SUSPENDED" ? <span className="text-tred">{L("suspended: no work", "معلّق: لا عمل")}</span> : L("live", "ساري")}</p>}
                  <div className="flex flex-wrap gap-2 text-sm">
                    <Link href={`/tags/${t.tagNo}`} className="rounded-md bg-brand px-3 py-1.5 text-white">{L("Open tag record", "فتح سجل البطاقة")}</Link>
                    {t.scaffold && <Link href={`/scaffolds/${t.scaffold.id}`} className="rounded-md border border-line bg-white px-3 py-1.5">{L("Scaffold & inspections", "السقالة والفحوصات")}</Link>}
                    {t.pkg && <Link href={`/services/${t.pkg.id}`} className="rounded-md border border-line bg-white px-3 py-1.5">{L("Package, ITP & progress", "الحزمة والفحص والتقدم")}</Link>}
                  </div>
                  <div className="text-xs text-muted">{L("Recent reads", "آخر القراءات")}: {t.scans.map((x) => `${new Date(x.at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} ${x.method} (${x.userName})`).join(", ")}</div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <aside className="space-y-2">
        <div className="text-sm font-semibold">{L("Demo tags: tap to present", "بطاقات تجريبية: اضغط للعرض")}</div>
        {demos.map((d) => (
          <button key={d.label + d.method} onClick={() => run(d.raw, d.method)} disabled={restricted && ["QR", "OCR"].includes(d.method)} className="block w-full rounded-lg border border-line bg-white p-2.5 text-start text-sm hover:bg-surface disabled:opacity-40">
            <div className="flex items-center justify-between gap-2"><span className="font-medium">{d.label}</span><span className="rounded bg-surface px-1.5 font-mono text-[11px]">{d.method}</span></div>
            <div className="truncate font-mono text-[11px] text-muted">{d.raw}</div>
            <div className="text-xs text-muted">{d.note}</div>
          </button>
        ))}
      </aside>
    </div>
  );
}
