// Supported, eligible and stable cells of one period: the cells of tier at least 1, 2 and 3.
// Files of version 1.1.0 carry them in summary.by_window; for files of version 1.0.0 (data-v1)
// they are counted from the tiers of the period, which gives the same numbers
// (docs/run-format.md, section 4.6).
export function periodCounts(run, period) {
  const stored = run.summary?.by_window?.[period];
  if (stored) return stored;
  const counts = { supported_cells: 0, eligible_cells: 0, stable_cells: 0 };
  for (const tier of run.windows[period].tier) {
    if (tier >= 1) counts.supported_cells++;
    if (tier >= 2) counts.eligible_cells++;
    if (tier >= 3) counts.stable_cells++;
  }
  return counts;
}
