import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { diffParameters, doiUrl, formatAlgorithm, formatProvenanceLine } from "../src/lib/provenance.js";
import { T } from "../src/lib/i18n.js";

const fixture = JSON.parse(readFileSync(new URL("../../tests/fixtures/run_v1_1.json", import.meta.url), "utf8"));

test("diffParameters ignores run-derived window spans and stability.seed", () => {
  const params = {
    umap: { n_neighbors: 15, min_dist: 0.1, metric: "euclidean", random_state: 42, input: "raw_weights" },
    field: {
      grid: 22, anchor: "midpoint", extent: "umap_bounding_box", min_count: 10, min_transitions: 5,
      windows: { rule: "thirds_earliest_first", all: [0, 79], early: [0, 27], middle: [27, 53], late: [53, 79] },
    },
    stability: {
      method: "circular_block_bootstrap", n_boot: 500, block: 5, seed_base: 20260714, seed: 20260756,
      min_window_transitions: 5, lower_percentile: 2.5, same_sign_fraction: 0.95, angle_percentile: 95, max_angle_deg: 45,
    },
  };
  assert.deepEqual(diffParameters(params), []);
});

test("diffParameters reports parameters differing from defaults", () => {
  const params = {
    umap: { n_neighbors: 30, min_dist: 0.1 },
    flow: { n: 16 },
  };
  const diffs = diffParameters(params);
  assert.deepEqual(diffs, [
    { path: "umap.n_neighbors", value: 30, defaultValue: 15 },
    { path: "flow.n", value: 16, defaultValue: 32 },
  ]);
});

test("doiUrl formats DOI strings and passes through URLs", () => {
  assert.equal(doiUrl("10.5281/zenodo.24443810"), "https://doi.org/10.5281/zenodo.24443810");
  assert.equal(doiUrl("https://doi.org/10.5281/zenodo.24443810"), "https://doi.org/10.5281/zenodo.24443810");
  assert.equal(doiUrl(null), null);
});

test("formatAlgorithm formats string and object algorithms from fixture", () => {
  assert.equal(formatAlgorithm("SimpleGA"), "SimpleGA");
  const formatted = formatAlgorithm(fixture.run.algorithm);
  assert.ok(formatted.startsWith(fixture.run.algorithm.name));
  assert.ok(!formatted.includes("[object Object]"));
});

test("formatProvenanceLine includes generator version and non-default parameters", () => {
  const D = {
    provenance: { generator: { name: "neuroevo-vis", version: "1.0.30" } },
    parameters: { umap: { n_neighbors: 30 } },
  };
  const line = formatProvenanceLine(D, T.en);
  assert.match(line, /neuroevo-vis 1\.0\.30/);
  assert.match(line, /umap\.n_neighbors=30/);
});
