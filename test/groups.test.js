// Group boards: three people with an account each and one of them on two
// devices, through a stand-in for GitHub's gists: `node test/groups.test.js`.
const assert = require("assert");
const { hub, town } = require("./fixtures/fake-github.js");

global.window = { addEventListener() {} };
window.TaskCenter = {};
require("../src/keel/github.js");
window.Keel.syncguard = require("../src/keel/syncguard.js");
window.TaskCenter.merge = require("../src/merge.js");
for (const f of ["store", "sync", "locks", "together", "groups"]) require("../src/" + f + ".js");
const { createStore, createSync, createGroups, together } = window.TaskCenter;
const real = window.Keel.github;

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
let clock = Date.parse("2026-12-29T07:00:00Z");
const NAMES = { "Dana-L": "Dana", noa: "Noa", eli: "Eli" };
async function device(h, { late = 0 } = {}) {
  const storage = memory(), store = createStore({ key: "d", storage });
  const sync = createSync({ store, storage, github: { ...real, client: (cfg) => real.client(cfg, { fetch: h.fetch }) } });
  const groups = createGroups({ store, sync, storage, clock: () => (clock += 10) - late });
  await sync.connect({ token: "x", repo: "data", owner: "me" });
  const db = groups.db;
  return { h, store, sync, groups, db, storage, set: (p, v) => db.doc(p).set(v), del: (p) => db.doc(p).delete(), items: () => db.all().items, ticks: () => db.all().ticks,
    async go() { await sync.now(); await groups.now(); await sync.now(); } };
}
async function flat() {
  const t = town(NAMES), hubs = Object.fromEntries(Object.keys(NAMES).map((me) => [me, hub({ me, town: t })]));
  const dana = await device(hubs["Dana-L"]), noa = await device(hubs.noa), eli = await device(hubs.eli);
  await dana.set("items/p1", { title: "Private thing", tab: "other", source: "page" });
  await dana.set("items/s1", { title: "Buy dish soap", tab: "bflat", source: "page", eventId: "ev", due: "2026-12-29", subtasks: { a: { title: "one", n: 1 } } });
  await dana.set("items/s2", { title: "Pay the bill", tab: "bflat", source: "page" });
  await dana.set("ticks/s2", { done: true, at: "2026-12-28T10:00:00.000Z" });
  return { t, hubs, dana, noa, eli };
}
const round = async (...them) => { for (let n = 0; n < 3; n++) for (const d of them) await d.go(); };
// Dana shares the flat with Noa, who has never used sharing.
async function shared() {
  const all = await flat(), { dana, noa } = all;
  await dana.groups.turnOn();
  const k = await dana.groups.begin({ name: "Our flat", icon: "home" }, ["s1", "s2"]);
  await dana.groups.ask(k, "noa");
  await dana.go();
  await noa.groups.turnOn();
  await noa.groups.listen("dana-l");
  assert.deepStrictEqual(noa.groups.invites(), [], "nothing to join before Dana's app has seen Noa");
  await dana.go(); await noa.go();
  await noa.groups.join(k);
  await round(dana, noa);
  return { ...all, k };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("sharing the first board: the tasks arrive, and nothing readable is on GitHub", async () => {
  const { t, hubs, dana, noa, eli, k } = await shared();
  assert.deepStrictEqual(Object.keys(noa.items()).sort(), ["s1", "s2"]);
  assert.deepStrictEqual(noa.items().s1, { title: "Buy dish soap", due: "2026-12-29", subtasks: { a: { title: "one", n: 1 } }, tab: k, source: "page" });
  assert.strictEqual(noa.ticks().s2.by, "dana-l");
  assert.strictEqual(noa.db.all().meta.prefs.tabs[k].name, "Our flat");
  assert.deepStrictEqual(dana.groups.about(k).people.map((p) => [p.name, p.me]), [["Dana", true], ["Noa", false]]);
  assert.deepStrictEqual(Object.keys(hubs["Dana-L"].tasks("items")), ["p1"], "the shared tasks left the private repo");
  const there = JSON.stringify(t.gists);
  // Whole words: the sealed text is random letters, and "Noa" turned up inside it by chance.
  for (const word of ["soap", "flat", "Dana", "Noa"]) assert.ok(!new RegExp(`(?<![\\w+/=-])${word}(?![\\w+/=-])`).test(there), word + " can be read on GitHub");
  await eli.groups.turnOn();
  await eli.groups.listen("dana-l");
  await round(dana, eli);
  assert.deepStrictEqual(eli.groups.invites(), []);
});

test("a second board needs one press on each side, and can be turned down", async () => {
  const { dana, noa } = await shared();
  assert.deepStrictEqual(dana.groups.friends(), [{ login: "noa", name: "Noa", boards: ["Our flat"] }]);
  const k = await dana.groups.begin({ name: "Trip", icon: "star" }, []);
  await dana.groups.ask(k, "noa");
  await dana.go(); await noa.go();
  const [i] = noa.groups.invites();
  assert.deepStrictEqual([i.key, i.name, i.who], [k, "Trip", "Dana"]);
  await noa.groups.decline(k);
  await round(dana, noa);
  assert.deepStrictEqual(noa.groups.invites(), []);
  await dana.groups.takeOff(k, "noa");
  await dana.groups.ask(k, "noa");
  await round(dana, noa);
  assert.strictEqual(noa.groups.invites().length, 1, "asked again, it's offered again");
});

test("an invitation can be joined while its sender's messages are being read again, and goes once it's taken back", async () => {
  const { dana, noa } = await shared(), { locks } = window.TaskCenter, { open, between } = locks;
  await dana.set("items/t1", { title: "Book the train", tab: "btrip", source: "page" });
  const trip = await dana.groups.begin({ name: "Trip", icon: "star" }, ["t1"]);
  const other = await dana.groups.begin({ name: "Garden", icon: "home" }, []);
  for (const b of [trip, other]) await dana.groups.ask(b, "noa");
  await round(dana, noa);
  const invited = () => noa.groups.invites().map((i) => i.name).sort();
  assert.deepStrictEqual(invited(), ["Garden", "Trip"]);
  // Dana takes one back, so Noa's app reads the messages again; the press comes while it unlocks the first of Noa's.
  await dana.groups.takeOff(other, "noa");
  await round(dana);
  const mine = noa.store.all().meta.groups.pair[1];
  let key, there, press;
  locks.between = async (own, theirs) => { const k = await between(own, theirs); if (own === mine) key = k; return k; };
  locks.open = (k, text) => {
    if (k === key && !press) {
      there = invited().includes("Trip");
      press = noa.groups.join(trip);
    }
    return open(k, text);
  };
  try { await noa.go(); await press; } finally { Object.assign(locks, { open, between }); }
  assert.ok(there, "the invitation was gone while the messages were read");
  await round(dana, noa);
  assert.deepStrictEqual([invited(), noa.groups.about(trip).people.length, dana.groups.about(trip).people.length], [[], 2, 2]);
});
test("two people change one task: different fields both stay, and the later change of one field wins", async () => {
  const { dana, noa, k } = await shared();
  const was = dana.items().s1;
  await dana.set("items/s1", { ...was, title: "Buy two soaps", subtasks: { ...was.subtasks, b: { title: "two", n: 2 } } });
  await noa.set("items/s1", { ...was, prio: 1, subtasks: { a: { title: "one", n: 1, done: "2026-12-29T08:00:00.000Z" } } });
  await round(dana, noa);
  assert.deepStrictEqual(dana.items().s1, noa.items().s1);
  assert.deepStrictEqual(dana.items().s1, { ...was, title: "Buy two soaps", prio: 1, subtasks: { a: { title: "one", n: 1, done: "2026-12-29T08:00:00.000Z" }, b: { title: "two", n: 2 } } });
  await dana.set("items/s1", { ...dana.items().s1, title: "A" });
  await noa.set("items/s1", { ...noa.items().s1, title: "B" });
  await round(dana, noa);
  assert.strictEqual(dana.items().s1.title, "B");
  assert.deepStrictEqual(dana.groups.about(k).last.by, "noa");
});

test("a device whose clock is late still changes what it has seen", async () => {
  const { hubs, noa, dana } = await shared();
  const slow = await device(hubs["Dana-L"], { late: 5 * 36e5 });
  await round(slow, noa);
  await slow.set("items/s1", { ...slow.items().s1, title: "From the slow one" });
  await round(slow, noa, dana);
  assert.strictEqual(noa.items().s1.title, "From the slow one");
});

test("ticks and removals reach everyone, a change after a removal brings the task back, and undo works", async () => {
  const { dana, noa } = await shared();
  await noa.set("ticks/s1", { done: true, at: "2026-12-29T09:00:00.000Z" });
  await noa.del("ticks/s2");
  await round(noa, dana);
  assert.strictEqual(dana.ticks().s1.by, "noa");
  assert.ok(!dana.ticks().s2);
  const was = dana.items().s1;
  await dana.del("items/s1");
  await round(dana, noa);
  assert.ok(!noa.items().s1 && !noa.ticks().s1);
  await dana.set("items/s1", was);
  await round(dana, noa);
  assert.deepStrictEqual(noa.items().s1, was);
  await dana.del("items/s2");
  await noa.set("items/s2", { ...noa.items().s2, note: "still needed" });
  await round(dana, noa);
  assert.strictEqual(dana.items().s2.note, "still needed");
});

test("an unchanged round writes nothing, and one person's devices keep a file each", async () => {
  const { t, hubs, dana, noa, k } = await shared();
  const phone = await device(hubs["Dana-L"]);
  await round(phone, dana, noa);
  assert.deepStrictEqual(phone.items(), dana.items());
  await phone.set("items/s1", { ...phone.items().s1, note: "phone" });
  await dana.set("items/s2", { ...dana.items().s2, note: "computer" });
  await round(phone, dana, noa);
  assert.deepStrictEqual([noa.items().s1.note, noa.items().s2.note], ["phone", "computer"]);
  const n = t.writes;
  await round(phone, dana, noa);
  assert.strictEqual(t.writes, n);
  assert.strictEqual(Object.keys(t.gists[dana.store.all().meta.groups.boards[k].gist].files).length, 2);
});

test("a task moves to a group board and back, with its tick and its calendar event", async () => {
  const { dana, noa, k } = await shared();
  await dana.set("ticks/p1", { done: true, at: "2026-12-29T07:00:00.000Z" });
  await dana.set("items/p1", { ...dana.items().p1, eventId: "cal", tab: k, who: { noa: true } });
  await round(dana, noa);
  assert.strictEqual(noa.items().p1.eventId, undefined);
  assert.deepStrictEqual([noa.items().p1.who, noa.ticks().p1.by, dana.store.all().items.p1, dana.store.all().ticks.p1], [{ noa: true }, "dana-l", undefined, undefined]);
  await noa.set("items/p1", { ...noa.items().p1, tab: "other" });
  await round(dana, noa);
  assert.ok(!dana.items().p1);
  assert.deepStrictEqual([noa.store.all().items.p1, noa.store.all().ticks.p1], [{ title: "Private thing", tab: "other", source: "page" }, { done: true, at: "2026-12-29T07:00:00.000Z" }]);
});

test("someone taken off reads nothing new, is told, and can keep a copy", async () => {
  const { dana, noa, eli, k } = await shared();
  await eli.groups.turnOn();
  await dana.groups.ask(k, "eli");
  await eli.groups.listen("dana-l");
  await round(dana, eli);
  await eli.groups.join(k);
  await round(dana, eli, noa);
  assert.strictEqual(noa.groups.about(k).people.length, 3);
  await noa.set("items/s2", { ...noa.items().s2, prio: 2 });
  await noa.go();
  await dana.groups.takeOff(k, "noa");
  await dana.set("items/x9", { title: "After Noa", tab: k, source: "page" });
  await round(dana, eli, noa);
  assert.ok(noa.groups.about(k).out && !noa.items().x9);
  await eli.set("items/x9", { ...eli.items().x9, note: "eli writes with the new key" });
  await round(eli, dana, noa);
  assert.strictEqual(dana.items().x9.note, "eli writes with the new key");
  assert.ok(!noa.items().x9);
  assert.deepStrictEqual(eli.groups.about(k).people.map((p) => p.name), ["Eli", "Dana"]);
  const to = await noa.groups.keepCopy(k);
  await round(noa);
  assert.deepStrictEqual(Object.values(noa.store.all().items).map((i) => [i.title, i.tab]), [["Buy dish soap", to], ["Pay the bill", to]]);
  assert.strictEqual(noa.db.all().meta.prefs.tabs[to].name, "Our flat");
  assert.strictEqual(noa.groups.about(k), null);
});

test("leaving tells the others, and the board gets a new key", async () => {
  const { dana, noa, k } = await shared();
  const key = dana.store.all().meta.groups.boards[k].keys[0];
  await noa.set("items/s1", { ...noa.items().s1, note: "last words" });
  await noa.groups.leave(k);
  await round(dana, noa);
  assert.ok(!noa.items().s1);
  assert.strictEqual(dana.items().s1.note, "last words");
  assert.deepStrictEqual(dana.groups.about(k).people.map((p) => p.name), ["Dana"]);
  assert.notStrictEqual(dana.store.all().meta.groups.boards[k].keys[0], key);
});

test("stopping keeps the tasks for the one who shared, and ends it for the rest", async () => {
  const { t, dana, noa, k } = await shared();
  const to = await dana.groups.stop(k);
  await round(dana, noa);
  assert.deepStrictEqual(Object.values(dana.store.all().items).filter((i) => i.tab === to).map((i) => i.title), ["Buy dish soap", "Pay the bill"]);
  assert.ok(noa.groups.about(k).out && noa.items().s1);
  await noa.groups.drop(k);
  await round(noa);
  assert.deepStrictEqual(noa.items(), {});
  assert.strictEqual(Object.values(t.gists).filter((g) => !g.public).length, 0, "the board's gists are gone");
});

test("a token without gists is said so, and nothing is turned on", async () => {
  const { t, dana } = await flat();
  t.refuse.add("Dana-L");
  await assert.rejects(dana.groups.turnOn(), (e) => e.kind === "auth");
  assert.strictEqual(dana.groups.me.on, false);
  t.refuse.clear();
  await dana.groups.turnOn();
  assert.strictEqual(dana.groups.me.on, true);
  assert.deepStrictEqual(await dana.groups.lookUp("NOA"), { login: "noa", name: "Noa" });
  assert.strictEqual(await dana.groups.lookUp("nobody"), null);
});

test("offline, changes wait; a gist deleted by hand is made again", async () => {
  const { t, dana, noa, k } = await shared();
  dana.h.online = false;
  await dana.set("items/s1", { ...dana.items().s1, note: "on the train" });
  await dana.go();
  assert.strictEqual(dana.groups.about(k).trouble, "offline");
  dana.h.online = true;
  await round(dana, noa);
  assert.strictEqual(dana.groups.about(k).trouble, undefined);
  assert.strictEqual(noa.items().s1.note, "on the train");
  delete t.gists[dana.store.all().meta.groups.boards[k].gist];
  await dana.set("items/s1", { ...dana.items().s1, note: "again" });
  await round(dana, noa);
  assert.strictEqual(noa.items().s1.note, "again");
});

test("a broken or hostile copy can't put anything odd in a task", () => {
  const docs = {};
  together.put(docs, "items/a", { title: "Fine", due: "2026-12-29" }, 1);
  together.mix(docs, { "items/a": { due: [{ x: 1 }, 5], title: ["Later", 5], prio: ["high", 5], "__proto__\nx": [1, 5], html: ["<b>", 5], note: "no" }, "items/__proto__": { title: ["x", 5] }, "evil/a": { title: ["x", 5] }, "items/b": 7 });
  assert.deepStrictEqual(together.list(docs, "items"), { a: { title: "Later" } });
  assert.strictEqual({}.x, undefined);
  assert.strictEqual(docs["items/a"].html[0], "<b>", "a newer version's field is carried along");
});

test("the time a task needs, and when a class was held, reach everyone", () => {
  const docs = {}, task = { title: "Lecture", takes: "1-2h", due: "2027-01-03T10:00", opens: "2027-01-03T12:00", heldAt: "2027-01-03T10:00" };
  together.put(docs, "items/a", task, 1);
  assert.deepStrictEqual(together.shown(docs, "items/a"), task);
});

test("what was removed long ago is tidied away and stays away", () => {
  const docs = {}, old = {};
  together.put(docs, "items/a", { title: "Old" }, 1);
  together.mix(old, docs);
  together.put(docs, "items/a", null, 2);
  together.tidyGone(docs, 200 * 864e5);
  assert.deepStrictEqual(docs, { "items/a": { gone: [true, 2] } });
  assert.strictEqual(together.mix(docs, old), false);
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + (e.stack || e.message).split("\n").slice(0, 14).join("\n    ")); }
  }
  console.log(passed + " passed");
  process.exit();
})();
