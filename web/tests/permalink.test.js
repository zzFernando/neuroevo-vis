import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { T } from "../src/lib/i18n.js";
import { ALGOS, SEEDS, TASKS, checkAgainstRun, decodeView, encodeView, indexedRuns, publishedRun } from "../src/lib/permalink.js";

const view = {
  run: { task: "moons", algo: "ga-low", seed: "7" }, gen: 120,
  color: "fit", win: "early", markers: "orig", flow: false,
  sel: { g: 118, i: 4 },
};

test("a view survives encoding and decoding", () => {
  const fragment = encodeView(view);
  assert.equal(fragment, "run=moons_ga-low_7&gen=120&color=fit&period=early&markers=orig&flow=0&ind=118.5");
  assert.deepEqual(decodeView(`#${fragment}`), view);
  // the defaults, without a selection
  const plain = { run: { task: "mnist-h4", algo: "cma", seed: "42" }, gen: 0, color: "gen", win: "all", markers: "hex", flow: true, sel: null };
  const { sel, ...decoded } = plain;
  assert.deepEqual(decodeView(encodeView(plain)), decoded);
});

test("a run opened from disk is written as run=local with the rest of the view", () => {
  const fragment = encodeView({ ...view, run: null });
  assert.match(fragment, /^run=local&gen=120&/);
  const { run, ...rest } = view;
  assert.deepEqual(decodeView(fragment), { ...rest, local: true });
});

test("the generation is left out until a run is loaded", () => {
  assert.doesNotMatch(encodeView({ ...view, gen: undefined }), /gen=/);
});

test("an empty or foreign fragment sets nothing", () => {
  for (const fragment of [undefined, null, "", "#", "#section-2", "#a=1&b=2", "%%%", "#run"]) assert.deepEqual(decodeView(fragment), {}, String(fragment));
});

test("invalid values are dropped one by one and the valid ones are kept", () => {
  const decoded = decodeView("#run=moons_ga_42&gen=-3&color=red&period=EARLY&markers=hex&flow=yes&ind=1.0");
  assert.deepEqual(decoded, { run: { task: "moons", algo: "ga", seed: "42" }, markers: "hex" });
  for (const gen of ["1.5", "1e3", "0x10", " 3", "3 ", "9999999", "Infinity"]) {
    assert.equal(decodeView(`run=moons_ga_42&gen=${encodeURIComponent(gen)}`).gen, undefined, gen);
  }
  for (const ind of ["3", "3.", ".4", "3.4.5", "a.b", "-1.2", "3.0"]) {
    assert.equal(decodeView(`run=moons_ga_42&ind=${ind}`).sel, undefined, ind);
  }
  // generation 0 and the first individual are valid
  assert.deepEqual(decodeView("run=moons_ga_42&gen=0&ind=0.1").sel, { g: 0, i: 0 });
});

test("the keys of the displacement field panel are ignored", () => {
  const old = "run=moons_ga_7&gen=12&color=fit&period=early&markers=orig&bg=disp&panel=field&flow=0&scale=common&ind=10.4&cell=5.9";
  assert.deepEqual(decodeView(old), { run: { task: "moons", algo: "ga", seed: "7" }, gen: 12, color: "fit", win: "early", markers: "orig", flow: false, sel: { g: 10, i: 3 } });
});

test("a run that was not published is dropped with its generation and individual", () => {
  for (const run of ["blobs_ga-low_42", "mnist_cma_7", "moons_ga_1", "moons_ga", "moons__42", "Moons_ga_42", "moons_ga_42_x", "moons_ga_42 "]) {
    assert.deepEqual(decodeView(`run=${encodeURIComponent(run)}&gen=3&ind=3.1&period=late`), { win: "late" }, run);
  }
  // without a run the display options still apply
  assert.deepEqual(decodeView("gen=3&period=middle"), { win: "middle" });
});

