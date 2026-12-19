import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cellValues } from "../src/lib/cellpin.js";
import { bounds, mapper, paintField, paintMap, viridis } from "../src/lib/draw.js";
import { cellsCsv, cellsName, figureName, periodsCsv, periodsName, runStem } from "../src/lib/export.js";
import { figureLayout, paintFigure } from "../src/lib/figure.js";
import { T } from "../src/lib/i18n.js";
import { periodCounts, periodSpan } from "../src/lib/periodcounts.js";
import { svgColor, svgContext } from "../src/lib/svgctx.js";

const fixture = JSON.parse(readFileSync(new URL("../../tests/fixtures/run_v1_1.json", import.meta.url)));
const t = T.en;

// The fixture with a 3 x 3 grid in which the period "all" has one stable, one eligible and one
// supported cell, an empty cell and a cell without a direction, so that every branch is drawn.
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
  // T x N markers, plus the dot of the selection
  assert.equal(filled.length, D.T * D.N + 1);
  // N outlines of the generation shown, plus the selection ring
  assert.equal(outlines.length, D.N + 1);
  const m = mapper(600, 600, bounds(D.hex), 18);
  for (let k = 0; k < D.T; k++) for (let i = 0; i < D.N; i++) {
    const c = filled[k * D.N + i];
    assert.equal(Number(attr(c, "cx")), Math.round(m.X(D.hex[2 * (k * D.N + i)]) * 100) / 100);
    assert.equal(Number(attr(c, "cy")), Math.round(m.Y(D.hex[2 * (k * D.N + i) + 1]) * 100) / 100);
    assert.equal(attr(c, "fill"), viridis(k / (D.T - 1)));
    assert.equal(attr(c, "fill-opacity"), k === gen ? undefined : "0.5");
  }
});

test("the SVG of the field has one shaded rectangle per cell with data and one arrow per eligible cell", () => {
  const D = richRun(), W = D.windows.all;
  for (const shade of ["occ", "disp"]) {
    const ctx = svgContext(600, 600);
    const drawn = paintField(ctx, 600, 600, D, { gen: 0, win: "all", shade, dark: false, bg: "#fbfaf7", sel: null, pin: { ix: 2, iy: 0 }, arrowMaximum: Math.hypot(0.5, 0.25) });
    const svg = String(ctx), rects = elements(svg, "rect").slice(1);  // the first is the background
    const shaded = rects.filter((r) => attr(r, "fill") && attr(r, "fill") !== "none");
    const withData = W.count.filter((c) => c > 0).length, withDirection = W.count.filter((c, k) => c > 0 && W.disp[k] != null).length;
    assert.equal(shaded.length, shade === "occ" ? withData : withDirection, shade);
    // the pinned cell: one dashed outline
    assert.equal(rects.filter((r) => attr(r, "stroke-dasharray")).length, 1);
    const heads = elements(svg, "path").filter((p) => attr(p, "fill") !== "none");
    assert.equal(heads.length, W.tier.filter((tier) => tier >= 2).length);
    // the longest eligible arrow has the reference length
    assert.ok(Math.abs(drawn.referenceLength - 0.95 * drawn.cw * drawn.m.s) < 1e-9);
  }
});

test("the figure names the run, the period, the generation and the legend, and its layout fits the text", () => {
  const D = richRun();
  for (const lang of ["en", "pt"]) {
    const tl = T[lang];
    for (const kind of ["map", "field"]) {
      const o = { gen: 3, color: "fit", win: "middle", markers: "hex", flow: true, shade: "occ", dark: true, bg: "#0c1016", sel: { g: 3, i: 1 }, pin: { ix: 0, iy: 0 }, arrowMaximum: 0.6, commonArrowScale: false };
      const spec = { kind, D, o, t: tl, runLabel: "A <run> & co (x_1)" };
      const layout = figureLayout(spec), ctx = svgContext(layout.width, layout.height);
      paintFigure(ctx, spec);
      const svg = String(ctx);
      assert.match(svg, new RegExp(`width="${layout.width}" height="${layout.height}"`));
      const texts = elements(svg, "text").length;
      assert.ok(texts >= 6, `${lang} ${kind}: ${texts} texts`);
      assert.ok(svg.includes("A &lt;run&gt; &amp; co (x_1)"));
      assert.ok(svg.includes(tl.windows.middle) && svg.includes(tl.windowHelp.span(...periodSpan(D.T - 1, "middle"))));
      assert.ok(svg.includes(tl.generation(3)));
      assert.ok(svg.includes(tl.sel.individual(1, 3)));
      assert.ok(svg.includes(kind === "map" ? tl.legendFitGreen : tl.tier3));
      if (kind === "field") assert.ok(svg.includes(tl.pin.title(0, 0)));
      assert.ok(layout.notes.length >= 2);
      assert.ok(layout.height > layout.notesTop);
    }
  }
});

