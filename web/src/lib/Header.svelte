<script>
  // Page header: title, subtitle (from lg up), and the language and theme buttons. Below lg it is a
  // single row with a short visible title; the heading keeps the full title as its name, and the
  // full title and the subtitle are shown in the reading guide.
  let { t, lang = $bindable(), dark = $bindable() } = $props();
</script>

<header class="viewer-header flex items-center lg:items-start justify-between gap-2 lg:gap-6 mb-1 lg:mb-6">
  <div class="min-w-0 max-lg:flex max-lg:items-center max-lg:gap-2 lg:max-w-3xl">
    <div class="text-xs font-semibold uppercase flex items-center gap-2 lg:gap-3 shrink-0" style="color:var(--muted)"><a href="/" class="hover:underline" style="color:var(--accent)">kavinsky.net</a><span aria-hidden="true">/</span><span class="hidden lg:inline">Beyond Fitness Curves</span></div>
    <h1 class="brand-h1 min-w-0 max-lg:line-clamp-2 max-lg:leading-tight text-[15px] lg:text-4xl font-semibold lg:mt-2"><span class="lg:hidden" aria-hidden="true">{t.shortTitle}</span><span class="max-lg:sr-only">{t.title}</span></h1>
    <p class="hidden lg:block muted mt-2 leading-relaxed">{t.subtitle}</p>
  </div>
  <div class="flex gap-2 shrink-0">
    <button class="card px-3 py-2 text-sm font-semibold" onclick={() => (lang = lang === "pt" ? "en" : "pt")} aria-label={t.language}>{lang === "pt" ? "EN" : "PT"}</button>
    <button class="card px-3 py-2 text-sm" onclick={() => (dark = !dark)} aria-label={t.theme}>{dark ? "☀" : "☾"}</button>
  </div>
</header>
