import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { preview } from "vite";
import { bounds, mapPad, mapper } from "../../src/lib/draw.js";
import { T } from "../../src/lib/i18n.js";
import { encodeView } from "../../src/lib/permalink.js";

const labels = T.en;
const weightsBase = process.env.VITE_WEIGHTS_BASE;
const updateDesktop = process.argv.includes("--update-desktop");
const desktopBaseline = new URL("./desktop-1280.png", import.meta.url);
// a synthetic run of version 1.1.0 with its side files (tests/fixtures/make-local-run.js)
const localRun = new URL("../fixtures/local-run/", import.meta.url);
// On a mismatch the screenshot taken is kept here; CI uploads the folder as an artifact.
const desktopActual = new URL("../../test-results/desktop-1280.actual.png", import.meta.url);
const timeout = 15_000;
const profiles = [
  { name: "desktop", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
  ...["iPhone 13", "Pixel 7"].map((name) => {
    const { defaultBrowserType, ...options } = devices[name];
    return { name, options };
  }),
];
let server;
let browser;
let origin;

before(async () => {
  assert.ok(!updateDesktop || process.platform === "linux", "Update the desktop baseline on Ubuntu 24.04");
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: "chromium" });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

function readRun(page, id) {
  return page.waitForResponse(new URL(`/data/${id}.json`, origin).href, { timeout }).then((response) => {
    assert.equal(response.status(), 200, `Load the recorded run ${id}`);
    return response.json();
  });
}

// The joint map projection as drawMap uses it: its inner margin is smaller below lg.
async function mapProjection(page, width, height, box) {
  const wide = await page.evaluate(() => matchMedia("(min-width: 1024px)").matches);
  return mapper(width, height, box, mapPad(width, height, wide));
}

function canvasAfterHeading(page, title) {
  return page.getByRole("heading", { name: title, exact: true }).locator("xpath=following::canvas[1]");
}

async function waitForPaint(canvas, previousImage) {
  await canvas.waitFor({ state: "visible", timeout });
  const element = await canvas.elementHandle();
  try {
    await canvas.page().waitForFunction(({ el, previousImage }) => {
      if (previousImage) return el.toDataURL() !== previousImage;
      const pixels = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
      for (let i = 4; i < pixels.length; i += 4) {
        if (pixels[i + 3] && (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2])) return true;
      }
      return false;
    }, { el: element, previousImage }, { timeout });
  } finally {
    await element.dispose();
  }
}

async function selectMarker(page, run, action) {
  const canvas = canvasAfterHeading(page, labels.map);
  await waitForPaint(canvas);
  const { width, height } = await canvas.evaluate((el) => ({
    width: el.clientWidth, height: el.clientHeight,
  }));
  const projection = await mapProjection(page, width, height, bounds(run.hex));
  const index = 2 * (run.T - 1) * run.N;
  await canvas[action]({
    position: { x: projection.X(run.hex[index]), y: projection.Y(run.hex[index + 1]) },
  });
}

// Below lg the run controls are in a bottom sheet opened from the run summary button.
function controlsSheet(page) {
  return page.getByRole("dialog", { name: labels.controls, exact: true });
}

async function chooseTask(page, task, phone, action) {
  const radio = () => (phone ? controlsSheet(page) : page).getByRole("radio", { name: labels.tasks[task], exact: true });
  if (!phone) return radio()[action]();
  await page.getByRole("button", { name: new RegExp(`^${labels.controls}`) })[action]();
  await radio()[action]();
  await controlsSheet(page).getByRole("button", { name: labels.close, exact: true })[action]();
  await controlsSheet(page).waitFor({ state: "hidden", timeout });
}

// The run controls: the sidebar from lg up, below lg the sheet opened from the run summary button.
async function runControls(page, phone, action) {
  if (!phone) return page.getByRole("complementary", { name: labels.controls, exact: true });
  if (!(await controlsSheet(page).isVisible())) await page.getByRole("button", { name: new RegExp(`^${labels.controls}`) })[action]();
  await controlsSheet(page).waitFor({ timeout });
  return controlsSheet(page);
}

async function openViewer(page) {
  const [run, document] = await Promise.all([readRun(page, "moons_ga_42"), page.goto(origin)]);
  assert.equal(document.status(), 200, "Load the viewer from Vite preview");
  await page.getByRole("heading", { name: `neuroevo-vis: ${labels.title}`, exact: true }).waitFor({ timeout });
  await waitForPaint(canvasAfterHeading(page, labels.map));
  return run;
}

// After the detail sheet has settled at peek height: the whole joint map is in view above it when
// it fits there (wholeMap), and otherwise the selected marker, with 48 px around it.
async function checkPeek(page, run, wholeMap) {
  const panel = page.locator("dialog.detail-sheet .sheet-panel");
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const canvas = canvasAfterHeading(page, labels.map);
  const { width, height } = await canvas.evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const index = 2 * (run.T - 1) * run.N;
  const markerY = (await mapProjection(page, width, height, bounds(run.hex))).Y(run.hex[index + 1]);
  const map = await canvas.boundingBox(), sheet = await panel.boundingBox();
  assert.ok(map.height <= page.viewportSize().height, `The map is no taller than the viewport (${map.height})`);
  const bar = await page.getByRole("group", { name: labels.timeline, exact: true }).boundingBox();
  assert.ok(Math.abs(sheet.y + sheet.height - bar.y) <= 1, "Dock the sheet on top of the generation bar");
  const expand = await page.locator("dialog.detail-sheet").getByRole("button", { name: labels.sel.expand, exact: true }).boundingBox();
  assert.ok(expand.y + expand.height <= bar.y, "Show the sheet header and its actions at peek height");
  if (wholeMap) {
    assert.ok(map.y >= 0 && map.y + map.height <= sheet.y, `Keep the whole map above the sheet (map ${map.y}..${map.y + map.height}, sheet ${sheet.y})`);
  } else {
    const y = map.y + markerY;
    assert.ok(map.height > sheet.y, "This viewport cannot show the whole map above the sheet");
    assert.ok(y >= 48 && y <= sheet.y - 48, `Keep the selected marker above the sheet (marker ${y}, sheet ${sheet.y})`);
  }
  return sheet;
}

// Opens the viewer at a link to a view (permalink.js) and waits for the run of the link.
async function openLink(page, id, fragment) {
  const [run, document] = await Promise.all([readRun(page, id), page.goto(`${origin}/#${fragment}`)]);
  assert.equal(document.status(), 200, "Load the viewer from Vite preview");
  await page.getByRole("heading", { name: `neuroevo-vis: ${labels.title}`, exact: true }).waitFor({ timeout });
  return run;
}

// The checked state of the display controls, as the run controls show them.
async function checkControls(controls, expected) {
  for (const [name, checked] of expected) {
    const control = typeof name === "string" ? controls.getByRole("radio", { name, exact: true }) : controls.getByRole("checkbox", { name });
    assert.equal(await control.isChecked(), checked, `${name} ${checked ? "checked" : "unchecked"}`);
  }
}

async function checkPhoneWidth(page) {
  const { scrollWidth, clientWidth } = await page.locator("html").evaluate((el) => ({
    scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
  }));
  assert.ok(scrollWidth <= clientWidth, `Horizontal overflow: ${scrollWidth}px > ${clientWidth}px`);
}

async function checkTouchTargets(page) {
  const undersized = await page.evaluate(() => {
    const root = document.querySelector("dialog:modal") ?? document;
    const controls = root.querySelectorAll([
      'button, a[href]:not(.inline-link), summary, input:not([type="hidden"]), select, textarea',
      '[role="button"], [role="checkbox"], [role="radio"], [role="slider"], [tabindex]:not([tabindex="-1"])',
      'canvas.cursor-crosshair, canvas.cursor-pointer, .file-target',
    ].join(","));
    return [...controls].flatMap((control) => {
      if (control.matches(':disabled, [aria-disabled="true"]') || control.closest("[inert], [aria-hidden=true]")) return [];
      if (!control.checkVisibility({ visibilityProperty: true }) || control.matches(".file-target input")) return [];
      if (control.closest("details:not([open])") && !control.closest("summary")) return [];
      const { width, height } = control.getBoundingClientRect();
      if (width >= 44 && height >= 44) return [];
      const name = control.getAttribute("aria-label") || control.textContent.trim() ||
        control.labels?.[0]?.textContent.trim() || control.tagName;
      return [`${name}: ${width.toFixed(1)} × ${height.toFixed(1)} px`];
    });
  });
  assert.deepEqual(undersized, [], "Every enabled touch target must be at least 44 × 44 CSS px");
}

// Clicks or taps an export button and returns the name and the bytes of the file downloaded.
async function exportFile(page, controls, what, action) {
  const button = controls.getByRole("button", { name: labels.exp.names[what], exact: true });
  await button.scrollIntoViewIfNeeded();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout }), button[action]()]);
  const name = download.suggestedFilename();
  await controls.getByText(labels.exp.done(name), { exact: true }).waitFor();
  return { name, bytes: await readFile(await download.path()) };
}
async function withProfile(profile, run) {
  const page = await browser.newPage({ ...profile.options, locale: "en-US", reducedMotion: profile.motion ?? "reduce" });
  page.setDefaultTimeout(timeout);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  try {
    await run(page);
    if (profile.options.hasTouch) {
      await checkPhoneWidth(page);
      await checkTouchTargets(page);
    }
  } finally {
    await page.close();
    assert.deepEqual(errors, [], "Uncaught JavaScript errors");
  }
}

