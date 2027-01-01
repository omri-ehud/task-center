// The words found in pictures of pages, made into the lines examread.js takes, with nothing drawn and nothing loaded: on
// window.TaskCenter.scanLines (and module.exports in Node).
//
//   linesOf(pages, known)   the lines of all the pages, in order. A page is what scanwork.js found, with `page`, its number,
//                           `per`, how many of the picture's dots are one of the page's, and `left` and `top`, where the picture
//                           starts on it. A line has `faint`: the words in it that were hard to read
//                           `known`: words from the person's other exams, given only when the print is tiny. See `alike`
//
// A small letter or number that stands alone at the side is what's read worst and matters most, so it isn't believed as it is:
// the ones that stand under each other are one list, and their order says what each is.
(function () {
  const HEB = /[א-ת]/, LETTERS = "אבגדהוזחטי", FAINT = 0.5;
  const mid = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] || 0;
  const middle = (w) => (w.y + w.end) / 2;

  // ---- Rows ----
  function lineUp(words, tall) {
    const rows = [];
    for (const w of [...words].sort((a, b) => middle(a) - middle(b))) {
      const row = rows.findLast((r) => Math.abs(r.at - middle(w)) < tall * 0.55 && !r.words.some((v) => Math.min(v.to, w.to) - Math.max(v.x, w.x) > tall * 0.5));
      if (row) { row.words.push(w); row.at = row.words.reduce((n, v) => n + middle(v), 0) / row.words.length; } else rows.push({ at: middle(w), words: [w] });
    }
    return rows;
  }

  // ---- The letters and numbers at the side ----
  // A blurred dot can make a number of three digits of one. Two different Hebrew letters are a short word. One letter seen twice is one letter.
  const looksSmall = (w, tall) => { const said = w.text.replace(HEB.test(w.text) ? /[^א-ת]/g : /[^A-Za-z\d]/g, ""); return w.to - w.x < tall * 1.9 && (said.length < 3 || /^\d+$/.test(said)) && (!HEB.test(said) || said.length < 2 || said[0] === said[1]); };
  const numberIn = (w) => Number((/\d+/.exec(w.text) || [0])[0]), letterIn = (w) => LETTERS.indexOf((/^[^א-ת]*([א-י])\1?[^א-ת]*$/.exec(w.text) || [])[1]);
  // Of a Hebrew page, the small marks with nothing to their right and words to their left, as lists that share a right edge.
  function markLists(rows, gaps, tall) {
    const marks = [], lists = [];
    for (const r of rows) {
      r.words.sort((a, b) => b.x - a.x);
      const loose = gaps.filter((g) => Math.abs(middle(g) - r.at) < tall * 0.6).map((g) => ({ ...g, text: "", gap: true }));
      for (const w of [...r.words, ...loose]) {
        const others = r.words.filter((v) => v !== w), after = others.filter((v) => v.x < w.x).sort((a, b) => b.to - a.to)[0], before = others.filter((v) => v.x > w.x).sort((a, b) => a.x - b.x)[0];
        if (looksSmall(w, tall) && (after ? w.x - after.to < tall * 4 : !w.gap && numberIn(w)) && (!before || before.x - w.to > tall * 1.2)) marks.push({ w, r });
      }
    }
    for (const m of marks.filter((x) => !x.w.gap)) {
      const list = lists.find((l) => Math.abs(l.at - m.w.to) < tall * 0.45);
      if (list) { list.marks.push(m); list.at = mid(list.marks.map((x) => x.w.to)); } else lists.push({ at: m.w.to, marks: [m] });
    }
    // A short bit that stands right in a list, with room after it, is a mark that was read wrong.
    const roomBy = (r) => (r.words[1] ? r.words[0].x - r.words[1].to : 0);
    for (const l of lists.filter((x) => x.marks.filter((m) => m.r.words[0] === m.w && roomBy(m.r) > tall * 0.45).length > 3)) for (const r of rows) {
      const w = r.words[0];
      if (!l.marks.some((m) => m.r === r) && w.text.length < 5 && w.to - w.x < tall * 1.9 && Math.abs(w.to - l.at) < tall * 0.35 && roomBy(r) > tall * 0.45) l.marks.push({ w: Object.assign(w, { text: "?" }), r });
    }
    const real = lists.filter((l) => l.marks.length > 1 || numberIn(l.marks[0].w) || letterIn(l.marks[0].w) >= 0);
    for (const m of marks.filter((x) => x.w.gap)) { const list = real.find((l) => Math.abs(l.at - m.w.to) < tall * 0.45); if (list && !list.marks.some((x) => x.r === m.r)) list.marks.push(m); }
    for (const l of real) {
      l.marks.sort((a, b) => a.r.at - b.r.at);
      const letters = l.marks.filter((m) => letterIn(m.w) >= 0 && !/\d/.test(m.w.text)).length, numbers = l.marks.filter((m) => numberIn(m.w)).length;
      l.kind = letters >= numbers && letters ? "letters" : numbers ? "numbers" : "";
    }
    // Small numbers next to a list's own marks are what it says.
    const isNextTo = (l, o) => o !== l && o.at > l.at && o.marks.length > 2 && l.marks.filter((m) => o.marks.some((x) => x.r === m.r)).length * 2 > l.marks.length;
    return real.filter((l) => l.kind && !real.some((o) => o.kind && isNextTo(l, o)));
  }
  // What a list is of. Letters are options. So are numbers that start over from 1, though a question's own number can stand
  // right among them, and then each run of them is a list. Where the options are letters, all the numbers are questions'.
  function sortOut(lists, last, tall) {
    const out = [], of = (list, marks, as, kind) => { if (marks.length) out.push({ at: list.at, marks, as, kind }); };
    const isLetter = (m) => letterIn(m.w) >= 0 && !/\d/.test(m.w.text), letters = lists.flatMap((l) => l.marks).filter(isLetter).length;
    const cut = lists.map((l) => {
      // Among letters, with the questions' numbers further out, a digit is a letter that was read wrong.
      const isMisread = l.kind === "letters" && lists.some((o) => o.kind === "numbers" && o.marks.length > 1 && o.at > l.at + tall * 0.6);
      const runs = [], rest = [], marks = isMisread ? [] : l.marks.filter((m) => !isLetter(m) && (l.kind === "numbers" || numberIn(m.w)));
      // How well a mark fits a number: a dot read as a nought still leaves its digit.
      const fit = (m, v) => { const n = numberIn(m.w); return n === v ? 1 : !n ? -0.1 : String(n).includes(v) ? 0.4 : -0.7; };
      for (let i = 0; i < marks.length; i++) {
        let sum = 0, most = 0, upTo = i, sure = 0, one = 1;
        for (let k = i; k < marks.length && k - i < 10; k++) {
          if (k > i && one === 1 && fit(marks[k], k - i + 1) < 0.4 && fit(marks[k], k - i + 2) === 1) one = 2; // one was missed
          const f = fit(marks[k], k - i + one);
          if (k === i && f < 0.4 && !(marks[k + 1] && fit(marks[k + 1], 2) === 1)) break;
          sum += f;
          sure += f === 1;
          if (sum > most && f > 0) { most = sum; upTo = k + 1; }
        }
        // A question's number can be the very one that comes next: it's the question's where the one after starts over.
        if (upTo - i > 2 && upTo - i === last + 1 && marks[upTo] && numberIn(marks[upTo].w) === 1) upTo--;
        if (upTo - i > 1 && sure && most > (upTo - i) * 0.4) { runs.push(marks.slice(i, upTo)); i = upTo - 1; } else rest.push(marks[i]);
      }
      return { l, runs, rest, marks };
    });
    const runs = cut.flatMap((c) => c.runs), startOver = (runs.length > 1 || (last > 0 && runs.every((r) => r.length < 8))) && runs.flat().length > letters;
    for (const { l, runs: mine, rest, marks } of cut) {
      const isInner = lists.some((o) => o.kind === "numbers" && o.marks.length > 1 && o.at > l.at + tall * 1.2 && o.at < l.at + tall * 9);
      const apart = l.kind === "letters" ? l.marks.filter((m) => !marks.includes(m)) : l.marks.filter(isLetter);
      of(l, apart, "options", "letters");
      // With the questions' numbers in a list of their own further out, all of this one is options.
      const isUnder = startOver && mine.length && cut.some((o) => o.l.at > l.at + tall && o.l.at < l.at + tall * 5 && o.rest.length > 1);
      if (isUnder) of(l, marks, "options", "numbers");
      else if (startOver || (isInner && mine.length)) { for (const r of mine) of(l, r, "options", "numbers"); of(l, rest, "questions", "numbers"); } else of(l, marks, "questions", "numbers");
    }
    return out;
  }
  // What each number is. The most of them that go up together, as they were read, are right, and the rest are counted from those.
  // Going on from the last page counts as one more that fits, so a page starts over only where two of its numbers say so.
  function countUp(marks, last) {
    const said = marks.map((m) => numberIn(m.w)), best = [];
    said.forEach((v, i) => {
      if (!v || v > 150) return;
      const own = v > last ? 1.5 - Math.min(1, Math.abs(v - i - last - 1) * 0.25) : v > i ? 0.5 : 0;
      best[i] = { i, v, sum: own, from: null };
      for (const b of best.slice(0, i)) if (b && v - b.v >= i - b.i) {
        const sum = b.sum + 1 - Math.min(0.9, (v - b.v - i + b.i) * 0.3);
        if (sum > best[i].sum) best[i] = { i, v, sum, from: b };
      }
    });
    const right = [];
    for (let b = best.filter(Boolean).sort((x, y) => y.sum - x.sum)[0]; b; b = b.from) right[b.i] = b.v;
    const first = right.findIndex((v) => v);
    let n = first < 0 ? last : right[first] - first - 1;
    marks.forEach((m, i) => { n = right[i] || n + 1; if (n > 0) m.w.text = n + "."; m.w.sure = 1; });
    return n;
  }

  // ---- Words that look alike ----
  // In tiny print one letter passes for another. A word none of the known ones is, one such letter away from a known one, is that one.
  const TWINS = { "ח": "ה", "ה": "ח", "ו": "ר", "ר": "ו" };
  function lookAlike(word, known) {
    if (known.has(word) || word.length < 2) return word;
    for (let i = 0; i < word.length; i++) if (TWINS[word[i]]) { const w = word.slice(0, i) + TWINS[word[i]] + word.slice(i + 1); if (known.has(w)) return w; }
    const start = /^([והבלמשכ])(.{4,})$/.exec(word), rest = start && !known.has(start[2]) ? lookAlike(start[2], known) : "";
    return rest && rest !== start[2] ? start[1] + rest : word;
  }

  // ---- Lines ----
  // A Hebrew letter or two joined to an English word are two pieces, since each is read its own way, and so are the signs around
  // one. A bracket is kept as it's meant, not as it looks.
  const MEANT = { "(": ")", ")": "(", "[": "]", "]": "[" };
  function bitsOf(w) {
    const long = w.text.length || 1, piece = (text, from, upTo) => ({ ...w, text, x: w.x + ((w.to - w.x) * from) / long, to: w.x + ((w.to - w.x) * upTo) / long });
    const m = /^([^A-Za-z]*[א-ת][-–"'\s]*)([A-Za-z].*)$/.exec(w.text);
    if (m) return [piece(m[1].trim(), long - m[1].length, long), ...bitsOf(piece(m[2], 0, long - m[1].length))];
    const signs = /^([^\p{L}\d]*)(.*?)([^\p{L}\d]*)$/u.exec(w.text);
    if (HEB.test(w.text) || !/[A-Za-z\d]/.test(w.text) || !(signs[1] + signs[3])) return [w];
    const mirrored = (x) => [...x.trim()].reverse().map((c) => MEANT[c] || c).reverse().join(""), a = signs[1].length, b = a + signs[2].length;
    return [a ? piece(mirrored(signs[1]), 0, a) : null, piece(signs[2], a, b), b < long ? piece(mirrored(signs[3]), b, long) : null].filter((x) => x && x.text);
  }
  function isGap(rows, cut) {
    const all = rows.flatMap((r) => r.words), right = all.filter((w) => w.x > cut).length;
    return Math.min(right, all.length - right) > all.length * 0.15 && rows.filter((r) => r.words.some((w) => w.x < cut && w.to > cut)).length < rows.length * 0.08;
  }
  const colOf = (at, cuts) => cuts.filter((c) => at < c).length;
  function scanned(pages, known) {
    const { linesOf: inOrder, isMostlyHebrew } = typeof window === "undefined" ? require("./examread.js") : window.TaskCenter.examRead, out = [];
    let last = 0;
    for (const p of pages) {
      const words = p.words.map((w) => ({ ...w, text: w.text.replace(/([ןםךףץ])ז$/, "$1?") })), tall = p.tall, isHeb = isMostlyHebrew(words.map((w) => w.text).join(" "));
      let rows = lineUp(words, tall), cuts = [];
      if (isHeb) {
        const lists = sortOut(markLists(rows, p.gaps, tall), last, tall);
        // The columns of a page, from the right. Each has its own questions, and nothing written crosses from one to the next.
        // A number further in than those is one a question talks about, and stays as it was read.
        const sameEdge = (l, c) => Math.abs(l.at - c[0].at) < tall * 3, cols = [];
        for (const l of lists.filter((x) => x.as === "questions").sort((a, b) => b.marks.length - a.marks.length)) {
          const col = cols.find((c) => sameEdge(l, c)), gap = (c) => Math.max(l.at, c[0].at) - p.width * 0.25 > Math.min(l.at, c[0].at) && isGap(rows, Math.min(l.at, c[0].at) + tall * 0.6);
          if (col) col.push(l); else if (cols.every(gap)) cols.push([l]);
        }
        cols.sort((a, b) => b[0].at - a[0].at);
        const heads = cols.flat();
        const before = last;
        for (const col of cols) {
          const marks = col.flatMap((l) => l.marks).sort((a, b) => a.r.at - b.r.at);
          last = countUp(marks, last);
        }
        cuts = cols.slice(1).map((c) => Math.max(...c.map((l) => l.at)) + tall * 0.6);
        for (const l of lists.filter((x) => x.as === "options")) {
          const its = heads.filter((o) => o.at > l.at - tall && o.at - l.at < p.width * 0.4).flatMap((o) => o.marks);
          // Those under one question go up from the first, by one, unless what was read goes up by itself and one was missed.
          const under = new Map(), said = (m) => (l.kind === "letters" ? letterIn(m.w) : numberIn(m.w) - 1);
          for (const m of l.marks) { const n = its.filter((x) => x.r.at <= m.r.at + tall * 0.3).length; under.set(n, [...(under.get(n) || []), m]); }
          // Where the same place has two lists, such as one that the next few questions share, the second starts over.
          const sets = [];
          for (const [n, ms] of under) {
            let from = 0;
            const upFromHere = (i, v) => [0, 1, 2].reduce((sum, k) => sum + (ms[i + k] && said(ms[i + k]) === v + k ? 1 : 0), 0);
            for (let i = 2; i < ms.length; i++) if (i - from > 1 && upFromHere(i, 0) > upFromHere(i, i - from) && (said(ms[i]) === 0 || upFromHere(i, 0) > 1)) { sets.push([n, ms.slice(from, i)]); from = i; }
            sets.push([n, ms.slice(from)]);
          }
          for (const [n, ms] of sets) {
            const goesUp = ms.every((m, i) => said(m) >= i && said(m) < 10 && (!i || said(m) > said(ms[i - 1])) && said(m) < ms.length + 2), from = !n && said(ms[0]) > 0 && said(ms[0]) < 6 ? said(ms[0]) : 0;
            const as = ms.map((m, i) => (goesUp ? said(m) : from + i));
            ms.forEach((m, i) => { m.w.text = (l.kind === "letters" ? LETTERS[as[i] % 10] : as[i] + 1) + "."; m.w.sub = (n > 0 || before > 0) && l.kind === "numbers"; });
          }
        }
        for (const m of [...heads, ...lists.filter((l) => l.as === "options")].flatMap((l) => l.marks)) { m.w.mark = true; if (m.w.gap) m.r.words.push(m.w); }
        if (cuts.length) rows = rows.flatMap((r) => Array.from({ length: cuts.length + 1 }, (_, n) => ({ at: r.at, side: n, words: r.words.filter((w) => colOf((w.x + w.to) / 2, cuts) === n) })).filter((x) => x.words.length));
      }
      const size = tall / p.per, edge = (x) => p.left + x / p.per;
      for (let n = 0; n <= cuts.length; n++) {
        const mine = rows.filter((r) => (r.side || 0) === n), items = [], about = new Map();
        for (const r of mine) {
          const y = p.top + (r.at + mid(r.words.map((w) => w.dy || 0)) + tall * 0.3) / p.per, faint = [];
          for (const w of r.words.filter((x) => x.text && !x.mark)) {
            if (known) w.text = w.text.replace(/[א-ת]+(?!["'״׳])/g, (x) => lookAlike(x, known));
            if (w.sure < FAINT && /[\p{L}\d]/u.test(w.text)) faint.push(w.text);
            // A word ends where its box does, however close the next one is.
            const room = Math.min(tall * 0.22, (w.to - w.x) * 0.2);
            for (const x of bitsOf({ ...w, x: w.x + room, to: w.to - room })) items.push({ str: x.text, x: edge(x.x), y, w: (x.to - x.x) / p.per, size, lit: w.lit });
          }
          about.set(y, { head: r.words.filter((x) => x.mark).sort((a, b) => b.x - a.x).map((x) => x.text + " ").join(""), sub: r.words.some((x) => x.sub), faint });
        }
        const col = cuts.length ? { x: n < cuts.length ? edge(cuts[n]) : p.left, to: n ? edge(cuts[n - 1]) : p.side ? p.side.to : Infinity } : p.side, lines = inOrder(items);
        for (const [y, { head }] of about) if (head && !lines.some((l) => l.y === y)) lines.push({ text: "", marks: [], pics: [], y, size });
        for (const l of lines.sort((a, b) => a.y - b.y)) {
          const { head, sub, faint } = about.get(l.y);
          out.push({ ...l, text: (head + l.text).trim(), marks: l.marks.map((m) => ({ ...m, from: m.from + head.length, to: m.to + head.length })), page: p.page, ...(sub ? { sub } : {}), ...(col ? { col } : {}), ...(faint.length ? { faint } : {}) });
        }
      }
    }
    return withoutTops(out);
  }
  // What stands at the top or the bottom of page after page isn't a question's. It's never read twice the same, so near is enough.
  function withoutTops(lines) {
    const pages = [];
    for (const l of lines) { const p = pages[pages.length - 1]; if (p && p[0].page === l.page && p[0].col === l.col) p.push(l); else pages.push([l]); }
    if (pages.length < 3) return lines;
    // Two letters at a time, and how many of them two lines share.
    const pairs = (l) => { const w = l.text.replace(/[^\p{L}\d]/gu, ""), out = new Map(); for (let i = 1; i < w.length; i++) out.set(w.slice(i - 1, i + 1), (out.get(w.slice(i - 1, i + 1)) || 0) + 1); return out; };
    const total = (m) => [...m.values()].reduce((a, b) => a + b, 0), isNear = (a, b) => { let n = 0; for (const [k, v] of a) n += Math.min(v, b.get(k) || 0); return n * 2 > (total(a) + total(b)) * 0.65; };
    const ends = pages.map((p) => [p.slice(0, 3), p.slice(-4)].map((some) => some.map((l) => [l, pairs(l)]))), off = new Set();
    ends.forEach((mine, i) => mine.forEach((some, side) => {
      for (const [l, a] of some) if (a.size > 3 && ends.filter((o, k) => k !== i && o[side].some(([, b]) => isNear(a, b))).length >= Math.max(1, (pages.length - 1) / 3)) off.add(l);
    }));
    return lines.filter((l) => !off.has(l) || MARKED.test(l.text));
  }
  const MARKED = /^\s*(?:\d{1,3}|[א-י])\.\s/;

  const api = { linesOf: scanned, alike: lookAlike };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.scanLines = api; }
  if (typeof module !== "undefined") module.exports = api;
})();
