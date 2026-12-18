// Main-thread side of mnistWorker.js: one worker, one pending promise per request.
// After any failure the worker is discarded, so the next request starts a new one.
let worker = null, sent = new Set(), next = 0;
const pending = new Map();

function fail(err) {
  worker?.terminate();
  worker = null; sent = new Set();
  pending.forEach((p) => p.reject(err));
  pending.clear();
}

function start() {
  const wk = new Worker(new URL("./mnistWorker.js", import.meta.url), { type: "module" });
  wk.onmessage = ({ data: r }) => {
    const p = pending.get(r.id);
    pending.delete(r.id);
    if (r.error) fail(new Error(r.error)); // also rejects the other pending requests
    p?.[r.error ? "reject" : "resolve"](r.error ? new Error(r.error) : r);
  };
  wk.onerror = (e) => { e.preventDefault?.(); fail(new Error(e.message || "MNIST worker failed")); };
  wk.onmessageerror = () => fail(new Error("MNIST worker message could not be read"));
  return wk;
}

// data: the dataset object of App.svelte (key, buf); w: dequantized weights;
// tag: run and individual, returned with the result so a late answer can be recognised.
export function evaluateAsync(data, w, hid, tag) {
  try {
    worker ??= start();
    const id = ++next, first = !sent.has(data.key);
    const done = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    worker.postMessage({ id, tag, key: data.key, buf: first ? data.buf : undefined, w, hid });
    sent.add(data.key);
    return done;
  } catch (e) {
    fail(e);
    return Promise.reject(e);
  }
}
