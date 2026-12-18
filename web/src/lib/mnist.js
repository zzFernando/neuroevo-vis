// MNIST 784 -> hid -> 10 network (tanh, no biases, fan-in scaling), as in the run generator.
export const SIDE = 28;

// raw layout: mean f32 x784 | std f32 x784 | labels u8 x3000 | pixels u8 x3000*784
// readMnist gives the labels and pixels for display; parseMnist adds the standardised inputs.
export function readMnist(buf) {
  const n = 3000;
  return { n, y: new Uint8Array(buf, 784 * 8, n), raw: new Uint8Array(buf, 784 * 8 + n, n * 784) };
}
export function parseMnist(buf) {
  const { n, y, raw } = readMnist(buf), mean = new Float32Array(buf.slice(0, 784 * 4)), std = new Float32Array(buf.slice(784 * 4, 784 * 8));
  const X = new Float32Array(n * 784);
  for (let k = 0; k < n; k++) for (let p = 0; p < 784; p++) X[k * 784 + p] = (raw[k * 784 + p] - mean[p]) / std[p];
  return { n, X, raw, y };
}

export function dequantize(q, scales, hid) {
  if (q.length !== hid * 794) throw new Error("invalid MNIST weight record length");
  if (!Number.isFinite(scales[0]) || !Number.isFinite(scales[1])) {
    throw new Error("invalid MNIST weight scales");
  }
  const w = new Float32Array(q.length), n1 = 784 * hid;
  for (let k = 0; k < n1; k++) w[k] = q[k] * scales[0];
  for (let k = n1; k < q.length; k++) w[k] = q[k] * scales[1];
  return w;
}

export function evaluate(w, data, hid) {
  const { n, X, y } = data, s1 = 1 / Math.sqrt(784), s2 = 1 / Math.sqrt(hid);
  const probs = new Float32Array(n * 10), pred = new Uint8Array(n), conf = new Int32Array(100);
  const h = new Float32Array(hid), z = new Float32Array(10);
  let loss = 0, ok = 0;
  for (let k = 0; k < n; k++) {
    h.fill(0);
    const xo = k * 784;
    for (let p = 0; p < 784; p++) {
      const xv = X[xo + p]; if (xv === 0) continue;
      const wo = p * hid; for (let j = 0; j < hid; j++) h[j] += xv * w[wo + j];
    }
    for (let j = 0; j < hid; j++) h[j] = Math.tanh(h[j] * s1);
    const o2 = 784 * hid; let mx = -Infinity;
    for (let c = 0; c < 10; c++) { let a = 0; for (let j = 0; j < hid; j++) a += h[j] * w[o2 + j * 10 + c]; z[c] = a * s2; if (z[c] > mx) mx = z[c]; }
    let sum = 0; for (let c = 0; c < 10; c++) { z[c] = Math.exp(z[c] - mx); sum += z[c]; }
    let best = 0; for (let c = 0; c < 10; c++) { probs[k * 10 + c] = z[c] / sum; if (z[c] > z[best]) best = c; }
    pred[k] = best; conf[y[k] * 10 + best]++; if (best === y[k]) ok++;
    loss -= Math.log(Math.max(probs[k * 10 + y[k]], 1e-12));
  }
  return { acc: ok / n, loss: loss / n, conf, pred, probs };
}

// diverging colour for a weight: blue (negative) - white - red (positive)
export function divColor(v, m, dark) {
  const t = Math.max(-1, Math.min(1, v / (m || 1))), a = Math.abs(t), base = dark ? [22, 36, 44] : [251, 250, 247];
  const c = t < 0 ? [43, 108, 176] : [192, 57, 43];
  return base.map((b, i) => Math.round(b + (c[i] - b) * a));
}
