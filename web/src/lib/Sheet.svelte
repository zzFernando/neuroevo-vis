<script>
  // Bottom sheet built on a modal <dialog>: the browser makes the rest of the page inert and
  // closes it on Escape. This component adds a close button, keeps Tab inside the sheet and
  // returns focus to the element that had it before the sheet opened.
  let { open = $bindable(false), title, closeLabel, height = "auto", children } = $props();
  let el, opener = null;
  const titleId = $props.id();

  $effect(() => {
    if (!el) return;
    if (open && !el.open) {
      opener = document.activeElement;
      el.showModal();
    } else if (!open && el.open) el.close();
  });

  function onclose() {
    open = false;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  function trap(e) {
    if (e.key !== "Tab") return;
    const items = [...el.querySelectorAll("button, [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])")]
      .filter((n) => n.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // a tap on the backdrop (outside the panel) closes the sheet
  function onclick(e) { if (e.target === el) open = false; }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} class="sheet" aria-labelledby={titleId} {onclose} onkeydown={trap} {onclick} style="--sheet-h:{height}">
  <div class="sheet-panel card">
    <div class="sheet-head">
      <span class="sheet-grip" aria-hidden="true"></span>
      <h2 id={titleId} class="font-semibold">{title}</h2>
      <button type="button" class="sheet-close card" onclick={() => (open = false)} aria-label={closeLabel}>✕</button>
    </div>
    <div class="sheet-body">{@render children()}</div>
  </div>
</dialog>
