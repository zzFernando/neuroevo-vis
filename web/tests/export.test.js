import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bounds, mapper, paintMap, viridis } from "../src/lib/draw.js";
import { figureName, runStem } from "../src/lib/export.js";
import { figureLayout, paintFigure } from "../src/lib/figure.js";
import { T } from "../src/lib/i18n.js";
import { periodSpan } from "../src/lib/period.js";
import { svgColor, svgContext } from "../src/lib/svgctx.js";

const fixture = JSON.parse(readFileSync(new URL("../../tests/fixtures/run_v1_1.json", import.meta.url)));
const t = T.en;

// The fixture with a 3 x 3 grid in which every period has one stable, one eligible and one
// supported cell, so that the period table counts them from the tiers.
function richRun() {
  const D = structuredClone(fixture);
  D.grid = 3;
  const b = bounds(D.z), cx = (b.x1 - b.x0) / 3, cy = (b.y1 - b.y0) / 3;
  D.xc = [0, 1, 2].map((i) => b.x0 + (i + 0.5) * cx);
  D.yc = [0, 1, 2].map((i) => b.y0 + (i + 0.5) * cy);
  const W = {
    count: [12, 11, 0, 3, 0, 0, 0, 0, 2],
    n_trans: [6, 5, 0, 2, 0, 0, 0, 0, 1],
    u: [0.5, -0.25, null, 0.1, null, null, null, null, 0],
    v: [0.25, 0.125, null, 0, null, null, null, null, 0],
    disp: [0.1, 0.4, null, 0.2, null, null, null, null, null],
    tier: [3, 2, 0, 1, 0, 0, 0, 0, 1],
  };
  for (const p of ["all", "early", "middle", "late"]) D.windows[p] = structuredClone(W);
  delete D.summary.by_window;
  return D;
}

const elements = (svg, name) => svg.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
const attr = (el, name) => el.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const parseCsv = (text) => text.trimEnd().split("\r\n").map((line) => line.split(","));

