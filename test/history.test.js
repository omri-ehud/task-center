// What changed between two versions, and taking one change back out
// (src/history.js): `node test/history.test.js`.
const assert = require("assert");
const { compare, back } = require("../src/history.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const about = (id, d) => ({ title: (d.mine && d.mine.title) || d.title, due: (d.mine && d.mine.due) || d.due });
const v = (items, ticks = {}) => ({ items, ticks });
const kinds = (a, b) => compare(a, b, about).map((c) => c.kind + " " + c.id);

test("every kind of change is named, and nothing is said about what stayed", () => {
  const x = { title: "x", due: "2027-01-01" };
  assert.deepStrictEqual(kinds(v({ x }), v({ x })), []);
  assert.deepStrictEqual(kinds(v({ x }), v({ y: x })), ["removed x", "added y"]);
  assert.deepStrictEqual(kinds(v({ x }), v({ x: { ...x, mine: { title: "z" } } })), ["renamed x"]);
  assert.deepStrictEqual(kinds(v({ x }), v({ x: { ...x, due: "2027-01-02" } })), ["date x"]);
  assert.deepStrictEqual(kinds(v({ x }), v({ x: { ...x, note: "n" } })), ["edited x"]);
  assert.deepStrictEqual(kinds(v({ x }), v({ x: { ...x, due: "2027-01-08", lastDone: "2027-01-01" } })), ["done x"]);
  assert.deepStrictEqual(kinds(v({ x }), v({ x: { ...x, calPending: { from: "a" } } })), []);
});
test("ticks, a past exam's tick and score, and no second line for a removed task's tick", () => {
  const x = { title: "x" }, e = { title: "Exam", pastExams: [{ id: "p", title: "2025" }] }, done = { done: true };
  assert.deepStrictEqual(kinds(v({ x }), v({ x }, { x: done })), ["ticked x"]);
  assert.deepStrictEqual(kinds(v({ x }, { x: done }), v({ x })), ["unticked x"]);
  assert.deepStrictEqual(kinds(v({ x }, { x: done }), v({})), ["removed x"]);
  assert.deepStrictEqual(kinds(v({ e }), v({ e }, { p: done })), ["ticked p"]);
  assert.deepStrictEqual(kinds(v({ e }, { p: done }), v({ e }, { p: { done: true, score: "90" } })), ["score p"]);
  assert.strictEqual(compare(v({ e }), v({ e }, { p: done }), about)[0].past, "2025");
  assert.deepStrictEqual(kinds(v({ x }), v({ x }, { gone: done })), []);
});
test("taking a change out keeps what was edited since, inside the person's own edits too", () => {
  assert.deepStrictEqual(back({ title: "b", due: "2", note: "later" }, { title: "b", due: "1" }, { title: "b", due: "2" }), { title: "b", due: "1", note: "later" });
  assert.deepStrictEqual(back({ mine: { title: "z", note: "later" } }, { mine: { title: "y" } }, { mine: { title: "z" } }), { mine: { title: "y", note: "later" } });
  assert.deepStrictEqual(back({ a: 1, mine: { title: "z" } }, { a: 1 }, { a: 1, mine: { title: "z" } }), { a: 1 });
});

console.log(passed + " passed");