if (!updateDesktop) {
  // From lg up the map and the generation slider are in view together at page load, the map takes the
  // width of the main column, and the detail of a selection opens in a side panel beside it.
  for (const [width, height] of [[1280, 900], [1440, 900], [1920, 1080]]) {
    test(`${width} × ${height}: the map and the generation slider are in view at load`, () =>
      withProfile({ options: { viewport: { width, height }, deviceScaleFactor: 1 } }, async (page) => {
        const run = await openViewer(page);
        const map = await canvasAfterHeading(page, labels.map).boundingBox();
        const slider = await page.getByRole("slider", { name: labels.generationLabel }).boundingBox();
        const bar = await page.getByRole("group", { name: labels.timeline, exact: true }).boundingBox();
        for (const [name, box] of [["map", map], ["slider", slider]]) {
          assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
            `Show the whole ${name} at load (${box.x},${box.y} ${box.width} × ${box.height})`);
        }
        assert.ok(map.y + map.height <= bar.y, "Keep the map above the generation bar");
        assert.ok(map.width > map.height, `Give the map the width of the main column (${map.width} × ${map.height})`);
        if (width !== 1280) return;
        await selectMarker(page, run, "click");
        const detail = page.getByRole("dialog", { name: labels.sel.individual(0, run.T - 1), exact: true });
        await detail.waitFor({ timeout });
        // the map makes room for the detail: map and detail are seen together, with the selected marker
        const panel = await detail.locator(".sheet-panel").boundingBox();
        await page.waitForFunction((x) => document.querySelector(".view canvas").getBoundingClientRect().right <= x, panel.x, { timeout });
        const mapCanvas = canvasAfterHeading(page, labels.map);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const shrunk = await mapCanvas.boundingBox();
        assert.ok(shrunk.x + shrunk.width <= panel.x && shrunk.y >= 0 && shrunk.y + shrunk.height <= bar.y, `Keep the whole map beside the detail (${shrunk.x},${shrunk.y} ${shrunk.width} × ${shrunk.height}, detail at ${panel.x})`);
        const projection = await mapProjection(page, shrunk.width, shrunk.height, bounds(run.hex));
        const index = 2 * (run.T - 1) * run.N, markerX = shrunk.x + projection.X(run.hex[index]);
        assert.ok(markerX > shrunk.x && markerX < panel.x, "Keep the selected marker in view");
        assert.ok(panel.y + panel.height <= bar.y, "Keep the detail above the generation bar");
        // the side panel is not modal: the generation keys work with focus inside it
        const generation = page.getByRole("slider", { name: labels.generationLabel });
        await detail.getByRole("button", { name: labels.sel.goto, exact: true }).focus();
        await page.keyboard.press("ArrowLeft");
        assert.equal(await generation.inputValue(), String(run.T - 2), "ArrowLeft in the side panel changes the generation");
        await page.keyboard.press("Escape");
        await detail.waitFor({ state: "hidden", timeout });
      }),
    );
  }

  test("1280 × 720: the sidebar stays in view and no control focused by Tab is under the generation bar", () =>
    withProfile({ options: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 } }, async (page) => {
      await openViewer(page);
      const bar = await page.getByRole("group", { name: labels.timeline, exact: true }).boundingBox();
      const sidebar = page.getByRole("complementary", { name: labels.controls, exact: true });
      await sidebar.getByRole("radio").first().focus();
      let inside = 0;
      for (let i = 0; i < 40; i++) {
        const focused = await page.evaluate(() => {
          const el = document.activeElement, box = (el.closest(".seg-opt, .switch") ?? el).getBoundingClientRect();
          return { inSidebar: !!el.closest(".sidebar"), name: el.labels?.[0]?.textContent.trim() || el.textContent.trim(), top: box.top, bottom: box.bottom };
        });
        if (!focused.inSidebar) break;
        inside++;
        assert.ok(focused.bottom <= bar.y && focused.top >= 0, `Keep ${focused.name} clear of the bar (${focused.top}..${focused.bottom}, bar at ${bar.y})`);
        await page.keyboard.press("Tab");
      }
      assert.ok(inside >= 8, `Tab through the sidebar (${inside} stops)`);
      await page.evaluate(() => window.scrollTo(0, 700));
      const box = await sidebar.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= bar.y + 1, `Keep the sidebar in view after a scroll (${box.y}..${box.y + box.height})`);
    }),
  );

  test("iPhone 13 (390 px): targets meet the touch minimum and detail focus returns to the opener or map", () =>
    withProfile(profiles[1], async (page) => {
      await page.goto(`${origin}#run=moons_ga_42&gen=12&ind=10.4`);
      const sheet = page.getByRole("dialog", { name: labels.sel.individual(3, 10), exact: true });
      await sheet.waitFor({ timeout });
      assert.equal(await page.evaluate(() => innerWidth), 390);
      await checkTouchTargets(page);
      await page.keyboard.press("Tab");
      assert.ok(await page.locator("header :is(a, button):focus").count(), "A linked peek leaves the header first in the tab order");

      const expand = sheet.getByRole("button", { name: labels.sel.expand, exact: true });
      const clear = sheet.getByLabel(labels.sel.clear, { exact: true });
      await expand.tap();
      await page.locator("dialog.detail-sheet:modal").waitFor({ timeout });
      const collapse = sheet.getByRole("button", { name: labels.sel.collapse, exact: true });
      await collapse.focus();
      await page.keyboard.press("Tab");
      assert.equal(await clear.evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press("Shift+Tab");
      assert.equal(await collapse.evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press("Shift+Tab");
      assert.ok(await sheet.evaluate((el) => document.activeElement === document.body || el.contains(document.activeElement)),
        "Reverse tabbing at the boundary cannot focus a background control");
      await collapse.focus();
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden", timeout });
      await page.locator("section:focus").filter({ has: page.getByRole("heading", { name: labels.map, exact: true }) }).waitFor({ timeout });

      const best = page.getByRole("button", { name: labels.sel.best, exact: true });
      await best.tap();
      const detail = page.locator("dialog.detail-sheet[open]");
      await detail.getByRole("button", { name: labels.sel.expand, exact: true }).tap();
      await page.locator("dialog.detail-sheet:modal").waitFor({ timeout });
      await page.keyboard.press("Escape");
      await detail.waitFor({ state: "hidden", timeout });
      await best.and(page.locator(":focus")).waitFor({ timeout });

      const controls = page.getByRole("button", { name: new RegExp(`^${labels.controls}`) });
      await controls.tap();
      await page.locator("dialog:modal").waitFor({ timeout });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.locator("section:focus").filter({ has: page.getByRole("heading", { name: labels.map, exact: true }) }).waitFor({ timeout });
    }),
  );

  test("iPad landscape: the wide viewer has 44px touch targets", () =>
    withProfile({ options: devices["iPad (gen 7) landscape"] }, async (page) => {
      const run = await openViewer(page);
      assert.ok(await page.evaluate(() => matchMedia("(min-width: 1024px) and (pointer: coarse)").matches));
      await page.getByRole("radio", { name: labels.tasks.moons, exact: true }).waitFor();
      await checkTouchTargets(page);
      await selectMarker(page, run, "tap");
      await waitForPaint(canvasAfterHeading(page, labels.sel.task));
    }),
  );

  for (const [name, options, wholeMap] of [
    ["iPhone SE (3rd gen)", devices["iPhone SE (3rd gen)"], true],
    ["iPad Mini", devices["iPad Mini"], false],
    ["844 × 390 landscape phone", { ...devices["iPhone 13"], viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } }, false],
  ]) {
    const { defaultBrowserType, ...rest } = options;
    test(`${name}: the detail sheet at peek height keeps ${wholeMap ? "the whole map" : "the selected marker"} in view`, () =>
      withProfile({ options: rest, motion: "no-preference" }, async (page) => {
        const run = await openViewer(page);
        await selectMarker(page, run, "tap");
        await page.getByRole("dialog", { name: labels.sel.individual(0, run.T - 1), exact: true }).waitFor({ timeout });
        await checkPeek(page, run, wholeMap);
      }),
    );
  }

  test("iPhone 13: map controls repaint without a generation change", () =>
    withProfile(profiles.find(({ name }) => name === "iPhone 13"), async (page) => {
      const run = await openViewer(page);
      const map = canvasAfterHeading(page, labels.map);
      const generation = page.getByRole("slider", { name: labels.generationLabel });
      await waitForPaint(map);
      await page.getByRole("button", { name: new RegExp(`^${labels.controls}`) }).tap();
      const sheet = controlsSheet(page);
      await sheet.waitFor({ timeout });
      for (const control of [
        sheet.getByRole("radio", { name: labels.colors.fit, exact: true }),
        sheet.getByText(labels.flow, { exact: true }),
        sheet.getByRole("radio", { name: labels.markersOpt.orig, exact: true }),
      ]) {
        await control.scrollIntoViewIfNeeded();
        const previousImage = await map.evaluate((canvas) => canvas.toDataURL());
        await control.tap();
        await waitForPaint(map, previousImage);
        assert.equal(await generation.inputValue(), String(run.T - 1));
      }
    }),
  );

  test("desktop: the map is exported from the sidebar", () =>
    withProfile(profiles[0], async (page) => {
      const run = await openViewer(page);
      const controls = await runControls(page, false, "click");
      const gen = run.T - 1;
      const map = await exportFile(page, controls, "mapSvg", "click");
      assert.equal(map.name, `moons_ga_42_all_g${gen}_map.svg`);
      const svg = map.bytes.toString("utf8");
      assert.match(svg, /^<\?xml[^]*<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
      // T x N markers and the N outlines of the generation shown
      assert.equal((svg.match(/<circle /g) ?? []).length, run.T * run.N + run.N);
      for (const text of [labels.map, `${labels.tasks.moons} · ${labels.algos.ga} · ${labels.seed} 42`, labels.generation(gen)]) assert.ok(svg.includes(text), text);

      await controls.getByRole("radio", { name: labels.windows.late, exact: true }).click();
      const png = PNG.sync.read((await exportFile(page, controls, "mapPng", "click")).bytes);
      assert.equal(png.width, 3 * 632, "PNG at 3 times the figure width");
      assert.ok(png.height > png.width, "Header, panel and legend");
      assert.equal(await controls.getByRole("button", { name: /CSV|Field|Cells/ }).count(), 0, "No table or field export");

      // a run opened from disk is named by its id
      await controls.locator('input[data-open="folder"]').setInputFiles(fileURLToPath(localRun));
      const fixture = JSON.parse(await readFile(new URL("synthetic_ga_0.json", localRun), "utf8"));
      await controls.getByRole("region", { name: labels.local.label, exact: true }).getByText(fixture.run.title, { exact: true }).waitFor();
      const local = await exportFile(page, controls, "mapSvg", "click");
      assert.equal(local.name, `${fixture.run.id}_late_g${fixture.T - 1}_map.svg`);
      assert.ok(local.bytes.toString("utf8").includes(fixture.run.title));
    }),
  );

  test("desktop: runs open from a folder, by drag and drop, and in version 1.0.0; other files are refused", () =>
    withProfile(profiles[0], async (page) => {
      await openViewer(page);
      const controls = await runControls(page, false, "click");
      const local = controls.getByRole("region", { name: labels.local.label, exact: true });
      const alert = controls.getByRole("alert");
      const fixture = JSON.parse(await readFile(new URL("synthetic_ga_0.json", localRun), "utf8"));
      const asFile = (name, value) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(value)) });
      await page.getByText(labels.read.find((r) => r.includes("own UMAP")), { exact: true }).waitFor();

      // another major version and an invalid file are refused; the published run stays
      await controls.locator('input[data-open="files"]').setInputFiles([asFile("next.json", { ...fixture, schema_version: "2.0.0" })]);
      await alert.getByText(labels.local.errors.version("next.json", "2.0.0", 1), { exact: true }).waitFor();
      await controls.locator('input[data-open="files"]').setInputFiles([asFile("broken.json", { ...fixture, T: "4" })]);
      await alert.getByText(labels.local.errors.invalid("broken.json"), { exact: true }).waitFor();
      await alert.getByText(labels.local.problem.type("$.T", { expected: ["integer"], got: "string" }), { exact: true }).waitFor();
      await controls.locator('input[data-open="files"]').setInputFiles([asFile("old.json", { ...fixture, schema_version: "1.0.0" })]);
      await alert.getByText(labels.local.errors.explicit("old.json"), { exact: true }).waitFor();
      assert.equal(await local.count(), 0, "Keep the published run after a refused file");

      // a folder with the run JSON and every side file: the decision map is drawn
      await controls.locator('input[data-open="folder"]').setInputFiles(fileURLToPath(localRun));
      await local.getByText(fixture.run.title, { exact: true }).waitFor();
      assert.equal(await alert.count(), 0, "Clear the message of the refused file");
      const guide = page.locator("details").filter({ hasText: labels.reading });
      await guide.getByText(labels.local.about(fixture.T, fixture.N, fixture.run.genome.dimension), { exact: true }).waitFor();
      await guide.getByText(labels.local.aboutUmap(fixture.parameters.umap), { exact: true }).waitFor();
      await guide.getByText(labels.local.aboutFlow(fixture.parameters.flow), { exact: true }).waitFor();
      assert.equal(await guide.getByText(labels.about, { exact: true }).count(), 0);
      await selectMarker(page, fixture, "click");
      await waitForPaint(canvasAfterHeading(page, labels.sel.task));
      await page.getByTitle(labels.sel.fitnessDir(fixture.run.fitness.name, true), { exact: true })
        .getByText(labels.sel.fitnessDir(fixture.run.fitness.name, true), { exact: true }).waitFor();
      await local.getByRole("button", { name: labels.local.close, exact: true }).click();
      await local.waitFor({ state: "detached" });
      await guide.getByText(labels.about, { exact: true }).waitFor();

      // a published run, written back in version 1.0.0 (without the keys of 1.1.0, so that its side
      // files are found by the names derived from task, algo and seed), dropped with its side files
      const names = ["moons_ga_42.json", "moons_ga_42.w.bin", "data_moons_42.json"];
      const contents = await Promise.all(names.map((n) => readFile(new URL(`../../dist/data/${n}`, import.meta.url))));
      const legacy = JSON.parse(contents[0]);
      for (const k of ["schema_version", "parameters", "provenance", "run", "files"]) delete legacy[k];
      delete legacy.summary.by_window;
      contents[0] = Buffer.from(JSON.stringify(legacy));
      const transfer = await page.evaluateHandle(([names, contents]) => {
        const dt = new DataTransfer();
        names.forEach((n, k) => dt.items.add(new File([new Uint8Array(contents[k])], n)));
        return dt;
      }, [names, contents.map((c) => [...c])]);
      await page.dispatchEvent("main", "dragenter", { dataTransfer: transfer });
      await page.locator(".drop-target").getByText(labels.local.drop, { exact: true }).waitFor();
      await page.dispatchEvent("main", "drop", { dataTransfer: transfer });
      await local.getByText("moons_ga_42", { exact: true }).waitFor();
      await local.getByText(`moons_ga_42.json · ${labels.local.version("1.0.0")}`, { exact: true }).waitFor();
      await page.locator(".drop-target").waitFor({ state: "detached" });
      const run = JSON.parse(contents[0]);
      await guide.getByText(labels.local.about(run.T, run.N), { exact: true }).waitFor();
      assert.equal(await guide.getByText(labels.about, { exact: true }).count(), 0);
      await selectMarker(page, run, "click");
      await waitForPaint(canvasAfterHeading(page, labels.sel.task));
    }),
  );

  test("desktop: a link made with a run opened from disk says so and applies its view to the run opened next", () =>
    withProfile(profiles[0], async (page) => {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
      const fragment = "run=local&gen=2&period=middle&ind=2.2&cell=1.1&bg=disp&panel=field&scale=common";
      let published = await openLink(page, "moons_ga_42", fragment);
      const controls = await runControls(page, false, "click");
      await controls.getByText(labels.link.linkedLocal, { exact: true }).waitFor({ timeout });
      // the link stays in the address bar while it waits for a run opened from disk, also after a
      // reload, and Copy link copies it
      await waitForPaint(canvasAfterHeading(page, labels.map));
      await page.waitForTimeout(800);
      assert.equal(new URL(page.url()).hash, `#${fragment}`, "Keep the link after the view settles");
      [published] = await Promise.all([readRun(page, "moons_ga_42"), page.reload()]);
      await controls.getByText(labels.link.linkedLocal, { exact: true }).waitFor({ timeout });
      await waitForPaint(canvasAfterHeading(page, labels.map));
      await page.waitForTimeout(800);
      assert.equal(new URL(page.url()).hash, `#${fragment}`, "Keep the link after a reload");
      const header = page.locator("header");
      await header.getByRole("button", { name: labels.link.copy, exact: true }).click();
      await header.getByRole("status").getByText(labels.link.copied, { exact: true }).waitFor({ timeout });
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), page.url(), "Copy the link that waits");
      // the generation and the individual of the link are not applied to the published run
      await page.waitForFunction((g) => document.querySelector('input[type="range"]')?.value === g, String(published.T - 1), { timeout });
      assert.equal(await page.locator("dialog.detail-sheet[open]").count(), 0, "No individual selected in the published run");
      await checkControls(controls, [[labels.windows.middle, true]]);
      await controls.locator('input[data-open="files"]').setInputFiles(["synthetic_ga_0.json", "synthetic_ga_0.w.bin"].map((n) => fileURLToPath(new URL(n, localRun))));
      await page.locator("dialog.detail-sheet").getByRole("heading", { name: labels.sel.individual(1, 2), exact: true }).waitFor({ timeout });
      assert.equal(await page.getByRole("slider", { name: labels.generationLabel }).inputValue(), "2");
      assert.equal(await controls.getByText(labels.link.linkedLocal, { exact: true }).count(), 0, "The note leaves once the run is opened");
      await controls.getByText(labels.link.localNote, { exact: true }).waitFor();
      await page.waitForURL((url) => new URLSearchParams(url.hash.slice(1)).get("run") === "local", { timeout });
      await header.getByRole("button", { name: labels.link.copy, exact: true }).click();
      await header.getByRole("status").getByText(labels.link.copiedLocal, { exact: true }).waitFor({ timeout });
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(copied, page.url(), "Copy the URL of the view");
      assert.match(copied, /#run=local&gen=2&.*period=middle&.*ind=2\.2/);
    }),
  );

  test("desktop: choosing a published run gives up a link made with a run opened from disk", () =>
    withProfile(profiles[0], async (page) => {
      await openLink(page, "moons_ga_42", "run=local&gen=2&color=fit&ind=2.2");
      const controls = await runControls(page, false, "click");
      await controls.getByText(labels.link.linkedLocal, { exact: true }).waitFor({ timeout });
      const [run] = await Promise.all([readRun(page, "moons_ga_7"), controls.getByRole("radio", { name: "7", exact: true }).click()]);
      await controls.getByText(labels.link.linkedLocal, { exact: true }).waitFor({ state: "detached", timeout });
      await page.waitForURL((url) => url.hash === `#${encodeView({
        run: { task: "moons", algo: "ga", seed: "7" }, gen: run.T - 1, color: "fit", win: "all", markers: "hex",
        flow: true, sel: null,
      })}`, { timeout });
      assert.equal(await page.locator("dialog.detail-sheet[open]").count(), 0, "The individual of the link is not applied");
    }),
  );

  test("desktop: a malformed dataset side file hides the decision map and leaves the viewer usable", () =>
    withProfile(profiles[0], async (page) => {
      await openViewer(page);
      const controls = await runControls(page, false, "click");
      const local = controls.getByRole("region", { name: labels.local.label, exact: true });
      const fixture = JSON.parse(await readFile(new URL("synthetic_ga_0.json", localRun), "utf8"));
      const weights = await readFile(new URL("synthetic_ga_0.w.bin", localRun));
      const detail = page.locator("dialog.detail-sheet");
      const unreadable = labels.local.unreadable(["synthetic_ga_0.data.json"]);
      for (const dataset of ["{}", '{"X":[1,2,3],"y":"zz"}', "not json"]) {
        await controls.locator('input[data-open="files"]').setInputFiles([
          { name: "synthetic_ga_0.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fixture)) },
          { name: "synthetic_ga_0.w.bin", mimeType: "application/octet-stream", buffer: weights },
          { name: "synthetic_ga_0.data.json", mimeType: "application/json", buffer: Buffer.from(dataset) },
        ]);
        await local.getByText(fixture.run.title, { exact: true }).waitFor();
        await waitForPaint(canvasAfterHeading(page, labels.map));
        await page.getByRole("button", { name: labels.sel.best, exact: true }).first().click();
        await detail.getByText(unreadable, { exact: true }).waitFor();
        await detail.locator("svg.network-diagram").waitFor();
        assert.equal(await detail.getByText(labels.sel.loading, { exact: true }).count(), 0, `No loading state with ${dataset}`);
        assert.equal(await page.getByTitle(labels.sel.accHelp, { exact: true }).count(), 0, `No accuracy with ${dataset}`);
        await local.getByRole("button", { name: labels.local.close, exact: true }).click();
        await local.waitFor({ state: "detached" });
      }
      // published runs still load and draw their decision map afterwards
      const [run] = await Promise.all([readRun(page, "moons_ga_7"), page.getByRole("radio", { name: "7", exact: true }).click()]);
      await waitForPaint(canvasAfterHeading(page, labels.map));
      await selectMarker(page, run, "click");
      await waitForPaint(canvasAfterHeading(page, labels.sel.task));
    }),
  );

  for (const profile of profiles) {
    const phone = profile.options.hasTouch;
    const action = phone ? "tap" : "click";
    test(`${profile.name}: selecting a Make Moons individual draws its decision map`, () =>
      withProfile(profile, async (page) => {
        const run = await openViewer(page);
        if (phone) await checkPhoneWidth(page);
        await selectMarker(page, run, action);
        await waitForPaint(canvasAfterHeading(page, labels.sel.task));
      }),
    );

    test(`${profile.name}: a run opened from disk replaces the published run until it is closed`, () =>
      withProfile(profile, async (page) => {
        await openViewer(page);
        const run = JSON.parse(await readFile(new URL("synthetic_ga_0.json", localRun), "utf8"));
        // nothing is requested from the server for a local run (its files are read in the browser)
        const requested = [];
        page.on("request", (request) => { if (new URL(request.url()).pathname.includes("/data/")) requested.push(request.url()); });
        const controls = await runControls(page, phone, action);
        // the dataset file is left out: the network is shown, the decision map is not
        await controls.locator('input[data-open="files"]').setInputFiles(["synthetic_ga_0.json", "synthetic_ga_0.w.bin"].map((n) => fileURLToPath(new URL(n, localRun))));
        if (phone) {
          await controlsSheet(page).waitFor({ state: "hidden", timeout });
          await page.getByRole("button", { name: new RegExp(`^${labels.controls}: ${run.run.title}`) }).waitFor({ timeout });
        }
        await waitForPaint(canvasAfterHeading(page, labels.map));
        await selectMarker(page, run, action);
        const missing = labels.local.missing(["synthetic_ga_0.data.json"]);
        await page.locator("dialog.detail-sheet").getByText(missing, { exact: true }).waitFor({ state: "attached", timeout });
        await page.locator("dialog.detail-sheet svg.network-diagram").waitFor({ state: "attached", timeout });
        assert.equal(await page.getByTitle(labels.sel.accHelp, { exact: true }).count(), 0, "No accuracy without the dataset");
        const local = (await runControls(page, phone, action)).getByRole("region", { name: labels.local.label, exact: true });
        await local.getByText(run.run.title, { exact: true }).waitFor();
        await local.getByText(labels.local.hiddenFile(labels.local.features.decision, ["synthetic_ga_0.data.json"]), { exact: true }).waitFor();
        assert.deepEqual(requested, [], "Read the local run without requests to the server");
        // closing it returns to the published run that was shown before
        const [published] = await Promise.all([readRun(page, "moons_ga_42"), local.getByRole("button", { name: labels.local.close, exact: true })[action]()]);
        assert.equal(published.task, "moons");
        await (phone ? controlsSheet(page) : page).getByRole("radio", { name: labels.tasks.moons, exact: true }).waitFor({ timeout });
        if (phone) await controlsSheet(page).getByRole("button", { name: labels.close, exact: true })[action]();
      }),
    );

    test(`${profile.name}: a link restores the view and the URL follows it without new history entries`, () =>
      withProfile(profile, async (page) => {
                const sel = { g: 10, i: 3 }, gen = 12;
        const view = {
          run: { task: "moons", algo: "ga", seed: "7" }, gen, color: "fit", win: "early", markers: "orig",
          flow: false, sel,
        };
        const fragment = encodeView(view);
        await openLink(page, "moons_ga_7", fragment);
        const slider = page.getByRole("slider", { name: labels.generationLabel });
        await page.waitForFunction((g) => document.querySelector('input[type="range"]')?.value === g, String(gen), { timeout });
        await page.locator("dialog.detail-sheet").getByRole("heading", { name: labels.sel.individual(sel.i, sel.g), exact: true }).waitFor({ state: "attached", timeout });
        const controls = await runControls(page, phone, action);
        await checkControls(controls, [
          [labels.tasks.moons, true], [labels.algos.ga, true], ["7", true], [labels.colors.fit, true], [labels.windows.early, true],
          [labels.markersOpt.orig, true], [new RegExp(`^${labels.flow}`), false],
        ]);
        assert.equal(new URL(page.url()).hash, `#${fragment}`, "Keep the link of the view");
        // a change of the view replaces the URL: the history does not grow
        const entries = await page.evaluate(() => history.length);
        await controls.getByRole("radio", { name: labels.windows.late, exact: true })[action]();
        await page.waitForURL((url) => url.hash === `#${encodeView({ ...view, win: "late" })}`, { timeout });
        // copying the link announces it politely
        // Copy link: in the header from lg up, at the top of the page; below lg in the run controls sheet
        const copyArea = phone ? controls : page.locator("header");
        const copyButton = copyArea.getByRole("button", { name: labels.link.copy, exact: true });
        if (!phone) {
          // its place on the page, which is in view when the page is opened at the top
          const bottom = await copyButton.evaluate((el) => el.getBoundingClientRect().bottom + scrollY);
          assert.ok(bottom <= 120, `Copy link is at the top of the page (bottom at ${bottom}px)`);
        }
        await copyButton[action]();
        await copyArea.getByRole("status").getByText(new RegExp(`^(${labels.link.copied}|${labels.link.failed})$`)).waitFor({ timeout });
        if (phone) {
          await controlsSheet(page).getByRole("button", { name: labels.close, exact: true })[action]();
          await controlsSheet(page).waitFor({ state: "hidden", timeout });
        }
        // playing writes the URL once, when it stops, and not on every generation
        await page.evaluate(() => {
          const replace = history.replaceState.bind(history);
          window.__replaced = 0;
          history.replaceState = (...args) => { window.__replaced++; return replace(...args); };
        });
        await slider.focus();
        await page.keyboard.press("Home");
        await page.getByRole("button", { name: labels.play, exact: true })[action]();
        await page.waitForTimeout(1200);
        await page.getByRole("button", { name: labels.pause, exact: true })[action]();
        const played = Number(await slider.inputValue());
        assert.ok(played > 3, `Playback advanced (${played})`);
        await page.waitForURL((url) => new URLSearchParams(url.hash.slice(1)).get("gen") === String(played), { timeout });
        const replaced = await page.evaluate(() => window.__replaced);
        assert.ok(replaced <= 3, `Replace the URL a few times, not once per generation (${replaced} times for ${played} generations)`);
        assert.equal(await page.evaluate(() => history.length), entries, "No history entry added");
      }),
    );

    test(`${profile.name}: a link with invalid values falls back to the defaults`, () =>
      withProfile(profile, async (page) => {
        const run = await openLink(page, "moons_ga_42", "run=moons_cma_9&gen=99999&period=nope&color=&flow=2&ind=9.999&markers=orig");
        await waitForPaint(canvasAfterHeading(page, labels.map));
        await page.waitForFunction((g) => document.querySelector('input[type="range"]')?.value === g, String(run.T - 1), { timeout });
        assert.equal(await page.locator("dialog.detail-sheet[open]").count(), 0, "No individual selected");
        // the valid value of the link is kept
        await page.waitForURL((url) => url.hash === `#${encodeView({
          run: { task: "moons", algo: "ga", seed: "42" }, gen: run.T - 1, color: "gen", win: "all", markers: "orig",
          flow: true, sel: null,
        })}`, { timeout });
        const controls = await runControls(page, phone, action);
        await checkControls(controls, [["42", true], [labels.colors.gen, true], [labels.windows.all, true], [labels.markersOpt.orig, true]]);
        if (phone) await controlsSheet(page).getByRole("button", { name: labels.close, exact: true })[action]();
      }),
    );

    if (phone) {
      test(`${profile.name}: joint map taps prefer the highlighted generation and preserve selection on a miss`, () =>
        withProfile(profile, async (page) => {
          const run = await openViewer(page);
          const canvas = canvasAfterHeading(page, labels.map);
          const { width, height } = await canvas.evaluate((el) => ({
            width: el.clientWidth, height: el.clientHeight,
          }));
          const bbox = bounds(run.hex);
          const projection = await mapProjection(page, width, height, bbox);
          const points = Array.from({ length: run.N * run.T }, (_, index) => ({
            x: projection.X(run.hex[2 * index]),
            y: projection.Y(run.hex[2 * index + 1]),
            index,
          }));
          const nearest = (x, y, candidates = points) => candidates.reduce((best, point) => {
            const distance = Math.hypot(point.x - x, point.y - y);
            return distance < best.distance ? { point, distance } : best;
          }, { distance: Infinity });
          const expectSelection = (index) => page.getByRole("heading", {
            name: labels.sel.individual(index % run.N, Math.floor(index / run.N)),
            exact: true,
          }).waitFor();

          const lastGeneration = points.slice(-run.N);
          const highlightedHeading = page.getByRole("heading", {
            name: new RegExp(`^Individual \\d+ · generation ${run.T - 1}$`),
          });
          for (const { x, y } of lastGeneration.slice(0, 30)) {
            await canvas.tap({ position: { x: x + 10, y } });
            await highlightedHeading.waitFor();
          }

          const mouseTarget = points.find(({ x, y, index }) =>
            index < (run.T - 1) * run.N && nearest(x, y, lastGeneration).distance < 12);
          assert.ok(mouseTarget, "Another generation has a marker near a highlighted marker");
          await canvas.click({ position: { x: mouseTarget.x, y: mouseTarget.y } });
          await expectSelection(mouseTarget.index);

          const generation = page.getByRole("slider", { name: labels.generationLabel, exact: true });
          const samples = [
            points.find(({ x }) => x === projection.X(bbox.x0)),
            nearest(width / 2, height / 2).point,
            points.find(({ x }) => x === projection.X(bbox.x1)),
          ];
          for (const { x, y, index } of samples) {
            await generation.fill(String(Math.floor(index / run.N)));
            await canvas.tap({ position: { x, y } });
            await expectSelection(index);
          }

          const currentGen = Math.floor(samples.at(-1).index / run.N);
          const currentPoints = points.slice(currentGen * run.N, (currentGen + 1) * run.N);
          let near;
          let miss;
          for (let y = 4; y < height - 4 && !(near && miss); y += 4) {
            for (let x = 4; x < width - 4 && !(near && miss); x += 4) {
              const { point, distance } = nearest(x, y);
              // A tap can be rounded to a whole CSS pixel. Use an offset with an unambiguous nearest marker.
              if (!near && distance > 20 && distance < 24 && nearest(x, y, currentPoints).distance > 28 &&
                  [[-1, -1], [-1, 1], [1, -1], [1, 1]].every(([dx, dy]) => nearest(x + dx, y + dy).point === point)) {
                near = { x, y, index: point.index };
              }
              if (distance > 30) miss ??= { x, y };
            }
          }
          assert.ok(near && miss, "The recorded map has a near tap and an empty area");
          await canvas.tap({ position: { x: near.x, y: near.y } });
          await expectSelection(near.index);
          await canvas.tap({ position: miss });
          await expectSelection(near.index);
        }),
      );

      test(`${profile.name}: the map leads and the run controls open in a modal sheet`, (t) =>
        withProfile(profile, async (page) => {
          await openViewer(page);
          const map = canvasAfterHeading(page, labels.map);
          await waitForPaint(map);
          const box = await map.boundingBox();
          const bar = await page.getByRole("group", { name: labels.timeline, exact: true }).boundingBox();
          assert.ok(box.y + box.height <= bar.y, "Show the whole joint map in the first screen, above the generation bar");
          // issue #99: a compact header, a wide map and a one-row bar
          const viewport = page.viewportSize();
          const summary = await page.getByRole("button", { name: new RegExp(`^${labels.controls}`) }).boundingBox();
          assert.ok(summary.y + summary.height <= 130, `Header and run summary end by about 130 px (${summary.y + summary.height})`);
          const period = await page.getByRole("button", { name: new RegExp(`^${labels.controls}`) }).getByText(labels.windows.all, { exact: false }).boundingBox();
          assert.ok(period.x + period.width <= summary.x + summary.width, "Keep the period of the run summary visible");
          assert.ok(box.width >= 0.85 * viewport.width, `The map takes at least 85% of the width (${box.width} of ${viewport.width})`);
          assert.ok(bar.height <= 64, `The generation bar is at most 64 px high (${bar.height})`);
          const play = await page.getByRole("group", { name: labels.timeline, exact: true }).getByRole("button").boundingBox();
          const scrub = await page.getByRole("slider", { name: labels.generationLabel, exact: true }).boundingBox();
          assert.ok(scrub.y < play.y + play.height && play.y < scrub.y + scrub.height, "Play and the slider share one row");
          const info = page.getByRole("button", { name: labels.mapInfo, exact: true });
          const subtitle = page.getByText(labels.mapSub, { exact: true });
          assert.equal(await subtitle.isVisible(), false, "Collapse the map subtitle");
          await info.tap();
          await subtitle.waitFor({ timeout });
          assert.equal(await info.getAttribute("aria-expanded"), "true");
          await info.tap();
          await subtitle.waitFor({ state: "hidden", timeout });
          await waitForPaint(map);
          assert.equal(await page.locator("details").first().evaluate((el) => el.open), false, "Collapse the reading guide");
          const opener = page.getByRole("button", { name: new RegExp(`^${labels.controls}`) });
          await opener.tap();
          const sheet = controlsSheet(page);
          await sheet.waitFor({ timeout });
          await checkTouchTargets(page);
          assert.ok(await page.evaluate(() => !!document.activeElement?.closest("dialog")), "Move focus into the sheet");
          assert.ok(await page.evaluate(() => {
            const button = document.querySelector("main button");
            button.focus();
            return document.activeElement !== button;
          }), "Make the page behind the sheet inert");
          const [run] = await Promise.all([
            readRun(page, "circles_ga_42"),
            sheet.getByRole("radio", { name: labels.tasks.circles, exact: true }).tap(),
          ]);
          assert.equal(run.task, "circles");
          await page.keyboard.press("Escape");
          await sheet.waitFor({ state: "hidden", timeout });
          assert.ok(await opener.evaluate((el) => el === document.activeElement), "Return focus to the run summary button");
          assert.match(await opener.textContent(), new RegExp(labels.tasks.circles));

          // The sheet body scrolls by touch. A swipe on the exposed map must not scroll the page
          // behind the sheet, now or through its momentum after the sheet closes. Synthetic touch
          // scrolling does not move anything in some headless environments (the CI runner); the
          // probe below skips these checks there.
          const mapTop = () => map.evaluate((el) => el.getBoundingClientRect().top);
          const session = await page.context().newCDPSession(page);
          await page.evaluate(() => window.scrollTo(0, 0));
          await session.send("Input.synthesizeScrollGesture", { x: 195, y: 400, yDistance: -200, gestureSourceType: "touch", speed: 1000 });
          const touchScrolls = await page.waitForFunction(() => window.scrollY > 0, null, { timeout: 2_000 }).then(() => true, () => false);
          if (!touchScrolls) t.diagnostic("Synthetic touch scrolling has no effect here; the gesture checks are skipped.");
          else {
            await page.evaluate(() => window.scrollTo(0, 0));
            await opener.tap();
            await sheet.waitFor({ timeout });
            const body = await sheet.locator(".sheet-body").boundingBox();
            await session.send("Input.synthesizeScrollGesture", {
              x: body.x + body.width / 2, y: body.y + body.height - 20, yDistance: -150, gestureSourceType: "touch", speed: 1000,
            });
            // The scroll can land after the gesture call returns. In the CI runner a synthetic touch
            // scroll inside the top-layer dialog is sometimes ignored even where the page scrolls,
            // so this is reported rather than asserted; it passes in local Chromium.
            const bodyScrolls = await page.waitForFunction((el) => el.scrollTop > 0, await sheet.locator(".sheet-body").elementHandle(), { timeout: 5_000 })
              .then(() => true, () => false);
            if (!bodyScrolls) t.diagnostic("The synthetic touch scroll did not move the sheet body.");
            const before = await mapTop();
            await session.send("Input.synthesizeScrollGesture", {
              x: 195, y: Math.max(40, before + 60), yDistance: -300, gestureSourceType: "touch", speed: 2000,
            });
            assert.equal(await mapTop(), before, "Keep the page still behind the open sheet");
            await sheet.getByRole("button", { name: labels.close, exact: true }).tap();
            await sheet.waitFor({ state: "hidden", timeout });
            await page.waitForFunction((el) => el === document.activeElement, await opener.elementHandle(), { timeout });
            await page.waitForTimeout(500);
            assert.equal(await mapTop(), before, "Keep the page where it was after the sheet closes");
          }

          // Safari does not focus a tapped button; focus must still return to the opener.
          await page.evaluate(() => document.activeElement?.blur());
          await opener.dispatchEvent("click");
          await sheet.waitFor({ timeout });
          await sheet.getByRole("button", { name: labels.close, exact: true }).dispatchEvent("click");
          await sheet.waitFor({ state: "hidden", timeout });
          await page.waitForFunction((el) => el === document.activeElement, await opener.elementHandle(), { timeout });
        }),
      );
    }

    if (phone) {
      test(`${profile.name}: a selection opens its detail in a sheet that leaves the map and the bar usable`, () =>
        withProfile({ ...profile, motion: "no-preference" }, async (page) => {
          const run = await openViewer(page);
          await selectMarker(page, run, "tap");
          const sheet = page.getByRole("dialog", { name: labels.sel.individual(0, run.T - 1), exact: true });
          await sheet.waitFor({ timeout });
          const panel = page.locator("dialog.detail-sheet .sheet-panel");
          const bar = page.getByRole("group", { name: labels.timeline, exact: true });
          // with the slide-in animation (default motion), measured once the sheet has settled
          const peek = await checkPeek(page, run, true);
          assert.equal(await sheet.evaluate((el) => el.matches(":modal")), false, "Leave the page usable at peek height");

          // the bar changes the generation while the detail stays open, and the sheet's actions work
          const slider = bar.getByRole("slider", { name: labels.generationLabel, exact: true });
          await slider.tap({ position: { x: 1, y: (await slider.boundingBox()).height / 2 } });
          assert.equal(await slider.inputValue(), "0");
          await sheet.getByRole("button", { name: labels.sel.goto, exact: true }).tap();
          assert.equal(await slider.inputValue(), String(run.T - 1));
          await sheet.getByRole("button", { name: labels.sel.selectParent, exact: true }).tap();
          const parent = run.parent[(run.T - 1) * run.N];
          const parentSheet = page.getByRole("dialog", { name: labels.sel.individual(parent, run.T - 2), exact: true });
          await parentSheet.waitFor({ timeout });

          // expanded, the sheet is modal and its canvas is drawn at the device resolution
          await parentSheet.getByRole("button", { name: labels.sel.expand, exact: true }).tap();
          await page.waitForFunction(() => document.querySelector("dialog.detail-sheet")?.matches(":modal"), null, { timeout });
          assert.ok((await panel.boundingBox()).height > peek.height, "Expand the sheet");
          const task = canvasAfterHeading(page, labels.sel.task);
          await waitForPaint(task);
          // draw.js fit() renders at the device pixel ratio, capped at 2
          await page.waitForFunction((el) => Math.abs(el.width - Math.round(el.clientWidth * Math.min(2, devicePixelRatio))) <= 1,
            await task.elementHandle(), { timeout });
          await parentSheet.getByRole("button", { name: labels.sel.collapse, exact: true }).tap();
          await page.waitForFunction(() => !document.querySelector("dialog.detail-sheet")?.matches(":modal"), null, { timeout });

          // Escape belongs to the run-controls sheet while that modal sheet is open over the peek
          await page.getByRole("button", { name: new RegExp(`^${labels.controls}`) }).tap();
          await controlsSheet(page).waitFor({ timeout });
          await page.keyboard.press("Escape");
          await controlsSheet(page).waitFor({ state: "hidden", timeout });
          assert.ok(await parentSheet.isVisible(), "Escape in the run-controls sheet leaves the detail open");

          // the peek is not modal: Escape closes it with focus on the generation bar too
          await slider.focus();
          await page.keyboard.press("Escape");
          await parentSheet.waitFor({ state: "hidden", timeout });
          await page.getByText(labels.sel.emptyTouch, { exact: true }).waitFor({ timeout });
        }),
      );

      test(`${profile.name}: the generation bar plays and scrubs by touch without hiding content`, () =>
        withProfile(profile, async (page) => {
          const run = await openViewer(page);
          const bar = page.getByRole("group", { name: labels.timeline, exact: true });
          await checkTouchTargets(page);
          const slider = bar.getByRole("slider", { name: labels.generationLabel, exact: true });
          const box = await slider.boundingBox();
          assert.ok(box.height >= 44, "Give the slider at least 44 px of touch height");
          await slider.tap({ position: { x: 1, y: box.height / 2 } });
          assert.equal(await slider.inputValue(), "0", "Scrub to the first generation by touch");
          await bar.getByText(`0 / ${run.T - 1}`, { exact: true }).waitFor({ timeout });
          assert.equal(await slider.getAttribute("aria-valuetext"), `${labels.generation(0)} ${labels.of} ${run.T - 1}`, "Announce the generation in words");
          await bar.getByRole("button", { name: labels.play, exact: true }).tap();
          await page.waitForFunction((el) => Number(el.value) > 0, await slider.elementHandle(), { timeout });
          await bar.getByRole("button", { name: labels.pause, exact: true }).tap();
          const paused = await slider.inputValue();
          await page.waitForTimeout(400);
          assert.equal(await slider.inputValue(), paused, "Pause from the bar");
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          const footer = await page.locator("footer").boundingBox();
          const barBox = await bar.boundingBox();
          assert.ok(footer.y + footer.height <= barBox.y, "Keep the last content clear of the bar");
        }),
      );
    }

    if (!phone) {
    }

    const task = phone ? "mnist" : "mnist-h4";
    test(`${profile.name}: selecting an ${labels.tasks[task]} individual loads and evaluates its weights`, {
      skip: !weightsBase && "VITE_WEIGHTS_BASE is unset. MNIST weights are unavailable to this build.",
    }, async (t) => {
      const id = `${task}_ga_42`;
      const url = new URL(`${id}.w8.bin`, new URL(weightsBase, origin)).href;
      for (let attempt = 1; ; attempt++) {
        try {
          await withProfile(profile, async (page) => {
            await openViewer(page);
            if (phone) await checkPhoneWidth(page);
            const map = canvasAfterHeading(page, labels.map);
            const previousImage = await map.evaluate((canvas) => canvas.toDataURL());
            const [run] = await Promise.all([
              readRun(page, id),
              chooseTask(page, task, phone, action),
            ]);
            await waitForPaint(map, previousImage);
            const [weights] = await Promise.all([
              page.waitForResponse((response) => {
                let request = response.request();
                while (request.redirectedFrom()) request = request.redirectedFrom();
                return request.url() === url && (response.status() < 300 || response.status() >= 400);
              }, { timeout }),
              selectMarker(page, run, action),
            ]);
            if ([408, 429].includes(weights.status()) || weights.status() >= 500) {
              throw new Error(`Weights host returned HTTP ${weights.status()}`);
            }
            assert.equal(weights.status(), 206, "Serve the MNIST weight record as partial content");
            const [start, end] = /^bytes (\d+)-(\d+)\/\d+$/.exec(await weights.headerValue("content-range"))?.slice(1) ?? [];
            assert.equal(Number(end) - Number(start) + 1, run.hid * 794, "Serve exactly one MNIST record");
            assert.equal(await weights.request().headerValue("range"), `bytes=${start}-${end}`);
            const accuracy = page.getByTitle(labels.mnist.accHelp, { exact: true });
            await accuracy.getByText(labels.sel.accuracy, { exact: true }).waitFor();
            await accuracy.getByText(/^\d{1,2}\.\d%$|^100\.0%$/).waitFor();
            await waitForPaint(canvasAfterHeading(page, labels.mnist.confusion));
          });
          return;
        } catch (error) {
          if (attempt === 3 || (error.name !== "TimeoutError" && !error.message.startsWith("Weights host returned"))) throw error;
          t.diagnostic(`MNIST smoke attempt ${attempt} failed: ${error.message}`);
        }
      }
    });
  }
}

