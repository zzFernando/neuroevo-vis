import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";

// Serves ../weights/* under /weights/ with Range support (local dev and preview only; in
// production the files live on a static host that honours byte ranges).
function weightsServer() {
  const dir = path.resolve("../weights");
  const handler = (req, res, next) => {
    if (!req.url.startsWith("/weights/")) return next();
    const file = path.join(dir, decodeURIComponent(req.url.slice(9).split("?")[0]));
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    const size = fs.statSync(file).size, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    res.setHeader("Accept-Ranges", "bytes"); res.setHeader("Access-Control-Allow-Origin", "*");
    if (m) {
      const a = +m[1], b = m[2] ? Math.min(+m[2], size - 1) : size - 1;
      if (a > b) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${size}`);
        return res.end();
      }
      res.statusCode = 206; res.setHeader("Content-Range", `bytes ${a}-${b}/${size}`); res.setHeader("Content-Length", b - a + 1);
      fs.createReadStream(file, { start: a, end: b }).pipe(res);
    } else { res.setHeader("Content-Length", size); fs.createReadStream(file).pipe(res); }
  };
  return { name: "weights-server", configureServer(s) { s.middlewares.use(handler); }, configurePreviewServer(s) { s.middlewares.use(handler); } };
}

// publicDir holds only site/data (precomputed runs); it is copied into dist/data.
// `vite build --mode standalone` builds the viewer of the Python package into
// ../src/neuroevo_vis/viewer: relative URLs, and neither the published runs nor weights.
export default defineConfig(({ mode }) => {
  const standalone = mode === "standalone";
  return {
    // Release builds set VITE_BASE=/neuroevo-vis/ so asset URLs are absolute and the preload
    // scanner needs no <base> element; local builds keep relative URLs and serve at "/".
    base: standalone ? "./" : process.env.VITE_BASE || "./",
    plugins: [tailwindcss(), svelte(), weightsServer()],
    publicDir: standalone ? false : "../site",
    build: {
      outDir: standalone ? "../src/neuroevo_vis/viewer" : "dist",
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
    },
  };
});
