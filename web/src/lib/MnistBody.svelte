<script>
  import { divColor } from "./mnist.js";

  let { D, w, data, ev, t, dark } = $props();
  const s = $derived(t.sel), m = $derived(t.mnist), hid = $derived(D.hid);
  let filtersEl, outEl, confEl, sampleEl, onlyWrong = $state(false), ex = $state(0);

  const TILE = 28, GAP = 2;
  $effect(() => { // hidden-unit receptive fields
    const cols = hid === 16 ? 8 : 4, rows = hid / cols, W = cols * (TILE + GAP) - GAP, H = rows * (TILE + GAP) - GAP;
    filtersEl.width = W; filtersEl.height = H;
    const ctx = filtersEl.getContext("2d"); ctx.fillStyle = dark ? "#0c1016" : "#fbfaf7"; ctx.fillRect(0, 0, W, H);
    let mx = 0; for (let k = 0; k < 784 * hid; k++) mx = Math.max(mx, Math.abs(w[k]));
    for (let j = 0; j < hid; j++) {
      const img = ctx.createImageData(TILE, TILE);
      for (let p = 0; p < 784; p++) { const c = divColor(w[p * hid + j], mx, dark); img.data.set([...c, 255], p * 4); }
      ctx.putImageData(img, (j % cols) * (TILE + GAP), Math.floor(j / cols) * (TILE + GAP));
    }
  });

  $effect(() => { // hidden -> digit weights
    const cell = 26, ml = 24, mt = 20, W = ml + 10 * cell + 4, H = mt + hid * cell + 4, dpr = 2;
    outEl.width = W * dpr; outEl.height = H * dpr; outEl.style.aspectRatio = `${W}/${H}`;
    const ctx = outEl.getContext("2d"); ctx.scale(dpr, dpr);
    ctx.fillStyle = dark ? "#0c1016" : "#fbfaf7"; ctx.fillRect(0, 0, W, H);
    const o = 784 * hid; let mx = 0; for (let k = o; k < o + hid * 10; k++) mx = Math.max(mx, Math.abs(w[k]));
    ctx.font = "11px Inter, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = dark ? "#8a919c" : "#6f6b60";
    for (let c = 0; c < 10; c++) ctx.fillText(String(c), ml + c * cell + cell / 2, 13);
    ctx.textAlign = "right";
    for (let j = 0; j < hid; j++) {
      ctx.fillStyle = dark ? "#8a919c" : "#6f6b60"; ctx.fillText(String(j + 1), ml - 6, mt + j * cell + cell / 2 + 4);
      for (let c = 0; c < 10; c++) { ctx.fillStyle = `rgb(${divColor(w[o + j * 10 + c], mx, dark)})`; ctx.fillRect(ml + c * cell + 1, mt + j * cell + 1, cell - 2, cell - 2); }
    }
  });

  $effect(() => { // confusion matrix
    const cell = 34, ml = 26, mt = 24, W = ml + 10 * cell + 4, H = mt + 10 * cell + 4, dpr = 2;
    confEl.width = W * dpr; confEl.height = H * dpr; confEl.style.aspectRatio = `${W}/${H}`;
    const ctx = confEl.getContext("2d"); ctx.scale(dpr, dpr);
    ctx.fillStyle = dark ? "#0c1016" : "#fbfaf7"; ctx.fillRect(0, 0, W, H);
    ctx.font = "11px Inter, sans-serif"; ctx.textAlign = "center";
    for (let c = 0; c < 10; c++) { ctx.fillStyle = dark ? "#8a919c" : "#6f6b60"; ctx.fillText(String(c), ml + c * cell + cell / 2, 14); ctx.fillText(String(c), 12, mt + c * cell + cell / 2 + 4); }
    for (let r = 0; r < 10; r++) {
      let tot = 0; for (let c = 0; c < 10; c++) tot += ev.conf[r * 10 + c];
      for (let c = 0; c < 10; c++) {
        const v = ev.conf[r * 10 + c], f = tot ? v / tot : 0, diag = r === c;
        ctx.fillStyle = diag ? `rgba(42,157,143,${0.1 + 0.8 * f})` : `rgba(214,40,40,${Math.min(0.85, f * 2.2)})`;
        ctx.fillRect(ml + c * cell + 1, mt + r * cell + 1, cell - 2, cell - 2);
        ctx.fillStyle = f > 0.55 ? "#fff" : dark ? "#eef1f5" : "#14130f"; ctx.textAlign = "center";
        ctx.fillText(v ? String(v) : "", ml + c * cell + cell / 2, mt + r * cell + cell / 2 + 4);
      }
    }
  });

  const shown = $derived.by(() => {
    const out = [];
    for (let k = 0; k < data.n && out.length < 24; k++) if (!onlyWrong || ev.pred[k] !== data.y[k]) out.push(k);
    return out;
  });
  $effect(() => { if (!shown.includes(ex)) ex = shown[0] ?? 0; });

  const COLS = 12, T = 3 * 28 + 10;
  $effect(() => { // example digits with the network's answer
    const rows = Math.ceil(shown.length / COLS) || 1, W = COLS * T, H = rows * (T + 14), dpr = 2;
    sampleEl.width = W * dpr; sampleEl.height = H * dpr; sampleEl.style.aspectRatio = `${W}/${H}`;
    const ctx = sampleEl.getContext("2d"); ctx.scale(dpr, dpr); ctx.fillStyle = dark ? "#0c1016" : "#fbfaf7"; ctx.fillRect(0, 0, W, H);
    const tmp = document.createElement("canvas"); tmp.width = tmp.height = 28; const tc = tmp.getContext("2d");
    shown.forEach((k, q) => {
      const img = tc.createImageData(28, 28);
      for (let p = 0; p < 784; p++) { const v = dark ? data.raw[k * 784 + p] : 255 - data.raw[k * 784 + p]; img.data.set([v, v, v, 255], p * 4); }
      tc.putImageData(img, 0, 0);
      const x = (q % COLS) * T + 5, y = Math.floor(q / COLS) * (T + 14) + 4, bad = ev.pred[k] !== data.y[k];
      ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, x, y, 84, 84);
      ctx.strokeStyle = k === ex ? "#2a9d8f" : bad ? "#d62828" : dark ? "rgba(255,255,255,.1)" : "#d8d4ca"; ctx.lineWidth = k === ex ? 3 : bad ? 2 : 1; ctx.strokeRect(x - 1, y - 1, 86, 86);
      ctx.fillStyle = bad ? "#d62828" : dark ? "#8a919c" : "#6f6b60"; ctx.font = "11px Inter, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(String(ev.pred[k]), x + 42, y + 98);
    });
  });
  function pickSample(e) {
    const r = sampleEl.getBoundingClientRect(), X = ((e.clientX - r.left) / r.width) * COLS * T, Y = ((e.clientY - r.top) / r.height) * (Math.ceil(shown.length / COLS) * (T + 14));
    const q = Math.floor(Y / (T + 14)) * COLS + Math.floor(X / T);
    if (q >= 0 && q < shown.length) ex = shown[q];
  }