test("desktop: fragment navigation restores the view of an open local run", async () => {
  const page = await browser.newPage(profiles[0].options);
  try {
    await openViewer(page);
    await page.locator('input[data-open="folder"]').setInputFiles(fileURLToPath(localRun));
    await page.waitForFunction(() => location.hash.startsWith("#run=local"));
    const original = new URL(page.url()).hash;
    await page.evaluate(() => { location.hash = "run=local&gen=1&period=early&ind=1.1"; });
    const detail = page.getByRole("heading", { name: labels.sel.individual(0, 1), exact: true });
    await detail.waitFor();
    await page.getByRole("region", { name: labels.local.label, exact: true }).waitFor();
    await page.goBack();
    await page.waitForFunction((hash) => location.hash === hash, original);
    await detail.waitFor({ state: "detached" });
    await page.goForward();
    await detail.waitFor();
  } finally {
    await page.close();
  }
});

test("desktop: About this run displays neighbourhood scores when available", async () => {
  await withProfile(profiles[0], async (page) => {
    await openViewer(page);
    const about = page.locator("details").filter({ has: page.getByText("About this run", { exact: true }) });
    await about.locator("summary").click();
    assert.equal(await about.getByText(/Neighbourhood preservation/).count(), 0);

    const fixture = JSON.parse(await readFile(new URL("synthetic_ga_0.json", localRun), "utf8"));
    fixture.parameters.umap.n_neighbors = 2;
    fixture.neighbourhood_preservation = {
      trustworthiness: 0.8234, continuity: 0.9111, k: 2, sample_size: fixture.T * fixture.N, sample_seed: 42,
    };
    await page.locator('input[data-open="files"]').setInputFiles({
      name: "projection.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(fixture)),
    });
    const scores = about.getByText(/Trustworthiness 0\.823 · Continuity 0\.911/);
    await scores.waitFor({ state: "attached" });
    await about.locator("summary").click();
    await scores.waitFor();
    await page.getByRole("button", { name: `${labels.language}: ${labels.langName}`, exact: true }).click();
    await page.getByText(T.pt.aboutRun.heading, { exact: true }).click();
    await page.getByText(/Confiabilidade 0,823 · Continuidade 0,911/).waitFor();
  });
});

