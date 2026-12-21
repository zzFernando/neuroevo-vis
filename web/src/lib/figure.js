// An exported figure: a header with the run, the period and the generation; the joint
// map as drawn by paintMap; its legend; and the reading limits. paintFigure draws on any context with the subset of the Canvas 2D API of svgctx.js, so
// the SVG export (svgctx.js) and the PNG export (a canvas scaled by 3) share every coordinate.
// The layout does not measure text, which the SVG context cannot do: lines are wrapped by an
// estimate of the character width, and labels are placed at fixed positions.
import { fitColor, paintMap, viridis } from "./draw.js";
import { periodSpan } from "./period.js";
import { formatProvenanceLine } from "./provenance.js";

export const PANEL = 600, MARGIN = 16, WIDTH = PANEL + 2 * MARGIN;
const FONT = "Inter, sans-serif";

const lineChars = (size, width = PANEL) => Math.max(20, Math.floor(width / (0.56 * size)));

function wrap(text, size, width = PANEL) {
  const max = lineChars(size, width), lines = [];
  let line = "";
  // a word longer than a line, such as the file name of a run, is cut into pieces of a line
  const words = text.split(/\s+/).flatMap((w) => w.match(new RegExp(`.{1,${max}}`, "gu")) ?? []);
  for (const word of words) {
    if (line && line.length + 1 + word.length > max) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

// The run label, wrapped by the same rule as the details and cut after RUN_LINES lines, the last
// one ending with an ellipsis, so that a long title of a run opened from disk stays in the figure.
const RUN_LINES = 3;
function runLines(label) {
  const lines = wrap(label, 12);
  if (lines.length <= RUN_LINES) return lines;
  const kept = lines.slice(0, RUN_LINES), last = kept[RUN_LINES - 1];
  kept[RUN_LINES - 1] = `${last.length < lineChars(12) ? last : last.slice(0, -1)}…`;
  return kept;
}

const theme = (dark) => dark
  ? { fg: "#eef1f5", muted: "#8a919c", line: "rgba(255,255,255,.18)" }
  : { fg: "#14130f", muted: "#6f6b60", line: "#d8d4ca" };

// What the figure says, from the view: o holds the drawing options of the map; runLabel names the run.
export function figureLayout({ D, o, t, runLabel }) {
  const lastGen = D.T - 1, [first, last] = periodSpan(lastGen, o.win);
  const span = o.win === "all" ? t.windowHelp.all(lastGen) : t.windowHelp.span(first, last);
  const parts = [`${t.window}: ${t.windows[o.win]} (${span})`, t.generation(o.gen)];
  parts.push(`${t.color}: ${t.colors[o.color]}`, `${t.markers}: ${t.markersOpt[o.markers]}`);
  if (o.markers === "hex" && o.flow) parts.push(t.flow);
  const details = wrap(parts.join(" · "), 12);
  if (o.sel) details.push(t.exp.selected(t.sel.individual(o.sel.i, o.sel.g)));
  const ancestryOn = !!(o.ancestry && o.sel && D.parent);
  if (ancestryOn) parts.push(t.ancestry);
  const flowNote = o.markers === "hex" && o.flow ? wrap(t.legendFlow, 11) : [];
  const provLine = formatProvenanceLine(D, t);
  const provNote = provLine ? wrap(provLine, 11) : [];
  const ancestryNote = ancestryOn ? wrap(t.legendAncestry, 11) : [];
  const notes = [...flowNote, ...ancestryNote, ...wrap(t.exp.limits, 11), ...provNote], run = runLines(runLabel);
  const detailsTop = MARGIN + 48 + 16 * (run.length - 1);
  const header = detailsTop - 14 + 16 * details.length;
  const panelTop = header + 10, legendTop = panelTop + PANEL + 16;
  const notesTop = legendTop + 30 + 8;
  return { run, details, detailsTop, notes, panelTop, legendTop, notesTop, width: WIDTH, height: notesTop + 14 * notes.length + MARGIN - 4 };
}

function ramp(ctx, x, y, w, h, color, n = 60) {
  for (let q = 0; q < n; q++) { ctx.fillStyle = color((q + 0.5) / n); ctx.fillRect(x + (q * w) / n, y, w / n + 0.3, h); }
}

export function paintFigure(ctx, spec) {
  const { D, o, t } = spec, L = figureLayout(spec), c = theme(o.dark);
  ctx.fillStyle = o.bg; ctx.fillRect(0, 0, L.width, L.height);
  ctx.textAlign = "left";
  ctx.fillStyle = c.fg; ctx.font = `600 16px ${FONT}`; ctx.fillText(t.map, MARGIN, MARGIN + 14);
  ctx.font = `500 12px ${FONT}`; L.run.forEach((line, q) => ctx.fillText(line, MARGIN, MARGIN + 32 + 16 * q));
  ctx.fillStyle = c.muted; ctx.font = `12px ${FONT}`;
  L.details.forEach((line, q) => ctx.fillText(line, MARGIN, L.detailsTop + 16 * q));

  ctx.save(); ctx.translate(MARGIN, L.panelTop);
  paintMap(ctx, PANEL, PANEL, D, o);
  ctx.restore();
  ctx.strokeStyle = c.line; ctx.lineWidth = 1; ctx.setLineDash([]);
  ctx.strokeRect(MARGIN, L.panelTop, PANEL, PANEL);

  const y = L.legendTop;
  ctx.font = `11px ${FONT}`;
  if (o.color === "fit") {
    ramp(ctx, MARGIN, y, PANEL * 0.7, 10, (x) => fitColor(x * 0.69), 42);
    ramp(ctx, MARGIN + PANEL * 0.7, y, PANEL * 0.3, 10, (x) => fitColor(0.71 + x * 0.29), 18);
  } else {
    ramp(ctx, MARGIN, y, PANEL, 10, viridis);
    // the generation shown
    const gx = MARGIN + (PANEL * o.gen) / Math.max(1, D.T - 1);
    ctx.strokeStyle = c.fg; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(gx, y - 3); ctx.lineTo(gx, y + 13); ctx.stroke();
  }
  ctx.fillStyle = c.muted; ctx.textAlign = "left";
  ctx.fillText(o.color === "fit" ? t.legendFitRed : t.generation(0), MARGIN, y + 24);
  ctx.textAlign = "right";
  ctx.fillText(o.color === "fit" ? t.legendFitGreen : t.generation(D.T - 1), MARGIN + PANEL, y + 24);
  ctx.textAlign = "left"; ctx.fillStyle = c.muted;
  L.notes.forEach((line, q) => ctx.fillText(line, MARGIN, L.notesTop + 10 + 14 * q));
  return L;
}
