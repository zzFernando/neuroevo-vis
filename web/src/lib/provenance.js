import defaultParameters from "../../../src/neuroevo_vis/default_parameters.json" with { type: "json" };

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Parameters derived from the run itself (window spans from T and bootstrap seed from seed)
// are not overrides of default_parameters().
const SKIP_PATHS = new Set([
  "field.windows.all",
  "field.windows.early",
  "field.windows.middle",
  "field.windows.late",
  "stability.seed",
]);

function walkDiff(params, defaults, prefix, out) {
  if (!isPlainObject(params) || !isPlainObject(defaults)) return;
  for (const key of Object.keys(params)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (SKIP_PATHS.has(path)) continue;
    const val = params[key];
    const def = defaults[key];
    if (isPlainObject(val) && isPlainObject(def)) {
      walkDiff(val, def, path, out);
    } else if (JSON.stringify(val) !== JSON.stringify(def)) {
      out.push({ path, value: val, defaultValue: def });
    }
  }
}

export function diffParameters(params, defaults = defaultParameters) {
  if (!params) return [];
  const out = [];
  walkDiff(params, defaults, "", out);
  return out;
}

export function doiUrl(doi) {
  if (!doi) return null;
  const s = String(doi).trim();
  if (!s) return null;
  return s.startsWith("http://") || s.startsWith("https://") ? s : `https://doi.org/${s}`;
}

export function formatAlgorithm(alg) {
  if (!alg) return null;
  if (typeof alg === "string") return alg;
  const name = alg.name ?? "";
  const rest = Object.entries(alg)
    .filter(([k, v]) => k !== "name" && v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`);
  if (!name) return rest.join(", ") || null;
  return rest.length > 0 ? `${name} (${rest.join(", ")})` : name;
}

export function formatProvenanceLine(D, t, defaults = defaultParameters) {
  const gen = D?.provenance?.generator;
  const parts = [];
  if (gen?.version) {
    parts.push(`${gen.name || "neuroevo-vis"} ${gen.version}`);
  }
  const diffs = diffParameters(D?.parameters, defaults);
  if (diffs.length > 0) {
    const summary = diffs.map((d) => `${d.path}=${JSON.stringify(d.value)}`).join(", ");
    parts.push(`${t.exp.nonDefaultParams}: ${summary}`);
  }
  return parts.join(" · ");
}