test("desktop: the 1280px viewer matches the reference screenshot", {
  skip: process.platform !== "linux" && "The screenshot reference uses Ubuntu 24.04 fonts.",
}, () => withProfile(profiles[0], async (page) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Page.setFontFamilies", {
    fontFamilies: { standard: "DejaVu Sans", sansSerif: "DejaVu Sans", fixed: "DejaVu Sans Mono" },
  });
  // Reduced motion still draws a static particle field. Seed its initial positions.
  await page.addInitScript(() => {
    let seed = 42;
    Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
  });
  await openViewer(page);
  await page.addStyleTag({ content: ':root { --font-sans: "DejaVu Sans", sans-serif; --font-mono: "DejaVu Sans Mono", monospace; }' });
  await waitForPaint(canvasAfterHeading(page, labels.map));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const image = await page.screenshot({ fullPage: true, animations: "disabled" });
  if (updateDesktop) {
    await writeFile(desktopBaseline, image);
    return;
  }
  const baseline = PNG.sync.read(await readFile(desktopBaseline));
  const actual = PNG.sync.read(image);
  const sameSize = actual.width === baseline.width && actual.height === baseline.height;
  const changed = sameSize ? pixelmatch(baseline.data, actual.data, null, actual.width, actual.height, { threshold: 0.1 }) : Infinity;
  const maxChanged = Math.floor(actual.width * actual.height * 0.001);
  if (changed > maxChanged) {
    await mkdir(new URL(".", desktopActual), { recursive: true });
    await writeFile(desktopActual, image);
  }
  assert.equal(actual.width, baseline.width, "Desktop screenshot width");
  assert.equal(actual.height, baseline.height, "Desktop screenshot height");
  assert.ok(changed <= maxChanged, `Desktop screenshot differs in ${changed} pixels (limit ${maxChanged})`);
}));

