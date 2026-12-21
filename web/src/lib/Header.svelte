<script>
  // Page header: one row at every width, with the language and theme buttons. Below lg the visible
  // title is the short one; from lg up it is the full title, beside the breadcrumb. The heading
  // keeps the full title as its name, and the subtitle is shown in the reading guide. With copy
  // (from lg up) the Copy link control is here, with its polite status; below lg it is in the
  // run controls sheet.
  let { t, lang = $bindable(), dark = $bindable(), compare = $bindable(false), copy = false, oncopylink, copyMsg = "" } = $props();
</script>

<header class="viewer-header flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1 lg:gap-6 mb-1 lg:mb-3">
  <div class="min-w-0 contents lg:flex lg:items-center lg:gap-4">
    <div class="order-1 lg:order-none text-xs font-semibold uppercase flex items-center gap-2 lg:gap-3 shrink-0" style="color:var(--muted)"><a href="/" class="hover:underline" style="color:var(--accent)">kavinsky.net</a><span aria-hidden="true">/</span><span class="hidden xl:inline">Beyond Fitness Curves</span></div>
    <h1 class="brand-h1 order-3 lg:order-none w-full lg:w-auto min-w-0 leading-tight text-[15px] lg:text-2xl lg:truncate font-semibold"><span class="lg:hidden" aria-hidden="true">{t.shortTitle}</span><span class="max-lg:sr-only">{t.title}</span></h1>
  </div>
  <div class="order-2 lg:order-none flex items-center gap-2 shrink-0">
    <button type="button" class="card px-3 py-2 text-sm" aria-pressed={compare}
      style={compare ? "border-color:var(--accent);color:var(--accent)" : ""}
      onclick={() => (compare = !compare)}>{compare ? t.compare.exit : t.compare.button}</button>
    {#if copy}
      <span class="copy-status text-xs muted max-w-64 text-right leading-snug" role="status" aria-live="polite">{copyMsg}</span>
      <button type="button" class="card px-3 py-2 text-sm" onclick={oncopylink}>{t.link.copy}</button>
    {/if}
    <button type="button" class="card px-3 py-2 text-sm font-semibold" onclick={() => (lang = lang === "pt" ? "en" : "pt")} aria-label={`${t.language}: ${t.langName}`}>{lang === "pt" ? "EN" : "PT"}</button>
    <button type="button" class="card px-3 py-2 text-sm" onclick={() => (dark = !dark)} aria-label={`${t.theme}: ${dark ? t.themeDark : t.themeLight}`} aria-pressed={dark}>{dark ? "☀" : "☾"}</button>
  </div>
</header>
