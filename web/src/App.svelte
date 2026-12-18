<script>
  import { onMount } from "svelte";
  import { T } from "./lib/i18n.js";
  import { drawMap, drawField, drawCurve, viridis, fitColor } from "./lib/draw.js";
  import Seg from "./lib/Seg.svelte";
  import Backdrop from "./lib/Backdrop.svelte";
  import Field from "./lib/Field.svelte";
  import Detail from "./lib/Detail.svelte";
  import { readMnist, dequantize } from "./lib/mnist.js";
  const WB = import.meta.env.VITE_WEIGHTS_BASE || "weights/";
  // fetch that rejects on HTTP errors, so a missing file reaches .catch instead of being parsed
  const get = (url, opts) => fetch(url, opts).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r; });

  function initialLanguage() {
    try {
      const saved = localStorage.lang;
      if (saved === "pt" || saved === "en") return saved;
    } catch {}
    return navigator.language?.startsWith("pt") ? "pt" : "en";
  }

  let lang = $state(initialLanguage());
  let dark = $state(document.documentElement.classList.contains("dark"));
  let task = $state("moons"), algo = $state("ga"), seed = $state("42");
  let color = $state("gen"), win = $state("all"), markers = $state("hex"), flow = $state(true), shade = $state("occ");
  let gen = $state(0), playing = $state(false), speed = $state("1");
  let D = $state(null), status = $state("loading"), hover = $state(null), tip = $state(null);
  let sel = $state(null), wbuf = $state(null), dataset = $state(null), mapGeo = null, wmn = $state(null), wmnFor = $state(""), wfail = $state(false);
  const wcache = new Map(), dcache = new Map();
  const mnistDownloads = new Map();

  function loadMnistDataset(seed) {
    const id = `mnist_${seed}`;
    if (dcache.has(id)) return Promise.resolve(dcache.get(id));
    if (!mnistDownloads.has(id)) {
      const download = get(`data/mnist_data_${seed}.bin`)
        .then((r) => r.arrayBuffer())
        .then((buf) => {
          const data = { ...readMnist(buf), key: id, buf };
          dcache.set(id, data);
          return data;
        })
        .finally(() => mnistDownloads.delete(id));
      mnistDownloads.set(id, download);
    }
    return mnistDownloads.get(id);
  }

  let mapEl, fieldEl, curveEl, fieldGeo = null;
  const t = $derived(T[lang]);
  const moons = $derived(task === "moons");
  const lastGen = $derived(D ? D.T - 1 : 0);
  const windowHint = $derived.by(() => {
    if (!D) return "";
    // Match the exporter's split, giving spare transitions to the earliest windows.
    const third = Math.floor(lastGen / 3);
    const earlyEnd = third + Number(lastGen % 3 > 0);
    const middleEnd = earlyEnd + third + Number(lastGen % 3 > 1);
    if (win === "all") return t.windowHelp.all(lastGen);
    if (win === "early") return t.windowHelp.span(1, earlyEnd);
    if (win === "middle") return t.windowHelp.span(earlyEnd + 1, middleEnd);
    return t.windowHelp.span(middleEnd + 1, lastGen);
  });

  $effect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
    document.title = t.title;
    try { localStorage.lang = lang; } catch {}
  });
  $effect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.theme = dark ? "dark" : "light"; } catch {}
  });
  $effect(() => { if ((!moons && algo.startsWith("ga-")) || (task === "mnist" && algo === "cma")) algo = "ga"; });

  $effect(() => { task; algo; seed; sel = null; wbuf = null; dataset = null; wmn = null; wfail = false; });  // a new run clears the selection

  // weights (int16) and dataset are fetched only when an individual is selected
  $effect(() => {
    if (!sel || task.startsWith("mnist")) return;  // MNIST is handled below
    const id = `${task}_${algo}_${seed}`, did = `${task}_${seed}`;
    let live = true; wfail = false;
    const fail = () => { if (live) wfail = true; };
    (wcache.has(id) ? Promise.resolve(wcache.get(id)) : get(`data/${id}.w.bin`).then((r) => r.arrayBuffer()).then((b) => { const a = new Int16Array(b); wcache.set(id, a); return a; }))
      .then((a) => { if (live) wbuf = a; }).catch(fail);
    (dcache.has(did) ? Promise.resolve(dcache.get(did)) : get(`data/data_${did}.json`).then((r) => r.json()).then((d) => { dcache.set(did, d); return d; }))
      .then((d) => { if (live) dataset = d; }).catch(fail);
    return () => (live = false);
  });
  // MNIST: one individual is read from the big int8 file with a byte-range request
  $effect(() => {
    if (!sel || !task.startsWith("mnist") || !D || !D.wq || D.task !== task || D.algo !== algo || String(D.seed) !== seed) return;
    const id = `${task}_${algo}_${seed}`, d = D.hid * 794, off = (sel.g * D.N + sel.i) * d, k = sel.g * D.N + sel.i, own = `${id}/${sel.g}/${sel.i}`;
    const weightsRequest = new AbortController();
    let live = true; wmn = null; wfail = false;
    fetch(`${WB}${id}.w8.bin`, { signal: weightsRequest.signal, headers: { Range: `bytes=${off}-${off + d - 1}` } })
      .then((r) => {
        if (r.status !== 206) {
          weightsRequest.abort();
          throw new Error("range not honoured");
        }
        return r.arrayBuffer();
      })
      .then((b) => { if (live) { wmn = dequantize(new Int8Array(b), [D.wq[2 * k], D.wq[2 * k + 1]], D.hid); wmnFor = own; } })
      .catch(() => { if (live) wfail = true; });
    loadMnistDataset(seed)
      .then((p) => { if (live) dataset = p; }).catch(() => { if (live) wfail = true; });
    return () => {
      live = false;
      weightsRequest.abort();
    };
  });
  const wsel = $derived.by(() => {
    // only the weights of the current selection, so a stale record is never evaluated under a new one
    if (task.startsWith("mnist")) return sel && wmnFor === `${task}_${algo}_${seed}/${sel.g}/${sel.i}` ? wmn : null;
    if (!sel || !wbuf || !D) return null;
    const o = (sel.g * D.N + sel.i) * 48, out = new Float64Array(48);
    for (let q = 0; q < 48; q++) out[q] = wbuf[o + q] * D.wscale;
    return out;
  });

  $effect(() => {
    const id = `${task}_${algo}_${seed}`;
    status = "loading";
    let live = true;
    get(`data/${id}.json`).then((r) => r.json()).then((d) => { if (live) { gen = D ? Math.min(gen, d.T - 1) : d.T - 1; D = d; status = "ok"; } })
      .catch(() => { if (live) status = "error"; });
    return () => (live = false);
  });

  const bg = $derived(dark ? "#0c1016" : "#fbfaf7");
  // each canvas is redrawn only when one of its own inputs changes
  function renderMap() { if (D && mapEl) mapGeo = drawMap(mapEl, D, { gen, color, win, markers, flow, dark, bg, sel }); }
  function renderField() { if (D && fieldEl) fieldGeo = drawField(fieldEl, D, { gen, win, shade, dark, bg, hover, sel }); }
  function renderCurve() { if (D && curveEl) drawCurve(curveEl, D, { gen, line: dark ? "rgba(255,255,255,.1)" : "#d8d4ca", muted: dark ? "#8a919c" : "#6f6b60", fg: dark ? "#eef1f5" : "#14130f" }); }
  $effect(renderMap);
  $effect(renderField);
  $effect(renderCurve);
  onMount(() => {
    const draw = new Map([[mapEl, renderMap], [fieldEl, renderField], [curveEl, renderCurve]]);
    const ro = new ResizeObserver((es) => es.forEach((e) => draw.get(e.target)()));
    draw.forEach((_, el) => ro.observe(el));
    return () => ro.disconnect();
  });

  // playback
  $effect(() => {
    if (!playing || !D) return;
    const id = setInterval(() => { if (gen >= D.T - 1) { playing = false; } else gen += 1; }, 160 / Number(speed));
    return () => clearInterval(id);
  });
  function togglePlay() { if (!D) return; if (!playing && gen >= D.T - 1) gen = 0; playing = !playing; }
  function onKey(e) {
    if (!D || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === "Space") {
      if (e.target.closest?.("button, summary, input:not([type=range]), select, textarea")) return;
      e.preventDefault();
      togglePlay();
      return;
    }
    if (e.target.closest?.("input, select, textarea")) return;
    if (e.key === "ArrowRight") gen = Math.min(D.T - 1, gen + 1);
    else if (e.key === "ArrowLeft") gen = Math.max(0, gen - 1);
  }

  // pick an individual on the joint map (nearest marker; the highlighted generation wins ties)
  function onMapClick(e) {
    if (!mapGeo || !D) return;
    const r = mapEl.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, { m, P } = mapGeo, N = D.N;
    const radiusSquared = 16 * 16, tieTolerance = 1e-6;
    let best = null, bestDistance = radiusSquared, highlighted = null, highlightedDistance = radiusSquared;
    for (let k = 0; k < D.T; k++) for (let i = 0; i < N; i++) {
      const dx = m.X(P[(k * N + i) * 2]) - px, dy = m.Y(P[(k * N + i) * 2 + 1]) - py;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) { bestDistance = distance; best = { g: k, i }; }
      if (k === gen && distance < highlightedDistance) {
        highlightedDistance = distance;
        highlighted = { g: k, i };
      }
    }
    if (highlighted && highlightedDistance - bestDistance <= tieTolerance) best = highlighted;
    if (best) { sel = best; gen = best.g; }
  }
  function pick(g, i) { sel = { g, i }; gen = g; }

  // keyboard path to a selection: an index in the current generation, or its best or worst member
  let pickNo = $state(1);
  function pickExtreme(best) {
    if (!D) return;
    let k = 0;
    for (let q = 1; q < D.N; q++) { const f = D.fitness[gen * D.N + q], v = D.fitness[gen * D.N + k]; if (best ? f > v : f < v) k = q; }
    pick(gen, k);
  }
  function pickIndex(e) {
    e.preventDefault();
    if (D && Number.isInteger(pickNo) && pickNo >= 1 && pickNo <= D.N) pick(gen, pickNo - 1);
  }

  // field hover
  function onFieldMove(e) {
    if (!fieldGeo || !D) return;
    const r = fieldEl.getBoundingClientRect(), { m, cw, ch, b } = fieldGeo;
    const [x, y] = m.inv(e.clientX - r.left, e.clientY - r.top);
    const ix = Math.floor((x - b.x0) / cw), iy = Math.floor((y - b.y0) / ch), G = D.grid;
    if (ix < 0 || iy < 0 || ix >= G || iy >= G || !D.windows[win].count[iy * G + ix]) { hover = null; return; }
    // the field is redrawn only when the hovered cell changes; within a cell only the tooltip moves
    if (hover?.key || hover?.ix !== ix || hover?.iy !== iy) hover = { ix, iy };
    tip = { px: e.clientX - r.left, py: e.clientY - r.top };
  }
  // keyboard inspection of the field: arrows move to the next cell with data in that direction
  const hasData = (ix, iy) => ix >= 0 && iy >= 0 && ix < D.grid && iy < D.grid && D.windows[win].count[iy * D.grid + ix] > 0;
  function showCell(ix, iy) {
    const { m, cw, ch, b } = fieldGeo;
    hover = { ix, iy, key: true };
    tip = { px: m.X(b.x0 + (ix + 0.5) * cw), py: m.Y(b.y0 + (iy + 0.5) * ch) };
  }
  function nearestCell() {
    const G = D.grid, c = (G - 1) / 2;
    let best = null, bd = Infinity;
    for (let iy = 0; iy < G; iy++) for (let ix = 0; ix < G; ix++) {
      const d = (ix - c) ** 2 + (iy - c) ** 2;
      if (hasData(ix, iy) && d < bd) { bd = d; best = [ix, iy]; }
    }
    return best;
  }
  function onFieldKey(e) {
    if (!fieldGeo || !D || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") { if (hover) { hover = null; e.preventDefault(); } return; }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!step) return;
    e.preventDefault();  // the arrows inspect cells here instead of changing the generation
    if (!hover || !hasData(hover.ix, hover.iy)) { const c = nearestCell(); if (c) showCell(...c); return; }
    let { ix, iy } = hover;
    do { ix += step[0]; iy += step[1]; } while (ix >= 0 && iy >= 0 && ix < D.grid && iy < D.grid && !hasData(ix, iy));
    if (hasData(ix, iy)) showCell(ix, iy);
  }
  const cellInfo = $derived.by(() => {
    if (!hover || !D) return null;
    const W = D.windows[win], k = hover.iy * D.grid + hover.ix;
    return { count: W.count[k], nt: W.n_trans[k], disp: W.disp[k], tier: W.tier[k] };
  });
  function seekCurve(e) {
    if (!D) return;
    const r = curveEl.getBoundingClientRect(), padL = 40, padR = 12;
    const f = (e.clientX - r.left - padL) / (r.width - padL - padR);
    gen = Math.max(0, Math.min(D.T - 1, Math.round(f * (D.T - 1))));
  }

  const algoOpts = $derived(Object.keys(t.algos).map((k) => ({ v: k, label: t.algos[k], disabled: (k.startsWith("ga-") && !moons) || (task === "mnist" && k === "cma") })));
  const kpis = $derived(D ? ["mean_displacement", "spread", "occupied", "stable_cells"].map((k) => ({
    k, label: t.kpi[k], value: k === "occupied" ? `${Math.round(D.summary[k] * 100)}%` : k === "stable_cells" ? D.summary[k] : D.summary[k].toFixed(2),
    help: t.kpiHelp[k].replace("{n}", D.summary.eligible_cells) })) : []);
  const stops = (f, n = 8) => Array.from({ length: n }, (_, i) => f(i / (n - 1))).join(",");
</script>

<svelte:window onkeydown={onKey} />

<Backdrop {dark} />

<div class="mx-auto max-w-[1480px] px-4 sm:px-6 py-6">
  <!-- header -->
  <header class="flex items-start justify-between gap-6 mb-6">
    <div class="max-w-3xl">
      <div class="text-xs font-semibold uppercase flex items-center gap-3" style="color:var(--muted)"><a href="/" class="hover:underline" style="color:var(--accent)">kavinsky.net</a><span aria-hidden="true">/</span><span class="hidden sm:inline">Beyond Fitness Curves</span></div>
      <h1 class="brand-h1 text-2xl sm:text-4xl font-semibold mt-2">{t.title}</h1>
      <p class="muted mt-2 leading-relaxed">{t.subtitle}</p>
    </div>
    <div class="flex gap-2 shrink-0">
      <button class="card px-3 py-2 text-sm font-semibold" onclick={() => (lang = lang === "pt" ? "en" : "pt")} aria-label={t.language}>{lang === "pt" ? "EN" : "PT"}</button>
      <button class="card px-3 py-2 text-sm" onclick={() => (dark = !dark)} aria-label={t.theme}>{dark ? "☀" : "☾"}</button>
    </div>
  </header>

  <div class="grid gap-5 lg:grid-cols-[300px_1fr]">
    <!-- sidebar -->
    <aside class="card p-5 space-y-5 h-fit lg:sticky lg:top-4">
      <Field label={t.task}><Seg small wrap bind:value={task} options={Object.keys(t.tasks).map((k) => ({ v: k, label: t.tasks[k] }))} /></Field>
      <Field label={t.algo} hint={!moons || task === "mnist" ? t.algoNote : ""}>
        <Seg vertical bind:value={algo} options={algoOpts} />
      </Field>
      <Field label={t.seed}><Seg small bind:value={seed} options={["42", "7", "123"].map((s) => ({ v: s, label: s }))} /></Field>
      <hr style="border-color:var(--line)" />
      <Field label={t.color}><Seg small bind:value={color} options={Object.keys(t.colors).map((k) => ({ v: k, label: t.colors[k] }))} /></Field>
      <Field label={t.window} hint={windowHint}><Seg small wrap bind:value={win} options={Object.keys(t.windows).map((k) => ({ v: k, label: t.windows[k] }))} /></Field>
      <Field label={t.markers}><Seg small bind:value={markers} options={Object.keys(t.markersOpt).map((k) => ({ v: k, label: t.markersOpt[k] }))} /></Field>
      <Field label={t.shade}><Seg small bind:value={shade} options={Object.keys(t.shades).map((k) => ({ v: k, label: t.shades[k] }))} /></Field>
      <label class="switch flex items-center justify-between gap-3 text-sm font-medium cursor-pointer select-none">
        <span>{t.flow}{#if markers !== "hex"}<span class="muted text-xs"> ({t.markersOpt.hex})</span>{/if}</span>
        <input type="checkbox" bind:checked={flow} class="peer sr-only" />
        <span class="track relative h-6 w-11 rounded-full transition peer-checked:[&>i]:translate-x-5" style="background:{flow ? 'var(--color-teal)' : 'var(--line)'}"><i class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition" style="transform:translateX({flow ? 20 : 0}px)"></i></span>
      </label>
    </aside>

    <!-- main -->
    <main class="space-y-5 min-w-0">
      <!-- KPIs -->
      <div class="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {#each kpis as k}
          <div class="card px-4 py-3" title={k.help}>
            <div class="text-[11px] font-semibold uppercase tracking-wider muted">{k.label}</div>
            <div class="text-2xl font-bold mt-0.5">{k.value}</div>
            <div class="text-[11px] muted leading-tight mt-0.5">{k.help}</div>
          </div>
        {/each}
      </div>

      <!-- canvases -->
      <div class="grid gap-5 xl:grid-cols-2 relative">
        {#if status !== "ok"}
          <div class="absolute inset-0 z-10 grid place-items-center rounded-2xl text-sm muted" style="background:color-mix(in srgb,var(--bg) 70%,transparent)">{status === "error" ? t.error : t.loading}</div>
        {/if}
        <section class="card p-4">
          <h2 class="font-semibold">{t.map}</h2>
          <p class="text-sm muted mb-3">{t.mapSub}</p>
          <canvas bind:this={mapEl} class="w-full aspect-square rounded-xl cursor-crosshair" style="background:var(--canvas);border:1px solid var(--line)" onclick={onMapClick}></canvas>
          <div class="mt-3 text-xs muted">
            {#if color === "gen"}
              <div class="flex items-center gap-2"><span>{t.generation(0)}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => viridis(x))})"></span><span>{t.generation(lastGen)}</span></div>
            {:else}
              <div class="flex items-center gap-2"><span>{t.legendFitRed}</span><span class="h-2.5 flex-1 rounded-full" style="background:linear-gradient(90deg,{stops((x) => fitColor(x * 0.69), 6)},{stops((x) => fitColor(0.71 + x * 0.29), 4)})"></span><span>{t.legendFitGreen}</span></div>
            {/if}
          </div>
          <form class="mt-3 flex flex-wrap items-center gap-2 text-sm" onsubmit={pickIndex}>
            <label class="inline-flex items-center gap-2">{t.pickLabel}
              <input type="number" min="1" max={D ? D.N : 50} step="1" bind:value={pickNo} aria-describedby="pick-hint"
                class="w-16 rounded-lg px-2 py-1 tabular-nums" style="background:var(--canvas);border:1px solid var(--line);color:var(--fg)" />
            </label>
            <button type="submit" class="card px-3 py-1">{t.pickGo}</button>
            <span id="pick-hint" class="text-xs muted">{t.pickHint(gen, D ? D.N : 50)}</span>
            <span class="flex gap-2 sm:ml-auto">
              <button type="button" class="card px-3 py-1" onclick={() => pickExtreme(true)}>{t.sel.best}</button>
              <button type="button" class="card px-3 py-1" onclick={() => pickExtreme(false)}>{t.sel.worst}</button>
            </span>
          </form>
        </section>
        <section class="card p-4">
          <h2 class="font-semibold">{t.field}</h2>
          <p class="text-sm muted mb-3">{t.fieldSub}</p>
          <div class="relative">
            <canvas bind:this={fieldEl} class="w-full aspect-square rounded-xl" style="background:var(--canvas);border:1px solid var(--line)"
              tabindex="0" role="application" aria-label={t.fieldKeys} aria-describedby="cell-live"
              onpointermove={onFieldMove} onpointerleave={() => { if (!hover?.key) hover = null; }}
              onkeydown={onFieldKey} onblur={() => { if (hover?.key) hover = null; }}></canvas>
            <div id="cell-live" class="sr-only" aria-live="polite">{#if hover?.key && cellInfo}{t.cellAt(hover.ix, hover.iy)}. {cellInfo.count} {t.segments}, {cellInfo.nt} {t.transitions}. {t.dispersion}: {cellInfo.disp == null ? "–" : cellInfo.disp.toFixed(2)}. {t.evidence}: {cellInfo.tier === 3 ? t.tier3 : cellInfo.tier === 2 ? t.tier2 : t.tier1}.{/if}</div>
            {#if hover && cellInfo}
              <div class="pointer-events-none absolute z-20 rounded-lg px-3 py-2 text-xs shadow-lg" style="left:{Math.min(tip.px + 14, 9999)}px;top:{tip.py + 14}px;background:var(--fg);color:var(--bg);max-width:220px">
                <div class="font-semibold mb-0.5">{t.cell}</div>
                <div>{cellInfo.count} {t.segments} · {cellInfo.nt} {t.transitions}</div>
                <div>{t.dispersion}: {cellInfo.disp == null ? "–" : cellInfo.disp.toFixed(2)}</div>
                <div>{t.evidence}: {cellInfo.tier === 3 ? t.tier3 : cellInfo.tier === 2 ? t.tier2 : t.tier1}</div>
              </div>
            {/if}
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs muted">
            <span class="inline-flex items-center gap-1.5"><svg width="26" height="10"><line x1="2" y1="5" x2="20" y2="5" stroke={dark ? "#f4f6f8" : "#14130f"} stroke-width="2.2" stroke-linecap="round" /><path d="M24 5 L17 1.5 L17 8.5 Z" fill={dark ? "#f4f6f8" : "#14130f"} /></svg>{t.tier3}</span>
            <span class="inline-flex items-center gap-1.5"><svg width="26" height="10"><line x1="2" y1="5" x2="20" y2="5" stroke="#8fa0ab" stroke-width="1.4" stroke-linecap="round" /><path d="M24 5 L17 2 L17 8 Z" fill="#8fa0ab" /></svg>{t.tier2}</span>
            <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-5 rounded-sm" style="background:rgba(42,157,143,.25)"></span>{t.tier1}</span>
          </div>
          <p class="text-xs muted mt-2 leading-snug">{hover ? "" : t.hoverHint + " · "}{t.tierHelp}</p>
        </section>
      </div>

      <!-- selected individual -->
      {#if sel && D}
        <Detail {D} {sel} w={wsel} data={dataset} {wfail} {t} {dark} onpick={pick} ongoto={(g) => (gen = g)} onclear={() => (sel = null)} />
      {:else if D}
        <div class="card px-5 py-4 text-sm muted flex items-center gap-3"><span class="text-lg">☝</span>{t.sel.empty}</div>
      {/if}

      <!-- timeline -->
      <section class="card p-4">
        <div class="flex flex-wrap items-center gap-3 mb-3">
          <button class="h-10 w-10 grid place-items-center rounded-full text-lg" style="background:var(--accent);color:var(--accent-fg)" onclick={togglePlay} aria-label={playing ? t.pause : t.play} title="{playing ? t.pause : t.play} ({t.spaceKey})">{playing ? "❚❚" : "▶"}</button>
          <div class="font-semibold tabular-nums min-w-28">{t.generation(gen)} <span class="muted font-normal">{t.of} {lastGen}</span></div>
          <input type="range" min="0" max={lastGen} bind:value={gen} class="slim flex-1 min-w-48" aria-label={t.generationLabel} />
          <fieldset class="flex items-center gap-2 text-xs muted"><legend class="float-left mr-2 self-center">{t.speed}</legend><Seg small bind:value={speed} options={["1", "2", "4"].map((s) => ({ v: s, label: s + "×" }))} /></fieldset>
        </div>
        <div class="flex items-center justify-between text-xs muted mb-1">
          <span>{t.fitness}</span>
          <span class="inline-flex gap-3"><span><i class="inline-block h-0.5 w-4 align-middle mr-1" style="background:#2a9d8f"></i>{t.best}</span><span><i class="inline-block h-0.5 w-4 align-middle mr-1" style="background:#f4a261"></i>{t.mean}</span></span>
        </div>
        <canvas bind:this={curveEl} class="w-full h-40 cursor-pointer" onpointerdown={(e) => { seekCurve(e); e.currentTarget.setPointerCapture(e.pointerId); }} onpointermove={(e) => e.buttons && seekCurve(e)}></canvas>
      </section>

      <!-- reading guide -->
      <details class="card p-5" open>
        <summary class="font-semibold cursor-pointer">{t.reading}</summary>
        <ul class="mt-3 space-y-2 text-sm leading-relaxed list-disc pl-5">
          {#each t.read as r}<li>{r}</li>{/each}
        </ul>
        <p class="text-xs muted mt-4 leading-relaxed">{t.about}</p>
      </details>

      <footer class="text-xs muted pb-6">
        {t.links}:
        <a class="underline" href="https://github.com/zzFernando/beyond-fitness-curves" target="_blank" rel="noopener">beyond-fitness-curves</a> ·
        <a class="underline" href="https://doi.org/10.5281/zenodo.24443810" target="_blank" rel="noopener">Zenodo</a>
      </footer>
    </main>
  </div>
</div>
