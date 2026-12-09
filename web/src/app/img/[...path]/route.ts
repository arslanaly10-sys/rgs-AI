// Only reached when /public/img/<path> does not exist (static files win). Openly licensed photos are added over
// time; until then send the browser to the closest credited image instead of a broken picture.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";

const RULES: [RegExp, string[]][] = [
  [/pfp|fireproof/, ["/img/svc-fireproofing.jpg", "/img/site-petrochem.jpg"]],
  [/waterproof|wpf|roof/, ["/img/svc-waterproofing.jpg", "/img/photos/wpf-flat.jpg"]],
  [/insul|ins-|cladding|exchanger/, ["/img/svc-insulation.jpg", "/img/photos/tag-on-cladding.jpg"]],
  [/offshore|platform/, ["/img/site-offshore.jpg", "/img/scaffold-offshore.jpg"]],
  [/scaffold/, ["/img/scaffold-1.jpg", "/img/svc-scaffolding.jpg"]],
];
const DEFAULT = ["/img/site-petrochem.jpg", "/img/scaffold-1.jpg"];
const has = (p: string) => existsSync(join(process.cwd(), "public", p));

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const name = (await params).path.join("/").toLowerCase();
  const pick = [...(RULES.find(([re]) => re.test(name))?.[1] ?? []), ...DEFAULT].find(has);
  if (!pick) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(new URL(pick, req.url), { status: 307, headers: { "Cache-Control": "public, max-age=3600" } });
}
