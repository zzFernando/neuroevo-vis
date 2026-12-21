<script>
  import { onMount, untrack } from "svelte";
  import { wideLayout } from "./lib/device.js";
  import { T } from "./lib/i18n.js";
  import Backdrop from "./lib/Backdrop.svelte";
  import Header from "./lib/Header.svelte";
  import RunFilePicker from "./lib/RunFilePicker.svelte";
  import RunPanel from "./lib/RunPanel.svelte";
  import RunControls from "./lib/RunControls.svelte";
  import ReadingGuide from "./lib/ReadingGuide.svelte";
  import AboutRun from "./lib/AboutRun.svelte";
  import Sheet from "./lib/Sheet.svelte";
  import GenerationBar from "./lib/GenerationBar.svelte";
  import Detail from "./lib/Detail.svelte";
  import { readMnist, dequantize } from "./lib/mnist.js";
  import { publishedWeights2D, publishedWeightsRange, WEIGHTS_2D_COUNT } from "./lib/weights.js";
  import { TASKS, ALGOS, SEEDS, checkAgainstRun, decodeView, encodeView, indexedRuns, publishedRun } from "./lib/permalink.js";
  import { detectFeatures, droppedFiles, extremeOf, formatOpenError, MNIST_BYTES, openRunFiles, sideFileNames, validDataset } from "./lib/runfile.js";
  import { download, figureName, runStem } from "./lib/export.js";
  import { figureLayout, paintFigure } from "./lib/figure.js";
  import { svgContext } from "./lib/svgctx.js";
  import schema from "../../src/neuroevo_vis/run.schema.json";
  import { createRunResource, get } from "./lib/runResource.svelte.js";
  import { openRunUrl } from "./lib/runurl.js";
  import { PUBLISHED_VIEWER, STANDALONE } from "./lib/standalone.js";

  const WB = import.meta.env.VITE_WEIGHTS_BASE || "weights/";
  function initialLanguage() {
    try {
      const saved = localStorage.lang;
      if (saved === "pt" || saved === "en") return saved;
    } catch {}
    return navigator.language?.startsWith("pt") ? "pt" : "en";
  }

  let lang = $state(initialLanguage());
  let dark = $state(document.documentElement.classList.contains("dark"));
  const standalone = STANDALONE;
  const defaultRun = { task: "moons", algo: "ga", seed: "42" };
  let runs, indexReady = $state(false);
  let linked = $state.raw(null), linkedLocal = $state(false);
  let task = $state(defaultRun.task), algo = $state(defaultRun.algo), seed = $state(defaultRun.seed);
  let color = $state("gen"), win = $state("all"), markers = $state("hex"), flow = $state(true), ancestry = $state(false);
  let gen = $state(0), playing = $state(false), speed = $state("1");
  let compare = $state(false);
  let taskB = $state("moons"), algoB = $state("openes"), seedB = $state("42");
  let localB = $state.raw(null), openingB = $state(false), openErrorB = $state(null);
  let sel = $state(null), wbuf = $state(null), dataset = $state(null), wmn = $state(null), wmnFor = $state(""), wfail = $state(false);
  // dfail: the 2D dataset could not be read or is malformed; only the decision map is then hidden
  let dfail = $state(false);
  const wcache = new Map(), dcache = new Map();
  // A run opened from disk (runfile.js): { data, name, title, files, features }. It replaces the
  // published run chosen by task, algo and seed, which are kept so that closing it returns there.
  // Its side files are read from the File objects and never enter the caches of the published runs.
  let localMnist = null;  // the MNIST subset of the local run, read once
  let local = $state.raw(null), opening = $state(false), openError = $state(null), localCount = 0, localKey = $state("");
  const runKey = $derived(local ? localKey : `${task}_${algo}_${seed}`);
  const primary = createRunResource({
    source: () => ({ key: runKey, local, ready: indexReady && (!STANDALONE || !!local) }),
    initialStatus: "loading",
    onChange() {
      sel = null; wbuf = null; dataset = null; wmn = null; wfail = false; dfail = false;
    },
    onLoad() { playing = false; },
    onCommit(data, fromDisk, previous) {
      gen = previous ? Math.min(gen, data.T - 1) : data.T - 1;
      restoreLinked(data, fromDisk);
    },
  });
  const secondary = createRunResource({
    source: () => ({ key: localB ?? `${taskB}_${algoB}_${seedB}`, local: localB, ready: indexReady, active: compare && !STANDALONE }),
  });
  const D = $derived(primary.data), DB = $derived(secondary.data);
  const status = $derived(primary.status), statusB = $derived(secondary.status);
  const mnistRun = $derived(D?.hid !== undefined);
  const features = $derived(D ? (local ? local.features : detectFeatures(D)) : null);
  let openRequest;
  const readRunFiles = (list) => openRunFiles(list, schema).catch(() => ({ error: { code: "read" } }));
  async function openFiles(list) {
    if (!list.length || opening) return;
    const request = openRequest = new AbortController();
    opening = true; openError = null;
    const opened = await readRunFiles(list);
    if (request.signal.aborted) return;
    opening = false;
    if (opened.error) {
      openError = opened.error;
      if (!wide) openControls();  // the message is shown with the run controls
      return;
    }
    playing = false;
    if (linked && !linked.local) linked = null;  // a link to a published run does not apply here
    showOpened(opened);
  }
  function showOpened(opened) {
    localKey = `local${++localCount}`;
    local = opened;
    controlsOpen = false;
  }
  function closeLocal() {
    openRequest?.abort();
    opening = false;
    linked = null;
    local = null;
    openError = null;
  }
  async function openAddress(view) {
    const request = openRequest = new AbortController();
    opening = true;
    const opened = await openRunUrl(view.url, schema, request.signal).catch(() => ({ error: { code: "fetch" } }));
    if (request.signal.aborted) return;
    opening = false;
    if (opened.error) {
      openError = opened.error;
      linked = null;
      if (!wide) openControls();
      return;
    }
    showOpened(opened);
  }
  // drag and drop of files or a folder anywhere on the page
  let dragDepth = 0, dragging = $state(false);
  const carriesFiles = (e) => e.dataTransfer?.types?.includes("Files");
  function onDragEnter(e) { if (!carriesFiles(e)) return; e.preventDefault(); dragDepth++; dragging = true; }
  function onDragLeave(e) { if (!carriesFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; dragging = false; } }
  function onDragOver(e) { if (carriesFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }
  function onDrop(e) {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    dragDepth = 0; dragging = false;
    // the entries of the drop must be taken before the handler returns
    droppedFiles(e.dataTransfer).then(openFiles, () => { openError = { code: "read" }; });
  }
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

  // below lg the run controls live in a bottom sheet and the long texts start collapsed
  let wide = $state(wideLayout.matches), controlsOpen = $state(false), controlsButton = $state();
  // below lg the selected individual is shown in a sheet: a non-modal peek above the generation
  // bar, which keeps the map and the bar usable, or expanded to a modal sheet
  let detailExpanded = $state(false), detailOpener = $state(null), barHeight = $state(0);
  const detailFallback = () => primaryPanel?.mapSection();
  // peek height: a third of the small viewport, but at least the sheet header and the actions
  const PEEK = "max(36svh, 10rem)";
  const detailOpen = $derived(!wide && !!sel && !!D);
  $effect(() => { if (!detailOpen) detailExpanded = false; });
  $effect(() => {
    const update = () => { wide = wideLayout.matches; if (wide) controlsOpen = false; };
    wideLayout.addEventListener("change", update);
    return () => wideLayout.removeEventListener("change", update);
  });
  // the map is scrolled to the top so that it stays in view above the half-height sheet
  function openControls() {
    primaryPanel?.scrollToMap();
    controlsOpen = true;
  }
  // the task and the algorithm may be truncated on a narrow screen; the seed and the period, on which
  // the map depends, stay visible
  const runName = $derived(local ? local.title : STANDALONE ? t.standalone.noRun : `${t.tasks[task] ?? task} · ${t.algos[algo] ?? algo}`);
  const runSettings = $derived(local ? ` · ${t.windows[win]}` : STANDALONE ? "" : ` · ${t.seed} ${seed} · ${t.windows[win]}`);

  let primaryPanel = $state();
  const t = $derived(T[lang]);
  const moons = $derived(task === "moons");
  const lastGen = $derived(primary.committed ? primary.committed.data.T - 1 : 0);
  const genB = $derived(DB ? (D && D.T > 1 ? Math.min(DB.T - 1, Math.max(0, Math.round((gen / (D.T - 1)) * (DB.T - 1)))) : 0) : 0);
  const lastGenB = $derived(DB ? DB.T - 1 : 0);

  let openRequestB;
  let appliedHash = location.hash;
  const openErrorTextB = $derived(formatOpenError(openErrorB, t));
  function resetOpenB() {
    openRequestB?.abort();
    openRequestB = null;
    openingB = false;
    openErrorB = null;
  }
  async function openFilesB(list) {
    if (!compare || !list.length || openingB) return;
    const request = openRequestB = new AbortController();
    openingB = true; openErrorB = null;
    const opened = await readRunFiles(list);
    if (request.signal.aborted) return;
    if (location.hash !== appliedHash) { resetOpenB(); return; }
    openRequestB = null;
    openingB = false;
    if (opened.error) { openErrorB = opened.error; return; }
    localB = opened;
  }
  function closeLocalB() { localB = null; resetOpenB(); }
  function setCompare(value) {
    if (!value) resetOpenB();
    compare = value;
  }

  $effect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
    document.title = `neuroevo-vis · ${t.title}`;
    try { localStorage.lang = lang; } catch {}
  });
  $effect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.theme = dark ? "dark" : "light"; } catch {}
  });
  $effect(() => {
    if (runs?.has(`${task}_${algo}_${seed}`)) return;
    if ((!moons && algo.startsWith("ga-")) || (task === "mnist" && algo === "cma")) algo = "ga";
  });
  $effect(() => {
    if (runs?.has(`${taskB}_${algoB}_${seedB}`)) return;
    if ((taskB !== "moons" && algoB.startsWith("ga-")) || (taskB === "mnist" && algoB === "cma")) algoB = "ga";
  });
  // weights (int16) and dataset are fetched only when an individual is selected
  $effect(() => {
    if (!sel || !D || mnistRun) return;  // MNIST is handled below
    if (local) return readLocalSideFiles();
    const run = D, id = runKey, did = `${run.task}_${run.seed}`;
    let live = true; wfail = false; dfail = false;
    const fail = () => { if (live) wfail = true; };
    (wcache.has(id) ? Promise.resolve(wcache.get(id)) : get(`data/${id}.w.bin`).then((r) => r.arrayBuffer()).then((b) => {
      const a = publishedWeights2D(b, run.T, run.N);
      wcache.set(id, a);
      return a;
    }))
      .then((a) => { if (live) wbuf = a; }).catch(fail);
    (dcache.has(did) ? Promise.resolve(dcache.get(did)) : get(`data/data_${did}.json`).then((r) => r.json()).then((d) => {
      if (!validDataset(d)) throw new Error("malformed dataset");
      dcache.set(did, d);
      return d;
    }))
      .then((d) => { if (live) dataset = d; }).catch(() => { if (live) dfail = true; });
    return () => (live = false);
  });
  // a local run: only the side files of the features shown, read whole (they hold T × N × 48 weights
  // and a small dataset); a file shorter than the run needs counts as unreadable
  function readLocalSideFiles() {
    const run = local.data, names = sideFileNames(run), f = local.features;
    let live = true; wfail = false; dfail = false;
    const fail = () => { if (live) wfail = true; };
    if (f.network.on) local.files.get(names.weights).arrayBuffer().then((b) => {
      if (b.byteLength < run.T * run.N * 96) throw new Error("short weights file");
      if (live) wbuf = new Int16Array(b, 0, run.T * run.N * 48);
    }).catch(fail);
    if (f.decision.on) local.files.get(names.dataset).text().then((text) => {
      const d = JSON.parse(text);
      if (!validDataset(d)) throw new Error("malformed dataset");
      if (live) dataset = d;
    }).catch(() => { if (live) dfail = true; });
    return () => (live = false);
  }
  // MNIST: one individual is read from the big int8 file with a byte-range request, or for a local
  // run with File.slice
  $effect(() => {
    if (!sel || !mnistRun || !D || !D.wq) return;
    if (local && !local.features.mnist.on) return;
    const run = D, id = runKey, d = run.hid * 794, k = sel.g * run.N + sel.i, off = k * d, own = `${id}/${sel.g}/${sel.i}`;
    const weightsRequest = new AbortController();
    let live = true; wmn = null; wfail = false;
    const keep = (b) => { if (live) { wmn = dequantize(new Int8Array(b), [run.wq[2 * k], run.wq[2 * k + 1]], run.hid); wmnFor = own; } };
    if (local) {
      const names = sideFileNames(D);
      local.files.get(names.weights_int8).slice(off, off + d).arrayBuffer().then((b) => {
        if (b.byteLength !== d) throw new Error("short weights file");
        keep(b);
      }).catch(() => { if (live) wfail = true; });
      const key = `${runKey}/mnist`;
      if (localMnist?.key !== key) localMnist = { key, read: local.files.get(names.mnist).arrayBuffer().then((buf) => {
        if (buf.byteLength !== MNIST_BYTES) throw new Error("malformed MNIST subset");
        return { ...readMnist(buf), key, buf };
      }) };
      localMnist.read.then((p) => { if (live) dataset = p; }).catch(() => { if (live) wfail = true; });
      return () => (live = false);
    }
    fetch(`${WB}${id}.w8.bin`, { signal: weightsRequest.signal, headers: { Range: `bytes=${off}-${off + d - 1}` } })
      .then((r) => publishedWeightsRange(r, off, d))
      .then(keep)
      .catch(() => {
        weightsRequest.abort();
        if (live) wfail = true;
      });
    loadMnistDataset(run.seed)
      .then((p) => { if (live) dataset = p; }).catch(() => { if (live) wfail = true; });
    return () => {
      live = false;
      weightsRequest.abort();
    };
  });
  const wsel = $derived.by(() => {
    // only the weights of the current selection, so a stale record is never evaluated under a new one
    if (mnistRun) return sel && wmnFor === `${runKey}/${sel.g}/${sel.i}` ? wmn : null;
    if (!sel || !wbuf || !D) return null;
    const o = (sel.g * D.N + sel.i) * WEIGHTS_2D_COUNT, out = new Float64Array(WEIGHTS_2D_COUNT);
    for (let q = 0; q < WEIGHTS_2D_COUNT; q++) out[q] = wbuf[o + q] * D.wscale;
    return out;
  });

  // The generation and individual of the link, once its run is loaded: only those that fit
  // the run are applied. A link to a published run applies to the first run loaded, which is that
  // run; a link made with a run opened from disk waits for the first run opened from disk.
  function restoreLinked(run, fromDisk) {
    if (!linked || (linked.url !== undefined || !!linked.local) !== fromDisk) return;
    const fitRun = linked.run, fit = checkAgainstRun(linked, run);
    const prev = linked;
    linked = null; linkedLocal = false;
    if (!fromDisk && !samePublishedRun(fitRun, run)) return;
    detailOpener = null;
    const notices = [];
    if (prev.gen !== undefined && fit.gen === undefined) notices.push({ kind: "gen", gen: prev.gen, shown: fit.sel?.g ?? run.T - 1 });
    if (prev.sel !== undefined && fit.sel === undefined) notices.push({ kind: "ind", ind: `${prev.sel.g}.${prev.sel.i + 1}` });
    if (notices.length) linkNotices = notices;
    sel = fit.sel ?? null;
    gen = fit.gen ?? fit.sel?.g ?? run.T - 1;
  }
  function samePublishedRun(a, b) {
    return a && b && a.task === b.task && a.algo === b.algo && String(a.seed) === String(b.seed);
  }
  // A link made with a run opened from disk waits for such a run; choosing another published run
  // gives it up, with its note.
  let linkRunKey = untrack(() => runKey);
  $effect(() => {
    if (runKey !== linkRunKey && !local && linked?.local) { linked = null; linkedLocal = false; }
    linkRunKey = runKey;
  });
  // The URL follows the view with history.replaceState, which adds no history entry. It is written
  // once the view has settled (not while playing, and after a pause while scrubbing), so that a
  // browser that limits the rate of these calls is never reached; and not while part of the link
  // waits for its run, so that the link being opened stays in the address bar.
  const viewHash = $derived(encodeView({
    url: local?.url,
    run: local ? null : { task, algo, seed },
    compare,
    run2: compare ? (localB ? null : { task: taskB, algo: algoB, seed: seedB }) : undefined,
    gen: D ? gen : undefined,
    color, win, markers, flow, ancestry, sel,
  }));
  // while part of the link waits for its run, the link is the one in the address bar
  const linkUrl = () => { if (linked) return location.href; const u = new URL(location.href); u.hash = viewHash; return u.href; };
  $effect(() => {
    viewHash; linkedLocal;
    if (!indexReady || playing || !D || status !== "ok" || linked) return;
    const currentHash = location.hash;
    const id = setTimeout(() => {
      if (location.hash !== currentHash) return;
      try {
        history.replaceState(history.state, "", linkUrl());
        appliedHash = location.hash;
      } catch {}
    }, 300);
    return () => clearTimeout(id);
  });
  let linkNotices = $state([]);
  const openErrorText = $derived(formatOpenError(openError, t));
  const linkNoticeTexts = $derived(linkNotices.map((n) => {
    if (n.kind === "run") return t.local.permalink.runNotFound(n.requested, `${t.tasks[n.shown.task] ?? n.shown.task} · ${t.algos[n.shown.algo] ?? n.shown.algo} · ${n.shown.seed}`);
    if (n.kind === "gen") return t.local.permalink.genNotFound(n.gen, n.shown);
    return t.local.permalink.indNotFound(n.ind);
  }));

  function applyHash() {
    appliedHash = location.hash;
    resetOpenB();
    openRequest?.abort();
    opening = false;
    openError = null;
    linkNotices = [];
    const view = decodeView(location.hash, runs);
    const rawRun = new URLSearchParams(location.hash.replace(/^#/, "")).get("run");
    playing = false;
    color = view.color ?? "gen";
    win = view.win ?? "all";
    markers = view.markers ?? "hex";
    flow = view.flow ?? true;
    compare = !standalone && !!view.compare;
    if (view.run2) { localB = null; ({ task: taskB, algo: algoB, seed: seedB } = view.run2); }
    ancestry = view.ancestry ?? false;
    linked = view.url !== undefined || view.local || view.run ? view : null;
    linkedLocal = !!view.local && !local;
    if (view.url !== undefined) {
      openAddress(view);
      return;
    }
    if (local?.url && view.local) local = null;
    if (local && !local.url && !view.run) {
      if (view.local) restoreLinked(local.data, true);
      return;
    }
    if (view.local || STANDALONE) return;
    const target = view.run ?? defaultRun;
    if (rawRun && rawRun !== "local" && !view.run && view.url === undefined) {
      linkNotices = [{ kind: "run", requested: rawRun, shown: target }];
    }
    if (!local && status === "ok" && samePublishedRun(target, D)) {
      if (view.run) restoreLinked(D, false);
      else { sel = null; gen = D.T - 1; }
    } else {
      linked ??= { run: target };
      local = null;
      ({ task, algo, seed } = target);
    }
  }
  onMount(() => {
    const request = new AbortController();
    const change = () => { if (indexReady) applyHash(); };
    addEventListener("hashchange", change);
    // the viewer of the package holds no catalogue of published runs
    (STANDALONE ? Promise.resolve() : get("data/index.json", { signal: request.signal }).then((r) => r.json()).then((index) => {
      runs = indexedRuns(index);
    })).catch(() => {}).then(() => {
      if (request.signal.aborted) return;
      applyHash();
      indexReady = true;
    });
    return () => {
      request.abort();
      openRequest?.abort();
      openRequestB?.abort();
      removeEventListener("hashchange", change);
    };
  });
  let copyMsg = $state("");
  async function copyLink() {
    // the same text twice is announced again
    copyMsg = "";
    const url = linkUrl();
    if (!linked) try { history.replaceState(history.state, "", url); } catch {}
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch {}
    copyMsg = copied ? (local && !local.url ? t.link.copiedLocal : t.link.copied) : t.link.failed;
  }
  $effect(() => { viewHash; untrack(() => { if (copyMsg) copyMsg = ""; }); });

  // Export (export.js, figure.js): a figure of the joint map as SVG, drawn by the same paint
  // function as the canvas through svgctx.js, or as PNG at 3 times the resolution.
  let exportMsg = $state("");
  const PNG_SCALE = 3;
  async function exportFile(what) {
    if (!D || status !== "ok") return;
    exportMsg = "";
    const run = D, stem = runStem(run, local);
    try {
      let name, blob;
      const format = what.endsWith("Svg") ? "svg" : "png";
      const o = { gen, color, win, markers, flow, ancestry, dark, bg, sel };
      const runLabel = local ? `${local.title} (${stem})` : `${t.tasks[run.task] ?? run.task} · ${t.algos[run.algo] ?? run.algo} · ${t.seed} ${run.seed}`;
      const spec = { D: run, o, t, runLabel }, layout = figureLayout(spec);
      name = figureName(stem, win, gen, format);
      if (format === "svg") {
        const ctx = svgContext(layout.width, layout.height);
        paintFigure(ctx, spec);
        blob = new Blob([String(ctx)], { type: "image/svg+xml" });
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = layout.width * PNG_SCALE; canvas.height = layout.height * PNG_SCALE;
        const ctx = canvas.getContext("2d");
        ctx.scale(PNG_SCALE, PNG_SCALE);
        paintFigure(ctx, spec);
        blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("PNG encoding failed");
      }
      download(name, blob);
      exportMsg = t.exp.done(name);
    } catch {
      exportMsg = t.exp.failed;
    }
  }
  $effect(() => { runKey; win; gen; untrack(() => { if (exportMsg) exportMsg = ""; }); });

  const bg = $derived(dark ? "#0c1016" : "#fbfaf7");
  // playback
  $effect(() => {
    if (!playing || !D) return;
    const id = setInterval(() => { if (gen >= D.T - 1) { playing = false; } else gen += 1; }, 160 / Number(speed));
    return () => clearInterval(id);
  });
  function togglePlay() { if (!D) return; if (!playing && gen >= D.T - 1) gen = 0; playing = !playing; }
  function onKey(e) {
    if (!D || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    // the page behind an open sheet is inert; the side panel from lg up is not, so the generation
    // keys still work there (except in its inputs, below)
    if (e.target.closest?.("dialog:not(.side)")) return;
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

  function pick(g, i, opener) {
    if (opener) detailOpener = opener;
    sel = { g, i };
    gen = g;
  }

  // At peek height, keep the map or the selected marker in the space above the sheet.
  $effect(() => {
    if (!detailOpen || detailExpanded) return;
    const selection = sel;
    const frame = requestAnimationFrame(() => {
      const sheet = document.querySelector("dialog.detail-sheet");
      if (sheet?.open) primaryPanel?.keepSelectionInView(selection, sheet.getBoundingClientRect().top);
    });
    return () => cancelAnimationFrame(frame);
  });
  // keyboard path to a selection: an index in the current generation, or its best or worst member
  let pickNo = $state(1);
  function pickExtreme(best, opener) {
    if (D) pick(gen, extremeOf(D, gen, best), opener);
  }
  function pickIndex(e) {
    e.preventDefault();
    if (D && Number.isInteger(pickNo) && pickNo >= 1 && pickNo <= D.N) pick(gen, pickNo - 1, e.submitter ?? e.currentTarget.querySelector("input"));
  }

  function seekComparison(g) {
    if (!D || !DB) return;
    gen = DB.T > 1 ? Math.round((g / (DB.T - 1)) * (D.T - 1)) : 0;
  }
</script>

<svelte:window onkeydown={onKey} ondragenter={onDragEnter} ondragleave={onDragLeave} ondragover={onDragOver} ondrop={onDrop} />

{#if dragging}
  <div class="drop-target fixed inset-3 z-50 grid place-items-center rounded-2xl text-base font-medium pointer-events-none"
    style="border:2px dashed var(--accent);background:color-mix(in srgb,var(--bg) 85%,transparent)">{t.local.drop}</div>
{/if}

{#snippet mainRun(comparison)}
  <RunPanel {t} {D} {gen} {lastGen} {status} {color} {win} {markers} {flow} {ancestry} {dark} {bg} {sel}
    {comparison} runLabel={runName + runSettings} bind:this={primaryPanel} bind:speed bind:pickNo onretry={primary.retry} onseek={(g) => (gen = g)}
    onpick={pick} onpickindex={pickIndex} onpickextreme={pickExtreme}>
    {#snippet between()}
      {#if !comparison && D && !sel && !wide}
        <div class="card px-5 py-4 text-sm muted flex items-center gap-3"><span class="text-lg">☝</span><span class="[@media(pointer:coarse)]:hidden">{t.sel.empty}</span><span class="hidden [@media(pointer:coarse)]:inline">{t.sel.emptyTouch}</span></div>
      {/if}
    {/snippet}
  </RunPanel>
{/snippet}

<Backdrop {dark} />

<!-- the page keeps clear of the generation bar and, below lg at peek height, of the detail sheet -->
<!-- --genbar and --peek let app.css size the panels so that they fit above the bar (and, on phones, the peek) -->
<div class="mx-auto max-w-[1480px] lg:max-w-[2400px] px-4 sm:px-6 pt-2 pb-4 lg:pt-3 genbar-pad"
  style:padding-bottom={detailOpen && !detailExpanded ? `calc(${barHeight}px + ${PEEK} + 1rem)` : null}
  style:--genbar={barHeight ? `${barHeight}px` : null} style:--peek={wide ? null : PEEK}>
  <Header {t} {standalone} bind:lang bind:dark bind:compare={() => compare, setCompare} copy={wide} oncopylink={copyLink} {copyMsg} />

  <div class="grid gap-2 lg:gap-3 lg:grid-cols-[232px_1fr] xl:grid-cols-[256px_1fr]" class:with-side={wide && !!sel && !!D}>
    {#if wide}
      <!-- sidebar: kept in view above the generation bar; it scrolls on its own when taller -->
      <aside class="sidebar card p-4 space-y-4 h-fit overflow-y-auto" aria-label={t.controls}>
        <RunControls {t} {D} grouped {local} {opening} {openError} onopenfiles={openFiles} oncloselocal={closeLocal} copy={false} {linkedLocal} onexport={exportFile} {exportMsg} bind:task bind:algo bind:seed bind:color bind:win bind:markers bind:flow bind:ancestry />
      </aside>
    {:else}
      <!-- below lg: a button that summarises the run and opens the controls in a sheet -->
      <button bind:this={controlsButton} type="button" class="card w-full min-h-11 px-4 py-2 text-left flex items-center gap-3" aria-haspopup="dialog" onclick={openControls}>
        <span class="muted text-lg leading-none" aria-hidden="true">☰</span>
        <span class="min-w-0 flex text-sm font-medium"><span class="sr-only">{t.controls}: </span><span class="truncate">{runName}</span><span class="shrink-0 whitespace-pre">{runSettings}</span></span>
      </button>
      <Sheet bind:open={controlsOpen} opener={controlsButton} fallback={detailFallback} title={t.controls} closeLabel={t.close} height="50dvh">
        <div class="space-y-5">
          <RunControls {t} {D} {local} {opening} {openError} onopenfiles={openFiles} oncloselocal={closeLocal} oncopylink={copyLink} {copyMsg} {linkedLocal} onexport={exportFile} {exportMsg} bind:task bind:algo bind:seed bind:color bind:win bind:markers bind:flow bind:ancestry />
        </div>
      </Sheet>
    {/if}

    <!-- main -->
    <main class="space-y-3 min-w-0">
      {#if openErrorText}
        <div role="alert" class="card px-4 py-2.5 text-sm flex items-start justify-between gap-3" style="border-color:var(--danger);color:var(--danger)">
          <div class="space-y-0.5 min-w-0">
            <p>{openErrorText.text}</p>
            {#each openErrorText.details ?? [] as d}<p class="text-xs font-mono break-all">{d}</p>{/each}
          </div>
          <button type="button" class="card px-2.5 py-1 text-xs shrink-0" style="color:var(--fg)" onclick={() => { openError = null; }}>{t.local.permalink.dismiss}</button>
        </div>
      {/if}
      {#if linkNoticeTexts.length}
        <div role="status" class="card px-4 py-2.5 text-sm flex items-start justify-between gap-3" style="border-color:var(--accent)">
          <div class="space-y-0.5 min-w-0">
            {#each linkNoticeTexts as msg}<p>{msg}</p>{/each}
          </div>
          <button type="button" class="card px-2.5 py-1 text-xs shrink-0" onclick={() => { linkNotices = []; }}>{t.local.permalink.dismiss}</button>
        </div>
      {/if}
      {#if compare}
        <div class="card px-4 py-3 text-sm" role="note" style="border-color:var(--accent)">{t.compare.caveat}</div>
        <!-- from lg up each column is a subgrid, so the headers, maps and curves of the two runs share their rows -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div class="flex flex-col gap-3 min-w-0 lg:grid lg:grid-rows-subgrid lg:row-span-3">
            <div class="card px-4 py-2 lg:min-h-[2.75rem] flex flex-wrap items-center justify-between gap-2 text-sm">
              <span class="font-semibold">{t.compare.runA}: {runName}{runSettings}</span>
              <span class="text-xs muted tabular-nums">{t.compare.genLabel(gen, lastGen)}</span>
            </div>
            {@render mainRun(true)}
          </div>
          <div class="flex flex-col gap-3 min-w-0 lg:grid lg:grid-rows-subgrid lg:row-span-3">
            <div class="card px-4 py-2 lg:min-h-[2.75rem] flex flex-wrap items-center justify-between gap-2 text-sm">
              <div class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="font-semibold">{t.compare.runB}:</span>
                {#if localB}
                  <span class="truncate">{localB.title}</span>
                  <button type="button" class="card px-2 py-0.5 text-xs" onclick={closeLocalB}>{t.compare.closeLocal}</button>
                {:else}
                  <select aria-label={t.task} bind:value={() => taskB, (value) => { if (value !== taskB) resetOpenB(); taskB = value; }} class="rounded-lg px-2 py-1 text-xs" style="background:var(--canvas);border:1px solid var(--line);color:var(--fg)">
                    {#each TASKS as k}<option value={k}>{t.tasks[k] ?? k}</option>{/each}
                  </select>
                  <select aria-label={t.algo} bind:value={() => algoB, (value) => { if (value !== algoB) resetOpenB(); algoB = value; }} class="rounded-lg px-2 py-1 text-xs" style="background:var(--canvas);border:1px solid var(--line);color:var(--fg)">
                    {#each ALGOS as k}{#if publishedRun(taskB, k, seedB)}<option value={k}>{t.algos[k] ?? k}</option>{/if}{/each}
                  </select>
                  <select aria-label={t.seed} bind:value={() => seedB, (value) => { if (value !== seedB) resetOpenB(); seedB = value; }} class="rounded-lg px-2 py-1 text-xs" style="background:var(--canvas);border:1px solid var(--line);color:var(--fg)">
                    {#each SEEDS as s}<option value={s}>{s}</option>{/each}
                  </select>
                  <RunFilePicker class="card px-2 py-1 text-xs file-target" opening={openingB} kind="compare"
                    onopenfiles={openFilesB} label={openingB ? t.local.opening : t.compare.openLocal} />
                {/if}
              </div>
              <span class="text-xs muted tabular-nums">{t.compare.genLabel(genB, lastGenB)}</span>
              {#if openErrorTextB}
                <div role="alert" class="basis-full text-xs" style="color:var(--danger)">
                  <p>{openErrorTextB.text}</p>
                  {#each openErrorTextB.details ?? [] as detail, i (i)}<p class="font-mono break-all">{detail}</p>{/each}
                </div>
              {/if}
            </div>
            <RunPanel {t} D={DB} gen={genB} lastGen={lastGenB} status={statusB} {color} {win} {markers}
              {flow} {dark} {bg} comparison runLabel={`${t.compare.runB}: ${t.tasks[taskB] ?? taskB} · ${t.algos[algoB] ?? algoB} · ${t.seed} ${seedB}`} disabled={!D || !DB} bind:speed onretry={secondary.retry} onseek={seekComparison} />
          </div>
        </div>
      {:else if STANDALONE && !local}
        <section class="card px-5 py-6 text-sm space-y-2" aria-label={t.standalone.noRun}>
          <h2 class="text-base font-semibold">{opening ? t.local.opening : t.standalone.noRun}</h2>
          <p class="muted">{t.standalone.empty}</p>
          <p><a class="underline" href={PUBLISHED_VIEWER} target="_blank" rel="noopener">{t.standalone.published}</a></p>
        </section>
      {:else}
        {@render mainRun(false)}
      {/if}
      <!-- below lg: the detail sheet, for a single run and for the comparison -->
      {#if !wide && D}
        <Sheet bind:open={() => detailOpen, (v) => { if (!v) sel = null; }} modal={detailExpanded} opener={detailOpener} fallback={detailFallback} offset={barHeight}
          title={sel ? t.sel.individual(sel.i, sel.g) : ""} closeLabel={t.sel.clear} height={detailExpanded ? "85dvh" : PEEK} class="detail-sheet">
          {#snippet actions()}
            <button type="button" class="sheet-close card" aria-expanded={detailExpanded} aria-label={detailExpanded ? t.sel.collapse : t.sel.expand}
              onclick={() => (detailExpanded = !detailExpanded)}>{detailExpanded ? "⌄" : "⌃"}</button>
          {/snippet}
          {#if sel}<Detail {D} {sel} {features} {dfail} local={!!local} w={wsel} data={dataset} {wfail} {t} {dark} embedded onpick={pick} ongoto={(g) => (gen = g)} onclear={() => (sel = null)} />{/if}
        </Sheet>
      {/if}
      <!-- from lg up: a non-modal panel on the right, above the generation bar; the map, or both maps in comparison, make room for it (.with-side) -->
      {#if wide && D}
        <Sheet bind:open={() => !!sel, (v) => { if (!v) sel = null; }} modal={false} side opener={detailOpener} fallback={detailFallback} offset={barHeight + 12}
          title={sel ? t.sel.individual(sel.i, sel.g) : ""} closeLabel={t.sel.clear} class="detail-sheet">
          {#if sel}<Detail {D} {sel} {features} {dfail} local={!!local} w={wsel} data={dataset} {wfail} {t} {dark} embedded side onpick={pick} ongoto={(g) => (gen = g)} onclear={() => (sel = null)} />{/if}
        </Sheet>
      {/if}

      <!-- reading guide -->
      <ReadingGuide {t} open={wide} run={local?.data} />

      <!-- about this run -->
      <AboutRun {D} {t} />

      <footer class="text-xs muted pb-6 space-y-1">
        <p>
          neuroevo-vis:
          <a class="underline" href="https://github.com/zzFernando/neuroevo-vis#readme" target="_blank" rel="noopener">{t.docs}</a> ·
          <a class="underline" href="https://github.com/zzFernando/neuroevo-vis" target="_blank" rel="noopener">GitHub</a>
        </p>
        <p>
          {t.companion} <i>Beyond Fitness Curves</i> (UFRGS/PPGC, 2026):
          <a class="underline" href="https://kavinsky.net" target="_blank" rel="noopener">kavinsky.net</a>
        </p>
      </footer>
    </main>
  </div>
</div>

<GenerationBar {t} {playing} {lastGen} disabled={!D} bind:gen bind:height={barHeight} ontoggle={togglePlay} />
