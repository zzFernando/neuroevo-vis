// Keyboard navigation over the populated cells of a G x G field grid. Row iy = 0 is the
// bottom row, as in the field drawing; has(ix, iy) tells whether a cell has data.

// reading order: top row first, left to right
export function cellOrder(has, G) {
  const out = [];
  for (let iy = G - 1; iy >= 0; iy--) for (let ix = 0; ix < G; ix++) if (has(ix, iy)) out.push([ix, iy]);
  return out;
}

const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
export const NAV_KEYS = [...Object.keys(DIRS), "Home", "End", "PageUp", "PageDown"];

// The cell reached from cur by key, or null if the key does not move. An arrow goes to the
// next populated cell in the same row or column, skipping empty cells; if there is none, to
// the populated cell in that half-plane with the lowest (distance along the arrow + 2 x
// sideways offset), so it also crosses gaps between separate groups of cells.
// PageDown and PageUp step through the reading order, Home and End go to its ends, so
// every populated cell is reachable. Without a current cell, any key starts at the
// populated cell nearest the centre of the grid.
export function nextCell(has, G, cur, key) {
  const order = cellOrder(has, G);
  if (!order.length || !NAV_KEYS.includes(key)) return null;
  if (!cur || !has(cur[0], cur[1])) {
    const c = (G - 1) / 2;
    return order.reduce((a, p) => ((p[0] - c) ** 2 + (p[1] - c) ** 2 < (a[0] - c) ** 2 + (a[1] - c) ** 2 ? p : a));
  }
  if (key === "Home") return order[0];
  if (key === "End") return order[order.length - 1];
  const k = order.findIndex((p) => p[0] === cur[0] && p[1] === cur[1]);
  if (key === "PageDown") return k + 1 < order.length ? order[k + 1] : null;
  if (key === "PageUp") return k > 0 ? order[k - 1] : null;
  const [dx, dy] = DIRS[key];
  for (let x = cur[0] + dx, y = cur[1] + dy; x >= 0 && y >= 0 && x < G && y < G; x += dx, y += dy) if (has(x, y)) return [x, y];
  let best = null, bs = Infinity;
  for (const p of order) {
    const ox = p[0] - cur[0], oy = p[1] - cur[1], along = ox * dx + oy * dy, side = Math.abs(ox * dy - oy * dx);
    if (along <= 0) continue;
    const s = along + 2 * side;
    if (s < bs) { bs = s; best = p; }
  }
  return best;
}
