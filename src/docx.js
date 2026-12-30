// Opens a Word file (.docx) on the device and gives its lines, with the
// numbers Word draws itself and what stands out in each line, on
// window.TaskCenter.docx (and module.exports in Node). A .docx is a .zip of
// XML; formats.js unpacks it, this reads the XML. Nothing in it is run, and
// what a tracked change took out isn't read.
//
//   a line { text, marks: [{ from, to, as }], pics: [name], head, depth, sub, links, names }
//     as    "lit" (highlighted or shaded), "bold", "color" or "under"
//     head  a heading, `depth` 1 the highest; sub: numbered 1, 2, 3 inside a numbered list, so an option and not a question
//     links, names   only when there are any: [{ from, to, at }], a link to a place in the file, and the names its links use for this line
(function () {
  const { xml: X } = typeof module !== "undefined" && module.exports ? require("./xlsx.js") : window.TaskCenter.xlsx;
  const HEB = "אבגדהוזחטיכלמנסעפצקרשת", PICS = /^word\/media\/[^/]+\.(png|jpe?g|webp)$/i;
  const isWanted = (name) => /^word\/(document|numbering|_rels\/document\.xml)\.(xml|rels)$/i.test(name) || PICS.test(name);

  // ---- The numbers of lists ----
  function numbering(xml) {
    const kinds = {}, lists = {};
    const levels = (body) => Object.fromEntries([...X.tagsIn(body, "lvl")].map((m) => {
      const valOf = (tag) => { const [x] = X.tagsIn(m[2] || "", tag); return x ? X.attr(x[1], "w:val") : ""; };
      return [X.attr(m[1], "w:ilvl"), { start: Number(valOf("start") || 1), fmt: valOf("numFmt"), text: valOf("lvlText") }];
    }));
    for (const m of X.tagsIn(xml, "abstractNum")) kinds[X.attr(m[1], "w:abstractNumId")] = levels(m[2] || "");
    for (const m of X.tagsIn(xml, "num")) {
      const [of] = X.tagsIn(m[2] || "", "abstractNumId"), again = {};
      for (const o of X.tagsIn(m[2] || "", "lvlOverride")) { const [s] = X.tagsIn(o[2] || "", "startOverride"); if (s) again[X.attr(o[1], "w:ilvl")] = Number(X.attr(s[1], "w:val")); }
      lists[X.attr(m[1], "w:numId")] = { kind: of ? X.attr(of[1], "w:val") : "", again };
    }
    return counter(kinds, lists);
  }
  // The numbers as they come: kinds { <id>: { <level>: { start, fmt, text: "%1." } } }, lists { <id>: { kind, again: { <level>: start } } }.
  // olddoc.js gives the same from an older file.
  function counter(kinds, lists) {
    const at = {}, begun = new Set();
    const spelled = (n, fmt) => /hebrew/.test(fmt) ? HEB[n - 1] || String(n) : /letter/i.test(fmt) ? String.fromCharCode((/^upper/.test(fmt) ? 64 : 96) + ((n - 1) % 26) + 1) : String(n);
    // The number the next line of this list gets.
    return (id, lvl) => {
      const list = lists[id], all = list && kinds[list.kind], l = all && all[lvl];
      if (!l) return null;
      const now = (at[list.kind] = at[list.kind] || {});
      if (!begun.has(id)) { begun.add(id); for (const [k, n] of Object.entries(list.again)) now[k] = n - 1; }
      now[lvl] = (now[lvl] == null ? l.start - 1 : now[lvl]) + 1;
      for (const k of Object.keys(now)) if (Number(k) > lvl) delete now[k];
      if (l.fmt === "bullet" || l.fmt === "none") return { text: "", sub: false };
      const text = l.text.replace(/%(\d)/g, (_, d) => { const k = Number(d) - 1, x = all[k]; return x ? spelled(now[k] == null ? x.start : now[k], x.fmt) : ""; });
      return { text, sub: lvl > 0 && l.fmt === "decimal" };
    };
  }

  // ---- The words ----
  const newLine = () => ({ text: "", marks: [], pics: [], head: false, sub: false });
  // A row whose cells hold a line each is one line, so "1 | b" and "A | words" read as they look.
  function lineOfCells(cells) {
    const full = cells.filter((c) => c.length);
    if (full.some((c) => c.length > 1)) return full.flat();
    if (!full.length) return [];
    const line = newLine();
    for (const [l] of full) {
      if (line.text) line.text += "\t";
      const by = line.text.length;
      line.text += l.text;
      line.marks.push(...l.marks.map((m) => ({ ...m, from: m.from + by, to: m.to + by })));
      if (l.links) line.links = [...(line.links || []), ...l.links.map((x) => ({ ...x, from: x.from + by, to: x.to + by }))];
      if (l.names) line.names = [...(line.names || []), ...l.names];
      line.pics.push(...l.pics);
      line.sub = line.sub || l.sub;
    }
    return [line];
  }
  const turnedOn = (attrs) => !/^(0|false|off|none)$/i.test(X.attr(attrs, "w:val"));
  const OUT = new Set(["w:del", "w:moveFrom", "mc:Fallback", "w:pPrChange", "w:rPrChange", "w:instrText"]);
  function readDocx(files) {
    const xml = files["word/document.xml"];
    if (!xml) throw new Error("unknown");
    const rels = Object.fromEntries([...X.tagsIn(files["word/_rels/document.xml.rels"] || "", "Relationship")].map((m) => [X.attr(m[1], "Id"), X.attr(m[1], "Target").replace(/^\/?(word\/)?/, "word/")]));
    const numberOf = numbering(files["word/numbering.xml"] || ""), out = [], rows = [];
    let para = null, run = null, link = null, names = [], skip = 0, inRun = false, inWords = false;
    const outer = [];
    const putWords = (words) => {
      if (!para) return;
      const l = para.lines[para.lines.length - 1], from = l.text.length;
      l.text += words;
      if (run && words.trim()) for (const as of run) l.marks.push({ from, to: l.text.length, as });
    };
    function endPara() {
      const lines = para.lines;
      if (para.num) {
        const n = numberOf(para.num.id, para.num.lvl), l = lines[0];
        if (n && n.text && (l.text.trim() || l.pics.length)) {
          const put = n.text + " ";
          l.text = put + l.text;
          l.sub = n.sub;
          for (const m of [...l.marks, ...(l.links || [])]) { m.from += put.length; m.to += put.length; }
        }
      }
      for (const l of lines) { l.head = para.head; if (l.head) l.depth = para.depth || 1; }
      if (para.names.length) lines[0].names = para.names;
      const cell = rows.length && rows[rows.length - 1].cell;
      (cell || out).push(...lines.filter((l) => l.text.trim() || l.pics.length));
      para = outer.pop() || null;
    }
    function endRow() {
      const { cells } = rows.pop();
      (rows.length ? rows[rows.length - 1].cell || out : out).push(...lineOfCells(cells));
    }
    for (const m of xml.matchAll(/<(\/?)([\w:]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
      const [, close, tag, attrs, alone, words] = m;
      if (words != null) { if (inWords && !skip) putWords(X.unescaped(words)); continue; }
      if (OUT.has(tag)) { if (!alone) skip += close ? -1 : 1; continue; }
      if (skip) continue;
      if (tag === "w:p") {
        if (close) endPara();
        else if (!alone) { if (para) outer.push(para); para = { lines: [newLine()], head: false, num: null, names }; names = []; }
      } else if (tag === "w:bookmarkStart") (para ? para.names : names).push(X.unescaped(X.attr(attrs, "w:name")));
      else if (tag === "w:hyperlink" && para) {
        const l = para.lines[para.lines.length - 1], at = X.unescaped(X.attr(attrs, "w:anchor"));
        if (close && link && link.l === l && l.text.length > link.from) l.links = [...(l.links || []), { from: link.from, to: l.text.length, at: link.at }];
        link = !close && !alone && at && !X.attr(attrs, "r:id") ? { l, at, from: l.text.length } : null;
      } else if (tag === "w:r") { inRun = !close && !alone; run = inRun ? new Set() : null; }
      else if (tag === "w:t") inWords = !close && !alone;
      else if (tag === "w:tr" && !alone) { if (close) endRow(); else rows.push({ cells: [], cell: null }); }
      else if (tag === "w:tc" && !alone && rows.length) { const r = rows[rows.length - 1]; if (close) { r.cells.push(r.cell); r.cell = null; } else r.cell = []; }
      else if (close || !para) continue;
      else if (tag === "w:pStyle") { const style = X.attr(attrs, "w:val"); para.head = /^(heading|title|כותרת|[1-9]$)/i.test(style); para.depth = Number((/(\d)$/.exec(style) || [0, 0])[1]); }
      else if (tag === "w:outlineLvl") { const lvl = Number(X.attr(attrs, "w:val")); if (lvl < 9) { para.head = true; para.depth = lvl + 1; } }
      else if (tag === "w:ilvl") para.num = { id: "", ...para.num, lvl: Number(X.attr(attrs, "w:val")) };
      else if (tag === "w:numId") para.num = { lvl: 0, ...para.num, id: X.attr(attrs, "w:val") };
      else if (tag === "a:blip" || tag === "v:imagedata") { const at = rels[X.attr(attrs, "r:embed") || X.attr(attrs, "r:id")]; if (at && PICS.test(at)) para.lines[para.lines.length - 1].pics.push(at); }
      else if (!inRun) continue;
      else if (tag === "w:tab") putWords("\t");
      else if (tag === "w:br" || tag === "w:cr") para.lines.push(newLine());
      else if (tag === "w:noBreakHyphen") putWords("-");
      else if (tag === "w:highlight" && turnedOn(attrs) && !/white/i.test(attrs)) run.add("lit");
      else if (tag === "w:shd" && /^(?!f{6}|auto)[\da-f]{6}$/i.test(X.attr(attrs, "w:fill"))) run.add("lit");
      else if ((tag === "w:b" || tag === "w:bCs") && turnedOn(attrs)) run.add("bold");
      else if (tag === "w:u" && turnedOn(attrs)) run.add("under");
      else if (tag === "w:color" && !/^(auto|0{6})?$/i.test(X.attr(attrs, "w:val"))) run.add("color");
    }
    return out;
  }

  const api = { read: readDocx, counter, lineOfCells, newLine, wanted: isWanted, isPicture: (name) => PICS.test(name) };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.docx = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
