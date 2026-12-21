<script>
  // Particle field behind the page, same motif as kavinsky.net. Low density, paused when hidden.
  import { onMount } from "svelte";
  import { compactRendering } from "./device.js";
  let { dark = true } = $props();
  let el;
  onMount(() => {
    const x = el.getContext("2d"), reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let W, H, D = Math.min(devicePixelRatio || 1, 2), raf, P = [];
    const A = [[.2, .25], [.8, .45], [.45, .8]];
    const bg = () => (dark ? "7,9,13" : "243,241,234");
    function size() { W = innerWidth; H = innerHeight; el.width = W * D; el.height = H * D; x.setTransform(D, 0, 0, D, 0, 0); x.fillStyle = `rgb(${bg()})`; x.fillRect(0, 0, W, H); }
    function step(t) {
      x.fillStyle = `rgba(${bg()},.1)`; x.fillRect(0, 0, W, H);
      for (const q of P) {
        const a = (Math.sin(q.x * .006 + t * .0004) + Math.cos(q.y * .007 - t * .0003)) * Math.PI;
        let fx = Math.cos(a) * .35, fy = Math.sin(a) * .35;
        for (const [ax, ay] of A) { const dx = ax * W - q.x, dy = ay * H - q.y, d = Math.hypot(dx, dy) + 40, k = .35 * Math.min(1, 480 / d); fx += dx / d * k; fy += dy / d * k; }
        q.vx = (q.vx + fx) * .9; q.vy = (q.vy + fy) * .9; const ox = q.x, oy = q.y; q.x += q.vx; q.y += q.vy;
        if (q.x < 0 || q.x > W || q.y < 0 || q.y > H) { q.x = Math.random() * W; q.y = Math.random() * H; continue; }
        x.strokeStyle = dark ? `hsla(${q.h},70%,70%,.38)` : `hsla(${q.h},45%,35%,.22)`; x.lineWidth = 1; x.beginPath(); x.moveTo(ox, oy); x.lineTo(q.x, q.y); x.stroke();
      }
    }
    const loop = (t) => { if (!document.hidden) step(t); raf = requestAnimationFrame(loop); };
    function stop() {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
    }
    function sync() {
      stop();
      if (compactRendering.matches) {
        el.width = el.height = 0;
        P = [];
        return;
      }
      size();
      addEventListener("resize", size);
      P = Array.from({ length: 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, h: 200 + Math.random() * 60 }));
      if (reduce.matches) for (let i = 0; i < 200; i++) step(i * 16); else raf = requestAnimationFrame(loop);
    }
    sync();
    compactRendering.addEventListener("change", sync);
    reduce.addEventListener("change", sync);
    return () => {
      stop();
      compactRendering.removeEventListener("change", sync);
      reduce.removeEventListener("change", sync);
    };
  });
  $effect(() => { dark; if (el) { const x = el.getContext("2d"); x.fillStyle = dark ? "rgb(7,9,13)" : "rgb(243,241,234)"; x.fillRect(0, 0, el.width, el.height); } });
</script>

<canvas bind:this={el} aria-hidden="true" style="position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none"></canvas>
