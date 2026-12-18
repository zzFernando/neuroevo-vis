<script>
  // Segmented control: native radio buttons styled as a row of options. It is named by the
  // legend of the enclosing fieldset (Field.svelte) or by `label`.
  let { options, value = $bindable(), small = false, wrap = false, vertical = false, label = undefined } = $props();
  const name = $props.id();
</script>

<div class="seg {vertical ? 'flex flex-col gap-1' : `inline-flex rounded-xl p-1 gap-1 ${wrap ? 'flex-wrap' : ''}`}" style={vertical ? "" : "background:var(--bg);border:1px solid var(--line)"}
  role={label ? "radiogroup" : undefined} aria-label={label}>
  {#each options as o (o.v)}
    <label title={o.title}
      class="seg-opt relative rounded-lg font-medium transition {vertical ? 'text-left px-3 py-1.5 text-sm' : small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'} {o.disabled ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'}"
      style="{value === o.v ? 'background:var(--on);color:var(--on-fg)' : vertical ? 'background:transparent;color:var(--fg)' : 'color:var(--fg)'}{vertical ? ';border:1px solid var(--line)' : ''}">
      <input type="radio" class="absolute inset-0 m-0 h-full w-full cursor-[inherit] appearance-none opacity-0" {name} value={o.v} bind:group={value} disabled={o.disabled} />{o.label}
    </label>
  {/each}
</div>
