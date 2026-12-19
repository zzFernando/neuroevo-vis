<script>
  // Below lg: play, the generation slider and the generation number in a bar fixed to the
  // bottom of the viewport, so that the map and the field stay in view while the generation
  // changes. App.svelte runs the playback.
  // `height` reports the bar's height, so that the detail sheet can sit above it.
  let { t, playing, lastGen, gen = $bindable(), height = $bindable(0), ontoggle } = $props();
</script>

<div class="genbar" role="group" aria-label={t.timeline} bind:offsetHeight={height}>
  <button type="button" class="h-11 w-11 shrink-0 grid place-items-center rounded-full text-lg" style="background:var(--accent);color:var(--accent-fg)" onclick={ontoggle} aria-label={playing ? t.pause : t.play}>{playing ? "❚❚" : "▶"}</button>
  <div class="min-w-0 flex-1">
    <div class="text-xs font-semibold tabular-nums leading-4">{t.generation(gen)} <span class="muted font-normal">{t.of} {lastGen}</span></div>
    <input type="range" min="0" max={lastGen} bind:value={gen} class="touch-range w-full" aria-label={t.generationLabel} />
  </div>
</div>
