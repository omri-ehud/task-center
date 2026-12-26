// tools/tasks.js, what the Claude skills read and change tasks with, against
// the stand-in for GitHub, beside the app's own sync: `node test/tasks-tool.test.js`.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { hub } = require("./fixtures/fake-github.js");

global.window = { addEventListener() {} };
window.TaskCenter = {};
const { main } = require("../tools/tasks.js");
require("../src/keel/github.js");
require("../src/keel/qr.js");
window.Keel.syncguard = require("../src/keel/syncguard.js");
window.TaskCenter.merge = require("../src/merge.js");
window.TaskCenter.repeat = require("../src/repeat.js");
require("../src/sync.js");
const { createStore, createSync } = window.TaskCenter;
const real = window.Keel.github;

const NOW = new Date("2026-12-29T07:10:00Z");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tasks-tool-"));
// The stand-in read and written as the clone is: the app's syncs go to the same one.
const through = (h) => () => ({
  open: async () => {},
  head: async () => h.head,
  at: async (sha) => {
    const t = h.trees[h.commits[sha].tree], json = (f) => JSON.parse(h.blobs[t[f]] || "{}");
    window.Keel.syncguard.guardFormat(json("task-center.json").format, 1, "test");
    return window.TaskCenter.tidy(Object.fromEntries(["items", "ticks", "meta", "awaiting", "skipped", "past", "exams"].map((c) => [c, json("tasks/" + c + ".json")])));
  },
  commit: (files, parent) => real.client({ token: "x", owner: "me", repo: "data", branch: "main" }, { fetch: h.fetch }).commitFiles(files, "m", { parent }),
});
const run = (h, ...args) => main(args, { open: through(h), now: NOW });
function apply(h, ops, from, ...flags) {
  const f = path.join(dir, "ops.json");
  fs.writeFileSync(f, JSON.stringify({ from, ops }));
  return run(h, "apply", f, ...flags);
}
const start = (files) => hub({ start: { "task-center.json": '{"format":1}', ...Object.fromEntries(Object.entries(files).map(([c, d]) => ["tasks/" + c + ".json", JSON.stringify(d)])) } });
function device(h) {
  const m = new Map(), storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const store = createStore({ key: "d", storage });
  const sync = createSync({ store, storage, github: { ...real, client: (cfg) => real.client(cfg, { fetch: h.fetch }) } });
  return { store, sync, set: (p, v) => store.doc(p).set(v), join: () => sync.connect({ token: "x", repo: "data" }) };
}
const says = (re) => (e) => re.test(e.message);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("read gives each task as the app shows it, and keeps Moodle's own date beside the person's", async () => {
  const h = start({
    items: {
      a: { title: "Set 6", type: "assignment", due: "2027-01-07T20:00", mine: { due: "2027-01-05", url: null }, url: "https://example.org/" },
      d: { title: "Boss", tab: "idleon", cat: "daily" },
      w: { title: "Shop", tab: "idleon", repeat: "weekly", due: "2026-12-20" },
      r: { title: "Bins", tab: "other", repeat: "weekly", due: "2026-12-28" },
      o: { title: "Quiz", type: "quiz", opens: "2027-01-01T10:00" },
      s: { title: "Lab", type: "assignment", moodleDone: true },
    },
    ticks: { d: { done: true, at: "2026-12-28T10:00:00Z" }, w: { done: true, at: "2026-12-28T10:00:00Z" } },
  });
  const got = await run(h, "read"), by = Object.fromEntries(got.items.map((i) => [i.id, i]));
  assert.strictEqual(got.head, h.head);
  assert.deepStrictEqual([by.a.due, by.a.stored, by.a.url], ["2027-01-05", { due: "2027-01-07T20:00", url: "https://example.org/" }, undefined]);
  assert.strictEqual(by.d.done, false, "a daily ticked before the last reset is open");
  assert.deepStrictEqual([by.w.done, by.w.due], [true, "2027-01-03"]);
  assert.deepStrictEqual(["a", "r", "o", "s"].map((k) => by[k].can), ["tick", "next date", "locked", "submitted"]);
});

