import assert from "node:assert/strict";
import test from "node:test";
import { arrowScaleMaximum } from "../src/lib/draw.js";

test("arrow scales use eligible magnitudes from the selected period or the whole run", () => {
  const windows = {
    all: { u: [3], v: [4], tier: [2] },
    early: { u: [6, 100], v: [8, 0], tier: [3, 1] },
    middle: { u: [0], v: [0], tier: [2] },
    late: { u: [9], v: [0], tier: [1] },
  };

  assert.equal(arrowScaleMaximum(windows, "all", false), 5);
  assert.equal(arrowScaleMaximum(windows, "early", false), 10);
  assert.equal(arrowScaleMaximum(windows, "middle", false), 0);
  assert.equal(arrowScaleMaximum(windows, "late", false), 0);
  for (const win of Object.keys(windows)) {
    assert.equal(arrowScaleMaximum(windows, win, true), 10);
  }
});
