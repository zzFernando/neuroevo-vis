<script>
  // Segmented control: a row of mutually exclusive options.
  let { options, value = $bindable(), small = false, wrap = false } = $props();
</script>

<div class="inline-flex rounded-xl p-1 gap-1 {wrap ? 'flex-wrap' : ''}" style="background:var(--bg);border:1px solid var(--line)" role="radiogroup">
  {#each options as o}
    <button
      type="button" role="radio" aria-checked={value === o.v} disabled={o.disabled} title={o.title}
      class="rounded-lg font-medium transition {small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'} disabled:opacity-35 disabled:cursor-not-allowed"
      style={value === o.v ? "background:var(--on);color:var(--on-fg)" : "color:var(--fg)"}
      onclick={() => (value = o.v)}>{o.label}</button>
  {/each}
</div>
