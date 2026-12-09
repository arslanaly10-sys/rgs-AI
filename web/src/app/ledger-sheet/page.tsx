import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds } from "@/lib/session";
import { code128Svg } from "@/lib/code128";
import { PrintButton } from "@/app/tag/[id]/PrintButton";

/** Pre-printed paper tag log for zones where nothing electronic is allowed. Filled by hand inside, scanned at the gate, read by the agent. */
export default async function Sheet({ searchParams }: { searchParams: Promise<{ zone?: string }> }) {
  const s = await requireSession();
  const { zone } = await searchParams;
  const z = zone ? await prisma.zone.findUnique({ where: { id: zone }, include: { site: { include: { contract: { include: { client: true } } } } } }) : null;
  if (!z || !(await visibleSiteIds(s)).includes(z.siteId)) notFound();
  const all = await prisma.assetTag.findMany({ where: { siteId: z.siteId, status: { in: ["ACTIVE", "QA_HOLD", "ACCEPTED"] } }, orderBy: { tagNo: "asc" } });
  const tags = [...all.filter((t) => t.zoneId === z.id), ...all.filter((t) => t.zoneId !== z.id)];
  const sheet = `PL-${z.siteId.toUpperCase()}-${new Date().toISOString().slice(5, 10).replace("-", "")}`;
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-6 text-[11px] text-black print:p-0">
      <div className="mb-3 flex items-start justify-between border-b-2 border-black pb-2">
        <div>
          <div className="text-lg font-bold">RGS — Paper tag log · سجل البطاقات الورقي</div>
          <div>{z.site.contract.client.name} · {z.site.code} · <b>{z.code}</b> — {z.name}</div>
          <div className="mt-1 font-semibold">NO ELECTRONICS ZONE — fill by hand with the pen provided. Scan this sheet at the gate cabin on exit. · منطقة يمنع فيها الأجهزة</div>
        </div>
        <div className="text-end"><div className="[&_svg]:h-10 [&_svg]:w-48" dangerouslySetInnerHTML={{ __html: code128Svg(sheet, 40, 1) }} /><div className="font-mono">{sheet}</div><div className="mt-1 print:hidden"><PrintButton label="Print" className="" /></div></div>
      </div>
      <div className="mb-2 grid grid-cols-4 gap-2"><div>Permit no: ________</div><div>Name: ____________</div><div>Badge: ________</div><div>Date / time in: ________</div></div>
      <table className="w-full border-collapse">
        <thead><tr className="bg-gray-100">{["#", "Tag number (pre-printed)", "Item", "Seen ✓", "Colour G/Y/R", "Condition / remark", "Initials"].map((h) => <th key={h} className="border border-black px-1 py-1 text-start">{h}</th>)}</tr></thead>
        <tbody>
          {tags.slice(0, 22).map((t, i) => (
            <tr key={t.id}><td className="border border-black px-1">{i + 1}</td><td className="border border-black px-1 font-mono text-[12px] font-bold">{t.tagNo}</td><td className="border border-black px-1">{t.item.slice(0, 38)}</td><td className="border border-black px-1 w-12" /><td className="border border-black px-1 w-16">{t.service === "SCAFFOLDING" ? "" : "n/a"}</td><td className="border border-black px-1 w-40" /><td className="border border-black px-1 w-12" /></tr>
          ))}
          {Array.from({ length: 4 }).map((_, i) => <tr key={`b${i}`}><td className="border border-black px-1">+</td><td className="border border-black px-1 h-6" colSpan={1}>____-____-___-____</td><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /></tr>)}
        </tbody>
      </table>
      <div className="mt-3 grid grid-cols-2 gap-6"><div>Permit holder signature: ______________ time out: _____</div><div>Gate cabin: sheet scanned by ______________ — the tag-reader agent reads it, matches it to the register and seals the reads; uncertain digits go to the supervisor.</div></div>
    </div>
  );
}
