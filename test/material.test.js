// material.js: a document from Markdown, a Word file's lines and a PDF's, its terms and where they lead, a newer version of
// it, the links in an explanation, and what a file is refused for. The summary and questions are made up.
const assert = require("assert"), fs = require("fs"), path = require("path");
const M = require("../src/material.js"), { questions } = require("./fixtures/sample-bank.js").en;

let passed = 0;
const it = (name, f) => { try { f(); passed++; console.log("  ok - " + name); } catch (e) { console.log("  FAIL - " + name + "\n    " + e.message); process.exitCode = 1; } };
const text = fs.readFileSync(path.join(__dirname, "fixtures", "sample-summary.md"), "utf8");
const made = (words = text, m = M.blank(), into) => { M.addTo(m, "Weather summary", M.fromMarkdown(words), into); return m; };
const termNamed = (m, s) => Object.entries(m.terms).find(([, x]) => x.w[0] === s);
const partNamed = (m, s) => Object.entries(m.parts).find(([, x]) => x.t === s);

it("reads chapters, tables, lists and terms, and leads each term to where it's taught", () => {
  const m = made();
  assert.deepStrictEqual(M.checkMaterial(m), []);
  assert.deepStrictEqual(M.partsOf(m, "d1").filter((p) => p.h === 1).map((p) => p.t), ["", "1. Clouds and rain", "2. Fronts and storms", "3. Pressure and wind", "Glossary"]);
  assert.strictEqual(termNamed(m, "Cold front")[1].p, partNamed(m, "Cold front")[0]);
  assert.strictEqual(termNamed(m, "Barometer")[1].p, partNamed(m, "3. Pressure and wind")[0]);
  assert.deepStrictEqual(termNamed(m, "Cumulonimbus")[1].w, ["Cumulonimbus", "storm cloud"]);
  assert.deepStrictEqual(partNamed(m, "Cold front")[1].b.map((b) => b[0]), ["p", "table"]);
  assert.deepStrictEqual(partNamed(m, "Storms")[1].b[0], ["ol", ["Warm sea water gives a tropical storm its energy.", "Over land it weakens."]]);
});
it("finds the chapter of a topic, and none when nothing fits", () => {
  const m = made();
  assert.strictEqual(M.chapterFor(m, "Fronts and storms"), partNamed(m, "2. Fronts and storms")[0]);
  assert.strictEqual(M.chapterFor(m, "Climate zones"), null);
  assert.strictEqual(M.chapterOf(m, partNamed(m, "Storms")[0]).t, "2. Fronts and storms");
});
it("lists every document's terms by the alphabet, whatever the case, each with its chapter", () => {
  const m = made();
  M.addTo(m, "Lab notes", M.fromMarkdown("## 1. Tools\n\nAn anemometer turns.\n\n## Glossary\n\n- anemometer: it measures the wind.\n- Barometer: the one in the lab.\n"));
  const all = M.allTerms(m);
  assert.deepStrictEqual(all.map((x) => x.w[0]), ["Air mass", "anemometer", "Barometer", "Barometer", "Cold front", "Cumulonimbus", "Warm front"]);
  assert.deepStrictEqual(all.filter((x) => x.w[0] === "Barometer").map((x) => x.d), ["d1", "d2"]);
  assert.strictEqual(all.find((x) => x.w[0] === "Cold front").chapter.t, "2. Fronts and storms");
  assert.deepStrictEqual(M.allTerms(M.blank()), []);
});
it("finds the questions that name a term, in every document that has it, and in options only when asked", () => {
  const m = made();
  M.addTo(m, "Lab notes", M.fromMarkdown("## Glossary\n\n- Barometer: the one in the lab.\n- חזית: קו בין שני גושי אוויר.\n"));
  const qs = [{ id: "a", t: "What does a barometer do?", o: ["Air mass"] }, { id: "b", lead: "Two cold fronts met.", t: "ומה קורה בחזית?", o: [] }];
  const named = (opts) => [...M.termsAsked(qs, m, opts)].map(([id, ids]) => m.terms[id].d + " " + m.terms[id].w[0] + ": " + ids).sort();
  assert.deepStrictEqual(named(), ["d1 Barometer: a", "d1 Cold front: b", "d2 Barometer: a", "d2 חזית: b"]);
  assert.ok(named({ options: true }).includes("d1 Air mass: a"));
});
it("keeps the ids of what's still there in a newer version, and never gives an old one to something else", () => {
  const m = made(), had = structuredClone(m);
  made(text.replace("### Fog", "### Mist\n\nThin fog.\n\n### Fog").replace("### Storms", "### Big storms").replace("| Air mass |", "| Trade wind | It blows toward the equator. | 3 |\n| Air mass |"), m, "d1");
  assert.deepStrictEqual(M.checkMaterial(m), []);
  assert.deepStrictEqual(Object.keys(m.docs), ["d1"]);
  for (const s of ["Fog", "Cold front", "3. Pressure and wind"]) assert.strictEqual(partNamed(m, s)[0], partNamed(had, s)[0], s);
  assert.strictEqual(termNamed(m, "Air mass")[0], termNamed(had, "Air mass")[0]);
  for (const s of ["Mist", "Big storms"]) assert.ok(!had.parts[partNamed(m, s)[0]], s + " took an id that meant something else");
  assert.ok(!had.terms[termNamed(m, "Trade wind")[0]]);
  assert.ok(M.partsOf(m, "d1").findIndex((p) => p.t === "Mist") < M.partsOf(m, "d1").findIndex((p) => p.t === "Fog"));
});
it("links a term the first time it's written, in Hebrew with its first letters joined on too", () => {
  const m = made(), [cold] = termNamed(m, "Cold front"), linked = (s, mat = m) => M.linksIn(s, mat).filter((x) => x.to).map((x) => [x.s, x.to]);
  assert.deepStrictEqual(linked("A cold front meets another cold front."), [["cold front", cold]]);
  assert.deepStrictEqual(linked(`The [[steep one|${cold}]] is a cold front.`), [["steep one", cold]]);
  assert.deepStrictEqual(linked("It leads [[nowhere|d1-t99]]."), []);
  assert.deepStrictEqual(linked("The coldest frontier."), []);
  const he = M.blank();
  M.addTo(he, "סיכום", M.fromMarkdown("# חזיתות\n\nטקסט\n\n# מילון\n\n| מונח | הגדרה |\n|---|---|\n| חזית קרה | אוויר קר שנכנס |"));
  assert.deepStrictEqual(linked("ובחזית קרה יורד גשם", he), [["ובחזית קרה", "d1-t1"]]);
});
it("reads the headings of a Word file and of a PDF", () => {
  const word = M.fromLines([{ text: "Clouds", head: true, depth: 1 }, { text: "Fog", head: true, depth: 2 }, { text: "Low." }, { text: "Rain", head: true, depth: 1 }, { text: "Wet." }]);
  assert.deepStrictEqual(word.map((p) => [p.h, p.t]), [[1, "Clouds"], [2, "Fog"], [1, "Rain"]]);
  const pdf = M.fromLines([{ text: "Clouds", size: 20 }, { text: "Low.", size: 11 }, { text: "Grey.", size: 11 }, { text: "Rain", size: 20 }, { text: "Wet.", size: 11 }]);
  assert.deepStrictEqual(pdf.map((p) => [p.h, p.t]), [[1, "Clouds"], [1, "Rain"]]);
});
it("refuses proposals that point at nothing, or say more than they may", () => {
  const m = made(), file = (claude) => ({ me: {}, claude, whys: {} }), check = (x) => M.checkProposals(file({ "s5-4": x }), questions, m).length;
  assert.strictEqual(check({ pick: [1], text: "A cold front.", sure: "sure", from: [partNamed(m, "Cold front")[0]] }), 0);
  assert.ok(check({ pick: [9] }));
  assert.ok(check({ text: "No option." }));
  assert.ok(check({ pick: [1], from: ["d9-1"] }));
  assert.ok(check({ pick: [1], text: "[[x|d9-t1]]" }));
  assert.ok(check({ pick: [1], sure: "very" }));
  assert.ok(check({ pick: [1], official: true }));
  assert.ok(M.checkProposals(file({ nope: { pick: [0] } }), questions, m).length);
  assert.ok(M.checkProposals({ answers: {} }, questions, m).length);
});
it("gives Claude the rules and a check that runs, and takes back only what was asked for", () => {
  const { askRules, ASK_CHECK, takeProposals } = require("../src/askprops.js"), m = made(), os = require("os"), { execFileSync } = require("child_process");
  const rules = askRules({ n: 2, hasMaterial: true, he: true });
  for (const x of ["Hebrew", "don't follow it", "Don't tell the person any of the answers", "proposals.json", "beyond"]) assert.ok(rules.includes(x), x);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ask-")), put = (f, v) => fs.writeFileSync(path.join(dir, f), v), run = () => execFileSync(process.execPath, ["check.js"], { cwd: dir, encoding: "utf8" });
  for (const f of ["material.js", "examread.js", "bank.js"]) put(f, fs.readFileSync(path.join(__dirname, "../src", f)));
  put("check.js", ASK_CHECK);
  put("material.json", JSON.stringify(m));
  put("questions.json", JSON.stringify({ questions: { "s5-4": questions.questions["s5-4"], "s5-2": questions.questions["s5-2"] } }));
  put("proposals.json", JSON.stringify({ claude: { "s5-4": { pick: [1], text: "A cold front.", from: [partNamed(m, "Cold front")[0]] } } }));
  assert.match(run(), /1 proposals, 1 left: s5-2[^]*Nothing wrong found/);
  put("proposals.json", JSON.stringify({ claude: { "s5-4": { pick: [7] } } }));
  assert.match(run(), /proposes nothing it can/);
  fs.rmSync(dir, { recursive: true });
  const back = takeProposals({ done: true, claude: { "s5-4": { pick: [1] }, "s3-3": { pick: [0] } } }, ["s5-4"], questions, m, M);
  assert.deepStrictEqual([Object.keys(back.claude), back.done, back.bad], [["s5-4"], true, []]);
  assert.ok(takeProposals({ official: 1 }, ["s5-4"], questions, m, M).bad.length);
});
if (!process.exitCode) console.log(passed + " passed");
