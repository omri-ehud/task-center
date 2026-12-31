// progress.js: what goes well, what doesn't, and which step comes first. With the made-up bank: `node test/progress.test.js`.
const assert = require("assert");
const B = require("../src/bank.js"), P = require("../src/progress.js"), C = require("../src/cards.js"), M = require("../src/merge.js");
const { questions: file } = require("./fixtures/sample-bank.js").en;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const TODAY = "2027-01-10", NOW = Date.parse(TODAY + "T12:00:00Z"), units = B.unitsOf(B.listQuestions(file));
// marks: { <a question's first words>: true, false, or a record }
function look(marks, logs = {}, more = {}) {
  const kept = {};
  for (const [words, m] of Object.entries(marks)) {
    const u = units.find((x) => x.q.t.startsWith(words));
    assert.ok(u, words);
    kept[u.q.id] = typeof m === "object" ? m : m ? { s: "done", at: "2027-01-08" } : { s: "missed", at: "2027-01-08", due: "2027-01-10T10:00:00Z", r: 0 };
  }
  const did = (id) => kept[id], p = P.progressOf({ file, units, did, logs, today: TODAY, back: (n) => C.dayPlus(TODAY, -n) });
  return { p, steps: P.nextSteps(p, { did, now: NOW, days: 30, all: units, ...more }) };
}
const NEG = ["Which of these is not", "What is not one"], AIR = ["Which gas", "In which layer", "What happens to air"], KIT = ["What measures air", "What measures wind", "A sailor"];
const all = (words, v) => Object.fromEntries(words.map((w) => [w, v]));

test("with hardly anything tried, the only advice is to start", () => {
  const { p, steps } = look({ "Which gas": false });
  assert.deepStrictEqual(steps.map((s) => s.is), ["start"]);
  assert.ok(p.topics.every((x) => x.at === "early"));
});
test("a topic counts as known only when most of it was tried and right", () => {
  const { p } = look({ ...all(AIR, true), "Which cloud brings": true, "Which of these clouds": false, "Which of these is not": false, ...all(KIT.slice(0, 2), true) });
  const at = Object.fromEntries(p.topics.map((x) => [x.id, x.at]));
  assert.deepStrictEqual([at.t1, at.t2, at.t3, at.t5], ["know", "work", "early", "early"]);
});
test("the first step is the topic with the most to gain, and it always has questions to ask now", () => {
  const { steps } = look({ ...all(AIR, true), ...all(KIT, true), "What does a cold": false });
  assert.strictEqual(steps[0].is, "topic");
  assert.ok(!["t1", "t5"].includes(steps[0].topic.id));
  assert.ok(steps.every((s) => s.n === undefined || s.n > 0));
  // All missed and none of it back yet: there's nothing to press for in that topic.
  const later = { s: "missed", at: "2027-01-09", due: "2027-01-12T10:00:00Z", r: 0 };
  const waits = look(Object.fromEntries(units.map((u) => [u.q.t, later]))).steps;
  assert.ok(!waits.some((s) => s.is === "topic" || s.is === "missed"));
});
test("a whole exam comes first once the exam is near, and last before that", () => {
  const marks = { ...all(AIR, true), ...all(KIT, true) }, exam = { id: "s5" };
  assert.strictEqual(look(marks, {}, { exam }).steps.at(-1).is, "exam");
  assert.strictEqual(look(marks, {}, { exam, days: 7 }).steps[0].is, "exam");
  assert.strictEqual(look(marks, {}, { days: null }).steps.at(-1).is, "mock");
  assert.ok(!look(marks, {}, { mocked: true }).steps.some((s) => s.is === "mock"));
});
test("a kind of question is named only with enough answers and a clear gap", () => {
  const many = (n, missed, neg) => Array.from({ length: n }, (_, i) => ({ q: { id: (neg ? "n" : "p") + i, topic: "t1", s: "s5", ...(neg ? { neg: true } : {}) }, all: [{ id: (neg ? "n" : "p") + i, s: "s5" }], times: 1, bad: i < missed }));
  const kindsFor = (list) => {
    const did = (id) => { const u = list.find((x) => x.q.id === id); return { s: u.bad ? "missed" : "done", at: "2027-01-08", due: "2027-01-20" }; };
    return P.weakKinds(P.progressOf({ file, units: list, did, logs: {}, today: TODAY, back: (n) => C.dayPlus(TODAY, -n) })).map((k) => k.id);
  };
  assert.deepStrictEqual(kindsFor([...many(6, 4, true), ...many(20, 3)]), ["neg"]);
  assert.deepStrictEqual(kindsFor([...many(4, 4, true), ...many(20, 3)]), []);
  assert.deepStrictEqual(kindsFor([...many(6, 3, true), ...many(20, 9)]), []);
});
test("the last seven days, the seven before, and what was missed once and is right now", () => {
  const id = (w) => units.find((u) => u.q.t.startsWith(w)).q.id, a = id("Which gas"), b = id("In which layer"), c = id("What measures wind");
  const logs = { "2027-01-10": { [a]: 1 }, "2027-01-04": { [a]: 0, [b]: 0 }, "2027-01-03": { [c]: 1 }, "2026-12-28": { [a]: 0 }, "2026-12-27": { [c]: 0 } };
  const { p } = look({ "Which gas": true, "In which layer": false, "What measures wind": true }, logs);
  assert.deepStrictEqual([p.week, p.before, p.won], [{ n: 2, right: 1 }, { n: 2, right: 1 }, 2]);
});
test("a reason stands out only with five of them, and goes once the question is right", () => {
  const slipped = (slip) => ({ s: "missed", at: "2027-01-08", due: "2027-01-20", slip }), four = Object.fromEntries([...AIR, KIT[0]].map((w) => [w, slipped("read")]));
  assert.strictEqual(P.mainSlip(look(four).p), null);
  assert.deepStrictEqual(P.mainSlip(look({ ...four, [KIT[1]]: slipped("know") }).p), { id: "read", n: 4, all: 5 });
  const missed = B.marked({ slip: "read" }, false, NOW), again = B.marked({ ...missed, slip: "read" }, true, NOW);
  assert.deepStrictEqual([missed.slip, again.slip, B.marked(again, true, NOW).slip], [undefined, "read", undefined]);
});
test("the pace covers what's left by the day before, and there's none without a date", () => {
  assert.deepStrictEqual([P.paceOf(30, 18), P.paceOf(30, null), P.paceOf(30, 0), P.paceOf(0, 5)], [2, null, null, null]);
});
test("one day on two devices adds up, also when neither saw the other's", () => {
  const k = P.logKey("b", TODAY), merged = M.all({}, { practice: { [k]: { x: 1, y: 0 } } }, { practice: { [k]: { y: 1, z: 1 } } });
  assert.deepStrictEqual(merged.practice[k], { x: 1, y: 0, z: 1 });
});
console.log("progress.test.js: " + passed + " passed");