test("the Welcome board's tasks aren't read as the person's, and a removed one isn't kept in skipped", async () => {
  const h = start({ items: { a: { title: "Bins", tab: "other" }, "w-tick": { title: "Tick this task", tab: "bwelcome", step: "first" }, b: { title: "Mine", tab: "bwelcome" } } });
  assert.deepStrictEqual((await run(h, "read")).items.map((i) => i.id), ["a", "b"]);
  await apply(h, [{ op: "remove", id: "w-tick" }], h.head);
  assert.deepStrictEqual([Object.keys(h.tasks("items")).sort(), Object.keys(h.tasks("skipped") || {})], [["a", "b"], []]);
});

test("a task added here reaches the app, and one the app adds meanwhile stays", async () => {
  const h = start({ items: {} }), a = device(h);
  await a.join();
  const { head } = await run(h, "read");
  await a.set("items/x", { title: "From the app" });
  await a.sync.now();
  const got = await apply(h, [{ op: "set", path: "items/o-bill", data: { title: "לשלם חשבון", tab: "other", type: "bill" } }], head);
  assert.deepStrictEqual([got.written, got.kept], [true, []]);
  await a.sync.now();
  assert.deepStrictEqual(Object.keys(a.store.all().items).sort(), ["o-bill", "x"]);
  assert.strictEqual(a.store.all().items["o-bill"].title, "לשלם חשבון");
});

test("the app writing in the middle is merged, not written over", async () => {
  const h = start({ items: { x: { title: "x" } } }), a = device(h);
  await a.join();
  await a.set("items/y", { title: "y" });
  h.before = () => a.sync.now();
  await apply(h, [{ op: "merge", path: "items/x", data: { note: "n" } }]);
  assert.deepStrictEqual(h.tasks("items"), { x: { title: "x", note: "n" }, y: { title: "y" } });
});

test("what the person changed since the read wins, and the answer says so", async () => {
  const h = start({ items: { x: { title: "x", due: "2027-01-01" }, z: { title: "z" } } }), a = device(h);
  await a.join();
  const { head } = await run(h, "read");
  await a.set("items/x", { title: "x", due: "2027-02-02" });
  await a.set("items/z", { title: "z", note: "keep me" });
  await a.sync.now();
  const got = await apply(h, [{ op: "merge", path: "items/x", data: { due: "2027-01-09", flag: "Draft" } }, { op: "delete", path: "items/z" }], head);
  assert.deepStrictEqual(h.tasks("items"), { x: { title: "x", due: "2027-02-02", flag: "Draft" }, z: { title: "z", note: "keep me" } });
  assert.deepStrictEqual(got.kept, ["merge items/x", "delete items/z"]);
});

test("done ticks a task, moves a repeating one on, and refuses what can't be ticked", async () => {
  const h = start({ items: {
    t: { title: "t", tab: "other" },
    r: { title: "Rent", tab: "other", source: "chat", repeat: "monthly", due: "2026-12-31", eventId: "e", subtasks: { a: { title: "s", n: 1, done: "2026-12-01T00:00:00Z" } } },
    p: { title: "Podcast", waitingFor: "the podcast" },
  } });
  await apply(h, [{ op: "done", id: "t" }, { op: "done", id: "r" }]);
  assert.deepStrictEqual(h.tasks("ticks"), { t: { done: true, at: NOW.toISOString() } });
  const { r } = h.tasks("items");
  assert.deepStrictEqual([r.due, r.lastDone, r.subtasks, !!r.calPending], ["2027-01-31", "2026-12-29", { a: { title: "s", n: 1 } }, true]);
  await assert.rejects(apply(h, [{ op: "done", id: "p" }]), says(/locked/));
  await apply(h, [{ op: "undone", id: "t" }]);
  assert.deepStrictEqual(h.tasks("ticks"), {});
});

