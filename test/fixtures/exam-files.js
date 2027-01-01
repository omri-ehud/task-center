// Made-up exam files about the weather, as Word and PDF files, with what real ones do: numbers Word draws itself, options
// side by side, a highlighted copy, a key in a table, English inside Hebrew, a page number on every page. No question here is
// from a real exam.
const { zip } = require("./workbook.js");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
// A paragraph: words, or { t, lit, bold, num: [list, level], head }, or { cells: [words] } for a table's row.
const run = (t, p = {}) => `<w:r><w:rPr>${p.lit ? '<w:highlight w:val="yellow"/>' : ""}${p.bold ? "<w:b/>" : ""}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (p) => (typeof p === "string" ? `<w:p>${run(p)}</w:p>` : `<w:p><w:pPr>${p.head ? '<w:pStyle w:val="Heading1"/>' : ""}${p.num ? `<w:numPr><w:ilvl w:val="${p.num[1]}"/><w:numId w:val="${p.num[0]}"/></w:numPr>` : ""}</w:pPr>${run(p.t, p)}</w:p>`);
const block = (p) => (p.cells ? `<w:tbl><w:tr>${p.cells.map((c) => `<w:tc>${para(c)}</w:tc>`).join("")}</w:tr></w:tbl>` : para(p));
const level = (n, fmt, text) => `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/></w:lvl>`;
const NUMBERS = `<w:numbering><w:abstractNum w:abstractNumId="0">${level(0, "decimal", "%1.")}${level(1, "hebrew1", "%2.")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
const docx = (paras) => zip({ "word/document.xml": `<w:document><w:body>${paras.map(block).join("")}</w:body></w:document>`, "word/numbering.xml": NUMBERS });

// A PDF with English words only, a page for each list of { x, y, t, lit, box, bold }; y from the top. `lit` is a highlight laid
// over the page, `box` one painted under the words, as Word's own PDFs have.
function pdf(pages) {
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", "", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>"], kids = [];
  const put = (s) => objs.push(s);
  for (const page of pages) {
    const body = page.map((l) => `${l.box ? `q 1 1 0 rg ${l.x} ${797 - l.y} ${l.t.length * 7} 14 re f Q\n` : ""}BT /F${l.bold ? 2 : 1} 12 Tf ${l.x} ${800 - l.y} Td (${l.t.replace(/([()\\])/g, "\\$1")}) Tj ET`).join("\n");
    put(`<</Length ${body.length}>>\nstream\n${body}\nendstream`);
    const at = objs.length, notes = [];
    for (const l of page.filter((x) => x.lit)) {
      const a = l.x, b = l.x + l.t.length * 7, lo = 797 - l.y, hi = 811 - l.y;
      put(`<</Type/Annot/Subtype/Highlight/Rect[${a} ${lo} ${b} ${hi}]/QuadPoints[${a} ${hi} ${b} ${hi} ${a} ${lo} ${b} ${lo}]/C[1 1 0]/F 4>>`);
      notes.push(objs.length + " 0 R");
    }
    put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${at} 0 R/Annots[${notes.join(" ")}]>>`);
    kids.push(objs.length + " 0 R");
  }
  objs[1] = `<</Type/Pages/Count ${kids.length}/Kids[${kids.join(" ")}]>>`;
  let out = "%PDF-1.4\n";
  const at = objs.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; }), xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

// [words, options, the marked one]
const HE = [
  ["איזה גז הוא רוב האוויר?", ["חמצן", "חנקן", "ארגון", "פחמן דו־חמצני"], 1],
  ["באיזו שכבה מתרחש רוב מזג האוויר?", ["טרופוספרה (Troposphere)", "סטרטוספרה", "מזוספרה", "תרמוספרה"], 0],
  ["איזה ענן אינו נוצר נמוך?", ["סטרטוס", "קומולוס", "צירוס", "נימבוסטרטוס"], 2],
  ["מה מודד לחץ אוויר?", ["מדחום", "ברומטר", "מד רוח", "מד גשם"], 1],
];
const EN = [
  ["What measures wind speed?", ["Barometer", "Anemometer", "Hygrometer", "Altimeter"], 1],
  ["Which cloud brings thunder?", ["Cirrus", "Stratus", "Cumulonimbus", "Altocumulus"], 2],
  ["Which of these is not a kind of rain or snow?", ["Hail", "Sleet", "Dew", "Drizzle"], 2],
  ["In which layer does most weather happen?", ["Troposphere", "Stratosphere", "Mesosphere", "Thermosphere"], 0],
  ["Look at the figure. Which front is it?", ["Cold", "Warm", "Stationary", "Occluded"], 0],
];
// Word numbers these itself, so no number is in the words.
const heDoc = (lit) => docx(["אקלים, בוחן אמצע תשפ\"ה, מועד א", "במבחן 4 שאלות", ...HE.flatMap(([t, o, right]) => [{ t, num: [1, 0] }, ...o.map((x, n) => ({ t: x, num: [1, 1], lit: lit && n === right }))])]);
// The third question's options stand side by side, and the last gap is too narrow to tell. `lit` marks the answers.
function enPdf(lit, list = EN) {
  const first = [{ x: 200, y: 40, t: "Weather and Climate, midterm 2024, first sitting" }, { x: 60, y: 60, t: list.length + " questions" }], second = [], line = (page, x, t, on) => page.push({ x, y: 90 + page.length * 18, t, lit: on });
  list.forEach(([t, o, right], i) => {
    const page = i < 3 ? first : second;
    line(page, 60, `${i + 1}. ${t}`);
    if (i !== 2) o.forEach((x, n) => line(page, 80, `${"ABCD"[n]}. ${x}`, lit && n === right));
    else { line(page, 80, `A. ${o[0]}`); page.push({ ...page[page.length - 1], x: 200, t: `B. ${o[1]}` }); line(page, 80, `C. ${o[2]} D. ${o[3]}`); }
  });
  [first, second].forEach((p, i) => p.push({ x: 300, y: 780, t: String(i + 1) }));
  return pdf([first, second]);
}
// Two columns with a title across them, the answers marked as `how` says: "lit", "box" or "bold". `all` highlights every line too.
function enColumns(how, all) {
  const at = [60, 330].map((x) => ({ x, y: 80 })), page = [{ x: 180, y: 40, t: "Weather and Climate, midterm 2022, first sitting" }];
  EN.slice(0, 4).forEach(([t, o, right], i) => { const c = at[i >> 1]; [`${i + 1}. ${t.slice(0, 40)}`, ...o.map((x, n) => `${"ABCD"[n]}. ${x}`)].forEach((words, n) => page.push({ x: c.x, y: (c.y += 18), t: words, lit: !!all, ...(n === right + 1 ? { [how]: true } : {}) })); });
  return pdf([page]);
}
const enKey = () => docx(["Answer key, 2024, first sitting", ...EN.map(([, , right], i) => ({ cells: [String(i + 1), "ABCD"[right]] }))]);
// An exam of [words, options, the marked one], and a key alone. `title` says which exam it is.
const examDoc = (title, list, lit) => docx([title, ...list.flatMap(([t, o, right]) => [{ t, num: [1, 0] }, ...o.map((x, n) => ({ t: x, num: [1, 1], lit: lit && n === right }))])]);
const keyDoc = (title, picks) => docx([title, ...picks.map((x, i) => ({ cells: [String(i + 1), "ABCD"[x]] }))]);
const SYLLABUS = [
  ["The atmosphere", "Gases of the air, its layers, the troposphere"],
  ["Clouds and rain", "Cirrus, stratus and cumulonimbus clouds, thunder, snow and hail"],
  ["Measuring weather", "Barometer, anemometer, wind speed, pressure"],
];
const syllabus = () => docx(SYLLABUS.flatMap(([t, words]) => [{ t, head: true }, words]));

// The first questions as a scanner gives them: a PDF with a picture of a page and no words. The browser `page` draws it: gray paper,
// a little askew, and a scratch over one word so that it's hard to read.
async function scanPdf(page, list = HE.slice(0, 3), title = "") {
  const jpg = Buffer.from(await page.evaluate(async ([list, title]) => {
    await document.fonts.load("500 32px Rubik", "אבג");
    const c = document.createElement("canvas"), pen = c.getContext("2d");
    c.width = 1654;
    c.height = 1400;
    pen.fillStyle = "#eceae4";
    pen.fillRect(0, 0, c.width, c.height);
    pen.rotate(0.008);
    pen.fillStyle = "#222";
    pen.direction = "rtl";
    pen.font = "500 32px Rubik";
    let y = 130;
    const say = (words, x) => pen.fillText(words, x, y);
    if (title) { say(title, 1480); y += 90; }
    for (const [i, [t, o]] of list.entries()) {
      say(i + 1 + ".", 1480);
      say(t, 1420);
      o.forEach((x, n) => { y += 54; say("אבגד"[n] + ".", 1420); say(x, 1360); if (i === 1 && n === 2) { pen.lineWidth = 7; pen.strokeStyle = "#222"; pen.beginPath(); pen.moveTo(1362, y - 20); pen.lineTo(1360 - pen.measureText(x).width, y - 2); pen.stroke(); } });
      y += 90;
    }
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }, [list, title]), "base64").toString("latin1"), draw = "q 595 0 0 504 0 0 cm /I Do Q";
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Count 1/Kids[3 0 R]>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 504]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>", `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`, `<</Type/XObject/Subtype/Image/Width 1654/Height 1400/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n${jpg}\nendstream`];
  let out = "%PDF-1.4\n";
  const at = objs.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; }), xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

module.exports = { scanPdf, docx, pdf, heDoc, enPdf, enColumns, enKey, syllabus, examDoc, keyDoc, HE, EN, SYLLABUS };
