// Turns the lines of exam files into questions, with no AI, nothing drawn and
// nothing saved: on window.TaskCenter.examRead (and module.exports in Node).
// docx.js and pdfread.js give the lines; making.js has the pages.
//
//   linesOf(items, width)     the lines of a PDF page, in reading order, from the pieces of text a PDF has
//   readExam({ name, lines, thin })   what one file is: { kind, qs, key, year, moed, sem, says, ... }
//   splitExams(file)          a file that names several exams, as one file for each; any other file as it is
//   pairPast(sittings, past)  which of a course's past exams is which sitting, by their dates: [[sitting, past exam]]
//   examDates(name, year), sameDate(a, b)   when an exam was, by its name, and whether two were at the same time
//   pairUp(files)             the exams: files that are the same exam go together, each with its role
//   putTogether(exam, files)  an exam's questions, their answers apart, and why some are unsure
//   topicsIn(lines), topicsFrom(text)   a list of topics from a syllabus, or as Claude wrote it
//   sortBy(topics, questions) the topic of each question whose words fit one; the others get none
//   joinSame(questions)       questions with the same words get the same repeat group
//
// It never works out an answer. One is copied only from a key, from a copy with the answers marked, or from a line that
// says so in the exam, and when it can't be told which option is meant, the question is unsure and gets none.
(function () {
  const { tells } = typeof module !== "undefined" && module.exports ? require("./bank.js") : window.TaskCenter.bank;
  const LETTER = "[א-י]|[A-Ja-j]", HEB = "אבגדהוזחטי";
  const letterAt = (c) => (HEB.includes(c) ? HEB.indexOf(c) : c.toLowerCase().charCodeAt(0) - 97);
  const isHebrew = (s) => /[א-ת]/.test(s);
  // Marks of direction and the like, which nobody sees and which would keep the same words from being the same.
  const asRead = (s) => s.normalize("NFC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g, "").replace(/[\u00a0\u2000-\u200a]/g, " ")
    // Word's arrow is a letter in a font of signs, and comes out as this one.
    .replace(/(^|[A-Za-zא-ת)] ?)à(?= ?[A-Zא-ת(]| [a-z])/g, "$1→");
  const oneLine = (s) => s.replace(/\s+/g, " ").trim();
  const bareWords = (s) => oneLine(asRead(s).toLowerCase().replace(/[\u0591-\u05c7]/g, "").replace(/[^\p{L}\p{N}]+/gu, " "));

  // ---- The lines of a PDF page ----
  // An item: { str, x, y, w, size, lit, bold }, y from the top. A line in Hebrew runs from the right, and what's in English or in
  // numbers inside it from the left, so a PDF's pieces are put back in the order they're read.
  const signsIn = (s, of) => (s.match(of) || []).length, FLIP = { "(": ")", ")": "(", "[": "]", "]": "[" };
  const isMostlyHebrew = (s) => isHebrew(s) && signsIn(s, /[א-ת]/g) * 2 >= signsIn(s, /[A-Za-z]/g), isNeutral = (i) => !/[\p{L}\p{N}]/u.test(i.str);
  const isDigits = (i) => /^[\d.,:/%-]*\d[\d.,:/%-]*$/.test(i.str.trim()), gapOf = (a, b) => b.x - (a.x + a.w);
  const isBracket = (i) => /^\s*[()[\]]/.test(i.str), opens = (i) => /^\s*[([]/.test(i.str);
  // Pieces with no Hebrew among them, given from the left, as runs from the right: { its, ltr }, `ltr` for one read from the left.
  function piecesOf(its, first, many) {
    const run = [...its], right = [], left = [], one = (i) => ({ its: [i], ltr: false });
    // A number or a letter and its dot, at the line's right edge, is the line's own number.
    if (first) {
      let n = run.length;
      while (n && /^\s*[\dA-Za-z]{1,3}\s*$/.test(run[n - 1].str) && (n === run.length || gapOf(run[n - 1], run[n]) < run[n].size * 0.2)) n--;
      const dot = run[n - 1], before = run[n - 2], mark = run.slice(n).map((i) => i.str.trim()).join("");
      if (n < run.length && dot && /^\s*[.)]\s*$/.test(dot.str) && /^(?:\d{1,3}|[A-Za-z])$/.test(mark) && !(before && /\d$/.test(before.str) && gapOf(before, dot) < dot.size * 0.12)) { right.push({ its: run.splice(n), ltr: true }, one(dot)); run.pop(); }
    }
    // Numbers in brackets that begin the parts of an answer, "(1) dorsal, (2) ventral", stand between the parts and not in them.
    if (many) for (let k = run.length - 3; k >= 0; k--) {
      if (!/^\s*\($/.test(run[k].str) || !/^\d$/.test(run[k + 1].str.trim()) || !/^\)\s*$/.test(run[k + 2].str)) continue;
      return [...right, ...piecesOf(run.slice(k + 3), false, false), one(run[k + 2]), { its: [run[k + 1]], ltr: true }, one(run[k]), ...piecesOf(run.slice(0, k), false, true)];
    }
    // Signs at the ends aren't part of the English. A bracket is, when its pair is somewhere in the middle.
    const pairOf = (at) => { let deep = 0; const step = opens(run[at]) ? 1 : -1; for (let k = at; k >= 0 && k < run.length; k += step) if (isBracket(run[k])) { deep += opens(run[k]) ? step : -step; if (!deep) return k; } return -1; };
    for (;;) {
      const last = run.length - 1;
      if (last < 0) break;
      if (isNeutral(run[last]) && !isBracket(run[last])) right.push(one(run.pop()));
      else if (isNeutral(run[0]) && !isBracket(run[0])) left.unshift(one(run.shift()));
      else if (isBracket(run[last]) && pairOf(last) <= 0) right.push(one(run.pop()));
      else if (isBracket(run[0]) && (pairOf(0) < 0 || pairOf(0) === last)) left.unshift(one(run.shift()));
      else break;
    }
    // Numbers with room between them stand in the line's own direction, as in "1 - 2".
    const parts = [];
    if (run.every((i) => isNeutral(i) || isDigits(i))) for (const i of run) { const last = parts[parts.length - 1], was = last && last[last.length - 1]; if (was && gapOf(was, i) < i.size * 0.12) last.push(i); else parts.push([i]); }
    else if (run.length) parts.push(run);
    return [...right, ...parts.reverse().map((x) => ({ its: x, ltr: x.length > 1 || !isNeutral(x[0]) })), ...left];
  }
  function groupsOf(row, page) {
    const its = row.its.sort((a, b) => a.x - b.x), words = its.map((i) => i.str).join(" ");
    let rtl = isMostlyHebrew(words) || (page && isHebrew(words)), runs = [];
    if (!rtl && !(page && !isHebrew(words))) return { rtl, runs: its.map((i) => ({ its: [i], ltr: true })) };
    const many = signsIn(its.map((i) => i.str).join("").replace(/\s/g, ""), /\(\d\)/g) > 1;
    let near = [];
    const flush = (first) => { if (near.length) runs.push(...piecesOf(near, first, many)); near = []; };
    for (const i of [...its].reverse()) if (isHebrew(i.str)) { flush(!runs.length); runs.push({ its: [i], ltr: false }); } else near.unshift(i);
    flush(!runs.length);
    // With no Hebrew in it, it's a line of a Hebrew page when its number is on the right, or its end on the left.
    if (!rtl) rtl = (!runs[0].ltr || (runs.length > 1 && /^\d{1,3}$|^[A-Za-z]$/.test(runs[0].its.map((i) => i.str.trim()).join("")) && !runs[1].ltr)) && !isNeutral(its[0]);
    if (!rtl && isNeutral(its[0]) && !isNeutral(its[its.length - 1]) && /^[\s.?!:]+$/.test(its[0].str)) rtl = true;
    return rtl ? { rtl, runs } : { rtl, runs: its.map((i) => ({ its: [i], ltr: true })) };
  }
  // A page in two columns, when a gap down its middle has a question and its first option on both sides. What runs across the
  // gap, such as a title, stands between what's above it and below it. Each column's lines say where it is.
  function linesOf(items) {
    const its = items.filter((x) => x.str.trim()), page = isMostlyHebrew(its.map((i) => i.str).join(" ")), whole = () => linesFrom(its, page);
    if (its.length < 12) return whole();
    const from = Math.min(...its.map((i) => i.x)), to = Math.max(...its.map((i) => i.x + i.w)), size = its.map((i) => i.size).sort((a, b) => a - b)[its.length >> 1], over = (x) => its.filter((i) => i.x < x && i.x + i.w > x);
    let gap = null, now = null;
    for (let x = from + (to - from) * 0.3; x < from + (to - from) * 0.7; x += 2) {
      if (over(x).length > Math.max(1, its.length * 0.04)) { now = null; continue; }
      now = now ? [now[0], x] : [x, x];
      if (!gap || now[1] - now[0] > gap[1] - gap[0]) gap = now;
    }
    if (!gap || gap[1] - gap[0] < size * 0.8) return whole();
    const mid = (gap[0] + gap[1]) / 2, across = over(mid).sort((a, b) => a.y - b.y), rest = its.filter((i) => !across.includes(i)), sides = [{ x: 0, to: mid }, { x: mid, to: Infinity }];
    const linesIn = (some, col) => linesFrom(some.filter((i) => i.x >= col.x && i.x < col.to), page).map((l) => ({ ...l, col }));
    const numberOf = (l) => Number((WORD_HEAD.exec(l.text) || HEAD.exec(l.text) || [0, 0])[1]), isFirst = (l) => { const m = OPTION.exec(l.text), d = DIGIT_OPTION.exec(l.text); return m ? letterAt(m[1]) === 0 : !!d && d[1] === "1"; };
    const heads = sides.map((col) => { const ls = linesIn(rest, col); return ls.some((l, k) => k && isFirst(l)) ? ls.map(numberOf).filter(Boolean) : []; });
    if (heads.some((ns) => !ns.length)) return whole();
    // The numbers say which column is first, and where they start over, the language does.
    const [a, b] = heads.map((ns) => Math.max(...ns));
    if (a === b ? page : a > b) sides.reverse();
    const out = [];
    let top = -Infinity;
    for (const y of [...new Set(across.map((i) => i.y)), Infinity]) {
      const near = (i) => across.some((a) => Math.abs(a.y - i.y) < 2);
      for (const col of sides) out.push(...linesIn(rest.filter((i) => i.y > top && i.y < y && !near(i)), col));
      if (y < Infinity) out.push(...linesFrom(its.filter((i) => Math.abs(i.y - y) < 2), page));
      top = y;
    }
    return out;
  }
  function linesFrom(items, page) {
    const rows = [];
    for (const i of [...items].sort((a, b) => a.y - b.y)) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(row.y - i.y) < Math.max(2, Math.min(row.size, i.size) * 0.45)) { row.its.push(i); row.size = Math.max(row.size, i.size); } else rows.push({ y: i.y, size: i.size, its: [i] });
    }
    const lines = rows.map((row) => {
      const { runs } = groupsOf(row, page), line = { text: "", marks: [], pics: [], y: row.y, size: row.size, flips: [] };
      let was = null;
      for (const run of runs) {
        const x = Math.min(...run.its.map((i) => i.x)), to = Math.max(...run.its.map((i) => i.x + i.w));
        run.its.forEach((i, k) => {
          const last = k ? run.its[k - 1] : was && was.last, gap = k ? gapOf(last, i) : was ? Math.max(x - was.to, was.x - to) : 0;
          if (last) line.text += gap > row.size * 1.2 ? "   " : gap > row.size * 0.12 || /\s$/.test(last.str) || /^\s/.test(i.str) ? " " : "";
          const from = line.text.length;
          // Signs alone come as they look from the left, so in a line from the right they're turned.
          line.text += run.ltr || isHebrew(i.str) || /[<>]/.test(i.str) ? i.str.trim() : [...i.str.trim()].reverse().join("");
          if (!run.ltr) line.flips.push([from, line.text.length]);
          for (const as of ["lit", "bold"]) if (i[as]) line.marks.push({ from, to: line.text.length, as });
        });
        was = { x, to, last: run.its[run.its.length - 1] };
      }
      return line;
    });
    // Most PDFs keep a bracket in Hebrew as it looks, which is the other one of its pair. The page's own brackets say if this one does.
    const seen = lines.map((l) => l.flips.map(([a, b]) => l.text.slice(a, b)).join("").replace(/[^()]/g, "")).join(""), isTurned = signsIn(seen, /\)\(/g) > signsIn(seen, /\(\)/g);
    return lines.map(({ flips, ...l }) => {
      if (isTurned) for (const [a, b] of flips) l.text = l.text.slice(0, a) + l.text.slice(a, b).replace(/[()[\]]/g, (c) => FLIP[c]) + l.text.slice(b);
      return l;
    });
  }
  // Some PDFs keep Hebrew back to front. A final letter only ends a word, so they show it.
  const isBackward = (lines) => {
    const words = lines.flatMap((l) => l.text.split(/[^א-ת]+/)).filter((w) => w.length > 1), begins = words.filter((w) => /^[ךםןףץ]/.test(w)).length;
    return begins > 3 && begins > words.filter((w) => /[ךםןףץ]$/.test(w)).length;
  };
  const forward = (l) => (isHebrew(l.text) ? { ...l, text: [...l.text].reverse().map((c) => FLIP[c] || c).join("").replace(/[A-Za-z0-9][A-Za-z0-9 .,:%'-]*[A-Za-z0-9]/g, (s) => [...s].reverse().join("")), marks: l.marks.map((m) => ({ ...m, from: l.text.length - m.to, to: l.text.length - m.from })) } : l);

  // ---- Splitting into questions ----
  const WORD_HEAD = /^\s*(?:שאלה|question)\s*(?:מספר|מס['׳]?|number|no\.?|#)?\s*(\d{1,3})(?!\d)\s*[.):\-–]?\s*(.*)$/i;
  const HEAD = /^\s*(?:(?:שאלה|question)\s*)?\(?(\d{1,3})\s*[.):](?!\d)\s*(.*)$/i, HEAD_BACK = /^\s*[.)]\s*(\d{1,3})(?![\d.])\s+(.*)$/;
  const OPTION = new RegExp(`^\\s*[([]?(${LETTER})['׳]?\\s*[.)\\]:]\\s*(.*)$`), OPTION_BACK = new RegExp(`^\\s*[.)]\\s*(${LETTER})['׳]?\\s+(.*)$`), DIGIT_OPTION = /^\s*\(?(\d)\s*[.):]\s*(.*)$/;
  const ANSWER = new RegExp(`^\\s*(?:ה?תשובה(?:\\s+ה?נכונה)?(?:\\s+היא)?|(?:the\\s+)?(?:correct\\s+)?answer(?:\\s+is)?)\\s*[:\\-–]?\\s*[("]?(${LETTER}|[1-9])['׳]?[)".]*\\s*$`, "i"), SAID_MORE = new RegExp(`^\\s*(?:ה?תשובה(?:\\s+ה?נכונה)?|(?:the\\s+)?(?:correct\\s+)?answer)\\s*:\\s*(${LETTER}|[1-9])['׳]?\\s*(?:[(–-]|[.,;)]\\s).{3,}$`, "i"), WHY = /^\s*(?:ה?הסבר|נימוק|explanation|rationale)\s*[:\-–]/i;
  // A number with no dot after it, or with a slip of the hand there. It's a question only where that one is due.
  const HEAD_BARE = /^\s*(\d{1,3})(?:\s+(?=\D{3})|[א-ת]\s*[.)]\s*)(.{8,})$/;
  // "In the next three questions": the options that follow are for all of them.
  const NEXT = /(?:(שתי|שלוש|ארבע|חמש|two|three|four|five|next|following|\d)\s+)?ה?שאלות\s+הבאות|(?:the\s+)?(?:next|following)\s+(?:(two|three|four|five|\d)\s+)?questions/i, HOW_MANY = { "שתי": 2, "שלוש": 3, "ארבע": 4, "חמש": 5, two: 2, three: 3, four: 4, five: 5 };
  const SHARED = /(?:שאלות|questions)\s*(\d{1,3})\s*(?:-|–|עד|to|and|ו-?)\s*(\d{1,3})/i, PART = /^\s*(?:חלק|פרק|part|section)\s+\S{1,12}\s*[:.\-–]?\s*\S{0,30}$/i;
  // What stands alone on many pages: a page's number, the course's name.
  function withoutEdges(lines) {
    const seen = {}, same = (l) => l.text.replace(/\d+/g, "#").trim();
    for (const l of lines) if (l.page) (seen[same(l)] = seen[same(l)] || new Set()).add(l.page);
    return lines.filter((l) => !(l.page && (((seen[same(l)] || new Set()).size > 2 && !OPTION.test(l.text) && !HEAD.test(l.text) && !SHARED.test(l.text) && !NEXT.test(l.text)) || /^\s*(?:(?:עמוד|page)\s*)?[-–]?\s*\d{1,3}\s*[-–]?(?:\s*(?:מתוך|of|\/)\s*\d{1,3})?\s*$/i.test(l.text))));
  }
  // The rest of a line whose options stand side by side: at each next letter after a wide gap it's cut.
  function cutLine(text, from, marks) {
    const out = [];
    let n = from, rest = 0;
    for (;;) {
      const next = isHebrew(text) && !/[A-Ja-j]\s*[.)]/.test(text) ? HEB[n + 1] : `[${"ABCDEFGHIJ"[n + 1] || "~"}${"abcdefghij"[n + 1] || "~"}${HEB[n + 1] || "~"}]`;
      const m = new RegExp(`(?:\\s{2,}|\\t)\\s*[([]?${next}['׳]?\\s*[.)\\]:]\\s*`).exec(text.slice(rest));
      const end = m ? rest + m.index : text.length;
      out.push({ from: rest, to: end, marks: marks.filter((x) => x.from < end && x.to > rest) });
      if (!m) return out;
      rest = end + m[0].length;
      n++;
    }
  }
  // A remark someone added after a star, such as "*every answer was accepted". It isn't part of the question.
  const REMARK = /\s*(?:^|\s)\*{1,3}(?=[\p{L}])([^*]{6,})$/u, ALL_RIGHT = /התקבלו כל התשובות|כל התשובות התקבלו|all (?:the )?answers (?:were |are )?(?:accepted|correct)/i;
  function takeRemarks(q) {
    const cut = (s) => { const m = REMARK.exec(s); if (!m || !m.index) return s; if (ALL_RIGHT.test(m[1])) q.all = true; return s.slice(0, m.index).trim(); };
    q.t = cut(q.t);
    for (const o of q.o) o.text = cut(o.text);
  }
  // How much of these words has each look.
  function looksOf(text, from, to, marks) {
    const size = text.slice(from, to).replace(/\s/g, "").length || 1, by = {};
    for (const m of marks) {
      const a = Math.max(from, m.from), b = Math.min(to, m.to);
      if (b > a) by[m.as] = (by[m.as] || 0) + text.slice(a, b).replace(/\s/g, "").length / size;
    }
    return by;
  }
  // In a file that explains its answers in another color, what was added after an option's own words isn't part of it.
  function withoutNotes(lines) {
    const inColor = (l) => looksOf(l.text, 0, l.text.length, l.marks).color || 0, said = lines.filter((l) => ANSWER.test(l.text));
    if (said.length < 3 || said.some((l) => inColor(l) < 0.7)) return lines;
    return lines.map((l) => {
      const colored = l.marks.filter((m) => m.as === "color").sort((x, y) => y.to - x.to);
      if (!colored.length || inColor(l) > 0.9) return l;
      let end = l.text.trimEnd().length;
      for (const m of colored) if (!/[\p{L}\p{N}]/u.test(l.text.slice(m.to, end))) end = Math.min(end, m.from);
      return end < l.text.trimEnd().length && l.text.slice(0, end).trim().length > 3 ? { ...l, text: l.text.slice(0, end).trimEnd(), marks: l.marks.filter((m) => m.to <= end) } : l;
    });
  }
  // A key at the end, under a line that says so, isn't part of the last question.
  const KEY_HEAD = /^\s*(?:מפתח\s+)?(?:ה?תשובות|ה?פתרונות|answers?|answer\s+key|key|solutions?)(?![\p{L}]).{0,80}$/iu;
  function cutKey(lines) {
    for (let i = lines.length - 1; i > lines.length / 3; i--) if (KEY_HEAD.test(lines[i].text) && !OPTION.test(lines[i].text) && keyIn(lines.slice(i + 1))) return [lines.slice(0, i), lines.slice(i)];
    return [lines, []];
  }
  // `most` is how many options a question has where they're numbered like the questions, so "2." can be told from question 2.
  function splitUp(all) {
    const [lines, ending] = cutKey(withoutNotes(withoutEdges(all))), byWord = lines.filter((l) => WORD_HEAD.test(l.text)).length > 2;
    const tryOut = (begin, most, skip = 0) => {
      const qs = [], shared = [];
      let q = null, want = begin, early = null, tail = [], after = false;
      const headOf = (l) => { const m = byWord ? WORD_HEAD.exec(l.text) : l.sub ? null : HEAD.exec(l.text) || HEAD_BACK.exec(l.text); return m && { n: Number(m[1]), rest: m[2], at: l.text.length - m[2].length }; };
      const bareHead = (l) => { const m = byWord || l.sub ? null : HEAD_BARE.exec(l.text); return m && Number(m[1]) === want ? { n: want, rest: m[2], at: l.text.length - m[2].length } : null; };
      const optionOf = (l) => { const m = OPTION.exec(l.text) || OPTION_BACK.exec(l.text), d = !m && DIGIT_OPTION.exec(l.text); return m || d ? { n: m ? letterAt(m[1]) : Number(d[1]) - 1, at: l.text.length - (m || d)[2].length, digit: !m } : null; };
      const addOption = (to, l, at, first) => {
        for (const [k, c] of cutLine(l.text.slice(at), first, l.marks.map((m) => ({ ...m, from: m.from - at, to: m.to - at }))).entries()) {
          const words = l.text.slice(at).slice(c.from, c.to);
          to.o.push({ text: oneLine(words), looks: looksOf(l.text.slice(at), c.from, c.to, c.marks) });
          if (k && !words.trim()) to.odd = true;
        }
      };
      for (const l of lines.slice(skip)) {
        const opts = q ? q.o.length : 0, op = optionOf(l), list = early ? early.o : q && !after ? q.o : null;
        // A number is this question's next option when it's the next of those, and not the next question.
        const isNumbered = op && op.digit && list && op.n === list.length && (l.sub || byWord || op.n + 1 !== want || op.n < most) && (l.sub || byWord || op.n > 0 || !list.length) && (l.sub || byWord || list.length < (most || 9));
        const h = isNumbered ? null : headOf(l) || (!op && (opts > 1 || (!q && want === begin)) ? bareHead(l) : null);
        if (h && !q && h.n !== want) { tail.push(l); continue; }
        // A number in the middle of a question isn't the next question, unless it's the next number, or this one is whole and one was lost.
        if (h && (h.n === want || (q && opts > 1 && h.n > want && h.n <= want + 3))) {
          if (q) qs.push(q);
          q = { n: h.n, t: "", o: [], lines: [], pics: [...l.pics], lost: !!l.lost };
          early = null;
          after = false;
          want = h.n + 1;
          q.lines.push(l);
          const [stem, ...side] = cutLine(h.rest, -1, []);
          q.t = h.rest.slice(stem.from, stem.to);
          if (side.length > 1) addOption(q, l, h.at + side[0].from, 0);
          continue;
        }
        if (!q) { tail.push(l); continue; }
        // Numbers from 1 again, once there are questions: the key at the end, or something that isn't questions.
        if (h && h.n === 1 && qs.length > 1 && opts > 1) { q.end = true; qs.push(q); q = null; tail = [l]; want = Infinity; continue; }
        const range = SHARED.exec(l.text), next = !range && !op && NEXT.exec(l.text);
        if ((range || next) && (opts > 1 || after)) {
          const [from, to] = range ? [Number(range[1]), Number(range[2])].sort((x, y) => x - y) : [want, want + (HOW_MANY[(next[1] || next[2] || "").toLowerCase()] || Number(next[1] || next[2]) || 20) - 1];
          shared.push(early = { from, to, first: l.text, text: [], o: [], open: !range });
          continue;
        }
        if (early) { if (op && op.n === early.o.length) addOption(early, l, op.at, op.n); else early.text.push(l.text); continue; }
        const said = ANSWER.exec(l.text) || SAID_MORE.exec(l.text);
        if (said) { q.said = /\d/.test(said[1]) ? Number(said[1]) - 1 : letterAt(said[1]); after = true; continue; }
        if (after || (opts > 1 && WHY.test(l.text))) { after = true; continue; }
        q.lines.push(l);
        q.pics.push(...l.pics);
        if (l.lost) q.lost = true;
        const n = op && (!op.digit || isNumbered) ? op.n : -1;
        if (n === opts) addOption(q, l, op.at, n);
        else if (n === 0 && opts > 1) { q.odd = true; q.o[opts - 1].text = oneLine(q.o[opts - 1].text + " " + l.text); }
        else if (!opts) q.t += " " + l.text;
        else if (PART.test(l.text)) q.lines.pop();
        else q.o[opts - 1].text = oneLine(q.o[opts - 1].text + " " + l.text);
      }
      if (q) qs.push(q);
      let run = null;
      for (const x of qs) {
        const s = shared.find((y) => x.n >= y.from && x.n <= y.to);
        x.lead = "";
        // Options given once for some questions. Where nobody said how many, they're for the ones that have none of their own.
        if (s && s.o.length > 1 && !x.o.length && !(s.open && run === "own")) {
          x.o = s.o.map((o) => ({ ...o, looks: {} }));
          x.inList = true;
        }
        run = !s ? null : x.inList ? "list" : "own";
        if (s && (x.inList || !s.o.length)) x.lead = oneLine(s.text.join(" ")) || oneLine(s.first);
        x.t = oneLine(x.t);
        takeRemarks(x);
      }
      for (const s of shared) takeLetters(qs.filter((x) => x.inList && x.n >= s.from && x.n <= s.to));
      return { qs, tail: [...tail, ...ending] };
    };
    // Where the numbers start, and how many options they have, is what makes most of the questions whole.
    const wholeCount = ({ qs }) => { const n = mostCommon(qs.map((x) => x.o.length).filter((k) => k > 1)); return qs.filter((x) => n && x.o.length === n && x.o.every((o) => o.text)).length - qs.filter((x) => x.o.length < 2).length * 0.5; };
    const heads = lines.map((l, i) => { const m = byWord ? WORD_HEAD.exec(l.text) : HEAD.exec(l.text) || HEAD_BACK.exec(l.text) || HEAD_BARE.exec(l.text); return m && { n: Number(m[1]), i }; }).filter(Boolean);
    let got = tryOut(1, 0);
    if (!got.qs.length) return heads.length ? tryOut(Math.min(...heads.map((h) => h.n)), 0) : got;
    let best = wholeCount(got);
    if (best >= got.qs.length * 0.9) return got;
    for (const { i } of [{ i: 0 }, ...heads.filter((h) => h.n === 1).slice(1, 8)]) for (const most of [0, 4, 5, 3, 6]) {
      const other = tryOut(1, most, i), n = wholeCount(other);
      if (n > best + 0.5) [got, best] = [other, n];
    }
    return got;
  }
  // Where some questions share a list of options and each ends in a letter alone, the letters are the answers someone wrote. They
  // aren't part of the words, and with only some of them there it could be.
  function takeLetters(qs) {
    const ends = qs.map((q) => new RegExp(`\\s(${LETTER})['׳]?\\s*$`).exec(q.t)).map((m, i) => (m && letterAt(m[1]) < qs[i].o.length ? m : null));
    if (qs.length < 2 || ends.includes(null)) return;
    qs.forEach((q, i) => { q.t = q.t.slice(0, ends[i].index).trim(); q.o[letterAt(ends[i][1])].looks = { lit: 1 }; });
  }

  // ---- Answer keys ----
  const ONE = `(?:${LETTER})['׳]?`, KEYED = new RegExp(`(\\d{1,3})\\s*[.):\\-–=]?\\s*\\(?(${ONE}(?:\\s*(?:,|/|או|or)\\s*${ONE})*)\\)?(?![\\p{L}\\p{N}"״])`, "gu");
  // The table a university's scanner prints, "correct answers in version A": a row has the question's number in each version, its
  // weight, the right options as numbers, and its number again. A row that isn't used has no option, and shows how many versions there are.
  function printedKey(lines) {
    if (!lines.some((l) => /תשובות\s+נכונות|correct\s+answers/i.test(l.text))) return null;
    const rows = lines.map((l) => l.text.trim().split(/[\s|]+/)).filter((c) => c.length > 4 && c.every((x) => /^\d+(?:\.\d+)?$/.test(x)) && c[0] === c[c.length - 1]).map((c) => c.map(Number));
    if (rows.length < 3) return null;
    const firstOther = (c) => c.findIndex((x) => x !== c[0]), wide = mostCommon(rows.filter((c) => c[0] > 9).map(firstOther).filter((n) => n > 1)) || Math.min(...rows.map((c) => c.length)) - 2, key = {};
    for (const c of rows) {
      const right = c.slice(wide + 1, -1);
      if (c[wide] && right.length && right.every((x) => x >= 1 && x <= 9)) key[c[0]] = right.map((x) => x - 1);
    }
    return Object.keys(key).length > 2 ? key : null;
  }
  // { <number>: [options] }, from lines like "1. b", "1-b 2-c", or a row of numbers above a row of letters.
  function keyIn(lines) {
    const key = {};
    let nums = null;
    const table = printedKey(lines);
    if (table) return table;
    for (const { text } of lines) {
      const cells = text.trim().split(/[\s|]+/).filter(Boolean);
      if (cells.length > 1 && cells.every((c) => /^\d{1,3}[.)]?$/.test(c))) { nums = cells.map((c) => parseInt(c, 10)); continue; }
      if (nums && cells.length === nums.length && cells.every((c) => new RegExp(`^(?:${ONE}|[-–?])$`).test(c))) { nums.forEach((n, i) => { if (!/[-–?]/.test(cells[i])) key[n] = [letterAt(cells[i][0])]; }); nums = null; continue; }
      nums = null;
      const found = [...text.matchAll(KEYED)], rest = text.replace(KEYED, "").replace(/תשובה|שאלה|answer|question|[\s\d.,:;|()\-–]/gi, "");
      if (found.length && rest.length <= found.length * 3) for (const m of found) key[Number(m[1])] = [...m[2].matchAll(new RegExp(LETTER, "g"))].map((x) => letterAt(x[0]));
    }
    return Object.keys(key).length > 2 ? key : null;
  }

  // ---- What a file is ----
  const YEAR = /(?:^|\D)(20[0-4]\d)(?:\s*[-–/]\s*(?:20)?\d\d)?(?!\d)/, HEBREW_YEAR = /תש["״']?פ["״']?([א-ט])|תשפ["״']([א-ט])/;
  const MOED = /(?:מועד|moed|sitting|(?:^|[^a-z])session)(?:[^\S\n]|[_\-])*['"׳]?([אבגabc123])(?![א-תa-z\d])/i, NTH = /\b(first|second|third)[\s_-]+(?:sitting|session|exam|date)/i, SEM = /(?:סמסטר|semester|sem)[\s_\-]*['"׳]?([אבab12])(?![א-תa-z])/i;
  const TURN = { "א": 1, a: 1, 1: 1, first: 1, "ב": 2, b: 2, 2: 2, second: 2, "ג": 3, c: 3, 3: 3, third: 3 };
  // Written down from memory after the exam, so its answers are a student's too.
  const AGAIN = /reconstruct|שחזור|שוחזר/i;
  const STUDENT = /student|סטודנט|לא רשמי|unofficial/i, ANSWERED = /[\s_\-(]*(?:with[\s_-]+)?(?:answers?|answer[\s_-]*key|key|solutions?|solved|marked|highlighted|questions?|פתרון|פתרונות|פתור|תשובות|עם תשובות|מחוון|מסומן|שאלות|שאלון)[\s_)]*/gi;
  const KEY_NAME = /answer[\s_-]*key|(?:^|[\s_(-])key(?![a-z])|answers|solutions?|תשובות|פתרון|פתרונות|מחוון/i, KEY_TOP = /תשובות נכונות|correct answers|answer key/i;
  const saysKey = (name, lines) => KEY_NAME.test(asRead(name).replace(/^.*\//, "")) || KEY_TOP.test(lines.slice(0, 12).map((l) => l.text).join("\n"));
  function dateOf(name, lines) {
    const file = asRead(name).replace(/^.*\//, "").replace(/\.\w+$/, ""), top = lines.slice(0, 12).map((l) => l.text).join("\n"), out = {};
    for (const s of [file, asRead(name), top]) {
      const y = YEAR.exec(s), h = HEBREW_YEAR.exec(s), m = MOED.exec(s) || NTH.exec(s), sem = SEM.exec(s);
      if (!out.year && (y || h)) out.year = y ? y[1] : String(2020 + HEB.indexOf(h[1] || h[2]) + 1);
      if (!out.moed && m) out.moed = TURN[m[1].toLowerCase()];
      if (!out.sem && sem) out.sem = TURN[sem[1].toLowerCase()];
    }
    return { ...out, stem: oneLine(file.replace(ANSWERED, " ").replace(/[_-]+/g, " ")) || file };
  }
  const mostCommon = (list) => { const by = {}; for (const n of list) by[n] = (by[n] || 0) + 1; return Number(Object.keys(by).sort((a, b) => by[b] - by[a] || b - a)[0] || 0); };
  // Which look marks the answers here: highlighting, or another one that nearly every question has on just one option.
  function markedBy(qs) {
    const litOf = (q, as) => q.o.map((o, n) => ((o.looks[as] || 0) >= 0.5 ? n : -1)).filter((n) => n >= 0), whole = qs.filter((q) => q.o.length > 1);
    if (whole.some((q) => litOf(q, "lit").length)) return { as: "lit", picked: litOf };
    const as = ["color", "bold", "under"].find((x) => whole.length > 2 && whole.filter((q) => litOf(q, x).length === 1).length >= whole.length * 0.6);
    return as ? { as, picked: litOf } : null;
  }
  // `thin`: a page of it has a picture and hardly any words, as a scan does. `date`: when the file itself doesn't say (splitExams).
  function readExam({ name, lines: given, thin = false, date }) {
    const clean = given.map((l) => ({ ...l, text: asRead(l.text) })), back = isBackward(clean), lines = back ? clean.map(forward) : clean;
    const { qs, tail } = splitUp(lines), whole = qs.filter((q) => q.o.length > 1), names = date || dateOf(name, lines), top = lines.slice(0, 12).map((l) => l.text).join("\n"), student = STUDENT.test(name) || AGAIN.test(name + "\n" + top);
    const base = { name, back, student, saysKey: saysKey(name, lines), ...names };
    const alone = keyIn(lines);
    // A key's own lines can look like questions, but they have no options.
    if (alone && whole.length < 2) return { ...base, kind: "key", key: alone, qs: [], lines };
    if (!qs.length || (thin && whole.length < 2)) return { ...base, kind: thin ? "scan" : "none", qs: [], lines };
    const look = markedBy(qs), key = keyIn(tail), said = qs.some((q) => q.said != null || q.all);
    if (look) for (const q of qs) q.lit = look.picked(q, look.as);
    const says = /(?:^|\D)(\d{1,3})\s*(?:שאלות|questions)/i.exec(lines.slice(0, 40).map((l) => l.text).join("\n"));
    return { ...base, kind: look ? "marked" : key || said ? "both" : "questions", key: key || null, qs, says: says ? Number(says[1]) : 0, lines };
  }

  // ---- A file with several exams ----
  // It starts its numbers from 1 again, and above each 1 there's a line with that exam's date. A part with no date above it is
  // `loose`: nobody knows which exam it's from. A key at the end stays with the exam its date names.
  function splitExams(file) {
    const { lines, name } = file, firsts = lines.map((l, i) => (Number((WORD_HEAD.exec(l.text) || HEAD.exec(l.text) || [])[1]) === 1 ? i : -1)).filter((i) => i >= 0);
    if (firsts.length < 2) return [file];
    const cuts = [], own = dateOf(name, []), idOf = (d) => [d.year, d.moed, d.sem].map((x) => x || 0).join("-");
    for (const i of firsts) {
      let from = i;
      while (from > 0 && i - from < 8 && !OPTION.test(lines[from - 1].text) && !HEAD.test(lines[from - 1].text)) from--;
      const above = lines.slice(from, i), at = above.findIndex((l) => l.text.length <= 90 && (YEAR.test(l.text) || HEBREW_YEAR.test(l.text)));
      const { stem, ...date } = dateOf("", at < 0 ? [] : above.slice(at));
      if (at >= 0) cuts.push({ at: from + at, date, id: idOf(date) });
      else if (cuts.length || !own.year) cuts.push({ at: i, date: {}, id: "" });
    }
    const dated = new Set(cuts.map((c) => c.id).filter(Boolean));
    if (dated.size < 2) return [file];
    const parts = [];
    for (const [n, c] of cuts.entries()) {
      const last = parts[parts.length - 1], sub = lines.slice(n ? c.at : 0, (cuts[n + 1] || { at: lines.length }).at);
      if (last && c.id === last.id) { last.lines.push(...sub); continue; }
      parts.push({ ...c, lines: sub });
    }
    return parts.map((p) => ({ ...readExam({ name, lines: p.lines, date: { ...p.date, stem: own.stem } }), back: file.back, ...(p.id ? {} : { loose: true }) })).filter((f) => f.qs.length || f.key);
  }
  // When an exam was, by its name: { moed, sem, years }. A course's page may say 2025 where a bank says 2024-25, so either year of a pair fits.
  function examDates(name, year) {
    const s = asRead(name), { moed, sem } = dateOf(s, []), h = HEBREW_YEAR.exec(s), y = /(20[0-4]\d)(?:\s*[-–/]\s*(?:20)?(\d\d)(?!\d))?/.exec(s + " " + (year || "")), end = h && 2020 + HEB.indexOf(h[1] || h[2]) + 1;
    return { moed, sem, years: end ? [end - 1, end] : y ? [Number(y[1]), ...(y[2] ? [2000 + Number(y[2])] : [])] : [] };
  }
  const sameDate = (a, b) => !!a.moed && a.moed === b.moed && !(a.sem && b.sem && a.sem !== b.sem) && a.years.some((y) => b.years.includes(y));
  // Only a pair with no other candidate counts.
  function pairPast(sittings, past) {
    const here = sittings.map((x) => [x, examDates(x.name, x.year)]), there = past.map((p) => [p, examDates(p.title, p.year)]);
    return here.flatMap(([x, d]) => { const own = there.filter(([, e]) => sameDate(d, e)); return own.length === 1 && here.filter(([, e]) => sameDate(e, own[0][1])).length === 1 ? [[x, own[0][0]]] : []; });
  }

  // ---- Files that are one exam ----
  // A PDF and a Word file of one exam may order a line's words differently, or differ in a typo.
  const eachWord = (s) => bareWords(s).split(" ").filter(Boolean), inPairs = (s) => { const w = eachWord(s); return [...w, ...w.slice(1).map((x, i) => w[i] + " " + x)]; }, sorted = (s) => eachWord(s).sort().join(" ");
  const closeness = (a, b, of = eachWord) => { const x = of(a), y = of(b), rest = [...y]; let n = 0; for (const w of x) { const at = rest.indexOf(w); if (at >= 0) { rest.splice(at, 1); n++; } } return n / (Math.max(x.length, y.length) || 1); };
  const sameQ = (a, b) => sorted(a.t) === sorted(b.t);
  const findQ = (qs, q) => qs.find((x) => x.n === q.n && sameQ(x, q)) || qs.find((x) => sameQ(x, q)) || qs.find((x) => x.n === q.n && x.o.length === q.o.length && closeness(x.t + " " + x.o.map((o) => o.text).join(" "), q.t + " " + q.o.map((o) => o.text).join(" ")) >= 0.75);
  // Where the options of one copy are in the other: the same words in the same order, or else the one that's closest by far. Where
  // neither tells, an option keeps its place only if all the others kept theirs.
  function spotsOf(from, to) {
    const near = from.map((w) => { const same = to.map((x, i) => (bareWords(x) === bareWords(w) ? i : -1)).filter((i) => i >= 0); if (same.length === 1) return { at: same[0], by: [] }; const by = to.map((x) => closeness(x, w, inPairs)), order = by.map((_, i) => i).sort((a, b) => by[b] - by[a]); return { at: by[order[0]] >= 0.4 && by[order[0]] > (by[order[1]] || 0) + 0.15 ? order[0] : -1, by }; });
    const taken = near.map((x) => x.at), inPlace = from.length === to.length && near.every((x, i) => x.at < 0 || x.at === i) && near.filter((x) => x.at >= 0).length >= from.length / 2;
    return near.map((x, i) => (x.at >= 0 ? (taken.filter((n) => n === x.at).length === 1 ? x.at : -1) : inPlace ? i : -1));
  }
  const alike = (a, b) => {
    const has = new Set(b.qs.map((q) => sorted(q.t)).filter(Boolean));
    return a.qs.length && has.size ? a.qs.filter((q) => has.has(sorted(q.t))).length / Math.min(a.qs.length, b.qs.length) : 0;
  };
  const isNamed = (f) => !!f.year, sameName = (a, b) => (isNamed(a) && isNamed(b) ? a.year === b.year && (a.moed || 0) === (b.moed || 0) && (a.sem || 0) === (b.sem || 0) : !isNamed(a) && !isNamed(b) && bareWords(a.stem) === bareWords(b.stem));
  // Another file of an exam often says less in its name: a key without the semester its exam gives. What only one of them says doesn't count.
  const near = (e, f) => isNamed(e) && e.year === f.year && !["moed", "sem"].some((k) => e[k] && f[k] && e[k] !== f[k]);
  const theExam = (exams, f) => { const same = exams.filter((e) => sameName(e, f)), fits = same.length ? same : exams.filter((e) => near(e, f)); return fits.length === 1 ? fits[0] : null; };
  const ROLES = { questions: "questions", both: "both", marked: "marked", key: "key", scan: "out", none: "out" };
  // Two files are one exam when most of their questions are the same and neither says another date.
  // Exams, newest first: { files: [{ at: its place in the list, role }], year, moed, sem, stem, out }.
  function pairUp(files) {
    const exams = [], putFile = (e, at, role) => e.files.push({ at, role });
    const newExam = (f, at) => { const e = { files: [], year: f.year || "", moed: f.moed || 0, sem: f.sem || 0, stem: f.stem, ...(f.loose ? { mixed: true } : {}) }; exams.push(e); putFile(e, at, f.student && f.kind === "marked" ? "student" : ROLES[f.kind]); return e; };
    const firstFile = (e) => files[e.files[0].at];
    files.forEach((f, at) => {
      if (!f.qs.length) return;
      const twin = exams.find((e) => !["year", "moed", "sem"].some((k) => e[k] && f[k] && e[k] !== f[k]) && alike(f, firstFile(e)) >= 0.7);
      if (!twin) return void newExam(f, at);
      putFile(twin, at, f.student && f.kind === "marked" ? "student" : ROLES[f.kind]);
      for (const k of ["year", "moed", "sem"]) twin[k] = twin[k] || f[k] || (k === "year" ? "" : 0);
      if (twin.year) delete twin.mixed;
    });
    files.forEach((f, at) => {
      if (f.kind !== "key") return;
      const e = theExam(exams, f);
      if (e) putFile(e, at, f.student ? "guesses" : "key");
      else newExam(f, at);
    });
    for (const e of exams) e.out = !e.files.some((x) => files[x.at].qs.length);
    // One that says it's a key, but in a way that isn't read here, still goes with its exam, for Claude to read.
    const found = exams.filter((e) => !e.out);
    files.forEach((f, at) => {
      if (f.qs.length || f.kind === "key") return;
      const e = f.saysKey ? theExam(found, f) : null;
      if (e) putFile(e, at, "key");
      else newExam(f, at).out = true;
    });
    return exams.sort((a, b) => a.out - b.out || (b.year || "").localeCompare(a.year || "") || b.sem - a.sem || b.moed - a.moed);
  }

  // ---- An exam's questions and answers ----
  const PICTURE = /תמונה|איור|תרשים|שרטוט|\bfigure\b|\bpicture\b|\bdiagram\b|\bimage\b|\bgraph\b/i, NOT = /\b(?:not|except|incorrect|false)\b|פרט ל|חוץ מ|למעט|אינ(?:ו|ה|ם|ן)(?![א-ת])|לא נכו/i, CASE = /\bpatient\b|year-old|מטופל|חולה(?![א-ת])|(?:בן|בת) \d/i;
  // { qs: [{ n, t, o, lead, pics, neg, clin, doubt, given, held, from: a file's place, lines }], missing: [numbers], told: how many were left out }
  // doubt is a list of why: few, none, two, key, odd, picture, words. `faint`: the words of a scan that were hard to read. held is an answer that waits until the question is fixed.
  function putTogether(exam, files) {
    const has = exam.files.map((x) => ({ ...x, file: files[x.at] })), withQs = has.filter((x) => x.file.qs.length && x.role !== "out");
    const base = withQs.find((x) => x.role === "questions") || withQs.find((x) => x.role === "both") || withQs[0];
    if (!base) return { qs: [], missing: [], told: 0 };
    const list = base.file.qs, most = mostCommon(list.map((q) => q.o.length)), out = [];
    let told = 0;
    list.forEach((q, i) => {
      const o = q.o.map((x) => x.text), doubt = new Set(), given = [];
      if (most > 1 && !o.length) doubt.add("none");
      else if (o.length < most || o.some((x) => !x)) doubt.add("few");
      if (q.odd || !q.t || [q.t, ...o].some((x) => /^[^(]*\)[^()]{0,3}\(/.test(x))) doubt.add("odd");
      const faint = [...new Set(q.lines.flatMap((l) => l.faint || []))];
      if (faint.length) doubt.add("words"); // an older app refuses a bank with a reason it doesn't know, so it's one that was there
      if (q.lost || (PICTURE.test(q.t + q.lead) && !q.pics.length)) doubt.add("picture");
      const addGiven = (from, picks) => {
        if (!picks.length || given.some((g) => g.from === from)) return;
        given.push({ from, pick: picks });
        if (picks.some((n) => n < 0 || n >= o.length)) doubt.add("key");
      };
      for (const { file, role } of has.filter((x) => x.role !== "out")) {
        // The same question in the other file: by its words, and by its number when that's all there is.
        const there = file === base.file ? q : findQ(file.qs, q);
        const guess = role === "student" || role === "guesses";
        if (there && there.lit && there.lit.length && (role === "marked" || role === "student")) {
          if (there.lit.length > 1) doubt.add("two");
          addGiven(guess ? "student" : "marked", there === q ? there.lit : there.lit.map((n) => spotsOf(there.o.map((x) => x.text), o)[n]));
        }
        if (there && there.all) addGiven(guess ? "student" : "official", o.map((_, n) => n));
        if (there && there.said != null) addGiven(guess ? "student" : "official", [there.said]);
        if (file.key && file.key[q.n] && role !== "marked") addGiven(guess ? "student" : "official", file.key[q.n]);
      }
      if ([q.t, q.lead, ...o].some(tells)) { told++; return; }
      // An answer nobody can place isn't kept as one. By its letter it may fit once the options are fixed.
      const isPlaced = (g) => g.pick.every((n) => n >= 0 && n < o.length);
      out.push({ n: q.n, i, t: q.t || "?", o, lead: q.lead, pics: q.pics, neg: NOT.test(q.t), clin: CASE.test(q.lead + q.t), doubt: [...doubt], given: given.filter(isPlaced), held: given.filter((g) => !isPlaced(g) && g.pick.every((n) => n >= 0)), from: base.at, covered: q.lit != null && q.lit.length > 0, lines: q.lines, ...(faint.length ? { faint } : {}) });
    });
    const ns = list.map((q) => q.n), missing = [];
    for (let n = 1; n < Math.max(...ns, base.file.says <= Math.max(...ns) + 20 ? base.file.says + 1 : 0); n++) if (!ns.includes(n)) missing.push(n);
    return { qs: out, missing, told };
  }

  // ---- Repeats ----
  // Changes the questions given: the same words with the same options, in whatever order, are one question that came back.
  function joinSame(questions) {
    const by = {};
    for (const [id, q] of Object.entries(questions)) if (bareWords(q.t)) { const k = bareWords(q.t) + "|" + q.o.map(bareWords).sort().join("|"); (by[k] = by[k] || []).push(id); }
    for (const ids of Object.values(by)) {
      if (ids.length < 2 || new Set(ids.map((id) => questions[id].s)).size < 2) continue;
      const g = ids.map((id) => questions[id].g).find(Boolean) || "g-" + ids[0];
      for (const id of ids) if (!questions[id].apart) questions[id].g = questions[id].g || g;
    }
  }

  // ---- Topics ----
  const NUMBERED = /^\s*(?:(?:שבוע|שיעור|הרצאה|פרק|נושא|יחידה|week|lecture|chapter|unit|topic|lesson)\s*(?:מס['׳]?\s*)?\d{0,2}\s*[:.)\-–]?|\d{1,2}\s*[.):\-–]|[•●▪◦*\-–])\s*(.+)$/i;
  const headingOf = (s) => oneLine(s).replace(/[\s.,:;\-–]+$/, "").slice(0, 80);
  // [{ name, words }]: `words` is what the syllabus or the summary says under each heading.
  function topicsIn(given) {
    const lines = given.map((l) => ({ ...l, text: oneLine(asRead(l.text)) })).filter((l) => l.text), sizes = lines.map((l) => l.size || 0).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)];
    const short = (l) => l.text.length <= 90, bits = (l) => { const m = NUMBERED.exec(l.text); return m ? m[1] : l.text; };
    const ways = [(l) => short(l) && l.head, (l) => short(l) && body && l.size > body * 1.15, (l) => short(l) && NUMBERED.test(l.text), (l) => l.text.length <= 60 && !/[.;,]$/.test(l.text)];
    const isTopic = ways.find((f) => lines.filter(f).length > 2);
    if (!isTopic) return [];
    const out = [], seen = new Set();
    let now = null;
    for (const l of lines) {
      const name = isTopic(l) ? headingOf(bits(l)) : "";
      if (name && !seen.has(bareWords(name)) && /\p{L}{2}/u.test(name)) { seen.add(bareWords(name)); out.push(now = { name, words: "" }); } else if (now) now.words += " " + l.text;
    }
    return out.slice(0, 40);
  }
  // Claude's answer: a line for each topic, "name: words, words".
  function topicsFrom(text) {
    const seen = new Set();
    return asRead(text).split("\n").map((l) => { const s = l.replace(/[*_`#]+/g, "").replace(/^\s*(?:\d{1,2}\s*[.)]|[-–•])\s*/, ""), at = s.indexOf(":"); return { name: headingOf(at > 0 ? s.slice(0, at) : s), words: at > 0 ? oneLine(s.slice(at + 1)) : "" }; })
      .filter((x) => x.name && !seen.has(bareWords(x.name)) && seen.add(bareWords(x.name))).slice(0, 40);
  }
  const COMMON = new Set("the and for with from that this which what are was were not its has have into than then they can one two all how why when who של את על עם זה זו הוא היא הם הן מה מי לא כל גם או אם כי יש אין בין איזה איזו מהם מהן הבאים הבאות נכון נכונה לגבי".split(" "));
  // The part of a word that stays when it's joined to others or there are several.
  const rootOf = (w) => (isHebrew(w) ? (w.length > 4 ? w.replace(/^[ושהבלמכ]/, "") : w).replace(/(?:יות|ים|ות|ית|ה)$/, (s, at) => (at > 1 ? "" : s)) : w.length > 4 ? w.replace(/(?:ies|es|s|ing|ed)$/, "") : w);
  const rootsOf = (s) => bareWords(s).split(" ").filter((w) => w.length > 2 && !COMMON.has(w) && !/^\d+$/.test(w)).map(rootOf);
  // { <question>: the place of its topic }. A question that fits two alike, or none, isn't in it.
  function sortBy(topics, questions) {
    const has = topics.map((x) => { const by = new Map(); for (const w of new Set(rootsOf(x.words))) by.set(w, 1); for (const w of rootsOf(x.name)) by.set(w, 2); return by; }), out = {};
    const worth = (w) => { const n = has.filter((h) => h.has(w)).length; return n ? Math.log(1 + topics.length / n) : 0; };
    for (const [id, q] of Object.entries(questions)) {
      const said = new Set(rootsOf(q.t + " " + (q.lead || ""))), more = new Set(rootsOf(q.o.join(" ")));
      // Two words that fit say more than one that fits well.
      const score = has.map((h) => { const fit = [...h].filter(([w]) => said.has(w) || more.has(w)); return fit.length * fit.reduce((n, [w, much]) => n + (said.has(w) ? 2 : 1) * much * worth(w), 0); }), order = score.map((_, i) => i).sort((a, b) => score[b] - score[a]);
      if (score[order[0]] > 0 && score[order[0]] >= 1.25 * (score[order[1]] || 0)) out[id] = order[0];
    }
    return out;
  }

  // Whether two questions ask the same in other words, by the words each has (`askedWords`): how close they are, or 0.
  const wordSet = (s) => new Set(eachWord(s)), overlap = (a, b) => { const both = [...a].filter((x) => b.has(x)).length; return both / (a.size + b.size - both || 1); };
  const askedWords = (q) => ({ t: wordSet(q.t), o: wordSet(q.o.join(" ")) });
  function asksSame(a, b) {
    const near = overlap(a.t, b.t), opts = overlap(a.o, b.o);
    return near > 0.85 || (near > 0.5 && opts > 0.5) ? near + opts : 0;
  }

  const api = { linesOf, isMostlyHebrew, readFile: readExam, splitExams, examDates, sameDate, pairPast, pairUp, putTogether, joinSame, topicsIn, topicsFrom, sortBy, bareWords, askedWords, asksSame };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.examRead = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
