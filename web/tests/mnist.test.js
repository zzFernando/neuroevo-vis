import assert from "node:assert/strict";
import test from "node:test";
import { dequantize } from "../src/lib/mnist.js";

for (const hid of [4, 16]) {
  test(`h${hid} decodes a complete record using both layer scales`, () => {
    const q = new Int8Array(hid * 794).fill(-4);
    const w = dequantize(q, [0.25, 0.5], hid);

    assert.deepEqual(w, new Float32Array(q.length).fill(-1).fill(-2, hid * 784));
  });

  test(`h${hid} rejects short and oversized records`, () => {
    for (const length of [hid * 794 - 1, hid * 794 + 1]) {
      assert.throws(() => dequantize(new Int8Array(length), [1, 1], hid), /weight record length/);
    }
  });
}

test("rejects invalid or absent layer scales", () => {
  const q = new Int8Array(4 * 794);
  for (const scales of [[NaN, 1], [1, Infinity], [null, 1], [1], ["1", 1]]) {
    assert.throws(() => dequantize(q, scales, 4), /weight scales/);
  }
  assert.deepEqual(dequantize(q, [0, 0], 4), new Float32Array(q.length));
});
