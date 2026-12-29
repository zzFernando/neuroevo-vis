// Opening a run JSON from disk (docs/run-format.md, Sections 4.4 to 4.6 and 6). Pure functions:
// App.svelte passes the selected or dropped files and the schema. Errors are returned as codes
// with their data, so that i18n.js words them in the current language.

export const SUPPORTED_MAJOR = 1;
const PERIODS = ["all", "early", "middle", "late"];

const TYPES = {
  object: (x) => x !== null && typeof x === "object" && !Array.isArray(x),
  array: Array.isArray,
  string: (x) => typeof x === "string",
  integer: Number.isInteger,
  number: (x) => typeof x === "number" && Number.isFinite(x),
  null: (x) => x === null,
};
const describe = (x) => (x === null ? "null" : Array.isArray(x) ? "array" : typeof x);

// The subset of JSON Schema draft 2020-12 that src/neuroevo_vis/run.schema.json uses; the same subset as
// the validator of tests/test_run_schema.py. Returns at most `limit` problems { path, kind, ... },
// which i18n.js words (T.<lang>.local.problem[kind]).
export function schemaErrors(value, schema, root = schema, path = "$", out = [], limit = 20) {
  if (out.length >= limit) return out;
  const add = (kind, extra = {}) => out.push({ path, kind, ...extra });
  if (schema.$ref) {
    let node = root;
    for (const part of schema.$ref.slice(2).split("/")) node = node[part];
    schemaErrors(value, node, root, path, out, limit);
  }
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((t) => TYPES[t](value))) {
      // JSON.parse reads 1e400 as Infinity, which is a number in JavaScript but not in JSON
      if (typeof value === "number" && !Number.isFinite(value) && types.some((t) => t === "number" || t === "integer")) add("finite");
      else add("type", { expected: types, got: describe(value) });
      return out;
    }
  }
  if (schema.enum && !schema.enum.includes(value)) add("enum", { value: JSON.stringify(value), allowed: schema.enum.map((v) => JSON.stringify(v)) });
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) add("minimum", { value, limit: schema.minimum });
    if (schema.maximum !== undefined && value > schema.maximum) add("maximum", { value, limit: schema.maximum });
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) add("exclusiveMinimum", { value, limit: schema.exclusiveMinimum });
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) add("minLength", { limit: schema.minLength });
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) add("pattern", { value: JSON.stringify(value), pattern: schema.pattern });
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) add("minItems", { limit: schema.minItems });
    if (schema.maxItems !== undefined && value.length > schema.maxItems) add("maxItems", { limit: schema.maxItems });
    if (schema.items) for (let i = 0; i < value.length && out.length < limit; i++) schemaErrors(value[i], schema.items, root, `${path}[${i}]`, out, limit);
  }
  if (TYPES.object(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) add("required", { key });
    const props = schema.properties ?? {};
    for (const [key, item] of Object.entries(value)) {
      if (key in props) schemaErrors(item, props[key], root, `${path}.${key}`, out, limit);
      else if (schema.additionalProperties) schemaErrors(item, schema.additionalProperties, root, `${path}.${key}`, out, limit);
    }
    for (const [key, needed] of Object.entries(schema.dependentRequired ?? {})) {
      if (key in value) for (const k of needed) if (!(k in value)) add("dependent", { key, needed: k });
    }
  }
  if (schema.if && !schemaErrors(value, schema.if, root, path, []).length && schema.then) schemaErrors(value, schema.then, root, path, out, limit);
  return out.slice(0, limit);
}

