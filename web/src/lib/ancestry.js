// Recorded ancestry of one individual, from the parent indices of the run (D.parent, T x N,
// docs/run-format.md): the parent of individual i of generation g is row parent[g * N + i] of
// generation g - 1, and generation 0 holds -1. The walk returns [{ g, i }] from the selected
// individual back to the earliest recorded ancestor, and stops at generation 0, at the sentinel -1
// or at an index outside [0, N), so that a malformed array never yields a position that is not in the run.
export function ancestryChain(parent, N, sel) {
  if (!parent || !sel) return [];
  const chain = [{ g: sel.g, i: sel.i }];
  let { g, i } = sel;
  while (g > 0) {
    const p = parent[g * N + i];
    if (!Number.isInteger(p) || p < 0 || p >= N) break;
    g -= 1; i = p;
    chain.push({ g, i });
  }
  return chain;
}
