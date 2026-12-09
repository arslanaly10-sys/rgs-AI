import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, Empty, fmtDate, fmtDateTime } from "@/components/ui";
import { SERVICES, svc } from "@/lib/services";
import { acceptHandover } from "@/app/actions/services";
import { addPunch, punchAction } from "@/app/actions/delivery";
import { Check, X, Minus } from "lucide-react";
import { label } from "@/lib/i18n";

type DossierCheck = { en: string; ar: string; ok: boolean | null; note: string; href?: string };

function Mark({ ok }: { ok: boolean | null }) {
  if (ok === null) return <Minus className="h-4 w-4 text-slate-400" aria-label="n/a" />;
  return ok ? <Check className="h-4 w-4 text-tgreen" aria-label="ok" /> : <X className="h-4 w-4 text-tred" aria-label="missing" />;
}

export default async function Handover({ searchParams }: { searchParams: Promise<{ pkg?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const { pkg: pkgId } = await searchParams;
  const siteIds = await scopedSiteIds(s);
  const pkgs = await prisma.workPackage.findMany({ where: { siteId: { in: siteIds } }, include: { site: true, tests: true }, orderBy: [{ status: "asc" }, { dueDate: "asc" }] });
  const punch = await prisma.punchItem.findMany({ where: { siteId: { in: siteIds } }, orderBy: [{ status: "asc" }, { raisedAt: "desc" }] });
  const pct = (p: (typeof pkgs)[number]) => Math.round((Math.min(p.doneQty, p.plannedQty) / p.plannedQty) * 100);
  const ready = pkgs.filter((p) => p.status === "COMPLETED");
  const handed = pkgs.filter((p) => p.status === "HANDED_OVER");
  const near = pkgs.filter((p) => ["IN_PROGRESS", "QA_HOLD"].includes(p.status) && pct(p) >= 70);
  const approver = client && (s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver");
  const verifier = client && s.user.clientRole !== "owner_viewer";
  const rgsSite = !client && ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"].includes(s.user.role);

  const sel = pkgId ? pkgs.find((p) => p.id === pkgId) : undefined;
  if (pkgId && !sel) notFound();

  let checks: DossierCheck[] = [];
  let docs: Awaited<ReturnType<typeof prisma.docRecord.findMany>> = [];
  let tagCount = 0;
  if (sel) {
    const tags = await prisma.assetTag.findMany({ where: { packageId: sel.id }, select: { tagNo: true, status: true } });
    tagCount = tags.length;
    docs = await prisma.docRecord.findMany({ where: { siteId: sel.siteId, OR: [{ service: sel.service }, { ref: { in: [sel.number, ...tags.map((t) => t.tagNo)] } }] }, orderBy: { issuedAt: "desc" } });
    const pp = punch.filter((x) => x.packageId === sel.id);
    const fails = sel.tests.filter((t) => t.result !== "PASS");
    const unwitnessed = sel.tests.filter((t) => t.clientWitness && !t.witnessedBy);
    const catA = pp.filter((x) => x.category === "A" && x.status !== "VERIFIED");
    const live = (k: string) => docs.filter((d) => d.kind === k && d.status !== "SUPERSEDED");
    checks = [
      { en: "Quantity complete", ar: "اكتمال الكمية", ok: pct(sel) >= 100, note: `${sel.doneQty} / ${sel.plannedQty} ${sel.unit}` },
      { en: "All ITP tests passed", ar: "نجاح كل اختبارات خطة الفحص", ok: fails.length === 0, note: fails.length ? `${fails.length} ${L("not passed", "لم تنجح")}: ${fails.map((t) => t.name).join(", ")}` : `${sel.tests.length} ${L("tests", "اختبارات")}`, href: `/services/${sel.id}` },
      { en: "Client witness points signed", ar: "توقيع نقاط شهادة العميل", ok: unwitnessed.length === 0, note: unwitnessed.length ? unwitnessed.map((t) => t.name).join(", ") : L("all signed", "موقعة جميعها") },
      { en: "Punch list cat A verified", ar: "التحقق من ملاحظات الفئة A", ok: catA.length === 0, note: catA.length ? `${catA.length} ${L("open", "مفتوحة")}` : L("none open", "لا يوجد") },
      { en: "Method statement & ITP approved", ar: "اعتماد بيان الطريقة وخطة الفحص", ok: live("METHOD_STATEMENT").some((d) => d.status.startsWith("APPROVED")) || live("ITP").some((d) => d.status.startsWith("APPROVED")) ? true : live("METHOD_STATEMENT").length + live("ITP").length ? false : null, note: [...live("METHOD_STATEMENT"), ...live("ITP")].map((d) => `${d.number} ${d.code || d.status}`).join(" · ") || L("not on this site register", "غير مسجلة لهذا الموقع") },
      { en: "Material certificates", ar: "شهادات المواد", ok: live("CERTIFICATE").length ? true : null, note: live("CERTIFICATE").map((d) => d.number).join(" · ") || L("agent will attach from stores issue records", "سيرفقها الوكيل من سجلات المخزن") },
      { en: "Photo evidence", ar: "الأدلة المصورة", ok: live("PHOTO").length + live("VIDEO").length > 0, note: `${live("PHOTO").length} ${L("photo sets", "مجموعات صور")}, ${live("VIDEO").length} ${L("videos", "فيديو")}` },
      { en: "Items tagged & read", ar: "بطاقات البنود", ok: tagCount > 0 ? true : null, note: tagCount ? `${tagCount} ${L("tags, each with read history", "بطاقة مع سجل القراءة")}` : L("not tagged", "بدون بطاقات") },
    ];
  }
  const score = checks.filter((c) => c.ok !== null);
  const okN = score.filter((c) => c.ok).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={L("Handover & punch list", "التسليم وقائمة الملاحظات")}
        sub={L(
          "The handover-builder agent assembles each package's dossier as the work happens — tests, witness signatures, certificates, photos, tag reads and the punch list — so handover is a review, not a paperwork chase.",
          "يجمع وكيل التسليم ملف كل حزمة أثناء العمل — الاختبارات والتوقيعات والشهادات والصور وقراءات البطاقات وقائمة الملاحظات — فيصبح التسليم مراجعة لا مطاردة أوراق.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Ready to accept", "جاهزة للقبول")} value={String(ready.length)} tone={ready.length ? "warn" : "neutral"} />
        <Kpi label={L("Handed over", "تم تسليمها")} value={String(handed.length)} tone="good" />
        <Kpi label={L("Coming up (≥70 %)", "قريباً (≥70٪)")} value={String(near.length)} />
        <Kpi label={L("Open punch items", "ملاحظات مفتوحة")} value={String(punch.filter((p) => p.status === "OPEN").length)} sub={`${punch.filter((p) => p.status === "OPEN" && p.category === "A").length} ${L("cat A (blocks handover)", "فئة A (تمنع التسليم)")}`} />
      </div>

      {sel && (
        <Card
          title={`${sel.number} · ${ar ? sel.titleAr : sel.title}`}
          actions={<Link href="/handover" className="text-sm text-brand">{L("All packages", "كل الحزم")}</Link>}
        >
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <Pill tone={sel.status === "HANDED_OVER" ? "good" : sel.status === "COMPLETED" ? "warn" : "info"}>{label(sel.status, s.lang)}</Pill>
            <span className="text-slate-600">{sel.site.code} · {svc(sel.service, s.lang)} · {sel.location}</span>
            <span className="ms-auto font-medium">{L("Dossier", "الملف")} {okN}/{score.length}</span>
          </div>
          <div className="mb-4 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full bg-tgreen" style={{ width: `${score.length ? (okN / score.length) * 100 : 0}%` }} /></div>
          <ul className="grid gap-1 md:grid-cols-2">
            {checks.map((c) => (
              <li key={c.en} className="flex items-start gap-2 rounded border border-line px-2 py-1.5 text-sm">
                <Mark ok={c.ok} />
                <div><div className="font-medium">{ar ? c.ar : c.en}</div><div className="text-xs text-slate-500">{c.href ? <a href={c.href} className="text-brand">{c.note}</a> : c.note}</div></div>
              </li>
            ))}
          </ul>
          {sel.status === "HANDED_OVER" && <p className="mt-3 text-sm text-tgreen">{L("Accepted by", "قبلها")} {sel.handedOverBy} · {fmtDateTime(sel.handedOverAt, s.lang)}</p>}
          {sel.status === "COMPLETED" && approver && checks[3]?.ok === false && <p className="mt-3 text-sm text-amber-700">{L("Acceptance opens when every category A punch item is verified.", "يفتح القبول عند التحقق من كل بنود الفئة A.")}</p>}
          {sel.status === "COMPLETED" && approver && checks[3]?.ok !== false && (
            <form action={acceptHandover.bind(null, sel.id)} className="mt-3 flex items-center gap-2">
              <Btn>{L("Accept handover", "قبول التسليم")}</Btn>
              <span className="text-xs text-slate-500">{L("Your acceptance is sealed in the audit trail; cat B items may stay open.", "يختم قبولكم في سجل التدقيق؛ يمكن بقاء بنود الفئة B مفتوحة.")}</span>
            </form>
          )}
          {docs.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1 text-sm font-semibold">{L("Documents in the dossier", "مستندات الملف")}</h3>
              <ul className="text-sm">{docs.slice(0, 10).map((d) => <li key={d.id} className="flex gap-2"><span className="font-mono text-xs text-slate-500">{d.number} rev {d.rev}</span><span>{d.title}</span><span className="text-xs text-slate-500">{d.code || d.status.toLowerCase()}</span></li>)}</ul>
            </div>
          )}
          {(client ? s.user.clientRole !== "owner_viewer" : rgsSite) && sel.status !== "HANDED_OVER" && (
            <form action={addPunch} className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <input type="hidden" name="packageId" value={sel.id} />
              <input name="text" required minLength={4} placeholder={L("Add a punch item…", "أضف ملاحظة…")} className="min-w-64 flex-1 rounded border border-line px-2 py-1.5 text-sm" />
              <input name="ref" placeholder={L("tag no. (optional)", "رقم البطاقة")} className="w-40 rounded border border-line px-2 py-1.5 text-sm" />
              <select name="category" className="rounded border border-line px-2 py-1.5 text-sm" aria-label={L("Category", "الفئة")}><option value="A">{L("Cat A — before handover", "فئة A — قبل التسليم")}</option><option value="B">{L("Cat B — after handover OK", "فئة B — بعد التسليم")}</option></select>
              <Btn variant="secondary">{L("Add", "إضافة")}</Btn>
            </form>
          )}
        </Card>
      )}

      <Card title={L("Packages", "الحزم")}>
        <Table head={[L("Package", "الحزمة"), L("Site", "الموقع"), L("Service", "الخدمة"), L("Done", "المنجز"), L("Tests", "الاختبارات"), L("Punch A/B", "ملاحظات A/B"), L("Status", "الحالة"), ""]}>
          {[...ready, ...near, ...handed].map((p) => {
            const pp = punch.filter((x) => x.packageId === p.id && x.status !== "VERIFIED");
            return (
              <tr key={p.id} className={`border-t border-line ${p.id === sel?.id ? "bg-brand/5" : ""}`}>
                <Td><div className="font-mono text-xs">{p.number}</div><div>{ar ? p.titleAr : p.title}</div></Td>
                <Td><a href={`/projects/${p.siteId}`} className="text-brand">{p.site.code}</a></Td>
                <Td><span className="inline-block h-2 w-2 rounded-full" style={{ background: SERVICES[p.service].color }} /> {SERVICES[p.service].short}</Td>
                <Td>{pct(p)} %</Td>
                <Td>{p.tests.filter((t) => t.result === "PASS").length}/{p.tests.length}</Td>
                <Td>{pp.filter((x) => x.category === "A").length} / {pp.filter((x) => x.category === "B").length}</Td>
                <Td><Pill tone={p.status === "HANDED_OVER" ? "good" : p.status === "COMPLETED" ? "warn" : "neutral"}>{label(p.status, s.lang)}</Pill>{p.handedOverAt && <div className="text-xs text-slate-500">{fmtDate(p.handedOverAt, s.lang)}</div>}</Td>
                <Td><Link href={`/handover?pkg=${p.id}`} className="text-brand">{L("Dossier", "الملف")}</Link></Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <Card title={sel ? L(`Punch list — ${sel.number}`, `قائمة الملاحظات — ${sel.number}`) : L("Punch list — all packages", "قائمة الملاحظات — كل الحزم")}>
        {(() => {
          const list = sel ? punch.filter((x) => x.packageId === sel.id) : punch;
          if (!list.length) return <Empty>{L("No punch items.", "لا توجد ملاحظات.")}</Empty>;
          return (
            <Table head={[L("Item", "البند"), L("Cat", "الفئة"), L("Raised by", "بواسطة"), L("Status", "الحالة"), ""]}>
              {list.map((x) => (
                <tr key={x.id} className="border-t border-line">
                  <Td>{x.text}{x.ref && <div className="font-mono text-xs text-slate-500">{x.ref}</div>}</Td>
                  <Td><Pill tone={x.category === "A" ? "warn" : "neutral"}>{x.category}</Pill></Td>
                  <Td className="text-xs">{x.raisedBy}<div className="text-slate-500">{fmtDate(x.raisedAt, s.lang)}</div></Td>
                  <Td><Pill tone={x.status === "VERIFIED" ? "good" : x.status === "DONE" ? "info" : "warn"}>{x.status.toLowerCase()}</Pill></Td>
                  <Td>
                    <div className="flex gap-1">
                      {rgsSite && x.status === "OPEN" && <form action={punchAction.bind(null, x.id, "DONE")}><Btn variant="secondary">{L("Done", "تم")}</Btn></form>}
                      {verifier && x.status === "DONE" && <form action={punchAction.bind(null, x.id, "VERIFY")}><Btn variant="secondary">{L("Verify", "تحقق")}</Btn></form>}
                      {verifier && x.status === "DONE" && <form action={punchAction.bind(null, x.id, "REOPEN")}><Btn variant="ghost">{L("Reopen", "إعادة فتح")}</Btn></form>}
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          );
        })()}
      </Card>
    </div>
  );
}
