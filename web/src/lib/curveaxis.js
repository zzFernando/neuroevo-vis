// Value axis of the fitness curve: round tick values, labels whose precision follows the tick
// step, and the left padding derived from the widest label. drawCurve and the seek handler of
// App.svelte both read the geometry from here.

// Round ticks (1, 2, 2.5 or 5 times a power of ten) inside [lo, hi]: the largest step that
// yields at least `min` ticks, so a range such as -0.89 to -0.19 still gets three or four labels.
export function niceTicks(lo, hi, min = 3) {
  if (!(hi > lo)) return [lo];
  const e = 1e-9, base = Math.floor(Math.log10(hi - lo)) + 1;
  for (let d = base; d > base - 4; d--) {
    for (const m of [5, 2.5, 2, 1]) {
      const step = m * 10 ** (d - 1), ticks = [];
      for (let k = Math.ceil(lo / step - e); k * step <= hi + step * e; k++) ticks.push(Number((k * step).toPrecision(12)));
      if (ticks.length >= min) return ticks;
    }
  }
  return [lo, hi];
}

// A formatter for ticks: the fewest decimals that write each one exactly, compact or exponent notation for extreme magnitudes.
export function tickFormatter(ticks) {
  const big = Math.max(...ticks.map(Math.abs));
  let digits = 0; // fewest decimals that write every tick exactly
  while (digits < 10 && ticks.some((v) => Math.abs(Number(v.toFixed(digits)) - v) > 1e-9 * Math.max(1, Math.abs(v)))) digits++;
  const fixed = (v) => v.toFixed(digits);
  const compact = big >= 1e5 ? ((f) => (v) => f.format(v))(new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 3 }))
    : big > 0 && big < 1e-3 ? (v) => (v === 0 ? "0" : v.toExponential(1).replace(".0e", "e")) : null;
  // compact forms must keep the ticks distinguishable; otherwise fall back to fixed decimals
  if (compact && new Set(ticks.map(compact)).size === ticks.length) return compact;
  return fixed;
}

export const CURVE_PAD = { r: 12, t: 22, b: 20, gap: 6, min: 28 };

export function curveAxis(ctx, lo, hi) {
  const ticks = niceTicks(lo, hi), fmt = tickFormatter(ticks), labels = ticks.map(fmt);
  const width = Math.max(...labels.map((s) => ctx.measureText(s).width));
  return { ticks, labels, padL: Math.ceil(Math.max(CURVE_PAD.min, width + CURVE_PAD.gap + 4)) };
}

// The label of the value axis, from the run block when it names the fitness.
export function curveAxisName(D, t) {
  const f = D.run?.fitness;
  return f?.name ? t.curveAxis(f.name, f.direction === "minimize") : "";
}
