// What a link that fills in the add form may hold: `node test/addlink.test.js`.
const assert = require("assert");
const { readAdd } = require("../src/addlink.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message.replace(/\n/g, "\n    ")); }
}
const values = (q) => readAdd("#add?" + q).values, bad = (q) => readAdd("#add?" + q).bad;

test("only #add? is such a link", () => {
  for (const h of ["", "#add", "#settings", "#exam/add?title=a", "#connect=abc", null]) assert.strictEqual(readAdd(h), null);
});
test("reads every part, in both languages", () => {
  assert.deepStrictEqual(values("title=Dentist&date=2027-01-05&time=10:30&category=Health&note=Bring%0Athe%20form&link=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1&board=other&tag=Errand&priority=2"),
    { title: "Dentist", date: "2027-01-05", time: "10:30", category: "Health", note: "Bring\nthe form", link: "https://example.com/a?b=1", board: "other", tag: "Errand", priority: "2" });
  assert.deepStrictEqual(values("title=" + encodeURIComponent("רופא שיניים & צילום")), { title: "רופא שיניים & צילום" });
  assert.strictEqual(values("title=Buy+milk").title, "Buy milk");
});
test("names what it can't use and keeps the rest", () => {
  for (const [q, k] of [["date=2027-02-31", "date"], ["date=tomorrow", "date"], ["date=2027-01-05&time=25:00", "time"], ["time=10:30", "time"], ["link=javascript:alert(1)", "link"], ["link=http://example.com", "link"], ["priority=9", "priority"], ["title=" + "a".repeat(301), "title"]])
    assert.deepStrictEqual(bad(q), [k], q);
  assert.strictEqual(values("title=A&date=2027-02-31").title, "A");
});
test("ignores words it doesn't know, and broken codes", () => {
  assert.deepStrictEqual(readAdd("#add?title=A&later=1&__proto__=x"), { values: { title: "A" }, bad: [] });
  assert.doesNotThrow(() => readAdd("#add?title=%E0%A4%A"));
});
console.log(passed + " passed");
