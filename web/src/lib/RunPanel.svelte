<script>
  import { untrack } from "svelte";
  import { compactRendering } from "./device.js";
  import { curveAxisName } from "./curveaxis.js";
  import { drawMap, drawCurve } from "./draw.js";
  import { startFlow } from "./flow.js";
  import MapCard from "./MapCard.svelte";
  import PlayerCard from "./PlayerCard.svelte";

  let {
    t, D, gen, lastGen, runLabel, status, color, win, markers, flow, ancestry = false, dark, bg, sel = null,
    comparison = false, disabled = !D, onretry, onseek, onpick, onpickindex, onpickextreme,
    speed = $bindable(), pickNo = $bindable(1), between,
  } = $props();

  let mapEl = $state(), flowEl = $state(), curveEl = $state();
  let mapGeo, curveGeo, flowController;

  export function mapSection() { return mapEl?.closest("section"); }

  export function scrollToMap() {
    if (mapEl) scrollTo({ top: scrollY + mapEl.getBoundingClientRect().top - 8, behavior: "instant" });
  }

  // each canvas is redrawn only when one of its own inputs changes
  function renderMap() {
    const run = D, canvas = mapEl;
    const options = { gen, color, win, markers, flow, ancestry, dark, bg, sel };
    if (run && canvas?.clientWidth) mapGeo = untrack(() => drawMap(canvas, run, options));
    flowController?.update();
  }
  // animated flow on its own canvas, above the map; the map is not redrawn per frame
  $effect(() => {
    if (!mapEl || !flowEl) return;
    const ctl = untrack(() => startFlow(flowEl, mapEl, () => ({ D, geo: mapGeo, win, dark, on: flow && markers === "hex" })));
    flowController = ctl;
    return () => { ctl.stop(); flowController = null; };
  });
  function renderCurve() { if (D && curveEl) curveGeo = drawCurve(curveEl, D, { gen, axisName: curveAxisName(D, t), line: dark ? "rgba(255,255,255,.1)" : "#d8d4ca", muted: dark ? "#8a919c" : "#6f6b60", fg: dark ? "#eef1f5" : "#14130f" }); }
  $effect(renderMap);
  $effect(renderCurve);
  $effect(() => {
    if (!mapEl || !curveEl) return;
    const draw = new Map([[mapEl, renderMap], [curveEl, renderCurve]]);
    const ro = new ResizeObserver((es) => es.forEach((e) => draw.get(e.target)?.()));
    draw.forEach((_, el) => ro.observe(el));
    compactRendering.addEventListener("change", renderMap);
    return () => {
      compactRendering.removeEventListener("change", renderMap);
      ro.disconnect();
    };
  });

  // Touch prefers the highlighted generation. For a mouse, it only breaks ties.
  function onMapClick(e) {
    if (!onpick || !mapGeo || !D) return;
    const coarse = e.pointerType === "touch" || (!e.pointerType && matchMedia("(pointer: coarse)").matches);
    const r = mapEl.getBoundingClientRect();
    const px = e.clientX - r.left - mapEl.clientLeft;
    const py = e.clientY - r.top - mapEl.clientTop;
    const { m, P } = mapGeo, N = D.N;
    const radiusSquared = coarse ? 26 ** 2 : 16 ** 2, tieTolerance = 1e-6;
    let best = null, bestDistance = radiusSquared, highlighted = null, highlightedDistance = radiusSquared;
    for (let k = 0; k < D.T; k++) for (let i = 0; i < N; i++) {
      const dx = m.X(P[(k * N + i) * 2]) - px, dy = m.Y(P[(k * N + i) * 2 + 1]) - py;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) { bestDistance = distance; best = { g: k, i }; }
      if (k === gen && distance < highlightedDistance) {
        highlightedDistance = distance;
        highlighted = { g: k, i };
      }
    }
    if (highlighted && (coarse || highlightedDistance - bestDistance <= tieTolerance)) best = highlighted;
    if (best) onpick(best.g, best.i, mapSection());
  }
  export function keepSelectionInView(s, top) {
    if (!mapEl?.clientWidth || !mapGeo || !D || !s) return;
    const map = mapEl.getBoundingClientRect(), pad = 8;
    let by = 0;
    if (map.height <= top - 2 * pad) by = shiftIntoView(map, top, pad);
    else {
      const { m, P } = mapGeo, k = s.g * D.N + s.i, y = map.top + m.Y(P[2 * k + 1]), margin = 48;
      if (y < pad + margin || y > top - pad - margin) by = y - top / 2;
    }
    if (by) scrollBy({ top: by, behavior: "instant" });
  }
  // the scroll that brings a box between pad and the top of the sheet, less pad
  function shiftIntoView(box, top, pad) {
    if (box.top < pad) return box.top - pad;
    if (box.bottom > top - pad) return box.bottom - (top - pad);
    return 0;
  }
  function seekCurve(e) {
    if (disabled || !D) return;
    const r = curveEl.getBoundingClientRect(), padL = curveGeo?.padL ?? 40, padR = curveGeo?.padR ?? 12;
    const f = (e.clientX - r.left - padL) / (r.width - padL - padR);
    onseek(Math.max(0, Math.min(D.T - 1, Math.round(f * (D.T - 1)))));
  }
</script>

<div class={comparison ? "relative [&>section]:h-full" : "relative"}>
  <div class="absolute inset-0 z-10 grid content-center justify-items-center gap-2 rounded-2xl text-sm
    {status === 'ok' ? 'pointer-events-none' : ''}"
    style:background={status === "ok" ? null : "color-mix(in srgb,var(--bg) 70%,transparent)"}>
    <div role="status" aria-live="polite" class={status === "ok" ? "sr-only" : "muted"}>{status === "error" ? t.error : status === "ok" ? t.loaded : t.loading}</div>
    {#if status === "error"}
      <button type="button" class="card px-4 min-h-11" onclick={onretry}>{t.retry}</button>
    {/if}
  </div>
  {#snippet map()}
    <MapCard {t} {D} {gen} {color} flowShown={flow && markers === "hex"} {lastGen} {runLabel} {sel} pick={!!onpick}
      bind:mapEl bind:flowEl bind:pickNo onmapclick={onMapClick} {onpickindex} {onpickextreme} />
  {/snippet}
  {#if comparison}
    {@render map()}
  {:else}
    <div class="view contents">{@render map()}</div>
  {/if}
</div>

{@render between?.()}
<PlayerCard {t} {D} {gen} bind:speed bind:curveEl {disabled} hideCurve={!D} onseek={seekCurve} />
