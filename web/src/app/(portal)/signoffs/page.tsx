import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, commercialSiteIds, isClient } from "@/lib/session";
import { pendingSignOffs } from "@/lib/signoffs";
import { Btn, Card, Kpi, PageHeader, Pill, Empty, fmtDate, sar } from "@/components/ui";
import { clientDecision } from "@/app/actions/ops";
import { certifyValuation } from "@/app/actions/commercial";
import { witnessTest, acceptHandover } from "@/app/actions/services";
import { reviewDocument, acknowledgeInstruction } from "@/app/actions/delivery";
import { none } from "@/lib/i18n";

const KINDS = ["CLAIM", "VO", "ITP", "HANDOVER", "DOC", "SI"] as const;
const KIND_LABEL: Record<string, [string, string, string]> = {
  CLAIM: ["Progress claims to certify", "مستخلصات للاعتماد", "Certifying here signs the valuation; RGS invoices on certification (ZATCA e-invoice)."],
  VO: ["Change orders to approve", "أوامر تغيير للموافقة", "Already approved by an RGS manager, with evidence. Nothing is charged until you approve."],
  ITP: ["ITP witness & hold points", "نقاط الفحص والتوقف", "RGS has passed the test; your witness signature releases the hold."],
  HANDOVER: ["Handovers to accept", "تسليمات للقبول", "Work complete and tested. Check the dossier and punch list before you accept."],
  DOC: ["Documents to review", "مستندات للمراجعة", "Code A approved, B approved with comments, C revise and resubmit."],
  SI: ["Your instructions waiting for RGS", "تعليماتكم بانتظار RGS", "Shown so you can chase; RGS must acknowledge."],
};

