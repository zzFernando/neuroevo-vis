// Evaluates one MNIST individual off the UI thread. The parsed training subset of each
// seed is kept here, so the main thread sends it once and then only the weights.
import { parseMnist, evaluate } from "./mnist.js";

const sets = new Map();
self.onmessage = ({ data: m }) => {
  try {
    if (m.buf && !sets.has(m.key)) sets.set(m.key, parseMnist(m.buf));
    if (!sets.has(m.key)) throw new Error(`no MNIST subset for ${m.key}`);
    const r = evaluate(m.w, sets.get(m.key), m.hid);
    self.postMessage({ id: m.id, tag: m.tag, ...r }, [r.conf.buffer, r.pred.buffer, r.probs.buffer]);
  } catch (e) {
    self.postMessage({ id: m.id, tag: m.tag, error: String(e?.message || e) });
  }
};
