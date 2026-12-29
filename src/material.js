// Course material in a question bank: summaries and other documents, their terms, and explanations and proposed answers that
// link to them. On window.TaskCenter.material (and module.exports in Node). Draws and saves nothing.
//
// Two files beside a bank's questions and answers, each apart, so neither can be mistaken for what an exam supplied:
//
//   material   { docs: { <doc>: { name, n } }, parts: { <doc>-<n>: {...} }, terms: { <doc>-t<n>: { d: doc, w: [its names], def, p: part, off, src } } }
//     a part   { d: doc, n: its place, h: 1 for a chapter or 2 under one, t: title, b: [blocks] }
//     a block  ["p", words], ["ul" or "ol", [items]] or ["table", [rows of cells], the first being its head]. An item is words,
//              or [words, blocks] when there's more under it. In words, **these** are bold and
//              [[these|a part]] lead to a part of the same document.
//     off      left out, "mark" for a term that isn't marked where it's read, or "gone" for one the person removed. Both stay
//              here, so a newer version of the document doesn't bring them back and what links to one still opens or can be undone
//     src      where the course teaches it, { is: "in", "part" (some of it), "later" (not taught yet) or "none", at: "Lecture 4, 35:31" }.
//              What comes before the first comma in `at` is what shows. Gone when a newer version words the definition differently
//   proposals  { me: { <question>: {...} }, claude: { <question>: {...} }, whys: { <question>: { text, by, from, src } } }
//     a proposal  { pick: [option, from 0], text, sure: "sure", "likely" or "unsure", from: [parts it rests on], beyond: true when
//              the material doesn't cover it, doubt: what makes an unsure question unclear, src, at }. `doubt` shows before the
//              answer does, so it never says which option is right. Such a proposal needs no `pick` when no option is right
//     whys     what explains a supplied answer
//
// In an explanation, [[these words|a term or a part]] are a link, and a term's own name is one the first time it's written.
//
//   fromMarkdown(text), fromLines(lines), fromHtml(body)   a document as [{ h, t, b }], from what's in a file
//   addTo(material, name, parts, doc)   puts it in, finds its terms, and gives its id. With `doc` it takes that one's place, and a
//                                  part or a term that's still there keeps its id, so what links to it still does
//   linksIn(text, material, unmarked)   an explanation as [{ s, to: a term or a part, bold, own: true for a link that was written }]
//   placesIn(words, material, part, isCell)   words of a document as [{ s, to: a part of it }]: its own links, and where it names
//                                  a chapter ("see chapter 3") or has the title of a part in quotes. `part` is where they are
//   termsIn(words, material, seen, unmarked)  plain words as [{ s, to: a term }], without the terms in `seen`, a Set that gains the
//                                  ones it finds. `unmarked` true finds the ones that aren't marked too
//   isGlossary(block, title)       whether a block under that title only lists terms with their definitions
//   plain(words)                   without what marks bold and links
//   allTerms(material, gone)       every document's terms by the alphabet, each with the chapter it's taught in. `gone` true gives
//                                  the removed ones instead
//   setOff(material, term, off)    unmarks or removes a term, or with no `off` brings it back. One with the same name goes with it.
//                                  Gives { <term>: what its `off` was }, for undoing it
//   setDef(material, term, def, inDocument)   corrects a definition, and in the glossary of its document too unless told not to
//   lostTerms(material, newer)     the terms that aren't in `newer`, the same material after a document in it was replaced
//   maybeTerms(material, doc)      names in a document's words that may be terms its glossary doesn't have
//   sortTerms(terms, how, material, questions)   those terms, sorted by each of `how` in turn: `topic` or `recent`
//   termsAsked(questions, material, { options })   the questions that name each term, by the term's id
//   chapterFor(material, name)     the chapter a topic of the bank is about
//   refitProposals(proposals, question, was, now)   after its options were fixed
//   checkMaterial(file), checkProposals(file, questions, material)   what's wrong, as a list of lines
(function () {
  const isNode = typeof module !== "undefined" && module.exports;
  const { bareWords } = isNode ? require("./examread.js") : window.TaskCenter.examRead;
  const SURE = ["sure", "likely", "unsure"], WHO = ["me", "claude"], KINDS = ["p", "ul", "ol", "table"], OFF = ["mark", "gone"], TAUGHT = ["in", "part", "later", "none"];
  const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const neat = (s) => s.replace(/[\u200e\u200f\ufeff]/g, "").replace(/\s+/g, " ").trim();
  const LINK = /\[\[([^\]|]+)\|([^\]|]+)\]\]/g;
  const bareText = (s) => s.replace(LINK, "$1").replace(/\*\*/g, "");
  // While a document is read, a link inside it is [[words|#where]]. addTo() turns "where" into a part, once the parts have ids.
  const wayTo = (words, where) => (/^#./.test(where || "") && words.trim() && !/[\]|]/.test(words) ? `[[${words.trim()}|#${encodeURIComponent(inFull(where.slice(1))).replace(/\*/g, "%2A")}]]` : words);
  const inFull = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

  // ---- Reading a document ----
  // Headings of any depth become chapters and what's under them. One at the top that stands alone is the document's own title.
  function intoParts(list) {
    const heads = list.filter((x) => x.h), depths = [...new Set(heads.map((x) => x.h))].sort((a, b) => a - b);
    const title = depths.length > 1 && list[0].h === depths[0] && heads.filter((x) => x.h === depths[0]).length === 1;
    if (title) depths.shift();
    const out = [];
    let now = null;
    for (const x of title ? list.slice(1) : list) {
      if (x.h) out.push(now = { h: x.h <= depths[0] ? 1 : 2, t: bareText(x.t), b: [], ids: x.ids || [] });
      else {
        if (!now) out.push(now = { h: 1, t: "", b: [], ids: [] });
        now.b.push(x.b);
      }
    }
    return out.filter((p) => p.t || p.b.length).filter((p, i, all) => p.b.length || i < all.length - 1);
  }
  function fromHtml(body) {
    const out = [], SKIP = /^(SCRIPT|STYLE|NAV|HEAD|TEMPLATE|NOSCRIPT|BUTTON|SVG)$/i;
    const nodeWords = (node) => neat([...node.childNodes].map((c) => (c.nodeType === 3 ? c.data : c.nodeType !== 1 || SKIP.test(c.nodeName) ? "" : c.nodeName === "BR" ? " " : /^(B|STRONG)$/.test(c.nodeName) && c.textContent.trim() ? " **" + nodeWords(c).replace(/\*\*/g, "") + "** " : /^(UL|OL|TABLE)$/.test(c.nodeName) ? "" : wordsIn(c))).join("")).replace(/ ([.,:;?!)])/g, "$1");
    // Words inside a line keep the space around them, which neat() takes away.
    const wordsIn = (c) => { const s = c.nodeName === "A" ? wayTo(nodeWords(c), c.getAttribute("href")) : nodeWords(c), all = c.textContent, block = /^(P|DIV|LI)$/.test(c.nodeName); return (block || /^\s/.test(all) ? " " : "") + s + (block || /\s$/.test(all) ? " " : ""); };
    const nodeList = (node) => [node.nodeName.toLowerCase(), [...node.children].filter((x) => x.nodeName === "LI").map((li) => { const more = [...li.children].filter((x) => /^(UL|OL|TABLE)$/.test(x.nodeName)).map(blockOf); return more.length ? [nodeWords(li), more] : nodeWords(li); })];
    const tableOf = (node) => ["table", [...node.rows].map((r) => [...r.cells].map(nodeWords))];
    const blockOf = (node) => (node.nodeName === "TABLE" ? tableOf(node) : nodeList(node));
    (function walk(node) {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { if (c.data.trim()) out.push({ b: ["p", neat(c.data)] }); continue; }
        if (c.nodeType !== 1 || SKIP.test(c.nodeName)) continue;
        if (/^H[1-6]$/.test(c.nodeName)) { if (c.textContent.trim()) out.push({ h: Number(c.nodeName[1]), t: neat(c.textContent), node: c }); }
        else if (/^(UL|OL|TABLE)$/.test(c.nodeName)) out.push({ b: blockOf(c) });
        else if (c.querySelector("h1,h2,h3,h4,h5,h6,ul,ol,table,p,div")) walk(c);
        else { const s = neat(wordsIn(c)); if (s) out.push({ b: ["p", s] }); }
      }
    })(body);
    // Which heading each link leads to: the one it names or that's inside what it names, one right after an empty mark, or the last before it.
    const heads = out.filter((x) => x.h), after = (a, b) => !!(a.compareDocumentPosition(b) & 4);
    const gapTo = (a, b) => { const gap = body.ownerDocument.createRange(); gap.setStartAfter(a); gap.setEndBefore(b); return gap.toString().trim(); };
    for (const at of new Set([...body.querySelectorAll("a[href^='#']")].map((a) => inFull(a.getAttribute("href").slice(1))))) {
      const to = at && [...body.querySelectorAll("[id], a[name]")].find((x) => x.id === at || x.getAttribute("name") === at);
      if (!to) continue;
      const next = heads.find((x) => after(to, x.node)), head = heads.find((x) => x.node.contains(to) || to.contains(x.node)) || (next && !to.textContent.trim() && !gapTo(to, next.node) ? next : heads.filter((x) => after(x.node, to)).pop());
      if (head) (head.ids = head.ids || []).push(at);
    }
    return intoParts(out);
  }
  const cellsOf = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => neat(c.replace(/\\\|/g, "|")));
  function fromMarkdown(text) {
    const out = [], lines = text.replace(/\r/g, "").split("\n"), clean = (s) => neat(s.replace(/__/g, "**").replace(/\\([*_|#[\]])/g, "$1").replace(/(!?)\[([^\]]*)\]\(\s*([^)\s]*)[^)]*\)/g, (_, pic, words, to) => (pic ? words : wayTo(words, to))));
    // <a id="fog"></a> before a heading or in it, or {#fog} at its end, is a name that links use.
    const MARK = /<a\s+(?:id|name)=["']([^"']+)["']\s*(?:\/>|>\s*<\/a>)/gi;
    let para = [], ids = [];
    const endLines = () => { if (para.length) out.push({ b: ["p", clean(para.join(" "))] }); para = []; };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].replace(MARK, (_, id) => { ids.push(id); return ""; }), head = /^(#{1,6})\s+(.*?)#*\s*(?:\{#([^}\s]+)\})?\s*$/.exec(l), item = /^(\s*)(?:([-*+])|\d+[.)])\s+(.*)$/.exec(l);
      if (head) { endLines(); out.push({ h: head[1].length, t: clean(head[2]), ids: head[3] ? [...ids, head[3]] : ids }); ids = []; }
      else if (ids.length && l.trim()) {
        // Words came first, so it names the part they're in.
        const now = out.filter((x) => x.h).pop();
        if (now) now.ids.push(...ids);
        ids = [];
        i--;
      } else if (/^\s*\|/.test(l) && /^\s*\|?[\s:|-]+$/.test(lines[i + 1] || "") && /-/.test(lines[i + 1])) {
        endLines();
        const rows = [cellsOf(l).map(clean)];
        for (i += 2; /^\s*\|/.test(lines[i] || ""); i++) rows.push(cellsOf(lines[i]).map(clean));
        i--;
        out.push({ b: ["table", rows] });
      } else if (item) {
        endLines();
        const kind = item[2] ? "ul" : "ol", last = out[out.length - 1], deep = item[1].length > 1, list = last && last.b && /^[uo]l$/.test(last.b[0]) && lines[i - 1].trim() ? last.b : null;
        if (list && deep) {
          const items = list[1], at = items.length - 1;
          if (typeof items[at] === "string") items[at] = [items[at], [[kind, []]]];
          items[at][1][0][1].push(clean(item[3]));
        } else if (list && list[0] === kind) list[1].push(clean(item[3]));
        else out.push({ b: [kind, [clean(item[3])]] });
      } else if (!l.trim()) endLines();
      else para.push(l.replace(/^>\s?/, ""));
    }
    endLines();
    return intoParts(out);
  }
  // A Word file or a PDF: docx.js says which lines are headings, and in a PDF they're the ones in bigger letters.
  function fromLines(lines) {
    const sizes = lines.map((l) => l.size || 0).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)] || 0, out = [];
    const bigs = [...new Set(lines.filter((l) => body && l.size > body * 1.12).map((l) => Math.round(l.size)))].sort((a, b) => b - a);
    const headDepth = (l) => (l.text.length > 120 ? 0 : l.head ? l.depth || 1 : body && l.size > body * 1.12 ? 1 + bigs.indexOf(Math.round(l.size)) : 0);
    // A link over a tab, as in a table of contents, is what's before the tab.
    const withLinks = (l) => (l.links || []).slice().sort((a, b) => b.from - a.from).reduce((s, x) => { const [words] = s.slice(x.from, x.to).split("\t"); return s.slice(0, x.from) + wayTo(words, "#" + x.at) + s.slice(x.from + words.length); }, l.text);
    for (const l of lines) {
      const words = withLinks(l), text = neat(words.replace(/\t/g, " ")), last = out[out.length - 1], h = headDepth(l);
      if (!text) continue;
      if (h) { out.push({ h, t: text, ids: l.names }); continue; }
      const cells = words.split("\t").map(neat), bullet = /^[•●▪◦–-]\s+(.*)$/.exec(text);
      if (cells.length > 1 && !l.size) {
        if (last && last.b && last.b[0] === "table" && last.b[1][0].length === cells.length) last.b[1].push(cells);
        else out.push({ b: ["table", [cells]] });
      } else if (bullet) {
        if (last && last.b && last.b[0] === "ul") last.b[1].push(bullet[1]);
        else out.push({ b: ["ul", [bullet[1]]] });
      } else out.push({ b: ["p", text] });
    }
    return intoParts(out);
  }

  // ---- Its terms ----
  const textsIn = (blocks) => blocks.flatMap(([kind, x]) => (kind === "p" ? [x] : kind === "table" ? x.flat() : x.flatMap((i) => (typeof i === "string" ? [i] : [i[0], ...textsIn(i[1])]))));
  const wordsIn = (blocks) => textsIn(blocks).map(bareText);
  // "Lateral sulcus (Sylvian fissure)" and "VPL, VPM" are two names each. A "/" inside a name isn't two.
  const namesIn = (cell) => bareText(cell).split(/[(),;]/).map((s) => s.trim()).filter((s) => s.length > 1);
  const NAME = /^(מונח|מושג|המונח|המושג|עברית|אנגלית|term|terms|word|name|english|hebrew|abbreviation|קיצור)$/i, MEANS = /הגדרה|פירוש|הסבר|definition|meaning|explanation/i, WHERE = /^(פרק|chapter|section)$/i;
  function glossaryOf(parts) {
    const out = [];
    for (const p of parts) {
      for (const [kind, x] of p.b) {
        if (kind === "table") {
          const head = x[0].map(bareText), def = head.findIndex((c) => MEANS.test(c)), names = head.flatMap((c, i) => (NAME.test(c) ? [i] : [])), at = head.findIndex((c) => WHERE.test(c));
          if (def >= 0 && names.length) for (const row of x.slice(1)) out.push({ w: names.flatMap((i) => namesIn(row[i] || "")), def: bareText(row[def] || ""), at: at >= 0 ? bareText(row[at] || "") : "", own: p });
        } else if (/מילון|מונחים|glossary|key terms/i.test(p.t) && kind !== "p") {
          for (const i of x) { const m = /^(.{2,60}?)\s*(?::|\s[–-])\s+(.+)$/.exec(bareText(typeof i === "string" ? i : i[0])); if (m) out.push({ w: namesIn(m[1]), def: m[2], at: "", own: p }); }
        }
      }
    }
    return out.filter((x) => x.w.length && x.def);
  }
  const isGlossary = (block, title) => glossaryOf([{ t: title, b: [block] }]).length > 0;
  const LETTERS = "\\p{L}\\p{N}";
  const ruleSafe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A Hebrew name is found with its first letters joined on ("ובתלמוס"), and an English one by itself or as several.
  const nameRule = (s) => (/[א-ת]/.test(s) ? "[ושהבלמכ]{0,3}" + ruleSafe(s.replace(/^ה(?=[א-ת]{3})/, "")) : ruleSafe(s) + (/[a-z]$/.test(s) ? "(?:e?s)?" : ""));
  const hasName = (words, s) => new RegExp(`(?<![${LETTERS}])(?:${nameRule(s)})(?![${LETTERS}])`, "iu").test(words);
  // Where a term is taught: the part whose title has its name, then the first that has it in bold, then the first that has it.
  function taughtIn(x, parts, chapters) {
    const chapter = x.at && chapters.find((c) => hasName(c[0].t, x.at)), pool = (chapter || parts).filter((p) => p !== x.own);
    const by = (f) => pool.find((p) => p.h > 1 && x.w.some((s) => f(p, s))) || pool.find((p) => p.h === 1 && x.w.some((s) => f(p, s)));
    return by((p, s) => p.h > 1 && hasName(p.t, s)) || by((p, s) => p.words.bold.some((b) => hasName(b, s))) || by((p, s) => hasName(p.words.all, s)) || (chapter ? chapter[0] : x.own);
  }
  // Gives ids: the one a thing had before by its name, or the next number that was never used in this document.
  function idsFrom(had, first, nameOf) {
    const free = new Map();
    for (const [id, x] of had) { const k = nameOf(x); free.set(k, [...(free.get(k) || []), id]); }
    let most = Math.max(0, ...had.map(([id]) => Number(id.slice(first.length))));
    return (x) => (free.get(nameOf(x)) || []).shift() || first + ++most;
  }
  const eachWords = (blocks, f) => blocks.map(([kind, x]) => [kind, kind === "p" ? f(x) : kind === "table" ? x.map((r) => r.map(f)) : x.map((i) => (typeof i === "string" ? f(i) : [f(i[0]), eachWords(i[1], f)]))]);
  // The blocks of each part with its links leading to parts: by a name the document gives, then by a title written as an
  // address ("#cold-front", or "#fog-1" for the second Fog), and then by the link's own words, since a file saved from an
  // online document can name places that aren't in it. A link that leads nowhere is only words.
  function withPlaces(list, place) {
    const entries = list.map((p, i) => [place[i], p]), marks = marksOf(entries), byId = new Map(list.flatMap((p, i) => (p.ids || []).map((id) => [id, place[i]])).reverse());
    const byTitle = (s) => { const [, first, n] = /^(.*)-(\d+)$/.exec(s) || [], nth = (words, k) => (entries.filter(([, p]) => p.t && bareWords(p.t) === bareWords(words))[k] || [])[0]; return nth(s, 0) || (first && nth(first, Number(n))); };
    const byWords = (s) => { const m = marks.rule.exec(s); marks.rule.lastIndex = 0; return marks.titles.get(bareWords(s)) || (m && m.index === 0 && marks.chapters.get(numberKey(m[1], m[2]))) || chapterAmong(entries, s); };
    return list.map((p) => eachWords(p.b, (s) => s.replace(LINK, (all, words, to) => {
      if (to[0] !== "#") return all;
      const at = inFull(to.slice(1)), found = byId.get(at) || byTitle(at) || byWords(bareText(words));
      return found ? `[[${words}|${found}]]` : words;
    })));
  }
  const inPlace = (parts) => { let chapter = ""; return parts.map((p) => { if (p.h === 1) chapter = p.t; return p.h === 1 ? p.t : chapter + "\n" + p.t; }); };
  function addDoc(material, name, list, into, first = 1) {
    const ids = Object.keys(material.docs), old = into && material.docs[into];
    let n = Math.max(ids.length + 1, first);
    while (material.docs["d" + n]) n++;
    const d = old ? into : "d" + n, boldIn = (blocks) => [...JSON.stringify(blocks).matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]);
    const before = docParts(material, d), where = inPlace(before), named = inPlace(list);
    const partId = idsFrom(before.map((p, i) => [p.id, where[i]]), d + "-", (s) => s), had = new Map(Object.entries(material.terms).map(([id, x]) => [id, x])), termId = idsFrom(Object.entries(material.terms).filter(([, x]) => x.d === d), d + "-t", (x) => x.w[0]), place = named.map(partId);
    const linked = withPlaces(list, place), parts = list.map((p, i) => ({ ...p, b: linked[i], words: { all: wordsIn(linked[i]).join("\n"), bold: boldIn(linked[i]) } })), chapters = [];
    for (const p of parts) if (p.h === 1 || !chapters.length) chapters.push([p]); else chapters[chapters.length - 1].push(p);
    dropFrom(material, d);
    material.docs[d] = { name, n: old ? old.n : 1 + Math.max(0, ...ids.map((k) => material.docs[k].n)) };
    parts.forEach((p, i) => { material.parts[place[i]] = { d, n: i + 1, h: p.h, t: p.t, b: p.b }; });
    glossaryOf(parts).forEach((x) => { const w = [...new Set(x.w)], id = termId({ w }), { off, src, def } = had.get(id) || {}; material.terms[id] = { d, w, def: x.def, p: place[parts.indexOf(taughtIn(x, parts, chapters))], ...(off ? { off } : {}), ...(src && def === x.def ? { src } : {}) }; });
    return d;
  }
  function dropFrom(material, d) {
    delete material.docs[d];
    for (const part of ["parts", "terms"]) for (const [k, x] of Object.entries(material[part])) if (x.d === d) delete material[part][k];
  }

  // ---- Reading what's there ----
  const blank = () => ({ docs: {}, parts: {}, terms: {} });
  const docParts = (material, d) => Object.entries(material.parts).filter(([, p]) => p.d === d).map(([id, p]) => ({ ...p, id })).sort((a, b) => a.n - b.n);
  // The chapter a part is in, which can be itself.
  const chapterOf = (material, id) => { const p = material.parts[id]; return p && docParts(material, p.d).filter((x) => x.n <= p.n && x.h === 1).pop(); };
  // Every term of every document, in the order of the alphabet, each with its document and the chapter it's taught in.
  const isGone = (x) => x.off === "gone";
  const allTerms = (material, gone = false) => Object.entries(material.terms).filter(([, x]) => isGone(x) === gone).map(([id, x]) => ({ ...x, id, chapter: chapterOf(material, x.p) })).sort((a, b) => a.w[0].localeCompare(b.w[0], undefined, { sensitivity: "base", numeric: true }) || material.docs[a.d].n - material.docs[b.d].n);
  function setOff(material, id, off) {
    const name = material.terms[id].w[0].toLowerCase(), was = {};
    for (const [k, x] of Object.entries(material.terms)) {
      if (x.w[0].toLowerCase() !== name) continue;
      was[k] = x.off;
      if (off) x.off = off; else delete x.off;
    }
    return was;
  }
  const lostTerms = (material, newer) => allTerms(material).filter((x) => !newer.terms[x.id]);
  // What's in bold, and in a Hebrew document an English name in brackets, such as "תלמוס (Thalamus)", unless a term has that name.
  function maybeTerms(material, d) {
    const known = new Set(Object.values(material.terms).flatMap((x) => x.w.map(bareWords))), found = new Set();
    for (const p of docParts(material, d)) {
      if (p.b.some((b) => isGlossary(b, p.t))) continue;
      const words = p.t + "\n" + textsIn(p.b).map((s) => s.replace(LINK, "$1")).join("\n");
      const bold = [...words.matchAll(/\*\*(.+?)\*\*(\s*\([^)]*\))?/g)].map((x) => x[1] + (x[2] || "")), english = [...words.replace(/\*\*/g, "").matchAll(/[א-ת]["'״׳]?\s*\(([A-Za-z][A-Za-z' -]{2,40})\)/g)].map((x) => x[1]);
      // Its names together, "תלמוס (Thalamus)", are one term, called by the English one.
      for (const names of [...bold, ...english].map((s) => namesIn(s).map((n) => n.replace(/[.:!?\s]+$/, "")).filter((n) => bareWords(n).length > 2))) {
        if (names.some((n) => known.has(bareWords(n)))) continue;
        const name = names.find((n) => /^[A-Za-z]/.test(n)) || names[0];
        if (name && !/^\d/.test(name) && name.split(" ").length <= 4) for (const n of names) { known.add(bareWords(n)); found.add(name); }
      }
    }
    return [...found];
  }
  // A word without what's joined to its start, so "חדרים" and "החדרים" are the same.
  const stems = (s) => bareWords(s).split(" ").filter((w) => w.length > 2 && !/^\d+$/.test(w) && !/^(פרק|chapter|the|and|של|את|מערכת)$/.test(w)).map((w) => (/^[ושהבלמכ][א-ת]{3}/.test(w) ? w.replace(/^ו?[הבלמכש]?/, "") : w));
  const chapterFor = (material, name) => chapterAmong(Object.entries(material.parts), name);
  function chapterAmong(entries, name) {
    const want = new Set(stems(name));
    let best = null, most = 0.6;
    for (const [id, p] of entries) {
      if (p.h !== 1 || !want.size) continue;
      const has = new Set(stems(p.t)), n = [...want].filter((w) => has.has(w)).length / want.size;
      if (n > most) { most = n; best = id; }
    }
    return best;
  }
  // Where a document names its own places: "chapter 3" or "בפרק 3" when a chapter has that number, and not a book's.
  const numberKey = (word, n) => (/unit|יחידה/i.test(word) ? "unit " : "chapter ") + Number(n);
  function marksOf(entries) {
    const titles = new Map(), chapters = new Map(), twice = new Set();
    for (const [id, p] of entries) {
      const name = bareWords(p.t), m = p.h === 1 && /^(?:(chapter|unit|פרק|יחידה)\s+)?(\d{1,3})(?![\d\p{L}]|\.\d)/iu.exec(p.t), k = m && numberKey(m[1] || "", m[2]);
      if (name && !titles.has(name)) titles.set(name, id);
      if (k && chapters.has(k)) twice.add(k); else if (k) chapters.set(k, id);
    }
    for (const k of twice) chapters.delete(k);
    const rule = new RegExp(`(?<![${LETTERS}])(chapter|unit|[ושהבלמכ]{0,3}(?:פרק|יחידה))\\s+(\\d{1,3})(?![${LETTERS}]|[.–-]\\d|\\s+(?:of|in)\\s|\\s+(?:ב|של |של ה|מתוך |מתוך ה)ספר)|(?<![${LETTERS}])[ושהבלמכ]{0,3}["“”„״]([^"“”„״]{2,90})["“”„״]`, "giu");
    return { titles, chapters, rule };
  }
  const placeMarks = new WeakMap();
  function placesIn(words, material, part, isCell) {
    const { d } = material.parts[part], out = [];
    if (!placeMarks.has(material)) placeMarks.set(material, {});
    const mine = placeMarks.get(material), { titles, chapters, rule } = mine[d] = mine[d] || marksOf(docParts(material, d).map((p) => [p.id, p]));
    const own = [part, (chapterOf(material, part) || {}).id];
    const linkNames = (s) => {
      let at = 0;
      for (const m of s.matchAll(rule)) {
        const to = m[3] ? titles.get(bareWords(m[3])) : chapters.get(numberKey(m[1], m[2]));
        if (!to || own.includes(to)) continue;
        // A cell that's a chapter's number and its name is a link as a whole.
        const rest = isCell && !m[3] && !m.index && s === words && /^\s*[–—:-]\s*([^*[\]]{1,80})$/.exec(s.slice(m[0].length)), title = new Set(rest ? stems(material.parts[to].t) : []);
        const from = m.index + (m[3] ? m[0].length - m[3].length - 1 : 0), link = rest && stems(rest[1]).some((w) => title.has(w)) ? s : m[3] || m[0];
        out.push({ s: s.slice(at, from) }, { s: link, to });
        at = from + link.length;
      }
      out.push({ s: s.slice(at) });
    };
    let at = 0;
    for (const m of words.matchAll(LINK)) {
      linkNames(words.slice(at, m.index));
      out.push(material.parts[m[2]] ? { s: m[1], to: m[2] } : { s: m[1] });
      at = m.index + m[0].length;
    }
    linkNames(words.slice(at));
    return out.filter((x) => x.s);
  }
  // A name of two letters is one only in capitals, such as VA or V1, and written the same way.
  const isShort = (s) => /^[A-Z][A-Z0-9]$/.test(s);
  const finders = new WeakMap();
  function finderOf(material) {
    if (!finders.has(material)) {
      const by = new Map();
      for (const [id, x] of Object.entries(material.terms)) if (!isGone(x)) for (const s of x.w) if ((s.length > 2 || isShort(s)) && !by.has(s.toLowerCase())) by.set(s.toLowerCase(), { id, s });
      const all = [...by.values()].sort((a, b) => b.s.length - a.s.length);
      finders.set(material, { all, rule: all.length ? new RegExp(`(?<![${LETTERS}])(?:${all.map((x) => "(" + nameRule(x.s) + ")").join("|")})(?![${LETTERS}])`, "giu") : null });
    }
    return finders.get(material);
  }
  function termsIn(words, material, seen, unmarked = false) {
    const { all, rule } = finderOf(material), out = [];
    let at = 0;
    if (rule) for (const m of words.matchAll(rule)) {
      const { id, s } = all[m.slice(1).findIndex((x) => x != null)];
      if (seen.has(id) || (isShort(s) && m[0] !== s) || (material.terms[id].off && !unmarked)) continue;
      seen.add(id);
      out.push({ s: words.slice(at, m.index) }, { s: m[0], to: id });
      at = m.index + m[0].length;
    }
    out.push({ s: words.slice(at) });
    return out.filter((x) => x.s);
  }
  function linksIn(text, material, unmarked = false) {
    const seen = new Set(), out = [], isPlace = (id) => !!(material.terms[id] ? !isGone(material.terms[id]) : material.parts[id]);
    const plainPart = (s, bold) => out.push(...termsIn(s, material, seen, unmarked).map((x) => ({ ...x, bold })));
    // The ones it names itself come first, so the same term isn't a link a second time before it.
    const cut = text.split(/(\[\[[^\]|]+\|[\w-]+\]\]|\*\*[^*]+\*\*)/), marked = (s) => /^\[\[([^\]|]+)\|([\w-]+)\]\]$/.exec(s);
    for (const s of cut) { const m = marked(s); if (m) seen.add(m[2]); }
    for (const s of cut) {
      const m = marked(s);
      if (m) out.push(isPlace(m[2]) ? { s: m[1], to: m[2], own: true } : { s: m[1] });
      else if (/^\*\*/.test(s)) plainPart(s.slice(2, -2), true);
      else plainPart(s);
    }
    return out.filter((x) => x.s);
  }

  // The terms a text names, kept, since looking through every question of a big bank takes a second.
  const named = new WeakMap();
  function namedIn(text, material) {
    if (!named.has(material)) named.set(material, new Map());
    const mine = named.get(material);
    if (!mine.has(text)) mine.set(text, linksIn(text, material, true).flatMap((x) => (material.terms[x.to] ? material.terms[x.to].w : [])));
    return mine.get(text);
  }
  // Which questions name each term: Map of a term's id to the questions' ids. The caller gives only questions that may be shown.
  // Options count only when asked for, since a way from a term to a question that has it as an option can tell its answer.
  function termsAsked(questions, material, { options = false } = {}) {
    const same = new Map(), out = new Map(), keyOf = (s) => s.toLowerCase();
    for (const [id, x] of Object.entries(material.terms)) if (!isGone(x)) for (const s of x.w) same.set(keyOf(s), [...(same.get(keyOf(s)) || []), id]);
    for (const q of questions) {
      const found = namedIn([q.lead, q.t, ...(options ? q.o : [])].filter(Boolean).join("\n"), material);
      for (const id of new Set(found.flatMap((s) => same.get(keyOf(s))))) out.set(id, [...(out.get(id) || []), q.id]);
    }
    return out;
  }

  // Terms sorted by each of `how` in turn, and the ones alike in all of it as they came: `topic`, the order the documents teach
  // their chapters in, and `recent`, the newest exam that asks about a term first and never asked last. `questions` are only
  // those that may be shown, newest exam first, the way listQuestions gives them. `more`: other orders, { <name>: (term) => number }.
  function sortTerms(terms, how, material, questions, more = {}) {
    const turn = new Map(), exams = new Map(), newest = new Map();
    for (const p of Object.keys(material.docs).sort((a, b) => material.docs[a].n - material.docs[b].n).flatMap((d) => docParts(material, d))) turn.set(p.id, turn.size);
    if (how.includes("recent")) {
      for (const q of questions) if (!exams.has(q.s)) exams.set(q.s, exams.size);
      const place = new Map(questions.map((q) => [q.id, exams.get(q.s)]));
      for (const [id, qs] of termsAsked(questions, material, { options: true })) newest.set(id, Math.min(...qs.map((q) => place.get(q))));
    }
    const by = { topic: (x) => (x.chapter ? turn.get(x.chapter.id) : turn.size), recent: (x) => newest.get(x.id) ?? exams.size, ...more };
    return terms.map((x) => ({ x, at: how.map((k) => by[k](x)) })).sort((a, b) => a.at.reduce((d, n, i) => d || (n === b.at[i] ? 0 : n - b.at[i]), 0)).map((r) => r.x);
  }

  function setDef(material, term, def, inDocument = true) {
    const x = material.terms[term], old = x.def;
    const swapped = (v) => (typeof v === "string" ? v.split(old).join(def) : Array.isArray(v) ? v.map(swapped) : v);
    x.def = def;
    if (def !== old) delete x.src; // where the old words are taught
    if (inDocument && old) for (const p of docParts(material, x.d)) if (JSON.stringify(p.b).includes(JSON.stringify(old).slice(1, -1))) material.parts[p.id].b = swapped(p.b);
  }

  // ---- Checking a file ----
  const isId = (s) => /^d\d{1,3}(?:-t?\d{1,5})?$/.test(s), areWords = (s) => typeof s === "string";
  const isBlock = (b, deep = 0) => Array.isArray(b) && b.length === 2 && KINDS.includes(b[0]) && deep < 6 && (b[0] === "p" ? areWords(b[1]) : Array.isArray(b[1]) && b[1].every((x) => (b[0] === "table" ? Array.isArray(x) && x.every(areWords) : areWords(x) || (Array.isArray(x) && x.length === 2 && areWords(x[0]) && Array.isArray(x[1]) && x[1].every((y) => isBlock(y, deep + 1))))));
  // A place in the course is a few words, and it has to say which lecture unless there's none.
  const isSource = (s) => isMap(s) && Object.keys(s).every((k) => k === "is" || k === "at") && TAUGHT.includes(s.is) && (s.at == null ? s.is === "later" || s.is === "none" : areWords(s.at) && !!s.at.trim() && s.at.length <= 200);
  function checkMaterial(file) {
    if (!isMap(file) || !["docs", "parts", "terms"].every((k) => isMap(file[k]))) return ["not a course material file"];
    const bad = [];
    for (const k of ["docs", "parts", "terms"]) for (const [id, x] of Object.entries(file[k])) if (!isId(id) || !isMap(x)) bad.push(id + " isn't a record");
    if (bad.length) return bad;
    for (const [id, x] of Object.entries(file.docs)) if (!areWords(x.name) || !x.name.trim()) bad.push(id + " has no name");
    for (const [id, x] of Object.entries(file.parts)) if (!file.docs[x.d] || !areWords(x.t) || !Array.isArray(x.b) || !x.b.every((b) => isBlock(b))) bad.push(id + " isn't a part of a document");
    for (const [id, x] of Object.entries(file.terms)) if (!file.docs[x.d] || !file.parts[x.p] || !Array.isArray(x.w) || !x.w.length || !x.w.every(areWords) || !areWords(x.def) || (x.off != null && !OFF.includes(x.off)) || (x.src != null && !isSource(x.src))) bad.push(id + " isn't a term");
    return bad;
  }
  const PROP = ["pick", "text", "sure", "from", "beyond", "doubt", "src", "at"], WHY = ["text", "by", "from", "src", "at"];
  function checkProposals(file, questions, material = blank()) {
    if (!isMap(file) || ![...WHO, "whys"].every((k) => isMap(file[k]))) return ["not a proposals file"];
    const bad = [];
    const onlyKnown = (id, x, fields) => {
      for (const k of Object.keys(x)) if (!fields.includes(k)) bad.push(id + " has " + k);
      if (x.text != null && !areWords(x.text)) bad.push(id + " has no words");
      if (x.src != null && !isSource(x.src)) bad.push(id + " has a source that can't be used");
      if (x.from && (!Array.isArray(x.from) || x.from.some((p) => !material.parts[p]))) bad.push(id + " rests on a part that isn't there");
      for (const m of String(x.text || "").matchAll(/\[\[[^\]|]*\|([^\]]*)\]\]/g)) if (!material.terms[m[1]] && !material.parts[m[1]]) bad.push(id + " links to nothing");
    };
    for (const [id, x] of WHO.flatMap((who) => Object.entries(file[who]))) {
      const q = questions.questions[id];
      if (!q || !isMap(x)) { bad.push(id + " isn't in the bank"); continue; }
      onlyKnown(id, x, PROP);
      if (x.doubt != null && !(areWords(x.doubt) && x.doubt.trim())) bad.push(id + " doesn't say why it's unsure");
      const inWords = !q.o.length || (x.pick == null && x.doubt != null);
      if (inWords ? !areWords(x.text) : !Array.isArray(x.pick) || !x.pick.length || x.pick.some((n) => !Number.isInteger(n) || n < 0 || n >= q.o.length)) bad.push(id + " proposes nothing it can");
      if (x.sure && !SURE.includes(x.sure)) bad.push(id + " has an unknown sureness");
    }
    for (const [id, x] of Object.entries(file.whys)) {
      if (!questions.questions[id] || !isMap(x) || !WHO.includes(x.by) || !areWords(x.text)) bad.push(id + " has an explanation that can't be used");
      else onlyKnown(id, x, WHY);
    }
    return bad;
  }

  // A question's options were fixed from `was` to `now`. A proposal goes with the words of its option, and one that lost them is
  // gone. What made the question unsure is put right by then.
  function refitProposals(proposals, id, was, now) {
    for (const who of WHO) {
      const x = proposals[who][id];
      if (!x) continue;
      delete x.doubt;
      if (x.pick && was.length !== now.length) x.pick = x.pick.map((n) => now.indexOf(was[n]));
      if (x.pick ? x.pick.includes(-1) : now.join("\n") !== was.join("\n")) delete proposals[who][id];
    }
  }

  const api = { SURE, refitProposals, fromHtml, fromMarkdown, fromLines, addTo: addDoc, dropFrom, blank, partsOf: docParts, chapterOf, chapterFor, allTerms, setOff, setDef, lostTerms, maybeTerms, linksIn, placesIn, termsIn, termsAsked, sortTerms, isGlossary, plain: bareText, checkMaterial, checkProposals };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.material = api; }
  if (isNode) module.exports = api;
})();
