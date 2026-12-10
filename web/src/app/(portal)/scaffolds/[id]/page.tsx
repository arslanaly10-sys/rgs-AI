import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, Printer, ClipboardCheck } from "lucide-react";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { tr, label, none } from "@/lib/i18n";
import { transition, coSign, clientScaffoldRequest } from "@/app/actions/scaffolds";
import { Btn, Card, PageHeader, Pill, Table, Td, TagPill, fmtDate, fmtDateTime } from "@/components/ui";
import { designNeeds, designProblem, newestFirst, REASON, type Reason } from "@/lib/design";
import { DecideForm, RevisionForm } from "@/components/DesignForms";

const FLOW = ["REQUESTED", "DESIGN_PENDING", "DESIGN_APPROVED", "ERECTING", "INSPECTION_PENDING", "ACTIVE", "DISMANTLE_REQUESTED", "DISMANTLED"] as const;

type Act = { key: Parameters<typeof transition>[1]; en: string; ar: string; roles: string[]; from: string[]; danger?: boolean };
const ACTIONS: Act[] = [
  { key: "submitDesign", en: "Submit design drawing", ar: "تقديم رسم التصميم", roles: ["RGS_MANAGER", "SUPERVISOR", "ADMIN"], from: ["REQUESTED"] },
  { key: "startErection", en: "Start erection (red tag)", ar: "بدء التركيب (بطاقة حمراء)", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], from: ["DESIGN_APPROVED"] },
  { key: "haltErection", en: "Halt erection: design not approved", ar: "إيقاف التركيب: التصميم غير معتمد", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN", "INSPECTOR"], from: ["ERECTING"], danger: true },
  { key: "erectionComplete", en: "Erection complete: request inspection", ar: "اكتمل التركيب: طلب فحص", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], from: ["ERECTING"] },
  { key: "startModification", en: "Start modification (red insert)", ar: "بدء التعديل (بطاقة حمراء)", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], from: ["ACTIVE"] },
  { key: "modificationComplete", en: "Modification complete: request inspection", ar: "اكتمل التعديل: طلب فحص", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], from: ["MODIFICATION"] },
  { key: "requestDismantle", en: "Request dismantle", ar: "طلب الفك", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], from: ["ACTIVE", "INSPECTION_PENDING"] },
  { key: "confirmDismantled", en: "Confirm dismantled", ar: "تأكيد الفك", roles: ["SUPERVISOR", "RGS_MANAGER", "ADMIN"], from: ["DISMANTLE_REQUESTED"] },
];

