// Opens a PDF on the device, on window.TaskCenter.pdfRead: its lines, with
// what's highlighted in it, and pictures of parts of its pages. The reader is
// Mozilla's pdf.js (vendor/pdfjs), loaded the first time a PDF is opened. It
// runs none of a PDF's scripts and fetches nothing.
//
//   open(bytes)   a promise of { lines, thin, bare, picture(lines, all), size(n), dots(n), draw(n, scale, box), close() }
//     thin        most of its pages have a picture and hardly any words, as a scan does
//     picture     a promise of { type, bytes }: the part of the pages these lines are on, up to the next of `all`
//     bare        the pages with a picture and hardly any words, for scanread.js, which draws them itself
//     dots        how many dots of its picture are one of the page's points across
(function () {
  const HERE = "src/vendor/pdfjs/", FEW = 40, SOME = 12, WIDE = 1400, EDGE = 24;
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

  // What Word makes of a highlight: a box in a strong color painted under the words. A line, a frame and a gray table cell aren't.
  const isStrong = (hex) => { const c = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16)); return Math.max(...c) > 150 && Math.max(...c) - Math.min(...c) > 70; };
  function paintedOn(ops, view, { OPS, Util }) {
    const out = [], kept = [];
    let at = [...view.transform], color = "";
    ops.fnArray.forEach((fn, i) => {
      const args = ops.argsArray[i];
      if (fn === OPS.save) kept.push([at, color]);
      else if (fn === OPS.restore) [at, color] = kept.pop() || [at, color];
      else if (fn === OPS.transform) at = Util.transform(at, args);
      else if (fn === OPS.setFillRGBColor) color = args[0];
      else if (fn === OPS.constructPath && [OPS.fill, OPS.eoFill].includes(args[0]) && args[2] && isStrong(color)) {
        const [a, b, c, d] = args[2], xs = [a, c].map((x) => x * at[0] + at[4]), ys = [b, d].map((y) => y * at[3] + at[5]);
        out.push({ x: Math.min(...xs), to: Math.max(...xs), y: Math.min(...ys), end: Math.max(...ys) });
      }
    });
    return out.filter((r) => r.to - r.x > 3 && r.end - r.y > 5);
  }

  // The biggest picture on a page: its dots to a point across. None is 0.
  function dotsIn(ops, { OPS, Util }) {
    const kept = [];
    let at = [1, 0, 0, 1, 0, 0], most = 0, dots = 0;
    ops.fnArray.forEach((fn, i) => {
      const args = ops.argsArray[i];
      if (fn === OPS.save) kept.push(at);
      else if (fn === OPS.restore) at = kept.pop() || at;
      else if (fn === OPS.transform) at = Util.transform(at, args);
      else if ([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject].includes(fn)) {
        const w = Math.hypot(at[0], at[1]), h = Math.hypot(at[2], at[3]), wide = typeof args[1] === "number" ? args[1] : (args[0] || {}).width || 0;
        if (w * h > most && wide) { most = w * h; dots = wide / w; }
      }
    });
    return dots;
  }

  // A page's fonts are there once what's drawn on it was read. Their names say which are bold, and only the extra properties have names.
  const isBold = (page, name) => page.commonObjs.has(name) && /bold|black|heavy/i.test(page.commonObjs.get(name).name || "");

  async function openPdf(bytes) {
    const lib = await loadPdf(), { linesOf } = window.TaskCenter.examRead;
    // The bytes go to its worker, so it gets a copy.
    const job = lib.getDocument({ data: bytes.slice(), useSystemFonts: true, verbosity: 0, useWasm: false, enableXfa: false, fontExtraProperties: true }), doc = await job.promise, lines = [];
    const flooded = [], bare = [], dotsOf = {};
    let empty = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), [words, notes, ops] = await Promise.all([page.getTextContent(), page.getAnnotations(), page.getOperatorList({ annotationMode: lib.AnnotationMode.DISABLE })]);
      const items = words.items.filter((i) => i.str && i.str.trim()).map((i) => {
        const [, , , , x, y] = lib.Util.transform(view.transform, i.transform), size = Math.hypot(i.transform[2], i.transform[3]) || i.height || 10;
        return { str: i.str, x, y, w: i.width, size, bold: isBold(page, i.fontName) };
      });
      const isOver = (h, i) => { const mid = i.y - i.size * 0.35; return mid > h.y && mid < h.end && h.end - h.y < i.size * 2.5 && Math.min(h.to, i.x + i.w) - Math.max(h.x, i.x) > i.w / 2; };
      // Highlighting on most of a page marks no answer, so then only the other kind counts. A page of a few words is no sign of that.
      for (const [kind, places] of [notes.filter((x) => x.subtype === "Highlight").flatMap((x) => placesOf(x, view.height)), paintedOn(ops, view, lib)].entries()) {
        const on = items.filter((i) => places.some((h) => isOver(h, i)));
        if (items.length >= SOME && on.length * 2 >= items.length) flooded[kind] = true;
        else if (items.length >= SOME || !flooded[kind]) for (const i of on) i.lit = true;
      }
      if (items.reduce((k, i) => k + i.str.trim().length, 0) < FEW) {
        empty++;
        dotsOf[n] = dotsIn(ops, lib);
        if (dotsOf[n]) bare.push(n);
      }
      lines.push(...linesOf(items).map((l) => ({ ...l, page: n })));
      page.cleanup();
    }
    // Where there's anything on the canvas: { x, y, w, h }, with a little room around it.
    function inkOf(canvas, dark) {
      const { width, height } = canvas, { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
      let left = width, right = 0, top = height, end = 0;
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) if (data[i] + data[i + 1] + data[i + 2] < dark) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); end = y; }
      if (right < left) return { x: 0, y: 0, w: width, h: height };
      const x = Math.max(0, left - EDGE), y = Math.max(0, top - EDGE);
      return { x, y, w: Math.min(width, right + EDGE) - x, h: Math.min(height, end + EDGE) - y };
    }
    async function cropOf(some, all) {
      const parts = [];
      for (const { page: n, col } of some.filter((l, i) => !i || l.page !== some[i - 1].page || l.col !== some[i - 1].col)) {
        const isBeside = (l) => l.page === n && l.col === col, mine = some.filter(isBeside), last = mine[mine.length - 1], next = all.filter((l) => isBeside(l) && l.y > last.y + 1)[0], page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
        // On a scan a line can slope, so there's more room around it.
        const more = bare.includes(n) ? 0.5 : 0, from = Math.max(0, mine[0].y - mine[0].size * (1.05 + more)), to = Math.min(view.height, next ? next.y - next.size * (1.1 - more) : last.y + last.size * (1.5 + more));
        const scale = WIDE / view.width, canvas = document.createElement("canvas");
        canvas.width = WIDE;
        canvas.height = Math.max(1, Math.round((to - from) * scale));
        await page.render({ canvas, viewport: page.getViewport({ scale, offsetY: -from * scale }) }).promise;
        // The other column's words aren't this question's.
        if (col) { const pen = canvas.getContext("2d"), end = Math.min(WIDE, col.to * scale); pen.fillStyle = "white"; pen.fillRect(0, 0, col.x * scale, canvas.height); pen.fillRect(end, 0, WIDE - end, canvas.height); }
        parts.push(canvas);
        page.cleanup();
      }
      // A scan's paper is gray, and only what's much darker is ink.
      const inks = parts.map((c) => inkOf(c, some.some((l) => bare.includes(l.page)) ? 400 : 700)), from = Math.min(...inks.map((k) => k.x)), to = Math.max(...inks.map((k) => k.x + k.w));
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
    // A page, or a box of it, as dots.
    async function pictureAt(n, scale, box) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), { x, y, w, h } = box || { x: 0, y: 0, w: view.width, h: view.height }, canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      await page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -x * scale, offsetY: -y * scale }) }).promise;
      page.cleanup();
      return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    }
    const size = async (n) => { const { width, height } = (await doc.getPage(n)).getViewport({ scale: 1 }); return { width, height }; };
    return { lines, thin: empty * 2 > doc.numPages, bare, size, dots: (n) => dotsOf[n] || 0, draw: pictureAt, picture: cropOf, close: () => job.destroy() };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.pdfRead = { open: openPdf };
})();
