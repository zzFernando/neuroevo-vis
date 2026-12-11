import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";

// publicDir holds only site/data (precomputed runs); it is copied into dist/data.
export default defineConfig({
  base: "./",
  plugins: [tailwindcss(), svelte()],
  publicDir: "../site",
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
