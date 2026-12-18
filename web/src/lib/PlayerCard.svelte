<script>
  // Playback card: play button, generation slider, speed and the fitness curve.
  // App.svelte runs the playback, draws the curve and handles seeking on it. With `compact`
  // (below lg) play and the slider are in GenerationBar.svelte and the card keeps the rest.
  import Seg from "./Seg.svelte";

  let { t, compact = false, playing, lastGen, gen = $bindable(), speed = $bindable(), curveEl = $bindable(), ontoggle, onseek } = $props();
</script>

<section class="card p-4">
  <div class="flex flex-wrap items-center gap-3 mb-3">
    {#if !compact}
      <button class="h-10 w-10 grid place-items-center rounded-full text-lg" style="background:var(--accent);color:var(--accent-fg)" onclick={ontoggle} aria-label={playing ? t.pause : t.play} title="{playing ? t.pause : t.play} ({t.spaceKey})">{playing ? "❚❚" : "▶"}</button>
      <div class="font-semibold tabular-nums min-w-28">{t.generation(gen)} <span class="muted font-normal">{t.of} {lastGen}</span></div>
      <input type="range" min="0" max={lastGen} bind:value={gen} class="slim flex-1 min-w-48" aria-label={t.generationLabel} />
    {/if}
    <fieldset class="flex items-center gap-2 text-xs muted"><legend class="float-left mr-2 self-center">{t.speed}</legend><Seg small bind:value={speed} options={["1", "2", "4"].map((s) => ({ v: s, label: s + "×" }))} /></fieldset>
  </div>
  <div class="flex items-center justify-between text-xs muted mb-1">
    <span>{t.fitness}</span>
    <span class="inline-flex gap-3"><span><i class="inline-block h-0.5 w-4 align-middle mr-1" style="background:#2a9d8f"></i>{t.best}</span><span><i class="inline-block h-0.5 w-4 align-middle mr-1" style="background:#f4a261"></i>{t.mean}</span></span>
  </div>
  <canvas bind:this={curveEl} class="w-full h-40 cursor-pointer" onpointerdown={(e) => { onseek(e); e.currentTarget.setPointerCapture(e.pointerId); }} onpointermove={(e) => e.buttons && onseek(e)}></canvas>
</section>