test("desktop: choosing CMA-ES and then MNIST falls back to SimpleGA for run A", () =>
  withProfile({ options: { viewport: { width: 1280, height: 900 } } }, async (page) => {
    await openViewer(page);
    await page.getByRole("radio", { name: labels.algos.cma, exact: true }).click();
    await page.getByRole("radio", { name: labels.tasks.mnist, exact: true }).click();
    await page.waitForFunction(() => location.hash.includes("run=mnist_ga_42"), null, { timeout });
  }),
);

test("desktop: the canvases have accessible names and their hidden text follows the generation", () =>
  withProfile({ options: { viewport: { width: 1280, height: 900 } } }, async (page) => {
    await openViewer(page);
    const curve = page.getByRole("img", { name: labels.canvasText.curve });
    const map = page.getByRole("img", { name: labels.canvasText.map });
    await curve.waitFor({ state: "attached", timeout });
    await map.waitFor({ state: "attached", timeout });
    const read = (loc) => loc.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby")).textContent);
    const slider = page.getByRole("slider", { name: labels.generationLabel });
    await slider.fill("3");
    await page.waitForFunction(() => document.querySelector('canvas[aria-describedby$="-curve"]') && /\b3\b/.test(document.getElementById(document.querySelector('canvas[aria-describedby$="-curve"]').getAttribute("aria-describedby")).textContent), null, { timeout });
    const first = await read(curve), firstMap = await read(map);
    assert.match(firstMap, /\b3\b/);
    await slider.fill("5");
    await page.waitForFunction((was) => document.getElementById(document.querySelector('canvas[aria-describedby$="-curve"]').getAttribute("aria-describedby")).textContent !== was, first, { timeout });
    assert.notEqual(await read(map), firstMap);
    assert.equal(await page.getByRole("status").first().count(), 1);
  }),
);

