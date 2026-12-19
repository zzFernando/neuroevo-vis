<script>
  import { drawTask, lossAcc } from "./draw.js";
  import { evaluateAsync } from "./evalClient.js";
  import MnistBody from "./MnistBody.svelte";
  import { extremeOf, rankInGeneration, sideFileNames } from "./runfile.js";

  // embedded: inside the detail sheet, which shows the title and supplies the card; side: in the
  // side panel from lg up, which is narrower than the page, so the blocks stay in one or two columns
  // features: the optional features of the run (runfile.js detectFeatures)
  // dfail: the 2D dataset could not be read or is malformed; local: a run opened from disk, whose
  // failures name its side files
  let { D, sel, features, w, data, wfail = false, dfail = false, local = false, t, dark, embedded = false, side = false, onpick, ongoto, onclear } = $props();
  const s = $derived(t.sel);
  let taskEl = $state();

  const N = $derived(D.N);
  const fit = $derived(D.fitness?.[sel.g * N + sel.i]);
  const rankGen = $derived(rankInGeneration(D, sel.g, sel.i));
  const fitnessHelp = $derived(D.run?.fitness ? s.fitnessDir(D.run.fitness.name, D.run.fitness.direction !== "minimize") : s.fitnessHelp);
  const topPct = $derived(Math.max(1, Math.round((1 - D.fitness_rank[sel.g * N + sel.i]) * 100)));
  const isMnist = $derived(D.hid !== undefined);
  let evFail = $state(false);
  // the network (and for MNIST its evaluation) is hidden when the run does not declare it or a side
  // file is missing; the decision map, when the run declares no 2D dataset or its file is missing
  const shown = $derived(isMnist ? features.mnist : features.network);
  const noW = $derived(wfail || evFail || !shown.on);
  const names = $derived(sideFileNames(D));
  const hiddenText = $derived(wfail ? (local ? t.local.unreadable(isMnist ? [names.weights_int8, names.mnist] : [names.weights]) : t.mnist.noWeights)
    : evFail ? t.mnist.evalFail : shown.reason === "file" ? t.local.missing(shown.files) : D.run ? s.noNetwork : s.noWeights);
  const decision = $derived(features.decision);
  // the decision map is drawn only from a dataset that was read and checked (App.svelte); an error
  // while evaluating or drawing hides it too, so the panel never stays in its loading state
  const dataOk = $derived(decision.on && !dfail);
  let drawFail = $state(false);
  $effect(() => { tag; drawFail = false; });
  // MNIST: evaluated in a worker; a result is kept only if it belongs to the current run and individual
  let ev = $state.raw(null);
  const tag = $derived(`${D.task}_${D.algo}_${D.seed}/${sel.g}/${sel.i}`);
  $effect(() => {
    ev = null; evFail = false;
    if (!isMnist || !w || !data) return;
    let live = true;
    const want = tag;
    evaluateAsync(data, w, D.hid, want).then(
      (r) => { if (live && r.tag === want) ev = r; },
      (e) => { console.error(e); if (live) evFail = true; },
    );
    return () => (live = false);
  });
  const metrics = $derived.by(() => {
    if (isMnist) return ev ? { acc: ev.acc } : null;
    if (!w || !data || !dataOk) return null;
    try { return lossAcc(w, data.X, data.y); } catch (e) { console.error(e); return { failed: true }; }
  });
  const decisionOn = $derived(dataOk && !metrics?.failed && !drawFail);
  const decisionText = $derived(dfail || metrics?.failed || drawFail ? (local ? t.local.unreadable([names.dataset]) : s.noWeights)
    : decision.reason === "file" ? t.local.missing(decision.files) : s.noDataset);
  let wrong = $state(0);

  // redraw when the canvas changes size; drawTask measures it and the device pixel ratio
  let taskSize = $state(0);
  $effect(() => {
    if (!taskEl) return;
    const ro = new ResizeObserver(() => taskSize++);
    ro.observe(taskEl);
    return () => ro.disconnect();
  });
  $effect(() => {
    taskSize;
    if (!w || !data || !dataOk || metrics?.failed || !taskEl) return;
    try { wrong = drawTask(taskEl, w, data, { bg: dark ? "#0c1016" : "#fbfaf7", dark }); } catch (e) { console.error(e); drawFail = true; }
  });

  // parent (recorded only by SimpleGA)
  const parent = $derived.by(() => {
    if (!D.parent) return { kind: "algo" };
    if (sel.g === 0) return { kind: "init" };
    return { kind: "ok", g: sel.g - 1, i: D.parent[sel.g * N + sel.i] };
  });
  function pickExtreme(best) {
    onpick(sel.g, extremeOf(D, sel.g, best));
  }

  // network drawing
  const wmax = $derived(w ? Math.max(...Array.from(w, Math.abs)) : 1);
  const col = (v) => (v < 0 ? "#2b6cb0" : "#c0392b");
  const ex = (v) => ({ stroke: col(v), "stroke-opacity": 0.12 + 0.88 * Math.min(1, Math.abs(v) / wmax), "stroke-width": 0.4 + 3.2 * Math.min(1, Math.abs(v) / wmax) });
  const Hy = (h) => 22 + h * 16.4, IN = [{ x: 34, y: 100 }, { x: 34, y: 208 }], OUT = { x: 396, y: 154 }, HX = 215;
