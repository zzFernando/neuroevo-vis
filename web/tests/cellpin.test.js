import assert from "node:assert/strict";
import test from "node:test";
import { PERIODS, cellAcrossPeriods, cellValues, clickTarget, togglesPin } from "../src/lib/cellpin.js";

// a 2 x 2 grid; cell k = iy * 2 + ix
const window = (count, n_trans, u, v, disp, tier) => ({ count, n_trans, u, v, disp, tier });
const D = {
  grid: 2,
  windows: {
    all: window([12, 0, 30, 3], [6, 0, 9, 2], [3, null, 0.1, 0], [4, null, -0.2, 0], [0.25, null, 0.9, null], [3, 0, 2, 1]),
    early: window([2, 0, 30, 0], [1, 0, 9, 0], [1, null, 0.1, null], [0, null, -0.2, null], [0, null, 0.9, null], [1, 0, 2, 0]),
    middle: window([10, 0, 0, 3], [5, 0, 0, 2], [3.4, null, null, 0], [4.6, null, null, 0], [0.3, null, null, null], [2, 0, 0, 1]),
    late: window([0, 0, 0, 0], [0, 0, 0, 0], [null, null, null, null], [null, null, null, null], [null, null, null, null], [0, 0, 0, 0]),
  },
};

test("cellValues reads the exported values and the length of the mean vector", () => {
  assert.deepEqual(cellValues(D.windows.all, 0), { count: 12, nt: 6, mean: 5, disp: 0.25, tier: 3 });
  // a cell whose displacements all have zero length: mean 0, no direction, so no disagreement
  assert.deepEqual(cellValues(D.windows.all, 3), { count: 3, nt: 2, mean: 0, disp: null, tier: 1 });
  // a cell without data in this window
  assert.deepEqual(cellValues(D.windows.late, 0), { count: 0, nt: 0, mean: null, disp: null, tier: 0 });
});

test("cellAcrossPeriods gives one row per period in a fixed order", () => {
  const rows = cellAcrossPeriods(D, 0, 0);
  assert.deepEqual(rows.map((r) => r.win), PERIODS);
  assert.deepEqual(PERIODS, ["all", "early", "middle", "late"]);
  assert.deepEqual(rows.map((r) => r.count), [12, 2, 10, 0]);
  assert.deepEqual(rows.map((r) => r.tier), [3, 1, 2, 0]);
  assert.ok(Math.abs(rows[2].mean - Math.hypot(3.4, 4.6)) < 1e-12);
});

test("cellAcrossPeriods addresses the cell by column and row", () => {
  const rows = cellAcrossPeriods(D, 0, 1);  // k = 2
  assert.deepEqual(rows.map((r) => r.count), [30, 30, 0, 0]);
  assert.deepEqual(rows.map((r) => r.disp), [0.9, 0.9, null, null]);
  assert.deepEqual(rows.map((r) => r.tier), [2, 2, 0, 0]);
  assert.deepEqual(cellAcrossPeriods(D, 1, 0).map((r) => r.count), [0, 0, 0, 0]);
});

test("clickTarget acts on a cell with data, and on the pinned cell even without data", () => {
  const late = D.windows.late.count, all = D.windows.all.count;
  assert.deepEqual(clickTarget(all, 2, 0, 0, null), { ix: 0, iy: 0 });
  assert.equal(clickTarget(all, 2, 1, 0, null), null);
  // the cell pinned in All has no data Late: a click there still reaches it, to unpin it
  assert.equal(clickTarget(late, 2, 0, 0, null), null);
  assert.deepEqual(clickTarget(late, 2, 0, 0, { ix: 0, iy: 0 }), { ix: 0, iy: 0 });
  assert.equal(clickTarget(late, 2, 1, 0, { ix: 0, iy: 0 }), null);
  for (const [ix, iy] of [[-1, 0], [0, -1], [2, 0], [0, 2]]) assert.equal(clickTarget(all, 2, ix, iy, { ix, iy }), null);
});

test("togglesPin acts on Enter once per press, not on its key repeats", () => {
  assert.equal(togglesPin({ key: "Enter", repeat: false }), true);
  assert.equal(togglesPin({ key: "Enter" }), true);
  assert.equal(togglesPin({ key: "Enter", repeat: true }), false);
  assert.equal(togglesPin({ key: " ", repeat: false }), false);
});
