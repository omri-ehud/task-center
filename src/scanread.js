// Reads pages that are pictures, such as a scan's, on the device: window.TaskCenter.scanRead. scanwork.js finds the words, one
// page to a worker, and scanlines.js makes lines of them. The readers are big (SIZE), so they come down the first time
// they're needed, once the person said yes, and stay on the device through later versions of the app.
//
//   SIZE                  how big the readers are, in bytes
//   isHere()              a promise: are they on the device already?
//   ready(onStep)         a promise: brings them, with onStep(share)
//   read(doc, { pages, known, onStep })   a promise of { lines, tiny } of these pages of a PDF
//                         `doc` as pdfread.js gives it: draw(n, scale, from) and size(n) and dots(n)
//                         tiny: the print is so small that letters pass for others; `known`, words from other exams, helps only then
//   stop()                lets the workers go, and what they hold. What was still going on ends with an AbortError
(function () {
  // The name goes up when one of the files changes, and sw.js keeps the one named here.
  const KEPT = "task-center-scan-reader-1", HERE = "src/vendor/";
  const FILES = { find: ["scanread/find.onnx", 4819576], look: ["scanread/hebrew-look.onnx", 10178998], step: ["scanread/hebrew-step.onnx", 5330881], latin: ["scanread/latin.onnx", 7848423], wasm: ["ort/ort.wasm", 14848852] };
  const SIZE = Object.values(FILES).reduce((n, [, size]) => n + size, 0);
  // A sheet of A4 at 200 dots an inch is what they were tried on. Under TINY dots across, letters are 10 dots high.
  const WIDE = 1654, MOST = 2600, TINY = 1000, FEW_KNOWN = 300;
  const urlOf = (f) => new URL(HERE + f, document.baseURI).href;
  // A private window can refuse a cache. Then the files are brought again each time.
  const shelf = () => (window.caches ? caches.open(KEPT).catch(() => null) : Promise.resolve(null));

  async function onDevice() {
    const kept = await shelf();
    return !!kept && (await Promise.all(Object.values(FILES).map(([f]) => kept.match(urlOf(f))))).every(Boolean);
  }
  let bytes = null, halt = new AbortController();
  async function bring(onStep) {
    const { signal } = halt, kept = await shelf(), got = {};
    let done = 0;
    for (const [name, [f, size]] of Object.entries(FILES)) {
      signal.throwIfAborted();
      const had = kept && (await kept.match(urlOf(f)));
      if (had) { got[name] = await had.arrayBuffer(); done += size; onStep(done / SIZE); continue; }
      const res = await fetch(urlOf(f), { signal }), whole = new Uint8Array(size);
      if (!res.ok || !res.body) throw new Error("reader " + res.status);
      const from = res.body.getReader();
      let n = 0;
      for (let part = await from.read(); !part.done; part = await from.read()) {
        if (n + part.value.length > size) throw new Error("reader size");
        whole.set(part.value, n);
        n += part.value.length;
        onStep((done + n) / SIZE);
      }
      if (n !== size) throw new Error("reader size");
      done += size;
      got[name] = whole.buffer;
      if (kept) await kept.put(urlOf(f), new Response(whole)).catch(() => { /* no room: it's brought again next time */ });
    }
    signal.throwIfAborted();
    return got;
  }
  function haveReaders(onStep = () => {}) {
    if (!bytes) { bytes = bring(onStep); bytes.catch(() => { bytes = null; }); }
    return bytes;
  }

  // ---- The workers ----
  // Each keeps readers of its own, so a phone gets two.
  let team = [];
  const teamSize = () => Math.max(1, Math.min(matchMedia("(pointer: coarse)").matches ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
  function hire(files) {
    const worker = new Worker(new URL("src/scanwork.js", document.baseURI), { type: "module" });
    worker.postMessage({ files });
    return worker;
  }
  const givePage = (worker, picture, signal, onStep) => new Promise((done, fail) => {
    worker.onmessage = ({ data }) => { if (data.page) done(data.page); else if (data.failed) fail(new Error(data.failed)); else onStep(data.step); };
    worker.onerror = (e) => fail(new Error(e.message || "worker"));
    signal.addEventListener("abort", () => fail(signal.reason));
    worker.postMessage(picture, [picture.pixels.buffer]);
  });
  function endWork() { halt.abort(); halt = new AbortController(); for (const w of team) w.terminate(); team = []; bytes = null; }

  // ---- The sheets of a page ----
  // The longest stretch where `is` holds, small breaks let through.
  function stretch(n, is, breaks) {
    let best = [0, 0], from = -1, off = 0;
    for (let i = 0; i <= n; i++) {
      if (i < n && is(i)) { if (from < 0) from = i; off = 0; continue; }
      if (from < 0) continue;
      if (++off > breaks || i === n) { const to = i - off + 1; if (to - from > best[1] - best[0]) best = [from, to]; from = -1; off = 0; }
    }
    return best;
  }
  // A picture of a screen has the page in the middle of something dark, often two pages side by side. Places as shares of the page.
  function sheetsOf({ data, width: w, height: h }) {
    const lum = new Uint8Array(w * h);
    for (let i = 0; i < lum.length; i++) lum[i] = Math.max(data[i * 4], data[i * 4 + 1]);
    const across = new Float32Array(h), down = new Float32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lum[y * w + x] > 150) { across[y] += 1 / w; down[x] += 1 / h; }
    const halfTop = (list) => [...list].sort((a, b) => b - a)[Math.floor(list.length * 0.2)] * 0.5;
    let [top, end] = stretch(h, (y) => across[y] > halfTop(across), h * 0.03), [left, right] = stretch(w, (x) => down[x] > halfTop(down), w * 0.03);
    if (end - top < h * 0.3 || right - left < w * 0.3) [top, end, left, right] = [0, h, 0, w];
    const trim = (a, b, n) => (a > n * 0.02 ? [a + 2, b] : [0, b]), whole = { x: trim(left, right, w)[0] / w, to: (w - right > w * 0.02 ? right - 2 : w) / w, y: trim(top, end, h)[0] / h, end: (h - end > h * 0.02 ? end - 2 : h) / h };
    const pw = (whole.to - whole.x) * w, ph = (whole.end - whole.y) * h;
    if (pw < ph * 1.15) return [whole];
    const inked = (x) => { let n = 0; for (let y = Math.ceil(whole.y * h); y < whole.end * h; y++) if (lum[y * w + x] < 130) n++; return n; };
    const a = Math.floor(whole.x * w), mid = a + pw / 2, [from, to] = stretch(Math.round(pw * 0.2), (i) => inked(Math.round(mid - pw * 0.1 + i)) < 2, 0), cut = mid - pw * 0.1 + (from + to) / 2;
    const some = (x1, x2) => { let n = 0; for (let x = Math.ceil(x1); x < x2; x++) if (inked(x) > 2) n++; return n > pw * 0.08; };
    if (to - from < pw * 0.02 || !some(a, cut) || !some(cut, a + pw - 1)) return [whole];
    return [{ ...whole, x: cut / w, half: 2 }, { ...whole, to: cut / w, half: 1 }];
  }

  // A picture made bigger, smooth but sharp (cubic). The way a browser does it is too blurred to read.
  function enlarged({ data, width: w, height: h }, box, by) {
    const W = Math.round(box.w * by), H = Math.round(box.h * by), out = new Uint8ClampedArray(W * H * 4).fill(255);
    const ways = (n, from, most) => Array.from({ length: n }, (_, i) => {
      const x = from + (i + 0.5) / by - 0.5, k = Math.floor(x), u = x - k, a = -0.75, near = (d) => ((a + 2) * d - (a + 3)) * d * d + 1, far = (d) => ((a * d - 5 * a) * d + 8 * a) * d - 4 * a;
      return { at: [-1, 0, 1, 2].map((d) => Math.max(0, Math.min(most - 1, k + d))), by: [far(1 + u), near(u), near(1 - u), far(2 - u)] };
    });
    const xs = ways(W, box.x, w), rows = new Map();
    // Each row of the picture is stretched once, then blended with the ones around it.
    const stretched = (y) => {
      if (!rows.has(y)) {
        const row = new Float32Array(W * 3);
        for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let k = 0; k < 4; k++) v += data[(y * w + xs[x].at[k]) * 4 + c] * xs[x].by[k]; row[x * 3 + c] = v; }
        rows.set(y, row);
        if (rows.size > 8) rows.delete(rows.keys().next().value);
      }
      return rows.get(y);
    };
    ways(H, box.y, h).forEach((r, y) => {
      const from = r.at.map(stretched);
      for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) out[(y * W + x) * 4 + c] = from[0][x * 3 + c] * r.by[0] + from[1][x * 3 + c] * r.by[1] + from[2][x * 3 + c] * r.by[2] + from[3][x * 3 + c] * r.by[3];
    });
    return { data: out, width: W, height: H };
  }
  // Drawn as big as the readers like it. What has fewer dots than that is drawn as it is and then made bigger.
  async function sheetPicture(doc, n, box, scale, dots) {
    if (!dots || dots >= scale * 0.95) return doc.draw(n, scale, box);
    const whole = await doc.draw(n, dots);
    return enlarged(whole, { x: box.x * dots, y: box.y * dots, w: box.w * dots, h: box.h * dots }, scale / dots);
  }

  async function readPages(doc, { pages, known, onStep = () => {} }) {
    const { signal } = halt, files = await haveReaders(), jobs = [], { linesOf } = window.TaskCenter.scanLines, { isMostlyHebrew } = window.TaskCenter.examRead;
    for (const n of pages) jobs.push({ n });
    const share = jobs.map(() => 0), got = [];
    let next = 0;
    const report = (i, v) => { share[i] = v; onStep(share.reduce((a, b) => a + b, 0) / jobs.length); };
    const work = async (k) => {
      const worker = (team[k] = team[k] || hire(files));
      while (next < jobs.length) {
        const i = next++, { n } = jobs[i], { width, height } = await doc.size(n), dots = await doc.dots(n), sheets = sheetsOf(await doc.draw(n, 800 / Math.max(width, height)));
        got[i] = [];
        for (const [j, s] of sheets.entries()) {
          const box = { x: s.x * width, y: s.y * height, w: (s.to - s.x) * width, h: (s.end - s.y) * height }, scale = Math.min(WIDE / Math.min(box.w, box.h), MOST / Math.max(box.w, box.h));
          const picture = await sheetPicture(doc, n, box, scale, dots);
          signal.throwIfAborted(); // its worker is gone, and would never answer
          const page = await givePage(worker, { pixels: picture.data, width: picture.width, height: picture.height }, signal, (v) => report(i, (j + v) / sheets.length));
          // A sheet that's part of its page says where it is, so its pictures have nothing else in them.
          const isPart = s.x > 0 || s.to < 1;
          got[i].push({ ...page, page: n, per: scale, left: box.x, top: box.y, width: picture.width, tiny: dots > 0 && dots * Math.min(box.w, box.h) < TINY, ...(isPart ? { side: { x: box.x, to: s.to < 1 ? box.x + box.w : Infinity } } : {}) });
        }
        report(i, 1);
      }
    };
    await Promise.all(Array.from({ length: Math.min(teamSize(), jobs.length) }, (_, k) => work(k)));
    // Of two sheets side by side, Hebrew starts with the right one.
    const all = got.flatMap((sheets) => (sheets.length > 1 && !isMostlyHebrew(sheets.flatMap((s) => s.words.map((w) => w.text)).join(" ")) ? [...sheets].reverse() : sheets));
    const tiny = all.filter((s) => s.tiny).length * 2 > all.length;
    return { lines: linesOf(all, tiny && known && known.size > FEW_KNOWN ? known : null), tiny };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.scanRead = { SIZE, KEPT, isHere: onDevice, ready: haveReaders, read: readPages, stop: endWork, sheetsOf };
})();