test("the cell CSV has one row per cell with data in the period, with the values of the run", () => {
  const D = richRun(), W = D.windows.all, h = t.exp.cells;
  const rows = parseCsv(cellsCsv(D, "all", h));
  assert.deepEqual(rows[0], h.columns);
  const cells = W.count.map((c, k) => [c, k]).filter(([c]) => c > 0).map(([, k]) => k);
  assert.equal(rows.length - 1, cells.length);
  cells.forEach((k, r) => {
    const row = rows[r + 1], ix = k % D.grid, iy = Math.floor(k / D.grid), c = cellValues(W, k);
    assert.deepEqual(row.slice(0, 2).map(Number), [ix + 1, iy + 1]);
    assert.ok(Math.abs(Number(row[2]) - D.xc[ix]) < 1e-6 && Math.abs(Number(row[3]) - D.yc[iy]) < 1e-6);
    assert.equal(Number(row[4]), W.count[k]);
    assert.equal(Number(row[5]), W.n_trans[k]);
    assert.equal(Number(row[6]), W.u[k]);
    assert.equal(Number(row[7]), W.v[k]);
    assert.ok(Math.abs(Number(row[8]) - c.mean) < 1e-6);
    assert.equal(row[9], W.disp[k] == null ? "" : String(W.disp[k]));
    assert.equal(Number(row[10]), W.tier[k]);
    assert.equal(row[11].replace(/"/g, ""), h.tiers[W.tier[k]].split(",")[0]);
  });
  // a label with a comma is quoted
  assert.match(cellsCsv(D, "all", h), /"supported, not eligible"/);
});

test("the period CSV gives the transitions and the cell counts of each period", () => {
  for (const D of [fixture, richRun()]) {
    const rows = parseCsv(periodsCsv(D, { columns: t.exp.periods.columns, names: t.windows }));
    assert.deepEqual(rows[0], t.exp.periods.columns);
    assert.deepEqual(rows.slice(1).map((r) => r[0]), ["all", "early", "middle", "late"]);
    for (const row of rows.slice(1)) {
      const [first, last] = periodSpan(D.T - 1, row[0]), c = periodCounts(D, row[0]);
      assert.equal(row[1], t.windows[row[0]]);
      assert.deepEqual(row.slice(2).map(Number), [first, last, first - 1, last, c.supported_cells, c.eligible_cells, c.stable_cells]);
    }
  }
  // the thirds of the 79 transitions of a published run
  assert.deepEqual(["all", "early", "middle", "late"].map((p) => periodSpan(79, p)), [[1, 79], [1, 27], [28, 53], [54, 79]]);
});

test("file names identify the run, the period and, for figures, the generation", () => {
  assert.equal(runStem({ task: "moons", algo: "ga-low", seed: 42 }, null), "moons_ga-low_42");
  assert.equal(runStem(fixture, { name: "other.json" }), "synthetic_ga_0");
  assert.equal(runStem({}, { name: "my run (2).json" }), "my_run_2_");
  assert.equal(figureName("moons_ga_42", "late", 79, "field", "svg"), "moons_ga_42_late_g79_field.svg");
  assert.equal(cellsName("moons_ga_42", "early"), "moons_ga_42_early_cells.csv");
  assert.equal(periodsName("moons_ga_42"), "moons_ga_42_periods.csv");
});

test("a long run label is wrapped within the figure width and cut after three lines", () => {
  const D = richRun(), o = { gen: 3, color: "fit", win: "middle", markers: "hex", flow: true, shade: "occ", dark: false, bg: "#fbfaf7", sel: null, pin: null, arrowMaximum: 0.6, commonArrowScale: false };
  const short = figureLayout({ kind: "map", D, o, t, runLabel: "Moons · SimpleGA · seed 42" });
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
    for (const kind of ["map", "field"]) {
      const spec = { kind, D, o, t, runLabel }, layout = figureLayout(spec), ctx = svgContext(layout.width, layout.height);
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
