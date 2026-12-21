import assert from "node:assert/strict";
import { test } from "node:test";
import { T } from "../src/lib/i18n.js";
import { PUBLISHED_VIEWER, STANDALONE } from "../src/lib/standalone.js";

test("the viewer is not standalone outside the standalone build mode", () => {
  assert.equal(STANDALONE, false);
  assert.equal(PUBLISHED_VIEWER, "https://kavinsky.net/neuroevo-vis");
});

test("the standalone strings exist in both languages", () => {
  for (const lang of ["pt", "en"]) {
    for (const key of ["noRun", "empty", "published", "close"]) {
      assert.equal(typeof T[lang].standalone[key], "string", `${lang}.standalone.${key}`);
      assert.ok(T[lang].standalone[key].length > 0);
    }
  }
});
