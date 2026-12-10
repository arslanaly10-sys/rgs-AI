import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastCostAtCompletion, COST_CATS, type CostCat } from "../src/lib/pnl";

const by = (v: Partial<Record<CostCat, number>>) => Object.fromEntries(COST_CATS.map((k) => [k, v[k] ?? 0])) as Record<CostCat, number>;

test("a job on budget forecasts its budget", () => {
  assert.equal(forecastCostAtCompletion(by({ LABOUR: 500 }), by({ LABOUR: 1000 }), 0.5), 1000);
});

test("a line running over keeps its overrun rate to the end", () => {
  // half done, labour spent 600 against 500 earned: 20% over, the remaining 500 costs 600
  assert.equal(forecastCostAtCompletion(by({ LABOUR: 600 }), by({ LABOUR: 1000 }), 0.5), 1200);
});

test("a line running under finishes at budget: savings are not banked early", () => {
  // half done, materials spent 400 against 500 earned: the remaining 500 still costs 500
  assert.equal(forecastCostAtCompletion(by({ MATERIALS: 400 }), by({ MATERIALS: 1000 }), 0.5), 900);
});

test("lines are forecast independently", () => {
  const f = forecastCostAtCompletion(by({ LABOUR: 600, MATERIALS: 400 }), by({ LABOUR: 1000, MATERIALS: 1000 }), 0.5);
  assert.equal(f, 1200 + 900);
});

test("a finished job forecasts what it actually cost", () => {
  assert.equal(forecastCostAtCompletion(by({ LABOUR: 1100, EQUIPMENT: 90 }), by({ LABOUR: 1000, EQUIPMENT: 100 }), 1), 1190);
});
