<script>
  // Summary statistics of the current run and window. With `strip` (from lg up) they form one
  // compact row: label and value, with the explanation as a tooltip and for screen readers.
  let { t, D, strip = false } = $props();

  const kpis = $derived(D ? ["mean_displacement", "spread", "occupied", "stable_cells"].map((k) => ({
    k, label: t.kpi[k], value: k === "occupied" ? `${Math.round(D.summary[k] * 100)}%` : k === "stable_cells" ? D.summary[k] : D.summary[k].toFixed(2),
    help: t.kpiHelp[k].replace("{n}", D.summary.eligible_cells) })) : []);
</script>

{#if strip}
  <dl class="summary-strip card grid grid-cols-4">
    {#each kpis as k}
      <div class="min-w-0 px-4 py-2 flex items-center gap-x-2" title={k.help}>
        <dt class="text-[11px] font-semibold uppercase tracking-wider muted leading-tight">{k.label}</dt>
        <dd class="text-lg font-bold tabular-nums leading-tight">{k.value}<span class="sr-only"> ({k.help})</span></dd>
      </div>
    {/each}
  </dl>
{:else}
  <div class="summary-cards grid grid-cols-2 xl:grid-cols-4 gap-3">
    {#each kpis as k}
      <div class="card px-4 py-3" title={k.help}>
        <div class="text-[11px] font-semibold uppercase tracking-wider muted">{k.label}</div>
        <div class="text-2xl font-bold mt-0.5">{k.value}</div>
        <div class="text-[11px] muted leading-tight mt-0.5">{k.help}</div>
      </div>
    {/each}
  </div>
{/if}