test("a done that had to wait counts from when it was done, and making it twice changes nothing", async () => {
  const h = start({ items: {
    d: { title: "Boss", tab: "idleon", cat: "daily" },
    r: { title: "Bins", tab: "other", repeat: "weekly", due: "2026-12-21" },
  } }), from = h.head, at = "2026-12-21T18:00:00.000Z";
  const ops = [{ op: "done", id: "d", at }, { op: "done", id: "r", at }];
  await apply(h, ops, from);
  assert.deepStrictEqual([h.tasks("ticks").d.at, h.tasks("items").r.due, h.tasks("items").r.lastDone], [at, "2026-12-28", "2026-12-21"]);
  assert.strictEqual((await run(h, "read")).items.find((i) => i.id === "d").done, false, "its day is over");
  assert.strictEqual((await apply(h, ops, from)).written, false);
  await assert.rejects(apply(h, [{ op: "done", id: "d", at: "2027-01-01T00:00:00Z" }]), says(/passed/));
});

test("remove leaves what the app leaves, so it isn't offered again", async () => {
  const h = start({ items: { x: { title: "x", tab: "other", eventId: "e1" } }, ticks: { x: { done: true } } });
  await apply(h, [{ op: "remove", id: "x" }]);
  assert.deepStrictEqual([h.tasks("items"), h.tasks("ticks")], [{}, {}]);
  assert.deepStrictEqual([h.tasks("skipped").x.reason, h.tasks("skipped").x.eventId], ["removed from page", "e1"]);
});

test("a repeating task's event is left behind unless it repeats too, and a removed task keeps the mark", async () => {
  const me = { by: "me", at: "2026-12-20T00:00:00Z", due: "2026-12-31" }, rent = { title: "Rent", tab: "other", repeat: "monthly", due: "2026-12-31" };
  const h = start({ items: { one: { ...rent, calAsked: me }, series: { ...rent, calAsked: me, calSeries: true }, claude: { ...rent, calAsked: { ...me, by: "claude" } } } });
  await apply(h, [{ op: "done", id: "one" }, { op: "done", id: "series" }, { op: "done", id: "claude" }]);
  const { one, series, claude } = h.tasks("items");
  assert.deepStrictEqual([!!one.calPending, !!series.calPending, !!claude.calPending, claude.calAsked.due], [true, false, false, "2027-01-31"]);
  await apply(h, [{ op: "remove", id: "one" }]);
  assert.deepStrictEqual(h.tasks("skipped").one.calAsked, me);
});

test("nested fields merge, and __delete__ takes one away", async () => {
  const h = start({ items: { x: { title: "x", mine: { due: "2027-01-01", note: "n" } } }, meta: { run: { courseShort: { 1: "LA" } } } });
  await apply(h, [{ op: "merge", path: "items/x", data: { mine: { due: { __delete__: true } } } }, { op: "merge", path: "meta/run", data: { courseShort: { 2: "PH" } } }]);
  assert.deepStrictEqual(h.tasks("items").x.mine, { note: "n" });
  assert.deepStrictEqual(h.tasks("meta").run.courseShort, { 1: "LA", 2: "PH" });
});

test("nothing is written on a dry run, a bad op or a big clear-out", async () => {
  const items = Object.fromEntries([...Array(20)].map((_, n) => ["i" + n, { title: "t" + n }]));
  const h = start({ items }), at = h.head;
  const dry = await apply(h, [{ op: "merge", path: "items/i1", data: { note: "n" } }], undefined, "--dry");
  assert.deepStrictEqual([dry.written, dry.changed.map((c) => c.path)], [false, ["items/i1"]]);
  const all = Object.keys(items).map((id) => ({ op: "delete", path: "items/" + id }));
  await assert.rejects(apply(h, all), says(/--removals 20/));
  await assert.rejects(apply(h, [{ op: "set", path: "items/i1", data: { title: "over" } }]), says(/already there/));
  await assert.rejects(apply(h, [{ op: "merge", path: "items/new", data: { note: "n" } }]), says(/title/));
  await assert.rejects(apply(h, [{ op: "merge", path: "meta/prefs", data: {} }]), says(/meta\/run/));
  await assert.rejects(apply(h, [{ op: "merge", path: "items/i1", data: { note: "a" } }, { op: "done", id: "nope" }]), says(/no such task/));
  assert.strictEqual(h.head, at);
});

