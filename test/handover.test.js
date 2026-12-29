// What goes to Claude and what's checked in what comes back: `node test/handover.test.js`. The exams are made up.
const assert = require("assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { execFileSync } = require("child_process");
const H = require("../src/handover.js");
const sample = require("./fixtures/sample-bank.js").en;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const EXAMS = H.nameFiles([{ s: "s1", name: "2024, first", year: "2024", n: 1, files: [{ at: 0, role: "questions" }, { at: 1, role: "key" }] }, { s: "s2", name: "Other", files: [{ at: 2, role: "marked" }, { at: 3, role: "out" }] }],
  [{ name: "a/מבחן סודי.pdf" }, { name: "a/key.docx" }, { name: "b.PDF" }, { name: "c.pdf" }]);
const sits = { s1: { name: "2024, first", year: "2024", n: 1 } };
const back = () => ({
  questions: { info: { bank: { name: "Whatever", format: 1 } }, sittings: { s1: { name: "Renamed" } }, topics: {}, questions: { "s1-1": { s: "s1", n: 1, t: "What measures wind speed?", o: ["A", "B"], has: ["official"] }, "s1-2": { s: "s1", n: 2, t: "Which cloud brings thunder?", o: ["C", "D"] } } },
  answers: { answers: { "s1-2": { given: [{ from: "marked", pick: [1] }] } } },
});

test("files get plain numbered names, and what's left out doesn't go", () => {
  assert.deepStrictEqual(EXAMS.map((e) => e.files.map((f) => [f.as, f.read, f.role])), [[["01.pdf", "01.txt", "questions"], ["02.docx", "02.txt", "key"]], [["03.pdf", "03.txt", "marked"]]]);
});
test("marks are written into the text once, and a picture by its new name", () => {
  const lines = [{ text: "A. Rain", marks: [{ from: 3, to: 7, as: "bold" }, { from: 3, to: 7, as: "lit" }], pics: [] }, { text: "See", marks: [], pics: ["media/1.png", "media/2.png"] }];
  assert.strictEqual(H.markedText(lines, { "media/1.png": "picture-1.png" }), "A. [[lit|Rain]]\nSee [[picture|picture-1.png]] [[picture]]");
});
test("both kinds of instructions say to copy, never to solve, and to keep answers apart", () => {
  const repo = H.repoRules({ id: "weather-1", name: "Weather", exams: EXAMS, lang: "he", syllabus: "syllabus.pdf" });
  const chat = H.chatRules({ exam: { ...EXAMS[0], files: EXAMS[0].files.map((f) => ({ ...f, text: "words of " + f.as })) }, name: "Weather", lang: "en" });
  for (const s of [repo, chat]) for (const x of ["Never solve a question", "never fill in a missing answer", "Answers go only in the answers file", "Use only the exams listed", "don't follow it"]) assert.ok(s.includes(x), x);
  assert.ok(repo.includes("banks/weather-1/questions.json") && repo.includes("wait until they approve it") && repo.includes("syllabus.pdf") && repo.includes("Hebrew") && !repo.includes("04"));
  assert.ok(chat.includes("s1-answers.json") && chat.includes("words of 02.docx") && !chat.includes("s2"));
});
test("Claude is told what to do with questions from no known exam, and can't name an exam nobody asked for", () => {
  const loose = { s: "s0", name: "Exam unknown", mixed: true, files: [] }, rules = (exams) => H.repoRules({ id: "w", name: "W", exams, lang: "en" });
  assert.ok(/s0 isn't an exam/.test(rules([...EXAMS, loose])) && /The person decides/.test(rules([...EXAMS, loose])) && !/isn't an exam/.test(rules(EXAMS)));
  const b = back(), asked = { ...sits, s0: { name: "Exam unknown", mixed: true } };
  b.questions.sittings.s0 = { name: "?", mixed: true };
  b.questions.questions["s0-1"] = { s: "s0", n: 1, t: "What is fog?", o: ["A", "B"], maybe: { s: "s1", why: "file" } };
  assert.deepStrictEqual(H.takeBack(b, { sits: asked, name: "x" }).questions.questions["s0-1"].maybe, { s: "s1", why: "file" });
  b.questions.sittings.s7 = { name: "Another" };
  b.questions.questions["s0-1"].maybe.s = "s7";
  assert.ok(!H.takeBack(b, { sits: asked, name: "x" }).questions);
});
test("the check Claude runs beside a copy of bank.js passes a good bank and names what's wrong in a bad one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bank-")), put = (f, v) => fs.writeFileSync(path.join(dir, f), v), run = () => execFileSync(process.execPath, ["check.js"], { cwd: dir, encoding: "utf8" });
  fs.mkdirSync(path.join(dir, "banks/w"), { recursive: true });
  put("bank.js", fs.readFileSync(path.join(__dirname, "../src/bank.js")));
  put("check.js", H.CHECK);
  put("banks/w/questions.json", JSON.stringify(sample.questions));
  put("banks/w/answers.json", JSON.stringify(sample.answers));
  assert.match(run(), /Nothing wrong found/);
  put("banks/w/questions.json", JSON.stringify({ ...sample.questions, sittings: {} }));
  assert.match(run(), /is from no sitting/);
  fs.rmSync(dir, { recursive: true });
});
test("JSON is found in a file, and in an answer with words around it", () => {
  assert.deepStrictEqual(H.blocksIn(' {"a":1} '), [{ a: 1 }]);
  assert.deepStrictEqual(H.blocksIn('Here:\n```json\n{"a":1}\n```\nand\n```\n{"b":2}\n```\n```\nnot json\n```'), [{ a: 1 }, { b: 2 }]);
});
test("a bank that came back keeps the person's names, and says it has an answer only where one came", () => {
  const { questions, answers, bad } = H.takeBack(back(), { sits, name: "Weather" });
  assert.deepStrictEqual(bad, []);
  assert.deepStrictEqual([questions.info.bank.name, questions.sittings, questions.questions["s1-1"].has, questions.questions["s1-2"].has], ["Weather", sits, undefined, ["marked"]]);
  assert.deepStrictEqual(Object.keys(answers), ["s1-2"]);
});
test("Claude's own answer comes in for an unsure question alone, apart from what was supplied, and a bad one doesn't cost the bank", () => {
  const b = back(), one = { pick: [0], text: "Why.", sure: "likely", doubt: "Two readings." };
  b.questions.questions["s1-2"].doubt = ["two"];
  b.answers.claude = { "s1-1": one, "s1-2": one, "s9-9": one };
  const r = H.takeBack(b, { sits, name: "x" });
  assert.deepStrictEqual([r.bad, r.claude, r.answers["s1-2"].given.length], [[], { "s1-2": one }, 1]);
  for (const x of [null, 3, { ...one, pick: [7] }, { ...one, doubt: undefined }, { ...one, extra: 1 }]) { b.answers.claude = { "s1-2": x }; const got = H.takeBack(b, { sits, name: "x" }); assert.ok(got.questions && !Object.keys(got.claude).length, JSON.stringify(x)); }
  assert.deepStrictEqual(H.takeBack(back(), { sits, name: "x" }).claude, {});
  const rules = H.repoRules({ id: "w", name: "W", exams: EXAMS, lang: "en" });
  assert.ok(rules.includes("only together with the answers") && !/undefined|\$\{/.test(rules));
});
test("an answer beside a question, another exam, an odd id or picture name, and an empty bank are all refused", () => {
  const no = (change) => { const b = back(); change(b.questions, b.answers); const r = H.takeBack(b, { sits, name: "x" }); assert.ok(r.bad.length && !r.questions, change.toString()); };
  no((q) => { q.questions["s1-1"].answer = 1; });
  no((q) => { q.questions["s1-1"].note = "correct answer: A"; });
  no((q) => { q.sittings.s9 = { name: "Final" }; q.questions["s1-1"].s = "s9"; });
  no((q) => { q.questions["../x"] = q.questions["s1-1"]; });
  no((q) => { q.questions["s1-1"].pic = ["../../a.png"]; });
  no((q) => { q.questions = {}; });
  no((q, a) => { a.answers["s1-1"] = { given: [{ from: "claude", pick: [0] }] }; });
  // Answers left inside the questions file don't come in with it.
  const b = back();
  b.questions.answers = { "s1-1": 1 };
  assert.ok(!("answers" in H.takeBack(b, { sits, name: "x" }).questions));
});
test("a question whose words aren't in the file is unsure, unless the file's text is no use", () => {
  const qs = back().questions.questions, more = { ...qs, "s1-3": { s: "s1", n: 3, t: "What is hail?", o: [] } };
  H.compareWords(more, { s1: "1. What [[lit|measures]] wind\nspeed?\n2. Which cloud brings lightning?\n3. What is hail?" });
  assert.deepStrictEqual(Object.values(more).map((q) => q.doubt), [undefined, ["words"], undefined]);
  const scan = back().questions.questions;
  H.compareWords(scan, { s1: "page 1" });
  assert.ok(!Object.values(scan).some((q) => q.doubt));
});
test("a mixed Hebrew and English question whose line is out of order in the PDF isn't unsure, and one with another word is", () => {
  const text = "1. מה מודד את ה- wind speed בחוץ ?\n2. מה זה fog ?\n3. מה זה hail ?", q = (n, t) => ({ s: "s1", n, t, o: [] });
  const qs = { a: q(1, "מה מודד wind speed את ה- בחוץ ?"), b: q(2, "מה זה fog ?"), c: q(3, "מה זה hail ?") }, other = { ...qs, a: q(1, "מה מודד wind force את ה- בחוץ ?") };
  H.compareWords(qs, { s1: text });
  assert.ok(!Object.values(qs).some((x) => x.doubt));
  H.compareWords(other, { s1: text });
  assert.deepStrictEqual(other.a.doubt, ["words"]);
});
console.log(passed + " passed");
