// Canvas rendering of the joint map, the cell field, and the fitness curve.
import { compactRendering, wideLayout } from "./device.js";

const VIR = ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"];
const hx = (s) => [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16));
const lerp = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));

export function viridis(t) {
  t = Math.min(1, Math.max(0, t)) * (VIR.length - 1);
  const i = Math.min(VIR.length - 2, Math.floor(t));
  return `rgb(${lerp(hx(VIR[i]), hx(VIR[i + 1]), t - i)})`;
}
// fitness rank over the whole run: top 30% in greens, the rest in reds, darker at the extremes
export function fitColor(r) {
  if (r >= 0.7) return `rgb(${lerp(hx("#a1d99b"), hx("#00441b"), (r - 0.7) / 0.3)})`;
  return `rgb(${lerp(hx("#fcbba1"), hx("#67000d"), (0.7 - r) / 0.7)})`;
}

export function fit(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h, dpr };
}

export function bounds(arr) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < arr.length; i += 2) {
    if (arr[i] < x0) x0 = arr[i]; if (arr[i] > x1) x1 = arr[i];
    if (arr[i + 1] < y0) y0 = arr[i + 1]; if (arr[i + 1] > y1) y1 = arr[i + 1];
  }
  return { x0, x1, y0, y1 };
}
// Marker radius of the joint map in px: hex markers follow the lattice spacing (1.05% of the longer
// span of the points), the original positions scale with the canvas.
export function markerRadius(m, b, w, h, hexMode) {
  return hexMode ? Math.max(1.6, 0.0105 * Math.max(b.x1 - b.x0, b.y1 - b.y0) * m.s * 0.58) : Math.max(1.6, Math.min(w, h) / 220);
}
// How far the selection ring reaches from a marker centre: radius 1.4 rad + 5 px, plus half its 3 px stroke.
export const ringReach = (rad) => rad * 1.4 + 5 + 1.5;
// Inner margin of the joint map. From lg up it is 18 px. Below lg (a phone or a tablet, where the
// canvas runs edge to edge) it is the smallest margin that keeps the selection ring inside the
// canvas, plus 1 px: the marker radius is at most 0.0061 times the longer side in both marker modes
// (0.0105 × 0.58 of the drawn span in hex mode, 1/220 of the side otherwise).
export const mapPad = (w, h, wide) => (wide ? 18 : ringReach(Math.max(1.6, 0.0061 * Math.max(w, h))) + 1);
export function mapper(w, h, b, pad = 18) {
  const iw = w - 2 * pad, ih = h - 2 * pad, s = Math.min(iw / (b.x1 - b.x0), ih / (b.y1 - b.y0));
  const ox = pad + (iw - s * (b.x1 - b.x0)) / 2, oy = pad + (ih - s * (b.y1 - b.y0)) / 2;
  return { X: (x) => ox + (x - b.x0) * s, Y: (y) => h - (oy + (y - b.y0) * s), s, ox, oy, b, h, inv: (px, py) => [b.x0 + (px - ox) / s, b.y0 + (h - py - oy) / s] };
}

