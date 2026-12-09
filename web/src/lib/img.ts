// Server-side image guard: openly licensed photos are added over time, so fall back to one that exists
// rather than render a broken image.
import { existsSync } from "node:fs";
import { join } from "node:path";

const cache = new Map<string, boolean>();
const has = (src: string) => {
  if (!cache.has(src)) cache.set(src, src.startsWith("/") && existsSync(join(process.cwd(), "public", src)));
  return cache.get(src)!;
};

export function imgOr(src: string | null | undefined, opts: { offshore?: boolean } = {}): string {
  if (src && has(src)) return src;
  const fallbacks = opts.offshore ? ["/img/site-offshore.jpg", "/img/scaffold-offshore.jpg"] : ["/img/site-petrochem.jpg", "/img/scaffold-1.jpg", "/img/svc-scaffolding.jpg"];
  return fallbacks.find(has) ?? "";
}
