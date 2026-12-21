<script>
  import { wideLayout } from "./device.js";
  import { confCell, divColor } from "./mnist.js";
  import { confusionRows } from "./canvasText.js";

  let { D, w, data, ev, t, dark, side = false } = $props();
  const s = $derived(t.sel), m = $derived(t.mnist), hid = $derived(D.hid);
  let filtersEl, outEl, confEl, onlyWrong = $state(false), ex = $state(0);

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
    ctx.font = `${wideLayout?.matches === false ? 12 : 11}px Inter, sans-serif`; ctx.textAlign = "center"; ctx.fillStyle = dark ? "#8a919c" : "#6f6b60";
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
    ctx.font = `${wideLayout?.matches === false ? 12 : 11}px Inter, sans-serif`; ctx.textAlign = "center";
    for (let c = 0; c < 10; c++) { ctx.fillStyle = dark ? "#8a919c" : "#6f6b60"; ctx.fillText(String(c), ml + c * cell + cell / 2, 14); ctx.fillText(String(c), 12, mt + c * cell + cell / 2 + 4); }
    for (let r = 0; r < 10; r++) {
      let tot = 0; for (let c = 0; c < 10; c++) tot += ev.conf[r * 10 + c];
      for (let c = 0; c < 10; c++) {
        const v = ev.conf[r * 10 + c], f = tot ? v / tot : 0, diag = r === c;
        const cc = confCell(f, diag, dark);
        ctx.fillStyle = cc.fill;
        ctx.fillRect(ml + c * cell + 1, mt + r * cell + 1, cell - 2, cell - 2);
        ctx.fillStyle = cc.text; ctx.textAlign = "center";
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

  // one example digit, drawn at 28 x 28 and scaled by CSS
  function digit(canvas, p) {
    const draw = ({ k, dark, raw }) => {
      const ctx = canvas.getContext("2d"), img = ctx.createImageData(28, 28);
      for (let q = 0; q < 784; q++) { const v = dark ? raw[k * 784 + q] : 255 - raw[k * 784 + q]; img.data.set([v, v, v, 255], q * 4); }
      ctx.putImageData(img, 0, 0);
    };
    draw(p);
    return { update: draw };
  }
</script>

<div class="grid gap-6 {side ? '' : 'lg:grid-cols-2'}">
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
      <canvas bind:this={confEl} role="img" aria-label={t.canvasText.conf} class="w-full max-w-md rounded-xl p-2" style="background:var(--canvas);border:1px solid var(--line)"></canvas>
      <table class="sr-only">
        <caption>{t.canvasText.confCaption}</caption>
        <thead><tr><th scope="col">{t.canvasText.trueDigit}</th>{#each confusionRows(ev.conf)[0] as _, c}<th scope="col">{t.canvasText.answer} {c}</th>{/each}</tr></thead>
        <tbody>{#each confusionRows(ev.conf) as row, r}<tr><th scope="row">{r}</th>{#each row as v}<td>{v}</td>{/each}</tr>{/each}</tbody>
      </table>
    </div>
    <div>
      <div class="flex items-center justify-between mb-1">
        <h3 class="font-semibold">{m.examples}</h3>
        <button class="card px-3 py-1 text-xs" onclick={() => (onlyWrong = !onlyWrong)}>{onlyWrong ? m.all : m.onlyWrong}</button>
      </div>
      <p class="text-sm muted mb-2">{m.exSub}</p>
      <div class="grid gap-1.5 rounded-xl p-2" style="grid-template-columns:repeat(auto-fill,minmax(44px,1fr));background:var(--canvas);border:1px solid var(--line)">
        {#each shown as k (k)}
          {@const bad = ev.pred[k] !== data.y[k]}
          <button class="flex flex-col items-center rounded-md p-0.5" aria-pressed={k === ex} aria-label={m.exLabel(ev.pred[k], data.y[k])} onclick={() => (ex = k)}
            style="border:{k === ex ? '3px solid #2a9d8f' : bad ? '2px solid var(--danger)' : '1px solid var(--line)'}">
            <canvas use:digit={{ k, dark, raw: data.raw }} width="28" height="28" class="w-full aspect-square" style="image-rendering:pixelated"></canvas>
            <span class="text-xs tabular-nums" style="color:{bad ? 'var(--danger)' : 'var(--muted)'}">{ev.pred[k]}</span>
          </button>
        {/each}
      </div>
      {#if shown.length}
        <div class="mt-3">
          <div class="text-xs muted mb-1">{m.probs} · {m.truth} <b>{data.y[ex]}</b></div>
          <div class="flex items-end gap-1" style="height:88px">
            {#each Array(10) as _, c}
              {@const p = ev.probs[ex * 10 + c]}
              <div class="flex-1 flex flex-col items-center justify-end">
                <div class="w-full rounded-sm" style="height:{Math.max(2, Math.round(p * 56))}px;background:{c === data.y[ex] ? '#2a9d8f' : '#8fa0ab'}"></div>
                <span class="text-xs mt-0.5">{c}</span>
                <span class="text-[11px] muted tabular-nums">{Math.round(p * 100)}</span>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>
</div>
