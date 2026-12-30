// Adding exam files to a bank that's there: `node test/bankadd.test.js`. Everything in it is made up.
const assert = require("assert");
const A = require("../src/bankadd.js"), B = require("../src/bank.js"), R = require("../src/examread.js"), J = require("../src/bankjoin.js");
const sample = require("./fixtures/sample-bank.js");

const whole = (lang = "en") => ({ questions: structuredClone(sample[lang].questions), answers: structuredClone(sample[lang].answers.answers), proposals: { me: {}, claude: {}, whys: {} } });
const from = (p, s) => B.listQuestions(p.questions, (q) => q.s === s).map((q) => ({ n: q.n, t: q.t, o: q.o, doubt: [], given: ((p.answers[q.id] || {}).given || []) }));
const RAIN = { n: 1, t: "What falls from a rain cloud?", o: ["Water", "Sand", "Leaves", "Salt"], doubt: [], given: [{ from: "official", pick: [0] }] };
const SNOW = { n: 2, t: "What is snow made of?", o: ["Ice", "Salt", "Cotton", "Dust"], doubt: [], given: [] };
const fine = (p) => assert.deepStrictEqual([...B.checkQuestions(p.questions), ...B.checkAnswers({ answers: p.answers }, p.questions)], []);
const put = (p, ...exams) => { const r = A.addExams(p, exams); fine(p); return r; };

let passed = 0;
function test(name, f) {
  try { f(); passed++; console.log("  ok - " + name); } catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}

