// What a question bank gives, worked out from the made-up one: `node test/bank.test.js`.
const assert = require("assert");
const B = require("../src/bank.js");
const { questions, answers } = require("./fixtures/sample-bank.js").en;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const NOW = Date.parse("2027-01-04T10:00:00Z"), DAY = 864e5;
const all = B.listQuestions(questions), units = B.unitsOf(all);
const none = () => null, from = (o) => (id) => o[id];

test("a good bank passes both checks", () => {
  assert.deepStrictEqual([B.checkQuestions(questions), B.checkAnswers(answers, questions)], [[], []]);
});
test("an answer can't come in with the questions, whatever it's called", () => {
  for (const change of [(q) => { q.answer = 1; }, (q) => { q.pick = [1]; }, (q) => { q.given = []; }, (q) => { q.t += " תשובה נכונה: ב"; }, (q) => { q.note = "Correct answer: B"; }]) {
    const f = structuredClone(questions);
    change(f.questions["s1-1"]);
    assert.strictEqual(B.checkQuestions(f).length, 1);
  }
  assert.deepStrictEqual(B.checkQuestions({ answers: {} }), ["not a questions file"]);
});
test("an answer to an option or a question that isn't there is refused", () => {
  assert.strictEqual(B.checkAnswers({ answers: { zz: { given: [{ from: "official", pick: [0] }] } } }, questions).length, 1);
  assert.strictEqual(B.checkAnswers({ answers: { "s1-1": { given: [{ from: "official", pick: [9] }] } } }, questions).length, 1);
  assert.strictEqual(B.checkAnswers({ answers: { "s1-1": { given: [{ from: "me", pick: [0] }] } } }, questions).length, 1);
});
test("repeats are one thing to learn, counted once per sitting", () => {
  assert.strictEqual(units.length, 15);
  assert.strictEqual(units.find((u) => u.q.t === "What measures air pressure?").times, 4);
  assert.strictEqual(units.find((u) => u.q.t.startsWith("Which gas")).q.s, "s5");
});
test("newest sitting first, and one with no year last", () => {
  const f = structuredClone(questions);
  delete f.sittings.s5.n;
  assert.deepStrictEqual([...new Set(B.listQuestions(f).map((q) => q.s))], ["s4", "s3", "s2", "s1", "s5"]);
});
test("a missed question comes back after two days, again after four, and then it's done", () => {
  let d = B.marked(null, false, NOW);
  assert.deepStrictEqual([d.s, Date.parse(d.due) - NOW], ["missed", 2 * DAY]);
  d = B.marked({ ...d, note: "look again" }, true, NOW + 2 * DAY);
  assert.deepStrictEqual([d.s, Date.parse(d.due) - NOW, d.note], ["missed", 6 * DAY, "look again"]);
  d = B.marked(d, true, NOW + 6 * DAY);
  assert.deepStrictEqual([d.s, d.due], ["done", undefined]);
  assert.strictEqual(B.marked(null, true, NOW).s, "done");
});
test("practice starts with the missed ones whose day came, then the most repeated, and leaves out what's done or not due", () => {
  const did = from({ "s5-1": { s: "missed", at: "2027-01-01T00:00:00Z", due: "2027-01-03T00:00:00Z" }, "s4-1": { s: "missed", at: "2027-01-03T00:00:00Z", due: "2027-01-05T00:00:00Z" }, "s5-3": { s: "done", at: "2027-01-01T00:00:00Z" } });
  const q = B.queueOf(units, did, NOW);
  assert.deepStrictEqual([q[0].q.id, q[1].times, q.length], ["s5-1", 4, 13]);
});
test("the weakest topic has the biggest share missed or not tried", () => {
  const did = (id) => (questions.questions[id].topic === "t1" ? { s: "missed", at: "2027-01-01T00:00:00Z" } : questions.questions[id].topic === "t2" ? { s: "done", at: "2027-01-01T00:00:00Z" } : null);
  assert.deepStrictEqual(B.weakTopics(units, did).map((x) => x.id).slice(0, 1), ["t1"]);
  assert.ok(!B.weakTopics(units, did).some((x) => x.id === "t2"));
  assert.deepStrictEqual(B.countUnits(units, none), { done: 0, missed: 0, new: 15 });
});
test("a list sorts by one thing or by several in their order, and stays by date where they tie", () => {
  const list = B.listQuestions(questions), turn = new Map(list.map((q, n) => [q.id, n])), asked = (u) => u.times;
  const did = (id) => (questions.questions[id].topic === "t2" ? { s: "missed", at: "2027-01-02T00:00:00Z" } : questions.questions[id].topic === "t1" ? { s: "done", at: "2027-01-01T00:00:00Z" } : null);
  const each = units.flatMap((u) => u.all.map((q) => ({ ...u, q })));
  const sorted = (how, rows = units) => B.sortUnits(rows, how, { file: questions, did, asked, turn });
  const topicAt = new Map(B.inTurn(questions).map((x, n) => [x.id, n])), sitAt = new Map([...new Set(list.map((q) => q.s))].map((s, n) => [s, n]));
  const KEYS = { recent: (u) => sitAt.get(u.q.s), asked: (u) => -u.times, topic: (u) => topicAt.get(u.q.topic), old: (u) => Date.parse((did(u.q.id) || {}).at) || 0 };
  const inOrder = (rows, how) => rows.every((u, n) => { if (!n) return true; for (const k of how) { const d = KEYS[k](u) - KEYS[k](rows[n - 1]); if (d) return d > 0; } return true; });
  for (const rows of [units, each]) for (const how of [["recent"], ["asked"], ["topic"], ["old"], ["recent", "topic", "asked"], ["topic", "recent"], ["asked", "topic"], ["old", "asked", "recent", "topic"]]) {
    const out = sorted(how, rows);
    assert.ok(inOrder(out, how), how.join());
    assert.strictEqual(new Set(out.map((u) => u.q.id)).size, rows.length, how.join() + " lost a question");
  }
  assert.deepStrictEqual(sorted(["recent"]).map((u) => u.id), units.map((u) => u.id));
  assert.deepStrictEqual(sorted(["recent"], each).map((u) => u.q.id), list.map((q) => q.id));
  assert.notDeepStrictEqual(sorted(["topic", "recent"], each).map((u) => u.q.id), sorted(["recent", "topic"], each).map((u) => u.q.id));
  // A row for each time: one question's stay together under "asked".
  assert.strictEqual(sorted(["asked"], each).filter((u, i, l) => !i || l[i - 1].id !== u.id).length, units.length);
});
test("a mock has as many as asked, each repeat once, with the topics in proportion", () => {
  for (const n of [5, 10, 15, 40]) {
    const m = B.mockOf(units, all, n, () => 0.4);
    assert.strictEqual(m.length, Math.min(n, 15));
    assert.strictEqual(new Set(m.map((id) => questions.questions[id].g || id)).size, m.length);
  }
  const m = B.mockOf(units, all.filter((q) => q.topic === "t1"), 3, () => 0.4);
  assert.deepStrictEqual(m.map((id) => questions.questions[id].topic), ["t1", "t1", "t1"]);
});
test("a student's guess never counts in a score, and two marked options both do", () => {
  const a = { a: { given: [{ from: "student", pick: [0] }] }, b: { given: [{ from: "student", pick: [0] }, { from: "marked", pick: [1, 2] }] }, c: { given: [{ from: "marked", pick: [0] }, { from: "official", pick: [3] }] } };
  assert.deepStrictEqual(B.scoreOf(["a", "b", "c", "d"], { a: 0, b: 2, c: 0 }, a), { right: ["b"], wrong: ["c"], open: ["a", "d"] });
  assert.deepStrictEqual(B.kindsOf(a.b), ["marked", "student"]);
});
test("statistics need no answers, and a sitting with no year stays out of what came again", () => {
  const f = structuredClone(questions);
  delete f.sittings.s5.n;
  const st = B.statsOf(f, B.listQuestions(f));
  assert.deepStrictEqual(st.seen.map((s) => [s.id, s.again.length]), [["s1", 0], ["s2", 2], ["s3", 2], ["s4", 4]]);
  assert.strictEqual(st.repeats[0].times, 4);
  assert.deepStrictEqual([st.kinds.neg.length, st.kinds.clin.length, st.kinds.pic.length], [4, 1, 1]);
  assert.ok(!JSON.stringify(st).includes("given"));
});

