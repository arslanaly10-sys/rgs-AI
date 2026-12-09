import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { DEVICE_RULE, SOURCE, verifyScanChain } from "@/lib/ledger";
import { Btn, Card, Kpi, PageHeader, Pill, Table, Td, fmtDateTime } from "@/components/ui";
import { simulatePortal, dockExReader, recordVisual, uploadPaperLog, reviewBatch } from "@/app/actions/ledger";
import { KindIcon } from "@/components/icons";
import { Printer } from "lucide-react";
import { none } from "@/lib/i18n";

export default async function Ledger() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const siteIds = await scopedSiteIds(s);
  const rgs = !isClient(s);
  const zones = await prisma.zone.findMany({ where: { siteId: { in: siteIds }, level: { not: "GENERAL" } }, include: { site: true }, orderBy: { code: "asc" } });
  const batches = await prisma.readBatch.findMany({ where: { siteId: { in: siteIds } }, orderBy: { syncedAt: "desc" }, take: 30 });
  const chain = await prisma.tagScan.findMany({ orderBy: [{ at: "asc" }, { id: "asc" }] });
  const broken = verifyScanChain(chain);
  const mine = new Set((await prisma.assetTag.findMany({ where: { siteId: { in: siteIds } }, select: { id: true } })).map((t) => t.id));
  const reads = chain.filter((r) => r.tier === "RESTRICTED" && (!r.tagId || mine.has(r.tagId)) && (r.zoneId ? zones.some((z) => z.id === r.zoneId) : true)).slice(-40).reverse();
  const tagNo = new Map((await prisma.assetTag.findMany({ where: { id: { in: reads.map((r) => r.tagId!).filter(Boolean) } }, select: { id: true, tagNo: true } })).map((t) => [t.id, t.tagNo]));
  const zoneCode = new Map(zones.map((z) => [z.id, z.code]));
  const day = Date.now() - 86400000;
  const noElec = zones.filter((z) => z.deviceRule === "NO_ELECTRONICS");
  const offline24 = chain.filter((r) => r.batchId && r.at.getTime() > day && (!r.tagId || mine.has(r.tagId))).length;

  return (
    <div className="space-y-6">
      <PageHeader title={L("Restricted-site ledger", "سجل المواقع المقيّدة")} sub={L("Every tag read in Aramco restricted and no-electronics areas (live, offline or on paper) sealed into one tamper-evident chain.", "كل قراءة بطاقة في المناطق المقيّدة ومناطق منع الأجهزة (مباشرة أو دون اتصال أو ورقية) مختومة في سلسلة واحدة مقاومة للتلاعب.")} />

      <div className={`rounded-xl border p-4 text-sm ${broken < 0 ? "border-tgreen/40 bg-tgreen/10" : "border-tred/40 bg-tred/10"}`}>
        {broken < 0 ? <><b>✓ {L("Chain intact", "السلسلة سليمة")}</b>: {chain.length.toLocaleString()} {L("reads, each SHA-256 linked to the one before. Editing or deleting any read breaks every link after it.", "قراءة، كل منها مرتبطة بـ SHA-256 بما قبلها. أي تعديل أو حذف يكسر كل ما بعده.")} <span className="font-mono text-xs text-muted">head {chain.at(-1)?.hash?.slice(0, 16)}…</span></>
          : <><b>✗ {L("Chain broken at read", "السلسلة مكسورة عند القراءة")} #{broken + 1}</b>: {L("investigate before relying on these records.", "حقق قبل الاعتماد على هذه السجلات.")}</>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Restricted zones", "مناطق مقيّدة")} value={String(zones.length)} sub={`${noElec.length} ${L("no-electronics", "منع الأجهزة")}`} />
        <Kpi label={L("Offline reads (24h)", "قراءات دون اتصال (24س)")} value={String(offline24)} sub={L("portal, Ex reader, paper, visual", "بوابة, قارئ Ex, ورق, بصري")} />
        <Kpi label={L("Batches to review", "دفعات للمراجعة")} value={String(batches.filter((b) => b.status === "NEEDS_REVIEW").length)} tone={batches.some((b) => b.status === "NEEDS_REVIEW") ? "warn" : "good"} />
        <Kpi label={L("Camera reads blocked", "قراءات كاميرا محظورة")} value={String(chain.filter((r) => r.result === "BLOCKED" && /Camera/.test(r.note)).length)} sub={L("by policy, all time", "حسب السياسة")} />
      </div>

      <section>
        <h2 className="mb-2 font-semibold">{L("How tags are read in each zone", "كيف تُقرأ البطاقات في كل منطقة")}</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {zones.map((z) => {
            const rule = DEVICE_RULE[z.deviceRule] ?? DEVICE_RULE.CAMERA_FREE;
            return (
              <Card key={z.id} title={`${z.code}, ${ar ? z.nameAr : z.name}`} actions={<Pill tone={rule.tone}>{ar ? rule.ar : rule.en}</Pill>}>
                <p className="text-sm text-muted">{ar ? rule.howAr : rule.how}</p>
                <div className="mt-2 flex flex-wrap gap-1">{rule.allowed.map((m) => <span key={m} className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px]">{m}</span>)}</div>
                {rgs && (
                  <div className="mt-3 space-y-2 border-t border-line pt-3">
                    <div className="flex flex-wrap gap-2">
                      <form action={simulatePortal.bind(null, z.id)}><Btn variant="secondary"><KindIcon kind="GATE_PORTAL" /> {L("Simulate portal pass", "محاكاة مرور البوابة")}</Btn></form>
                      <form action={dockExReader.bind(null, z.id)}><Btn variant="secondary"><KindIcon kind="EX_READER" /> {L("Dock Ex reader", "إرساء قارئ Ex")}</Btn></form>
                      {z.deviceRule === "NO_ELECTRONICS" && <Btn variant="secondary" href={`/ledger-sheet?zone=${z.id}`}><Printer className="h-3.5 w-3.5" aria-hidden /> {L("Print paper tag log", "طباعة سجل ورقي")}</Btn>}
                    </div>
                    {z.deviceRule === "NO_ELECTRONICS" && (
                      <>
                        <form action={uploadPaperLog.bind(null, z.id)} className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="inline-flex items-center gap-1"><KindIcon kind="PAPER_LOG" /> {L("Completed sheet (scanned at gate):", "السجل المكتمل (ممسوح عند البوابة):")}</span>
                          <input type="file" name="sheet" accept="image/*" className="max-w-[14rem] text-xs" />
                          <Btn>{L("Agent: read & seal", "الوكيل: اقرأ واختم")}</Btn>
                        </form>
                        <form action={recordVisual.bind(null, z.id)} className="flex flex-wrap items-center gap-2 text-sm">
                          <KindIcon kind="VISUAL" />
                          <label className="flex items-center gap-1"><input type="checkbox" name="allGreen" defaultChecked /> {L("All colour tags seen GREEN", "كل البطاقات خضراء")}</label>
                          <input name="note" placeholder={L("Exception / remark", "ملاحظة")} className="rounded border border-line px-2 py-1 text-xs" />
                          <Btn variant="secondary">{L("Record exit declaration", "تسجيل إقرار الخروج")}</Btn>
                        </form>
                      </>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      <Card title={L("Offline read batches", "دفعات القراءة دون اتصال")}>
        <Table head={[L("Synced", "المزامنة"), L("Source", "المصدر"), L("Zone", "المنطقة"), L("Reference", "المرجع"), L("By", "بواسطة"), L("Reads", "القراءات"), L("Status", "الحالة"), ""]}>
          {batches.map((b) => (
            <tr key={b.id} className="border-t border-line">
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(b.syncedAt, s.lang)}</Td>
              <Td className="text-xs"><KindIcon kind={b.source} /> {ar ? SOURCE[b.source]?.ar : SOURCE[b.source]?.en}{b.agent && <span className="ms-1"><Pill tone="ai">agent</Pill></span>}</Td>
              <Td className="font-mono text-xs">{b.zoneId ? zoneCode.get(b.zoneId) : none(s.lang)}</Td>
              <Td className="text-xs">{b.ref}<div className="text-muted">{b.note}</div></Td>
              <Td className="text-xs">{b.by}</Td>
              <Td>{b.count}{b.uncertain > 0 && <span className="ms-1 text-xs text-amber-700">({b.uncertain} {L("uncertain", "غير مؤكد")})</span>}</Td>
              <Td><Pill tone={b.status === "NEEDS_REVIEW" ? "warn" : b.status === "REVIEWED" ? "good" : "neutral"}>{b.status.replace("_", " ").toLowerCase()}</Pill></Td>
              <Td>{rgs && b.status === "NEEDS_REVIEW" && <form action={reviewBatch.bind(null, b.id)}><Btn variant="secondary">{L("Confirm", "تأكيد")}</Btn></form>}</Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title={L("Latest restricted reads (sealed)", "أحدث القراءات المقيّدة (مختومة)")}>
        <Table head={[L("Time", "الوقت"), L("Tag", "البطاقة"), L("Method", "الطريقة"), L("By / device", "بواسطة / الجهاز"), L("Result", "النتيجة"), "Hash"]}>
          {reads.map((r) => (
            <tr key={r.id} className="border-t border-line">
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.at, s.lang)}</Td>
              <Td className="font-mono text-xs">{r.tagId ? <Link className="text-brand" href={`/tags/${tagNo.get(r.tagId)}`}>{tagNo.get(r.tagId)}</Link> : r.raw.slice(0, 26)}</Td>
              <Td className="font-mono text-xs">{r.method}</Td>
              <Td className="text-xs">{r.userName}{r.deviceId && <span className="text-muted">, {r.deviceId}</span>}</Td>
              <Td><Pill tone={r.result === "FOUND" ? "good" : r.result === "BLOCKED" ? "bad" : "warn"}>{r.result.toLowerCase()}</Pill>{r.note && <div className="text-xs text-muted">{r.note}</div>}</Td>
              <Td className="font-mono text-[11px] text-muted">{r.hash?.slice(0, 10)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