test("a new exam goes in at its place in time, and nothing that was there changes", () => {
  const p = whole(), was = structuredClone(p), { plans: [x] } = put(p, { name: "2022, second session", year: "2022", qs: [RAIN, SNOW] });
  assert.deepStrictEqual([x.isNew, x.add.length, p.questions.sittings[x.to].n], [true, 2, 1.5]);
  assert.deepStrictEqual(B.examsOf(p.questions).map((s) => s.year), ["2025", "2024", "2024", "2023", "2022", "2020"]);
  for (const k of Object.keys(was.questions.questions)) assert.deepStrictEqual([p.questions.questions[k], p.answers[k]], [was.questions.questions[k], was.answers[k]]);
  const { plans: [y] } = put(p, { name: "2030, first session", year: "2030", qs: [{ ...SNOW, t: "Another?" }] });
  assert.strictEqual(p.questions.sittings[y.to].n, 6);
});
test("the same file again adds nothing, whatever it's called", () => {
  const p = whole(), was = structuredClone(p);
  for (const name of ["2024, first session", "scan of an exam"]) { const { plans: [x] } = put(p, { name, qs: from(p, "s3") }); assert.deepStrictEqual([x.to, x.add.length, x.give.length, x.clash, x.same], ["s3", 0, 0, 0, from(p, "s3").length]); }
  assert.deepStrictEqual(p, was);
  put(p, { name: "2022", year: "2022", qs: [RAIN, SNOW] });
  const once = structuredClone(p), { plans: [x] } = put(p, { name: "2022", year: "2022", qs: [RAIN, SNOW] });
  assert.deepStrictEqual([x.isNew, x.same, p], [false, 2, once]);
});
test("the same questions under another date are another exam", () => {
  const p = whole(), { plans: [x] } = put(p, { name: "2019, first session", year: "2019", qs: from(p, "s3") });
  assert.ok(x.isNew && x.add.length === from(p, "s3").length);
  assert.ok(x.add.every(({ k }) => p.questions.questions[k].g && p.questions.questions[k].topic), "they're repeats, with the topic of the ones there");
});
test("another copy of an exam adds only the question that was missing", () => {
  const p = whole(), all = from(p, "s4"), k = B.listQuestions(p.questions, (q) => q.s === "s4" && q.n === 3)[0].id;
  delete p.questions.questions[k]; delete p.answers[k];
  const { plans: [x] } = put(p, { name: "2024, second session", year: "2024", qs: all });
  assert.deepStrictEqual([x.to, x.add.map((a) => a.q.n), x.same], ["s4", [3], all.length - 1]);
  assert.strictEqual(B.listQuestions(p.questions, (q) => q.s === "s4").length, all.length);
});
test("an answer key fills in what's missing, and never writes over an answer that's there", () => {
  const p = whole(), n = from(p, "s5").length, key = Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, [0]]));
  const { plans: [x] } = put(p, { name: "2025 session 1", year: "2025", key, qs: [] });
  assert.deepStrictEqual([x.to, x.give.length], ["s5", n]);
  assert.ok(B.listQuestions(p.questions, (q) => q.s === "s5").every((q) => q.has[0] === "official"));
  const was = structuredClone(p), { plans: [y] } = put(p, { name: "2025, first session", key: { ...key, 1: [1] }, qs: [] });
  assert.deepStrictEqual([y.give.length, y.clash], [0, 1]);
  assert.deepStrictEqual(p, was);
});
test("a key that names no exam of the bank waits for the person, who can place it", () => {
  const p = whole(), key = { 1: [0], 2: [0], 9: [1], 40: [2] };
  assert.deepStrictEqual([A.planAll(p, [{ name: "answers", key, qs: [] }]).plans[0].to, A.planAll(p, [{ name: "2024", year: "2024", key, qs: [] }]).plans[0].to], ["", ""]);
  const { plans: [x] } = put(p, { name: "answers", key, qs: [], to: "s5" });
  assert.deepStrictEqual(x.give.map((g) => g.k), ["s5-1", "s5-2"]);
  const far = whole();
  assert.strictEqual(A.addExams(far, [{ name: "k", key: { 1: [7], 2: [0], 3: [0] }, qs: [], to: "s5" }]).plans[0].unfit, 1);
  fine(far);
});
test("a marked copy with its options in another order answers the same option", () => {
  const p = whole(), qs = from(p, "s5").map((q) => ({ ...q, o: [...q.o].reverse(), given: [{ from: "marked", pick: [0] }] }));
  put(p, { name: "2025, first session", qs });
  for (const q of B.listQuestions(p.questions, (x) => x.s === "s5")) assert.deepStrictEqual(p.answers[q.id].given[0].pick, [q.o.length - 1]);
});
test("a question the person fixed is known by its words from before, and stays fixed", () => {
  const p = whole(), qs = from(p, "s3"), q = p.questions.questions["s3-1"];
  q.was = { t: q.t, o: q.o }; q.t = "Words of my own"; q.o = q.o.map((o) => o + "!");
  const { plans: [x] } = put(p, { name: "2024, first session", qs });
  assert.deepStrictEqual([x.add.length, x.other, p.questions.questions["s3-1"].t], [0, 0, "Words of my own"]);
});
test("a question that was read wrong is put right by a better copy, with its answer", () => {
  const p = whole(), qs = from(p, "s3"), q = p.questions.questions["s3-1"];
  Object.assign(q, { o: q.o.slice(0, 2), doubt: ["few"] }); delete q.has; delete p.answers["s3-1"];
  const { plans: [x] } = put(p, { name: "2024, first session", qs });
  assert.deepStrictEqual([x.mend.length, q.o, q.doubt, q.has], [1, qs[0].o, undefined, ["official"]]);
});
test("questions that only say 'which is correct' aren't one because of it", () => {
  const p = whole(), t = "Which is correct?";
  put(p, { name: "2022", year: "2022", qs: [{ ...RAIN, t }, { ...SNOW, t }] });
  const { plans: [x] } = put(p, { name: "2022", year: "2022", qs: [{ ...RAIN, t }, { ...SNOW, t }, { n: 3, t, o: ["Fog", "Mist"], given: [] }] });
  assert.deepStrictEqual([x.same, x.add.length], [2, 1]);
});
test("another question under a number that's taken stays out and is counted", () => {
  const p = whole(), qs = from(p, "s4");
  qs[0] = { ...RAIN, n: 1 };
  const { plans: [x] } = put(p, { name: "2024, second session", qs });
  assert.deepStrictEqual([x.other, x.add.length], [1, 0]);
});
test("questions of no known exam share one place, and the same ones don't go in twice", () => {
  const p = whole(), e = { name: "Exam unknown", mixed: true, qs: [RAIN, SNOW, { ...from(p, "s3")[0], n: 1 }] }, { plans: [x] } = put(p, e);
  assert.deepStrictEqual([x.add.length, p.questions.sittings[x.to].mixed], [3, true]);
  assert.strictEqual(Object.values(p.questions.questions).filter((q) => q.maybe).length, 1);
  const { plans: [y] } = put(p, { ...e, qs: [...e.qs, { n: 1, t: "What is fog?", o: ["A cloud", "Smoke"], given: [] }] });
  assert.deepStrictEqual([y.to, y.same, y.add.length], [x.to, 3, 1]);
});
test("in a shared bank an answer to someone else's question is left to them, and two people's same exam is one", () => {
  const p = whole(), key = { 1: [0], 2: [0], 3: [0] };
  assert.deepStrictEqual([A.addExams(p, [{ name: "2025, first session", key, qs: [] }], { may: () => false }).plans[0]].map((x) => [x.give.length, x.barred]), [[0, 3]]);
  const [a, b] = [whole(), whole()].map((x) => { put(x, { name: "2022, second session", year: "2022", qs: [RAIN, SNOW] }); return x; });
  assert.deepStrictEqual(Object.keys(a.questions.questions), Object.keys(b.questions.questions));
  for (const k of Object.keys(a.questions.questions)) assert.strictEqual(J.typedAt(k), 0);
});
test("undo takes out what went in and keeps what was done since", () => {
  const p = whole(), was = structuredClone(p), { leaveAgain } = put(p, { name: "2022", year: "2022", qs: [RAIN, ...from(p, "s3").slice(1)] }, { name: "2025, first session", key: { 1: [0], 2: [0], 3: [1] }, qs: [] });
  p.questions.topics.t9 = { name: "New", n: 9 };
  leaveAgain(p);
  delete p.questions.topics.t9;
  assert.deepStrictEqual(p, was);
});
test("what it would do changes nothing yet, and two files for one exam count once", () => {
  const p = whole(), was = structuredClone(p), e = { name: "2022", year: "2022", qs: [RAIN, SNOW] }, { plans, after } = A.planAll(p, [e, e]);
  assert.deepStrictEqual(p, was);
  assert.deepStrictEqual([plans[0].add.length, plans[1].add.length, plans[1].same], [2, 0, 2]);
  assert.strictEqual(Object.keys(after.questions.questions).length, Object.keys(was.questions.questions).length + 2);
});
test("a new question gets a topic of the bank when its words fit one", () => {
  const p = whole(), { plans: [x] } = put(p, { name: "2022", year: "2022", qs: [{ n: 1, t: "Which tool is best for measuring the weather at sea?", o: ["a", "b"], given: [] }, { n: 2, t: "Who?", o: ["Me", "You"], given: [] }] });
  assert.deepStrictEqual(x.add.map(({ k }) => p.questions.questions[k].topic), ["t5", undefined]);
});
test("a Hebrew exam is matched by its Hebrew date", () => {
  const p = whole("he");
  assert.strictEqual(A.planAll(p, [{ name: "אקלים 2025 מועד א", key: { 1: [0] }, qs: [] }]).plans[0].to, "s5");
  assert.ok(R.sameDate(R.examDates("תשפ\"ה מועד א"), R.examDates("2024-25, moed A")));
});
console.log(passed + " passed");
