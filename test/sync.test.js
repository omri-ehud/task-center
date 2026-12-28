// Two devices on one repo, through a stand-in for GitHub that keeps
// commits and refuses a stale one as GitHub does: `node test/sync.test.js`.
const assert = require("assert");
const { hub } = require("./fixtures/fake-github.js");

global.window = { addEventListener() {} };
window.TaskCenter = {};
require("../src/keel/github.js");
require("../src/keel/qr.js");
window.Keel.syncguard = require("../src/keel/syncguard.js");
window.TaskCenter.merge = require("../src/merge.js");
require("../src/store.js");
require("../src/sync.js");
require("../src/lessons.js");
require("../src/invites.js");
const { createStore, createSync, readLink, merge } = window.TaskCenter;
const real = window.Keel.github;

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
function device(h, storage = memory()) {
  const store = createStore({ key: "d", storage });
  const github = { ...real, client: (cfg) => real.client(cfg, { fetch: h.fetch }) };
  const sync = createSync({ store, storage, github, joining: window.TaskCenter.joining });
  return { store, sync, storage, set: (p, v) => store.doc(p).set(v), del: (p) => store.doc(p).delete(), join: () => sync.connect({ token: "x", repo: "data" }) };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("a task added on one device reaches the other, and an unchanged sync writes nothing", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "לקרוא פרק 3" });
  await a.join();
  assert.strictEqual(a.sync.state.mode, "synced");
  await b.join();
  assert.deepStrictEqual(b.store.all().items, { x: { title: "לקרוא פרק 3" } });
  const n = h.writes;
  await a.sync.now(); await b.sync.now();
  assert.strictEqual(h.writes, n);
  assert.strictEqual(h.files()["README.md"], "hi");
});

test("a new app joining a list leaves its Welcome board and first choices behind, and brings its own tasks", async () => {
  const h = hub(), a = device(h), b = device(h);
  const prefs = { tabs: { bwork: { made: true, name: "Job" }, other: { removed: true } }, features: { calendar: false } };
  await a.set("items/x", { title: "one", tab: "bwork" });
  await a.set("meta/prefs", prefs);
  await a.join();
  await b.set("items/w-tick", { title: "Tick this task", tab: "bwelcome", step: "first" });
  await b.set("ticks/w-tick", { done: true });
  await b.set("items/y", { title: "mine", tab: "bhome" });
  await b.set("meta/prefs", { tabs: { bwelcome: { made: true, away: true }, bhome: { made: true }, bhobbies: { made: true }, university: { removed: true } }, features: { calendar: true } });
  await b.join(); await a.sync.now();
  const want = { ...prefs, tabs: { ...prefs.tabs, bhome: { made: true } } };
  for (const d of [a, b]) {
    const { items, ticks, meta } = d.store.all();
    assert.deepStrictEqual([Object.keys(items).sort(), ticks, meta.prefs], [["x", "y"], {}, want]);
  }
});

test("a device in use, with no Welcome board, joins as it always did", async () => {
  const { joining, tidy } = window.TaskCenter;
  const docs = tidy({ items: { y: { title: "two", tab: "bjob" } }, meta: { prefs: { tabs: { bjob: { made: true }, other: { removed: true } } } } });
  assert.strictEqual(joining(docs, tidy({ items: { x: { title: "one" } } })), null);
});

// The features a device would invite to: "old" and "new" are there, or only "old".
const told = (d, ids = ["old", "new"], used = []) => window.TaskCenter.createInvites({ store: d.store, sync: d.sync, features: ids.map((id) => ({ id, used: () => used.includes(id) })) });
const ids = (invites) => invites.unknown().map((f) => f.id);

test("only someone who started before a feature is invited to it", async () => {
  const h = hub(), early = device(h), before = device(h), late = device(h);
  await early.set("items/x", { title: "one" }); // from before there were invitations
  assert.deepStrictEqual(ids(told(early)), ["old", "new"]);
  const first = told(before, ["old"]);
  assert.deepStrictEqual(ids(first), [], "an app nobody used invites to something");
  await before.set("items/x", { title: "one" });
  assert.deepStrictEqual(ids(first), []);
  assert.deepStrictEqual(ids(told(before)), ["new"], "the update brought a feature");
  const now = told(late);
  await late.set("meta/prefs", { features: { repeat: true } });
  assert.deepStrictEqual([ids(now), late.store.all().meta.prefs.features], [[], { repeat: true }]);
});

