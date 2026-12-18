import assert from "node:assert/strict";
import test from "node:test";
import { cellOrder, nextCell, NAV_KEYS } from "../src/lib/cellnav.js";

const grid = (cells) => { const s = new Set(cells.map(([x, y]) => `${x},${y}`)); return (x, y) => s.has(`${x},${y}`); };
// every cell reachable from start with the given keys (breadth-first over key presses)
function reachable(has, G, start, keys) {
  const seen = new Set([String(start)]), queue = [start];
  while (queue.length) {
    const c = queue.shift();
    for (const k of keys) { const n = nextCell(has, G, c, k); if (n && !seen.has(String(n))) { seen.add(String(n)); queue.push(n); } }
  }
  return seen.size;
}

test("arrows skip empty cells and cross gaps between separate groups", () => {
  const cells = [[1, 1], [2, 1], [8, 1], [8, 8], [0, 9], [5, 5]];
  const has = grid(cells);
  assert.deepEqual(nextCell(has, 10, [2, 1], "ArrowRight"), [8, 1]);
  assert.deepEqual(nextCell(has, 10, [8, 1], "ArrowUp"), [8, 8]);
  assert.equal(nextCell(has, 10, [8, 8], "ArrowRight"), null);
  assert.equal(reachable(has, 10, [1, 1], ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]), cells.length);
});

test("page keys visit every populated cell in reading order", () => {
  const cells = [[3, 0], [0, 4], [9, 9], [1, 9], [6, 2]];
  const has = grid(cells), order = cellOrder(has, 10);
  assert.deepEqual(order, [[1, 9], [9, 9], [0, 4], [6, 2], [3, 0]]);
  let c = nextCell(has, 10, order[2], "Home"), visited = [c];
  while ((c = nextCell(has, 10, c, "PageDown"))) visited.push(c);
  assert.deepEqual(visited, order);
  assert.deepEqual(nextCell(has, 10, order[0], "End"), order[4]);
  assert.equal(nextCell(has, 10, order[0], "PageUp"), null);
});

test("without a current cell any navigation key starts near the centre", () => {
  const has = grid([[0, 0], [4, 5], [9, 9]]);
  for (const k of NAV_KEYS) assert.deepEqual(nextCell(has, 10, null, k), [4, 5]);
  assert.equal(nextCell(grid([]), 10, null, "ArrowUp"), null);
  assert.equal(nextCell(has, 10, [4, 5], "Enter"), null);
});
