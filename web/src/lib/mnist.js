// MNIST 784 -> hid -> 10 network (tanh, no biases, fan-in scaling), as in the run generator.
export const SIDE = 28;

// raw layout: mean f32 x784 | std f32 x784 | labels u8 x3000 | pixels u8 x3000*784
// readMnist gives the labels and pixels for display; parseMnist adds the standardised inputs.
export function readMnist(buf) {
  const n = 3000;
  return { n, y: new Uint8Array(buf, 784 * 8, n), raw: new Uint8Array(buf, 784 * 8 + n, n * 784) };
}
export function parseMnist(buf) {
  const { n, y, raw } = readMnist(buf);
  const view = new DataView(buf);
  const mean = new Float32Array(784), std = new Float32Array(784);
  for (let p = 0; p < 784; p++) {
    mean[p] = view.getFloat32(p * 4, true);
    std[p] = view.getFloat32((784 + p) * 4, true);
    if (!Number.isFinite(mean[p]) || !Number.isFinite(std[p]) || std[p] <= 0) {
      throw new Error("invalid MNIST normalisation");
    }
  }
  if (y.some((label) => label > 9)) throw new Error("invalid MNIST label");
  const X = new Float32Array(n * 784);
  for (let k = 0; k < n; k++) for (let p = 0; p < 784; p++) {
    const i = k * 784 + p;
    X[i] = (raw[i] - mean[p]) / std[p];
    if (!Number.isFinite(X[i])) throw new Error("non-finite MNIST input");
  }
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
    for (let j = 0; j < hid; j++) {
      if (!Number.isFinite(h[j])) throw new Error("non-finite MNIST hidden activation");
      h[j] = Math.tanh(h[j] * s1);
    }
    const o2 = 784 * hid; let mx = -Infinity;
    for (let c = 0; c < 10; c++) {
      let a = 0;
      for (let j = 0; j < hid; j++) a += h[j] * w[o2 + j * 10 + c];
      z[c] = a * s2;
      if (!Number.isFinite(z[c])) throw new Error("non-finite MNIST logit");
      if (z[c] > mx) mx = z[c];
    }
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

// confusion-matrix cell: opaque fill (the former translucent colour over the canvas
// background) and the text colour, dark or white, with the higher contrast against it
const hexRgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
function luminance(c) {
  const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const CONF_TEXT = { dark: "#14130f", light: "#ffffff" };
export function confCell(f, diag, dark) {
  const base = hexRgb(dark ? "#0c1016" : "#fbfaf7");
  // the strongest teal is capped lower in dark mode and the red at 0.7, so that one of the two
  // text colours always reaches 4.5:1 (tests/mnist.test.js)
  const [c, a] = diag ? [[42, 157, 143], 0.1 + (dark ? 0.7 : 0.8) * f] : [[214, 40, 40], Math.min(0.7, f * 2.2)];
  const fill = base.map((b, i) => Math.round(b + (c[i] - b) * a));
  const ink = [CONF_TEXT.dark, CONF_TEXT.light].map((h) => [h, contrast(fill, hexRgb(h))]).sort((p, q) => q[1] - p[1])[0];
  return { fill: `rgb(${fill.join(",")})`, rgb: fill, text: ink[0], ratio: ink[1] };
}
