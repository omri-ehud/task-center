// Which logs are deleted from the repo's issues (tools/delete-logs.js),
// against a stand-in for GitHub: `node test/delete-logs.test.js`.
const assert = require("assert");
const { deleteLogs } = require("../tools/delete-logs.js");
const { asComment, withActivity } = require("../src/activity.js");

const NOW = Date.parse("2026-12-29T00:00:00Z"), ago = (days) => new Date(NOW - days * 86400000).toISOString();
const LINES = "12-29 05:01 opened the app, 1.0.0", LOG = asComment("Activity, newest first (UTC):\n\n" + LINES);
const issue = (number, state, more) => ({ number, state, body: "It froze", created_at: ago(1), comments: 1, ...more });
function github(issues, comments) {
  const calls = [];
  const api = async (method, path, body) => {
    if (method !== "GET") { calls.push([method, path, ...(body ? [body.body] : [])]); return null; }
    const page = Number((/[?&]page=(\d+)/.exec(path) || [])[1] || 1), part = (list) => list.slice((page - 1) * 100, page * 100);
    const m = /^issues\/(\d+)(\/comments)?/.exec(path);
    if (!m) return part(issues);
    return m[2] ? part(comments[m[1]] || []) : issues.find((i) => i.number === Number(m[1]));
  };
  return { api, calls, gone: () => calls.filter((c) => c[0] === "DELETE").map((c) => Number(c[1].split("/").pop())) };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("closing an issue deletes its logs, however new, and nothing else", async () => {
  const many = Array.from({ length: 120 }, (_, i) => ({ id: 1000 + i, body: "me too", created_at: ago(0) }));
  const g = github([issue(1, "closed"), issue(2, "closed")], { 1: [{ id: 5, body: "Thanks", created_at: ago(0) }, ...many, { id: 6, body: LOG, created_at: ago(0) }], 2: [{ id: 7, body: LOG, created_at: ago(0) }] });
  await deleteLogs({ api: g.api, issue: 1, now: NOW });
  assert.deepStrictEqual(g.gone(), [6]);
  assert.match(g.calls[1].join(" "), /POST issues\/1\/comments The activity log was deleted/);
});
test("the daily run takes logs over 30 days old, and those on closed issues, but no pull request's", async () => {
  const g = github([issue(1, "open"), issue(2, "closed"), issue(3, "closed", { pull_request: {} })], {
    1: [{ id: 1, body: LOG, created_at: ago(29) }, { id: 2, body: LOG, created_at: ago(31) }],
    2: [{ id: 3, body: LOG, created_at: ago(0) }],
    3: [{ id: 4, body: LOG, created_at: ago(90) }],
  });
  await deleteLogs({ api: g.api, now: NOW });
  assert.deepStrictEqual(g.gone(), [2, 3]);
});
test("a log in the issue's own text is cut, and the owner is told the old version is left", async () => {
  const g = github([issue(1, "closed", { comments: 0, body: withActivity("It froze\n\nand closed", LINES).replace(/\n/g, "\r\n") })], {});
  await deleteLogs({ api: g.api, issue: 1, now: NOW });
  assert.deepStrictEqual(g.calls[0], ["PATCH", "issues/1", "It froze\n\nand closed"]);
  assert.match(g.calls[1][2], /old version/);
});
test("with no logs, nothing is changed or said", async () => {
  const g = github([issue(1, "closed")], { 1: [{ id: 1, body: "Fixed", created_at: ago(40) }] });
  await deleteLogs({ api: g.api, now: NOW });
  assert.deepStrictEqual(g.calls, []);
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
  }
  console.log(passed + " passed");
})();