// ---- streamlines: traced once per (run, period) and cached ------------------------------
const cache = new WeakMap();
function traceStreamlines(D, win) {
  const key = win;
  const hit = cache.get(D)?.[key];
  if (hit) return hit;
  const F = D.flow, n = F.n, fl = F.fields[win];
  const P = D.hex, b = bounds(P);
  const dx = (F.gx[n - 1] - F.gx[0]) / (n - 1), dy = (F.gy[n - 1] - F.gy[0]) / (n - 1);
  const at = (arr, x, y) => {
    const fx = (x - F.gx[0]) / dx, fy = (y - F.gy[0]) / dy;
    if (fx < 0 || fy < 0 || fx > n - 1 || fy > n - 1) return null;
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fy)), tx = fx - i, ty = fy - j;
    const g = (a, c) => arr[c * n + a];
    return (g(i, j) * (1 - tx) + g(i + 1, j) * tx) * (1 - ty) + (g(i, j + 1) * (1 - tx) + g(i + 1, j + 1) * tx) * ty;
  };
  const dir = (x, y) => {
    const u = at(fl.u, x, y), v = at(fl.v, x, y), s = at(fl.s, x, y);
    if (u == null || s < 0.12) return null;
    const L = Math.hypot(u, v); return L ? [u / L, v / L, s] : null;
  };
  const step = 0.4 * Math.min(dx, dy), K = 96, used = new Uint8Array(K * K), cw = (b.x1 - b.x0) / K, ch = (b.y1 - b.y0) / K;
  const cellOf = (x, y) => { const i = Math.floor((x - b.x0) / cw), j = Math.floor((y - b.y0) / ch); return i < 0 || j < 0 || i >= K || j >= K ? -1 : j * K + i; };
  const lines = [];
  for (let sj = 0; sj < 26; sj++) for (let si = 0; si < 26; si++) {
    const x0 = F.gx[0] + ((si + 0.5) / 26) * (F.gx[n - 1] - F.gx[0]), y0 = F.gy[0] + ((sj + 0.5) / 26) * (F.gy[n - 1] - F.gy[0]);
    const c0 = cellOf(x0, y0); if (!dir(x0, y0) || c0 < 0 || used[c0] > 1) continue;
    for (const sign of [1, -1]) {
      let x = x0, y = y0; const seg = [[x, y, 0.3]];
      for (let k = 0; k < 90; k++) {
        const d = dir(x, y); if (!d) break;
        const d2 = dir(x + sign * d[0] * step * 0.5, y + sign * d[1] * step * 0.5); if (!d2) break;
        x += sign * d2[0] * step; y += sign * d2[1] * step;
        const c = cellOf(x, y); if (c < 0 || ++used[c] > 3) break;
        seg.push([x, y, d2[2]]);
      }
      if (seg.length > 3) lines.push(seg);
    }
  }
  const store = cache.get(D) || {}; store[key] = lines; cache.set(D, store);
  return lines;
}

const mapLayers = new WeakMap();

function mapLayer(canvas, dpr, paint) {
  const layer = canvas.ownerDocument.createElement("canvas");
  layer.width = canvas.width;
  layer.height = canvas.height;
  const ctx = layer.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(ctx);
  return layer;
}

function drawStreamlines(ctx, D, m, win, dark) {
  ctx.lineCap = "round"; ctx.lineWidth = 1.2;
  for (const line of traceStreamlines(D, win)) {
    for (let q = 1; q < line.length; q++) {
      ctx.strokeStyle = `rgba(${dark ? "200,214,224" : "70,86,96"},${dark ? 0.05 + 0.32 * line[q][2] : 0.1 + 0.55 * line[q][2]})`;
      ctx.beginPath(); ctx.moveTo(m.X(line[q - 1][0]), m.Y(line[q - 1][1])); ctx.lineTo(m.X(line[q][0]), m.Y(line[q][1])); ctx.stroke();
    }
  }
}

export function drawMap(canvas, D, o) {
  const { ctx, w, h, dpr } = fit(canvas), hexMode = o.markers === "hex";
  const useLayers = compactRendering?.matches;
  const pad = mapPad(w, h, wideLayout?.matches !== false);
  const layerKey = `${w}/${h}/${dpr}/${pad}/${o.markers}/${o.color}`;
  let layers = mapLayers.get(canvas);
  if (useLayers && (layers?.run !== D || layers.key !== layerKey)) {
    layers = { run: D, key: layerKey, bounds: bounds(hexMode ? D.hex : D.z) };
    mapLayers.set(canvas, layers);
  }
  if (!useLayers && layers) mapLayers.delete(canvas);
  // On phones and tablets the inactive markers and the streamlines are kept as bitmaps
  const cached = useLayers && {
    bounds: layers.bounds,
    markers(paint) {
      layers.markers ??= mapLayer(canvas, dpr, paint);
      ctx.drawImage(layers.markers, 0, 0, canvas.width / dpr, canvas.height / dpr);
    },
    streamlines(key, paint) {
      if (layers.streamlineKey !== key) {
        layers.streamlines = mapLayer(canvas, dpr, paint);
        layers.streamlineKey = key;
      }
      ctx.drawImage(layers.streamlines, 0, 0, canvas.width / dpr, canvas.height / dpr);
    },
  };
  return paintMap(ctx, w, h, D, o, pad, cached || null);
}