// The lengths of Section 4.6, which the drawing code relies on and JSON Schema cannot express.
export function lengthErrors(run) {
  const { T, N, grid: G } = run, n = run.flow.n, out = [];
  const check = (path, a, len) => { if (a.length !== len) out.push({ path, kind: "length", got: a.length, expected: len }); };
  const lengths = { z: 2 * T * N, hex: 2 * T * N, fitness_rank: T * N, fitness: T * N, parent: T * N, wq: 2 * T * N,
    best_fitness: T, mean_fitness: T, xc: G, yc: G, edges_x: G + 1, edges_y: G + 1 };
  for (const [k, len] of Object.entries(lengths)) if (k in run) check(k, run[k], len);
  for (const p of PERIODS) for (const [k, a] of Object.entries(run.windows[p])) check(`windows.${p}.${k}`, a, G * G);
  for (const k of ["gx", "gy"]) check(`flow.${k}`, run.flow[k], n);
  for (const p of PERIODS) for (const [k, a] of Object.entries(run.flow.fields[p])) check(`flow.fields.${p}.${k}`, a, n * n);
  if (run.parent && (run.parent.slice(0, N).some((p) => p !== -1) || run.parent.slice(N).some((p) => p < 0 || p >= N))) out.push({ path: "parent", kind: "parent" });
  return out;
}

// The declared version: a file without schema_version is 1.0.0 (Section 5).
export function runVersion(run) {
  return typeof run?.schema_version === "string" ? run.schema_version : "1.0.0";
}

// null for a valid run, otherwise { code, ... }: "version" for another major version (the file is
// not read at all, Section 5), "explicit" for a declared 1.0.0, which version 1.0.0 files never
// carry (Section 4.5), and "invalid" with the problems of the schema or of the lengths.
export function validateRun(run, schema) {
  if (!TYPES.object(run)) return { code: "invalid", errors: [{ path: "$", kind: "type", expected: ["object"], got: describe(run) }] };
  if (run.schema_version === "1.0.0") return { code: "explicit" };
  const major = typeof run.schema_version === "string" ? Number(run.schema_version.split(".")[0]) : SUPPORTED_MAJOR;
  if (major !== SUPPORTED_MAJOR && Number.isInteger(major)) return { code: "version", version: run.schema_version, supported: SUPPORTED_MAJOR };
  const errors = schemaErrors(run, schema);
  if (errors.length) return { code: "invalid", errors };
  const lengths = lengthErrors(run);
  return lengths.length ? { code: "invalid", errors: lengths } : null;
}

export const baseName = (path) => path.split(/[\\/]/).pop();

// Base names of the side files (Section 4.4): those of `files`, or for a file without it the names
// derived today from task, algo and seed.
export function sideFileNames(run) {
  if (run.files) return { ...run.files };
  const id = `${run.task}_${run.algo}_${run.seed}`, out = {};
  if (run.wscale !== undefined) { out.weights = `${id}.w.bin`; out.dataset = `data_${run.task}_${run.seed}.json`; }
  if (run.hid !== undefined) { out.weights_int8 = `${id}.w8.bin`; out.mnist = `mnist_data_${run.seed}.bin`; }
  return out;
}

const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);

// Optional features of Section 6. `available` holds the base names of the side files present
// (null for a published run, whose side files are served). Each feature is { on } or { on: false,
// reason, files? }: reason "block" when the run does not declare what the feature needs, "file"
// when it does but the side files named in `files` are missing.
export function detectFeatures(run, available = null) {
  const names = sideFileNames(run);
  const has = (key) => available === null || (names[key] !== undefined && available.has(names[key]));
  const fileState = (keys) => {
    const missing = keys.filter((k) => !has(k));
    return missing.length ? { on: false, reason: "file", files: missing.map((k) => names[k] ?? k) } : { on: true };
  };
  // the decision map of a network hidden for a missing file: the same reason, with the dataset file
  // too when the run declares it and it is missing, so that every missing file is named
  const withDataset = (net, declared) => (net.reason === "file" && declared && !has("dataset") ? { ...net, files: [...net.files, names.dataset ?? "dataset"] } : net);
  const net = run.run?.network, ds = run.run?.dataset;
  let network, decision, mnist;
  if (run.run) {
    const small = sameList(net?.layers, [2, 16, 1]) && net.activation === "tanh" && net.output === "logit" && net.bias === false && (net.input_scaling ?? "none") === "none";
    const big = Array.isArray(net?.layers) && net.layers.length === 3 && net.layers[0] === 784 && [4, 16].includes(net.layers[1]) && net.layers[2] === 10
      && net.activation === "tanh" && net.output === "softmax" && net.input_scaling === "fan_in";
    network = small && run.wscale !== undefined ? fileState(["weights"]) : { on: false, reason: "block" };
    decision = !network.on ? withDataset(network, ds?.kind === "points2d") : ds?.kind === "points2d" ? fileState(["dataset"]) : { on: false, reason: "block" };
    mnist = big && ds?.kind === "mnist" && run.hid !== undefined && run.wq ? fileState(["weights_int8", "mnist"]) : { on: false, reason: "block" };
  } else {
    network = run.hid === undefined && run.wscale !== undefined ? fileState(["weights"]) : { on: false, reason: "block" };
    decision = network.on ? fileState(["dataset"]) : withDataset(network, network.reason === "file");
    mnist = run.hid !== undefined && run.wq ? fileState(["weights_int8", "mnist"]) : { on: false, reason: "block" };
  }
  return { network, decision, mnist, parent: { on: !!run.parent, reason: "block" } };
}

