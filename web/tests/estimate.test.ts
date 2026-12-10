import { test } from "node:test";
import assert from "node:assert/strict";
import { quantity, lineCost, priceEstimate, rateCardPrice, sanitizeLine, CONDITIONS } from "../src/lib/estimate";

test("estimate: scaffold volume is l × w × h × count", () => {
    assert.equal(quantity({ kind: "SCAFFOLD", desc: "", l: 10, w: 2, h: 5, count: 3 }), 300);
});
test("estimate: pipe insulation area uses the finished outer diameter", () => {
    // 6 in pipe, OD 168.3 mm, 50 mm insulation: π × 0.2683 m × 100 m
    assert.ok(Math.abs((quantity({ kind: "INS_PIPE", desc: "", metres: 100, nps: 6, thk: 50 })) - (Math.PI * 0.2683 * 100)) < 1e-3);
});
test("estimate: site condition multiplies labour only", () => {
    const x = { kind: "WATERPROOF" as const, desc: "", area: 1000, system: "PU" };
    const a = lineCost(x, 40, "STANDARD"), b = lineCost(x, 40, "OFFSHORE");
    assert.ok(Math.abs((b.labour / a.labour) - (CONDITIONS.OFFSHORE.factor)) < 1e-6);
    assert.equal(b.materials, a.materials);
});
test("estimate: price is cost over one minus margin, after overhead and risk", () => {
    const p = priceEstimate([{ kind: "LUMP", desc: "", cost: 100_000 }], { labourRate: 40, condition: "STANDARD", overheadPct: 10, riskPct: 5, marginPct: 20 });
    assert.ok(Math.abs((p.cost) - (100_000 * 1.1 * 1.05)) < 1e-6);
    assert.ok(Math.abs((p.price) - (p.cost / 0.8)) < 1e-6);
    assert.ok(Math.abs((p.margin / p.price) - (0.2)) < 1e-6);
});
test("estimate: prices against the client's rate card where it covers the line", () => {
    const x = { kind: "SCAFFOLD" as const, desc: "", l: 10, w: 1, h: 10, count: 1, weeks: 4 };
    assert.ok(Math.abs((rateCardPrice(x, { "SCF-ERECT": 38, "SCF-DISM": 14, "SCF-HIRE": 6.5 }) ?? 0) - (100 * (38 + 14 + 26))) < 1e-6);
    assert.equal(rateCardPrice(x, {}), null);
    assert.equal(rateCardPrice({ kind: "LUMP", desc: "", cost: 1 }, { "SCF-ERECT": 1 }), null);
});
test("estimate: sanitizes browser input", () => {
    assert.equal(sanitizeLine({ kind: "NOPE" }), null);
    const x = sanitizeLine({ kind: "SCAFFOLD", desc: "x".repeat(500), l: -4, h: "abc", count: 0, w: 1e9 })!;
    assert.equal(x.desc.length, 160);
    assert.equal(x.l, 0);
    assert.equal(x.h, 0);
    assert.equal(x.count, 1);
    assert.equal(x.w, 1000);
});
