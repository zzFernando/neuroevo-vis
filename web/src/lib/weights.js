// Published 2D weights are int16 values for a bias-free 2 → 16 → 1 network.
export const WEIGHTS_2D_COUNT = 2 * 16 + 16 * 1;

export function publishedWeights2D(buffer, T, N) {
  if (buffer.byteLength !== T * N * WEIGHTS_2D_COUNT * Int16Array.BYTES_PER_ELEMENT) {
    throw new Error("unexpected 2D weights length");
  }
  return new Int16Array(buffer);
}

export async function publishedWeightsRange(response, offset, length) {
  if (response.status !== 206) throw new Error("range not honoured");
  const header = response.headers.get("Content-Range");
  // With CORS, an unexposed Content-Range is unreadable. Only the body length can be checked then.
  if (header !== null) {
    const end = offset + length - 1;
    const range = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(header);
    if (!range || Number(range[1]) !== offset || Number(range[2]) !== end
      || (range[3] !== "*" && Number(range[3]) <= end)) {
      throw new Error("unexpected weights range");
    }
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== length) throw new Error("unexpected weights range length");
  return buffer;
}
