// Server-side image guard: openly licensed photos are added over time, so fall back to one that exists
// rather than render a broken image.
import { existsSync } from "node:fs";
import { join } from "node:path";

const cache = new Map<string, boolean>();
const has = (src: string) => {
  if (!cache.has(src)) cache.set(src, src.startsWith("/") && existsSync(join(process.cwd(), "public", src)));
  return cache.get(src)!;
};

export function imgOr(src: string | null | undefined, opts: { offshore?: boolean; service?: string | null } = {}): string {
  if (src && (src.startsWith("data:") || has(src))) return src;
  const bySvc: Record<string, string[]> = { SCAFFOLDING: ["/img/svc-scaffolding.jpg", "/img/scaffold-1.jpg"], WATERPROOFING: ["/img/svc-waterproofing.jpg", "/img/photos/wpf-flat.jpg"], INSULATION: ["/img/svc-insulation.jpg", "/img/photos/tag-on-cladding.jpg"], FIREPROOFING: ["/img/svc-fireproofing.jpg", "/img/site-petrochem.jpg"] };
  const svcHit = (opts.service ? bySvc[opts.service] ?? [] : []).find(has);
  if (svcHit) return svcHit;
  const fallbacks = opts.offshore ? ["/img/site-offshore.jpg", "/img/scaffold-offshore.jpg"] : ["/img/site-petrochem.jpg", "/img/scaffold-1.jpg", "/img/svc-scaffolding.jpg"];
  return fallbacks.find(has) ?? "";
}
