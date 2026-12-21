// Text equivalents of the canvases, for screen readers. Pure functions, so that the tests
// can check them without a browser.

export function fitnessValues(D, gen) {
  const best = D.best_fitness?.[gen], mean = D.mean_fitness?.[gen];
  return Number.isFinite(best) && Number.isFinite(mean) ? { best: +best.toFixed(4), mean: +mean.toFixed(4) } : null;
}

export function curveText(t, D, gen) {
  const v = D && fitnessValues(D, gen);
  return v ? t.canvasText.curveText(gen, v.best, v.mean) : "";
}

export function mapText(t, D, gen, runLabel, sel) {
  return D ? t.canvasText.mapText(runLabel, gen, D.T - 1, D.N, sel) : "";
}

// confusion counts as rows of ten, row r being the true digit
export function confusionRows(conf) {
  return Array.from({ length: 10 }, (_, r) => Array.from({ length: 10 }, (_, c) => conf[r * 10 + c]));
}
