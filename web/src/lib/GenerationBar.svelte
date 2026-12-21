<script>
  // Play, the generation slider and the generation number in one row fixed to the bottom of the
  // viewport at every width, so that the map and the field stay in view while the generation
  // changes. App.svelte runs the playback. The slider announces the generation in words; the
  // short "g / last" counter beside it repeats it for sighted readers.
  // `height` reports the bar's height, so that the detail sheet can sit above it.
  let { t, playing, lastGen, gen = $bindable(), height = $bindable(0), disabled = false, ontoggle } = $props();
</script>

<div class="genbar" role="group" aria-label={t.timeline} bind:offsetHeight={height}>
  <button type="button" {disabled} class="h-11 w-11 shrink-0 grid place-items-center rounded-full text-lg" style="background:var(--accent);color:var(--accent-fg)" onclick={ontoggle} aria-label={playing ? t.pause : t.play} title="{playing ? t.pause : t.play} ({t.spaceKey})">{playing ? "❚❚" : "▶"}</button>
  <input type="range" {disabled} min="0" max={lastGen} bind:value={gen} class="touch-range min-w-0 flex-1" aria-label={t.generationLabel}
    aria-valuetext="{t.generation(gen)} {t.of} {lastGen}" />
  <span class="shrink-0 text-right text-sm font-semibold tabular-nums" style="min-width:{2 * String(lastGen).length + 1.5}ch" aria-hidden="true">{gen}<span class="muted font-normal">{" / "}{lastGen}</span></span>
</div>
