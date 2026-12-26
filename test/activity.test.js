// The activity log a report carries (src/activity.js): `node test/activity.test.js`.
const assert = require("assert");
global.window = { TaskCenter: { merge: require("../src/merge.js") } };
const { createActivity, withActivity, splitLog, asComment, holdsLog } = require("../src/activity.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
function start(kept) {
  let saved = kept ? JSON.stringify(kept) : null, edit, state;
  const storage = { getItem: () => saved, setItem: (k, v) => { saved = v; } };
  const log = createActivity({ storage, version: "1.0.0", store: { onEdit: (f) => { edit = f; } }, sync: { onState: (f) => { state = f; } } });
  return { edit, state, lines: () => log.asText().split("\n").map((l) => l.replace(/^\d\d-\d\d \d\d:\d\d /, "")), raw: () => saved };
}

test("a change says which fields, and nothing of what's in them", () => {
  const a = start(), was = { title: "Secret", due: "2026-12-28" };
  a.edit({ c: "items", was: undefined, now: was });
  a.edit({ c: "items", was, now: { title: "Secret two", due: "2026-12-30", "odd key": 1 } });
  a.edit({ c: "ticks", was: undefined, now: { done: true } });
  a.edit({ c: "items", was, now: undefined });
  a.edit({ c: "items", was, now: { ...was } });
  assert.deepStrictEqual(a.lines(), ["removed a task", "ticked a task", "changed a task: title, due", "added a task", "opened the app, 1.0.0"]);
  assert.ok(!/Secret|2026-12-30|odd/.test(a.raw()));
});
test("a sync is one line when it moved something or came back, and a failure keeps only its number", () => {
  const a = start();
  a.state({ mode: "syncing" });
  a.state({ mode: "synced", sent: 0, got: 0 });
  a.state({ mode: "synced", sent: 0, got: 0 });
  a.state({ mode: "error", detail: "GitHub 502: github_pat_abc My task" });
  a.state({ mode: "error", detail: "GitHub 502: again" });
  a.state({ mode: "synced", sent: 1, got: 2 });
  assert.deepStrictEqual(a.lines(), ["synced: sent 1, got 2", "sync stopped: error, GitHub 502", "synced: sent 0, got 0", "opened the app, 1.0.0"]);
});
test("repeats are counted, old lines go, and there are never more than 300", () => {
  const now = Date.now();
  const a = start([{ at: now - 4 * 86400000, what: "too old" }, ...Array.from({ length: 400 }, (_, i) => ({ at: now, what: "line " + i }))]);
  for (let n = 0; n < 3; n++) a.edit({ c: "items", now: {} });
  assert.strictEqual(a.lines()[0], "added a task ×3");
  assert.ok(a.lines().length === 300 && !a.raw().includes("too old"));
});
test("leaving the log out of a report takes only its own lines", () => {
  const log = "12-29 05:04 synced: sent 1, got 0\n12-29 05:01 opened the app, 1.0.0", text = "What happened: x\n\nTask Center 1.0.0";
  const full = withActivity(text, log);
  assert.ok(full.startsWith(text + "\n\nActivity, newest first (UTC):\n\n12-29 05:04"));
  assert.strictEqual(withActivity(full, ""), text);
  assert.strictEqual(withActivity(full, log), full);
  assert.strictEqual(withActivity(full + "\nand this", ""), text + "\n\nand this");
});

test("a log is found in its comment, quoted, or pasted without its mark, and not where it's only mentioned", () => {
  const { log } = splitLog(withActivity("What happened: x", "12-29 05:01 opened the app, 1.0.0"));
  const comment = asComment(log);
  assert.ok(comment.includes("opened the app") && holdsLog(comment));
  assert.ok(holdsLog(log.replace(/\n/g, "\r\n")) && holdsLog("> " + log));
  assert.ok(!holdsLog("The heading Activity, newest first (UTC): is odd") && !holdsLog(""));
});

console.log(passed + " passed");
