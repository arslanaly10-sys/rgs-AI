import { prisma } from "@/lib/db";
import { requireSession, isClient } from "@/lib/session";
import { Card, PageHeader, Pill } from "@/components/ui";
import { Check, X } from "lucide-react";
import { none } from "@/lib/i18n";

// Trust is earned from evidence, level by level. Each level widens what the agents may do without a person
// in the loop and how deeply the portal plugs into the client's systems.
const LEVELS = [
  { n: 1, en: "Pilot", ar: "تجريبي", unlock: ["Portal access for named users, read-mostly", "Agents suggest; every action needs a person", "Weekly report by email"], unlockAr: ["دخول للمستخدمين المحددين للقراءة غالباً", "الوكلاء يقترحون ويوافق شخص على كل إجراء", "تقرير أسبوعي بالبريد"] },
  { n: 2, en: "Project partner", ar: "شريك مشروع", unlock: ["Agents act automatically with 24 h undo", "WhatsApp / Teams instructions accepted", "Digital sign-off of ITPs, VOs and handovers"], unlockAr: ["الوكلاء ينفذون تلقائياً مع تراجع 24 ساعة", "قبول التعليمات عبر واتساب وتيمز", "التوقيع الرقمي على الفحوصات وأوامر التغيير والتسليم"] },
  { n: 3, en: "Integrated", ar: "متكامل", unlock: ["Ariba / Oracle sync: claims and invoices flow without re-keying", "Gate & permit systems connected (badges, PTW)", "Small VOs (< SAR 25k) pre-approved within a monthly cap"], unlockAr: ["مزامنة أريبا وأوراكل للمستخلصات والفواتير", "ربط أنظمة البوابات والتصاريح", "اعتماد مسبق لأوامر التغيير الصغيرة ضمن سقف شهري"] },
  { n: 4, en: "Strategic", ar: "استراتيجي", unlock: ["Framework rates & multi-year turnaround planning", "Shared KPIs with gain-share on schedule and safety", "Joint control-room screen and quarterly board review"], unlockAr: ["أسعار إطارية وتخطيط إيقافات لعدة سنوات", "مؤشرات مشتركة مع مشاركة المكاسب", "شاشة تحكم مشتركة ومراجعة ربع سنوية"] },
];

type Crit = { en: string; ar: string; ok: boolean; val: string };

