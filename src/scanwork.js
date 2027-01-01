// Reads the words in a picture of a page: a worker of scanread.js, with a page of its own to think on. Two small readers
// that were trained on printed letters do it (vendor/scanread), run by ONNX Runtime (vendor/ort). They only say which
// letters they see. They need WebAssembly, which the page's own policy doesn't allow, so they run here and nowhere else.
//
//   in   { files }                   first: the readers and the runtime, as bytes
//        { pixels, width, height }   RGBA, one page the right way up
//   out  { step } while it reads, then { words: [{ text, x, y, to, end, sure, lit }], gaps: [{ x, y, to, end }], height: of a word }
//        gaps   a mark on the page that no word was found in, such as a small option letter
//        places are in the picture that came in
import * as ort from "./vendor/ort/ort.js";
import { HEBREW, LATIN } from "./vendor/scanread/letters.js";

const vendored = (f) => new URL("vendor/" + f, import.meta.url).href;
const LONG = 1920, TALL = 48, HEB = /[א-ת]/;
ort.env.wasm.numThreads = 1; // more would need headers GitHub Pages doesn't send, so scanread.js runs several of these
ort.env.logLevel = "error";
ort.env.wasm.wasmPaths = { mjs: vendored("ort/glue.js") };
let readers = null;
function takeReaders({ wasm, ...files }) {
  ort.env.wasm.wasmBinary = wasm;
  readers = Promise.all(["find", "look", "step", "latin"].map((f) => ort.InferenceSession.create(new Uint8Array(files[f]), { executionProviders: ["wasm"], logSeverityLevel: 3 })));
  readers.catch(() => { /* the first page says so */ });
}
const infer = async (reader, ...given) => { const out = await reader.run(Object.fromEntries(reader.inputNames.map((n, i) => [n, given[i]]))); return out[reader.outputNames[0]]; };

// ---- The page made plain: its shade taken off, a color laid over the words turned white, and its lines made level ----
// One number a pixel, the brighter of red and green: yellow is white in it, and black stays black.
function grayOf(rgba, w, h) {
  const gray = new Uint8ClampedArray(w * h), S = 8, sw = Math.ceil(w / S), sh = Math.ceil(h / S), back = new Float32Array(sw * sh);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = Math.max(rgba[j], rgba[j + 1]);
  // The paper around each spot: the brightest there is near it, smoothed.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y >> 3) * sw + (x >> 3); if (gray[y * w + x] > back[k]) back[k] = gray[y * w + x]; }
  const pass = (from, dx, dy, r, pick) => { const to = new Float32Array(from.length); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let v = 0, n = 0; for (let d = -r; d <= r; d++) { const a = x + d * dx, b = y + d * dy; if (a < 0 || b < 0 || a >= sw || b >= sh) continue; const z = from[b * sw + a]; v = pick ? Math.max(v, z) : v + z; n++; } to[y * sw + x] = pick ? v : v / n; } return to; };
  let paper = back;
  for (const pick of [true, false]) paper = pass(pass(paper, 1, 0, 3, pick), 0, 1, 3, pick);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = Math.max(0, Math.min(sw - 1.001, x / S - 0.5)), fy = Math.max(0, Math.min(sh - 1.001, y / S - 0.5)), a = fx | 0, b = fy | 0, u = fx - a, v = fy - b, c = Math.min(a + 1, sw - 1), d = Math.min(b + 1, sh - 1);
    const p = (paper[b * sw + a] * (1 - u) + paper[b * sw + c] * u) * (1 - v) + (paper[d * sw + a] * (1 - u) + paper[d * sw + c] * u) * v;
    gray[y * w + x] = (gray[y * w + x] / Math.max(60, p)) * 255;
  }
  return gray;
}
// How far the lines slope, as a share: the slope at which the rows of the page are the most unlike each other.
function slopeOf(gray, w, h) {
  const xs = [], ys = [];
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (gray[y * w + x] < 140) { xs.push(x - w / 2); ys.push(y); }
  let best = 0, most = -1;
  for (let k = -30; k <= 30; k++) {
    const slope = Math.tan((k / 10) * Math.PI / 180), rows = new Float32Array(Math.ceil(h / 3) + 80);
    for (let i = 0; i < xs.length; i++) rows[Math.max(0, Math.min(rows.length - 1, Math.round((ys[i] - xs[i] * slope) / 3) + 40))]++;
    let sum = 0;
    for (let i = 1; i < rows.length; i++) sum += (rows[i] - rows[i - 1]) ** 2;
    if (sum > most * (k ? 1.02 : 1)) { most = sum; best = slope; }
  }
  return best;
}
function levelled(gray, w, h, slope) {
  if (Math.abs(slope) < 0.0015) return gray;
  const out = new Uint8ClampedArray(w * h).fill(255), len = Math.hypot(1, slope), c = 1 / len, s = slope / len, mx = w / 2, my = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = mx + (x - mx) * c - (y - my) * s, b = my + (x - mx) * s + (y - my) * c, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
    if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) continue;
    const k = j * w + i;
    out[y * w + x] = (gray[k] * (1 - u) + gray[k + 1] * u) * (1 - v) + (gray[k + w] * (1 - u) + gray[k + w + 1] * u) * v;
  }
  return out;
}
// Part of the page at another size, each number as the readers want it.
function partOf(gray, w, h, box, tw, th, fill) {
  const [x1, y1, x2, y2] = box, sx = (x2 - x1) / tw, sy = (y2 - y1) / th;
  for (let y = 0; y < th; y++) {
    const b = Math.max(y1, Math.min(y2 - 1, y1 + (y + 0.5) * sy - 0.5)), j = Math.max(0, Math.min(h - 1, Math.floor(b))), v = Math.max(0, b - j), j2 = Math.min(h - 1, Math.min(y2 - 1, j + 1));
    for (let x = 0; x < tw; x++) {
      const a = Math.max(x1, Math.min(x2 - 1, x1 + (x + 0.5) * sx - 0.5)), i = Math.max(0, Math.min(w - 1, Math.floor(a))), u = Math.max(0, a - i), i2 = Math.min(w - 1, Math.min(x2 - 1, i + 1));
      fill(x, y, (gray[j * w + i] * (1 - u) + gray[j * w + i2] * u) * (1 - v) + (gray[j2 * w + i] * (1 - u) + gray[j2 * w + i2] * u) * v);
    }
  }
}

