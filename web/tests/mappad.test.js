import assert from "node:assert/strict";
import test from "node:test";
import { mapPad, mapper, markerRadius, ringReach } from "../src/lib/draw.js";

// Clearance between the canvas edge and the selection ring of the extreme markers, for a
// square canvas of side w and point bounds of the given aspect ratio (width / height).
function worstClearance(w, aspect, hexMode, wide) {
  const b = { x0: -3, x1: -3 + 10 * aspect, y0: 2, y1: 12 };
  const pad = mapPad(w, w, wide), m = mapper(w, w, b, pad), reach = ringReach(markerRadius(m, b, w, w, hexMode));
  const xs = [m.X(b.x0), m.X(b.x1)], ys = [m.Y(b.y0), m.Y(b.y1)];
  return Math.min(...xs.map((x) => Math.min(x, w - x)), ...ys.map((y) => Math.min(y, w - y))) - reach;
}

test("below lg the map margin keeps the selection ring inside the canvas at every width", () => {
  for (let w = 320; w <= 1023; w++) {
    for (const aspect of [0.4, 0.8, 1, 1.25, 2.5]) {
      for (const hexMode of [true, false]) {
        const clearance = worstClearance(w, aspect, hexMode, false);
        assert.ok(clearance >= 0, `w=${w}, aspect=${aspect}, hex=${hexMode}: clearance ${clearance.toFixed(2)} px`);
      }
    }
  }
});

test("the margin stays smaller than the lg margin on phones and is 18 px from lg up", () => {
  assert.ok(mapPad(390, 390, false) < 12);
  assert.ok(mapPad(844, 844, false) < 18);
  assert.equal(mapPad(390, 390, true), 18);
  assert.equal(mapPad(700, 700, true), 18);
});

test("the hex marker radius follows the recorded marker_frac and defaults to 0.0105", () => {
  const b = { x0: 0, x1: 10, y0: 0, y1: 8 }, m = mapper(800, 800, b);
  assert.equal(markerRadius(m, b, 800, 800, true), markerRadius(m, b, 800, 800, true, undefined));
  assert.equal(markerRadius(m, b, 800, 800, true), markerRadius(m, b, 800, 800, true, 0.0105));
  assert.ok(markerRadius(m, b, 800, 800, true, 0.005) < markerRadius(m, b, 800, 800, true));
  assert.equal(markerRadius(m, b, 800, 800, false, 0.005), markerRadius(m, b, 800, 800, false));
});
