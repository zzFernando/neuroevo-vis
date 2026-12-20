import assert from "node:assert/strict";
import test from "node:test";
import { curveAxis, curveAxisName, niceTicks, tickFormatter } from "../src/lib/curveaxis.js";

const labelsOf = (lo, hi) => { const t = niceTicks(lo, hi); return tickFormatter(t) && t.map(tickFormatter(t)); };
const ctx = { measureText: (s) => ({ width: 6 * s.length }) };

test("a narrow range keeps distinct labels", () => {
  const l = labelsOf(0.981, 0.984);
  assert.equal(new Set(l).size, l.length);
  assert.ok(l.length >= 3);
});

test("labels are distinct for ranges from 1e-6 to 1e7", () => {
  for (const [lo, hi] of [[1e-6, 4e-6], [-4.6, -0.04], [0, 1], [3, 7], [1e5, 1.003e5], [0, 2.5e7]]) {
    const l = labelsOf(lo, hi);
    assert.equal(new Set(l).size, l.length, `${lo}..${hi}: ${l}`);
  }
});

test("ticks stay inside the range and are round", () => {
  assert.deepEqual(niceTicks(0, 1), [0, 0.5, 1]);
  const t = niceTicks(-4.6, -0.04);
  assert.ok(t.every((v) => v >= -4.6 && v <= -0.04));
});

test("large magnitudes use compact notation and the padding follows the widest label", () => {
  const big = curveAxis(ctx, 0, 2.5e7), small = curveAxis(ctx, 0.981, 0.984);
  assert.ok(big.labels.every((s) => s.length <= 5), big.labels.join());
  assert.ok(big.padL >= 6 * Math.max(...big.labels.map((s) => s.length)));
  assert.ok(small.padL >= 28);
});

test("the axis name appears only when the run block names the fitness", () => {
  const t = { curveAxis: (n, m) => (m ? `${n} (lower is better)` : n) };
  assert.equal(curveAxisName({}, t), "");
  assert.equal(curveAxisName({ run: { fitness: { name: "loss", direction: "minimize" } } }, t), "loss (lower is better)");
  assert.equal(curveAxisName({ run: { fitness: { name: "acc", direction: "maximize" } } }, t), "acc");
});
