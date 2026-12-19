<script>
  // Displacement field card: canvas, tooltip, live region for keyboard inspection, legend and hint.
  // App.svelte draws the canvas and handles the pointer and keys. A pinned cell is compared
  // across periods below the canvas (CellPin.svelte).
  import CellPin from "./CellPin.svelte";
  let lastPointerUp = "";
  let { t, dark, wide = false, commonArrowScale, arrowMaximum, referenceLength, hover = $bindable(), tip, cellInfo, pin, pinRows, pinMsg, win, ontogglepin, fieldEl = $bindable(), onfieldmove, onfieldtap, onfieldkey } = $props();
  const headLength = $derived(Math.min(5, referenceLength));
  // the tooltip sits right of the pointer, or left of it where it would cross the right edge of
  // the field, so that it never widens the page
  let boxWidth = $state(0), tipWidth = $state(0);
  const tipLeft = $derived(!tip ? 0 : tip.px + 14 + tipWidth <= boxWidth ? tip.px + 14 : Math.max(0, Math.min(tip.px - 14 - tipWidth, boxWidth - tipWidth)));
  const hoverPinned = $derived(!!pin && !!hover && pin.ix === hover.ix && pin.iy === hover.iy);
  const subId = $props.id();
  // the subtitle is collapsed behind an info button, as on the map card; from lg up the button also
  // shows the explanation of the evidence tiers, which is always shown below lg
  let info = $state(false);
  const helpId = `${subId}-help`;
  function onTap(event) {
    // Older Safari sends a plain MouseEvent after dispatching pointerup.
    const pointerType = event.pointerType || (event.detail > 0 ? lastPointerUp : "");
    lastPointerUp = "";
    onfieldtap(event, pointerType);
  }
</script>

