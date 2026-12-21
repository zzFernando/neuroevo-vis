// Animated flow along the streamlines, drawn on its own canvas above the map so that the
// markers and the static lines are not redrawn per frame. Presentation only: exports never use it.
import { traceStreamlines } from "./draw.js";

const SPEED = 22;   // px per second along a line
const GAP = 120;    // px between two highlights of one line
const TAIL = 16;    // px, length of the fading tail of a highlight

// A line in px with its cumulative arc length, or null if it is too short to animate.
export function pixelLine(line, m) {
  const x = new Float32Array(line.length), y = new Float32Array(line.length), c = new Float32Array(line.length), s = new Float32Array(line.length);
  for (let q = 0; q < line.length; q++) {
    x[q] = m.X(line[q][0]); y[q] = m.Y(line[q][1]); s[q] = line[q][2];
    if (q) c[q] = c[q - 1] + Math.hypot(x[q] - x[q - 1], y[q] - y[q - 1]);
  }
  return c[line.length - 1] > GAP / 2 ? { x, y, c, s, len: c[line.length - 1] } : null;
}

// Index of the segment [q - 1, q] holding arc length d (0 < d <= len).
export function segmentAt(c, d) {
  let lo = 1, hi = c.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] >= d) hi = mid; else lo = mid + 1; }
  return lo;
}

export function pointAt(L, d) {
  const q = segmentAt(L.c, d), f = (d - L.c[q - 1]) / ((L.c[q] - L.c[q - 1]) || 1);
  return [L.x[q - 1] + (L.x[q] - L.x[q - 1]) * f, L.y[q - 1] + (L.y[q] - L.y[q - 1]) * f, L.s[q]];
}

// Draws one frame at time `ms`; the highlights of every line move forward along its order.
export function paintFlow(ctx, lines, ms, dark) {
  const rgb = dark ? "214,226,236" : "40,56,66", base = dark ? 0.5 : 0.55;
  ctx.lineCap = "round"; ctx.lineWidth = 1.6;
  const shift = (ms / 1000) * SPEED;
  for (let n = 0; n < lines.length; n++) {
    const L = lines[n], phase = (n * 37) % GAP;
    for (let d = (shift + phase) % GAP; d < L.len; d += GAP) {
      if (d < 2) continue;
      const tail = Math.min(TAIL, d), a = pointAt(L, d), b = pointAt(L, d - tail);
      const g = ctx.createLinearGradient(b[0], b[1], a[0], a[1]);
      const alpha = base * Math.min(1, 0.3 + a[2]);
      g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},${alpha})`);
      ctx.strokeStyle = g;
      ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(a[0], a[1]); ctx.stroke();
    }
  }
}

// Keeps the overlay aligned with the map and schedules frames only while there are
// visible streamlines to animate. Returns { update, stop, stats }.
export function startFlow(overlay, map, state, win = globalThis) {
  const reduce = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  const ctx = overlay.getContext("2d");
  let raf = 0, built = null, key = "", t0 = 0;
  let visible = !win.IntersectionObserver, stopped = false;
  let w, h, dark, placement;
  const stats = { frames: 0, work: 0 };

  function pause() {
    if (!raf) return;
    win.cancelAnimationFrame(raf);
    raf = 0;
    ctx.clearRect(0, 0, w, h);
  }

  function place() {
    const dpr = Math.min(2, win.devicePixelRatio || 1);
    w = map.clientWidth;
    h = map.clientHeight;
    const left = map.offsetLeft + map.clientLeft;
    const top = map.offsetTop + map.clientTop;
    const next = `${left}/${top}/${w}/${h}/${dpr}`;
    if (next === placement) return;
    placement = next;
    overlay.style.left = `${left}px`;
    overlay.style.top = `${top}px`;
    overlay.style.width = `${w}px`;
    overlay.style.height = `${h}px`;
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    if (overlay.width !== width) overlay.width = width;
    if (overlay.height !== height) overlay.height = height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame() {
    const t = win.performance.now();
    t0 ||= t;
    ctx.clearRect(0, 0, w, h);
    paintFlow(ctx, built.lines, t - t0, dark);
    stats.frames++;
    stats.work += win.performance.now() - t;
    raf = win.requestAnimationFrame(frame);
  }

  function update() {
    if (stopped) return;
    const s = state();
    if (!visible || win.document.hidden || reduce?.matches || !s?.D || !s.geo || !s.on) {
      pause();
      return;
    }

    place();
    const m = s.geo.m, k = `${s.win}/${w}/${h}/${m.s}/${m.ox}/${m.oy}`;
    if (k !== key || built?.D !== s.D) {
      built = { D: s.D, lines: traceStreamlines(s.D, s.win).map((line) => pixelLine(line, m)).filter(Boolean) };
      key = k;
    }

    dark = s.dark;
    if (!w || !h || !built.lines.length) pause();
    else if (!raf) raf = win.requestAnimationFrame(frame);
  }

  const intersection = win.IntersectionObserver && new win.IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  const resize = win.ResizeObserver && new win.ResizeObserver(update);
  intersection?.observe(map);
  resize?.observe(map);
  // Expanding the map card's description can shift the canvas without resizing it.
  if (map.parentElement) resize?.observe(map.parentElement);
  win.addEventListener("resize", update);
  win.document.addEventListener("visibilitychange", update);
  reduce?.addEventListener?.("change", update);
  update();

  return {
    update,
    stats,
    stop() {
      stopped = true;
      pause();
      intersection?.disconnect();
      resize?.disconnect();
      win.removeEventListener("resize", update);
      win.document.removeEventListener("visibilitychange", update);
      reduce?.removeEventListener?.("change", update);
    },
  };
}
