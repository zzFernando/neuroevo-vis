<script>
  // One control group inside the sidebar: a fieldset whose legend names the group.
  let { label, hint = "", children } = $props();
</script>

<fieldset class="space-y-1.5 min-w-0" aria-label={label}>
  <legend class="text-[11px] font-semibold uppercase tracking-wider muted mb-1.5">{label}</legend>
  {@render children()}
  {#if hint}<div class="text-xs muted leading-snug">{hint}</div>{/if}
</fieldset>