// The joint map on a context of w x h px: a canvas, or the SVG context of svgctx.js for export.
// layers, from drawMap only, replaces the inactive markers and the streamlines by cached bitmaps.
export function paintMap(ctx, w, h, D, o, pad = 18, layers = null) {
  const N = D.N, T = D.T, g = o.gen, hexMode = o.markers === "hex";
  ctx.fillStyle = o.bg; ctx.fillRect(0, 0, w, h);
  const P = hexMode ? D.hex : D.z;
  const b = layers ? layers.bounds : bounds(P), m = mapper(w, h, b, pad);
  const byFit = o.color === "fit";
  const rad = markerRadius(m, b, w, h, hexMode);
  function drawGeneration(target, k, active) {
    target.globalAlpha = active ? 1 : hexMode ? 0.5 : 0.14;
    const generationColor = byFit ? null : viridis(k / (T - 1));
    for (let i = 0; i < N; i++) {
      target.fillStyle = generationColor ?? fitColor(D.fitness_rank[k * N + i]);
      target.beginPath(); target.arc(m.X(P[(k * N + i) * 2]), m.Y(P[(k * N + i) * 2 + 1]), active ? rad * 1.4 : rad, 0, 7); target.fill();
    }
  }
  if (layers) {
    layers.markers((target) => {
      for (let k = 0; k < T; k++) drawGeneration(target, k, false);
    });
    drawGeneration(ctx, g, true);
  } else {
    for (let k = 0; k < T; k++) drawGeneration(ctx, k, k === g);
  }
  ctx.globalAlpha = 1;
  if (hexMode && o.flow) {
    if (layers) layers.streamlines(`${o.win}/${o.dark}`, (target) => drawStreamlines(target, D, m, o.win, o.dark));
    else drawStreamlines(ctx, D, m, o.win, o.dark);
  }
  ctx.strokeStyle = o.dark ? "#ffffff" : "#14130f"; ctx.lineWidth = 1.3;
  for (let i = 0; i < N; i++) { ctx.beginPath(); ctx.arc(m.X(P[(g * N + i) * 2]), m.Y(P[(g * N + i) * 2 + 1]), rad * 1.4, 0, 7); ctx.stroke(); }
  if (o.sel) {
    const x = m.X(P[(o.sel.g * N + o.sel.i) * 2]), y = m.Y(P[(o.sel.g * N + o.sel.i) * 2 + 1]);
    ctx.strokeStyle = "#e76f51"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, rad * 1.4 + 5, 0, 7); ctx.stroke();
    ctx.fillStyle = "#e76f51"; ctx.beginPath(); ctx.arc(x, y, rad * 1.1, 0, 7); ctx.fill();
  }
  return { m, P, rad };
}

export function arrow(ctx, x0, y0, x1, y1, color, w) {
  ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = w; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0), hh = 4 + w * 1.6;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - hh * Math.cos(a - 0.45), y1 - hh * Math.sin(a - 0.45));
  ctx.lineTo(x1 - hh * Math.cos(a + 0.45), y1 - hh * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
}

export function arrowScaleMaximum(windows, win, common) {
  let maximum = 0;
  for (const period of common ? Object.values(windows) : [windows[win]]) {
    for (let k = 0; k < period.u.length; k++) {
      if (period.tier[k] >= 2) maximum = Math.max(maximum, Math.hypot(period.u[k], period.v[k]));
    }
  }
  return maximum;
}

// returns the mapper so the caller can translate pointer positions into cells
export function drawField(canvas, D, o) {
  const { ctx, w, h } = fit(canvas);
  return paintField(ctx, w, h, D, o);
}