// What a local run hides, for the run controls: a missing side file, or no network that the viewer
// draws (the recorded parent has its own message in the panel of the selected individual).
export function hiddenNotes(features) {
  const { network, decision, mnist } = features, out = [];
  if (!network.on && !mnist.on) {
    if (network.reason === "file") out.push({ feature: "network", ...decision });
    else if (mnist.reason === "file") out.push({ feature: "mnist", ...mnist });
    else out.push({ feature: "network", ...network });
  } else if (network.on && !decision.on) out.push({ feature: "decision", ...decision });
  return out;
}

// A 2D dataset side file (Section 4.4): {"X": [x0, y0, x1, y1, ...], "y": [0 or 1, ...]}, with at
// least one point and finite coordinates.
export function validDataset(d) {
  if (!TYPES.object(d) || !Array.isArray(d.X) || !Array.isArray(d.y)) return false;
  const k = d.y.length;
  return k > 0 && d.X.length === 2 * k && d.X.every((v) => TYPES.number(v)) && d.y.every((v) => v === 0 || v === 1);
}

// Byte size of an MNIST subset side file: mean and standard deviation (784 float32 each), 3,000
// labels and 3,000 × 784 pixels.
export const MNIST_BYTES = 784 * 8 + 3000 + 3000 * 784;

// Fitness direction (Section 4.2): maximise unless the run block says otherwise.
// The names shown for a run in the panel of the selected individual. A published run is named by
// the labels of its task and algorithm and its fitness by the general description, in the language
// of the interface, also when its JSON carries a run block (build_data.py run_block), whose title
// and fitness name are English free text; that free text names only a run opened from disk.
export function runLabels(run, t, local) {
  const block = local ? run.run : undefined, f = block?.fitness;
  return {
    title: block?.title ?? `${t.tasks[run.task] ?? run.task} · ${t.algos[run.algo] ?? run.algo}`,
    fitness: f ? t.sel.fitnessDir(f.name, f.direction !== "minimize") : t.sel.fitnessHelp,
    fitnessNamed: !!f,
  };
}

export const fitnessSign = (run) => (run?.run?.fitness?.direction === "minimize" ? -1 : 1);

// Order of two individuals q and i of generation g, positive when q is better. The recorded
// fitness is rounded in the run file, so ties are broken by fitness_rank, which is computed from
// the unrounded values and follows the direction. Without the recorded fitness, the rank alone
// orders the generation.
function compareInGeneration(run, g, q, i) {
  const N = run.N, a = g * N + q, b = g * N + i, f = run.fitness, r = run.fitness_rank;
  const d = f ? fitnessSign(run) * (f[a] - f[b]) : 0;
  return d || (r ? r[a] - r[b] : 0);
}

// Index within generation g of its best (or worst) individual according to the direction.
export function extremeOf(run, g, best) {
  let k = 0;
  for (let q = 1; q < run.N; q++) { const c = compareInGeneration(run, g, q, k); if (best ? c > 0 : c < 0) k = q; }
  return k;
}

