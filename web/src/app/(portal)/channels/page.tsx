import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireSession, scopedSiteIds, isClient } from "@/lib/session";
import { availableDemos } from "@/lib/photo-demos";
import { PageHeader, Pill } from "@/components/ui";
import { Composer } from "./Composer";
import { KindIcon } from "@/components/icons";

const CH: Record<string, { en: string; color: string; bg: string }> = {
  WHATSAPP: { en: "WhatsApp", color: "#00a884", bg: "#efeae2" },
  TEAMS: { en: "Teams", color: "#5b5fc7", bg: "#f5f5f5" },
  EMAIL: { en: "Email", color: "#0f6cbd", bg: "#fafafa" },
};

export default async function Channels({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const s = await requireSession();
  const ar = s.lang === "ar";
  const L = (en: string, a: string) => (ar ? a : en);
  const client = isClient(s);
  const siteIds = await scopedSiteIds(s);
  const msgs = await prisma.channelMessage.findMany({ where: client ? { siteId: { in: siteIds }, OR: [{ thread: { endsWith: s.user.id } }, { fromName: s.user.name }, { thread: { contains: s.user.orgId } }] } : { OR: [{ siteId: { in: siteIds } }, { siteId: null }] }, orderBy: { at: "asc" } });
  const threads = new Map<string, { name: string; channel: string; last: Date; preview: string; n: number }>();
  for (const m of msgs) threads.set(m.thread, { name: m.threadName, channel: m.channel, last: m.at, preview: m.text.slice(0, 70), n: (threads.get(m.thread)?.n ?? 0) + 1 });
  const list = [...threads.entries()].sort((a, b) => b[1].last.getTime() - a[1].last.getTime());
  const { t } = await searchParams;
  const sel = t && threads.has(t) ? t : list[0]?.[0];
  const cur = sel ? threads.get(sel)! : null;
  const conv = msgs.filter((m) => m.thread === sel);
  const ch = CH[cur?.channel ?? "WHATSAPP"];
  const personas = client ? [{ id: s.user.id, label: s.user.name }] : (await prisma.user.findMany({ where: { active: true }, orderBy: [{ orgId: "asc" }, { name: "asc" }] })).map((u) => ({ id: u.id, label: `${u.name} (${u.orgId})` }));
  const photos = availableDemos().map((p) => ({ file: p.file, title: ar ? p.titleAr : p.title }));
  const chips = ar ? ["ما حالة ABQ-P3-SC-0004؟", "متى يكتمل العمل؟", "أرسل كشف الحساب", "التصاريح الحالية"] : ["Status of ABQ-P3-SC-0004?", "When will insulation finish?", "Send me the statement", "Which permits are open?", "Please add 2 removable boxes on HV-122"];
  return (
    <div className="space-y-4">
      <PageHeader title={L("Agent conversations on WhatsApp, Teams and email", "محادثات الوكلاء عبر واتساب وتيمز والبريد")} sub={L("Clients and site teams message RGS on the channels they already use. The concierge answers from live portal data in Arabic or English, hands photos to the photo inspector and instructions to intake, and calls a person when it should. This demo phone drives the same agents as the real webhooks.", "يراسل العملاء وفرق الموقع RGS على قنواتهم المعتادة، ويرد الوكيل من بيانات البوابة الحية بالعربية أو الإنجليزية.")} />
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <ul className="max-h-[680px] space-y-1 overflow-auto rounded-xl border border-line bg-white p-2">
          {list.map(([id, th]) => (
            <li key={id}>
              <Link href={`/channels?t=${encodeURIComponent(id)}`} className={`block rounded-lg p-2 text-sm hover:bg-surface ${id === sel ? "bg-surface" : ""}`}>
                <div className="flex items-center justify-between gap-2"><span className="truncate font-medium"><KindIcon kind={th.channel} /> {th.name}</span><span className="shrink-0 text-[11px] text-muted">{th.last.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span></div>
                <div className="truncate text-xs text-muted" dir="auto">{th.preview}</div>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mx-auto w-full max-w-[560px]">
          <div className="overflow-hidden rounded-[28px] border-[10px] border-ink shadow-xl">
            <div className="flex items-center gap-2 px-4 py-3 text-white" style={{ background: ch.color }}>
              <KindIcon kind={cur?.channel ?? "WHATSAPP"} className="h-5 w-5" /><div className="min-w-0"><div className="truncate font-semibold">{cur?.name ?? L("New conversation", "محادثة جديدة")}</div><div className="text-[11px] opacity-80">{ch.en} · {L("RGS agent answers 24/7", "وكيل RGS يرد على مدار الساعة")}</div></div>
            </div>
            <div className="h-[440px] space-y-2 overflow-auto p-3" style={{ background: ch.bg }}>
              {conv.map((m) => (
                <div key={m.id} className={`flex ${m.direction === "IN" ? "justify-start" : "justify-end"}`}>
                  <div className={`max-w-[82%] rounded-lg px-3 py-2 text-sm shadow-sm ${m.direction === "IN" ? "bg-white" : m.fromRole === "agent" ? "bg-[#d9fdd3]" : "bg-[#e7f0ff]"}`}>
                    {m.direction === "IN" && <div className="text-[11px] font-semibold" style={{ color: ch.color }}>{m.fromName}</div>}
                    {m.direction === "OUT" && m.fromRole === "agent" && <div className="mb-0.5"><Pill tone="ai">RGS agent</Pill></div>}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {m.attachment && <img src={m.attachment} alt="" className="mb-1 max-h-40 rounded" />}
                    <div className="whitespace-pre-wrap" dir="auto">{m.text}</div>
                    <div className="mt-0.5 text-end text-[11px] text-muted">{m.at.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-line bg-white p-3">
              <Composer key={sel} personas={personas} photos={photos} defaultAs={client ? s.user.id : personas.some((p) => p.id === sel?.split(":")[1]) ? sel!.split(":")[1] : "u-sup"} defaultChannel={cur?.channel ?? "WHATSAPP"} chips={chips} lang={s.lang} />
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-muted">{L("Real channels connect through signed webhooks: POST /api/hooks/whatsapp · /teams · /email (WhatsApp Business Cloud API, Teams bot, inbound email).", "تتصل القنوات الحقيقية عبر Webhooks موقعة.")}</p>
        </div>
      </div>
    </div>
  );
}
