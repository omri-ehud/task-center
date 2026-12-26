// Post on GitHub's address (src/report.js): `node test/report.test.js`.
const assert = require("assert");
const { issueUrl } = require("../src/report.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const parts = (text) => { const r = issueUrl(text), q = new URL(r.url).searchParams; return { ...r, title: q.get("title"), body: q.get("body") }; };
const own = "Task Center 1.0.0, installed\nErrors, newest first (UTC):\n\n";

test("the first line of what happened is the title, and the app's part is kept as it is", () => {
  const r = parts("What happened: It froze\nThen it closed\n\n" + own + "one <anonymous>");
  assert.deepStrictEqual([r.title, r.cut], ["It froze", false]);
  assert.strictEqual(r.body, "It froze\nThen it closed\n\n```\n" + own + "one <anonymous>\n```");
});
test("with nothing typed, or the app's part deleted, it still has a title", () => {
  assert.strictEqual(parts("What happened: \n\n" + own).title, "Problem report");
  assert.deepStrictEqual([parts("רק זה").title, parts("רק זה").body], ["רק זה", "רק זה"]);
  assert.strictEqual(parts("").title, "Problem report");
});
test("a report too long for an address loses its oldest errors and says so", () => {
  const r = parts("What happened: x\n\n" + own + Array.from({ length: 400 }, (_, i) => "error number " + i).join("\n"));
  assert.ok(r.cut && r.url.length <= 6000);
  assert.ok(r.body.includes("error number 0\n") && !r.body.includes("error number 399") && r.body.endsWith("```"));
  const long = parts("ש".repeat(5000));
  assert.ok(long.cut && long.url.length <= 6000 && long.body.startsWith("ש"));
});

console.log(passed + " passed");
