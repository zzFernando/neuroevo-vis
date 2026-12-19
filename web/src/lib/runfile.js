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

// The subset of JSON Schema draft 2020-12 that schema/run.schema.json uses; the same subset as
// the validator of tests/test_run_schema.py. Returns at most `limit` messages "path: problem".
export function schemaErrors(value, schema, root = schema, path = "$", out = [], limit = 20) {
  if (out.length >= limit) return out;
  if (schema.$ref) {
    let node = root;
    for (const part of schema.$ref.slice(2).split("/")) node = node[part];
    schemaErrors(value, node, root, path, out, limit);
  }
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((t) => TYPES[t](value))) { out.push(`${path}: expected ${types.join(" or ")}, got ${describe(value)}`); return out; }
  }
  if (schema.enum && !schema.enum.includes(value)) out.push(`${path}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`);
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${path}: ${value} < ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${path}: ${value} > ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) out.push(`${path}: ${value} ≤ ${schema.exclusiveMinimum}`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) out.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) out.push(`${path}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) for (let i = 0; i < value.length && out.length < limit; i++) schemaErrors(value[i], schema.items, root, `${path}[${i}]`, out, limit);
  }
  if (TYPES.object(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) out.push(`${path}: missing ${key}`);
    const props = schema.properties ?? {};
    for (const [key, item] of Object.entries(value)) {
      if (key in props) schemaErrors(item, props[key], root, `${path}.${key}`, out, limit);
      else if (schema.additionalProperties) schemaErrors(item, schema.additionalProperties, root, `${path}.${key}`, out, limit);
    }
    for (const [key, needed] of Object.entries(schema.dependentRequired ?? {})) {
      if (key in value) for (const k of needed) if (!(k in value)) out.push(`${path}: ${key} requires ${k}`);
    }
  }
  if (schema.if && !schemaErrors(value, schema.if, root, path, []).length && schema.then) schemaErrors(value, schema.then, root, path, out, limit);
  return out.slice(0, limit);
}

// The lengths of Section 4.6, which the drawing code relies on and JSON Schema cannot express.
export function lengthErrors(run) {
  const { T, N, grid: G } = run, n = run.flow.n, out = [];
  const lengths = { z: 2 * T * N, hex: 2 * T * N, fitness_rank: T * N, fitness: T * N, parent: T * N, wq: 2 * T * N,
    best_fitness: T, mean_fitness: T, xc: G, yc: G, edges_x: G + 1, edges_y: G + 1 };
  for (const [k, len] of Object.entries(lengths)) if (k in run && run[k].length !== len) out.push(`${k}: length ${run[k].length}, expected ${len}`);
  for (const p of PERIODS) for (const [k, a] of Object.entries(run.windows[p])) if (a.length !== G * G) out.push(`windows.${p}.${k}: length ${a.length}, expected ${G * G}`);
  for (const k of ["gx", "gy"]) if (run.flow[k].length !== n) out.push(`flow.${k}: length ${run.flow[k].length}, expected ${n}`);
  for (const p of PERIODS) for (const [k, a] of Object.entries(run.flow.fields[p])) if (a.length !== n * n) out.push(`flow.fields.${p}.${k}: length ${a.length}, expected ${n * n}`);
  if (run.parent && (run.parent.slice(0, N).some((p) => p !== -1) || run.parent.slice(N).some((p) => p < 0 || p >= N))) out.push("parent: generation 0 must be -1 and later generations in [0, N)");
  return out;
}

// The declared version: a file without schema_version is 1.0.0 (Section 5).
export function runVersion(run) {
  return typeof run?.schema_version === "string" ? run.schema_version : "1.0.0";
}

// null for a valid run, otherwise { code, ... }: "version" for another major version (the file is
// not read at all, Section 5) and "invalid" with the messages of the schema or of the lengths.
export function validateRun(run, schema) {
  if (!TYPES.object(run)) return { code: "invalid", errors: [`$: expected object, got ${describe(run)}`] };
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
  const net = run.run?.network, ds = run.run?.dataset;
  let network, decision, mnist;
  if (run.run) {
    const small = sameList(net?.layers, [2, 16, 1]) && net.activation === "tanh" && net.output === "logit" && net.bias === false && (net.input_scaling ?? "none") === "none";
    const big = Array.isArray(net?.layers) && net.layers.length === 3 && net.layers[0] === 784 && [4, 16].includes(net.layers[1]) && net.layers[2] === 10
      && net.activation === "tanh" && net.output === "softmax" && net.input_scaling === "fan_in";
    network = small && run.wscale !== undefined ? fileState(["weights"]) : { on: false, reason: "block" };
    decision = !network.on ? network : ds?.kind === "points2d" ? fileState(["dataset"]) : { on: false, reason: "block" };
    mnist = big && ds?.kind === "mnist" && run.hid !== undefined && run.wq ? fileState(["weights_int8", "mnist"]) : { on: false, reason: "block" };
  } else {
    network = run.hid === undefined && run.wscale !== undefined ? fileState(["weights"]) : { on: false, reason: "block" };
    decision = network.on ? fileState(["dataset"]) : network;
    mnist = run.hid !== undefined && run.wq ? fileState(["weights_int8", "mnist"]) : { on: false, reason: "block" };
  }
  return { network, decision, mnist, parent: { on: !!run.parent, reason: "block" } };
}

// What a local run hides, for the run controls: a missing side file, or no network that the viewer
// draws (the recorded parent has its own message in the panel of the selected individual).
export function hiddenNotes(features) {
  const { network, decision, mnist } = features, out = [];
  if (!network.on && !mnist.on) {
    if (network.reason === "file") out.push({ feature: "network", ...network });
    else if (mnist.reason === "file") out.push({ feature: "mnist", ...mnist });
    else out.push({ feature: "network", ...network });
  } else if (network.on && !decision.on) out.push({ feature: "decision", ...decision });
  return out;
}

// Fitness direction (Section 4.2): maximise unless the run block says otherwise.
export const fitnessSign = (run) => (run?.run?.fitness?.direction === "minimize" ? -1 : 1);

// Index within generation g of its best (or worst) individual according to the direction; by
// fitness_rank, which follows the direction, when the recorded fitness is absent.
export function extremeOf(run, g, best) {
  const N = run.N, s = run.fitness ? fitnessSign(run) : 1, v = run.fitness ?? run.fitness_rank;
  let k = 0;
  for (let q = 1; q < N; q++) { const a = s * v[g * N + q], b = s * v[g * N + k]; if (best ? a > b : a < b) k = q; }
  return k;
}

// Rank of individual i within generation g, 1 for the best.
export function rankInGeneration(run, g, i) {
  const N = run.N, s = run.fitness ? fitnessSign(run) : 1, v = run.fitness ?? run.fitness_rank, own = s * v[g * N + i];
  let better = 0;
  for (let q = 0; q < N; q++) if (s * v[g * N + q] > own) better++;
  return better + 1;
}

// Which of the selected files is the run JSON. `texts` maps base names of the .json files to their
// contents. A run has `z` and `windows`; a manifest (Section 2.2) has `data` and `genome` and must be
// built first. Returns { name, run } or { code } with "none", "manifest", "several", "parse".
export function pickRunJson(texts) {
  const runs = [], bad = [];
  let manifest = false;
  for (const [name, text] of texts) {
    let x;
    try { x = JSON.parse(text); } catch { bad.push(name); continue; }
    if (!TYPES.object(x)) continue;
    if ("z" in x || "windows" in x || "schema_version" in x && !("genome" in x)) runs.push({ name, run: x });
    else if ("genome" in x && "data" in x) manifest = true;
  }
  if (runs.length === 1) return runs[0];
  if (runs.length > 1) return { code: "several", names: runs.map((r) => r.name) };
  if (bad.length) return { code: "parse", name: bad[0] };
  return { code: manifest ? "manifest" : "none" };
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
  const texts = [];
  for (const [name, f] of files) if (name.toLowerCase().endsWith(".json")) texts.push([name, await f.text()]);
  const picked = pickRunJson(texts);
  if (picked.code) return { error: picked };
  const invalid = validateRun(picked.run, schema);
  if (invalid) return { error: { ...invalid, name: picked.name } };
  const run = picked.run;
  const features = detectFeatures(run, new Set(files.keys()));
  return { data: run, name: picked.name, title: run.run?.title ?? picked.name.replace(/\.json$/i, ""), files, features };
}
