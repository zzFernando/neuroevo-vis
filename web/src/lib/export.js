// The names of the exported files, as pure functions so that they can be checked in Node.

// The stem of every exported file: the id of a published run (<task>_<algo>_<seed>, the stem of
// its data file), or for a run opened from disk the id of its manifest (run.id, version 1.1.0)
// or else the name of its JSON file without the extension.
export function runStem(D, local) {
  const raw = local ? (D.run?.id ?? local.name.replace(/\.json$/i, "")) : `${D.task}_${D.algo}_${D.seed}`;
  return String(raw).replace(/[^A-Za-z0-9_-]+/g, "_") || "run";
}

// <stem>_<period>_g<generation>_map.<svg|png>
export const figureName = (stem, period, gen, format) => `${stem}_${period}_g${gen}_map.${format}`;

export function download(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; a.style.display = "none";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