// ---- Where the words are ----
// The spots that touch in a map, each as { x, y, to, end, n }.
function spotsIn(is, w, h) {
  const seen = new Uint8Array(w * h), out = [], todo = new Int32Array(w * h);
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !is(s)) continue;
    let left = 0, right = 1, x = w, y = h, to = 0, end = 0;
    todo[0] = s; seen[s] = 1;
    while (left < right) {
      const p = todo[left++], px = p % w, py = (p / w) | 0;
      x = Math.min(x, px); to = Math.max(to, px); y = Math.min(y, py); end = Math.max(end, py);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = px + dx, b = py + dy, q = b * w + a;
        if (a >= 0 && b >= 0 && a < w && b < h && !seen[q] && is(q)) { seen[q] = 1; todo[right++] = q; }
      }
    }
    out.push({ x, y, to: to + 1, end: end + 1, n: right });
  }
  return out;
}
async function findWords(find, gray, w, h) {
  const scale = Math.min(1, LONG / Math.max(w, h)), iw = Math.round(w * scale), ih = Math.round(h * scale), W = Math.ceil(iw / 32) * 32, H = Math.ceil(ih / 32) * 32, size = W * H, data = new Float32Array(3 * size);
  const mean = [0.485, 0.456, 0.406], dev = [0.229, 0.224, 0.225];
  for (let c = 0; c < 3; c++) data.fill(-mean[c] / dev[c], c * size, (c + 1) * size);
  partOf(gray, w, h, [0, 0, w, h], iw, ih, (x, y, v) => { for (let c = 0; c < 3; c++) data[c * size + y * W + x] = (v / 255 - mean[c]) / dev[c]; });
  const map = (await infer(find, new ort.Tensor("float32", data, [1, 3, H, W]))).data;
  // The map marks the middle of each word, so a box is that much bigger all round.
  return spotsIn((i) => map[i] > 0.4 && i % W < iw && i < ih * W, W, H).filter((b) => b.n > 3).map((b) => {
    const bw = b.to - b.x - 1, bh = b.end - b.y - 1, more = (Math.min(b.n, bw * bh) * 1.3) / (2 * (bw + bh) || 1);
    return [b.x - more, b.y - more, b.to + more, b.end + more].map((v) => Math.round(v / scale));
  }).map(([x, y, to, end]) => ({ x: Math.max(0, x), y: Math.max(0, y), to: Math.min(w, to), end: Math.min(h, end) })).filter((b) => b.to - b.x >= 6 / scale && b.end - b.y >= 6 / scale);
}

