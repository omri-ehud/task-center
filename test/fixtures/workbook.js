// A made-up Excel file, with what real ones do: a title row above the headings, a ✔ column, times needed
// as text, dates kept as numbers, colors, links, comments, and a sheet that repeats another one.
const zlib = require("zlib");

// A .zip of { name: text }, packed or stored as it is.
function zip(files, pack = true) {
  const parts = [], index = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), body = pack ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name), head = Buffer.alloc(30), dir = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(pack ? 8 : 0, 8); head.writeUInt16LE(n.length, 26);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(pack ? 8 : 0, 10); dir.writeUInt32LE(body.length, 20); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(at, 42);
    parts.push(head, n, body);
    index.push(dir, n);
    at += 30 + n.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...index, end]));
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
// Days as Excel counts them, from 30 December 1899.
const day = (iso) => (Date.parse(iso + "Z") - Date.UTC(1899, 11, 30)) / 864e5;
// The look numbers: 1 a day, 2 a day whose cell has a color, 3 a day and time.
const STYLES = `<styleSheet><numFmts count="2"><numFmt numFmtId="170" formatCode="dd/MM/yyyy"/><numFmt numFmtId="171" formatCode="dd/MM/yyyy\\ hh:mm"/></numFmts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFE08A"/></patternFill></fill></fills><cellXfs count="4"><xf numFmtId="0" fillId="0"/><xf numFmtId="170" fillId="0"/><xf numFmtId="170" fillId="2"/><xf numFmtId="171" fillId="0"/></cellXfs></styleSheet>`;
const HEAD = ["✔", "Task Name", "Description", "Deadline", "Estimation", "Tags"];
const DONE = [
  [true, "Essay outline", "Find three sources", [day("2026-12-20"), 1], "2-3h", "🎓 Studies, Essay"],
  [true, "Essay outline", "Write the first page", [day("2026-12-20"), 2], "<1h", "🎓 Studies"],
  [true, "Wörter üben", "Kapitel 4 & 5", [day("2026-12-21T23:00"), 1], "1h", "German"],
];
const OPEN = [
  [false, "לקרוא מאמר", "עמודים 1-10\nלסכם", [day("2027-01-04"), 1], "1-2h", "🎓 Studies"],
  [false, "Повторить слова", "", [day("2027-01-05T09:30"), 3], "", "Russian, Words"],
  [false, "=1+1 <b>", "", null, "30m", ""],
];

// { path: text }, as in an .xlsx. Words are kept once in a list of their own, as Excel does.
function workbook() {
  const words = [], word = (s) => { if (!words.includes(s)) words.push(s); return words.indexOf(s); };
  const cell = (v, ref) => v === null || v === "" ? "" : typeof v === "boolean" ? `<c r="${ref}" t="b"><v>${+v}</v></c>` : Array.isArray(v) ? `<c r="${ref}" s="${v[1]}"><v>${v[0]}</v></c>` : `<c r="${ref}" t="s"><v>${word(v)}</v></c>`;
  const sheet = (rows, more = "") => `<worksheet xmlns:r="r"><sheetData>${rows.map((r, n) => `<row r="${n + 1}"${n === 3 ? ' hidden="1"' : ""}>${r.map((v, c) => cell(v, "ABCDEFGH"[c] + (n + 1))).join("")}</row>`).join("")}</sheetData>${more}</worksheet>`;
  const rels = (list) => `<Relationships>${list.map(([type, to, out], n) => `<Relationship Id="rId${n + 1}" Type="http://x/${type}" Target="${to}"${out ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
  const names = ["Thesis", "Plan", "Finished"];
  const files = {
    "_rels/.rels": rels([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `<workbook xmlns:r="r"><sheets>${names.map((n, k) => `<sheet name="${n}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rels([["worksheet", "worksheets/sheet1.xml"], ["worksheet", "worksheets/sheet2.xml"], ["worksheet", "worksheets/sheet3.xml"], ["sharedStrings", "sharedStrings.xml"], ["styles", "styles.xml"]]),
    "xl/worksheets/sheet1.xml": sheet([["", "My thesis"], ["✔", "Task Name", "Description", "Estimation", "Who"], [false, "Pick a topic", "", "2h", "Dana"], [true, "Meet the advisor", "Bring questions", "1h", ""]]),
    "xl/worksheets/sheet2.xml": sheet([["", "My plan"], HEAD, ...DONE, ...OPEN, ["", "", "a row with no title"]], `<hyperlinks><hyperlink ref="B6" r:id="rId1"/></hyperlinks>`),
    "xl/worksheets/_rels/sheet2.xml.rels": rels([["hyperlink", "https://example.com/paper?a=1&amp;b=2", true], ["comments", "../comments1.xml"]]),
    "xl/comments1.xml": `<comments><commentList><comment ref="B7"><text><r><t>Ask the </t></r><r><t>teacher</t></r></text></comment></commentList></comments>`,
    "xl/worksheets/sheet3.xml": sheet([HEAD, ...DONE]),
    "xl/styles.xml": STYLES,
  };
  files["xl/sharedStrings.xml"] = `<sst>${words.map((w) => `<si><t xml:space="preserve">${esc(w)}</t></si>`).join("")}</sst>`;
  return files;
}

module.exports = { zip, workbook };
