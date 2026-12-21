// Permalink of the view state, kept in the fragment of the URL (#run=moons_ga_42&gen=120&...).
// The fragment is never sent to the server, so the link survives the redirects and URL rules of
// the hosting and the <base> element that index.html adds under /population-field.
// Individuals are written as the viewer numbers them (from 1); generations from 0.
// Every value is checked: an unknown key, an invalid value or one out of range is dropped, and the
// viewer keeps its default for it. Links made while the viewer had a displacement field panel may
// carry the keys bg, panel, scale and cell; they are unknown now and are ignored.

export const TASKS = ["moons", "blobs", "circles", "mnist", "mnist-h4"];
export const ALGOS = ["ga", "ga-low", "ga-high", "openes", "cma", "sepcma"];
export const SEEDS = ["42", "7", "123"];
const CHOICES = {
  color: ["gen", "fit"],
  win: ["all", "early", "middle", "late"],
  markers: ["hex", "orig"],
};
// key in the URL for each piece of state
const KEYS = { color: "color", win: "period", markers: "markers" };
export const LOCAL = "local";

// the published runs: SimpleGA with low and high mutation exists only for Make Moons, and full
// CMA-ES does not exist for MNIST h16
export function publishedRun(task, algo, seed) {
  if (!TASKS.includes(task) || !ALGOS.includes(algo) || !SEEDS.includes(seed)) return false;
  if (algo.startsWith("ga-") && task !== "moons") return false;
  return !(task === "mnist" && algo === "cma");
}

// The release index is authoritative when available. Reject entries that cannot name a run file.
export function indexedRuns(entries) {
  if (!Array.isArray(entries)) return undefined;
  const runs = new Map();
  for (const entry of entries) {
    if (!entry) continue;
    const { id, task, algo } = entry, seed = String(entry.seed);
    const validPart = (part) => typeof part === "string" && /^[a-z0-9-]+$/.test(part);
    if (!validPart(task) || !validPart(algo) || !/^\d+$/.test(seed) || id !== `${task}_${algo}_${seed}`) continue;
    runs.set(id, { task, algo, seed });
  }
  return runs.size ? runs : undefined;
}

const natural = (s) => (/^\d{1,6}$/.test(s) ? Number(s) : null);
// "a.b": two whole numbers, the first counted from 0 and the second from 1; returned from 0
function pair(s) {
  const m = /^(\d{1,6})\.(\d{1,6})$/.exec(s ?? "");
  if (!m || +m[2] < 1) return null;
  return [+m[1], +m[2] - 1];
}

// The state as a fragment without "#". `run` is null for a run opened from disk, which cannot be
// linked; the fragment then says so with run=local and keeps the rest of the state.
export function encodeView(s) {
  const q = new URLSearchParams();
  if (s.url) q.set("url", s.url);
  else q.set("run", s.run ? `${s.run.task}_${s.run.algo}_${s.run.seed}` : LOCAL);
  if (s.compare) {
    q.set("cmp", "1");
    q.set("run2", s.run2 ? `${s.run2.task}_${s.run2.algo}_${s.run2.seed}` : LOCAL);
  }
  if (Number.isInteger(s.gen)) q.set("gen", String(s.gen));
  for (const k of Object.keys(KEYS)) q.set(KEYS[k], s[k]);
  q.set("flow", s.flow ? "1" : "0");
  if (s.ancestry) q.set("anc", "1");
  if (s.sel) q.set("ind", `${s.sel.g}.${s.sel.i + 1}`);
  return q.toString();
}

// The fields that the fragment sets validly. The run-dependent fields (gen, sel) are only
// checked for their form here; checkAgainstRun checks their range once the run is loaded.
export function decodeView(fragment, runs) {
  const q = new URLSearchParams(String(fragment ?? "").replace(/^#/, ""));
  const out = {};
  const run = q.get("run");
  if (q.has("url")) out.url = q.get("url");
  else if (run === LOCAL) out.local = true;
  else if (runs?.has(run)) out.run = runs.get(run);
  else if (run && !runs) {
    const [task, algo, seed, extra] = run.split("_");
    if (extra === undefined && publishedRun(task, algo, seed)) out.run = { task, algo, seed };
  }
  for (const k of Object.keys(KEYS)) {
    const v = q.get(KEYS[k]);
    if (CHOICES[k].includes(v)) out[k] = v;
  }
  const flow = q.get("flow");
  if (flow === "1" || flow === "0") out.flow = flow === "1";
  if (q.get("cmp") === "1") {
    out.compare = true;
    const run2 = q.get("run2");
    if (run2 === LOCAL) out.local2 = true;
    else if (runs?.has(run2)) out.run2 = runs.get(run2);
    else if (run2 && !runs) {
      const [task, algo, seed, extra] = run2.split("_");
      if (extra === undefined && publishedRun(task, algo, seed)) out.run2 = { task, algo, seed };
    }
  }
  if (q.get("anc") === "1") out.ancestry = true;
  // the generation and the individual belong to the run of the link: without a valid run they
  // are dropped
  if (!out.run && !out.local && out.url === undefined) return out;
  const gen = natural(q.get("gen"));
  if (gen !== null) out.gen = gen;
  // the selected individual: its generation (from 0) and its number in it (from 1)
  const ind = pair(q.get("ind"));
  if (ind) out.sel = { g: ind[0], i: ind[1] };
  return out;
}

// The run-dependent fields of a decoded link that fit the loaded run (T generations of N
// individuals); the others are dropped.
export function checkAgainstRun(link, { T, N }) {
  const out = {};
  if (link.gen !== undefined && link.gen < T) out.gen = link.gen;
  if (link.sel && link.sel.g < T && link.sel.i < N) out.sel = link.sel;
  return out;
}
