// Question banks on two devices and one repo, through the stand-in for GitHub: `node test/bankstore.test.js`.
const assert = require("assert");
const { hub } = require("./fixtures/fake-github.js");
const sample = require("./fixtures/sample-bank.js").en;

global.window = { addEventListener() {}, TaskCenter: {}, Keel: { errlog: { note: (w, m) => { throw new Error(w + ": " + m); } } } };
require("../src/keel/github.js");
window.Keel.syncguard = require("../src/keel/syncguard.js");
window.TaskCenter.merge = require("../src/merge.js");
window.TaskCenter.decks = require("../src/decks.js");
window.TaskCenter.fresh = require("../src/fresh.js");
window.TaskCenter.bank = require("../src/bank.js");
window.TaskCenter.bankjoin = require("../src/bankjoin.js");
require("../src/store.js");
require("../src/sync.js");
require("../src/bankstore.js");
const { createStore, createSync, createBanks } = window.TaskCenter;
const real = window.Keel.github;

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
function shelfInMemory() {
  const m = { banks: new Map(), answers: new Map(), pictures: new Map(), meta: new Map() };
  return { m, get: async (s, k) => structuredClone(m[s].get(k)), keys: async (s) => [...m[s].keys()], put: async (s, k, v) => { m[s].set(k, structuredClone(v)); }, drop: async (s, k) => { m[s].delete(k); }, close: async () => {} };
}
function device(h) {
  const storage = memory(), store = createStore({ key: "d", storage }), shelf = shelfInMemory();
  const sync = createSync({ store, storage, github: { ...real, client: (cfg) => real.client(cfg, { fetch: h.fetch }) } });
  const banks = createBanks({ sync, shelf });
  return { store, sync, banks, shelf, join: async () => { await sync.connect({ token: "x", repo: "data" }); await banks.sync(); }, turn: async () => { await sync.now(); await banks.sync(); } };
}
const whole = () => ({ questions: structuredClone(sample.questions), answers: structuredClone(sample.answers.answers), pictures: { "map.png": new Uint8Array([137, 80, 78, 71]) } });
const both = async (h) => {
  const a = device(h), b = device(h);
  await a.banks.put("weather", whole());
  await a.join();
  await b.join();
  return [a, b];
};

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("a bank reaches the other device, answers and pictures too, in files apart", async () => {
  const h = hub(), [, b] = await both(h);
  assert.deepStrictEqual(b.banks.list(), [{ id: "weather", name: "Weather and Climate", n: 27 }]);
  assert.deepStrictEqual(b.banks.get("weather"), sample.questions);
  assert.deepStrictEqual(await b.banks.answers("weather"), sample.answers.answers);
  assert.deepStrictEqual([...b.shelf.m.pictures.get("weather/map.png")].slice(1), [80, 78, 71]);
  assert.ok(!h.files()["banks/weather/questions.json"].includes("given"));
});
test("material and proposals go in files of their own, and two devices' proposals on one question both stay", async () => {
  const h = hub(), [a, b] = await both(h);
  assert.deepStrictEqual(Object.keys(h.files()).filter((p) => /material|proposals|shared/.test(p)), []);
  await a.banks.change("weather", "material", (m) => { m.docs.d1 = { name: "Summary", n: 1 }; });
  await a.banks.change("weather", "proposals", (p) => { p.me["s5-1"] = { pick: [1] }; });
  await b.banks.change("weather", "proposals", (p) => { p.claude["s5-1"] = { pick: [2] }; });
  await a.turn(); await b.turn(); await a.turn();
  for (const d of [a, b]) {
    assert.deepStrictEqual(await d.banks.material("weather"), { docs: { d1: { name: "Summary", n: 1 } }, parts: {}, terms: {} });
    assert.deepStrictEqual(await d.banks.proposals("weather"), { me: { "s5-1": { pick: [1] } }, claude: { "s5-1": { pick: [2] } }, whys: {} });
    assert.deepStrictEqual(await d.banks.answers("weather"), sample.answers.answers);
  }
  assert.ok(!/"me"|"claude"/.test(h.files()["banks/weather/answers.json"] + h.files()["banks/weather/questions.json"]));
  const undo = await a.banks.remove("weather");
  await a.turn(); await b.turn();
  assert.deepStrictEqual([Object.keys(h.files()).filter((p) => p.startsWith("banks/")), b.shelf.m.answers.size], [[], 0]);
  await undo();
  assert.deepStrictEqual((await a.banks.proposals("weather")).claude["s5-1"], { pick: [2] });
});
test("a deck's pictures go with it in one commit, wait while it's still being checked, and leave every device with it", async () => {
  const h = hub(), [a, b] = await both(h), pic = "deck-0123456789abcdef-4x3.webp", other = "deck-fedcba9876543210-4x3.webp", there = () => Object.keys(h.files()).filter((p) => /decks|deck-/.test(p));
  await a.banks.keepPicture("weather", pic, new Uint8Array([1, 2]));
  await a.banks.keepPicture("weather", other, new Uint8Array([3]));
  await a.banks.edit("weather", (f) => { f.info.bank.name = "Weather"; });
  await a.turn();
  assert.deepStrictEqual([there(), a.shelf.m.pictures.has("weather/" + pic)], [[], true]);
  const deck = { decks: { a1: { name: "Clouds", n: 1 } }, cards: { "a1-1": { d: "a1", n: 0, name: "Cumulus", pics: [pic] } } };
  await a.banks.change("weather", "decks", (d) => { Object.assign(d, structuredClone(deck)); });
  await a.turn(); await b.turn();
  assert.deepStrictEqual(there(), ["banks/weather/decks.json", "banks/weather/pictures/" + pic]);
  assert.deepStrictEqual([b.banks.decks("weather"), [...b.shelf.m.pictures.get("weather/" + pic)]], [deck, [1, 2]]);
  await b.banks.change("weather", "decks", (d) => { d.decks = {}; d.cards = {}; });
  await b.turn(); await a.turn();
  assert.deepStrictEqual(there(), ["banks/weather/decks.json"]);
  for (const d of [a, b]) assert.ok(!d.shelf.m.pictures.has("weather/" + pic) && d.shelf.m.pictures.has("weather/map.png"));
  assert.ok(a.shelf.m.pictures.has("weather/" + other), "a deck that's being checked keeps its pictures");
});
test("nothing changed: no commit, and not even a look", async () => {
  const h = hub(), [a, b] = await both(h);
  await a.turn(); await b.turn();
  const n = h.writes, get = h.fetch;
  let asked = 0;
  h.fetch = (...x) => { asked++; return get(...x); };
  await a.banks.sync(); await b.banks.sync();
  assert.deepStrictEqual([h.writes, asked], [n, 0]);
});
test("two devices fixing different questions at once both keep their change", async () => {
  const h = hub(), [a, b] = await both(h);
  await a.banks.edit("weather", (q) => { q.questions["s1-1"].note = "one"; });
  await b.banks.edit("weather", (q) => { q.questions["s1-2"].note = "two"; }, (x) => { x["s5-1"] = { given: [{ from: "official", pick: [1] }] }; });
  await a.turn(); await b.turn(); await a.turn();
  for (const d of [a, b]) {
    assert.deepStrictEqual(["s1-1", "s1-2"].map((id) => d.banks.get("weather").questions[id].note), ["one", "two"]);
    assert.ok((await d.banks.answers("weather"))["s5-1"]);
  }
});
test("another device wrote in between: the commit is made again on the new head", async () => {
  const h = hub(), [a] = await both(h);
  await a.turn();
  await a.banks.edit("weather", (q) => { q.questions["s1-1"].note = "one"; });
  h.before = async () => h.push("tasks/items.json", '{"x":{"title":"theirs"}}');
  await a.banks.sync();
  assert.ok(h.files()["banks/weather/questions.json"].includes('"note": "one"'));
  assert.deepStrictEqual(a.store.all().items, { x: { title: "theirs" } });
});
test("a change made just as a sync ends isn't lost", async () => {
  const h = hub(), [a] = await both(h), put = a.shelf.put, words = async () => (await a.banks.answers("weather"))["s5-1"].given;
  await a.banks.edit("weather", () => {}, (x) => { x["s5-1"] = { given: [{ from: "marked", pick: [0] }] }; });
  let late;
  // The answers are kept, and the bank isn't yet, when the sync writes what it had.
  h.before = () => {
    a.shelf.put = async (s, k, v) => { await put(s, k, v); if (s === "answers") { a.shelf.put = put; await new Promise((r) => setTimeout(r, 60)); } };
    late = a.banks.edit("weather", () => {}, (x) => { x["s5-1"] = { given: [{ from: "marked", pick: [1] }] }; });
  };
  await a.sync.now();
  await a.banks.sync();
  await late;
  assert.deepStrictEqual(await words(), [{ from: "marked", pick: [1] }]);
  await a.turn();
  assert.ok(h.files()["banks/weather/answers.json"].replace(/\s/g, "").includes('"s5-1":{"given":[{"from":"marked","pick":[1]}]}'));
});
test("a removed bank goes from the repo and the other device, and can be brought back", async () => {
  const h = hub(), [a, b] = await both(h);
  const undo = await a.banks.remove("weather");
  await a.turn(); await b.turn();
  assert.deepStrictEqual([a.banks.list(), b.banks.list(), Object.keys(h.files()).filter((p) => p.startsWith("banks/"))], [[], [], []]);
  assert.strictEqual(b.shelf.m.answers.size + b.shelf.m.pictures.size, 0);
  await undo();
  await a.turn(); await b.turn();
  assert.strictEqual(b.banks.list().length, 1);
  assert.deepStrictEqual(await b.banks.answers("weather"), sample.answers.answers);
  assert.strictEqual(b.shelf.m.pictures.size, 1);
});
test("what's only for this device while a bank is made never goes to the repo, and goes with the bank", async () => {
  const h = hub(), [a, b] = await both(h);
  await a.banks.aside.put("weather/s1-1", { lines: ["as it is on the page"] });
  await a.banks.aside.put("making", { name: "Another" });
  await a.banks.keepPicture("weather", "p-1.jpg", new Uint8Array([1]));
  await a.banks.edit("weather", (f) => { f.questions["s1-1"].pic = ["p-1.jpg"]; });
  await a.turn();
  await b.turn();
  assert.deepStrictEqual([await b.banks.aside.get("weather/s1-1"), [...b.shelf.m.pictures.keys()].sort()], [undefined, ["weather/map.png", "weather/p-1.jpg"]]);
  await a.banks.remove("weather");
  await a.turn();
  assert.deepStrictEqual([await a.banks.aside.get("weather/s1-1"), await a.banks.aside.get("making")], [undefined, { name: "Another" }]);
});
test("a bank changed here after another device removed it stays", async () => {
  const h = hub(), [a, b] = await both(h);
  await a.banks.remove("weather");
  await a.turn();
  await b.banks.edit("weather", (q) => { q.questions["s1-1"].note = "mine"; });
  await b.turn(); await a.turn();
  assert.strictEqual(a.banks.get("weather").questions["s1-1"].note, "mine");
  assert.deepStrictEqual([a.banks.list()[0].n, Object.keys(await a.banks.answers("weather")).length], [27, 20]);
});
test("an old answer from GitHub doesn't undo a change just sent", async () => {
  const h = hub(), [a] = await both(h);
  await a.turn();
  const old = h.head;
  await a.banks.edit("weather", (q) => { q.questions["s1-1"].note = "one"; });
  await a.banks.sync();
  h.staleHead = old;
  await a.turn();
  assert.strictEqual(a.banks.get("weather").questions["s1-1"].note, "one");
});
test("a bank made with no sync goes up when sync is turned on, and a newer app's bank is left alone", async () => {
  const h = hub(), a = device(h);
  await a.join();
  const f = structuredClone(sample.questions);
  f.info.bank.format = 2;
  h.push("banks/later/questions.json", JSON.stringify(f));
  await a.turn();
  assert.deepStrictEqual([a.banks.list(), JSON.parse(h.files()["banks/later/questions.json"]).info.bank.format], [[], 2]);
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.stack); }
  }
  console.log(passed + " passed");
  process.exit();
})();
