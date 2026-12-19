// The values of one field cell in every period, for the pinned-cell comparison. The cell is
// addressed by its grid indices, which are the same in every period of a run: all periods
// share the joint UMAP coordinates and the grid, and differ only in the transitions counted.

export const PERIODS = ["all", "early", "middle", "late"];

// count and n_trans as exported; mean is the length of the mean displacement vector (u, v) in
// map units, null where the cell has no displacement; disp and tier are the exported values
// (disp is null where no displacement has a direction; tier 0 is a cell without data)
export function cellValues(W, k) {
  const u = W.u[k], v = W.v[k];
  return {
    count: W.count[k],
    nt: W.n_trans[k],
    mean: u == null || v == null ? null : Math.hypot(u, v),
    disp: W.disp[k] ?? null,
    tier: W.tier[k],
  };
}

// one row per period, in the order of PERIODS
export function cellAcrossPeriods(D, ix, iy) {
  const k = iy * D.grid + ix;
  return PERIODS.map((win) => ({ win, ...cellValues(D.windows[win], k) }));
}

// The cell a click at grid position (ix, iy) acts on, or null. A click acts on a cell with data
// in the current period, and on the pinned cell even where the current period has no data
// there, so that its dashed outline can always be clicked to unpin it.
export function clickTarget(count, G, ix, iy, pin) {
  if (ix < 0 || iy < 0 || ix >= G || iy >= G) return null;
  if (count[iy * G + ix] > 0 || (pin && pin.ix === ix && pin.iy === iy)) return { ix, iy };
  return null;
}

// Whether a key event toggles the pin of the inspected cell: Enter, once per press. A held key
// repeats keydown with repeat set; acting on those would unpin and pin again in turn.
export const togglesPin = (e) => e.key === "Enter" && !e.repeat;