test("a feature in use is no news, and stays known when it's switched off", async () => {
  const d = device(hub());
  await d.set("items/x", { title: "one" });
  assert.deepStrictEqual(ids(told(d, undefined, ["new"])), ["old"]);
  assert.deepStrictEqual(ids(told(d)), ["old"]);
});

test("a new device that joins an old list is as old as the list, and an answer there counts everywhere", async () => {
  for (const [settings, welcome] of [[false, false], [false, true], [true, false], [true, true]]) {
    const h = hub(), a = device(h), b = device(h);
    await a.set("items/x", { title: "one" });
    if (settings) await a.set("meta/prefs", { features: { calendar: false } });
    await a.join();
    const onA = told(a), onB = told(b);
    if (welcome) await b.set("meta/prefs", { tabs: { bwelcome: { made: true } } });
    else await b.set("items/y", { title: "two" });
    assert.deepStrictEqual(ids(onB), []);
    await b.join(); await a.sync.now();
    assert.deepStrictEqual([ids(onA), ids(onB)], [["old", "new"], ["old", "new"]], JSON.stringify({ settings, welcome }));
    assert.deepStrictEqual((a.store.all().meta.prefs || {}).features, settings ? { calendar: false } : undefined);
    await onB.know(["new"]);
    await b.sync.now(); await a.sync.now();
    assert.deepStrictEqual(ids(onA), ["old"]);
  }
});

test("connecting an empty repo first still counts as starting now, and an unread list doesn't", async () => {
  const h = hub(), a = device(h);
  const invites = told(a);
  await a.join();
  await a.set("items/x", { title: "one" });
  assert.deepStrictEqual(ids(invites), []);
  const d = device(hub()), unread = window.TaskCenter.createInvites({ store: d.store, sync: { state: { mode: "offline" }, head: null }, features: [{ id: "new", used: () => false }] });
  await d.set("items/x", { title: "one" });
  assert.deepStrictEqual(ids(unread), ["new"]);
});

test("a list with no settings of its own keeps it that way when a new app joins", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "one" });
  await a.join();
  await b.set("items/w-tick", { title: "Tick this task", tab: "bwelcome", step: "first" });
  await b.set("meta/prefs", { tabs: { bwelcome: { made: true } }, features: { courses: false } });
  await b.join();
  assert.deepStrictEqual([Object.keys(h.tasks("items")), (h.tasks("meta") || {}).prefs], [["x"], undefined]);
});

test("a new app that starts the list takes its Welcome board along", async () => {
  const h = hub(), a = device(h);
  await a.set("items/w-tick", { title: "Tick this task", tab: "bwelcome", step: "first" });
  await a.join();
  assert.deepStrictEqual(Object.keys(h.tasks("items")), ["w-tick"]);
});

test("an empty repo is started", async () => {
  const h = hub({ start: null }), a = device(h);
  await a.set("items/x", { title: "one" });
  await a.join();
  assert.strictEqual(a.sync.state.mode, "synced");
  assert.deepStrictEqual(h.tasks("items"), { x: { title: "one" } });
  assert.strictEqual(JSON.parse(h.files()["task-center.json"]).format, 1);
});

test("two devices editing different fields of one task keep both", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "one", prio: 3 });
  await a.join(); await b.join();
  await a.set("items/x", { title: "two", prio: 3 });
  await b.set("items/x", { title: "one", prio: 1, note: "n" });
  await a.sync.now(); await b.sync.now(); await a.sync.now();
  const want = { title: "two", prio: 1, note: "n" };
  assert.deepStrictEqual(a.store.all().items.x, want);
  assert.deepStrictEqual(b.store.all().items.x, want);
});

test("a write landing in the middle of a sync is merged, not written over", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.join(); await b.join();
  await a.set("items/a", { title: "a" });
  await b.set("items/b", { title: "b" });
  h.before = () => b.sync.now();
  await a.sync.now();
  assert.deepStrictEqual(Object.keys(h.tasks("items")), ["a", "b"]);
  assert.deepStrictEqual(Object.keys(a.store.all().items).sort(), ["a", "b"]);
});

test("a removal reaches the other device, and a tick can be taken back", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "x" }); await a.set("items/y", { title: "y" }); await a.set("ticks/x", { done: true });
  await a.join(); await b.join();
  await b.del("items/y"); await b.del("ticks/x");
  await b.sync.now(); await a.sync.now();
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x" } });
  assert.deepStrictEqual(a.store.all().ticks, {});
});