// The displacement field on a context of w x h px, as paintMap
export function paintField(ctx, w, h, D, o) {
  const G = D.grid, W = D.windows[o.win], N = D.N, g = o.gen;
  ctx.fillStyle = o.bg; ctx.fillRect(0, 0, w, h);
  const b = bounds(D.z), m = mapper(w, h, b), cw = (b.x1 - b.x0) / G, ch = (b.y1 - b.y0) / G;
  let maxc = 1; for (const c of W.count) if (c > maxc) maxc = c;
  for (let iy = 0; iy < G; iy++) for (let ix = 0; ix < G; ix++) {
    const k = iy * G + ix, c = W.count[k]; if (!c) continue;
    const x = m.X(b.x0 + ix * cw), y = m.Y(b.y0 + (iy + 1) * ch);
    ctx.fillStyle = o.shade === "disp"
      ? (W.disp[k] == null ? "transparent" : `rgba(244,162,97,${0.1 + 0.8 * W.disp[k]})`)
      : `rgba(42,157,143,${0.07 + 0.6 * Math.sqrt(c / maxc)})`;
    ctx.fillRect(x, y, cw * m.s + 0.6, ch * m.s + 0.6);
  }
  const referenceLength = 0.95 * cw * m.s;
  const scale = o.arrowMaximum ? referenceLength / o.arrowMaximum : 1;
  for (let iy = 0; iy < G; iy++) for (let ix = 0; ix < G; ix++) {
    const k = iy * G + ix, t = W.tier[k]; if (t < 2) continue;
    const cx = m.X(D.xc[ix]), cy = m.Y(D.yc[iy]), dx = W.u[k] * scale, dy = -W.v[k] * scale;
    const strong = o.dark ? "#f4f6f8" : "#14130f", soft = o.dark ? "rgba(190,205,214,.5)" : "rgba(98,114,125,.55)";
    arrow(ctx, cx - dx / 2, cy - dy / 2, cx + dx / 2, cy + dy / 2, t === 3 ? strong : soft, t === 3 ? 2.1 : 1.3);
  }
  ctx.strokeStyle = o.dark ? "rgba(255,255,255,.55)" : "rgba(29,47,56,.5)"; ctx.lineWidth = 1;
  for (let i = 0; i < N; i++) { ctx.beginPath(); ctx.arc(m.X(D.z[(g * N + i) * 2]), m.Y(D.z[(g * N + i) * 2 + 1]), 2.6, 0, 7); ctx.stroke(); }
  if (o.sel) {
    const x = m.X(D.z[(o.sel.g * N + o.sel.i) * 2]), y = m.Y(D.z[(o.sel.g * N + o.sel.i) * 2 + 1]);
    ctx.strokeStyle = "#e76f51"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.stroke();
    ctx.fillStyle = "#e76f51"; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
  }
  if (o.pin) {
    // the pinned cell: a dashed outline that stays when the period changes, even on an empty cell
    const { ix, iy } = o.pin;
    ctx.strokeStyle = "#e76f51"; ctx.lineWidth = 2.5; ctx.setLineDash([5, 3]);
    ctx.strokeRect(m.X(b.x0 + ix * cw), m.Y(b.y0 + (iy + 1) * ch), cw * m.s, ch * m.s);
    ctx.setLineDash([]);
  }
  if (o.hover) {
    const { ix, iy } = o.hover;
    ctx.strokeStyle = "#2a9d8f"; ctx.lineWidth = 2;
    ctx.strokeRect(m.X(b.x0 + ix * cw), m.Y(b.y0 + (iy + 1) * ch), cw * m.s, ch * m.s);
  }
  return { m, cw, ch, b, referenceLength };
}

export function drawCurve(canvas, D, o) {
  const { ctx, w, h } = fit(canvas), T = D.T;
  ctx.clearRect(0, 0, w, h);
  const all = D.best_fitness.concat(D.mean_fitness), lo = Math.min(...all), hi = Math.max(...all);
  const padL = 40, padR = 12, padT = 10, padB = 20;
  const X = (k) => padL + (k / (T - 1)) * (w - padL - padR), Y = (v) => h - padB - ((v - lo) / (hi - lo || 1)) * (h - padT - padB);
  ctx.strokeStyle = o.line; ctx.lineWidth = 1; ctx.fillStyle = o.muted; ctx.font = `${wideLayout?.matches === false ? 12 : 11}px Inter, sans-serif`; ctx.textAlign = "right";
  for (let q = 0; q <= 3; q++) {
    const v = lo + ((hi - lo) * q) / 3, y = Y(v);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke(); ctx.fillText(v.toFixed(2), padL - 6, y + 4);
  }
  ctx.textAlign = "center";
  const tickStep = Math.ceil((T - 1) / 4);
  for (let k = 0; k < T - 1; k += tickStep) ctx.fillText(String(k), X(k), h - 4);
  ctx.fillText(String(T - 1), X(T - 1), h - 4);
  const line = (arr, c) => { ctx.strokeStyle = c; ctx.lineWidth = 2.2; ctx.beginPath(); arr.forEach((v, k) => (k ? ctx.lineTo(X(k), Y(v)) : ctx.moveTo(X(k), Y(v)))); ctx.stroke(); };
  line(D.mean_fitness, "#f4a261"); line(D.best_fitness, "#2a9d8f");
  ctx.strokeStyle = o.fg; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(X(o.gen), padT); ctx.lineTo(X(o.gen), h - padB); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#2a9d8f"; ctx.beginPath(); ctx.arc(X(o.gen), Y(D.best_fitness[o.gen]), 4, 0, 7); ctx.fill();
  ctx.fillStyle = "#f4a261"; ctx.beginPath(); ctx.arc(X(o.gen), Y(D.mean_fitness[o.gen]), 4, 0, 7); ctx.fill();
  return { padL, padR, T };
}

