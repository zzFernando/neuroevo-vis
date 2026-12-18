import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { preview } from "vite";
import { bounds, mapper } from "../../src/lib/draw.js";
import { T } from "../../src/lib/i18n.js";

const labels = T.en;
const weightsBase = process.env.VITE_WEIGHTS_BASE;
let server;
let browser;
let origin;

before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: "chrome" });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

function readRun(page, id) {
  return page.waitForResponse(new URL(`/data/${id}.json`, origin).href, { timeout: 10_000 }).then((response) => {
    assert.equal(response.status(), 200, `Load the recorded run ${id}`);
    return response.json();
  });
}

function mapCanvas(page) {
  return page.locator("section").filter({
    has: page.getByRole("heading", { name: labels.map, exact: true }),
  }).locator("canvas");
}

async function waitForPaint(canvas) {
  await canvas.waitFor({ state: "visible", timeout: 10_000 });
  const element = await canvas.elementHandle();
  try {
    await canvas.page().waitForFunction((el) => {
      const pixels = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
      for (let i = 4; i < pixels.length; i += 4) {
        if (pixels[i + 3] && (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2])) return true;
      }
      return false;
    }, element, { timeout: 10_000 });
  } finally {
    await element.dispose();
  }
}

async function clickMarker(page, run) {
  const canvas = mapCanvas(page);
  await waitForPaint(canvas);
  const { width, height } = await canvas.evaluate((el) => ({
    width: el.clientWidth, height: el.clientHeight,
  }));
  const projection = mapper(width, height, bounds(run.hex));
  const index = 2 * (run.T - 1) * run.N;
  await canvas.click({
    position: { x: projection.X(run.hex[index]), y: projection.Y(run.hex[index + 1]) },
  });
}

function detailCanvas(page, title) {
  return page.getByRole("heading", { name: title, exact: true }).locator("..").locator("canvas");
}

async function openViewer(page) {
  const [run, document] = await Promise.all([readRun(page, "moons_ga_42"), page.goto(origin)]);
  assert.equal(document.status(), 200, "Load the viewer from Vite preview");
  return run;
}

test("selecting a Make Moons individual draws its decision map", async () => {
  const page = await browser.newPage({ locale: "en-US" });
  try {
    const run = await openViewer(page);
    await clickMarker(page, run);
    await waitForPaint(detailCanvas(page, labels.sel.task));
  } finally {
    await page.close();
  }
});

test("selecting an MNIST individual loads one weight record and draws its evaluation", {
  skip: !weightsBase && "VITE_WEIGHTS_BASE is unset. MNIST weights are unavailable to this build.",
}, async (t) => {
  const url = new URL("mnist-h4_ga_42.w8.bin", new URL(weightsBase, origin)).href;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const page = await browser.newPage({ locale: "en-US" });
    try {
      await openViewer(page);
      const [run] = await Promise.all([
        readRun(page, "mnist-h4_ga_42"),
        page.getByRole("radio", { name: labels.tasks["mnist-h4"], exact: true }).click(),
      ]);
      const [weights] = await Promise.all([
        page.waitForResponse((response) => {
          let request = response.request();
          while (request.redirectedFrom()) request = request.redirectedFrom();
          return request.url() === url && (response.status() < 300 || response.status() >= 400);
        }, { timeout: 15_000 }),
        clickMarker(page, run),
      ]);
      assert.equal(weights.status(), 206, "Serve the MNIST weight record as partial content");
      const [start, end] = /^bytes (\d+)-(\d+)\/\d+$/.exec(await weights.headerValue("content-range"))?.slice(1) ?? [];
      assert.equal(Number(end) - Number(start) + 1, run.hid * 794, "Serve exactly one MNIST record");
      assert.equal(await weights.request().headerValue("range"), `bytes=${start}-${end}`);
      await waitForPaint(detailCanvas(page, labels.mnist.confusion));
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      t.diagnostic(`MNIST smoke attempt ${attempt} failed: ${error.message}`);
    } finally {
      await page.close();
    }
  }
});
