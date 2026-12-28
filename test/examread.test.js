// Turning exam files into questions: `node test/examread.test.js`. The
// files are made up, in fixtures/exam-files.js; browser.js reads the PDFs.
const assert = require("assert");
const { unzip, decode } = require("../src/formats.js");
const Docx = require("../src/docx.js");
const R = require("../src/examread.js");
const B = require("../src/bank.js");
const F = require("./fixtures/exam-files.js");

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const open = async (bytes) => Docx.read(Object.fromEntries((await unzip(bytes, { also: Docx.wanted })).map((f) => [f.name, decode(f.bytes)])));
const file = async (name, bytes) => R.readFile({ name, lines: await open(bytes) });
const words = (name, text) => R.readFile({ name, lines: text.split("\n").map((t) => ({ text: t, marks: [], pics: [] })) });
const same = (q, [t, o]) => assert.deepStrictEqual([q.t, q.o.map((x) => x.text || x)], [t, o]);
const exam = (files) => R.putTogether(R.pairUp(files)[0], files);

(async () => {
  await test("a Word file gives its questions with the numbers Word draws itself", async () => {
    const f = await file("he.docx", F.heDoc());
    assert.deepStrictEqual([f.kind, f.year, f.moed, f.says, f.qs.length], ["questions", "2025", 1, 4, 4]);
    f.qs.forEach((q, i) => same(q, F.HE[i]));
  });
  await test("a highlighted copy goes with its exam, and its answers are kept as marked", async () => {
    const files = [await file("a/clean.docx", F.heDoc()), await file("a/other name solved.docx", F.heDoc(true))], pairs = R.pairUp(files);
    assert.deepStrictEqual(pairs.map((e) => e.files.map((x) => x.role)), [["questions", "marked"]]);
    const { qs, missing } = R.putTogether(pairs[0], files);
    assert.deepStrictEqual(qs.map((q) => q.given), F.HE.map(([, , right]) => [{ from: "marked", pick: [right] }]));
    assert.deepStrictEqual([missing, qs.some((q) => q.doubt.length)], [[], false]);
    assert.ok(qs[2].neg && !qs[0].neg);
  });
  await test("a key is copied by its numbers, in a table, in lines, in rows and at the end of the exam", async () => {
    const exam4 = "2024 moed a\n" + F.EN.slice(0, 4).map(([t, o], i) => `${i + 1}. ${t}\n${o.map((x, n) => "ABCD"[n] + ") " + x).join("\n")}`).join("\n"), right = [1, 2, 2, 0];
    const asks = (files) => assert.deepStrictEqual(exam(files).qs.map((q) => q.given), right.map((n) => [{ from: "official", pick: [n] }]));
    asks([words("x.pdf", exam4), await file("key 2024 moed a.docx", F.enKey())]);
    asks([words("x.pdf", exam4), words("key 2024 moed a.txt", "1-b 2-c\n3-c 4-a")]);
    asks([words("x.pdf", exam4), words("key 2024 moed a.txt", "1 2 3 4\nb c c a")]);
    asks([words("x.pdf", exam4 + "\nAnswers\n1. B\n2. C\n3. C\n4. A")]);
    let n = 0;
    asks([words("x.pdf", exam4.split("\n").flatMap((l) => (l.startsWith("D)") ? [l, "Answer: " + "BCCA"[n++]] : [l])).join("\n"))]);
  });
  await test("a student's answers are never counted as official", async () => {
    const q = "1. One?\nA. x\nB. y\n2. Two?\nA. z\nB. w\n3. Three?\nA. k\nB. l", files = [words("2024 moed a.pdf", q), words("student key 2024 moed a.txt", "1. a\n2. b\n3. a")];
    assert.deepStrictEqual(exam(files).qs.map((x) => x.given[0].from), ["student", "student", "student"]);
  });
  await test("what can't be told is unsure, with its answer held and never guessed", async () => {
    const text = "1. One?\nA. a1\nB. b1\nC. c1\nD. d1\n2. Two?\nA. a2   B. b2\nC. c2 D. d2\n3. See the figure\nA. a3\nB. b3\nC. c3\nD. d3\n5. Five?\nA. a5\nB. b5\nC. c5\nD. d5";
    const { qs, missing } = exam([words("2024 moed a.pdf", text), words("key 2024 moed a.txt", "1. a\n2. d\n3. b\n5. c")]);
    assert.deepStrictEqual(qs.map((q) => [q.n, q.doubt.sort(), q.given.length, q.held.length]), [[1, [], 1, 0], [2, ["few", "key"], 0, 1], [3, ["picture"], 1, 0], [5, [], 1, 0]]);
    assert.deepStrictEqual(missing, [4]);
    assert.deepStrictEqual(qs[1].o, ["a2", "b2", "c2 D. d2"]);
  });
  await test("two marked options are both kept, and a number inside a question doesn't cut it", async () => {
    const lines = "1. At 3.5 km, which\n2 of these fit?\nA. x\nB. y\n2. Next?\nA. z\nB. w".split("\n").map((t) => ({ text: t, marks: /^[AB]\. [xy]/.test(t) ? [{ from: 3, to: 4, as: "lit" }] : [], pics: [] }));
    const { qs } = exam([R.readFile({ name: "x.docx", lines })]);
    assert.deepStrictEqual([qs.length, qs[0].t, qs[0].given, qs[0].doubt], [2, "At 3.5 km, which 2 of these fit?", [{ from: "marked", pick: [0, 1] }], ["two"]]);
  });
  await test("text shared by some questions goes with each, and a line that repeats on every page goes with none", async () => {
    const lines = "1. One?\nA. a\nB. b\nQuestions 2-3 are about this storm:\nIt came from the sea.\n2. Two?\nA. c\nB. d\n3. Three?\nA. e\nB. f\n4. Four?\nA. g\nB. h".split("\n").map((text, i) => ({ text, marks: [], pics: [], page: 1 + Math.floor(i / 4) }));
    for (const page of [1, 2, 3, 4]) lines.push({ text: "Weather, page " + page, marks: [], pics: [], page });
    lines.sort((a, b) => a.page - b.page);
    const { qs } = exam([R.readFile({ name: "x.pdf", lines })]);
    assert.deepStrictEqual(qs.map((q) => q.lead), ["", "It came from the sea.", "It came from the sea.", ""]);
    assert.ok(!JSON.stringify(qs.map((q) => [q.t, q.o])).includes("Weather, page"));
  });
  await test("Hebrew in a PDF is read from the right with its English in place, and turned when it's kept back to front", async () => {
    const it = (str, x, w) => ({ str, x, w, y: 10, size: 12 });
    assert.strictEqual(R.linesOf([it("הענן", 280, 30), it("Cumulus", 200, 40), it("Cloud", 244, 32), it("נוצר נמוך", 146, 50)])[0].text, "הענן Cumulus Cloud נוצר נמוך");
    const turned = (s) => [...s].reverse().join(""), text = ["1. איזה ענן נוצר נמוך בחורף?", "א. ענן", "ב. גשם", "2. ממה נוצרים שלושה עננים?", "א. ממים", "ב. מאוויר חם"];
    const f = R.readFile({ name: "x.pdf", lines: text.map((t) => ({ text: turned(t), marks: [], pics: [] })) });
    assert.deepStrictEqual([f.back, f.qs.map((q) => q.t)], [true, ["איזה ענן נוצר נמוך בחורף?", "ממה נוצרים שלושה עננים?"]]);
  });
  await test("topics come from a syllabus or a written list, and only a question that fits one gets it", async () => {
    const topics = R.topicsIn(await open(F.syllabus())), qs = Object.fromEntries([...F.EN, ["Who wrote it?", ["Me", "You"]]].map(([t, o], i) => ["q" + (i + 1), { t, o }]));
    assert.deepStrictEqual(topics.map((x) => x.name), F.SYLLABUS.map(([t]) => t));
    const got = R.sortBy(topics, qs);
    assert.deepStrictEqual([got.q1, got.q2, got.q4, got.q6], [2, 1, 0, undefined]);
    assert.deepStrictEqual(R.topicsFrom("**1. Clouds**: cirrus, rain\n- Wind\n\nWind"), [{ name: "Clouds", words: "cirrus, rain" }, { name: "Wind", words: "" }]);
  });
  await test("the same words in two sittings are one question, and a file with no questions stays out", async () => {
    const qs = { a: { s: "s1", t: "What is hail?", o: ["Ice", "Fog"] }, b: { s: "s2", t: "What is hail", o: ["Fog", "Ice"] }, c: { s: "s2", t: "What is hail?", o: ["Rain", "Wind"] } };
    R.joinSame(qs);
    assert.ok(qs.a.g && qs.a.g === qs.b.g && !qs.c.g);
    const files = [words("notes.pdf", "Some words about the weather."), words("2024.pdf", "1. A?\nA. x\nB. y\n2. B?\nA. z\nB. w"), R.readFile({ name: "scan.pdf", lines: [], thin: true })];
    assert.deepStrictEqual(R.pairUp(files).map((e) => [files[e.files[0].at].kind, e.out]), [["questions", false], ["none", true], ["scan", true]]);
  });
  await test("a key joins its exam when it says less about it, and when it can't be read here", () => {
    const three = "1. A?\nA. x\nB. y\n2. B?\nA. z\nB. w\n3. C?\nA. v\nB. u", exam = words("Midterm 2024 moed B.pdf", "Weather, semester 1\n" + three), readable = words("Midterm 2024 moed B key.pdf", "1. a\n2. b\n3. a"), table = words("Midterm 2024 moed B - Answer Key.pdf", "Weather\n1 1 3\n2 2 1"), other = words("Midterm 2024 moed A.pdf", three.replace(/\?/g, " then?"));
    const joined = (files) => R.pairUp(files).map((e) => e.files.map((x) => [x.at, x.role]));
    assert.deepStrictEqual([exam.sem, readable.kind, table.kind], [1, "key", "none"]);
    assert.deepStrictEqual(joined([exam, readable]), [[[0, "questions"], [1, "key"]]]);
    assert.deepStrictEqual(joined([table, exam, other]), [[[1, "questions"], [0, "key"]], [[2, "questions"]]]);
    assert.strictEqual(joined([words("Midterm 2024 key.pdf", "1. a\n2. b\n3. a"), exam, other]).length, 3, "one that fits two exams is left for the person");
  });
  await test("a file with several exams is split by the dates in it, and a part with none is from no known exam", () => {
    const three = (words) => [1, 2, 3].map((n) => `${n}. ${words} ${n}?\nA. a${n}\nB. b${n}`).join("\n"), all = ["Weather 2023, first sitting", three("Rain"), "Weather 2024, second sitting", three("Snow"), "More questions", three("Fog"), "Answer key 2023, first sitting", "1. a\n2. b\n3. a"].join("\n");
    const parts = R.splitExams(words("all.docx", all));
    assert.deepStrictEqual(parts.map((p) => [p.kind, p.year || "", p.moed || 0, p.qs.length, !!p.loose]), [["questions", "2023", 1, 3, false], ["questions", "2024", 2, 3, false], ["questions", "", 0, 3, true], ["key", "2023", 1, 0, false]]);
    const pairs = R.pairUp(parts);
    assert.deepStrictEqual(pairs.map((e) => [e.year, e.files.length, !!e.mixed]), [["2024", 1, false], ["2023", 2, false], ["", 1, true]]);
    assert.deepStrictEqual(R.putTogether(pairs[1], parts).qs.map((q) => q.given[0].pick), [[0], [1], [0]]);
    const one = words("2024 moed a.docx", three("Rain") + "\nAnswers\n1. a\n2. b\n3. a");
    assert.strictEqual(R.splitExams(one)[0], one, "an exam with its own key was split");
  });
  await test("a course's past exam is matched to a sitting by its dates, only when nothing else fits", () => {
    const pair = (sits, past) => R.pairPast(sits.map((name, id) => ({ id, name })), past.map((title, id) => ({ id, title }))).map(([s, p]) => [s.name, p.title]);
    assert.deepStrictEqual(pair(["2024-25, Moed A", "2024-25, Moed B"], ["2025, first sitting", "2025, second sitting", "2022, first sitting"]), [["2024-25, Moed A", "2025, first sitting"], ["2024-25, Moed B", "2025, second sitting"]]);
    assert.deepStrictEqual(pair(["תשפ\"ד, מועד א"], ["2024, first sitting"]), [["תשפ\"ד, מועד א", "2024, first sitting"]]);
    assert.deepStrictEqual(pair(["2024-25, Moed A", "2025-26, Moed A"], ["2025, first sitting"]), [], "either could be it");
    assert.deepStrictEqual(pair(["2024"], ["2024, first sitting"]), [], "it doesn't say which sitting");
  });
  await test("a session's letter or number says which exam a file is, and a year or a question's number never does", () => {
    const moed = (name, text = "") => words(name, text).moed || 0;
    assert.deepStrictEqual(["2024 Session A.pdf", "2024_session_b.pdf", "Session C, 2024.pdf", "2024, second session.pdf", "2024 sitting B.pdf", "first session 2024.pdf", "Session 2024.pdf", "2024 obsession 3.pdf"].map((n) => moed(n)), [1, 2, 3, 2, 2, 1, 0, 0]);
    assert.strictEqual(moed("x.pdf", "Weather 2024, second session\n1. What is hail?\nA. Ice\nB. Fog"), 2);
  });
  await test("a fixed question's answers stay with what they name, and one that fits nothing is dropped", () => {
    const was = ["Hail", "Sleet", "Dew D. Drizzle"], now = ["Hail", "Sleet", "Dew", "Drizzle"], fit = (from, pick, o = now) => B.refit([{ from, pick }], was, o).map((g) => g.pick);
    assert.deepStrictEqual([fit("official", [3]), fit("marked", [1]), fit("marked", [2]), fit("marked", [1], ["Sleet", "Hail"]), fit("official", [4])], [[[3]], [[1]], [], [[0]], []]);
  });
  await test("a bank refuses a doubt it doesn't know", () => {
    const f = (doubt) => ({ info: { bank: { name: "x", format: 1 } }, sittings: { s1: { name: "1" } }, topics: {}, questions: { a: { s: "s1", n: 1, t: "?", o: [], doubt } } });
    assert.deepStrictEqual([B.checkQuestions(f(["few"])).length, B.checkQuestions(f(["answer is b"])).length, B.checkQuestions(f([])).length], [0, 1, 1]);
    // What's unclear in the exam itself isn't a question that was read wrong.
    for (const d of ["marks", "clash", "fit"]) assert.deepStrictEqual([B.checkQuestions(f([d])).length, B.isMisread({ doubt: [d] }), B.isMisread({ doubt: [d, "few"] })], [0, false, true]);
  });
  console.log(passed + " passed");
})();
