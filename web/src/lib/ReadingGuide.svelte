<script>
  // Reading guide and the about text; open at lg, collapsed below it. The page subtitle is shown
  // here at every width, and below lg the full title too, since the compact header leaves them out.
  let { t, open = true, local = false } = $props();
</script>

<details class="card p-5" {open}>
  <summary class="font-semibold cursor-pointer">{t.reading}</summary>
  <p class="lg:hidden mt-3 text-sm font-semibold">{t.title}</p>
  <p class="mt-1 lg:mt-3 text-sm leading-relaxed">{t.subtitle}</p>
  <ul class="mt-3 space-y-2 text-sm leading-relaxed list-disc pl-5">
    {#each t.read as r}<li>{r}</li>{/each}
  </ul>
  <p class="text-sm mt-3 leading-relaxed">{t.exp.about}</p>
  <p class="text-xs muted mt-4 leading-relaxed">{t.about}</p>
  {#if local}<p class="text-xs muted mt-2 leading-relaxed">{t.local.about}</p>{/if}
</details>
