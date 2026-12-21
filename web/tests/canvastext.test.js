import assert from "node:assert/strict";
import { test } from "node:test";
import { confusionRows, curveText, fitnessValues, mapText } from "../src/lib/canvasText.js";
import { T } from "../src/lib/i18n.js";

const D = { T: 3, N: 5, best_fitness: [-2.3, -1.2, -0.5], mean_fitness: [-2.5, -1.8, -0.91234] };

for (const lang of ["pt", "en"]) {
  const t = T[lang];
  test(`${lang}: canvas names exist and the curve text follows the generation`, () => {
    for (const k of ["map", "curve", "conf", "confCaption", "trueDigit", "answer"]) assert.ok(t.canvasText[k], k);
    assert.ok(t.loaded);
    const a = curveText(t, D, 0), b = curveText(t, D, 2);
    assert.notEqual(a, b);
    assert.match(a, /-2[.,]3/);
    assert.match(b, /-0[.,]9123/);
    assert.match(b, /\b2\b/);
  });
  test(`${lang}: map text names run, generation, count, selection and keeps the reading limit`, () => {
    const none = mapText(t, D, 1, "Run X", null), one = mapText(t, D, 2, "Run X", { g: 2, i: 3 });
    assert.match(none, /Run X/); assert.match(none, /\b5\b/);
    assert.match(one, /\b4\b/); assert.notEqual(none, one);
    assert.match(one, lang === "en" ? /not individual trajectories/ : /não são trajetórias/);
  });
}

test("fitnessValues is null without data and confusionRows is 10 x 10", () => {
  assert.equal(fitnessValues(D, 9), null);
  const rows = confusionRows(Array.from({ length: 100 }, (_, k) => k));
  assert.equal(rows.length, 10); assert.equal(rows[3][4], 34);
});