// ---- What each says ----
const best = (row, from, n) => { let k = 0; for (let i = 1; i < n; i++) if (row[from + i] > row[from + k]) k = i; return k; };
function tensorOf(gray, w, h, b, round) {
  const cw = Math.max(32, Math.min(1280, Math.round((TALL * (b.to - b.x)) / Math.max(1, b.end - b.y)))), W = round ? Math.ceil(cw / 16) * 16 : Math.max(48, cw), data = new Float32Array(3 * TALL * W).fill(1);
  partOf(gray, w, h, [b.x, b.y, b.to, b.end], round ? cw : W, TALL, (x, y, v) => { const z = v / 127.5 - 1; for (let c = 0; c < 3; c++) data[(c * TALL + y) * W + x] = z; });
  return new ort.Tensor("float32", data, [1, 3, TALL, W]);
}
// The English reader gives a letter for every narrow strip of the word.
async function sayLatin(latin, picture) {
  const { data, dims } = await infer(latin, picture), n = dims[2];
  let text = "", sure = 1, was = 0;
  for (let i = 0; i < dims[1]; i++) { const k = best(data, i * n, n); if (k !== was && k) { text += k <= LATIN.length ? LATIN[k - 1] : " "; sure = Math.min(sure, data[i * n + k]); } was = k; }
  return { text: text.trim(), sure: text ? sure : 0 };
}
// The Hebrew reader looks once, then says one letter after another.
async function sayHebrew(look, step, picture) {
  const seen = await infer(look, picture), said = [2n];
  let text = "", sure = 1;
  while (said.length < 100) {
    const { data, dims } = await infer(step, seen, new ort.Tensor("int64", BigInt64Array.from(said), [1, said.length])), k = best(data, 0, dims[1]);
    sure = Math.min(sure, data[k]);
    if (k === 3) break;
    said.push(BigInt(k));
    if (k > 3) text += k - 4 < HEBREW.length ? HEBREW[k - 4] : " ";
  }
  return { text: text.trim(), sure };
}
const LATIN_WORD = /[A-Za-z][A-Za-z0-9-]*[A-Za-z0-9]|[0-9]+[A-Za-z][A-Za-z0-9]*|[A-Za-z]/g;
// Latin words come from the English reader, and everything around them from the Hebrew one.
function joined(heb, lat) {
  if (lat.sure < 0.5) return heb;
  const a = heb.text.match(LATIN_WORD) || [], b = (lat.text.match(LATIN_WORD) || []).map((x) => x.replace(/-\w$/, ""));
  if (!a.length || !b.length) return heb;
  if (a.length === b.length) { let i = 0; return { text: heb.text.replace(LATIN_WORD, () => b[i++]), sure: HEB.test(heb.text) ? Math.min(heb.sure, lat.sure) : lat.sure }; }
  return !HEB.test(heb.text) && lat.sure > 0.8 ? lat : heb;
}

