// WCAG contrast between each theme's colour tokens in src/styles.css,
// through keel's check: `node test/contrast.test.js`. Text needs 4.5:1,
// "ui" (borders, focus rings, icons, large text) 3:1. A new token pair
// the UI puts together goes in PAIRS.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { contrast } = require("../tools/keel-checks.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}

const css = fs.readFileSync(path.join(__dirname, "..", "src", "styles.css"), "utf8");
const THEMES = Object.fromEntries([...css.matchAll(/^\[data-theme="([a-z]+)"\] \{/gm)].map((m) => [m[1], `[data-theme="${m[1]}"]`]));
const PAIRS = [
  ["ink", "bg"], ["ink", "card"], ["mut", "bg"], ["mut", "card"], ["late", "bg"], ["late", "card"], ["bg", "late"],
  ["mail", "bg"], ["ok", "bg"], ["brand", "bg"], ["on-g", "g"], ["on-lime", "lime"], ["on-coral", "coral"], ["on-head", "head"], ["soft", "head"], ["on-p1", "p1"], ["on-p2", "p2"], ["on-toast", "toast"], ["ok", "card"], ["mail", "card"], ["brand", "card"],
  ["hot", "head", "ui"], ["field", "bg", "ui"], ["field", "card", "ui"],
  // --line only divides rows, so nothing depends on seeing it.
];

test("every theme's pairs pass WCAG AA", () => {
  assert.deepStrictEqual(contrast.check(contrast.themes(css, { base: THEMES.light, themes: THEMES }), PAIRS), []);
});

test("the themes to pick are the ones with colours", () => {
  const start = fs.readFileSync(path.join(__dirname, "..", "src", "start.js"), "utf8");
  const listed = start.match(/const THEMES = \{([\s\S]*?)\};/)[1].match(/"[a-z]+"/g).map((n) => n.slice(1, -1));
  assert.deepStrictEqual(listed.sort(), Object.keys(THEMES).sort());
});

// A small picture in Settings sits inside the page's own theme, so what its theme leaves out would come from there.
test("every theme sets the colours its picture shows", () => {
  for (const [name, sel] of Object.entries(THEMES))
    for (const token of ["bg", "ink", "mut", "head", "on-head", "g", "lime", "field"])
      assert.ok(contrast.block(css, sel)[token], name + " has no --" + token);
});

console.log(passed + " passed");
