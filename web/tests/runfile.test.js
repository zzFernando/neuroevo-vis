import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { T } from "../src/lib/i18n.js";
import {
  classifyJson, detectFeatures, extremeOf, hiddenNotes, validDataset, openRunFiles, pickRunJson, rankInGeneration, runLabels, sideFileNames, validateRun,
} from "../src/lib/runfile.js";

const read = (url) => JSON.parse(readFileSync(url));
const schema = read(new URL("../../src/neuroevo_vis/run.schema.json", import.meta.url));
const base = read(new URL("../../tests/fixtures/run_v1_1.json", import.meta.url));
const localDir = new URL("./fixtures/local-run/", import.meta.url);
const dataDir = new URL("../../site/data/", import.meta.url);

// the fixture as a 1.0.0 file: the keys of 1.1.0 removed (tests/test_run_schema.py, _legacy)
function legacy(run) {
  const old = structuredClone(run);
  for (const k of ["schema_version", "parameters", "provenance", "run", "files"]) delete old[k];
  delete old.summary.by_window;
  return old;
}
// stands in for a File of the File API
const file = (name, content) => ({ name, size: content.length, text: async () => content,
  slice: (a, b) => ({ text: async () => content.slice(a, b) }) });
// the problems of an invalid file as the viewer words them in English
const words = (result) => result.errors.map((p) => T.en.local.problem[p.kind](p.path, p));

test("the synthetic fixture is valid as 1.1.0 and as 1.0.0", () => {
  assert.equal(validateRun(base, schema), null);
  assert.equal(validateRun(legacy(base), schema), null);
  assert.equal(validateRun(read(new URL("synthetic_ga_0.json", localDir)), schema), null);
});

test("another major version is refused with the version found and the version supported", () => {
  assert.deepEqual(validateRun({ ...base, schema_version: "2.0.0" }, schema), { code: "version", version: "2.0.0", supported: 1 });
});

test("invalid files are refused with the path of the problem", () => {
  const cases = [
    [{ ...base, schema_version: "1.x" }, "$.schema_version"],
    [{ ...base, T: "4" }, "$.T: expected integer, got string"],
    [{ ...base, grid: Infinity }, "$.grid: the number is not finite"],
    [(({ provenance, ...r }) => r)(base), "$: missing key provenance"],
    [{ ...base, hid: 16 }, "hid requires wq"],
    [{ ...base, z: [0, 0, 1, 1] }, "z: length 4, expected 16"],
    [{ ...base, parent: [0, ...base.parent.slice(1)] }, "generation 0 must be -1"],
    [{ ...base, run: { ...base.run, fitness: { name: "x", direction: "up" } } }, "direction"],
    [[1, 2], "expected object"],
  ];
  for (const [run, message] of cases) {
    const result = validateRun(run, schema);
    assert.equal(result?.code, "invalid", message);
    assert.ok(words(result).some((e) => e.includes(message)), `${message}: ${words(result)}`);
    // every problem is worded in both languages
    for (const p of result.errors) assert.equal(typeof T.pt.local.problem[p.kind](p.path, p), "string");
  }
  // 1.0.0 files carry no schema_version, so a declared 1.0.0 is refused with its own explanation
  assert.deepEqual(validateRun({ ...base, schema_version: "1.0.0" }, schema), { code: "explicit" });
});

test("a 2D dataset needs 2k finite coordinates and k labels 0 or 1", () => {
  assert.ok(validDataset({ X: [0, 1, 2, 3], y: [0, 1] }));
  for (const d of [{}, [], { X: [1, 2, 3], y: "zz" }, { X: [1, 2, 3], y: [0] }, { X: [], y: [] }, { X: [0, "1"], y: [1] }, { X: [0, 1], y: [2] }, { X: [0, Infinity], y: [1] }]) {
    assert.equal(validDataset(d), false, JSON.stringify(d));
  }
});

test("the run JSON is told apart from the dataset, the run list and a manifest by its first bytes", () => {
  const run = JSON.stringify(base).slice(0, 400), pretty = JSON.stringify(base, null, 1).slice(0, 400);
  assert.equal(classifyJson("a.json", run), "run");
  assert.equal(classifyJson("a.json", pretty), "run");
  assert.equal(classifyJson("other.json", '{"X":[0,1],"y":[0]}'), "side");
  assert.equal(classifyJson("data_moons_42.json", "{}"), "side");
  assert.equal(classifyJson("list.json", '[{"id":"a"}]'), "side");
  assert.equal(pickRunJson([["a.json", run], ["a.data.json", '{"X":[0,1],"y":[0]}'], ["index.json", "[]"]]).name, "a.json");
  assert.equal(pickRunJson([["run.json", '{"schema_version":"1.0.0","id":"a","data":"a.npz","genome":{}}']]).code, "manifest");
  assert.deepEqual(pickRunJson([["a.json", run], ["b.json", run]]), { code: "several", names: ["a.json", "b.json"] });
  assert.equal(pickRunJson([["a.json", "{"]]).code, "none");
  assert.equal(pickRunJson([]).code, "none");
});

