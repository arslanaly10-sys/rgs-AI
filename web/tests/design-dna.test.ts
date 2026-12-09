// Keeps design/rgs-design-dna.json honest: every field of the design-dna schema is filled,
// its colours are the CSS tokens the app really uses, and the measured screenshot palette
// still contains the brand navy and orange. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const dna = JSON.parse(readFileSync(join(root, "design/rgs-design-dna.json"), "utf8"));
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const schema = readFileSync(join(root, "../.claude/skills/design-dna/references/schema.md"), "utf8");

const cssVar = (name: string) => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(m, `--${name} not found in globals.css`);
  return m[1].toLowerCase();
};
const get = (path: string) => path.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), dna);

// The same CIE76 ΔE the skill's scripts use (scripts/color-math.mjs).
const lab = (hex: string) => {
  const f = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [R, G, B] = [1, 3, 5].map((i) => f(parseInt(hex.slice(i, i + 2), 16)));
  const t = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = t((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = t(R * 0.2126 + G * 0.7152 + B * 0.0722), z = t((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const dE = (a: string, b: string) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

test("design DNA fills every required field of the design-dna schema", () => {
  // Field lists sit under "### `meta`" or "#### `design_system.color`" headings as "- `name`" bullets.
  let prefix = "";
  const missing: string[] = [];
  let checked = 0;
  for (const line of schema.split("\n")) {
    if (line.startsWith("## Field Guidance")) break;
    const h = line.match(/^#{3,4} `([^`]+)`/);
    if (h) { prefix = h[1]; continue; }
    const f = line.match(/^- `([^`]+)`(.*)$/);
    if (!f || !prefix || f[2].includes("(optional)")) continue;
    const path = `${prefix}.${f[1]}`;
    const v = get(path);
    checked++;
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0 && !path.endsWith("post_processing"))) missing.push(path);
  }
  assert.ok(checked > 150, `only ${checked} schema fields found; has schema.md changed shape?`);
  assert.deepEqual(missing, []);
});

test("design DNA colours are the tokens in globals.css", () => {
  const c = dna.design_system.color;
  assert.equal(c.primary.hex, cssVar("brand"));
  assert.equal(c.accent.hex, cssVar("brand-accent"));
  assert.equal(c.secondary.hex, cssVar("muted"));
  assert.equal(c.surface.background, cssVar("surface"));
  assert.equal(c.semantic.success, cssVar("tag-green"));
  assert.equal(c.semantic.warning, cssVar("tag-yellow"));
  assert.equal(c.semantic.error, cssVar("tag-red"));
  for (const v of ["surface", "line", "muted", "ink"]) assert.ok(c.neutral.scale.includes(cssVar(v)), `neutral.scale lacks --${v}`);
});

test("measured palette still shows the brand navy and orange", () => {
  const measured: { hex: string; coverage: number }[] = dna.design_system.color.measured_palette;
  const nearest = (hex: string) => Math.min(...measured.map((m) => dE(m.hex, hex)));
  assert.ok(nearest(dna.design_system.color.primary.hex) < 3, "navy drifted from the measured screenshot");
  assert.ok(nearest(dna.design_system.color.accent.hex) < 6, "orange drifted from the measured screenshot");
  const total = measured.reduce((a, m) => a + m.coverage, 0);
  assert.ok(Math.abs(total - 1) < 0.01, "measured coverage should sum to 1");
});
