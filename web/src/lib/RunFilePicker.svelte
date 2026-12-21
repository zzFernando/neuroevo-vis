<script>
  let { label, onopenfiles, opening = false, folder = false, kind = "files", class: classes } = $props();
  let input = $state();

  function chosen(e) {
    const files = [...e.currentTarget.files];
    e.currentTarget.value = "";  // the same files can be chosen again
    if (files.length) onopenfiles(files);
  }
</script>

<button type="button" class={classes} disabled={opening} onclick={() => input.click()}>{label}</button>
<input bind:this={input} type="file" multiple={!folder} webkitdirectory={folder}
  accept={folder ? undefined : ".json,.bin,application/json"} class="hidden" data-open={kind} onchange={chosen} />