// ---- the task solved by one individual: decision map of a 2 -> 16 -> 1 tanh network ----
export function forward(w, x1, x2) { // w: 48 weights; returns the logit
  let z = 0;
  for (let h = 0; h < 16; h++) z += Math.tanh(x1 * w[h] + x2 * w[16 + h]) * w[32 + h];
  return z;
}
export function lossAcc(w, X, y) {
  let loss = 0, ok = 0; const n = y.length;
  for (let k = 0; k < n; k++) {
    const z = forward(w, X[2 * k], X[2 * k + 1]);
    loss += Math.max(z, 0) - z * y[k] + Math.log1p(Math.exp(-Math.abs(z)));
    if ((z > 0 ? 1 : 0) === y[k]) ok++;
  }
  return { loss: loss / n, acc: ok / n };
}
export function drawTask(canvas, w, data, o) {
  const { ctx, w: W, h: H } = fit(canvas), X = data.X, y = data.y, n = y.length;
  ctx.fillStyle = o.bg; ctx.fillRect(0, 0, W, H);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k < n; k++) { x0 = Math.min(x0, X[2 * k]); x1 = Math.max(x1, X[2 * k]); y0 = Math.min(y0, X[2 * k + 1]); y1 = Math.max(y1, X[2 * k + 1]); }
  const mx = (x1 - x0) * 0.08, my = (y1 - y0) * 0.08; x0 -= mx; x1 += mx; y0 -= my; y1 += my;
  const s = Math.min(W / (x1 - x0), H / (y1 - y0)), ox = (W - s * (x1 - x0)) / 2, oy = (H - s * (y1 - y0)) / 2;
  const PX = (x) => ox + (x - x0) * s, PY = (yy) => H - (oy + (yy - y0) * s);
  const G = 64, cw = (x1 - x0) / G, ch = (y1 - y0) / G;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const p = 1 / (1 + Math.exp(-forward(w, x0 + (i + 0.5) * cw, y0 + (j + 0.5) * ch)));
    // class 0 in blue, class 1 in orange, white at p = 0.5
    const t = Math.abs(p - 0.5) * 2, c = p >= 0.5 ? [244, 162, 97] : [69, 123, 157], base = o.dark ? [12, 16, 22] : [251, 250, 247];
    ctx.fillStyle = `rgb(${c.map((v, q) => Math.round(base[q] + (v - base[q]) * (0.12 + 0.55 * t))).join(",")})`;
    ctx.fillRect(PX(x0 + i * cw), PY(y0 + (j + 1) * ch), cw * s + 0.7, ch * s + 0.7);
  }
  let wrong = 0;
  for (let k = 0; k < n; k++) {
    const z = forward(w, X[2 * k], X[2 * k + 1]), bad = (z > 0 ? 1 : 0) !== y[k];
    ctx.fillStyle = y[k] ? "#f4a261" : "#457b9d"; ctx.strokeStyle = bad ? "#d62828" : (o.dark ? "#0c1016" : "#fbfaf7"); ctx.lineWidth = bad ? 1.6 : 0.8;
    ctx.beginPath(); ctx.arc(PX(X[2 * k]), PY(X[2 * k + 1]), bad ? 3.4 : 2.6, 0, 7); ctx.fill(); ctx.stroke();
    wrong += bad;
  }
  // decision boundary: marching squares on the logit (zero level)
  ctx.strokeStyle = o.dark ? "rgba(255,255,255,.8)" : "rgba(29,47,56,.8)"; ctx.lineWidth = 1.6; ctx.lineCap = "round";
  const V = [];
  for (let j = 0; j <= G; j++) { V.push([]); for (let i = 0; i <= G; i++) V[j].push(forward(w, x0 + i * cw, y0 + j * ch)); }
  const cross = (pa, va, pb, vb) => { const t = va / (va - vb); return [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t]; };
  ctx.beginPath();
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const c = [[i, j, V[j][i]], [i + 1, j, V[j][i + 1]], [i + 1, j + 1, V[j + 1][i + 1]], [i, j + 1, V[j + 1][i]]];
    const pts = [];
    for (let e = 0; e < 4; e++) {
      const A = c[e], B = c[(e + 1) % 4];
      if ((A[2] > 0) !== (B[2] > 0)) pts.push(cross([A[0], A[1]], A[2], [B[0], B[1]], B[2]));
    }
    for (let q = 0; q + 1 < pts.length; q += 2) {
      ctx.moveTo(PX(x0 + pts[q][0] * cw), PY(y0 + pts[q][1] * ch));
      ctx.lineTo(PX(x0 + pts[q + 1][0] * cw), PY(y0 + pts[q + 1][1] * ch));
    }
  }
  ctx.stroke();
  return wrong;
}
