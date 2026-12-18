<script>
  // Bottom sheet built on a modal <dialog>: the browser makes the rest of the page inert and
  // closes it on Escape. This component adds a close button, keeps Tab inside the sheet, locks
  // the page scroll while open and returns focus to `opener` (Safari does not focus a tapped
  // button, so the active element cannot stand in for it) or else to the element that had focus.
  let { open = $bindable(false), opener = null, title, closeLabel, height = "auto", children } = $props();
  let el, returnTo = null, scrollLock = null;
  const titleId = $props.id();

  $effect(() => {
    if (!el) return;
    if (open && !el.open) {
      returnTo = opener ?? document.activeElement;
      lockScroll();
      el.showModal();
    } else if (!open && el.open) el.close();
  });

  // The body is fixed at its scroll offset, which stops touch and wheel scrolling of the page
  // behind the sheet in iOS Safari too; the offset is restored without a jump on close.
  function lockScroll() {
    if (scrollLock) return;
    const { body } = document, y = scrollY;
    scrollLock = { y, style: body.getAttribute("style") };
    Object.assign(body.style, { position: "fixed", top: `${-y}px`, left: "0", right: "0" });
  }
  function unlockScroll() {
    if (!scrollLock) return;
    const { body } = document;
    if (scrollLock.style == null) body.removeAttribute("style"); else body.setAttribute("style", scrollLock.style);
    scrollTo({ top: scrollLock.y, behavior: "instant" });
    scrollLock = null;
  }
  $effect(() => unlockScroll);  // also when the sheet is removed while open

  function onclose() {
    if (el.open) return;  // a late close event of a sheet that has been reopened since
    open = false;
    unlockScroll();
    if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    returnTo = null;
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

  // A pan that starts outside the sheet body (on the backdrop over the map) must not scroll the
  // page: its momentum would move the page once the scroll lock is released on close.
  $effect(() => {
    const block = (e) => { if (!e.target.closest?.(".sheet-body")) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  });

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