export default async function Trust() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const orgIds = client ? [s.user.orgId] : (await prisma.contract.findMany({ select: { clientId: true } })).map((c) => c.clientId);
  const orgs = await prisma.organization.findMany({ where: { id: { in: [...new Set(orgIds)] } }, include: { contracts: { include: { sites: true } } }, orderBy: { name: "asc" } });
  const yearAgo = new Date(Date.now() - 365 * 86_400_000);

  const cards = [];
  for (const o of orgs) {
    const siteIds = o.contracts.flatMap((c) => c.sites.map((x) => x.id));
    if (!siteIds.length) continue;
    const start = o.contracts.map((c) => c.startDate).filter(Boolean).sort((a, b) => a!.getTime() - b!.getTime())[0] ?? new Date(Date.now() - 90 * 86_400_000);
    const months = Math.max(1, Math.round((Date.now() - start.getTime()) / (30 * 86_400_000)));
    const [inc, commits, ncrs, fb, acts] = await Promise.all([
      prisma.incident.count({ where: { siteId: { in: siteIds }, at: { gte: yearAgo }, kind: { in: ["MEDICAL_TREATMENT", "RESTRICTED_WORK", "LTI"] } } }),
      prisma.commitment.findMany({ where: { siteId: { in: siteIds } } }),
      prisma.ncr.findMany({ where: { siteId: { in: siteIds } } }),
      prisma.clientFeedback.findMany({ where: { siteId: { in: siteIds } }, orderBy: { period: "desc" }, take: 3 * siteIds.length }),
      prisma.agentAction.groupBy({ by: ["status"], where: { siteId: { in: siteIds } }, _count: true }),
    ]);
    const rgsDone = commits.filter((c) => c.kind === "COMMITMENT" && c.status === "DONE");
    const onTime = rgsDone.length ? rgsDone.filter((c) => c.doneAt && c.doneAt <= c.dueAt).length / rgsDone.length : 1;
    const deps = commits.filter((c) => c.kind === "DEPENDENCY" && c.party === "CLIENT");
    const depsOk = deps.length ? deps.filter((c) => c.status !== "MISSED").length / deps.length : 1;
    const closed = ncrs.filter((n) => n.status === "CLOSED");
    const ncrOk = ncrs.length ? closed.filter((n) => n.closedAt && n.closedAt <= n.dueAt).length / Math.max(1, ncrs.filter((n) => n.status === "CLOSED" || n.dueAt < new Date()).length) : 1;
    const score = fb.length ? fb.reduce((a, f) => a + (f.safety + f.quality + f.schedule + f.comms) / 4, 0) / fb.length : 0;
    const total = acts.reduce((a, g) => a + g._count, 0);
    const undone = acts.find((g) => g.status === "UNDONE")?._count ?? 0;
    const undoRate = total ? undone / total : 0;
    const crit: Crit[] = [
      { en: "No recordable injury in 12 months", ar: "لا إصابات مسجلة خلال 12 شهراً", ok: inc === 0, val: `${inc}` },
      { en: "RGS commitments kept on time ≥ 90 %", ar: "التزامات RGS في موعدها ≥ 90٪", ok: onTime >= 0.9, val: `${Math.round(onTime * 100)} %` },
      { en: "Client score ≥ 4.0 / 5 (last 3 months)", ar: "تقييم العميل ≥ 4.0 / 5", ok: score >= 4, val: score ? score.toFixed(1) : none(s.lang) },
      { en: "NCRs closed by due date ≥ 80 %", ar: "إغلاق عدم المطابقة في الموعد ≥ 80٪", ok: ncrOk >= 0.8, val: `${Math.round(ncrOk * 100)} %` },
      { en: "Agent actions undone < 3 %", ar: "إجراءات الوكلاء الملغاة < 3٪", ok: undoRate < 0.03, val: `${(undoRate * 100).toFixed(1)} % ${L(`of ${total}`, `من ${total}`)}` },
      { en: "Client dependencies met ≥ 85 %", ar: "اعتماديات العميل المنجزة ≥ 85٪", ok: depsOk >= 0.85, val: `${Math.round(depsOk * 100)} %` },
      { en: "Working together ≥ 12 months", ar: "العمل معاً ≥ 12 شهراً", ok: months >= 12, val: `${months} ${L("mo", "شهر")}` },
    ];
    const met = crit.filter((c) => c.ok).length;
    const level = met >= 7 ? 4 : met >= 5 ? 3 : met >= 3 ? 2 : 1;
    const need = [0, 3, 5, 7][level] ?? 7; // criteria needed for the next level
    cards.push({ o, crit, met, level, need, sites: o.contracts.flatMap((c) => c.sites.map((x) => x.code)) });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={client ? L("Our working relationship with RGS", "علاقة العمل مع RGS") : L("Clients & trust levels", "العملاء ومستويات الثقة")}
        sub={L(
          "Trust is earned from the record, not sold. Each level is reached on measured evidence and widens what the agents may do on their own and how deeply the portal connects to your systems. Drop below and it steps back automatically.",
          "الثقة تُكتسب من السجل. كل مستوى يُبلغ بأدلة مقاسة ويوسع ما يفعله الوكلاء ذاتياً وعمق ربط البوابة بأنظمتكم. وعند الهبوط يتراجع تلقائياً.",
        )}
      />
      <div className="grid gap-3 md:grid-cols-4">
        {LEVELS.map((lv) => (
          <div key={lv.n} className="rounded-xl border border-line bg-white p-3">
            <div className="text-xs text-muted">{L("Level", "المستوى")} {lv.n}</div>
            <div className="font-semibold">{ar ? lv.ar : lv.en}</div>
            <ul className="mt-2 list-disc space-y-1 ps-4 text-xs text-slate-600">{(ar ? lv.unlockAr : lv.unlock).map((u) => <li key={u}>{u}</li>)}</ul>
          </div>
        ))}
      </div>
      {cards.map(({ o, crit, met, level, need, sites }) => (
        <Card key={o.id} title={`${ar ? o.nameAr : o.name}, ${sites.join(", ")}`} actions={<Pill tone={level >= 3 ? "good" : level === 2 ? "info" : "neutral"}>{L("Level", "المستوى")} {level}: {ar ? LEVELS[level - 1].ar : LEVELS[level - 1].en}</Pill>}>
          <div className="mb-3 flex gap-1" aria-label={L(`Level ${level} of 4`, `المستوى ${level} من 4`)}>
            {LEVELS.map((lv) => <div key={lv.n} className={`h-2 flex-1 rounded ${lv.n <= level ? "bg-brand" : "bg-slate-200"}`} />)}
          </div>
          <ul className="grid gap-1 md:grid-cols-2">
            {crit.map((c) => (
              <li key={c.en} className="flex items-center gap-2 text-sm">
                {c.ok ? <Check className="h-4 w-4 text-tgreen" aria-label="met" /> : <X className="h-4 w-4 text-tred" aria-label="not met" />}
                <span className="flex-1">{ar ? c.ar : c.en}</span>
                <span className="font-mono text-xs text-muted">{c.val}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-600">
            {level < 4
              ? L(`${met} of 7 criteria met. ${need - met} more to reach ${LEVELS[level].en}: ${LEVELS[level].unlock[0]}.`, `${met} من 7 معايير. يلزم ${need - met} للوصول إلى ${LEVELS[level].ar}.`)
              : L("Top level. Reviewed quarterly with both leadership teams.", "أعلى مستوى. يُراجع ربع سنوياً.")}
          </p>
        </Card>
      ))}
    </div>
  );
}
