import { untrack } from "svelte";

// Reject HTTP errors before a missing file reaches a JSON or binary reader.
export async function get(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

export function createRunResource({ source, onChange, onLoad, onCommit, initialStatus = "idle" }) {
  let status = $state(initialStatus);
  let committed = $state.raw(null);
  let retryCount = $state(0);
  let previousKey;

  $effect(() => {
    const { key, local, ready, active = true } = source();
    if (!active) return;

    if (key !== previousKey) {
      previousKey = key;
      untrack(() => onChange?.());
    }

    function commit(data) {
      const previous = committed;
      committed = { key, data };
      status = "ok";
      // Apply the generation and permalink selection in the same update as the payload.
      onCommit?.(data, !!local, previous);
    }

    if (local) {
      untrack(() => commit(local.data));
      return;
    }
    if (!ready) return;

    retryCount;
    status = "loading";
    untrack(() => onLoad?.());
    const request = new AbortController();
    const { signal } = request;
    const isCurrent = () => {
      const current = source();
      return !signal.aborted && current.active !== false && current.key === key && !current.local;
    };
    get(`data/${key}.json`, { signal }).then((response) => response.json()).then((data) => {
      if (`${data.task}_${data.algo}_${data.seed}` !== key) throw new Error("run identity mismatch");
      if (isCurrent()) commit(data);
    }).catch(() => {
      if (isCurrent()) status = "error";
    });
    return () => request.abort();
  });

  return {
    get status() { return status; },
    get committed() { return committed; },
    get data() {
      const { key } = source();
      return status === "ok" && committed?.key === key ? committed.data : null;
    },
    retry() { retryCount++; },
  };
}
