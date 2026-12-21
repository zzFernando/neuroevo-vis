import { test } from "node:test";
import assert from "node:assert/strict";
import { ancestryChain } from "../src/lib/ancestry.js";

const N = 3;
// T = 4; generation 0 is -1; the chain of (3, 0) is (3,0) <- (2,2) <- (1,2) <- (0,1)
const parent = Int32Array.from([-1, -1, -1, 0, 2, 1, 1, 0, 2, 2, 1, 0]);

test("walks back to generation 0", () => {
  assert.deepEqual(ancestryChain(parent, N, { g: 3, i: 0 }), [{ g: 3, i: 0 }, { g: 2, i: 2 }, { g: 1, i: 2 }, { g: 0, i: 1 }]);
});
test("generation 0 has no ancestor", () => {
  assert.deepEqual(ancestryChain(parent, N, { g: 0, i: 1 }), [{ g: 0, i: 1 }]);
});
test("the sentinel -1 stops the walk", () => {
  const p = Int32Array.from([-1, -1, -1, 0, -1, 0, 1, 1, 1]);
  assert.deepEqual(ancestryChain(p, N, { g: 2, i: 0 }), [{ g: 2, i: 0 }, { g: 1, i: 1 }]);
});
test("an index outside [0, N) stops the walk", () => {
  const p = Int32Array.from([-1, -1, -1, 3, 0, 0, 1, 1, 1]);
  assert.deepEqual(ancestryChain(p, N, { g: 2, i: 1 }), [{ g: 2, i: 1 }, { g: 1, i: 1 }, { g: 0, i: 0 }]);
  assert.deepEqual(ancestryChain(p, N, { g: 2, i: 0 }), [{ g: 2, i: 0 }, { g: 1, i: 1 }, { g: 0, i: 0 }]);
  assert.deepEqual(ancestryChain(p, N, { g: 1, i: 0 }), [{ g: 1, i: 0 }]);
});
test("without parent indices or selection the chain is empty", () => {
  assert.deepEqual(ancestryChain(null, N, { g: 1, i: 0 }), []);
  assert.deepEqual(ancestryChain(parent, N, null), []);
});
