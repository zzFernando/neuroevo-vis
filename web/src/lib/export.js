// Export of the numbers behind the field as CSV, and the names of the exported files. Pure
// functions, so that the contents can be checked against the run data in Node.
import { cellValues, PERIODS } from "./cellpin.js";
import { periodCounts, periodSpan } from "./periodcounts.js";

// The stem of every exported file: the id of a published run (<task>_<algo>_<seed>, the stem of
// its data file), or for a run opened from disk the id of its manifest (run.id, version 1.1.0)
// or else the name of its JSON file without the extension.
export function runStem(D, local) {
  const raw = local ? (D.run?.id ?? local.name.replace(/\.json$/i, "")) : `${D.task}_${D.algo}_${D.seed}`;
  return String(raw).replace(/[^A-Za-z0-9_-]+/g, "_") || "run";
}

// <stem>_<period>_g<generation>_<map|field>.<svg|png> for the figures, which depend on the
// generation; <stem>_<period>_cells.csv and <stem>_periods.csv for the tables, which do not.
export const figureName = (stem, period, gen, kind, format) => `${stem}_${period}_g${gen}_${kind}.${format}`;
export const cellsName = (stem, period) => `${stem}_${period}_cells.csv`;
export const periodsName = (stem) => `${stem}_periods.csv`;

const field = (v) => {
  if (v == null) return "";
  const s = typeof v === "number" ? String(Number(v.toFixed(6))) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows) => rows.map((r) => r.map(field).join(",")).join("\r\n") + "\r\n";

// One row per cell with data in the period (count > 0), in reading order from the lowest row.
// Columns and rows are numbered from 1, as in the viewer; row 1 is the lowest y. The mean
// displacement is the vector (u, v) of the run JSON and its length, in map (UMAP) units;
// disagreement and tier are the exported values. A value that is undefined is left empty.
export function cellsCsv(D, period, h) {
  const W = D.windows[period], G = D.grid, rows = [h.columns];
  for (let iy = 0; iy < G; iy++) for (let ix = 0; ix < G; ix++) {
    const k = iy * G + ix;
    if (!(W.count[k] > 0)) continue;
    const c = cellValues(W, k);
    rows.push([ix + 1, iy + 1, D.xc[ix], D.yc[iy], c.count, c.nt, W.u[k], W.v[k], c.mean, c.disp, c.tier, h.tiers[c.tier]]);
  }
  return csv(rows);
}

// One row per period: its transitions and generations, and its supported, eligible and stable
// cells (summary.by_window, or counted from the tiers for files of version 1.0.0).
export function periodsCsv(D, h) {
  const lastGen = D.T - 1, rows = [h.columns];
  for (const p of PERIODS) {
    const [first, last] = periodSpan(lastGen, p), c = periodCounts(D, p);
    rows.push([p, h.names[p], first, last, first - 1, last, c.supported_cells, c.eligible_cells, c.stable_cells]);
  }
  return csv(rows);
}

export function download(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; a.style.display = "none";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
