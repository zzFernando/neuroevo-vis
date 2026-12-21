// The viewer shipped inside the Python package (vite build --mode standalone) holds no
// published runs: it opens the run named by #url= or a run chosen from disk.
export const STANDALONE = import.meta.env?.MODE === "standalone";
export const PUBLISHED_VIEWER = "https://kavinsky.net/neuroevo-vis";
