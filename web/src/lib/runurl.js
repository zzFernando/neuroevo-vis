import { baseName, detectFeatures, sideFileNames, validateRun } from "./runfile.js";

const MiB = 1024 * 1024;

export function runAddress(address) {
  const url = new URL(address);
  const loopback = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]+)?(?:[/?#]|$)/i.test(address);
  if (url.username || url.password || (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
    throw new TypeError("unsupported run address");
  }
  url.hash = "";
  return url;
}

async function fetchBlob(url, limit, signal) {
  const response = await fetch(url, { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("unavailable file or size limit exceeded");
  }
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("size limit exceeded");
      chunks.push(value);
    }
    return new Blob(chunks);
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

export async function openRunUrl(address, schema, signal) {
  let url;
  try { url = runAddress(address); } catch { return { error: { code: "address" } }; }
  const name = baseName(url.pathname);
  let blob;
  try {
    blob = await fetchBlob(url, 16 * MiB, signal);
  } catch (e) {
    if (signal?.aborted) throw signal.reason;
    // A network error on loopback is a stopped server or a refused local network permission
    const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost";
    return { error: { code: loopback && e instanceof TypeError ? "loopback" : "fetch" } };
  }
  let run;
  try { run = JSON.parse(await blob.text()); } catch { return { error: { code: "parse", name } }; }
  const invalid = validateRun(run, schema);
  if (invalid) return { error: { ...invalid, name } };

  const names = sideFileNames(run), files = new Map();
  const declared = detectFeatures(run, new Set(Object.values(names)));
  const keys = [];
  if (declared.network.on) keys.push("weights");
  if (declared.decision.on) keys.push("dataset");
  if (declared.mnist.on) keys.push("weights_int8", "mnist");
  for (const key of keys) {
    const file = names[key];
    if (!file || file === "." || file === ".." || /[/\\]/.test(file) || files.has(file)) continue;
    try {
      const side = new URL("./" + encodeURIComponent(file), url);
      files.set(file, await fetchBlob(side, key === "weights_int8" ? 128 * MiB : 16 * MiB, signal));
    } catch {
      if (signal?.aborted) throw signal.reason;
    }
  }
  return { data: run, name, title: run.run?.title ?? name.replace(/\.json$/i, ""), files,
    features: detectFeatures(run, files), url: url.href };
}
