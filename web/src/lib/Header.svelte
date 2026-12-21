<script>
  // Page header: the tool's logo and name, then the view actions (Compare, and from lg up Copy
  // link with its polite status), the links to the documentation and the code (from lg up; below
  // lg they are in the footer), and the language and theme buttons. The heading's accessible name
  // also carries the method's name, shown in the browser tab and the reading guide.
  import logo from "../logo.svg";
  let { t, standalone = false, lang = $bindable(), dark = $bindable(), compare = $bindable(false), copy = false, oncopylink, copyMsg = "" } = $props();
</script>

<header class="viewer-header flex flex-nowrap items-center justify-between gap-x-2 gap-y-1 lg:gap-6 mb-1 lg:mb-3">
  <h1 aria-label={`neuroevo-vis: ${t.title}`} class="brand-h1 order-1 lg:order-none min-w-0 flex items-center gap-2 lg:gap-3 font-bold tracking-tight text-lg lg:text-[22px] leading-none">
    <img src={logo} alt="" class="h-7 w-7 lg:h-8 lg:w-8 shrink-0" />
    <span>neuroevo-vis</span>
  </h1>
  <div class="order-2 lg:order-none flex items-center gap-1.5 lg:gap-2 shrink-0">
    {#if !standalone}<button type="button" class="card hdr-btn" aria-pressed={compare}
      style={compare ? "border-color:var(--accent);color:var(--accent)" : ""}
      onclick={() => (compare = !compare)}>
      <svg class="hdr-ic max-sm:hidden" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M12 4v16" /></svg>
      {compare ? t.compare.exit : t.compare.button}</button>{/if}
    {#if copy}
      <span class="copy-status text-xs muted max-w-64 text-right leading-snug" role="status" aria-live="polite">{copyMsg}</span>
      <button type="button" class="card hdr-btn" onclick={oncopylink}>
        <svg class="hdr-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
        {t.link.copy}</button>
      <span class="w-px h-5 mx-1.5" style="background:var(--line)" aria-hidden="true"></span>
      <a class="hdr-ghost" href="https://github.com/zzFernando/neuroevo-vis#readme" target="_blank" rel="noopener">{t.docs}</a>
      <a class="hdr-ghost hdr-square" href="https://github.com/zzFernando/neuroevo-vis" target="_blank" rel="noopener" aria-label="GitHub" title="GitHub">
        <svg class="h-[18px] w-[18px]" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" /></svg>
      </a>
    {/if}
    <button type="button" class="hdr-ghost hdr-square text-[13px] font-semibold tracking-wide" onclick={() => (lang = lang === "pt" ? "en" : "pt")} aria-label={`${t.language}: ${t.langName}`}>{lang === "pt" ? "EN" : "PT"}</button>
    <button type="button" class="hdr-ghost hdr-square" onclick={() => (dark = !dark)} aria-label={`${t.theme}: ${dark ? t.themeDark : t.themeLight}`} aria-pressed={dark}>
      {#if dark}
        <svg class="hdr-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
      {:else}
        <svg class="hdr-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
      {/if}
    </button>
  </div>
</header>
