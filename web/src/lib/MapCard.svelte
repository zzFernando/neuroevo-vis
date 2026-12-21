<script>
  // Joint map card: canvas, colour legend and the keyboard path to a selection.
  // App.svelte draws the canvas and handles the clicks and picks.
  import { viridis, fitColor } from "./draw.js";
  import { mapText } from "./canvasText.js";

  let { t, D, gen, color, flowShown = false, lastGen, runLabel = "", sel = null, pick = true, mapEl = $bindable(), flowEl = $bindable(), pickNo = $bindable(), onmapclick, onpickindex, onpickextreme } = $props();

  const stops = (f, n = 8) => Array.from({ length: n }, (_, i) => f(i / (n - 1))).join(",");
  const subId = $props.id();
  // the subtitle is collapsed behind an info button: on the legend row below lg, on the title row from lg up
  let info = $state(false);

  function openReadingGuide(event) {
    const guide = document.querySelector(event.currentTarget.hash);
    // The URL fragment stores the run and its view.
    event.preventDefault();
    guide.open = true;
    guide.querySelector("summary").focus({ preventScroll: true });
    guide.scrollIntoView({ block: "start" });
  }
</script>

<!-- Below lg the heading is kept for screen readers only. -->
<section tabindex="-1" aria-labelledby={subId + "-title"} class="card p-4 max-lg:flex max-lg:flex-col lg:px-3 lg:pt-2 lg:pb-3">
  <div class="flex items-center gap-1 lg:mb-1">
    <h2 id={subId + "-title"} class="font-semibold max-lg:sr-only">{t.map}</h2>
    <button type="button" class="max-lg:hidden h-7 w-7 shrink-0 grid place-items-center rounded-full text-sm" style="color:{info ? 'var(--accent)' : 'var(--muted)'}"
      aria-expanded={info} aria-controls={subId} aria-label={t.mapInfo} onclick={() => (info = !info)}>ⓘ</button>
  </div>
  <p class="text-xs muted leading-4">
    {t.readingLimit} <a class="inline-link whitespace-nowrap underline" href="#reading-guide" onclick={openReadingGuide}>{t.reading}</a>
  </p>
  <p id={subId} class="text-sm muted mb-2 max-lg:order-2 max-lg:mb-0 max-lg:mt-1 {info ? '' : 'hidden'}">{t.mapSub}</p>
  <canvas bind:this={mapEl} role="img" aria-label={t.canvasText.map} aria-describedby={subId + "-text"} class="view-canvas w-full aspect-square rounded-xl cursor-crosshair" style="background:var(--canvas);border:1px solid var(--line)" style:visibility={D ? null : "hidden"} onclick={onmapclick}></canvas>
  <p id={subId + "-text"} class="sr-only">{mapText(t, D, gen, runLabel, sel)}</p>
  <canvas bind:this={flowEl} aria-hidden="true" class="absolute pointer-events-none" style="margin:0" style:visibility={D ? null : "hidden"}></canvas>
  <div class="mt-2 max-lg:mt-1 text-xs muted max-lg:order-1 flex items-center gap-2">
    {#if color === "gen"}
      <div class="flex flex-1 items-center gap-2"><span>{t.generation(0)}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => viridis(x))})"></span><span>{t.generation(lastGen)}</span></div>
    {:else}
      <div class="flex flex-1 items-center gap-2"><span>{t.legendFitRest}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => fitColor(x * 0.69), 6)},{stops((x) => fitColor(0.71 + x * 0.29), 4)})"></span><span>{t.legendFitTop}</span></div>
    {/if}
    <button type="button" class="lg:hidden h-11 w-11 -mr-2 shrink-0 grid place-items-center rounded-full text-base" style="color:{info ? 'var(--accent)' : 'var(--muted)'}"
      aria-expanded={info} aria-controls={subId} aria-label={t.mapInfo} onclick={() => (info = !info)}>ⓘ</button>
  </div>
  {#if flowShown}<p class="mt-1 text-xs muted max-lg:order-1">{t.legendFlow}</p>{/if}
  {#if pick && D}
  <form class="mt-3 lg:mt-2 flex flex-wrap items-center gap-2 text-sm max-lg:order-3" onsubmit={onpickindex}>
    <label class="inline-flex items-center gap-2">{t.pickLabel}
      <input type="number" min="1" max={D.N} step="1" bind:value={pickNo} aria-describedby="pick-hint"
        class="w-16 rounded-lg px-2 py-1 tabular-nums" style="background:var(--canvas);border:1px solid var(--line);color:var(--fg)" />
    </label>
    <button type="submit" class="card px-3 py-1">{t.pickGo}</button>
    <span id="pick-hint" class="text-xs muted lg:sr-only">{t.pickHint(gen, D.N)}</span>
    <span class="flex gap-2 sm:ml-auto lg:ml-auto">
      <button type="button" class="card px-3 py-1" onclick={(e) => onpickextreme(true, e.currentTarget)}>{t.sel.best}</button>
      <button type="button" class="card px-3 py-1" onclick={(e) => onpickextreme(false, e.currentTarget)}>{t.sel.worst}</button>
    </span>
  </form>
  {/if}
</section>