// Rank of individual i within generation g, 1 for the best.
export function rankInGeneration(run, g, i) {
  let better = 0;
  for (let q = 0; q < run.N; q++) if (compareInGeneration(run, g, q, i) > 0) better++;
  return better + 1;
}

// What a .json file is, from its name and the first bytes of its text, so that only the run JSON is
// read whole: the run list (an array), the 2D dataset ({"X": ...}), the manifest of a recorded run
// (Section 2.2, with "genome" and no output arrays), or a run, whose writer puts the arrays near the
// start. Anything else is "other".
export const HEAD_BYTES = 65536;
export function classifyJson(name, head) {
  if (name === "index.json" || /^data_.*\.json$/.test(name) || /\.data\.json$/.test(name)) return "side";
  const text = head.trimStart();
  if (text.startsWith("[")) return "side";
  if (/^\{\s*"X"\s*:/.test(text)) return "side";
  if (/"(z|hex|fitness_rank|windows|flow)"\s*:/.test(text)) return "run";
  if (/"genome"\s*:/.test(text)) return "manifest";
  return "other";
}

// Which of the selected .json files is the run JSON. `heads` maps base names to the first bytes of
// their text. Returns { name } or { code } with "none", "manifest" or "several".
export function pickRunJson(heads) {
  const kinds = heads.map(([name, head]) => [name, classifyJson(name, head)]);
  const runs = kinds.filter(([, k]) => k === "run").map(([name]) => name);
  if (runs.length === 1) return { name: runs[0] };
  if (runs.length > 1) return { code: "several", names: runs };
  return { code: kinds.some(([, k]) => k === "manifest") ? "manifest" : "none" };
}

// All files of a drop, folders included (DataTransferItem.webkitGetAsEntry). readEntries returns
// the entries of a folder in batches, so it is called until a batch is empty.
export async function droppedFiles(dataTransfer) {
  const entries = [...(dataTransfer.items ?? [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...(dataTransfer.files ?? [])];
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) out.push(await new Promise((res, rej) => entry.file(res, rej)));
    else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const e of batch) await walk(e);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

// Reads the selected or dropped files: { data, name, title, files: Map(base name -> File), features }
// or { error: { code, ... } }. Only .json files are read here; side files are read on demand.
export async function openRunFiles(fileList, schema) {
  const files = new Map();
  for (const f of fileList) files.set(baseName(f.webkitRelativePath || f.name), f);
  const heads = [];
  for (const [name, f] of files) if (name.toLowerCase().endsWith(".json")) heads.push([name, await f.slice(0, HEAD_BYTES).text()]);
  const picked = pickRunJson(heads);
  if (picked.code) {
    if (picked.code === "none") {
      const others = heads.filter(([name, head]) => classifyJson(name, head) === "other").map(([name]) => name);
      if (others.length === 1) {
        const name = others[0];
        let run;
        try { run = JSON.parse(await files.get(name).text()); } catch { return { error: { code: "parse", name } }; }
        const invalid = validateRun(run, schema);
        if (invalid) return { error: { ...invalid, name } };
      }
    }
    return { error: picked };
  }
  let run;
  try { run = JSON.parse(await files.get(picked.name).text()); } catch { return { error: { code: "parse", name: picked.name } }; }
  const invalid = validateRun(run, schema);
  if (invalid) return { error: { ...invalid, name: picked.name } };
  const features = detectFeatures(run, new Set(files.keys()));
  return { data: run, name: picked.name, title: run.run?.title ?? picked.name.replace(/\.json$/i, ""), files, features };
}

// Formats an openError object using the i18n strings.
export function formatOpenError(e, t) {
  if (!e) return null;
  const m = t.local.errors;
  if (e.code === "version") return { text: m.version(e.name, e.version, e.supported) };
  if (e.code === "invalid") return { text: m.invalid(e.name), details: e.errors.slice(0, 3).map((p) => t.local.problem[p.kind](p.path, p)) };
  if (e.code === "explicit") return { text: m.explicit(e.name) };
  if (e.code === "several") return { text: m.several(e.names) };
  if (e.code === "parse") return { text: m.parse(e.name) };
  return { text: m[e.code] ?? m.read };
}
