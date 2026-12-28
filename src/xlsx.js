// Opens an Excel file (.xlsx) on the device: its sheets as rows of text, the way the
// cells show them. An .xlsx is a .zip of XML; formats.js unpacks it, this reads the XML.
// Only words and numbers are taken out. No formula is run: a cell gives the value Excel saved for it.
(function () {
  const { two } = typeof module !== "undefined" && module.exports ? require("./quickadd.js") : window.TaskCenter.quickAdd;
  // One tag, whatever prefix the file's maker gave it: <row ...>...</row> or <x:row .../>.
  const tagsIn = (xml, tag) => xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}\\s*>)`, "g"));
  const attr = (attrs, name) => { const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs || ""); return m ? unescaped(m[1] == null ? m[2] : m[1]) : ""; };
  const first = (xml, tag) => { for (const m of tagsIn(xml, tag)) return m; return null; };
  const ENTITY = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
  const char = (code) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");
  const unescaped = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, raw, hex, dec, name) => raw != null ? raw : hex ? char(parseInt(hex, 16)) : dec ? char(+dec) : ENTITY[name] || all);
  // The words of a cell: its runs joined, without the reading aids of East Asian text. Excel writes odd characters as _x000D_.
  const textOf = (xml) => [...tagsIn((xml || "").replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")].map((m) => unescaped(m[2] || "")).join("").replace(/_x([\dA-F]{4})_/g, (_, h) => char(parseInt(h, 16))).replace(/\r\n?/g, "\n");

  const refOf = (ref) => { const m = /^([A-Z]{1,3})(\d+)/.exec(ref) || []; return { col: [...(m[1] || "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, row: +m[2] || 0 }; };
  const letters = (col) => (col > 25 ? letters(Math.floor(col / 26) - 1) : "") + String.fromCharCode(65 + (col % 26));

  // What a cell's number means is in its format: "d/m/yyyy", "h:mm", "[h]:mm".
  const BUILT = (id) => (id >= 14 && id <= 17) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) ? "d" : id === 22 ? "d h" : (id >= 18 && id <= 21) || id === 45 || id === 47 ? "h" : id === 46 ? "[h]" : "";
  function formatOf(code) {
    const long = /\[(h+|m+|s+)\]/i.test(code), bare = code.split(";")[0].replace(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]/g, "").replace(/am\/pm|a\/p/gi, "h");
    if (long) return "[h]";
    if (/general/i.test(bare)) return "";
    const day = /[dy]/i.test(bare) || (/m/i.test(bare) && !/[hs]/i.test(bare)), time = /[hs]/i.test(bare);
    return [day && "d", time && "h"].filter(Boolean).join(" ");
  }
  function cellText(value, kind, from1904) {
    const n = +value;
    if (value === "" || isNaN(n)) return value;
    if (!kind) return String(+n.toPrecision(15));
    const mins = Math.round(n * 1440); // to the minute: a time a formula carried over is often a hair under it
    if (kind === "[h]") return Math.floor(mins / 60) + ":" + two(mins % 60);
    const time = two(Math.floor((mins % 1440) / 60)) + ":" + two(mins % 60);
    if (kind === "h" || n < 1) return time;
    // Day 1 is 1 January 1900, and Excel counts a 29 February that year which never was.
    const whole = kind === "d" ? Math.floor(n + 1e-6) : Math.floor(mins / 1440);
    const day = new Date(Date.UTC(from1904 ? 1904 : 1899, from1904 ? 0 : 11, from1904 ? 1 : whole < 60 ? 31 : 30) + whole * 864e5);
    if (isNaN(day) || whole > 2958465) return value;
    return day.toISOString().slice(0, 10) + (kind === "d h" && mins % 1440 ? " " + time : "");
  }

  function looks(xml) {
    const codes = Object.fromEntries([...tagsIn(xml, "numFmt")].map((m) => [attr(m[1], "numFmtId"), attr(m[1], "formatCode")]));
    const fills = [...tagsIn((first(xml, "fills") || [])[2] || "", "fill")].map((m) => /patternType="solid"/.test(m[2] || "") && !/<(?:\w+:)?fgColor[^>]*(?:rgb="FFFFFFFF"|theme="0")[^>]*>/i.test(m[2]));
    return [...tagsIn((first(xml, "cellXfs") || [])[2] || "", "xf")].map((m) => {
      const id = attr(m[1], "numFmtId");
      return { kind: codes[id] != null ? formatOf(codes[id]) : BUILT(+id), color: !!fills[+attr(m[1], "fillId")] };
    });
  }
  const beside = (path) => path.replace(/([^/]*)$/, "_rels/$1.rels");
  const folder = (path, to) => {
    if (to[0] === "/") return to.slice(1);
    const parts = path.split("/").slice(0, -1);
    for (const p of to.split("/")) if (p === "..") parts.pop(); else if (p !== ".") parts.push(p);
    return parts.join("/");
  };

  // `files` is { path: text }. Gives [{ name, hidden, rows, numbers, links, notes, colored }]: `rows` hold text only,
  // `numbers` is each row's number in Excel, `links` and `notes` are by row and column, `colored` is the numbers of the rows with a color behind a cell.
  function readBook(files) {
    const RELS = (path) => new Map([...tagsIn(files[beside(path)] || "", "Relationship")].map((m) => [attr(m[1], "Id"), { type: attr(m[1], "Type").split("/").pop(), to: attr(m[1], "Target"), out: attr(m[1], "TargetMode") === "External" }]));
    const root = [...RELS("").values()].find((r) => r.type === "officeDocument"), book = root ? folder("", root.to) : "xl/workbook.xml", xml = files[book];
    if (!xml) throw new Error("unknown");
    const rels = RELS(book), part = (type) => { const r = [...rels.values()].find((x) => x.type === type); return (r && files[folder(book, r.to)]) || ""; };
    const strings = [...tagsIn(part("sharedStrings"), "si")].map((m) => textOf(m[2])), styles = looks(part("styles"));
    const from1904 = /^(1|true)$/.test(attr((first(xml, "workbookPr") || [])[1], "date1904"));
    return [...tagsIn((first(xml, "sheets") || [])[2] || "", "sheet")].map((m) => {
      const rel = rels.get(attr(m[1], "r:id") || attr(m[1], "\\w+:id")), path = rel && folder(book, rel.to), sheet = (path && files[path]) || "";
      if (rel && rel.type !== "worksheet") return null; // a chart on a page of its own
      const own = path ? RELS(path) : new Map(), out = { name: attr(m[1], "name"), hidden: /hidden/i.test(attr(m[1], "state")), rows: [], numbers: [], links: {}, notes: {}, colored: [] };
      const setAt = (where, ref, text) => { const { row, col } = refOf(ref); if (text && col >= 0) { where[row] = where[row] || {}; where[row][col] = text; } };
      let count = 0;
      for (const r of tagsIn((first(sheet, "sheetData") || [])[2] || "", "row")) {
        count = +attr(r[1], "r") || count + 1;
        const row = [];
        let col = -1, color = false;
        for (const c of tagsIn(r[2] || "", "c")) {
          const ref = attr(c[1], "r"), type = attr(c[1], "t"), body = c[2] || "", look = styles[+attr(c[1], "s")] || {}, v = unescaped((first(body, "v") || [])[2] || "");
          col = ref ? refOf(ref).col : col + 1;
          if (col < 0 || col > 200) continue;
          const text = type === "s" ? strings[+v] || "" : type === "inlineStr" ? textOf(body) : type === "b" ? (+v ? "TRUE" : "FALSE") : type === "e" ? "" : type === "str" ? v : type === "d" ? v.replace("T", " ").replace(/ 00:00(:00.*)?$/, "") : cellText(v, look.kind, from1904);
          row[col] = text;
          if (look.color && text) color = true;
          const jump = /^\s*HYPERLINK\(\s*"((?:[^"]|"")*)"/i.exec(unescaped((first(body, "f") || [])[2] || ""));
          if (jump) setAt(out.links, letters(col) + count, jump[1].replace(/""/g, '"'));
        }
        if (!row.some((x) => x && x.trim())) continue;
        out.rows.push(Array.from(row, (x) => x || ""));
        out.numbers.push(count);
        if (color) out.colored.push(count);
      }
      for (const l of tagsIn(sheet, "hyperlink")) { const to = own.get(attr(l[1], "r:id")); if (to && to.out) setAt(out.links, attr(l[1], "ref"), to.to); }
      const partsOf = (type, tag) => [...own.values()].filter((x) => x.type === type).flatMap((x) => [...tagsIn(files[folder(path, x.to)] || "", tag)]);
      for (const c of partsOf("comments", "comment")) setAt(out.notes, attr(c[1], "ref"), textOf(c[2]).trim());
      const talk = {}; // newer comments are kept beside an old-style one that only says to update Excel
      for (const c of partsOf("threadedComment", "threadedComment")) (talk[attr(c[1], "ref")] = talk[attr(c[1], "ref")] || []).push(unescaped((first(c[2] || "", "text") || [])[2] || "").trim());
      for (const ref of Object.keys(talk)) setAt(out.notes, ref, talk[ref].join("\n"));
      return out;
    }).filter(Boolean);
  }
  const NEEDED = /^(_rels\/\.rels|xl\/(.*\/)?[^/]+\.(xml|rels))$/i;
  const isNeeded = (name) => NEEDED.test(name) && !/\/(theme|drawings|charts|media|pivot\w*|externalLinks|printerSettings)\//i.test(name);

  const api = { read: readBook, wanted: isNeeded, letters, xml: { tagsIn, attr, unescaped } };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.xlsx = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
