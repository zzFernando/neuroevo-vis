<script>
  // Page header: the tool's logo and name, then the view actions (Compare, and from lg up Copy
  // link with its polite status), the links to the documentation and the code (from lg up; below
  // lg they are in the footer), and the language and theme buttons. The heading's accessible name
  // also carries the method's name, shown in the browser tab and the reading guide.
  import logo from "../logo.svg";
  let { t, lang = $bindable(), dark = $bindable(), compare = $bindable(false), copy = false, oncopylink, copyMsg = "" } = $props();
</script>

<header class="viewer-header flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1 lg:gap-6 mb-1 lg:mb-3">
  <h1 class="brand-h1 order-1 lg:order-none min-w-0 flex items-center gap-2 lg:gap-3 font-bold tracking-tight text-lg lg:text-[22px] leading-none">
    <img src={logo} alt="" class="h-7 w-7 lg:h-8 lg:w-8 shrink-0" />
    <span>neuroevo-vis</span><span class="sr-only">: {t.title}</span>
  </h1>
  <div class="order-2 lg:order-none flex items-center gap-2 shrink-0">
    <button type="button" class="card px-3 py-2 text-sm" aria-pressed={compare}
      style={compare ? "border-color:var(--accent);color:var(--accent)" : ""}
      onclick={() => (compare = !compare)}>{compare ? t.compare.exit : t.compare.button}</button>
    {#if copy}
      <span class="copy-status text-xs muted max-w-64 text-right leading-snug" role="status" aria-live="polite">{copyMsg}</span>
      <button type="button" class="card px-3 py-2 text-sm" onclick={oncopylink}>{t.link.copy}</button>
      <span class="w-px h-6 mx-1" style="background:var(--line)" aria-hidden="true"></span>
      <a class="card px-3 py-2 text-sm" href="https://github.com/zzFernando/neuroevo-vis#readme" target="_blank" rel="noopener">{t.docs}</a>
      <a class="card px-3 py-2 text-sm" href="https://github.com/zzFernando/neuroevo-vis" target="_blank" rel="noopener">GitHub</a>
    {/if}
    <button type="button" class="card px-3 py-2 text-sm font-semibold" onclick={() => (lang = lang === "pt" ? "en" : "pt")} aria-label={`${t.language}: ${t.langName}`}>{lang === "pt" ? "EN" : "PT"}</button>
    <button type="button" class="card px-3 py-2 text-sm" onclick={() => (dark = !dark)} aria-label={`${t.theme}: ${dark ? t.themeDark : t.themeLight}`} aria-pressed={dark}>{dark ? "☀" : "☾"}</button>
  </div>
</header>