test("desktop: a failed run A clears selection and can be retried", () =>
  withProfile(profiles[0], async (page) => {
    await openViewer(page);
    const worst = page.getByRole("button", { name: labels.sel.worst, exact: true });
    const slider = page.getByRole("slider", { name: labels.generationLabel, exact: true });
    await worst.click();
    await page.getByRole("button", { name: labels.sel.clear, exact: true }).first().waitFor();

    const route = "**/data/moons_openes_42.json";
    await page.route(route, (request) => request.fulfill({ status: 503 }));
    await page.getByRole("radio", { name: labels.algos.openes, exact: true }).click();
    await page.getByText(labels.error, { exact: true }).waitFor();
    if (await worst.isVisible()) await worst.press("Enter");
    assert.equal(await page.getByRole("button", { name: labels.sel.clear, exact: true }).count(), 0);
    assert.ok(await slider.isDisabled());
    await page.getByRole("status").getByText(labels.error, { exact: true }).waitFor();
    await page.unroute(route);
    await Promise.all([readRun(page, "moons_openes_42"), page.getByRole("button", { name: labels.retry, exact: true }).click()]);
    const [weights] = await Promise.all([
      page.waitForResponse(new URL("/data/moons_openes_42.w.bin", origin).href, { timeout }),
      worst.click(),
    ]);
    assert.equal(weights.status(), 200);
    await page.getByRole("button", { name: labels.sel.clear, exact: true }).first().waitFor();
    assert.ok(await slider.isEnabled());
  }),
);

