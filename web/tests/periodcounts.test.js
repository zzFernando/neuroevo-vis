import assert from "node:assert/strict";
import test from "node:test";
import { periodCounts } from "../src/lib/periodcounts.js";

const tiers = { all: [3, 2, 1, 0, 3], early: [1, 1, 0, 0, 2], middle: [0, 0, 0, 0, 0], late: [3, 0, 0, 0, 1] };
const legacy = { summary: { supported_cells: 4, eligible_cells: 3, stable_cells: 2 },
  windows: Object.fromEntries(Object.entries(tiers).map(([p, tier]) => [p, { tier }])) };

test("periodCounts counts the tiers of a version 1.0.0 file", () => {
  assert.deepEqual(periodCounts(legacy, "all"), { supported_cells: 4, eligible_cells: 3, stable_cells: 2 });
  assert.deepEqual(periodCounts(legacy, "early"), { supported_cells: 3, eligible_cells: 1, stable_cells: 0 });
  assert.deepEqual(periodCounts(legacy, "middle"), { supported_cells: 0, eligible_cells: 0, stable_cells: 0 });
  assert.deepEqual(periodCounts(legacy, "late"), { supported_cells: 2, eligible_cells: 1, stable_cells: 1 });
});

test("periodCounts reads summary.by_window of a version 1.1.0 file", () => {
  const late = { supported_cells: 76, eligible_cells: 36, stable_cells: 9 };
  const run = { ...legacy, schema_version: "1.1.0", summary: { ...legacy.summary, by_window: { late } } };
  assert.equal(periodCounts(run, "late"), late);
});