test("the SVG context splits rgba colours and drops transparent fills", () => {
  assert.deepEqual(svgColor("rgba(42,157,143,0.25)"), { color: "rgb(42,157,143)", alpha: 0.25 });
  assert.deepEqual(svgColor("#14130f"), { color: "#14130f", alpha: 1 });
  const ctx = svgContext(10, 10);
  ctx.fillStyle = "transparent"; ctx.fillRect(0, 0, 5, 5);
  ctx.fillStyle = "rgba(1,2,3,.5)"; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(2, 3, 1, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(4, 4); ctx.font = "600 12px Inter, sans-serif"; ctx.fillStyle = "#000"; ctx.globalAlpha = 1; ctx.fillText("a<b", 1, 1); ctx.restore();
  const svg = String(ctx);
  assert.equal(elements(svg, "rect").length, 0);
  const [circle] = elements(svg, "circle");
  assert.equal(attr(circle, "cx"), "2"); assert.equal(attr(circle, "r"), "1");
  assert.equal(attr(circle, "fill"), "rgb(1,2,3)"); assert.equal(attr(circle, "fill-opacity"), "0.25");
  const [text] = elements(svg, "text");
  assert.equal(attr(text, "x"), "5"); assert.equal(attr(text, "font-weight"), "600");
  assert.match(svg, />a&lt;b<\/text>/);
});

test("the SVG of the joint map has one marker per individual, the outlines of the generation and the selection", () => {
  const D = fixture, gen = 2, o = { gen, color: "gen", win: "all", markers: "hex", flow: false, dark: false, bg: "#fbfaf7", sel: { g: 1, i: 0 } };
  const ctx = svgContext(600, 600);
  paintMap(ctx, 600, 600, D, o);
  const circles = elements(String(ctx), "circle");
  const filled = circles.filter((c) => attr(c, "fill") !== "none"), outlines = circles.filter((c) => attr(c, "fill") === "none");
  // T x N markers, plus the dot of the selection and its contrasting halo
  assert.equal(filled.length, D.T * D.N + 2);
  // N outlines of the generation shown, plus the selection ring and its halo
  assert.equal(outlines.length, D.N + 2);
  const m = mapper(600, 600, bounds(D.hex), 18);
  for (let k = 0; k < D.T; k++) for (let i = 0; i < D.N; i++) {
    const c = filled[k * D.N + i];
    assert.equal(Number(attr(c, "cx")), Math.round(m.X(D.hex[2 * (k * D.N + i)]) * 100) / 100);
    assert.equal(Number(attr(c, "cy")), Math.round(m.Y(D.hex[2 * (k * D.N + i) + 1]) * 100) / 100);
    assert.equal(attr(c, "fill"), viridis(k / (D.T - 1)));
    assert.equal(attr(c, "fill-opacity"), k === gen ? undefined : "0.5");
  }
});

test("the figure names the run, the period, the generation and the legend, and its layout fits the text", () => {
  const D = richRun();
  for (const lang of ["en", "pt"]) {
    const tl = T[lang];
    {
      const o = { gen: 3, color: "fit", win: "middle", markers: "hex", flow: true, dark: true, bg: "#0c1016", sel: { g: 3, i: 1 } };
      const spec = { D, o, t: tl, runLabel: "A <run> & co (x_1)" };
      const layout = figureLayout(spec), ctx = svgContext(layout.width, layout.height);
      paintFigure(ctx, spec);
      const svg = String(ctx);
      assert.match(svg, new RegExp(`width="${layout.width}" height="${layout.height}"`));
      const texts = elements(svg, "text").length;
      assert.ok(texts >= 6, `${lang}: ${texts} texts`);
      assert.ok(svg.includes("A &lt;run&gt; &amp; co (x_1)"));
      assert.ok(svg.includes(tl.windows.middle) && svg.includes(tl.windowHelp.span(...periodSpan(D.T - 1, "middle"))));
      assert.ok(svg.includes(tl.generation(3)));
      assert.ok(svg.includes(tl.sel.individual(1, 3)));
      assert.ok(svg.includes(tl.legendFitTop));
      assert.ok(layout.notes.length >= 2);
      assert.ok(layout.height > layout.notesTop);
    }
  }
});

test("the transitions of each period are the thirds of the run", () => {
  // the thirds of the 79 transitions of a published run
  assert.deepEqual(["all", "early", "middle", "late"].map((p) => periodSpan(79, p)), [[1, 79], [1, 27], [28, 53], [54, 79]]);
});

test("file names identify the run, the period and, for figures, the generation", () => {
  assert.equal(runStem({ task: "moons", algo: "ga-low", seed: 42 }, null), "moons_ga-low_42");
  assert.equal(runStem(fixture, { name: "other.json" }), "synthetic_ga_0");
  assert.equal(runStem({}, { name: "my run (2).json" }), "my_run_2_");
  assert.equal(figureName("moons_ga_42", "late", 79, "svg"), "moons_ga_42_late_g79_map.svg");
});

test("a long run label is wrapped within the figure width and cut after three lines", () => {
  const D = richRun(), o = { gen: 3, color: "fit", win: "middle", markers: "hex", flow: true, dark: false, bg: "#fbfaf7", sel: null };
  const short = figureLayout({ D, o, t, runLabel: "Moons · SimpleGA · seed 42" });
  // a short label keeps the layout of one line
  assert.deepEqual(short.run, ["Moons · SimpleGA · seed 42"]);
  assert.equal(short.detailsTop, 16 + 48);
  assert.equal(short.panelTop, 16 + 34 + 16 * short.details.length + 10);
  const max = Math.floor(600 / (0.56 * 12));
  const cases = [
    ["Two lines", `${"A recorded run of a long and descriptive title ".repeat(2)}(x_1)`, 2, false],
    ["Many lines", `${"Neuroevolution of a small network on a synthetic task ".repeat(8)}(local_run)`, 3, true],
    ["One long word", `Title (${"run_".repeat(60)})`, 3, true],
  ];
  for (const [name, runLabel, n, cut] of cases) {
    {
      const spec = { D, o, t, runLabel }, layout = figureLayout(spec), ctx = svgContext(layout.width, layout.height);
      paintFigure(ctx, spec);
      assert.equal(layout.run.length, n, name);
      assert.ok(layout.run.every((line) => line.length <= max), name);
      assert.equal(layout.run.at(-1).endsWith("…"), cut, name);
      assert.equal(layout.detailsTop, short.detailsTop + 16 * (n - 1), name);
      assert.equal(layout.panelTop, figureLayout({ ...spec, runLabel: "Short" }).panelTop + 16 * (n - 1), name);
      const svg = String(ctx);
      for (const line of layout.run) assert.ok(svg.includes(`>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</text>`), name);
    }
  }
});

test("chevrons follow a line in its order, at a regular arc length", async () => {
  const { chevronMarks } = await import("../src/lib/draw.js");
  const m = { X: (x) => x, Y: (y) => y };
  const line = [[0, 0, 1], [60, 0, 1], [60, 60, 1]];
  const marks = chevronMarks(line, m, 40);
  assert.deepEqual(marks.map((k) => [k.x, k.y]), [[20, 0], [60, 0], [60, 40]]);
  assert.deepEqual([marks[0].ux, marks[0].uy], [1, 0]);
  assert.deepEqual([marks[2].ux, marks[2].uy], [0, 1]);
  assert.deepEqual(chevronMarks(line.slice().reverse(), m, 40)[0].uy, -1);
});

test("the exported figure carries chevrons and the direction legend", () => {
  const o = { gen: 0, color: "gen", win: "all", markers: "hex", flow: true, dark: false, bg: "#fff", sel: null };
  const spec = { D: fixture, o, t, runLabel: "run" }, layout = figureLayout(spec), ctx = svgContext(layout.width, layout.height);
  paintFigure(ctx, spec);
  assert.ok(String(ctx).includes(t.legendFlow.split(":")[0]));
  assert.ok(layout.notes.join(" ").includes("Chevrons"));
  const off = figureLayout({ ...spec, o: { ...o, flow: false } });
  assert.ok(!off.notes.join(" ").includes("Chevrons"));
});

test("flow highlights move forward along a pixel line", async () => {
  const { pixelLine, pointAt, paintFlow } = await import("../src/lib/flow.js");
  const m = { X: (x) => x, Y: (y) => y };
  const L = pixelLine([[0, 0, 1], [100, 0, 1], [100, 100, 1]], m);
  assert.equal(L.len, 200);
  assert.deepEqual(pointAt(L, 150).slice(0, 2), [100, 50]);
  assert.equal(pixelLine([[0, 0, 1], [10, 0, 1]], m), null);
  const calls = [];
  const ctx = { createLinearGradient: () => ({ addColorStop() {} }), beginPath() {}, moveTo: (x, y) => calls.push([x, y]), lineTo() {}, stroke() {} };
  paintFlow(ctx, [L], 0, false);
  const later = [];
  ctx.moveTo = (x, y) => later.push([x, y]);
  paintFlow(ctx, [L], 1000, false);
  assert.ok(calls.length > 0 && later.length > 0);
  assert.deepEqual(calls[0], [100, 4]);   // highlight at d = 120, tail from d = 104
  assert.deepEqual(later[0], [6, 0]);     // after 1 s it is at d = 22, 22 px further along the line
  assert.deepEqual(later[1], [100, 26]);  // and the one ahead has left the corner
});

test("the ancestry line is drawn and noted in the figure only when on, selected and recorded", () => {
  const D = structuredClone(fixture), N = D.N, g = D.T - 1;
  D.parent = Array.from({ length: D.T * N }, (_, k) => (k < N ? -1 : k % N));
  const base = { gen: g, color: "gen", win: "all", markers: "hex", flow: false, dark: false, bg: "#fbfaf7", sel: { g, i: 1 } };
  const render = (o, run = D) => { const ctx = svgContext(600, 600); paintMap(ctx, 600, 600, run, o); return String(ctx); };
  const off = render(base), on = render({ ...base, ancestry: true });
  assert.notEqual(on, off);
  assert.equal(render({ ...base, ancestry: true, sel: null }), render({ ...base, sel: null }));
  const bare = structuredClone(fixture); delete bare.parent;
  assert.equal(render({ ...base, ancestry: true }, bare), render(base, bare));
  const spec = (o, run = D) => ({ D: run, o, t, runLabel: "run" });
  assert.ok(figureLayout(spec({ ...base, ancestry: true })).notes.join(" ").includes("recorded ancestry"));
  assert.ok(!figureLayout(spec(base)).notes.join(" ").includes("recorded ancestry"));
});