export default async function SignOffs() {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const commercial = (await commercialSiteIds(s)).length > 0;
  const items = await pendingSignOffs(prisma, siteIds, commercial);
  const sites = new Map((await prisma.site.findMany({ where: { id: { in: siteIds } } })).map((x) => [x.id, x.code]));
  const approver = client && (s.user.role === "CLIENT_ADMIN" || s.user.clientRole === "approver");
  const witness = client && ["CLIENT_INSPECTOR", "CLIENT_ADMIN", "CLIENT_REP"].includes(s.user.role) && s.user.clientRole !== "owner_viewer";
  const reviewer = client && s.user.clientRole !== "owner_viewer";
  const rgsLead = !client && ["ADMIN", "RGS_MANAGER", "SUPERVISOR"].includes(s.user.role);
  const blockedHo = new Set((await prisma.punchItem.findMany({ where: { category: "A", status: { not: "VERIFIED" }, packageId: { in: items.filter((i) => i.kind === "HANDOVER").map((i) => i.id) } }, select: { packageId: true } })).map((p) => p.packageId));
  const age = (d: Date) => Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));
  const money = items.reduce((a, i) => a + (i.amountSar ?? 0), 0);
  const oldest = items.length ? age(items[0].since) : 0;

  const action = (i: (typeof items)[number]) => {
    switch (i.kind) {
      case "VO":
        return approver ? (
          <div className="flex flex-wrap gap-1">
            <form action={clientDecision.bind(null, i.id, true)} className="flex gap-1"><input name="comment" placeholder={L("comment", "ملاحظة")} className="w-28 rounded border border-line px-1 text-xs" /><Btn>{L("Approve", "موافقة")}</Btn></form>
            <form action={clientDecision.bind(null, i.id, false)} className="flex gap-1"><input name="comment" required placeholder={L("reason", "السبب")} className="w-24 rounded border border-line px-1 text-xs" /><Btn variant="danger">{L("Reject", "رفض")}</Btn></form>
          </div>
        ) : null;
      case "CLAIM":
        return approver ? (
          <div className="flex flex-wrap gap-1">
            <form action={certifyValuation.bind(null, i.id, true)}><Btn>{L("Certify", "اعتماد")}</Btn></form>
            <Btn href={i.href} variant="ghost">{L("Review lines", "مراجعة البنود")}</Btn>
          </div>
        ) : <Btn href={i.href} variant="ghost">{L("Open", "فتح")}</Btn>;
      case "ITP":
        return witness ? <form action={witnessTest.bind(null, i.id)}><Btn>{L("Sign as witnessed", "توقيع الشهادة")}</Btn></form> : null;
      case "HANDOVER":
        return (
          <div className="flex flex-wrap gap-1">
            <Btn href={i.href} variant="ghost">{L("Dossier & punch list", "الملف وقائمة الملاحظات")}</Btn>
            {approver && !blockedHo.has(i.id) && <form action={acceptHandover.bind(null, i.id)}><Btn>{L("Accept", "قبول")}</Btn></form>}
            {blockedHo.has(i.id) && <span className="text-xs text-amber-700">{L("cat A punch open", "ملاحظات A مفتوحة")}</span>}
          </div>
        );
      case "DOC":
        return reviewer ? (
          <form action={reviewDocument.bind(null, i.id)} className="flex flex-wrap items-center gap-1">
            {(["A", "B", "C"] as const).map((c) => (
              <label key={c} className="flex items-center gap-0.5 text-xs"><input type="radio" name="code" value={c} required defaultChecked={c === "A"} />{c}</label>
            ))}
            <input name="comment" placeholder={L("comments (B/C)", "ملاحظات (B/C)")} className="w-32 rounded border border-line px-1 text-xs" />
            <Btn variant="secondary">{L("Return", "إرجاع")}</Btn>
          </form>
        ) : null;
      case "SI":
        return rgsLead ? <form action={acknowledgeInstruction.bind(null, i.id)}><Btn variant="secondary">{L("Acknowledge", "تأكيد الاستلام")}</Btn></form> : null;
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={client ? L("My sign-offs", "توقيعاتي") : L("Waiting on client signatures", "بانتظار توقيعات العميل")}
        sub={L(
          "Every signature the project is waiting for, in one inbox, oldest first. Each one can be done here in a click: and each is sealed in the audit trail with your name and time.",
          "كل توقيع ينتظره المشروع في صندوق واحد، الأقدم أولاً. يمكن إنجاز كل منها هنا بنقرة: ويُختم في سجل التدقيق باسمكم والوقت.",
        )}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={L("Waiting", "بانتظار")} value={String(items.length)} tone={items.length > 6 ? "warn" : "neutral"} />
        <Kpi label={L("Urgent", "عاجل")} value={String(items.filter((i) => i.urgent).length)} sub={L("hold points, overdue reviews, claims", "نقاط توقف ومراجعات متأخرة")} tone={items.some((i) => i.urgent) ? "warn" : "good"} />
        <Kpi label={L("Oldest", "الأقدم")} value={`${oldest} d`} tone={oldest > 7 ? "bad" : oldest > 3 ? "warn" : "good"} />
        {commercial ? <Kpi label={L("Value waiting", "القيمة المعلقة")} value={sar(money)} /> : <Kpi label={L("Commercial items", "البنود التجارية")} value={none(s.lang)} sub={L("not shown in the owner view", "غير معروضة لمالك الأصل")} />}
      </div>
      {items.length === 0 && <Card><Empty>{L("Nothing waiting for a signature.", "لا شيء بانتظار التوقيع.")}</Empty></Card>}
      {KINDS.map((k) => {
        const list = items.filter((i) => i.kind === k);
        if (!list.length) return null;
        const [en, a, hint] = KIND_LABEL[k];
        return (
          <Card key={k} title={`${L(en, a)} (${list.length})`}>
            <p className="mb-2 text-xs text-muted">{hint}</p>
            <ul className="divide-y divide-line">
              {list.map((i) => (
                <li key={`${i.kind}-${i.id}`} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={i.href} className="font-mono text-xs text-brand">{i.ref}</a>
                      <span className="font-medium">{i.title}</span>
                      {i.urgent && <Pill tone="bad">{L("urgent", "عاجل")}</Pill>}
                    </div>
                    <div className="text-xs text-muted">
                      {sites.get(i.siteId) ?? ""}, {L("since", "منذ")} {fmtDate(i.since, s.lang)} ({age(i.since)} {L("d", "يوم")})
                      {i.amountSar !== undefined && <>, {sar(i.amountSar)}</>}
                    </div>
                  </div>
                  {action(i)}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
