<script>
  // The run and display control groups; the enclosing container belongs to App.svelte. With
  // `grouped` (the sidebar from lg up) each group has a heading; below lg a rule separates them.
  import Field from "./Field.svelte";
  import { periodCounts } from "./periodcounts.js";
  import Seg from "./Seg.svelte";

  let {
    t, D, grouped = false,
    task = $bindable(), algo = $bindable(), seed = $bindable(),
    color = $bindable(), win = $bindable(), markers = $bindable(), shade = $bindable(), flow = $bindable(), commonArrowScale = $bindable(),
  } = $props();

  const moons = $derived(task === "moons");
  const lastGen = $derived(D ? D.T - 1 : 0);
  const windowHint = $derived.by(() => {
    if (!D) return "";
    // Match the exporter's split, giving spare transitions to the earliest windows.
    const third = Math.floor(lastGen / 3);
    const earlyEnd = third + Number(lastGen % 3 > 0);
    const middleEnd = earlyEnd + third + Number(lastGen % 3 > 1);
    if (win === "all") return t.windowHelp.all(lastGen);
    if (win === "early") return t.windowHelp.span(1, earlyEnd);
    if (win === "middle") return t.windowHelp.span(earlyEnd + 1, middleEnd);
    return t.windowHelp.span(middleEnd + 1, lastGen);
  });
  const counts = $derived(D ? periodCounts(D, win) : null);
  const algoOpts = $derived(Object.keys(t.algos).map((k) => ({ v: k, label: t.algos[k], disabled: (k.startsWith("ga-") && !moons) || (task === "mnist" && k === "cma") })));
</script>

{#if grouped}<h2 class="group-head">{t.run}</h2>{/if}
<Field label={t.task}><Seg small wrap bind:value={task} options={Object.keys(t.tasks).map((k) => ({ v: k, label: t.tasks[k] }))} /></Field>
<Field label={t.algo} hint={!moons || task === "mnist" ? t.algoNote : ""}>
  <Seg vertical bind:value={algo} options={algoOpts} />
</Field>
<Field label={t.seed}><Seg small bind:value={seed} options={["42", "7", "123"].map((s) => ({ v: s, label: s }))} /></Field>
{#if grouped}<h2 class="group-head pt-1">{t.view}</h2>{:else}<hr style="border-color:var(--line)" />{/if}
<Field label={t.color}><Seg small bind:value={color} options={Object.keys(t.colors).map((k) => ({ v: k, label: t.colors[k] }))} /></Field>
<Field label={t.window} hint={windowHint}>
  <Seg small wrap bind:value={win} options={Object.keys(t.windows).map((k) => ({ v: k, label: t.windows[k] }))} />
  {#if counts}<div class="period-counts text-xs leading-snug">{t.periodCounts(counts)}</div>{/if}
</Field>
<Field label={t.markers}><Seg small bind:value={markers} options={Object.keys(t.markersOpt).map((k) => ({ v: k, label: t.markersOpt[k] }))} /></Field>
<Field label={t.shade}><Seg small bind:value={shade} options={Object.keys(t.shades).map((k) => ({ v: k, label: t.shades[k] }))} /></Field>
<label class="switch flex items-center justify-between gap-3 text-sm font-medium cursor-pointer select-none">
  <span>{t.flow}{#if markers !== "hex"}<span class="muted text-xs"> ({t.markersOpt.hex})</span>{/if}</span>
  <input type="checkbox" bind:checked={flow} class="peer sr-only" />
  <span class="track relative h-6 w-11 rounded-full transition" style="background:{flow ? 'var(--color-teal)' : 'var(--line)'}"><i class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition" style="transform:translateX({flow ? 20 : 0}px)"></i></span>
</label>

<label class="switch flex min-h-11 items-center justify-between gap-3 text-sm font-medium cursor-pointer select-none">
  <span>{t.commonArrowScale}</span>
  <input type="checkbox" bind:checked={commonArrowScale} class="peer sr-only" />
  <span class="track relative h-6 w-11 shrink-0 rounded-full transition" style="background:{commonArrowScale ? 'var(--color-teal)' : 'var(--line)'}"><i class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition" style="transform:translateX({commonArrowScale ? 20 : 0}px)"></i></span>
</label>