test("side files are those declared, or for 1.0.0 those derived from task, algo and seed", () => {
  assert.deepEqual(sideFileNames(base), { weights: "synthetic_ga_0.w.bin" });
  assert.deepEqual(sideFileNames(legacy(base)), { weights: "synthetic_ga_0.w.bin", dataset: "data_synthetic_0.json" });
  assert.deepEqual(sideFileNames({ task: "mnist", algo: "ga", seed: 7, hid: 16, wq: [] }), { weights_int8: "mnist_ga_7.w8.bin", mnist: "mnist_data_7.bin" });
});

test("features need their blocks and their side files", () => {
  // the run block declares no network: the diagram and the decision map are hidden by the block
  let f = detectFeatures(base, new Set(["synthetic_ga_0.w.bin"]));
  assert.deepEqual(f.network, { on: false, reason: "block" });
  assert.equal(f.mnist.on, false);
  assert.equal(f.parent.on, true);
  const local = read(new URL("synthetic_ga_0.json", localDir));
  f = detectFeatures(local, new Set(["synthetic_ga_0.w.bin", "synthetic_ga_0.data.json"]));
  assert.ok(f.network.on && f.decision.on);
  f = detectFeatures(local, new Set(["synthetic_ga_0.w.bin"]));
  assert.ok(f.network.on);
  assert.deepEqual(f.decision, { on: false, reason: "file", files: ["synthetic_ga_0.data.json"] });
  f = detectFeatures(local, new Set());
  assert.deepEqual(f.network, { on: false, reason: "file", files: ["synthetic_ga_0.w.bin"] });
  // with both side files missing, both are named
  assert.deepEqual(hiddenNotes(f), [{ feature: "network", on: false, reason: "file", files: ["synthetic_ga_0.w.bin", "synthetic_ga_0.data.json"] }]);
  assert.deepEqual(hiddenNotes(detectFeatures(local, new Set(["synthetic_ga_0.w.bin"]))), [{ feature: "decision", on: false, reason: "file", files: ["synthetic_ga_0.data.json"] }]);
  assert.deepEqual(hiddenNotes(detectFeatures(base, new Set())), [{ feature: "network", on: false, reason: "block" }]);
  // another architecture enables nothing
  f = detectFeatures({ ...local, run: { ...local.run, network: { ...local.run.network, layers: [2, 8, 1] } } }, new Set(["synthetic_ga_0.w.bin"]));
  assert.deepEqual(f.network, { on: false, reason: "block" });
  // a 1.0.0 file keeps today's inference; a published run (available null) has every file
  assert.ok(detectFeatures(legacy(base)).network.on);
  f = detectFeatures({ ...legacy(base), wscale: undefined, hid: 16, wq: [1] }, new Set(["synthetic_ga_0.w8.bin"]));
  assert.deepEqual(f.mnist, { on: false, reason: "file", files: ["mnist_data_0.bin"] });
});

test("best, worst and rank follow the fitness direction", () => {
  const run = { N: 3, fitness: [0.2, 0.9, 0.5], fitness_rank: [0, 1, 0.5] };
  assert.equal(extremeOf(run, 0, true), 1);
  assert.equal(extremeOf(run, 0, false), 0);
  assert.equal(rankInGeneration(run, 0, 1), 1);
  const loss = { ...run, run: { fitness: { name: "loss", direction: "minimize" } }, fitness_rank: [1, 0, 0.5] };
  assert.equal(extremeOf(loss, 0, true), 0);
  assert.equal(extremeOf(loss, 0, false), 1);
  assert.equal(rankInGeneration(loss, 0, 0), 1);
  assert.equal(rankInGeneration(loss, 0, 1), 3);
  // without the recorded fitness, the rank (which follows the direction) orders the generation
  assert.equal(extremeOf({ N: 3, fitness_rank: [0.4, 0.1, 0.8] }, 0, true), 2);
  // equal rounded fitness: the rank, computed before rounding, decides
  const tied = { N: 3, fitness: [-0.0296, -0.0296, -0.05], fitness_rank: [0.977, 0.979, 0.1] };
  assert.equal(extremeOf(tied, 0, true), 1);
  assert.equal(rankInGeneration(tied, 0, 1), 1);
  assert.equal(rankInGeneration(tied, 0, 0), 2);
});