test("the published index admits new runs and excludes entries absent from the index", () => {
  const runs = indexedRuns([
    { id: "moons_ga_99", task: "moons", algo: "ga", seed: 99 },
    { id: "moons_ga_42", task: "moons", algo: "../ga", seed: 42 },
  ]);
  assert.deepEqual(decodeView("run=moons_ga_99&gen=1", runs), {
    run: { task: "moons", algo: "ga", seed: "99" }, gen: 1,
  });
  assert.deepEqual(decodeView("run=moons_ga_42&gen=1", runs), {});
  assert.equal(indexedRuns([]), undefined);
  assert.equal(indexedRuns({}), undefined);
});

test("the published runs are the files of the data release", () => {
  const listed = [];
  for (const task of TASKS) for (const algo of ALGOS) for (const seed of SEEDS) if (publishedRun(task, algo, seed)) listed.push(`${task}_${algo}_${seed}`);
  assert.equal(listed.length, 63);
  // the lists match the controls of the viewer
  assert.deepEqual(TASKS, Object.keys(T.en.tasks));
  assert.deepEqual(ALGOS, Object.keys(T.en.algos));
  let files;
  try { files = readdirSync(new URL("../../site/data/", import.meta.url)); } catch { return; }
  const runs = files.filter((f) => /^[a-z0-9-]+_[a-z0-9-]+_\d+\.json$/.test(f) && !f.startsWith("data_")).map((f) => f.slice(0, -5));
  assert.deepEqual(listed.sort(), runs.sort());
});

test("the generation and the individual are checked against the loaded run", () => {
  const run = { T: 10, N: 5 };
  assert.deepEqual(checkAgainstRun({ gen: 9, sel: { g: 9, i: 4 } }, run), { gen: 9, sel: { g: 9, i: 4 } });
  assert.deepEqual(checkAgainstRun({ gen: 10, sel: { g: 10, i: 0 } }, run), {});
  assert.deepEqual(checkAgainstRun({ sel: { g: 0, i: 5 } }, run), {});
  assert.deepEqual(checkAgainstRun({}, run), {});
});

test("comparison mode round-trips a pair of runs and handles local or invalid second runs", () => {
  const view = {
    run: { task: "moons", algo: "ga", seed: "42" },
    compare: true,
    run2: { task: "moons", algo: "openes", seed: "42" },
    gen: 10,
    color: "gen",
    win: "all",
    markers: "hex",
    flow: true,
  };
  const decoded = decodeView(encodeView(view));
  assert.equal(decoded.compare, true);
  assert.deepEqual(decoded.run, view.run);
  assert.deepEqual(decoded.run2, view.run2);
  assert.equal(decoded.gen, 10);

  const localSecond = decodeView(encodeView({ ...view, run2: null }));
  assert.equal(localSecond.compare, true);
  assert.equal(localSecond.local2, true);
  assert.equal(localSecond.run2, undefined);

  const invalidSecond = decodeView("run=moons_ga_42&cmp=1&run2=mnist_cma_42&gen=5");
  assert.equal(invalidSecond.compare, true);
  assert.equal(invalidSecond.run2, undefined);

  // without cmp=1, run2 is ignored
  const noCmp = decodeView("run=moons_ga_42&run2=moons_openes_42&gen=5");
  assert.equal(noCmp.compare, undefined);
  assert.equal(noCmp.run2, undefined);
});

test("an address takes precedence over a published run and preserves all view parameters", () => {
  const { run, ...rest } = view;
  const linked = { ...rest, ancestry: true, url: "https://example.org/results/run.json?first=1&second=2" };
  assert.deepEqual(decodeView(`${encodeView(linked)}&run=moons_ga_42`), linked);
});

test("the ancestry toggle round-trips through the fragment and is left out when off", () => {
  const s = { run: { task: "moons", algo: "ga", seed: "42" }, gen: 5, color: "gen", win: "all", markers: "hex", flow: true, sel: { g: 5, i: 2 } };
  assert.ok(!encodeView(s).includes("anc"));
  const on = encodeView({ ...s, ancestry: true });
  assert.ok(on.includes("anc=1"));
  assert.equal(decodeView(on).ancestry, true);
  assert.equal(decodeView(encodeView(s)).ancestry, undefined);
  assert.equal(decodeView("run=moons_ga_42&anc=yes").ancestry, undefined);
});
