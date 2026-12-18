<script>
  // Joint map card: canvas, colour legend and the keyboard path to a selection.
  // App.svelte draws the canvas and handles the clicks and picks.
  import { viridis, fitColor } from "./draw.js";

  let { t, D, gen, color, lastGen, mapEl = $bindable(), pickNo = $bindable(), onmapclick, onpickindex, onpickextreme } = $props();

  const stops = (f, n = 8) => Array.from({ length: n }, (_, i) => f(i / (n - 1))).join(",");
</script>

<!-- below lg the subtitle follows the canvas, so the whole map fits above the generation bar -->
<section class="card p-4 max-lg:flex max-lg:flex-col">
  <h2 class="font-semibold max-lg:mb-2">{t.map}</h2>
  <p class="text-sm muted mb-3 max-lg:order-1 max-lg:mb-0 max-lg:mt-2">{t.mapSub}</p>
  <canvas bind:this={mapEl} class="w-full aspect-square rounded-xl cursor-crosshair" style="background:var(--canvas);border:1px solid var(--line)" onclick={onmapclick}></canvas>
  <div class="mt-3 text-xs muted max-lg:order-2">
    {#if color === "gen"}
      <div class="flex items-center gap-2"><span>{t.generation(0)}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => viridis(x))})"></span><span>{t.generation(lastGen)}</span></div>
    {:else}
      <div class="flex items-center gap-2"><span>{t.legendFitRed}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => fitColor(x * 0.69), 6)},{stops((x) => fitColor(0.71 + x * 0.29), 4)})"></span><span>{t.legendFitGreen}</span></div>
    {/if}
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
