import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createServer } from "vite";

test("local weights server handles satisfiable and unsatisfiable byte ranges", async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "weights-server-"));
  const originalCwd = process.cwd();
  t.after(async () => {
    process.chdir(originalCwd);
    await rm(fixture, { recursive: true, force: true });
  });

  const root = path.join(fixture, "web");
  await mkdir(root);
  await mkdir(path.join(fixture, "weights"));
  await writeFile(path.join(fixture, "weights", "fixture.w8.bin"), Buffer.from([1, 2, 3, 4]));
  await mkdir(path.join(fixture, "weights-other"));
  await writeFile(path.join(fixture, "weights-other", "fixture.w8.bin"), Buffer.from([5]));

  process.chdir(root);
  const { default: configFor } = await import("../vite.config.js");
  const config = configFor({ mode: "development" });
  const server = await createServer({
    configFile: false,
    publicDir: false,
    plugins: config.plugins.filter((plugin) => plugin.name === "weights-server"),
    server: { host: "127.0.0.1", port: 0 },
  });
  try {
    await server.listen();
    const { port } = server.httpServer.address();
    const url = `http://127.0.0.1:${port}/weights/fixture.w8.bin`;

    const sibling = await fetch(`http://127.0.0.1:${port}/weights/..%2fweights-other/fixture.w8.bin`);
    assert.equal(sibling.status, 404);
    assert.equal(await sibling.text(), "");

    for (const range of ["bytes=4-", "bytes=99-100", "bytes=3-1"]) {
      const response = await fetch(url, { headers: { Range: range } });
      assert.equal(response.status, 416);
      assert.equal(response.headers.get("content-range"), "bytes */4");
      assert.equal(await response.text(), "");
    }

    const response = await fetch(url, { headers: { Range: "bytes=2-99" } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes 2-3/4");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), Uint8Array.of(3, 4));

    for (const range of ["xbytes=1-2", "bytes=0-1,2-3"]) {
      const response = await fetch(url, { headers: { Range: range } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-range"), null);
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), Uint8Array.of(1, 2, 3, 4));
    }
  } finally {
    await server.close();
  }
});
