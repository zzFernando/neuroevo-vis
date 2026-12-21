import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { startFlow } from "../src/lib/flow.js";

const run = JSON.parse(readFileSync(new URL("./fixtures/local-run/synthetic_ga_0.json", import.meta.url)));

test("flow schedules frames only while visible and animatable, and tears down its observers", () => {
  const frames = new Map();
  const motion = new EventTarget();
  const document = new EventTarget();
  let intersect, resize, intersectionDisconnected, resizeDisconnected, nextFrame = 0;
  const win = Object.assign(new EventTarget(), {
    document,
    matchMedia: () => motion,
    requestAnimationFrame: (fn) => { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: (id) => frames.delete(id),
    performance: { now: () => 1 },
    IntersectionObserver: class {
      constructor(fn) { intersect = (isIntersecting) => fn([{ isIntersecting }]); }
      observe() {}
      disconnect() { intersectionDisconnected = true; }
    },
    ResizeObserver: class {
      constructor(fn) { resize = fn; }
      observe() {}
      disconnect() { resizeDisconnected = true; }
    },
  });

  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const canvas = { style: {}, getContext: () => ctx };
  const map = { clientWidth: 200, clientHeight: 200, clientLeft: 1, clientTop: 1, offsetLeft: 0, offsetTop: 0 };
  const geo = (s) => ({ m: { s, ox: 0, oy: 0, X: (x) => x * s, Y: (y) => y * s } });
  const state = { D: run, geo: geo(1), win: "all", on: true };
  const controller = startFlow(canvas, map, () => state, win);

  assert.equal(frames.size, 0);
  intersect(true);
  assert.equal(frames.size, 0, "all lines are too short");
  state.geo = geo(200);
  controller.update();
  assert.equal(frames.size, 1);

  const pendingFrame = frames.get(nextFrame);
  frames.delete(nextFrame);
  map.offsetTop = 15;
  pendingFrame();
  assert.equal(controller.stats.frames, 1);
  assert.equal(canvas.style.top, "1px", "the frame does not place the overlay");
  resize();
  assert.equal(canvas.style.top, "16px");
  assert.equal(frames.size, 1);

  intersect(false);
  assert.equal(frames.size, 0);
  intersect(true);
  assert.equal(frames.size, 1);

  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 1);
  motion.matches = true;
  motion.dispatchEvent(new Event("change"));
  assert.equal(frames.size, 0);
  motion.matches = false;
  motion.dispatchEvent(new Event("change"));
  assert.equal(frames.size, 1);

  controller.stop();
  assert.ok(intersectionDisconnected && resizeDisconnected);
  assert.equal(frames.size, 0);
  assert.equal(getEventListeners(motion, "change").length, 0);
  assert.equal(getEventListeners(document, "visibilitychange").length, 0);
  assert.equal(getEventListeners(win, "resize").length, 0);
});
