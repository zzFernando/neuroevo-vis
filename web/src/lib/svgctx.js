// A recording context with the subset of the Canvas 2D API used by the paint functions of
// draw.js and figure.js, which writes SVG elements instead of pixels. The same drawing code
// thus produces the canvas on screen, the PNG export and the SVG export.

const TAU = 2 * Math.PI;
const num = (v) => String(Math.round(v * 100) / 100);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A canvas colour as an SVG colour and an opacity: rgba() is split, since SVG editors read
// fill-opacity and stroke-opacity more reliably than an alpha inside the colour.
export function svgColor(style) {
  const s = String(style).trim();
  if (s === "transparent") return { color: "none", alpha: 0 };
  const m = /^rgba\(([^)]+)\)$/i.exec(s);
  if (!m) return { color: s, alpha: 1 };
  const parts = m[1].split(",").map((p) => p.trim());
  return { color: `rgb(${parts.slice(0, 3).join(",")})`, alpha: Number(parts[3]) };
}

const ANCHOR = { left: "start", start: "start", center: "middle", right: "end", end: "end" };

export function svgContext(width, height) {
  const out = [];
  let path = [], circle = null, shapes = 0;
  let s = { fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, lineCap: "butt", globalAlpha: 1, dash: [], font: "10px sans-serif", textAlign: "start", textBaseline: "alphabetic", tx: 0, ty: 0, k: 1 };
  const stack = [];
  const X = (x) => s.tx + s.k * x, Y = (y) => s.ty + s.k * y;
  const P = (x, y) => `${num(X(x))} ${num(Y(y))}`;
  const opacity = (name, a) => (a < 1 ? ` ${name}="${Math.round(a * 1000) / 1000}"` : "");
  function fillAttrs() {
    const { color, alpha } = svgColor(s.fillStyle), a = alpha * s.globalAlpha;
    return a > 0 ? `fill="${esc(color)}"${opacity("fill-opacity", a)}` : null;
  }
  function strokeAttrs() {
    const { color, alpha } = svgColor(s.strokeStyle), a = alpha * s.globalAlpha;
    if (!(a > 0)) return null;
    let attrs = `fill="none" stroke="${esc(color)}" stroke-width="${num(s.lineWidth * s.k)}"${opacity("stroke-opacity", a)}`;
    if (s.lineCap !== "butt") attrs += ` stroke-linecap="${s.lineCap}"`;
    if (s.dash.length) attrs += ` stroke-dasharray="${s.dash.map((d) => num(d * s.k)).join(" ")}"`;
    return attrs;
  }
  // the current path as one element: a lone full circle becomes <circle>
  function emit(attrs) {
    if (!attrs) return;
    if (circle && shapes === 1) out.push(`<circle cx="${num(circle.cx)}" cy="${num(circle.cy)}" r="${num(circle.r)}" ${attrs}/>`);
    else if (path.length) out.push(`<path d="${path.join("")}" ${attrs}/>`);
  }
  const ctx = {
    beginPath() { path = []; circle = null; shapes = 0; },
    moveTo(x, y) { path.push(`M${P(x, y)}`); shapes++; },
    lineTo(x, y) { path.push(`L${P(x, y)}`); },
    closePath() { path.push("Z"); },
    arc(x, y, r, a0, a1, ccw = false) {
      const cx = X(x), cy = Y(y), rr = r * s.k;
      if (Math.abs(a1 - a0) >= TAU) {
        circle = { cx, cy, r: rr }; shapes++;
        path.push(`M${num(cx + rr)} ${num(cy)}A${num(rr)} ${num(rr)} 0 1 1 ${num(cx - rr)} ${num(cy)}A${num(rr)} ${num(rr)} 0 1 1 ${num(cx + rr)} ${num(cy)}Z`);
        return;
      }
      const sx = cx + rr * Math.cos(a0), sy = cy + rr * Math.sin(a0), ex = cx + rr * Math.cos(a1), ey = cy + rr * Math.sin(a1);
      let sweep = ccw ? a0 - a1 : a1 - a0;
      sweep = ((sweep % TAU) + TAU) % TAU;
      path.push(`${path.length ? "L" : "M"}${num(sx)} ${num(sy)}A${num(rr)} ${num(rr)} 0 ${sweep > Math.PI ? 1 : 0} ${ccw ? 0 : 1} ${num(ex)} ${num(ey)}`);
      shapes++;
    },
    fill() { emit(fillAttrs()); },
    stroke() { emit(strokeAttrs()); },
    fillRect(x, y, w, h) {
      const attrs = fillAttrs();
      if (attrs) out.push(`<rect x="${num(X(x))}" y="${num(Y(y))}" width="${num(w * s.k)}" height="${num(h * s.k)}" ${attrs}/>`);
    },
    strokeRect(x, y, w, h) {
      const attrs = strokeAttrs();
      if (attrs) out.push(`<rect x="${num(X(x))}" y="${num(Y(y))}" width="${num(w * s.k)}" height="${num(h * s.k)}" ${attrs}/>`);
    },
    clearRect() {},
    fillText(text, x, y) {
      const attrs = fillAttrs();
      if (!attrs) return;
      const m = /^(?:(\d{3}|bold|normal)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(s.font.trim());
      const size = m ? Number(m[2]) * s.k : 10 * s.k, weight = m?.[1] && m[1] !== "normal" ? ` font-weight="${m[1]}"` : "", family = m ? m[3] : "sans-serif";
      const anchor = ANCHOR[s.textAlign] ?? "start";
      out.push(`<text x="${num(X(x))}" y="${num(Y(y))}" font-family="${esc(family)}" font-size="${num(size)}"${weight}${anchor === "start" ? "" : ` text-anchor="${anchor}"`} ${attrs}>${esc(text)}</text>`);
    },
    setLineDash(d) { s.dash = [...d]; },
    save() { stack.push({ ...s, dash: [...s.dash] }); },
    restore() { if (stack.length) s = stack.pop(); },
    translate(x, y) { s.tx += s.k * x; s.ty += s.k * y; },
    scale(k) { s.k *= k; },
    toString() {
      return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}">\n${out.join("\n")}\n</svg>\n`;
    },
  };
  for (const key of ["fillStyle", "strokeStyle", "lineWidth", "lineCap", "globalAlpha", "font", "textAlign", "textBaseline"]) {
    Object.defineProperty(ctx, key, { get: () => s[key], set: (v) => { s[key] = v; }, enumerable: true });
  }
  return ctx;
}
