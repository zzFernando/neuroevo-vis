<script>
  // Playback card: speed and the fitness curve. Play and the generation slider are in the
  // generation bar (GenerationBar.svelte), fixed to the bottom of the viewport at every width.
  // App.svelte runs the playback, draws the curve and handles seeking on it.
  import Seg from "./Seg.svelte";
  import { curveText } from "./canvasText.js";

  let { t, speed = $bindable(), curveEl = $bindable(), D = null, gen = 0, disabled = false, hideCurve = disabled, onseek } = $props();
  const uid = $props.id(), curveId = $derived(uid + "-curve");
</script>

<section class="card p-4" inert={disabled}>
  <div class="flex flex-wrap items-center gap-3 mb-3 lg:mb-2">
    <fieldset class="flex items-center gap-2 text-xs muted"><legend class="float-left mr-2 self-center">{t.speed}</legend><Seg small bind:value={speed} options={["1", "2", "4"].map((s) => ({ v: s, label: s + "×" }))} /></fieldset>
  </div>
  <div class="flex items-center justify-between text-xs muted mb-1">
    <span>{t.fitness}</span>
    <span class="inline-flex gap-3"><span><i class="inline-block h-0.5 w-4 align-middle mr-1" style="background:#2a9d8f"></i>{t.best}</span><span><i class="inline-block h-0.5 w-4 align-middle mr-1" style="background:#f4a261"></i>{t.mean}</span></span>
  </div>
  <p id={curveId} class="sr-only">{curveText(t, D, gen)}</p>
  <canvas bind:this={curveEl} role="img" aria-label={t.canvasText.curve} aria-describedby={curveId} class="w-full h-40 lg:h-28 cursor-pointer" style:visibility={hideCurve ? "hidden" : null} onpointerdown={(e) => { onseek(e); e.currentTarget.setPointerCapture(e.pointerId); }} onpointermove={(e) => e.buttons && onseek(e)}></canvas>
</section>
