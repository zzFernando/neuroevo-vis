<script>
  // Joint map card: canvas, colour legend and the keyboard path to a selection.
  // App.svelte draws the canvas and handles the clicks and picks.
  import { viridis, fitColor } from "./draw.js";

  let { t, D, gen, color, lastGen, mapEl = $bindable(), pickNo = $bindable(), onmapclick, onpickindex, onpickextreme } = $props();

  const stops = (f, n = 8) => Array.from({ length: n }, (_, i) => f(i / (n - 1))).join(",");
  const subId = $props.id();
  // below lg the subtitle is collapsed behind an info button on the legend row
  let info = $state(false);
</script>

<!-- Below lg the canvas comes first, so the whole map fits above the generation bar; the heading is
     kept for screen readers only, since the panel switch above names the map. -->
<section class="card p-4 max-lg:flex max-lg:flex-col">
  <h2 class="font-semibold max-lg:sr-only">{t.map}</h2>
  <p id={subId} class="text-sm muted mb-3 max-lg:order-2 max-lg:mb-0 max-lg:mt-1 {info ? '' : 'max-lg:hidden'}">{t.mapSub}</p>
  <canvas bind:this={mapEl} class="view-canvas w-full aspect-square rounded-xl cursor-crosshair" style="background:var(--canvas);border:1px solid var(--line)" onclick={onmapclick}></canvas>
  <div class="mt-3 max-lg:mt-1 text-xs muted max-lg:order-1 flex items-center gap-2">
    {#if color === "gen"}
      <div class="flex flex-1 items-center gap-2"><span>{t.generation(0)}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => viridis(x))})"></span><span>{t.generation(lastGen)}</span></div>
    {:else}
      <div class="flex flex-1 items-center gap-2"><span>{t.legendFitRed}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => fitColor(x * 0.69), 6)},{stops((x) => fitColor(0.71 + x * 0.29), 4)})"></span><span>{t.legendFitGreen}</span></div>
    {/if}
    <button type="button" class="lg:hidden h-11 w-11 -mr-2 shrink-0 grid place-items-center rounded-full text-base" style="color:{info ? 'var(--accent)' : 'var(--muted)'}"
      aria-expanded={info} aria-controls={subId} aria-label={t.mapInfo} onclick={() => (info = !info)}>ⓘ</button>
  </div>
  <form class="mt-3 flex flex-wrap items-center gap-2 text-sm max-lg:order-3" onsubmit={onpickindex}>
    <label class="inline-flex items-center gap-2">{t.pickLabel}
      <input type="number" min="1" max={D ? D.N : 50} step="1" bind:value={pickNo} aria-describedby="pick-hint"
        class="w-16 rounded-lg px-2 py-1 tabular-nums" style="background:var(--canvas);border:1px solid var(--line);color:var(--fg)" />
    </label>
    <button type="submit" class="card px-3 py-1">{t.pickGo}</button>
    <span id="pick-hint" class="text-xs muted">{t.pickHint(gen, D ? D.N : 50)}</span>
    <span class="flex gap-2 sm:ml-auto">
      <button type="button" class="card px-3 py-1" onclick={() => onpickextreme(true)}>{t.sel.best}</button>
      <button type="button" class="card px-3 py-1" onclick={() => onpickextreme(false)}>{t.sel.worst}</button>
    </span>
  </form>
</section>