test("openRunFiles matches the side files by base name and reports the hidden features", async () => {
  const names = ["synthetic_ga_0.json", "synthetic_ga_0.data.json"];
  const files = names.map((n) => ({ ...file(n, readFileSync(new URL(n, localDir), "utf8")), webkitRelativePath: `run/${n}` }));
  const opened = await openRunFiles(files, schema);
  assert.equal(opened.title, "Synthetic fixture");
  assert.deepEqual([...opened.files.keys()], names);
  assert.deepEqual(opened.features.network, { on: false, reason: "file", files: ["synthetic_ga_0.w.bin"] });
  const refused = await openRunFiles([file("x.json", JSON.stringify({ ...base, schema_version: "3.1.0" }))], schema);
  assert.deepEqual(refused.error, { code: "version", version: "3.1.0", supported: 1, name: "x.json" });
  // only the first bytes of the other .json files are read
  const read = [];
  const spy = (name, content) => ({ ...file(name, content), text: async () => { read.push(name); return content; } });
  const big = `{"X":[${"0,".repeat(50000)}0],"y":[]}`;
  const ok = await openRunFiles([spy("r.json", JSON.stringify(base)), spy("d.json", big)], schema);
  assert.equal(ok.name, "r.json");
  assert.deepEqual(read, ["r.json"]);
  const broken = await openRunFiles([file("r.json", JSON.stringify(base).slice(0, -2))], schema);
  assert.deepEqual(broken.error, { code: "parse", name: "r.json" });

  const malformed = await openRunFiles([file("broken.json", "{not valid json")], schema);
  assert.deepEqual(malformed.error, { code: "parse", name: "broken.json" });
});

// every published run (data-v1, version 1.0.0) opens; skipped without site/data, as in pytest
const published = existsSync(dataDir) ? readdirSync(dataDir).filter((n) => n.endsWith(".json") && n !== "index.json" && !n.startsWith("data_")) : [];
test("the published runs are valid", { skip: !published.length && "site/data is not present" }, () => {
  for (const n of published) assert.equal(validateRun(read(new URL(n, dataDir)), schema), null, n);
});

// the run block that build_data.py run_block writes from a manifest: its metadata without paths
function runBlock(manifest) {
  const block = {};
  for (const k of ["id", "title", "description", "task", "algorithm", "seed", "fitness", "genome", "network", "dataset"]) {
    if (k in manifest) block[k] = structuredClone(manifest[k]);
  }
  if (block.dataset) delete block.dataset.file;
  return block;
}

test("a published run is named by the labels of the interface, a run opened from disk by its run block", () => {
  const plain = structuredClone(base);
  delete plain.run;
  for (const lang of ["en", "pt"]) {
    const tl = T[lang], labels = runLabels(base, tl, false);
    assert.deepEqual(labels, runLabels(plain, tl, false));
    assert.equal(labels.title, `${tl.tasks.synthetic ?? "synthetic"} · ${tl.algos.ga}`);
    assert.equal(labels.fitness, tl.sel.fitnessHelp);
    assert.equal(labels.fitnessNamed, false);
    const local = runLabels(base, tl, true);
    assert.equal(local.title, base.run.title);
    assert.equal(local.fitness, tl.sel.fitnessDir(base.run.fitness.name, base.run.fitness.direction !== "minimize"));
    assert.equal(local.fitnessNamed, true);
    // a run opened from disk without a run block falls back on the labels
    assert.deepEqual(runLabels(plain, tl, true), labels);
  }
});

test("a published run with the run block of its manifest keeps its localized labels and its features", () => {
  const manifests = new URL("../../manifests/", import.meta.url);
  const runs = published.filter((n) => existsSync(new URL(n, manifests)));
  for (const n of runs) {
    const run = read(new URL(n, dataDir)), manifest = read(new URL(n, manifests));
    const withBlock = { ...run, run: runBlock(manifest) };
    assert.equal(validateRun(withBlock, schema), null, n);
    for (const lang of ["en", "pt"]) {
      const tl = T[lang], labels = runLabels(withBlock, tl, false);
      assert.deepEqual(labels, runLabels({ ...run, run: undefined }, tl, false), n);
      assert.equal(labels.title, `${tl.tasks[run.task]} · ${tl.algos[run.algo]}`, n);
      assert.equal(labels.fitness, tl.sel.fitnessHelp, n);
      assert.equal(runLabels(withBlock, tl, true).title, manifest.title, n);
    }
    assert.notEqual(runLabels(withBlock, T.pt, false).fitness, manifest.fitness.name, n);
    assert.deepEqual(detectFeatures(withBlock), detectFeatures(run), n);
  }
});
