// Writes tests/fixtures/local-run/: the synthetic 1.1.0 run of tests/fixtures/run_v1_1.json with a
// 2 -> 16 -> 1 network block and its side files, so that the viewer can open it from disk with the
// network diagram and the decision map. Run with `node tests/fixtures/make-local-run.js` from web/.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const base = JSON.parse(readFileSync(new URL("../../../tests/fixtures/run_v1_1.json", import.meta.url)));
const out = new URL("./local-run/", import.meta.url);
mkdirSync(out, { recursive: true });

const run = structuredClone(base);
run.wscale = 1 / 8192;
run.run.network = { layers: [2, 16, 1], activation: "tanh", output: "logit", bias: false, input_scaling: "none" };
run.files = { weights: "synthetic_ga_0.w.bin", dataset: "synthetic_ga_0.data.json" };
writeFileSync(new URL("synthetic_ga_0.json", out), JSON.stringify(run));

// T x N x 48 int16 weights from a fixed linear congruential sequence
const w = new Int16Array(run.T * run.N * 48);
let s = 12345;
for (let k = 0; k < w.length; k++) { s = (s * 1103515245 + 12345) % 2 ** 31; w[k] = (s % 24001) - 12000; }
writeFileSync(new URL("synthetic_ga_0.w.bin", out), Buffer.from(w.buffer));

// 40 points of two classes on either side of the diagonal
const X = [], y = [];
for (let k = 0; k < 40; k++) {
  const a = (k * 0.6180339887) % 1, b = (k * 0.7548776662) % 1, px = 4 * a - 2, py = 4 * b - 2;
  X.push(Math.round(px * 1000) / 1000, Math.round(py * 1000) / 1000);
  y.push(px + py > 0 ? 1 : 0);
}
writeFileSync(new URL("synthetic_ga_0.data.json", out), JSON.stringify({ X, y }));
