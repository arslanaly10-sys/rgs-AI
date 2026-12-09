"use client";
import { useActionState } from "react";
import { Loader2, ScanLine } from "lucide-react";
import { extractDocument, approveExtraction, type ExtractResult } from "@/app/actions/ai";
import { AiBadge } from "@/components/Ai";
import { none } from "@/lib/i18n";

const CERTS = ["", "SCAFFOLDER_L1", "SCAFFOLDER_L2", "SCAFFOLD_INSPECTOR", "H2S", "CSE", "WORK_AT_HEIGHT", "PERMIT_RECEIVER", "OFFSHORE_BOSIET"];

export function Extract({ workerId, lang }: { workerId: string; lang: "en" | "ar" }) {
  const ar = lang === "ar";
  const [res, act, pending] = useActionState<ExtractResult, FormData>(extractDocument, null);
  const d = res?.data;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <form action={act} className="space-y-3">
          <input type="hidden" name="workerId" value={workerId} />
          <label className="block rounded-md border-2 border-dashed border-line p-4 text-sm">
            <span className="mb-2 block font-medium">{ar ? "ارفع صورة أو PDF (إقامة أو شهادة)" : "Upload an image or PDF (iqama or certificate)"}</span>
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp,application/pdf" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button disabled={pending} className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}{ar ? "استخراج" : "Extract"}</button>
            <button name="useSample" value="1" disabled={pending} className="rounded-md border border-line bg-white px-3 py-1.5 text-sm">{ar ? "استخدم الشهادة النموذجية" : "Use the sample certificate"}</button>
          </div>
        </form>
        <img src="/demo/sample-bosiet-certificate.png" alt="Sample BOSIET certificate (fictional)" className="mt-3 w-full rounded border border-line" />
        <p className="mt-1 text-xs text-muted">{ar ? "نموذج وهمي لأغراض العرض." : "Fictional sample for the demo."}</p>
      </div>
      <div>
        {pending && <p className="text-sm text-muted">{ar ? "جارٍ القراءة…" : "Reading the document…"}</p>}
        {res && !res.ok && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{res.message}</p>}
        {d && res?.actionId && (
          <form action={approveExtraction.bind(null, res.actionId)} className="rounded-lg border border-indigo-200 bg-indigo-50/30 p-4">
            <AiBadge confidence={d.confidence} route={res.route} lang={lang} />
            <p className="mt-2 text-xs text-muted">{ar ? "راجع الحقول وصحّحها قبل الحفظ. لا يُحفظ شيء دون موافقتك." : "Check and correct each field before saving. Nothing is stored until you approve."}</p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <dt className="text-muted">{ar ? "نوع المستند" : "Document"}</dt><dd className="col-span-2">{d.docType}</dd>
              <dt className="text-muted">{ar ? "الاسم" : "Holder"}</dt><dd className="col-span-2">{d.holderName}</dd>
              <dt className="text-muted">{ar ? "رقم الهوية" : "ID no."}</dt><dd className="col-span-2 font-mono">{d.idNumber || none(lang)}</dd>
            </dl>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <label>{ar ? "نوع الشهادة" : "Certificate type"}<select name="certType" defaultValue={d.certType} className="mt-1 w-full rounded border border-line px-2 py-1">{CERTS.map((c) => <option key={c} value={c}>{c || (ar ? "(بدون شهادة)" : "(not a certificate)")}</option>)}</select></label>
              <label>{ar ? "رقم الشهادة" : "Certificate no."}<input name="certNumber" defaultValue={d.certNumber} className="mt-1 w-full rounded border border-line px-2 py-1" /></label>
              <label>{ar ? "تاريخ الإصدار" : "Issued"}<input type="date" name="issuedAt" defaultValue={d.issuedAt} className="mt-1 w-full rounded border border-line px-2 py-1" /></label>
              <label>{ar ? "تاريخ الانتهاء" : "Expires"}<input type="date" name="expiresAt" defaultValue={d.expiresAt} className="mt-1 w-full rounded border border-line px-2 py-1" /></label>
            </div>
            {d.notes && <p className="mt-2 text-xs italic text-muted">{d.notes}</p>}
            <button className="mt-3 rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white">{ar ? "اعتماد وحفظ في ملف العامل" : "Approve & save to worker profile"}</button>
          </form>
        )}
      </div>
    </div>
  );
}