test("a question whose exam nobody knows is in no exam, and a guess is only a guess until it's placed", () => {
  const f = structuredClone(questions);
  f.sittings.s0 = { name: "?", mixed: true };
  f.questions.x1 = { ...f.questions["s4-1"], s: "s0", n: 2 };
  f.questions.x2 = { s: "s0", n: 9, t: "What is fog?", o: ["A", "B"] };
  B.guessExams(f, ["x1", "x2"]);
  assert.deepStrictEqual([f.questions.x1.maybe, f.questions.x2.maybe, B.checkQuestions(f)], [{ s: "s4", why: "same" }, undefined, []]);
  assert.ok(!B.examsOf(f).some((x) => x.id === "s0"));
  assert.strictEqual(B.listQuestions(f).pop().loose, true);
  const timesOf = (file) => B.unitsOf(B.listQuestions(file)).find((u) => u.all.some((q) => q.id === "s4-1")).times;
  assert.strictEqual(timesOf(f), timesOf(questions), "the copy counts as one more exam");
  B.placeIn(f, "x1", "s4");
  assert.deepStrictEqual([f.questions.x1.s, f.questions.x1.n, f.questions.x1.maybe], ["s4", 0, undefined]);
  for (const bad of [{ s: "s0", why: "same" }, { s: "s9", why: "same" }, { s: "s4", why: "it's b" }]) { f.questions.x2.maybe = bad; assert.strictEqual(B.checkQuestions(f).length, 1); }
  f.questions["s5-1"].maybe = { s: "s4", why: "same" };
  assert.strictEqual(B.checkQuestions(f).length, 2, "a question of a known exam has a guess");
});
test("each different question counts once, by the best answer any of its versions has", () => {
  const q = (id, g, has) => ({ id, s: "s" + id, g, has }), none = { claude: {}, me: {} };
  const list = [q("1", "a"), q("2", "a", ["marked"]), q("3", "b", ["student"]), q("4", "b"), q("5"), q("6"), q("7"), q("8", "", ["student", "official"])];
  const p = { claude: { 1: {}, 4: {}, 5: {} }, me: { 5: {}, 6: {} } };
  assert.deepStrictEqual(B.answerCounts(list, p), { all: 8, units: 6, answered: 5, by: { official: 2, student: 1, claude: 1, me: 1 } });
  assert.deepStrictEqual(B.answerCounts(list, none), { all: 8, units: 6, answered: 3, by: { official: 2, student: 1, claude: 0, me: 0 } });
  assert.deepStrictEqual(B.answerCounts([], none), { all: 0, units: 0, answered: 0, by: { official: 0, student: 0, claude: 0, me: 0 } });
});
test("Claude disagrees only when its proposal has none of the supplied options", () => {
  const a = (...given) => ({ given: given.map(([from, ...pick]) => ({ from, pick })) }), says = (...pick) => ({ pick });
  assert.ok(B.disagrees(says(1), a(["official", 2])));
  assert.ok(!B.disagrees(says(2), a(["official", 1, 2])), "one of several that count");
  assert.ok(B.disagrees(says(1), a(["student", 1], ["official", 2])), "the official answer goes before a student's");
  assert.ok(!B.disagrees(says(1), a(["student", 1], ["student", 2])), "one of the students says the same");
  assert.ok(B.disagrees(says(0), a(["student", 1])));
  for (const [x, y] of [[undefined, a(["official", 1])], [{ text: "words alone" }, a(["official", 1])], [says(1), undefined], [says(1), a(["official"])]]) assert.ok(!B.disagrees(x, y));
});
test("the numbers an exam lacks are found, up to its last question", () => {
  const f = structuredClone(questions);
  delete f.questions["s4-2"];
  assert.deepStrictEqual([B.gapsIn(f, "s4"), B.gapsIn(f, "s5")], [[2], []]);
});

console.log(passed + " passed");