test("a task removed on one device and edited on the other stays", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "x" });
  await a.join(); await b.join();
  await a.del("items/x"); await b.set("items/x", { title: "x2" });
  await a.sync.now(); await b.sync.now(); await a.sync.now();
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x2" } });
});

test("a change made while a sync runs isn't lost", async () => {
  const h = hub(), a = device(h);
  await a.join();
  await a.set("items/x", { title: "x" });
  h.before = () => a.set("items/late", { title: "late" });
  await a.sync.now();
  await a.sync.now();
  assert.deepStrictEqual(Object.keys(h.tasks("items")), ["late", "x"]);
  assert.deepStrictEqual(Object.keys(a.store.all().items).sort(), ["late", "x"]);
});

test("GitHub answering with the commit before our last write undoes nothing", async () => {
  const h = hub(), a = device(h);
  await a.join();
  const old = h.head;
  await a.set("items/x", { title: "x" });
  await a.sync.now();
  h.staleHead = old;
  await a.sync.now();
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x" } });
});

test("offline, changes wait and go up later", async () => {
  const h = hub(), a = device(h);
  await a.join();
  h.online = false;
  await a.set("items/x", { title: "x" });
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "offline");
  h.online = true;
  await a.sync.now();
  assert.deepStrictEqual(h.tasks("items"), { x: { title: "x" } });
});

test("a public repo is refused before anything is sent", async () => {
  const h = hub({ isPrivate: false }), a = device(h);
  await a.set("items/x", { title: "secret" });
  await assert.rejects(a.join(), { kind: "public" });
  assert.strictEqual(h.writes, 0);
  assert.strictEqual(a.sync.state.mode, "device");
});

test("a device that lost its tasks stops and asks, and can bring them back or remove them", async () => {
  const h = hub(), a = device(h);
  for (let i = 0; i < 20; i++) await a.set("items/t" + i, { title: "t" + i });
  await a.join();
  a.store.replace({});
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "missing");
  assert.strictEqual(Object.keys(h.tasks("items")).length, 20);
  await a.sync.settleMissing(false);
  assert.strictEqual(Object.keys(a.store.all().items).length, 20);
  a.store.replace({});
  await a.sync.now();
  await a.sync.settleMissing(true);
  assert.strictEqual(a.sync.state.mode, "synced");
  assert.deepStrictEqual(h.tasks("items"), {});
});

test("earlier versions are listed newest first, by day too, with what each held", async () => {
  const h = hub(), a = device(h), at = (d) => { h.now = () => new Date(d); };
  at("2027-01-01T08:00:00Z");
  await a.set("items/x", { title: "one" });
  await a.join();
  at("2027-01-02T08:00:00Z");
  await a.set("items/x", { title: "two" });
  await a.sync.now();
  await a.set("ticks/x", { done: true });
  await a.sync.now();
  const all = await a.sync.versions({ count: 10 });
  assert.deepStrictEqual((await a.sync.tasksAt(all.map((v) => v.sha))), [
    { items: { x: { title: "two" } }, ticks: { x: { done: true } } }, { items: { x: { title: "two" } }, ticks: {} }, { items: { x: { title: "one" } }, ticks: {} },
  ]);
  assert.deepStrictEqual(await a.sync.versions({ from: all[1].sha, count: 10 }), all.slice(1));
  assert.deepStrictEqual(await a.sync.versions({ until: "2027-01-01T23:00:00Z", count: 10 }), all.slice(2));
});

test("tasks the person asked to take away go without a question", async () => {
  const h = hub(), a = device(h);
  for (let i = 0; i < 20; i++) await a.set("items/t" + i, { title: "t" + i });
  await a.join();
  a.sync.expect(Object.keys(a.store.all().items).map((id) => "items/" + id));
  a.store.replace({});
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "synced");
  assert.deepStrictEqual(h.tasks("items"), {});
});

