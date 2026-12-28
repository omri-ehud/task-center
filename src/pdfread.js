// Opens a PDF on the device, on window.TaskCenter.pdfRead: its lines, with
// what's highlighted in it, and pictures of parts of its pages. The reader is
// Mozilla's pdf.js (vendor/pdfjs), loaded the first time a PDF is opened. It
// runs none of a PDF's scripts and fetches nothing.
//
//   open(bytes)   a promise of { lines, thin, cropOf(lines, all), close() }
//     thin        most of its pages have a picture and hardly any words, as a scan does
//     picture     a promise of { type, bytes }: the part of the pages these lines are on, up to the next of `all`
(function () {
  const HERE = "src/vendor/pdfjs/", FEW = 40, WIDE = 1400, EDGE = 24;
  let reader = null;
  function loadPdf() {
    if (!reader) {
      reader = import(new URL(HERE + "pdf.js", document.baseURI).href).then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = new URL(HERE + "pdf.worker.js", document.baseURI).href;
        return lib;
      });
      reader.catch(() => { reader = null; });
    }
    return reader;
  }
  // A highlight is a note laid over the page: which places it covers.
  const placesOf = (note, high) => {
    const q = note.quadPoints ? [...note.quadPoints] : [], out = [];
    for (let i = 0; i + 7 < q.length; i += 8) { const xs = [q[i], q[i + 2], q[i + 4], q[i + 6]], ys = [q[i + 1], q[i + 3], q[i + 5], q[i + 7]]; out.push({ x: Math.min(...xs), to: Math.max(...xs), y: high - Math.max(...ys), end: high - Math.min(...ys) }); }
    return out.length ? out : [{ x: note.rect[0], to: note.rect[2], y: high - note.rect[3], end: high - note.rect[1] }];
  };

  async function openPdf(bytes) {
    const lib = await loadPdf(), { linesOf } = window.TaskCenter.examRead;
    // The bytes go to its worker, so it gets a copy.
    const job = lib.getDocument({ data: bytes.slice(), useSystemFonts: true, verbosity: 0, useWasm: false, enableXfa: false }), doc = await job.promise, lines = [];
    let empty = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), [words, notes] = await Promise.all([page.getTextContent(), page.getAnnotations()]);
      const lit = notes.filter((x) => x.subtype === "Highlight").flatMap((x) => placesOf(x, view.height));
      const items = words.items.filter((i) => i.str && i.str.trim()).map((i) => {
        const [, , , , x, y] = lib.Util.transform(view.transform, i.transform), size = Math.hypot(i.transform[2], i.transform[3]) || i.height || 10, mid = y - size * 0.35;
        return { str: i.str, x, y, w: i.width, size, lit: lit.some((h) => mid > h.y && mid < h.end && Math.min(h.to, x + i.width) - Math.max(h.x, x) > i.width / 2) };
      });
      if (items.reduce((k, i) => k + i.str.trim().length, 0) < FEW) empty++;
      lines.push(...linesOf(items).map((l) => ({ ...l, page: n })));
      page.cleanup();
    }
    // Where there's anything on the canvas: { x, y, w, h }, with a little room around it.
    function inkOf(canvas) {
      const { width, height } = canvas, { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
      let left = width, right = 0, top = height, end = 0;
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) if (data[i] + data[i + 1] + data[i + 2] < 700) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); end = y; }
      if (right < left) return { x: 0, y: 0, w: width, h: height };
      const x = Math.max(0, left - EDGE), y = Math.max(0, top - EDGE);
      return { x, y, w: Math.min(width, right + EDGE) - x, h: Math.min(height, end + EDGE) - y };
    }
    async function cropOf(some, all) {
      const parts = [];
      for (const n of new Set(some.map((l) => l.page))) {
        const mine = some.filter((l) => l.page === n), last = mine[mine.length - 1], next = all.filter((l) => l.page === n && l.y > last.y + 1)[0], page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
        const from = Math.max(0, mine[0].y - mine[0].size * 1.05), to = Math.min(view.height, next ? next.y - next.size * 1.1 : last.y + last.size * 1.5);
        const scale = WIDE / view.width, canvas = document.createElement("canvas");
        canvas.width = WIDE;
        canvas.height = Math.max(1, Math.round((to - from) * scale));
        await page.render({ canvas, viewport: page.getViewport({ scale, offsetY: -from * scale }) }).promise;
        parts.push(canvas);
        page.cleanup();
      }
      const inks = parts.map(inkOf), from = Math.min(...inks.map((k) => k.x)), to = Math.max(...inks.map((k) => k.x + k.w));
      const whole = document.createElement("canvas"), draw = whole.getContext("2d");
      whole.width = to - from;
      whole.height = inks.reduce((n, k) => n + k.h, 0);
      draw.fillStyle = "white";
      draw.fillRect(0, 0, whole.width, whole.height);
      let y = 0;
      parts.forEach((c, i) => { const { y: top, h } = inks[i], w = to - from; draw.drawImage(c, from, top, w, h, 0, y, w, h); y += h; });
      const blob = await new Promise((done) => whole.toBlob(done, "image/jpeg", 0.85));
      return { type: "jpg", bytes: new Uint8Array(await blob.arrayBuffer()) };
    }
    return { lines, thin: empty * 2 > doc.numPages, picture: cropOf, close: () => job.destroy() };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.pdfRead = { open: openPdf };
})();
