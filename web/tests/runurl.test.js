import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { openRunUrl, runAddress } from "../src/lib/runurl.js";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const schema = read("../../src/neuroevo_vis/run.schema.json");
const base = read("./fixtures/local-run/synthetic_ga_0.json");
const address = "https://example.org/results/run.json?query=1";

test("accepts HTTPS and literal HTTP loopback addresses only, without user information", () => {
  for (const url of [address, "http://localhost:5000/run.json", "http://127.0.0.1:5000/run.json"]) {
    assert.equal(runAddress(url).href, url);
  }
  for (const url of ["//example.org/run.json", "http://example.org/run.json", "http://127.1/run.json",
    "http://localhost.example/run.json", "file:///run.json", "https://u:p@example.org/run.json"]) {
    assert.throws(() => runAddress(url), TypeError);
  }
});

test("validates the run before fetching same-directory side files and detects missing features", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    if (url.href === address) return new Response(JSON.stringify(base));
    if (url.href === "https://example.org/results/" + base.files.weights) return new Response("weights");
    return new Response(null, { status: 404 });
  });
  const opened = await openRunUrl(address, schema);
  assert.equal(opened.url, address);
  assert.equal(opened.features.network.on, true);
  assert.equal(opened.features.decision.reason, "file");
  assert.equal(fetch.mock.callCount(), 3);

  fetch.mock.mockImplementation(async () => new Response('{"T":1}'));
  assert.equal((await openRunUrl(address, schema)).error.code, "invalid");
  assert.equal(fetch.mock.callCount(), 4);
});

test("caps streamed bytes even when the server omits the content length", async (t) => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(16 * 1024 * 1024 + 1)); },
    cancel() { cancelled = true; },
  });
  t.mock.method(globalThis, "fetch", async () => new Response(stream));
  assert.equal((await openRunUrl(address, schema)).error.code, "fetch");
  assert.equal(cancelled, true);
});