async function wordsOn({ pixels, width: w, height: h }) {
  const [find, look, step, latin] = await readers, flat = grayOf(pixels, w, h), slope = slopeOf(flat, w, h), gray = levelled(flat, w, h, slope);
  const boxes = (await findWords(find, gray, w, h)).sort((a, b) => a.x - b.x), tall = boxes.map((b) => b.end - b.y).sort((a, b) => a - b)[boxes.length >> 1] || 30;
  const inLine = (a, b) => Math.abs(a.y + a.end - b.y - b.end) < Math.min(a.end - a.y, b.end - b.y) * 0.9;
  // Room on each side for a letter that was cut, up to the next word.
  const wide = (b, by) => { const near = boxes.filter((x) => x !== b && inLine(x, b)); return { ...b, x: Math.max(0, b.x - by, ...near.filter((x) => x.to <= b.x + 4).map((x) => Math.min(b.x, x.to))), to: Math.min(w, b.to + by, ...near.filter((x) => x.x >= b.to - 4).map((x) => Math.max(b.to, x.x))) }; };
  const words = [];
  let done = 0;
  for (const b of boxes) {
    const room = wide(b, Math.round(tall * 0.4)), lat = await sayLatin(latin, tensorOf(gray, w, h, { ...room, y: Math.max(0, b.y - 2), end: Math.min(h, b.end + 2) }));
    // A word it's sure of has no Hebrew in it, and the other reader is the slow one.
    if (lat.sure > 0.9 && /^[^\w]*[A-Za-z]{4,}[^\w-]*$/.test(lat.text)) words.push({ ...b, ...lat });
    else {
      const near = wide(b, 3), heb = await sayHebrew(look, step, tensorOf(gray, w, h, near, true));
      // What it says of a speck is far longer than the speck.
      const fits = heb.text.length < 3 || heb.text.length * (b.end - b.y) * 0.17 < b.to - b.x;
      words.push({ ...b, ...(fits ? joined(heb, lat) : { text: "", sure: 0 }) });
    }
    if (++done % 10 === 0) postMessage({ step: done / boxes.length });
  }
  // A long word that was found in pieces is read again whole: pieces that touch, with no Hebrew in them.
  const whole = [];
  for (const b of words) {
    const a = whole.findLast((x) => inLine(x, b)), touch = a && b.x - a.to <= tall * 0.02 && b.x - a.to > -tall;
    if (touch && !HEB.test(a.text + b.text) && /[A-Za-z]{2}/.test(a.text)) {
      const both = { x: a.x, y: Math.min(a.y, b.y), to: Math.max(a.to, b.to), end: Math.max(a.end, b.end) }, lat = await sayLatin(latin, tensorOf(gray, w, h, both));
      if (lat.sure > 0.6) { Object.assign(a, both, lat); continue; }
    }
    whole.push(b);
  }
  // Ink outside every word: a small letter the finder passed over.
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (gray[y * w + x] < 158) for (let d = -4; d <= 4; d++) if (x + d >= 0 && x + d < w) ink[y * w + x + d] = 1;
  for (const b of boxes) for (let y = Math.max(0, b.y - 3); y < Math.min(h, b.end + 3); y++) ink.fill(0, y * w + Math.max(0, b.x - 4), y * w + Math.min(w, b.to + 4));
  const gaps = spotsIn((i) => ink[i] === 1, w, h).filter((g) => g.end - g.y >= tall * 0.35 && g.end - g.y <= tall * 1.5 && g.to - g.x >= 8 && g.to - g.x <= tall * 3 && g.n > 60);
  // Back to where it was before the page was levelled, with what's under it: a strong color is a highlight.
  const len = Math.hypot(1, slope), c = 1 / len, s = slope / len;
  const unlevel = (b) => { const x = (b.x + b.to) / 2 - w / 2, y = (b.y + b.end) / 2 - h / 2, dx = w / 2 + x * c - y * s - (b.x + b.to) / 2, dy = h / 2 + x * s + y * c - (b.y + b.end) / 2; return { dx, dy }; };
  const litShare = (b) => { const { dx, dy } = unlevel(b); let n = 0, on = 0; for (let y = b.y; y < b.end; y += 3) for (let x = b.x; x < b.to; x += 3) { const i = (Math.max(0, Math.min(h - 1, Math.round(y + dy))) * w + Math.max(0, Math.min(w - 1, Math.round(x + dx)))) * 4, r = pixels[i], g = pixels[i + 1], z = pixels[i + 2], top = Math.max(r, g, z); n++; if (top > 130 && top - Math.min(r, g, z) > 60) on++; } return on > n * 0.35; };
  return { words: whole.filter((b) => b.text).map((b) => ({ text: b.text, x: b.x, y: b.y, to: b.to, end: b.end, sure: b.sure, lit: litShare(b), dy: unlevel(b).dy })), gaps: [...gaps, ...whole.filter((b) => !b.text)].map(({ x, y, to, end }) => ({ x, y, to, end })), tall };
}

self.addEventListener("message", (e) => {
  if (e.data.files) return takeReaders(e.data.files);
  wordsOn(e.data).then((page) => postMessage({ page }), (err) => postMessage({ failed: String((err && err.message) || err) }));
});
