import assert from "node:assert/strict";
import test from "node:test";
import { confCell, contrast, dequantize, evaluate, parseMnist, readMnist } from "../src/lib/mnist.js";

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

test("readMnist and parseMnist share labels and pixels; parseMnist standardises them", () => {
  const n = 3000, buf = new ArrayBuffer(784 * 8 + n + n * 784);
  const view = new DataView(buf);
  for (let p = 0; p < 784; p++) {
    view.setFloat32(p * 4, 2, true);
    view.setFloat32((784 + p) * 4, 4, true);
  }
  new Uint8Array(buf, 784 * 8, n).forEach((_, k, a) => (a[k] = k % 10));
  new Uint8Array(buf, 784 * 8 + n).forEach((_, k, a) => (a[k] = k % 7));
  const light = readMnist(buf), full = parseMnist(buf);
  assert.equal(light.n, n);
  assert.deepEqual(light.y, full.y);
  assert.deepEqual(light.raw, full.raw);
  assert.equal(full.X[5], (5 % 7 - 2) / 4);
  assert.equal(full.X.length, n * 784);
});

test("rejects invalid MNIST normalisation and labels", () => {
  const buf = new ArrayBuffer(784 * 8 + 3000 * 785);
  const view = new DataView(buf);
  assert.throws(() => parseMnist(buf), /normalisation/);
  for (let p = 0; p < 784; p++) view.setFloat32((784 + p) * 4, 1, true);
  view.setFloat32(0, NaN, true);
  assert.throws(() => parseMnist(buf), /normalisation/);
  view.setFloat32(0, 0, true);
  for (const deviation of [-1, Infinity]) {
    view.setFloat32(784 * 4, deviation, true);
    assert.throws(() => parseMnist(buf), /normalisation/);
  }
  view.setFloat32(784 * 4, 1, true);
  view.setUint8(784 * 8, 255);
  assert.throws(() => parseMnist(buf), /label/);
});

test("rejects non-finite MNIST activations and logits", () => {
  const data = { n: 1, X: new Float32Array(784).fill(1), y: Uint8Array.of(0) };
  const w = new Float32Array(794);
  w[0] = Infinity;
  assert.throws(() => evaluate(w, data, 1), /hidden activation/);
  w[0] = 1;
  w[784] = NaN;
  assert.throws(() => evaluate(w, data, 1), /logit/);
});

test("confusion-matrix counts keep at least 4.5:1 contrast in both themes", () => {
  for (const dark of [false, true]) for (const diag of [true, false]) {
    for (let k = 0; k <= 1000; k++) {
      const cell = confCell(k / 1000, diag, dark);
      assert.ok(cell.ratio >= 4.5, `${dark ? "dark" : "light"} ${diag ? "diagonal" : "off-diagonal"} f=${k / 1000}: ${cell.ratio.toFixed(2)}`);
    }
  }
  // the former white text on a fully correct row (issue #33)
  assert.ok(contrast([42, 157, 143].map((c, i) => Math.round([251, 250, 247][i] + (c - [251, 250, 247][i]) * 0.9)), [255, 255, 255]) < 4.5);
});
