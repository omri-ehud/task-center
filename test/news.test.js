// Every line of What's new reads in every language: `node test/news.test.js`.
// The page takes its lines from CHANGELOG.md, and src/lang/news.json has
// what each says in Hebrew, and in English where that's shorter. A note in
// changes/ needs its entry too, or the release it's in shows in English.
const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
global.window = {};
require("../src/keel/changelog.js");
const { parse } = window.Keel.changelog;
const words = JSON.parse(read("src/lang/news.json"));
const notes = fs.readdirSync(path.join(ROOT, "changes")).filter((f) => f.endsWith(".md") && f !== "README.md");
const linesOf = (md) => parse(md).flatMap((e) => e.sections.flatMap((s) => s.items));
const lines = [...linesOf(read("CHANGELOG.md")), ...notes.flatMap((f) => linesOf("## [Unreleased]\n" + read("changes/" + f)))];

test("every line of the changelog and of changes/ is in src/lang/news.json", () => {
  assert.ok(lines.length > 40);
  assert.deepStrictEqual(lines.filter((l) => !words[l]), [], "add each of these lines to src/lang/news.json with its Hebrew, as \"he\"");
});

test("every entry has its Hebrew, in Hebrew letters, and a title that fits", () => {
  for (const [line, w] of Object.entries(words)) {
    assert.ok(/[\u0590-\u05ff]/.test(w.he || ""), "no Hebrew for: " + line);
    assert.ok(Object.keys(w).every((k) => ["en", "he"].includes(k)), line);
    for (const text of Object.values(w)) assert.ok(text.length <= 170, "too long to read at a glance: " + text);
  }
});

console.log(passed + " passed");
