<script>
  // Reading guide and the about text; open at lg, collapsed below it. Below lg the full title and
  // the page subtitle are shown here, since the compact header leaves them out.
  let { t, open = true } = $props();
</script>

<details class="card p-5" {open}>
  <summary class="font-semibold cursor-pointer">{t.reading}</summary>
  <p class="lg:hidden mt-3 text-sm font-semibold">{t.title}</p>
  <p class="lg:hidden mt-1 text-sm leading-relaxed">{t.subtitle}</p>
  <ul class="mt-3 space-y-2 text-sm leading-relaxed list-disc pl-5">
    {#each t.read as r}<li>{r}</li>{/each}
  </ul>
  <p class="text-xs muted mt-4 leading-relaxed">{t.about}</p>
</details>
