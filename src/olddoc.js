// Opens an older Word file (.doc, Word 97 to 2003) on the device and gives its
// lines as docx.js does, on window.TaskCenter.oldDoc (and module.exports in
// Node). A .doc is a small disk of its own: a table of sectors, and in them the
// words, how they look, and the lists. Only those are read, nothing in it is
// run, and its pictures aren't taken out: a line that had one says `lost`.
//
//   read(bytes)   its lines. Throws for what isn't one: an older kind, a locked file, or another file by that name
(function () {
  const { counter, lineOfCells, newLine } = typeof module !== "undefined" && module.exports ? require("./docx.js") : window.TaskCenter.docx;
  const END = 0xfffffffa; // from here up a sector's number means "no more"

  // ---- The disk ----
  function openDisk(bytes) {
    const at = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), u32 = (x) => at.getUint32(x, true), u16 = (x) => at.getUint16(x, true);
    if (bytes.length < 1536 || u32(0) !== 0xe011cfd0 || u32(4) !== 0xe11ab1a1) throw new Error("unknown");
    const size = 1 << u16(30), small = 1 << u16(32), placeOf = (n) => (n + 1) * size;
    if (size !== 512 && size !== 4096) throw new Error("unknown");
    // Which sectors say what comes after each sector: the first 109 are listed at the top, the rest in sectors of their own.
    const lists = [];
    for (let i = 0; i < 109; i++) lists.push(u32(76 + i * 4));
    for (let n = u32(68), seen = 0; n < END && placeOf(n) + size <= bytes.length && seen < 1e4; seen++) { for (let i = 0; i < size / 4 - 1; i++) lists.push(u32(placeOf(n) + i * 4)); n = u32(placeOf(n) + size - 4); }
    const next = [];
    for (const n of lists) if (n < END && placeOf(n) + size <= bytes.length) for (let i = 0; i < size / 4; i++) next.push(u32(placeOf(n) + i * 4)); else if (n < END) throw new Error("unknown");
    // Its sectors one after the other. A chain longer than the file goes round in circles.
    const chain = (first, table, from, step) => {
      const parts = [];
      for (let n = first; n < END; n = table[n]) { if (n == null || parts.length > bytes.length / step + 1) throw new Error("unknown"); parts.push(from.subarray(...step === size ? [placeOf(n), placeOf(n) + size] : [n * step, (n + 1) * step])); }
      const out = new Uint8Array(parts.reduce((k, p) => k + p.length, 0));
      let k = 0;
      for (const p of parts) { out.set(p, k); k += p.length; }
      return out;
    };
    const names = chain(u32(48), next, bytes, size), entry = new DataView(names.buffer), files = {};
    for (let i = 0; i + 128 <= names.length; i += 128) {
      const long = entry.getUint16(i + 64, true), name = new TextDecoder("utf-16le").decode(names.subarray(i, i + Math.max(0, Math.min(64, long) - 2)));
      if (long && !(name in files)) files[name] = { first: entry.getUint32(i + 116, true), size: entry.getUint32(i + 120, true) };
    }
    const root = files["Root Entry"], few = root ? chain(root.first, next, bytes, size) : new Uint8Array(), smallTable = chain(u32(60), next, bytes, size), smallNext = [];
    for (let i = 0; i + 4 <= smallTable.length; i += 4) smallNext.push(new DataView(smallTable.buffer).getUint32(i, true));
    return (name) => { const f = files[name]; return f ? (f.size < u32(56) ? chain(f.first, smallNext, few, small) : chain(f.first, next, bytes, size)).subarray(0, f.size) : null; };
  }

  // ---- How words and paragraphs look ----
  // A list of changes, each a code of two bytes and what it's set to. The code's top bits say how long that is.
  function eachChange(b, from, to, set) {
    const at = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = from; i + 2 < to;) {
      const code = at.getUint16(i, true), kind = code >> 13;
      i += 2;
      const long = kind === 6 ? (code === 0xd608 ? at.getUint16(i, true) + 1 : b[i] + 1) : [1, 1, 2, 4, 2, 2, 0, 3][kind];
      if (i + long > to) return;
      set(code, i, at);
      i += long;
    }
  }
  const NO_COLOR = 0xff000000;
  function lettersIn(b, from, to) {
    const on = new Set();
    let gone = false;
    const setMark = (as, yes) => { if (yes) on.add(as); else on.delete(as); };
    eachChange(b, from, to, (code, i, at) => {
      if (code === 0x2a0c) setMark("lit", b[i] !== 0 && b[i] !== 8); // white can't be seen
      else if (code === 0xca71 && b[i] >= 10) { const back = at.getUint32(i + 5, true); setMark("lit", back !== NO_COLOR && (back & 0xffffff) !== 0xffffff); }
      else if (code === 0x0835 || code === 0x085c) setMark("bold", b[i] === 1 || b[i] === 0x81);
      else if (code === 0x2a3e) setMark("under", b[i] !== 0);
      else if (code === 0x2a42) setMark("color", b[i] > 1);
      else if (code === 0x6870) { const c = at.getUint32(i, true); setMark("color", c !== NO_COLOR && c !== 0); }
      else if (code === 0x0800) gone = b[i] === 1;
    });
    return { on: [...on], gone };
  }
  function paraOf(b, from, to, more) {
    const p = {};
    eachChange(b, from, to, (code, i, at) => {
      // Too many changes for the page, as a wide row has, are kept in a file of their own.
      if ((code === 0x6646 || code === 0x6645) && more) { const x = at.getUint32(i, true); if (x + 2 < more.length) Object.assign(p, paraOf(more, x + 2, Math.min(more.length, x + 2 + more[x] + more[x + 1] * 256))); }
      if (code === 0x460b) p.list = at.getInt16(i, true);
      else if (code === 0x260a) p.lvl = b[i];
      else if (code === 0x2416) p.inRow = b[i] === 1;
      else if (code === 0x2417) p.endsRow = b[i] === 1;
      else if (code === 0x2640 && b[i] < 9) p.depth = b[i] + 1;
    });
    return p;
  }

  // ---- The lists ----
  const FORMATS = { 0: "decimal", 1: "decimal", 2: "decimal", 3: "upperLetter", 4: "lowerLetter", 23: "bullet", 45: "hebrew1", 47: "hebrew2", 255: "none" };
  function listsIn(t, lst, lfo) {
    const at = new DataView(t.buffer, t.byteOffset, t.byteLength), kinds = {}, lists = {};
    if (!lst.size || !lfo.size) return () => null;
    const levelAt = (x) => {
      const signs = x + 28 + t[x + 24] + t[x + 25], long = at.getUint16(signs, true);
      let text = "";
      for (let i = 0; i < long; i++) { const c = at.getUint16(signs + 2 + i * 2, true); text += c < 9 ? "%" + (c + 1) : String.fromCharCode(c); }
      return { level: { start: at.getInt32(x, true), fmt: FORMATS[t[x + 4]] || "decimal", text }, end: signs + 2 + long * 2 };
    };
    const count = at.getUint16(lst.at, true);
    let x = lst.at + 2 + count * 28;
    for (let i = 0; i < count; i++) {
      const top = lst.at + 2 + i * 28, own = (kinds[at.getInt32(top, true)] = {});
      for (let l = 0; l < (t[top + 26] & 1 ? 1 : 9); l++) { const { level, end } = levelAt(x); own[l] = level; x = end; }
    }
    const uses = at.getUint32(lfo.at, true);
    x = lfo.at + 4 + uses * 16;
    for (let i = 0; i < uses; i++) {
      const top = lfo.at + 4 + i * 16, again = {};
      x += 4;
      for (let k = 0; k < t[top + 12]; k++) { const how = at.getUint32(x + 4, true); if (how & 16) again[how & 15] = at.getInt32(x, true); x += 8; if (how & 32) x = levelAt(x).end; }
      lists[i + 1] = { kind: at.getInt32(top, true), again };
    }
    return counter(kinds, lists);
  }

  // ---- The words ----
  function readOld(bytes) {
    const file = openDisk(bytes), w = file("WordDocument");
    if (!w || w.length < 1000) throw new Error("unknown");
    const at = new DataView(w.buffer, w.byteOffset, w.byteLength), flags = at.getUint16(10, true);
    if (at.getUint16(0, true) !== 0xa5ec || at.getUint16(2, true) < 0xc1 || flags & 0x100) throw new Error("unknown");
    const t = file(flags & 0x200 ? "1Table" : "0Table"), part = (n) => ({ at: at.getUint32(154 + n * 8, true), size: at.getUint32(158 + n * 8, true) });
    if (!t) throw new Error("unknown");
    const tab = new DataView(t.buffer, t.byteOffset, t.byteLength), clx = part(33);

    // The text is in pieces, each with its place in the file, in one byte a letter or in two.
    let x = clx.at;
    while (t[x] === 1) x += 3 + tab.getUint16(x + 1, true);
    if (t[x] !== 2) throw new Error("unknown");
    const count = (tab.getUint32(x + 1, true) - 4) / 12, pieces = [], most = at.getUint32(0x4c, true);
    x += 5;
    for (let i = 0; i < count; i++) {
      const from = tab.getUint32(x + i * 4, true), to = Math.min(most, tab.getUint32(x + i * 4 + 4, true)), fc = tab.getUint32(x + (count + 1) * 4 + i * 8 + 2, true), one = !!(fc & 0x40000000), start = one ? (fc & 0x3fffffff) >> 1 : fc;
      if (to > from) pieces.push({ start, step: one ? 1 : 2, text: new TextDecoder(one ? "windows-1252" : "utf-16le", { ignoreBOM: true }).decode(w.subarray(start, start + (to - from) * (one ? 1 : 2))) });
    }
    // How the letters from one place to the next look, from pages of 512 bytes.
    const spansOf = (n, step, read) => {
      const { at: from, size } = part(n), pages = (size - 4) / 8, out = [];
      for (let i = 0; i < pages; i++) {
        const page = (tab.getUint32(from + (pages + 1) * 4 + i * 4, true) & 0x3fffff) * 512, runs = w[page + 511];
        for (let k = 0; k < runs; k++) {
          const how = w[page + (runs + 1) * 4 + k * step] * 2;
          out.push({ from: at.getUint32(page + k * 4, true), to: at.getUint32(page + k * 4 + 4, true), ...(how ? read(page + how) : read(0)) });
        }
      }
      return out.sort((a, b) => a.from - b.from);
    };
    const more = file("Data");
    const looks = spansOf(12, 1, (y) => (y ? lettersIn(w, y + 1, y + 1 + w[y]) : { on: [], gone: false }));
    const paras = spansOf(13, 13, (y) => { if (!y) return {}; const from = w[y] ? y + 1 : y + 2, long = w[y] ? w[y] * 2 - 1 : w[y + 1] * 2; return paraOf(w, from + 2, from + long, more); });
    const finder = (list) => { let k = 0; return (fc) => { if (!list[k] || fc < list[k].from) k = 0; while (k < list.length && fc >= list[k].to) k++; return list[k] && fc >= list[k].from ? list[k] : null; }; };
    const lookAt = finder(looks), paraAt = finder(paras), numberOf = listsIn(t, part(73), part(74)), out = [];

    let lines = [newLine()], cells = [], cell = [], field = 0;
    const isFull = (l) => l.text.trim() || l.lost;
    function finishPara(p, mark) {
      const n = p.list > 0 && p.list < 2047 && !p.endsRow ? numberOf(p.list, p.lvl || 0) : null;
      if (n && n.text && isFull(lines[0])) {
        const put = n.text + " ", [l] = lines;
        l.text = put + l.text;
        l.sub = n.sub;
        for (const m of l.marks) { m.from += put.length; m.to += put.length; }
      }
      if (p.depth) for (const l of lines) Object.assign(l, { head: true, depth: p.depth });
      const full = lines.filter(isFull);
      lines = [newLine()];
      if (p.endsRow) { out.push(...lineOfCells(cells)); cells = []; cell = []; } else if (p.inRow || mark === "\x07") { cell.push(...full); if (mark === "\x07") { cells.push(cell); cell = []; } } else out.push(...full);
    }
    for (const { start, step, text } of pieces) {
      for (let i = 0; i < text.length; i++) {
        const c = text[i], fc = start + i * step;
        // A field, such as a link, has its orders first and then the words it shows.
        if (c === "\x13") field++;
        else if (field && (c === "\x14" || c === "\x15")) field--;
        if (c === "\r" || c === "\x07") { field = 0; finishPara(paraAt(fc) || {}, c); continue; }
        if (field || "\x13\x14\x15".includes(c)) continue;
        const look = lookAt(fc);
        if (look && look.gone) continue;
        const l = lines[lines.length - 1];
        if (c === "\x0b") lines.push(newLine());
        else if (c === "\x0c") { finishPara(paraAt(fc) || {}, c); }
        else if (c === "\x01" || c === "\x08") l.lost = true;
        else if (c >= " " || c === "\t" || c === "\x1e") {
          l.text += c === "\x1e" ? "-" : c;
          if (look && c.trim()) for (const as of look.on) { const m = l.marks.filter((k) => k.as === as).pop(); if (m && !l.text.slice(m.to, -1).trim()) m.to = l.text.length; else l.marks.push({ from: l.text.length - 1, to: l.text.length, as }); }
        }
      }
    }
    if (lines.some(isFull)) finishPara({}, "\r");
    if (cells.length) out.push(...lineOfCells(cells));
    return out;
  }

  const api = { read: readOld };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.oldDoc = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
