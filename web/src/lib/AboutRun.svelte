<script>
  import { diffParameters, doiUrl } from "./provenance.js";

  let { D, t, open = false } = $props();

  const run = $derived(D?.run);
  const prov = $derived(D?.provenance);
  const doi = $derived(run?.record_doi || prov?.input?.record || null);
  const doiHref = $derived(doiUrl(doi));
  const diffs = $derived(diffParameters(D?.parameters));
  const softwareEntries = $derived(prov?.software ? Object.entries(prov.software) : []);
</script>

{#if D}
  <details class="card p-5" {open}>
    <summary class="font-semibold cursor-pointer">{t.aboutRun.heading}</summary>

    <div class="mt-3 space-y-3 text-xs leading-relaxed">
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {#if run?.title}
          <dt class="muted">{t.aboutRun.title}</dt>
          <dd>{run.title}</dd>
        {/if}
        {#if run?.algorithm}
          <dt class="muted">{t.aboutRun.algorithm}</dt>
          <dd>{run.algorithm}</dd>
        {/if}
        {#if run?.seed !== undefined && run?.seed !== null}
          <dt class="muted">{t.aboutRun.seed}</dt>
          <dd class="font-mono">{run.seed}</dd>
        {/if}
        {#if run?.fitness}
          <dt class="muted">{t.aboutRun.fitness}</dt>
          <dd>{run.fitness.name} ({run.fitness.direction === "minimize" ? t.aboutRun.minimize : t.aboutRun.maximize})</dd>
        {/if}
        {#if doiHref}
          <dt class="muted">{t.aboutRun.recordDoi}</dt>
          <dd><a class="underline font-mono break-all" href={doiHref} target="_blank" rel="noopener">{doi}</a></dd>
        {/if}
        <dt class="muted">{t.aboutRun.generations}</dt>
        <dd class="font-mono">{D.T}</dd>
        <dt class="muted">{t.aboutRun.individuals}</dt>
        <dd class="font-mono">{D.N}</dd>
        {#if run?.genome?.dimension !== undefined}
          <dt class="muted">{t.aboutRun.dimension}</dt>
          <dd class="font-mono">{run.genome.dimension}</dd>
        {/if}
        {#if prov?.generator}
          <dt class="muted">{t.aboutRun.generator}</dt>
          <dd class="font-mono">
            {prov.generator.name || "neuroevo-vis"} {prov.generator.version}
            {#if prov.generator.commit}
              <span class="muted">({prov.generator.commit.slice(0, 7)})</span>
            {/if}
          </dd>
        {/if}
      </dl>

      {#if softwareEntries.length > 0}
        <div>
          <p class="muted mb-1">{t.aboutRun.libraries}</p>
          <p class="font-mono">{softwareEntries.map(([k, v]) => `${k} ${v}`).join(", ")}</p>
        </div>
      {/if}

      <div>
        <p class="muted mb-1">{t.aboutRun.parameters}</p>
        {#if diffs.length > 0}
          <ul class="space-y-1 font-mono">
            {#each diffs as d}
              <li>{d.path}: {JSON.stringify(d.value)} <span class="muted">({t.aboutRun.defaultVal}: {JSON.stringify(d.defaultValue)})</span></li>
            {/each}
          </ul>
        {:else}
          <p class="muted">{t.aboutRun.allDefaults}</p>
        {/if}
      </div>
    </div>
  </details>
{/if}
