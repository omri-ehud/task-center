// Shared question banks: three people with an account each, one of them on two devices, through a stand-in for GitHub:
// `node test/sharedbanks.test.js`.
const assert = require("assert");
const { hub, town } = require("./fixtures/fake-github.js");
const sample = require("./fixtures/sample-bank.js").en;

global.window = { addEventListener() {}, TaskCenter: {}, Keel: { errlog: { note: (w, m) => { throw new Error(w + ": " + m); } } } };
require("../src/keel/github.js");
window.Keel.syncguard = require("../src/keel/syncguard.js");
for (const [name, f] of [["merge", "merge"], ["bank", "bank"], ["material", "material"], ["examRead", "examread"], ["bankjoin", "bankjoin"], ["decks", "decks"], ["fresh", "fresh"]]) window.TaskCenter[name] = require("../src/" + f + ".js");
for (const f of ["store", "sync", "locks", "together", "groups", "bankstore", "sharedbanks"]) require("../src/" + f + ".js");
const { createStore, createSync, createGroups, createBanks, createSharedBanks, bankjoin: J } = window.TaskCenter;
const real = window.Keel.github;

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
function shelfInMemory() {
  const m = { banks: new Map(), answers: new Map(), pictures: new Map(), meta: new Map() };
  return { get: async (s, k) => structuredClone(m[s].get(k)), keys: async (s) => [...m[s].keys()], put: async (s, k, v) => { m[s].set(k, structuredClone(v)); }, drop: async (s, k) => { m[s].delete(k); }, close: async () => {} };
}
const PIC = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
async function device(h) {
  const storage = memory(), store = createStore({ key: "d", storage });
  const sync = createSync({ store, storage, github: { ...real, client: (cfg) => real.client(cfg, { fetch: h.fetch }) } });
  const groups = createGroups({ store, sync, storage }), banks = createBanks({ sync, shelf: shelfInMemory() }), shared = createSharedBanks({ groups, banks, storage });
  await sync.connect({ token: "x", repo: "data", owner: "me" });
  return { h, store, sync, groups, banks, shared, async go() { await sync.now(); await banks.sync(); await groups.now(); await banks.sync(); await sync.now(); } };
}
const round = async (...them) => { for (let n = 0; n < 3; n++) for (const d of them) await d.go(); };
async function people() {
  const t = town({ dana: "Dana", noa: "Noa", omer: "Omer" }), hubs = Object.fromEntries(["dana", "noa", "omer"].map((me) => [me, hub({ me, town: t })])), out = { t, hubs };
  for (const me of ["dana", "noa", "omer"]) { out[me] = await device(hubs[me]); await out[me].groups.turnOn(); }
  const questions = structuredClone(sample.questions);
  questions.questions["s5-1"].pic = ["map.png"];
  await out.dana.banks.put("weather", { questions, answers: structuredClone(sample.answers.answers), pictures: { "map.png": PIC }, proposals: { me: { "s5-2": { pick: [1], text: "Mine" } }, claude: { "s5-1": { pick: [1], text: "Claude says" } }, whys: {} } });
  return out;
}
const invite = async (from, k, to, login) => {
  await from.shared.ask(k, login);
  await to.groups.listen("dana");
  await round(from, to);
  return to.shared.invites();
};
async function shared(what = { material: true, claude: true, mine: true }) {
  const all = await people(), { dana, noa } = all, k = await dana.shared.begin("weather", what);
  assert.deepStrictEqual(await invite(dana, k, noa, "noa"), [{ key: k, from: "dana", who: "Dana", name: "Weather and Climate" }]);
  const id = await noa.shared.join(k);
  await round(dana, noa);
  return { ...all, k, id };
}
const add = (d, id, k, t, given) => d.banks.edit(id, (f) => { f.questions[k] = { s: "s5", n: 50, t, o: ["One", "Two"], topic: "t1", has: ["official"] }; }, (a) => { a[k] = { given: [{ from: "official", pick: [given] }] }; });
const names = async (d, id) => (await d.shared.about(id)).people.map((p) => p.name);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("a bank reaches a friend whole, pictures and proposals too, and nothing readable is on GitHub", async () => {
  const { t, hubs, dana, noa, id } = await shared();
  assert.strictEqual(id, "weather", "practice is kept by the bank's id");
  assert.strictEqual(Object.keys(noa.banks.get(id).questions).length, 27);
  assert.deepStrictEqual(await noa.banks.answers(id), sample.answers.answers);
  assert.deepStrictEqual([...(await noa.banks.pictureBytes(id, "map.png"))], [...PIC]);
  assert.strictEqual((await noa.banks.proposals(id)).claude["s5-1"].text, "Claude says");
  assert.deepStrictEqual(J.proposedBy(await noa.banks.shared(id), "s5-2").map((x) => [x.who, x.text]), [["dana", "Mine"]]);
  assert.deepStrictEqual([await names(dana, "weather"), await names(noa, id)], [["Dana", "Noa"], ["Noa", "Dana"]]);
  const there = JSON.stringify(t.gists);
  for (const word of ["Climate", "Nitrogen", "Claude says", "official"]) assert.ok(!there.includes(word), word + " can be read on GitHub");
  assert.ok(hubs.noa.files()["banks/weather/shared.json"], "Noa's other devices don't get it");
});
test("what either adds reaches the other, and with nothing new nothing is written", async () => {
  const { t, dana, noa, id } = await shared();
  await add(noa, id, "s5-new", "Noa's question?", 1);
  await dana.banks.edit("weather", (f) => { f.questions["s5-3"].topic = "t1"; });
  await round(dana, noa);
  assert.deepStrictEqual([dana.banks.get("weather").questions["s5-new"].t, (await dana.banks.answers("weather"))["s5-new"].given[0].pick, noa.banks.get(id).questions["s5-3"].topic], ["Noa's question?", [1], "t1"]);
  assert.strictEqual(J.adderOf(await dana.banks.shared("weather"), "s5-new"), "noa");
  const { writes } = t, commits = dana.h.writes;
  await round(dana, noa);
  assert.deepStrictEqual([t.writes, dana.h.writes], [writes, commits]);
});
test("another device of the same person has the same, and what it adds goes on", async () => {
  const { hubs, dana, noa, id } = await shared(), phone = await device(hubs.noa);
  await round(phone, noa);
  assert.strictEqual(Object.keys(phone.banks.get(id).questions).length, 27);
  await add(phone, id, "s5-phone", "From the phone?", 0);
  await add(noa, id, "s5-laptop", "From the laptop?", 0);
  await round(phone, noa, dana);
  for (const [d, b] of [[phone, id], [noa, id], [dana, "weather"]]) assert.ok(d.banks.get(b).questions["s5-phone"] && d.banks.get(b).questions["s5-laptop"]);
});
test("removing someone else's question doesn't hold: it comes back from them", async () => {
  const { dana, noa, id } = await shared();
  await noa.banks.edit(id, (f) => { delete f.questions["s5-3"]; }, (a) => { delete a["s5-3"]; });
  await round(noa, dana);
  assert.ok(noa.banks.get(id).questions["s5-3"] && dana.banks.get("weather").questions["s5-3"]);
});
test("what wasn't ticked never leaves, in any gist", async () => {
  const { dana, noa, id } = await shared({ material: true, claude: false, mine: false });
  assert.deepStrictEqual([(await noa.banks.proposals(id)).claude, (await noa.banks.shared(id)).recs], [{}, {}]);
  await dana.banks.change("weather", "proposals", (p) => { p.me["s5-6"] = { pick: [0] }; });
  await round(dana, noa);
  assert.strictEqual(J.proposedBy(await noa.banks.shared(id), "s5-6").length, 1, "a later proposal goes");
});
test("someone who leaves keeps the bank, what they added stays, a newcomer gets it, and nothing more reaches them", async () => {
  const { dana, noa, omer, k, id } = await shared();
  await add(noa, id, "s5-new", "Noa's question?", 1);
  await round(noa, dana);
  await noa.shared.leave(k);
  await round(dana, noa);
  assert.deepStrictEqual([await noa.shared.about(id), await names(dana, "weather")], [null, ["Dana"]]);
  await dana.banks.edit("weather", (f) => { f.questions["s5-1"].t = "Changed later"; });
  await invite(dana, k, omer, "omer");
  const at = await omer.shared.join(k);
  await round(dana, omer, noa);
  assert.deepStrictEqual([omer.banks.get(at).questions["s5-new"].t, J.adderOf(await omer.banks.shared(at), "s5-new")], ["Noa's question?", "noa"]);
  assert.notStrictEqual(noa.banks.get(id).questions["s5-1"].t, "Changed later");
  // It's Noa's own now, so all of it is Noa's to change.
  await noa.banks.edit(id, (f) => { delete f.questions["s5-3"]; }, (a) => { delete a["s5-3"]; });
  await round(noa);
  assert.ok(!noa.banks.get(id).questions["s5-3"]);
  // Back on it: the same bank here, not a second one.
  await invite(dana, k, noa, "noa");
  assert.strictEqual(await noa.shared.join(k), id);
  await round(dana, noa);
  assert.deepStrictEqual([noa.banks.list().length, noa.banks.get(id).questions["s5-1"].t], [1, "Changed later"]);
});
test("removing a person, and stopping: they keep what they have and hear nothing new", async () => {
  const { t, dana, noa, omer, k, id } = await shared();
  await invite(dana, k, omer, "omer");
  const at = await omer.shared.join(k);
  await round(dana, omer, noa);
  assert.strictEqual((await noa.shared.about(id)).people.length, 3);
  await dana.shared.takeOff(k, "noa");
  await add(dana, "weather", "s5-after", "After Noa?", 0);
  await round(dana, noa, omer);
  assert.deepStrictEqual([(await noa.shared.about(id)).out, noa.banks.get(id).questions["s5-after"], omer.banks.get(at).questions["s5-after"].t], [true, undefined, "After Noa?"]);
  await noa.shared.drop(k);
  await dana.shared.stop(k);
  await round(dana, omer);
  assert.deepStrictEqual([await dana.shared.about("weather"), (await omer.shared.about(at)).out, Object.keys(omer.banks.get(at).questions).length], [null, true, 28]);
  assert.strictEqual(Object.values(t.gists).filter((g) => !g.public && g.owner === "dana").length, 0, "the owner's gists stay behind");
});
test("an invitation can be turned down, and another person's bank with the same id stays apart", async () => {
  const { dana, noa } = await people(), k = await dana.shared.begin("weather", { material: true, claude: true, mine: true });
  await noa.banks.put("weather", { questions: { info: { bank: { name: "Noa's own", format: 1 } }, sittings: {}, topics: {}, questions: {} } });
  await invite(dana, k, noa, "noa");
  await noa.shared.decline(k);
  await round(dana, noa);
  assert.deepStrictEqual(noa.shared.invites(), []);
  await new Promise((r) => setTimeout(r, 5));
  await invite(dana, k, noa, "noa");
  const id = await noa.shared.join(k);
  assert.notStrictEqual(id, "weather");
  assert.deepStrictEqual(noa.banks.list().map((b) => b.name), ["Noa's own", "Weather and Climate"]);
});

(async () => {
  let failed = 0;
  for (const [name, f] of tests) {
    try { await f(); console.log("  ok - " + name); } catch (e) { failed++; console.log("  FAIL - " + name + "\n    " + String(e.stack).split("\n").slice(0, 14).join("\n    ")); }
  }
  console.log(tests.length - failed + " passed");
  process.exit(failed ? 1 : 0);
})();
