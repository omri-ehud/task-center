// Reading Excel files: `node test/xlsx.test.js`. The file is made up, in
// fixtures/workbook.js.
process.env.TZ = "Asia/Jerusalem";
const assert = require("assert");
const { unzip, decode, guess, readSheet, repeats } = require("../src/formats.js");
const xlsx = require("../src/xlsx.js");
const { zip, workbook } = require("./fixtures/workbook.js");

const NOW = new Date("2026-12-29T09:10");
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const open = async (files) => xlsx.read(Object.fromEntries((await unzip(zip(files), { also: xlsx.wanted, most: 1e6 })).map((f) => [f.name, decode(f.bytes)])));

(async () => {
  await test("every sheet gives its cells as Excel shows them", async () => {
    const [thesis, plan, finished] = await open(workbook());
    assert.deepStrictEqual([thesis.name, plan.name, finished.name], ["Thesis", "Plan", "Finished"]);
    assert.deepStrictEqual(plan.rows[2], ["TRUE", "Essay outline", "Find three sources", "2026-12-20", "2-3h", "🎓 Studies, Essay"]);
    assert.strictEqual(plan.rows[4][3], "2026-12-21", "an hour the cell doesn't show");
    assert.strictEqual(plan.rows[6][3], "2027-01-05 09:30");
    assert.strictEqual(plan.rows[5][2], "עמודים 1-10\nלסכם");
    assert.deepStrictEqual([plan.colored, thesis.colored], [[4], []]);
  });
  await test("the headings are found under a title row, and nothing of a task is lost", async () => {
    const [thesis, plan] = await open(workbook()), how = guess(plan.rows), got = readSheet(plan, how, { now: NOW });
    assert.strictEqual(how.head, 1);
    assert.deepStrictEqual(how.map.slice(0, 6), ["done", "title", "note", "date", "estimate", "tags"]);
    assert.strictEqual(got.blank, 1);
    assert.deepStrictEqual(got.tasks.map((x) => [x.title, x.due || "", x.takes || "", !!x.done, x.tags || []]), [
      ["Essay outline", "2026-12-20", "2-3h", true, ["🎓 Studies", "Essay"]],
      ["Essay outline", "2026-12-20", "<1h", true, ["🎓 Studies"]],
      ["Wörter üben", "2026-12-21", "1h", true, ["German"]],
      ["לקרוא מאמר", "2027-01-04", "1-2h", false, ["🎓 Studies"]],
      ["Повторить слова", "2027-01-05T09:30", "", false, ["Russian", "Words"]],
      ["=1+1 <b>", "", "30m", false, []],
    ]);
    assert.strictEqual(got.tasks[3].url, "https://example.com/paper?a=1&b=2");
    assert.match(got.tasks[4].note, /Ask the teacher/);
    const other = readSheet(thesis, guess(thesis.rows), { now: NOW }).tasks[0];
    assert.match(other.note, /Who: Dana/, "a column with no place of its own goes in the note");
  });
  await test("a sheet that only repeats another one is noticed", async () => {
    const [thesis, plan, finished] = await open(workbook());
    assert.ok(repeats(finished.rows.slice(1), plan.rows));
    assert.ok(!repeats(thesis.rows.slice(2), plan.rows));
  });
  await test("what isn't a workbook is refused, and an odd one doesn't stop it", async () => {
    await assert.rejects(open({ "xl/other.xml": "<a/>" }), /unknown/);
    const files = workbook();
    delete files["xl/styles.xml"];
    delete files["xl/worksheets/sheet3.xml"];
    files["xl/worksheets/sheet1.xml"] = "<x:worksheet><x:sheetData><x:row><x:c t='inlineStr'><x:is><x:t>Title</x:t></x:is></x:c></x:row><x:row><x:c t='str'><x:v>A &amp;amp; B</x:v></x:c></x:row></x:sheetData></x:worksheet>";
    const [first, , gone] = await open(files);
    assert.deepStrictEqual([first.rows, gone.rows], [[["Title"], ["A &amp; B"]], []]);
  });
  console.log(passed + " passed");
})();
