<script>
  // One labelled control row inside the sidebar.
  let { label, hint = "", children } = $props();
</script>

<div class="space-y-1.5">
  <div class="text-[11px] font-semibold uppercase tracking-wider muted">{label}</div>
  {@render children()}
  {#if hint}<div class="text-xs muted leading-snug">{hint}</div>{/if}
</div>
