<script>
  // Page header: title, subtitle (from lg up), and the language and theme buttons.
  let { t, lang = $bindable(), dark = $bindable() } = $props();
</script>

<header class="viewer-header flex items-start justify-between gap-6 mb-3 lg:mb-6">
  <div class="max-w-3xl">
    <div class="text-xs font-semibold uppercase flex items-center gap-3" style="color:var(--muted)"><a href="/" class="hover:underline" style="color:var(--accent)">kavinsky.net</a><span aria-hidden="true">/</span><span class="hidden sm:inline">Beyond Fitness Curves</span></div>
    <h1 class="brand-h1 text-2xl sm:text-4xl font-semibold mt-2">{t.title}</h1>
    <p class="hidden lg:block muted mt-2 leading-relaxed">{t.subtitle}</p>
  </div>
  <div class="flex gap-2 shrink-0">
    <button class="card px-3 py-2 text-sm font-semibold" onclick={() => (lang = lang === "pt" ? "en" : "pt")} aria-label={t.language}>{lang === "pt" ? "EN" : "PT"}</button>
    <button class="card px-3 py-2 text-sm" onclick={() => (dark = !dark)} aria-label={t.theme}>{dark ? "☀" : "☾"}</button>
  </div>
</header>
