// Lines from the words found in pictures of pages: `node test/scanlines.test.js`. The places are made up, as scanwork.js gives them.
const assert = require("assert");
const S = require("../src/scanlines.js"), R = require("../src/examread.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}

// A page from rows of [y, [right edge, word], ...], a word 14 dots a letter. "_" is a mark nobody could read.
const TALL = 26, page = (rows, more = {}) => {
  const words = [], gaps = [];
  for (const [y, ...its] of rows) for (const [to, text, sure = 1] of its) { const box = { x: to - Math.max(24, text.length * 14), y, to, end: y + TALL }; if (text === "_") gaps.push(box); else words.push({ ...box, text, sure, dy: 0 }); }
  return { words, gaps, tall: TALL, page: 1, per: 2.78, left: 0, top: 0, width: 1654, ...more };
};
const row = (y, right, text) => { const out = [y]; let to = right; for (const w of text.split(" ")) { out.push([to, w]); to -= Math.max(24, w.length * 14) + 10; } return out; };
// A question with its number at 1450 and its options' marks at 1370.
const HE = [["איזה גז הוא רוב האוויר?", ["חמצן", "חנקן", "ארגון", "מימן"]], ["מה מודד לחץ אוויר?", ["מדחום", "ברומטר", "מד רוח", "מד גשם"]], ["איזה ענן נוצר גבוה?", ["סטרטוס", "קומולוס", "צירוס", "נימבוס"]]];
function exam(marks, at = [1450, 1370]) {
  const rows = [];
  let y = 100;
  HE.forEach(([t, o], i) => {
    const [n, ...m] = marks[i];
    rows.push([...row(y, at[0] - 50, t), ...(n ? [[at[0], n]] : [])]);
    o.forEach((x, k) => { y += 40; rows.push([...row(y, at[1] - 50, x), ...(m[k] ? [[at[1], m[k]]] : [])]); });
    y += 70;
  });
  return rows;
}
const texts = (pages, known) => S.linesOf(pages, known).map((l) => l.text);
const right = HE.flatMap(([t, o], i) => [`${i + 1}. ${t}`, ...o.map((x, k) => `${"אבגד"[k]}. ${x}`)]);
const isRight = (marks, at) => assert.deepStrictEqual(texts([page(exam(marks, at))]), right);

test("lines come in order, each with its mark", () => isRight([["1.", "א.", "ב.", "ג.", "ד."], [".2", "א.", "ב.", "ג.", "ד."], ["3.", "א.", "ב.", "ג.", "ד."]]));
test("a mark that was read wrong, or not at all, is told by where it stands", () => isRight([["1.", "א.", "_", "7.", "ד."], ["_", "א.", "ב.", "ב.", "ד."], ["3.", "א.", "_", "ג.", "ד."]]));
test("options numbered like the questions stay options", () => {
  const lines = S.linesOf([page(exam([["1.", "1.", "2.", ".3", "4."], ["2.", "19", "2.", "3.", ".4"], ["3.", "1.", "_", "3.", "4."]]))]), { qs } = R.readFile({ name: "a.pdf", lines });
  assert.deepStrictEqual(qs.map((q) => [q.n, q.t, q.o.map((x) => x.text)]), HE.map(([t, o], i) => [i + 1, t, o]));
});
test("two words that nearly touch stay two", () => {
  const rows = exam([["1.", "א.", "ב.", "ג.", "ד."], ["2.", "א.", "ב.", "ג.", "ד."], ["3.", "א.", "ב.", "ג.", "ד."]]);
  rows.push([900, [1320, "רוח"], [1277, "חזקה"]]);
  assert.strictEqual(texts([page(rows)]).at(-1), "רוח חזקה");
});
test("a line that's at the end of every page is left out, though it's never read the same", () => {
  const foot = ["כל הזכויות שמורות למחבר הבחינה", "כל הזכויות שמורזת למחבר הבחינה", "כל הזכויזת שמורות למחבר הבחיגה"], marks = [["1.", "א.", "ב.", "ג.", "ד."], ["2.", "א.", "ב.", "ג.", "ד."], ["3.", "א.", "ב.", "ג.", "ד."]];
  assert.ok(!texts(foot.map((f, i) => page([...exam(marks), row(2200, 1400, f)], { page: i + 1 }))).some((t) => /כל הז/.test(t)));
});
test("a word read with a look-alike letter is put right only by words that are known", () => {
  const known = new Set(["המוח", "רוח"]);
  assert.deepStrictEqual(["המוה", "ררח", "חמצן", "והמוה"].map((w) => S.alike(w, known)), ["המוח", "רוח", "חמצן", "והמוח"]);
  assert.strictEqual(texts([page([row(100, 1400, "איפה המוה נמצא")])])[0], "איפה המוה נמצא");
});
test("a line says which of its words were hard to read", () => {
  const [l] = S.linesOf([page([[100, [1400, "מד"], [1350, "רוה", 0.3]]])]);
  assert.deepStrictEqual(l.faint, ["רוה"]);
});
test("a question with a word that was hard to read waits for a check, and the others don't", () => {
  const rows = exam([["1.", "א.", "ב.", "ג.", "ד."], ["2.", "א.", "ב.", "ג.", "ד."], ["3.", "א.", "ב.", "ג.", "ד."]]);
  rows.find((r) => r.some((w) => w[1] === "ברומטר")).find((w) => w[1] === "ברומטר")[2] = 0.3;
  const files = [R.readFile({ name: "a.pdf", lines: S.linesOf([page(rows)]) })], { qs } = R.putTogether(R.pairUp(files)[0], files);
  assert.deepStrictEqual(qs.map((q) => [q.doubt, q.faint]), [[[], undefined], [["words"], ["ברומטר"]], [[], undefined]]);
});

console.log(passed + " passed");