test("desktop: a failed run B can be retried independently", () =>
  withProfile(profiles[0], async (page) => {
    await openViewer(page);
    await Promise.all([
      readRun(page, "moons_openes_42"),
      page.getByRole("button", { name: labels.compare.button, exact: true }).click(),
    ]);
    const map = page.locator("canvas.view-canvas").nth(1);
    const curve = page.locator("canvas.cursor-pointer").nth(1);
    await waitForPaint(map);
    const route = "**/data/moons_cma_42.json";
    await page.route(route, (request) => request.fulfill({ status: 503 }));
    await page.getByRole("combobox", { name: labels.algo, exact: true }).selectOption("cma");
    await page.getByRole("status").getByText(labels.error, { exact: true }).waitFor();
    assert.equal(await map.isVisible(), false);
    assert.equal(await curve.isVisible(), false);
    assert.ok(await page.getByRole("slider", { name: labels.generationLabel, exact: true }).isEnabled());
    await page.unroute(route);
    await Promise.all([readRun(page, "moons_cma_42"), page.getByRole("button", { name: labels.retry, exact: true }).click()]);
    await waitForPaint(map);
    assert.ok(await curve.isVisible());
    assert.equal(await page.getByRole("button", { name: labels.retry, exact: true }).count(), 0);
  }),
);