</script>

<section class={embedded ? "" : "card p-5"}>
  <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
    <div>
      {#if !embedded}<h2 class="font-semibold text-lg">{s.individual(sel.i, sel.g)}</h2>{/if}
      <div class="text-sm muted">{D.run?.title ?? `${t.tasks[D.task] ?? D.task} · ${t.algos[D.algo] ?? D.algo}`} · {t.seed} {D.seed}</div>
    </div>
    <div class="flex flex-wrap gap-2 text-sm">
      <button class="card px-3 py-1.5" onclick={() => pickExtreme(true)}>{s.best}</button>
      <button class="card px-3 py-1.5" onclick={() => pickExtreme(false)}>{s.worst}</button>
      <button class="card px-3 py-1.5" onclick={() => ongoto(sel.g)}>{s.goto}</button>
      <button class="card px-3 py-1.5" onclick={onclear}>{s.clear}</button>
    </div>
  </div>

  <div class="grid grid-cols-2 {side ? '' : 'lg:grid-cols-4'} gap-3 mb-5">
    <div class="rounded-xl p-3" style="background:var(--bg);border:1px solid var(--line)" title={fitnessHelp}>
      <div class="text-[11px] font-semibold uppercase tracking-wider muted">{s.fitness}</div>
      <div class="text-xl font-bold tabular-nums">{fit === undefined ? s.na : fit.toFixed(3)}</div>
      {#if D.run?.fitness}<div class="fitness-name text-[11px] muted leading-tight mt-0.5">{fitnessHelp}</div>{/if}
    </div>
    <div class="rounded-xl p-3" style="background:var(--bg);border:1px solid var(--line)">
      <div class="text-[11px] font-semibold uppercase tracking-wider muted">{s.rankGen}</div>
      <div class="text-xl font-bold tabular-nums">{rankGen}<span class="text-sm muted font-normal"> / {N}</span></div>
    </div>
    <div class="rounded-xl p-3" style="background:var(--bg);border:1px solid var(--line)">
      <div class="text-[11px] font-semibold uppercase tracking-wider muted">{s.rankRun}</div>
      <div class="text-xl font-bold">{s.topPct(topPct)}</div>
    </div>
    {#if !noW && (isMnist || decisionOn)}
    <div class="rounded-xl p-3" style="background:var(--bg);border:1px solid var(--line)" title={isMnist ? t.mnist.accHelp : s.accHelp}>
      <div class="text-[11px] font-semibold uppercase tracking-wider muted">{s.accuracy}</div>
      <div class="text-xl font-bold tabular-nums">{metrics ? (metrics.acc * 100).toFixed(1) + "%" : "…"}</div>
    </div>
    {/if}
  </div>

  {#if noW}
    <div class="rounded-xl p-4 text-sm muted" style="background:var(--bg);border:1px solid var(--line)">{hiddenText}</div>
  {:else if !w || ((isMnist || decisionOn) && !data) || (isMnist && !ev)}
    <div class="py-10 text-center muted text-sm">{s.loading}</div>
  {:else if isMnist}
    <MnistBody {D} {w} {data} {ev} {t} {dark} {side} />
    <p class="text-xs muted mt-4">{t.mnist.quant}</p>
  {:else}
    <div class="grid gap-5 {side ? '' : 'lg:grid-cols-2'}">
      <div>
        <h3 class="font-semibold">{s.network}</h3>
        <p class="text-sm muted mb-2">{s.networkSub}</p>
        <svg viewBox="0 0 430 308" class="network-diagram w-full rounded-xl" style="background:var(--canvas);border:1px solid var(--line)" role="img" aria-label={s.network}>
          {#each IN as n, k}
            {#each Array(16) as _, h}
              <line x1={n.x} y1={n.y} x2={HX} y2={Hy(h)} {...ex(w[k * 16 + h])} />
            {/each}
          {/each}
          {#each Array(16) as _, h}
            <line x1={HX} y1={Hy(h)} x2={OUT.x} y2={OUT.y} {...ex(w[32 + h])} />
          {/each}
          {#each IN as n, k}
            <circle cx={n.x} cy={n.y} r="13" fill="var(--card)" stroke="var(--fg)" stroke-width="1.5" />
            <text x={n.x} y={n.y + 4} text-anchor="middle" font-size="12" fill="var(--fg)">{s.inputs[k]}</text>
          {/each}
          {#each Array(16) as _, h}
            <circle cx={HX} cy={Hy(h)} r="6.5" fill="var(--card)" stroke="var(--fg)" stroke-width="1.2" />
          {/each}
          <circle cx={OUT.x} cy={OUT.y} r="15" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8" />
          <text x={OUT.x} y={OUT.y + 4} text-anchor="middle" font-size="11" fill="var(--fg)">σ</text>
          <text class="network-output-label" x={OUT.x} y={OUT.y + 32} text-anchor="middle" font-size="11" fill="var(--muted)">{s.output}</text>
          <text x={HX} y="300" text-anchor="middle" font-size="11" fill="var(--muted)">tanh × 16</text>
        </svg>
      </div>
      <div>
        <h3 class="font-semibold">{s.task}</h3>
        {#if !decisionOn}
        <p class="decision-hidden rounded-xl p-4 mt-2 text-sm muted" style="background:var(--bg);border:1px solid var(--line)">{decisionText}</p>
        {:else}
        <p class="text-sm muted mb-2">{s.taskSub}</p>
        <canvas bind:this={taskEl} class="w-full aspect-[430/308] rounded-xl" style="background:var(--canvas);border:1px solid var(--line)"></canvas>
        <div class="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs muted">
          <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-full" style="background:#457b9d"></i>{s.class0}</span>
          <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-full" style="background:#f4a261"></i>{s.class1}</span>
          <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-full border-2" style="border-color:#d62828"></i>{s.wrong(wrong)}</span>
        </div>
        {/if}
      </div>
    </div>
  {/if}

  <div class="mt-5 text-sm flex flex-wrap items-center gap-3">
    <span class="font-semibold">{s.parent}:</span>
    {#if parent.kind === "ok"}
      <span class="muted">{s.individual(parent.i, parent.g)}</span>
      <button class="card px-3 py-1" onclick={() => onpick(parent.g, parent.i)}>{s.selectParent}</button>
    {:else}
      <span class="muted">{parent.kind === "init" ? s.noParent : s.noParentAlgo}</span>
    {/if}
  </div>
</section>