<section class="card p-4 max-lg:flex max-lg:flex-col lg:px-3 lg:pt-2 lg:pb-3">
  <div class="flex flex-wrap items-center justify-between gap-x-2 lg:mb-1">
    <span class="flex items-center gap-1 max-lg:contents">
      <h2 class="font-semibold max-lg:sr-only">{t.field}</h2>
      <button type="button" class="max-lg:hidden h-7 w-7 shrink-0 grid place-items-center rounded-full text-sm" style="color:{info ? 'var(--accent)' : 'var(--muted)'}"
        aria-expanded={info} aria-controls="{subId} {helpId}" aria-label={t.fieldInfo} onclick={() => (info = !info)}>ⓘ</button>
    </span>
    {#if !wide}{@render scale()}{/if}
  </div>
  <p id={subId} class="text-sm muted mb-2 max-lg:order-1 max-lg:mb-0 max-lg:mt-2 {info ? '' : 'hidden'}">{t.fieldSub}</p>
  <!-- The wrapper takes focus and the keys, since a canvas cannot have an interactive role.
       ARIA "application" hands the keys to this element; Svelte counts it as non-interactive. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="field-keys relative rounded-xl" bind:clientWidth={boxWidth} tabindex="0" role="application" aria-label={t.fieldKeys} aria-describedby="cell-live"
    onkeydown={onfieldkey} onblur={() => { if (hover?.key) hover = null; }}>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <canvas bind:this={fieldEl} class="w-full aspect-square rounded-xl" style="background:var(--canvas);border:1px solid var(--line)"
      onclick={onTap}
      onpointerdown={() => { lastPointerUp = ""; }}
      onpointerup={(event) => { lastPointerUp = event.pointerType; }}
      onpointercancel={() => { lastPointerUp = ""; }}
      onpointermove={onfieldmove}
      onpointerleave={(event) => { if (event.pointerType === "mouse" && !hover?.key && !hover?.touch) hover = null; }}></canvas>
    <div id="cell-live" class="sr-only" aria-live="polite">{#if (hover?.key || hover?.touch) && cellInfo}{t.cellAt(hover.ix, hover.iy)}. {cellInfo.count} {t.segments}, {cellInfo.nt} {t.transitions}. {t.dispersion}: {cellInfo.disp == null ? "–" : cellInfo.disp.toFixed(2)}. {t.evidence}: {cellInfo.tier === 3 ? t.tier3 : cellInfo.tier === 2 ? t.tier2 : t.tier1}.{/if}</div>
    {#if hover && !hover.touch && cellInfo}
      <div bind:offsetWidth={tipWidth} class="pointer-events-none absolute z-20 rounded-lg px-3 py-2 text-xs shadow-lg" style="left:{tipLeft}px;top:{tip.py + 14}px;background:var(--fg);color:var(--bg);width:max-content;max-width:220px">
        <div class="font-semibold mb-0.5">{t.cell}</div>
        {@render cellStats()}
        <div class="mt-1 opacity-75">{hover.key ? (hoverPinned ? t.pin.keyUnpin : t.pin.keyHint) : (hoverPinned ? t.pin.clickUnpin : t.pin.clickHint)}</div>
      </div>
    {/if}
  </div>
  {#snippet cellStats()}
    <div>{cellInfo.count} {t.segments} · {cellInfo.nt} {t.transitions}</div>
    <div>{t.dispersion}: {cellInfo.disp == null ? "–" : cellInfo.disp.toFixed(2)}</div>
    <div>{t.evidence}: {cellInfo.tier === 3 ? t.tier3 : cellInfo.tier === 2 ? t.tier2 : t.tier1}</div>
  {/snippet}
  {#if hover?.touch && cellInfo}
    <section aria-label={t.cell} class="card mt-3 flex items-start justify-between gap-3 p-3 text-sm">
      <div>
        <h3 class="font-semibold">{t.cellAt(hover.ix, hover.iy)}</h3>
        {@render cellStats()}
      </div>
      <div class="flex shrink-0 gap-2">
        <button type="button" aria-label={hoverPinned ? t.pin.unpinLabel : t.pin.pinLabel} aria-pressed={hoverPinned} class="card min-h-11 min-w-11 px-3"
          onclick={() => ontogglepin(hover)}>{hoverPinned ? t.pin.unpin : t.pin.pin}</button>
        <button type="button" aria-label={t.closeCell} class="card min-h-11 min-w-11 px-3" onclick={() => { hover = null; }}>{t.closeCellShort}</button>
      </div>
    </section>
  {/if}
  <div class="sr-only" aria-live="polite">{pinMsg}</div>
  {#if pin && pinRows}
    <CellPin {t} {pin} rows={pinRows} {win} onunpin={() => ontogglepin(pin)} />
  {/if}
  <!-- the arrow scale reference: beside the title below lg, on the legend row from lg up, so that
       the field starts at the same height as the map in both languages -->
  {#snippet scale()}
    <span class="inline-flex flex-wrap items-center gap-x-1.5 text-xs muted {wide ? 'ml-auto' : ''}">
      {commonArrowScale ? t.arrowScaleRun : t.arrowScalePeriod}
      {#if arrowMaximum > 0 && referenceLength > 0}
        <svg aria-hidden="true" width={referenceLength + 2} height="10">
          <path d={`M1 5 H${referenceLength + 1} M${referenceLength + 1 - headLength} 2 L${referenceLength + 1} 5 L${referenceLength + 1 - headLength} 8`}
            fill="none" stroke="currentColor" stroke-linecap="round" />
        </svg>
        <span>{t.arrowReference(arrowMaximum)}</span>
      {/if}
    </span>
  {/snippet}
  <div class="mt-3 lg:mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs muted">
    <span class="inline-flex items-center gap-1.5"><svg width="26" height="10"><line x1="2" y1="5" x2="20" y2="5" stroke={dark ? "#f4f6f8" : "#14130f"} stroke-width="2.2" stroke-linecap="round" /><path d="M24 5 L17 1.5 L17 8.5 Z" fill={dark ? "#f4f6f8" : "#14130f"} /></svg>{t.tier3}</span>
    <span class="inline-flex items-center gap-1.5"><svg width="26" height="10"><line x1="2" y1="5" x2="20" y2="5" stroke="#8fa0ab" stroke-width="1.4" stroke-linecap="round" /><path d="M24 5 L17 2 L17 8 Z" fill="#8fa0ab" /></svg>{t.tier2}</span>
    <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-5 rounded-sm" style="background:rgba(42,157,143,.25)"></span>{t.tier1}</span>
    {#if wide}{@render scale()}{/if}
    <button type="button" class="lg:hidden h-11 w-11 -mr-2 ml-auto shrink-0 grid place-items-center rounded-full text-base" style="color:{info ? 'var(--accent)' : 'var(--muted)'}"
      aria-expanded={info} aria-controls={subId} aria-label={t.fieldInfo} onclick={() => (info = !info)}>ⓘ</button>
  </div>
  <p id={helpId} class="text-xs muted mt-2 leading-snug {info ? '' : 'lg:hidden'}">{#if !hover}<span class="mouse-hint">{t.hoverHint} · </span><span class="touch-hint">{t.tapCellHint} · </span>{/if}{t.tierHelp}</p>
</section>

<style>
  .touch-hint { display: none; }
  @media (pointer: coarse) {
    .mouse-hint { display: none; }
    .touch-hint { display: inline; }
  }
</style>
