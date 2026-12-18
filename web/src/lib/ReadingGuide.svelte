<script>
  // Reading guide and the about text.
  let { t } = $props();
</script>

<details class="card p-5" open>
  <summary class="font-semibold cursor-pointer">{t.reading}</summary>
  <ul class="mt-3 space-y-2 text-sm leading-relaxed list-disc pl-5">
    {#each t.read as r}<li>{r}</li>{/each}
  </ul>
  <p class="text-xs muted mt-4 leading-relaxed">{t.about}</p>
</details>
