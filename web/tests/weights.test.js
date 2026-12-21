import assert from "node:assert/strict";
import test from "node:test";
import { publishedWeights2D, publishedWeightsRange } from "../src/lib/weights.js";

test("published 2D weights require exactly T × N × 48 int16 values", () => {
  const exact = new Int16Array(2 * 3 * 48);
  exact[0] = -1234;
  assert.deepEqual(publishedWeights2D(exact.buffer, 2, 3), exact);
  for (const bytes of [exact.byteLength - 2, exact.byteLength + 2, exact.byteLength - 1]) {
    assert.throws(() => publishedWeights2D(new ArrayBuffer(bytes), 2, 3), /unexpected 2D weights length/);
  }
});

function partial(bytes, range, status = 206) {
  return new Response(new Uint8Array(bytes), {
    status, headers: range === null ? {} : { "Content-Range": range },
  });
}

test("published MNIST weights require the requested range when Content-Range is readable", async () => {
  for (const range of ["bytes 8-11/20", "bytes 8-11/*", null]) {
    const body = await publishedWeightsRange(partial(4, range), 8, 4);
    assert.equal(body.byteLength, 4);
  }
  for (const range of ["bytes 12-15/20", "bytes 8-12/20", "bytes 8-11/11", "bytes */20", ""]) {
    await assert.rejects(publishedWeightsRange(partial(4, range), 8, 4), /unexpected weights range$/);
  }
  await assert.rejects(publishedWeightsRange(partial(4, null, 200), 8, 4), /range not honoured/);
});

test("published MNIST weights require the exact body length with or without Content-Range", async () => {
  for (const range of ["bytes 8-11/20", null]) {
    for (const bytes of [3, 5]) {
      await assert.rejects(publishedWeightsRange(partial(bytes, range), 8, 4), /unexpected weights range length/);
    }
  }
});
