<script>
  // Bottom sheet built on a <dialog>. Modal (the default): the browser makes the rest of the
  // page inert and closes it on Escape; this component adds a close button, keeps Tab inside the
  // sheet and locks the page scroll. With modal = false the sheet is a non-modal panel `offset`
  // px above the bottom of the viewport (for example above the generation bar), the page stays
  // usable and Escape closes it. Either way focus returns on close to `opener`
  // (Safari does not focus a tapped button, so the active element cannot stand in for it) or
  // else to the element that had focus. `modal` may change while the sheet is open.
  // With side = true (from lg up, non-modal only) the panel is docked to the right edge of the
  // viewport instead of the bottom, from near the top down to `offset` px above the bottom.
  let { open = $bindable(false), modal = true, side = false, offset = 0, opener = null, title, closeLabel, height = "auto", class: cls = "", actions, children } = $props();
  let el, returnTo = null, scrollLock = null;
  const titleId = $props.id();

  $effect(() => {
    if (!el) return;
    const want = open ? (modal ? "modal" : "panel") : "closed";
    const have = !el.open ? "closed" : el.matches(":modal") ? "modal" : "panel";
    if (want === have) return;
    if (have === "closed") returnTo = opener ?? document.activeElement;
    if (have !== "closed") el.close();  // closing, or reopening in the other mode
    if (want === "modal") { lockScroll(); el.showModal(); }
    else { unlockScroll(); if (want === "panel") el.show(); }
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

  // Non-modal: Escape closes the sheet wherever focus is (for example on the generation bar), unless
  // something has handled the key already or a modal dialog (which takes its own Escape) is open.
  $effect(() => {
    if (!open || modal) return;
    const onescape = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog:modal")) return;
      e.preventDefault();
      open = false;
    };
    addEventListener("keydown", onescape);
    return () => removeEventListener("keydown", onescape);
  });

  function onkeydown(e) {
    if (e.key !== "Tab" || !el.matches(":modal")) return;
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
<dialog bind:this={el} class="sheet {cls}" class:side aria-labelledby={titleId} {onclose} {onkeydown} {onclick} style="--sheet-h:{height}"
  style:bottom={!modal && offset ? `${offset}px` : null} style:z-index={modal ? null : 35}>
  <div class="sheet-panel card" style:padding-bottom={!modal && offset ? "0" : null}>
    <div class="sheet-head">
      {#if !side}<span class="sheet-grip" aria-hidden="true"></span>{/if}
      <h2 id={titleId} class="font-semibold min-w-0 flex-1">{title}</h2>
      {@render actions?.()}
      <button type="button" class="sheet-close card" onclick={() => (open = false)} aria-label={closeLabel}>✕</button>
    </div>
    <div class="sheet-body">{@render children()}</div>
  </div>
</dialog>