export default async function ScaffoldDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ signed?: string; queued?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const s = await requireSession();
  const t = tr(s.lang);
  const ar = s.lang === "ar";
  const sc = await prisma.scaffold.findUnique({ where: { id }, include: { site: { include: { contract: { include: { client: true } } } }, inspections: { orderBy: { signedAt: "desc" } }, designs: { include: { engineer: true } } } });
  if (!sc || !(await visibleSiteIds(s)).includes(sc.siteId)) notFound();
  const users = Object.fromEntries((await prisma.user.findMany()).map((u) => [u.id, u]));
  const history = await prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { at: "desc" }, take: 20 });
  const reqs = await prisma.clientRequest.findMany({ where: { scaffoldId: id }, orderBy: { createdAt: "desc" } });
  const qr = await QRCode.toDataURL(`rgs-portal://t/${sc.tagNo}`, { margin: 1, width: 160 });
  const now = new Date();
  const expired = sc.inUse && sc.tagExpiresAt && sc.tagExpiresAt < now;
  const flowIdx = FLOW.indexOf(sc.status === "MODIFICATION" ? "INSPECTION_PENDING" : (sc.status as (typeof FLOW)[number]));
  const acts = ACTIONS.filter((a) => a.roles.includes(s.user.role) && a.from.includes(sc.status)).filter((a) => !(a.key === "erectionComplete" && !sc.designApproved) && !(a.key === "haltErection" && sc.designApproved));
  const latest = sc.inspections[0];
  const revs = newestFirst(sc.designs);
  const need = designNeeds(sc, sc.site.offshore);
  const block = designProblem(sc, sc.designs, sc.site.offshore);
  const engineers = isClient(s) ? [] : await prisma.designEngineer.findMany({ orderBy: { sceExpiry: "desc" } });
  const erectionBlocked = (k: string) => (k === "startErection" || k === "erectionComplete") && !!block;
  const canCoSign = s.user.role === "CLIENT_INSPECTOR" && s.tier === "RESTRICTED" && s.user.siteIds.includes(sc.siteId) && latest && !latest.coSignedById;
  const clientCanRequest = isClient(s) && s.user.role !== "CLIENT_INSPECTOR" ? true : s.user.role === "CLIENT_INSPECTOR";

  return (
    <>
      <PageHeader
        title={sc.tagNo}
        sub={`${ar ? sc.site.nameAr : sc.site.name}, ${ar ? sc.locationAr : sc.location}`}
        actions={<>
          <Btn href={`/tag/${sc.id}`} variant="secondary"><Printer className="h-4 w-4" />{t("print")} {t("qrTag")}</Btn>
          {s.user.role === "INSPECTOR" && sc.designApproved && sc.status !== "DISMANTLED" && sc.status !== "ERECTING" && <Btn href={`/scaffolds/${sc.id}/inspect`}><ClipboardCheck className="h-4 w-4" />{t("inspect")}</Btn>}
        </>}
      />
      {sp.signed && <div className="mb-4 flex items-center gap-2 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800"><CheckCircle2 className="h-4 w-4" />{ar ? "تم توقيع الفحص وتحديث البطاقة." : "Inspection signed and tag updated."}</div>}
      {sp.queued && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{ar ? "العقدة البحرية غير متصلة: حُفظ الفحص محليًا وسيُزامن عند عودة الاتصال." : "Offshore node offline: inspection saved locally and queued for sync when the link returns."} <Link className="underline" href="/admin/sync">{t("sync")}</Link></div>}
      {expired && <div className="mb-4 flex items-center gap-2 rounded-lg bg-tred px-4 py-3 text-sm font-medium text-white"><AlertTriangle className="h-4 w-4" />{ar ? "البطاقة منتهية والسقالة قيد الاستخدام. أوقف العمل وأعد الفحص (الإجراء §4)." : "Tag expired while scaffold is in use. Stop work and re-inspect (procedure §4)."}</div>}
      {sc.status === "ERECTING" && !sc.designApproved && <div className="mb-4 flex items-center gap-2 rounded-lg bg-tred px-4 py-3 text-sm font-medium text-white"><AlertTriangle className="h-4 w-4" />{ar ? "بدأ التركيب دون رسم معتمد. يجب إيقاف التركيب (الإجراء §2)." : "Erection started without an approved drawing. Erection must stop (procedure §2)."}</div>}
      {sc.inspectionDue && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900"><b>{ar ? "إعادة فحص مطلوبة:" : "Re-inspection required:"}</b> {sc.inspectionReason}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title={t("lifecycle")}>
            <ol className="flex flex-wrap gap-y-3">
              {FLOW.map((f, i) => (
                <li key={f} className="flex items-center">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${i < flowIdx ? "bg-green-100 text-green-800" : i === flowIdx ? "bg-brand text-white" : "bg-surface text-muted"}`}>{label(f, s.lang)}</span>
                  {i < FLOW.length - 1 && <span className="mx-1 text-muted">›</span>}
                </li>
              ))}
            </ol>
            {sc.status === "MODIFICATION" && <p className="mt-2 text-xs text-muted">{ar ? "قيد التعديل: تعود إلى الفحص قبل الاستخدام." : "Under modification: returns to inspection before use."}</p>}
            {acts.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                {acts.filter((a) => !erectionBlocked(a.key)).map((a) => (
                  <form key={a.key} action={transition.bind(null, sc.id, a.key)}>
                    <Btn variant={a.danger ? "danger" : "secondary"}>{ar ? a.ar : a.en}</Btn>
                  </form>
                ))}
                {acts.some((a) => erectionBlocked(a.key)) && block && (
                  <p className="basis-full text-xs font-medium text-tred">{ar ? `التركيب موقوف: ${block.ar}.` : `Erection blocked: ${block.en}.`} <Link href="#design" className="underline">{ar ? "التصميم" : "Design"}</Link></p>
                )}
              </div>
            )}
          </Card>

          {!isClient(s) && (
            <Card title={ar ? "التصميم" : "Design"} >
              <div id="design" className="mb-2 text-sm">
                {need.category === "ENGINEERED"
                  ? <>{ar ? "يحتاج تصميماً هندسياً: " : "Needs an engineered design: "}<span className="text-muted">{need.reasons.map((r) => REASON[r as Reason][ar ? "ar" : "en"]).join(ar ? "، " : ", ")}</span></>
                  : <span className="text-muted">{ar ? "رسم قياسي يكفي لهذه السقالة." : "A standard drawing is enough for this scaffold."}</span>}
                {block && sc.status !== "REQUESTED" && <div className="mt-1 text-xs font-medium text-tred">{ar ? block.ar : block.en}</div>}
              </div>
              {revs.length > 0 && (
                <ul className="divide-y divide-line text-sm">
                  {revs.map((d) => (
                    <li key={d.id} className="py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs">{d.drawingNo} rev {d.rev}</span>
                        <Pill tone={d.status === "APPROVED" ? "good" : d.status === "SUBMITTED" ? "warn" : d.status === "REJECTED" ? "bad" : "neutral"}>{ar ? ({ APPROVED: "معتمد", SUBMITTED: "بانتظار الاعتماد", REJECTED: "مرفوض", SUPERSEDED: "مستبدل" } as Record<string, string>)[d.status] : d.status.toLowerCase()}</Pill>
                        <span className="text-xs text-muted"><bdi dir="ltr">{d.heightM} m</bdi>{ar ? "، " : ", "}{d.loadClass}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted">
                        {ar ? `أعدها ${d.designedBy}، ${fmtDate(d.submittedAt, s.lang)}` : `Drawn by ${d.designedBy}, ${fmtDate(d.submittedAt, s.lang)}`}
                        {d.decidedAt && (ar ? `؛ ${d.status === "REJECTED" ? "رفضها" : "اعتمدها"} ${d.decidedBy}، ${fmtDate(d.decidedAt, s.lang)}` : `; ${d.status === "REJECTED" ? "rejected" : "approved"} by ${d.decidedBy}, ${fmtDate(d.decidedAt, s.lang)}`)}
                        {d.engineer && (ar ? `؛ راجعها ${d.engineer.nameAr} (${d.calcRef})` : `; checked by ${d.engineer.name} (${d.calcRef})`)}
                      </div>
                      {d.comment && <div className="mt-0.5 text-xs italic">{d.comment}</div>}
                      {d.status === "SUBMITTED" && ["ADMIN", "RGS_MANAGER"].includes(s.user.role) && <DecideForm design={d} engineers={engineers} ar={ar} me={s.user.name} />}
                    </li>
                  ))}
                </ul>
              )}
              {["SUPERVISOR", "RGS_MANAGER", "ADMIN"].includes(s.user.role) && !["REQUESTED", "DISMANTLED"].includes(sc.status) && revs[0]?.status !== "SUBMITTED" && (
                <details className="mt-3 border-t border-line pt-3 text-sm">
                  <summary className="cursor-pointer font-medium">{ar ? "تقديم مراجعة جديدة" : "Submit a new revision"}</summary>
                  <RevisionForm scaffold={sc} ar={ar} />
                </details>
              )}
              <p className="mt-3 text-xs text-muted"><Link href="/designs" className="underline">{ar ? "سجل التصاميم" : "Design register"}</Link></p>
            </Card>
          )}

          <Card title={t("inspectionHistory")}>
            <Table head={[ar ? "التاريخ" : "Date", ar ? "النموذج" : "Form", ar ? "النتيجة" : "Result", ar ? "المفتش" : "Inspector", t("coSign"), ar ? "الجهاز" : "Device"]}>
              {sc.inspections.map((i) => (
                <tr key={i.id}>
                  <Td>{fmtDateTime(i.signedAt, s.lang)}{i.offline && <> <Pill tone="info">{ar ? "مُزامَن بعد انقطاع" : "synced offline"}</Pill></>}</Td>
                  <Td>{i.form}</Td>
                  <Td><TagPill color={i.result} text={label(i.result, s.lang)} /></Td>
                  <Td>{ar ? users[i.inspectorId]?.nameAr : users[i.inspectorId]?.name}</Td>
                  <Td>{i.coSignedById ? <Pill tone="good">{users[i.coSignedById]?.name}</Pill> : canCoSign && i.id === latest?.id ? (
                    <form action={coSign.bind(null, i.id)}><Btn>{t("coSign")}</Btn></form>
                  ) : none(s.lang)}</Td>
                  <Td className="font-mono text-xs">{i.deviceId ?? none(s.lang)}</Td>
                </tr>
              ))}
            </Table>
            {s.user.role === "CLIENT_INSPECTOR" && !canCoSign && latest && !latest.coSignedById && (
              <p className="mt-3 text-xs text-muted">{ar ? "التوقيع المشترك متاح فقط من جهاز موقع مسجل ببطاقة مسجلة لهذا الموقع." : "Co-signing is available only at a site terminal, with a badge registered for this site."}</p>
            )}
          </Card>

          {clientCanRequest && isClient(s) && (
            <Card title={ar ? "طلبات العميل" : "Client requests"}>
              <div className="grid gap-3 md:grid-cols-3">
                {([
                  ["MODIFICATION", ar ? "طلب تعديل" : "Request modification"],
                  ["DISMANTLE", ar ? "طلب فك" : "Request dismantle"],
                  ["SAFETY_OBSERVATION", ar ? "ملاحظة سلامة" : "Safety observation"],
                ] as const).map(([k, l]) => (
                  <form key={k} action={clientScaffoldRequest.bind(null, sc.id, k)} className="rounded-lg border border-line p-3">
                    <div className="mb-2 text-xs font-semibold">{l}</div>
                    <textarea name="description" required rows={2} className="w-full rounded border border-line p-2 text-sm" placeholder={ar ? "الوصف" : "Description"} />
                    <Btn className="mt-2 w-full" variant={k === "SAFETY_OBSERVATION" ? "danger" : "primary"}>{t("submit")}</Btn>
                  </form>
                ))}
              </div>
              {reqs.length > 0 && (
                <ul className="mt-3 divide-y divide-line text-sm">
                  {reqs.map((r) => <li key={r.id} className="flex justify-between py-1.5"><span><span className="font-mono text-xs">{r.number}</span>, {r.description}</span><Pill tone={r.status === "OPEN" ? "warn" : "good"}>{r.status}</Pill></li>)}
                </ul>
              )}
            </Card>
          )}

          <Card title={t("audit")}>
            <ul className="divide-y divide-line text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>{h.ai && <Pill tone="ai">AI</Pill>} <b>{h.userName}</b>, {h.action.replaceAll("_", " ").toLowerCase()} <span className="text-xs text-muted">{h.badgeId ?? ""}, {h.deviceId ?? ""}, {h.tier.toLowerCase()}</span></span>
                  <span className="shrink-0 text-xs text-muted">{fmtDateTime(h.at, s.lang)}</span>
                </li>
              ))}
              {history.length === 0 && <li className="py-2 text-muted">{none(s.lang)}</li>}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={t("tag")}>
            <div className="flex items-center gap-4">
              <img src={qr} alt="QR" className="h-28 w-28 rounded border border-line" />
              <div className="space-y-1.5 text-sm">
                <TagPill color={sc.tagColor} text={label(sc.tagColor, s.lang)} />
                <div className="text-xs text-muted">{ar ? "صدرت" : "Issued"}: {fmtDate(sc.tagIssuedAt, s.lang)}</div>
                <div className={`text-xs ${expired ? "font-semibold text-tred" : "text-muted"}`}>{t("expires")}: {fmtDate(sc.tagExpiresAt, s.lang)}</div>
                <div className="text-[11px] text-muted">{ar ? "الحد الأقصى 14 يومًا" : "14-day maximum"}</div>
              </div>
            </div>
          </Card>
          <Card title={ar ? "التفاصيل" : "Details"}>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted">{ar ? "العميل" : "Client"}</dt><dd>{ar ? sc.site.contract.client.nameAr : sc.site.contract.client.name}</dd>
              <dt className="text-muted">{ar ? "العقد" : "Contract"}</dt><dd className="font-mono text-xs">{sc.site.contract.code}</dd>
              <dt className="text-muted">{t("type")}</dt><dd>{label(sc.type, s.lang)}</dd>
              <dt className="text-muted">{ar ? "النظام" : "System"}</dt><dd>{sc.system}</dd>
              <dt className="text-muted">{t("height")}</dt><dd className="tabular">{sc.heightM} m</dd>
              <dt className="text-muted">{ar ? "الحجم" : "Volume"}</dt><dd className="tabular">{sc.volumeM3} m³</dd>
              <dt className="text-muted">{ar ? "فئة الحمل" : "Load class"}</dt><dd>{sc.loadClass}</dd>
              <dt className="text-muted">{ar ? "الرسم" : "Drawing"}</dt><dd className="text-xs">{sc.drawingRef ?? none(s.lang)} {sc.designApproved ? <Pill tone="good">{t("designApproved")}</Pill> : <Pill tone="warn">{t("designPending")}</Pill>}</dd>
              <dt className="text-muted">{t("inUse")}</dt><dd>{sc.inUse ? (ar ? "نعم" : "Yes") : (ar ? "لا" : "No")}</dd>
            </dl>
          </Card>
          <Card title={ar ? "القاعدة" : "Rules applied"}>
            <ul className="list-disc space-y-1 ps-4 text-xs text-muted">
              <li>{ar ? "البطاقة الخضراء/الصفراء صالحة 14 يومًا كحد أقصى." : "Green/yellow tag valid 14 days maximum."}</li>
              <li>{ar ? "أي فشل حرج في قائمة الفحص يفرض البطاقة الحمراء." : "Any critical checklist failure forces a red tag."}</li>
              <li>{ar ? "المفتش المعتمد فقط يوقّع. لا يغيّر الذكاء الاصطناعي لون البطاقة أبدًا." : "Only a certified inspector signs. AI never changes a tag colour."}</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