test("desktop: run B resets the picker and announces a refused file", () =>
  withProfile(profiles[0], async (page) => {
    await openViewer(page);
    await page.getByRole("button", { name: labels.compare.button, exact: true }).click();
    const input = page.locator('input[data-open="compare"]');
    const file = { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{") };
    const alert = page.getByRole("alert").filter({ hasText: labels.local.errors.parse(file.name) });
    for (let attempt = 0; attempt < 2; attempt++) {
      await input.setInputFiles(file);
      await alert.waitFor();
      assert.equal(await input.inputValue(), "");
    }

    const fixture = new URL("synthetic_ga_0.json", localRun);
    const { run } = JSON.parse(await readFile(fixture, "utf8"));
    for (let attempt = 0; attempt < 2; attempt++) {
      await input.setInputFiles(fileURLToPath(fixture));
      await page.getByText(run.title, { exact: true }).waitFor();
      await alert.waitFor({ state: "detached" });
      await page.getByRole("button", { name: labels.compare.closeLocal, exact: true }).click();
    }
  }),
);

for (const [action, invalidate] of [
  ["closing comparison", async (page, enter) => {
    await page.getByRole("button", { name: labels.compare.exit, exact: true }).click();
    await enter.click();
  }],
  ["changing the run B selection", (page) =>
    page.getByRole("combobox", { name: labels.algo, exact: true }).selectOption("cma")],
  ["opening another permalink", async (page) => {
    await Promise.all([
      readRun(page, "moons_cma_42"),
      page.evaluate((hash) => { location.hash = hash; }, encodeView({
        run: { task: "moons", algo: "ga", seed: "42" }, compare: true,
        run2: { task: "moons", algo: "cma", seed: "42" },
      })),
    ]);
  }],
]) {
  test(`desktop: ${action} discards a pending run B file read`, () =>
    withProfile(profiles[0], async (page) => {
      await openViewer(page);
      const enter = page.getByRole("button", { name: labels.compare.button, exact: true });
      const input = page.locator('input[data-open="compare"]');
      const opening = page.getByRole("button", { name: labels.local.opening, exact: true });
      const fixture = new URL("synthetic_ga_0.json", localRun);

      // Hold the result of the full file read independently of browser and filesystem timing.
      await page.evaluate(() => {
        const read = File.prototype.text;
        File.prototype.text = async function () {
          const text = await read.call(this);
          if (this.name === "synthetic_ga_0.json") {
            await new Promise((resolve) => { window.finishRunBRead = resolve; });
          }
          return text;
        };
      });
      await enter.click();
      await input.setInputFiles(fileURLToPath(fixture));
      await page.waitForFunction(() => typeof window.finishRunBRead === "function");
      await opening.waitFor();
      assert.equal(await opening.isDisabled(), true);
      await invalidate(page, enter);

      await page.evaluate(async () => {
        window.finishRunBRead();
        await new Promise(requestAnimationFrame);
      });
      const trigger = page.getByRole("button", { name: labels.compare.openLocal, exact: true });
      await trigger.waitFor();
      assert.equal(await trigger.isEnabled(), true);
      assert.equal(await page.getByRole("button", { name: labels.compare.closeLocal, exact: true }).count(), 0);
    }),
  );
}

test("desktop: an unknown run id in the permalink shows a dismissible notice near the map", () =>
  withProfile(profiles[0], async (page) => {
    await openViewer(page);
    await page.evaluate(() => { location.hash = "#run=nonexistent_run&gen=999&ind=1.1"; });
    const notice = page.locator("main").getByRole("status").filter({ hasText: "nonexistent_run" });
    await notice.waitFor();
    await notice.getByRole("button", { name: labels.local.permalink.dismiss, exact: true }).click();
    assert.equal(await notice.count(), 0);
  }),
);

test("desktop: a malformed JSON file shows an alert near the map naming the file and cause", () =>
  withProfile(profiles[0], async (page) => {
    await openViewer(page);
    await page.locator('input[data-open="files"]').setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{not valid json"),
    });
    const alert = page.locator("main").getByRole("alert").filter({ hasText: labels.local.errors.parse("broken.json") });
    await alert.waitFor();
    await alert.getByRole("button", { name: labels.local.permalink.dismiss, exact: true }).click();
    assert.equal(await alert.count(), 0);
  }),
);

// Every canvas of the comparison keeps the bitmap at its CSS width times the device pixel ratio.
async function checkCanvasWidths(page) {
  await page.waitForFunction(() => [...document.querySelectorAll("main canvas")].every((c) => {
    const dpr = window.devicePixelRatio, w = c.clientWidth;
    return !w || Math.abs(c.width - Math.round(w * dpr)) <= 1;
  }), null, { timeout });
}

for (const profile of profiles) {
  test(`${profile.name}: each map links to the reading guide`, () =>
    withProfile(profile, async (page) => {
      await openViewer(page);
      const touch = profile.options.hasTouch;
      const action = touch ? "tap" : "click";
      const guide = page.locator("#reading-guide");
      const summary = guide.locator("summary");
      const links = page.getByRole("link", { name: labels.reading, exact: true });
      const map = canvasAfterHeading(page, labels.map);
      const caveat = links.locator("..");
      assert.match(await caveat.innerText(), /^A wind map, not the path of each network\./);
      const [lineBox, mapBox] = await Promise.all([caveat.boundingBox(), map.boundingBox()]);
      assert.equal(lineBox.height, 16, "Give the caveat one line");
      assert.ok(lineBox.y + lineBox.height <= mapBox.y, "Place the caveat above the canvas");

      if (!touch) {
        await summary.click();
        await page.getByRole("button", { name: labels.mapInfo, exact: true }).focus();
        await page.keyboard.press("Tab");
        assert.ok(await links.evaluate((el) => el === document.activeElement));
      }
      assert.equal(await guide.evaluate((el) => el.open), false);
      await page.waitForURL((url) => url.hash.includes("run=moons_ga_42"));
      const url = page.url();
      if (touch) await links.tap();
      else await page.keyboard.press("Enter");
      assert.equal(await guide.evaluate((el) => el.open), true);
      assert.ok(await summary.evaluate((el) => el === document.activeElement));
      const summaryBox = await summary.boundingBox();
      assert.ok(summaryBox.y >= 0 && summaryBox.y + summaryBox.height <= profile.options.viewport.height);
      assert.equal(page.url(), url, "Keep the run permalink when following the reading link");

      await page.getByRole("button", { name: labels.compare.button, exact: true })[action]();
      await links.nth(1).waitFor();
      assert.equal(await links.count(), 2);
      assert.equal(await page.getByText(labels.readingLimit, { exact: false }).filter({ has: links }).count(), 2);
      await page.getByRole("button", { name: `${labels.language}: ${labels.langName}`, exact: true })[action]();
      const portuguese = page.getByRole("link", { name: T.pt.reading, exact: true });
      assert.deepEqual((await portuguese.locator("..").allTextContents()).map((line) => line.trim()), [
        `${T.pt.readingLimit} ${T.pt.reading}`,
        `${T.pt.readingLimit} ${T.pt.reading}`,
      ]);
      await waitForPaint(canvasAfterHeading(page, T.pt.map).nth(1));
      if (await guide.evaluate((el) => el.open)) await summary[action]();
      await portuguese.nth(1)[action]();
      assert.equal(await guide.evaluate((el) => el.open), true);
    }),
  );
}

test("desktop: run A canvases follow a resize after entering and after leaving comparison", () =>
  withProfile({ options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } }, async (page) => {
    await openLink(page, "moons_ga_42", "run=moons_ga_42&gen=41&ind=41.12");
    await page.getByRole("button", { name: labels.compare.button, exact: true }).click();
    await page.getByText(labels.compare.runB, { exact: false }).first().waitFor({ timeout });
    await page.setViewportSize({ width: 1460, height: 900 });
    await checkCanvasWidths(page);
    await page.getByRole("button", { name: labels.compare.exit, exact: true }).click();
    await page.getByRole("button", { name: labels.compare.button, exact: true }).waitFor({ timeout });
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkCanvasWidths(page);
  }),
);

for (const profile of profiles.filter((p) => p.options.hasTouch)) {
  test(`${profile.name}: the detail sheet stays open for a selection in comparison mode`, () =>
    withProfile(profile, async (page) => {
      await openLink(page, "moons_ga_42", "run=moons_ga_42&gen=41&ind=41.12");
      const sheet = page.getByRole("dialog", { name: labels.sel.individual(11, 41), exact: true });
      await sheet.waitFor({ timeout });
      await page.getByRole("button", { name: labels.compare.button, exact: true }).tap();
      await page.getByText(labels.compare.runB, { exact: false }).first().waitFor({ timeout });
      await sheet.waitFor({ timeout });
      await sheet.getByRole("button", { name: labels.sel.expand, exact: true }).waitFor({ timeout });
    }),
  );
}