</script>

<div class="grid gap-6 lg:grid-cols-2">
  <div class="space-y-5 min-w-0">
    <div>
      <h3 class="font-semibold">{m.filters}</h3>
      <p class="text-sm muted mb-2">{m.filtersSub}</p>
      <canvas bind:this={filtersEl} class="w-full rounded-xl p-2" style="image-rendering:pixelated;background:var(--canvas);border:1px solid var(--line)"></canvas>
    </div>
    <div>
      <h3 class="font-semibold">{m.out}</h3>
      <p class="text-sm muted mb-2">{m.outSub}</p>
      <canvas bind:this={outEl} class="w-full rounded-xl p-2" style="max-width:20rem;background:var(--canvas);border:1px solid var(--line)"></canvas>
    </div>
  </div>
  <div class="space-y-5 min-w-0">
    <div>
      <h3 class="font-semibold">{m.confusion}</h3>
      <p class="text-sm muted mb-2">{m.confSub}</p>
      <canvas bind:this={confEl} class="w-full max-w-md rounded-xl p-2" style="background:var(--canvas);border:1px solid var(--line)"></canvas>
    </div>
    <div>
      <div class="flex items-center justify-between mb-1">
        <h3 class="font-semibold">{m.examples}</h3>
        <button class="card px-3 py-1 text-xs" onclick={() => (onlyWrong = !onlyWrong)}>{onlyWrong ? m.all : m.onlyWrong}</button>
      </div>
      <p class="text-sm muted mb-2">{m.exSub}</p>
      <canvas bind:this={sampleEl} class="w-full rounded-xl cursor-pointer" style="background:var(--canvas);border:1px solid var(--line)" onclick={pickSample}></canvas>
      {#if shown.length}
        <div class="mt-3">
          <div class="text-xs muted mb-1">{m.probs} · {m.truth} <b>{data.y[ex]}</b></div>
          <div class="flex items-end gap-1" style="height:72px">
            {#each Array(10) as _, c}
              {@const p = ev.probs[ex * 10 + c]}
              <div class="flex-1 flex flex-col items-center justify-end">
                <div class="w-full rounded-sm" style="height:{Math.max(2, Math.round(p * 56))}px;background:{c === data.y[ex] ? '#2a9d8f' : '#8fa0ab'}"></div>
                <span class="text-[10px] muted mt-0.5">{c}</span>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>
</div>
