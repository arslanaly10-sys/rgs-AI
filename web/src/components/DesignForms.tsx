import { ActionForm } from "@/components/ActionForm";
import { Btn } from "@/components/ui";
import { decideDesign, submitRevision } from "@/app/actions/designs";
import { LOADS, TYPES, licenceDays, licenceValid } from "@/lib/design";

type Eng = { id: string; name: string; nameAr: string; sceNo: string; sceExpiry: Date };
const field = "rounded border border-line bg-white px-1.5 py-1 text-xs";

/** Approve or reject a submitted revision. Engineered designs ask for the checking engineer and calculation. */
export function DecideForm({ design, engineers, ar, me }: { design: { id: string; category: string; designedBy: string }; engineers: Eng[]; ar: boolean; me: string }) {
  const L = (en: string, a: string) => (ar ? a : en);
  if (design.designedBy === me) return <p className="mt-2 text-xs text-muted">{L("You drew this revision, so someone else has to approve it.", "أنت من أعد هذه المراجعة، لذا يجب أن يعتمدها شخص آخر.")}</p>;
  const now = new Date();
  const ready = engineers.filter((e) => licenceValid(e, now));
  return (
    <ActionForm action={decideDesign} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
      <input type="hidden" name="designId" value={design.id} />
      {design.category === "ENGINEERED" && (<>
        <label className="flex flex-col gap-0.5">{L("Checking engineer", "المهندس المراجع")}
          <select name="engineerId" className={field} defaultValue={ready[0]?.id}>
            {engineers.map((e) => {
              const ok = licenceValid(e, now);
              return <option key={e.id} value={e.id} disabled={!ok}>{ar ? e.nameAr : e.name} ({e.sceNo}){ok ? "" : L(", licence expired", "، الرخصة منتهية")}{ok && licenceDays(e, now) <= 30 ? L(`, licence ends in ${licenceDays(e, now)} days`, `، تنتهي الرخصة خلال ${licenceDays(e, now)} يوماً`) : ""}</option>;
            })}
          </select>
        </label>
        <label className="flex flex-col gap-0.5">{L("Calculation ref.", "مرجع الحسابات")}<input name="calcRef" placeholder="CALC-..." className={`${field} w-28`} /></label>
      </>)}
      <label className="flex min-w-[12rem] flex-1 flex-col gap-0.5">{L("Comment (needed to reject)", "تعليق (مطلوب عند الرفض)")}<input name="comment" className={field} /></label>
      <Btn name="decision" value="APPROVE" className="!px-2 !py-1 text-xs">{L("Approve", "اعتماد")}</Btn>
      <Btn name="decision" value="REJECT" variant="secondary" className="!px-2 !py-1 text-xs">{L("Reject", "رفض")}</Btn>
    </ActionForm>
  );
}

/** Submit the next revision with the scaffold's new height, load and type. */
export function RevisionForm({ scaffold, ar }: { scaffold: { id: string; heightM: number; loadClass: string; type: string }; ar: boolean }) {
  const L = (en: string, a: string) => (ar ? a : en);
  const typeName: Record<string, [string, string]> = { BASE_SUPPORTED: ["Base supported", "مرتكزة على الأرض"], MOBILE: ["Mobile tower", "برج متحرك"], UNDERHUNG: ["Hanging (underhung)", "معلقة"] };
  return (
    <ActionForm action={submitRevision} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
      <input type="hidden" name="scaffoldId" value={scaffold.id} />
      <label className="flex flex-col gap-0.5">{L("Height, m", "الارتفاع، م")}<input name="heightM" type="number" step="0.1" min={1} max={120} defaultValue={scaffold.heightM} className={`${field} w-20`} /></label>
      <label className="flex flex-col gap-0.5">{L("Load class", "فئة الحمل")}<select name="loadClass" defaultValue={LOADS.includes(scaffold.loadClass) ? scaffold.loadClass : LOADS[1]} className={field}>{LOADS.map((l) => <option key={l}>{l}</option>)}</select></label>
      <label className="flex flex-col gap-0.5">{L("Type", "النوع")}<select name="type" defaultValue={scaffold.type} className={field}>{TYPES.map((t) => <option key={t} value={t}>{ar ? typeName[t][1] : typeName[t][0]}</option>)}</select></label>
      <label className="flex min-w-[12rem] flex-1 flex-col gap-0.5">{L("What changed", "ما الذي تغير")}<input name="comment" className={field} /></label>
      <Btn variant="secondary" className="!px-2 !py-1 text-xs">{L("Submit revision", "تقديم مراجعة")}</Btn>
    </ActionForm>
  );
}