test("tasks taken away while a sync runs go without a question too, and only those", async () => {
  const h = hub(), a = device(h);
  for (let i = 0; i < 40; i++) await a.set("items/t" + i, { title: "t" + i });
  await a.join();
  await a.set("items/new", { title: "new" });
  h.before = () => {
    const { items, ...rest } = a.store.all();
    a.sync.expect(Object.keys(items).slice(0, 20).map((id) => "items/" + id));
    a.store.replace({ ...rest, items: Object.fromEntries(Object.entries(items).slice(20)) });
  };
  await a.sync.now();
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "synced");
  assert.strictEqual(Object.keys(h.tasks("items")).length, 21);
  a.store.replace({});
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "missing");
  assert.strictEqual(Object.keys(h.tasks("items")).length, 21);
});

test("a task removed by hand just before many that were asked for doesn't stop the sync, and a real loss beside them does", async () => {
  const h = hub(), a = device(h), without = (n) => {
    const { items, ...rest } = a.store.all(), its = Object.entries(items);
    a.sync.expect(its.slice(0, 20).map(([id]) => "items/" + id));
    a.store.replace({ ...rest, items: Object.fromEntries(its.slice(n)) });
  };
  for (let i = 0; i < 60; i++) await a.set("items/t" + i, { title: "t" + i });
  await a.join();
  await a.del("items/t59");
  without(20);
  await a.sync.now();
  assert.deepStrictEqual([a.sync.state.mode, Object.keys(h.tasks("items")).length], ["synced", 39]);
  without(35);
  await a.sync.now();
  assert.deepStrictEqual([a.sync.state.mode, Object.keys(h.tasks("items")).length], ["missing", 39]);
});

test("a device updated to a version with a new collection gets what others put there, and keeps it", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("practice/b:x", { saved: { one: true } });
  await a.join(); await b.join();
  // What the version before left on b: the file's sha, and nothing of what's in it.
  const base = JSON.parse(b.storage.getItem("task-center.base")), held = JSON.parse(b.storage.getItem("d"));
  assert.ok(base.shas["tasks/practice.json"]);
  delete base.docs.practice; delete held.practice;
  b.storage.setItem("task-center.base", JSON.stringify(base)); b.storage.setItem("d", JSON.stringify(held));
  const again = device(h, b.storage);
  await again.set("practice/q:x:1", { last: "done" });
  await again.sync.now(); await a.sync.now();
  for (const d of [a, again]) assert.deepStrictEqual(d.store.all().practice, { "b:x": { saved: { one: true } }, "q:x:1": { last: "done" } });
});

test("data from a newer version is left alone", async () => {
  const h = hub({ start: { "task-center.json": '{"format":2}' } }), a = device(h);
  await a.set("items/x", { title: "x" });
  await a.join();
  assert.strictEqual(a.sync.state.mode, "tooold");
  assert.strictEqual(h.writes, 0);
});

test("a setup link carries the connection, and a broken one is nothing", async () => {
  const a = device(hub());
  await a.join();
  assert.deepStrictEqual(readLink(a.sync.link("https://x.example/app/#settings")), { token: "x", owner: "me", repo: "data" });
  assert.strictEqual(readLink("#connect=zzz"), null);
  const old = Buffer.from(JSON.stringify({ t: "x", o: "me", r: "data" })).toString("base64url");
  assert.deepStrictEqual(readLink("#connect=" + old), { token: "x", owner: "me", repo: "data" });
});

test("a real token's setup link fits a QR code, with the longest account name", async () => {
  const a = device(hub());
  const token = "github_pat_" + "a".repeat(82), owner = "o".repeat(39);
  a.storage.setItem("task-center.sync", JSON.stringify({ token, owner, repo: "task-center-data" }));
  const link = createSync({ store: a.store, storage: a.storage, github: real }).link("https://omri-ehud.github.io/task-center/");
  assert.ok(window.Keel.qr.fits(link), link.length + " characters");
  assert.deepStrictEqual(readLink(link), { token, owner, repo: "task-center-data" });
});

test("disconnecting forgets the token and keeps the tasks", async () => {
  const a = device(hub());
  await a.set("items/x", { title: "x" });
  await a.join();
  a.sync.disconnect();
  assert.strictEqual(a.storage.getItem("task-center.sync"), null);
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x" } });
});

test("with no base, the repo wins a task both have", () => {
  assert.deepStrictEqual(merge.all({}, { items: { x: { a: 1 }, y: { b: 1 } } }, { items: { x: { a: 2 } } }), { items: { x: { a: 2 }, y: { b: 1 } } });
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + (e.stack || e.message)); }
  }
  console.log(passed + " passed");
  process.exit();
})();
