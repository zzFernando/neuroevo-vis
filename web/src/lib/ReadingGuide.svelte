<script>
  // Reading guide and the about text; open at lg, collapsed below it. The page subtitle is shown
  // here at every width, and below lg the full title too, since the compact header leaves them out.
  let { t, open = true, run } = $props();
</script>

<details id="reading-guide" class="card p-5" {open}>
  <summary class="font-semibold cursor-pointer">{t.reading}</summary>
  <p class="lg:hidden mt-3 text-sm font-semibold">{t.title}</p>
  <p class="mt-1 lg:mt-3 text-sm leading-relaxed">{t.subtitle}</p>
  <ul class="mt-3 space-y-2 text-sm leading-relaxed list-disc pl-5">
    <li>{t.readingIntro} {t.readingLimit}</li>
    {#each t.read as r (r)}<li>{r}</li>{/each}
  </ul>
  <p class="text-sm mt-3 leading-relaxed">{t.exp.about}</p>
  {#if run}
    <p class="text-xs muted mt-4 leading-relaxed">{t.local.about(run.T, run.N, run.run?.genome?.dimension)}</p>
    {#if run.parameters}
      <p class="text-xs muted mt-2 leading-relaxed">{t.local.aboutUmap(run.parameters.umap)}</p>
      <p class="text-xs muted mt-2 leading-relaxed">{t.local.aboutFlow(run.parameters.flow)}</p>
      <p class="text-xs muted mt-2 leading-relaxed">{t.local.aboutDeclutter(run.parameters.declutter)}</p>
    {/if}
  {:else}
    <p class="text-xs muted mt-4 leading-relaxed">{t.about}</p>
  {/if}
</details>