test("through git: a commit another device beat is made again on top, and a newer format is refused", async () => {
  const git = (at, ...args) => execFileSync("git", ["-C", at, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8", stdio: "pipe" }).trim();
  const origin = path.join(dir, "origin.git"), a = path.join(dir, "a"), b = path.join(dir, "b");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", "-q", origin, a], { stdio: "pipe" });
  const save = (files) => {
    for (const [f, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(a, f)), { recursive: true }); fs.writeFileSync(path.join(a, f), JSON.stringify(d)); }
    git(a, "add", "."); git(a, "commit", "-qm", "m"); git(a, "push", "-q", "origin", "HEAD:main");
  };
  save({ "task-center.json": { format: 1 }, "tasks/items.json": { x: { title: "x" } }, "README.md": "hi" });
  execFileSync("git", ["clone", "-q", origin, b], { stdio: "pipe" });
  git(b, "config", "user.name", "t"); git(b, "config", "user.email", "t@example.com");
  // Another device's push lands just before this one's.
  fs.writeFileSync(path.join(b, ".git/hooks/pre-push"), "#!/bin/sh\n[ -e done ] && exit 0\ntouch done\ncd ../a && echo '{\"x\":{\"title\":\"x\"},\"y\":{\"title\":\"y\"}}' > tasks/items.json && unset GIT_DIR && git -c user.name=t -c user.email=t@example.com commit -qam m && git push -q origin HEAD:main\n", { mode: 0o755 });
  const f = path.join(dir, "git-ops.json");
  fs.writeFileSync(f, JSON.stringify({ ops: [{ op: "merge", path: "items/x", data: { note: "עברית" } }] }));
  const got = await main(["apply", f, "--repo", b], { now: NOW });
  assert.strictEqual(got.head, git(origin, "rev-parse", "main"));
  assert.deepStrictEqual(JSON.parse(git(origin, "show", "main:tasks/items.json")), { x: { title: "x", note: "עברית" }, y: { title: "y" } });
  assert.strictEqual(git(origin, "rev-list", "--count", "main"), "3");
  assert.strictEqual(git(origin, "show", "main:README.md"), '"hi"');
  assert.strictEqual((await main(["get", "items/y", "--repo", b])).title, "y");
  git(a, "pull", "-q", "origin", "main");
  save({ "task-center.json": { format: 2 } });
  await assert.rejects(main(["read", "--repo", b]), (e) => e.kind === "tooold");
});

test("the keys to group boards are never shown, and stay when a run is written", async () => {
  const groups = { login: "dana", pair: ["public", "SECRET"], boards: { bflat: { keys: ["SECRET"] } } };
  const h = start({ items: { a: { title: "A" } }, meta: { groups, prefs: { x: 1 }, run: { at: "2026-12-28" } } });
  assert.deepStrictEqual(await run(h, "get", "meta"), { prefs: { x: 1 }, run: { at: "2026-12-28" } });
  assert.strictEqual(await run(h, "get", "meta/groups"), null);
  assert.ok(!JSON.stringify(await run(h, "read")).includes("SECRET"));
  await apply(h, [{ op: "merge", path: "meta/run", data: { at: "2026-12-29" } }]);
  assert.deepStrictEqual(h.tasks("meta"), { groups, prefs: { x: 1 }, run: { at: "2026-12-29" } });
  await assert.rejects(apply(h, [{ op: "delete", path: "meta/groups" }]), says(/only meta\/run/));
});

test("the format is the one the app syncs with", () => {
  const of = (f) => /FORMAT = (\d+)/.exec(fs.readFileSync(path.join(__dirname, "..", f), "utf8"))[1];
  assert.strictEqual(of("tools/tasks.js"), of("src/sync.js"));
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + (e.stack || e)); }
  }
  fs.rmSync(dir, { recursive: true });
  console.log(passed + " passed");
})();
