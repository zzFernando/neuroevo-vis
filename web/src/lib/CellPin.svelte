<script>
  // The pinned field cell (cellpin.js): its values in every period side by side, with the current
  // period highlighted, and the reading limits of these values.
  import { PERIODS } from "./cellpin.js";
  let { t, pin, rows, win, onunpin } = $props();
  const tierLabel = (tier) => [t.pin.tier0, t.tier1, t.tier2, t.tier3][tier] ?? t.pin.tier0;
  const num = (v, d) => (v == null ? "–" : v.toFixed(d));
  const fields = [
    ["count", (r) => r.count],
    ["nt", (r) => r.nt],
    ["mean", (r) => num(r.mean, 3)],
    ["disp", (r) => num(r.disp, 2)],
    ["tier", (r) => tierLabel(r.tier)],
  ];
</script>

<section aria-label={t.pin.region} class="card pin-card mt-3 p-3 text-sm">
  <div class="flex items-start justify-between gap-3">
    <h3 class="font-semibold pt-2.5">{t.pin.title(pin.ix, pin.iy)}</h3>
    <button type="button" aria-label={t.pin.unpinLabel} class="card min-h-11 min-w-11 shrink-0 px-3" onclick={onunpin}>{t.pin.unpin}</button>
  </div>
  <table class="pin-table mt-2 w-full text-xs tabular-nums">
    <caption class="sr-only">{t.pin.title(pin.ix, pin.iy)}</caption>
    <thead>
      <tr>
        <th scope="col" class="text-left font-normal muted">{t.window}</th>
        {#each PERIODS as p (p)}
          <th scope="col" class:current={p === win} aria-current={p === win ? "true" : undefined}>{t.windows[p]}{#if p === win}<span class="sr-only">{` (${t.pin.current})`}</span>{/if}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each fields as [key, value] (key)}
        <tr>
          <th scope="row" class="text-left font-normal muted">{t.pin.rows[key]}</th>
          {#each rows as r (r.win)}
            <td class:current={r.win === win}>{value(r)}</td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
  <p class="text-xs muted mt-2 leading-snug">{t.pin.note}</p>
</section>

<style>
  .pin-table { border-collapse: collapse; table-layout: fixed; }
  .pin-table th, .pin-table td { padding: 0.3rem 0.25rem; vertical-align: top; overflow-wrap: break-word; hyphens: auto; }
  .pin-table thead th:first-child, .pin-table tbody th { width: 30%; }
  .pin-table td, .pin-table thead th:not(:first-child) { text-align: right; }
  .pin-table tbody tr { border-top: 1px solid var(--line); }
  /* the current period: a tinted column and an underlined, bold heading */
  .pin-table .current { background: color-mix(in srgb, var(--color-teal) 14%, transparent); }
  .pin-table thead th.current { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
</style>
