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
it("sorts terms by chapter and by the newest exam that names them, in the order asked for, never asked last", () => {
  const m = made();
  M.addTo(m, "Lab notes", M.fromMarkdown("## 1. Tools\n\nAn anemometer turns.\n\n## Glossary\n\n- Anemometer: it measures the wind.\n"));
  const qs = [{ id: "a", s: "s2", t: "What is a warm front?", o: [] }, { id: "b", s: "s2", t: "Which one?", o: ["Barometer"] }, { id: "c", s: "s1", t: "A cold front or a warm front?", o: [] }];
  const sorted = (how, list = qs) => M.sortTerms(M.allTerms(m), how, m, list).map((x) => x.w[0]).join();
  assert.strictEqual(sorted([]), "Air mass,Anemometer,Barometer,Cold front,Cumulonimbus,Warm front");
  assert.strictEqual(sorted(["topic"]), "Cumulonimbus,Air mass,Cold front,Warm front,Barometer,Anemometer");
  assert.strictEqual(sorted(["recent"]), "Barometer,Warm front,Cold front,Air mass,Anemometer,Cumulonimbus");
  assert.strictEqual(sorted(["recent", "topic"]), "Warm front,Barometer,Cold front,Cumulonimbus,Air mass,Anemometer");
  assert.strictEqual(sorted(["topic", "recent"]), "Cumulonimbus,Warm front,Cold front,Air mass,Barometer,Anemometer");
  assert.strictEqual(sorted(["recent"], []), sorted([]), "with no questions it stays by the alphabet");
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
it("unmarks and removes a term, keeps that in a newer version, and undoes it", () => {
  const m = made(), [cold] = termNamed(m, "Cold front"), had = structuredClone(m), marked = (mat) => M.termsIn("A cold front brings a cumulonimbus.", structuredClone(mat), new Set()).filter((x) => x.to).map((x) => x.s);
  assert.deepStrictEqual(marked(m), ["cold front", "cumulonimbus"]);
  assert.deepStrictEqual(M.setOff(m, cold, "mark"), { [cold]: undefined });
  assert.deepStrictEqual(marked(m), ["cumulonimbus"]);
  assert.deepStrictEqual(M.termsIn("cold front", structuredClone(m), new Set(), true)[0].to, cold);
  assert.ok(M.allTerms(m).some((x) => x.id === cold));
  assert.deepStrictEqual([...M.termsAsked([{ id: "a", t: "What is a cold front?", o: [] }], structuredClone(m)).keys()], [cold]);
  // One that was removed is nowhere, and what links to it by its id is only words.
  assert.deepStrictEqual(M.setOff(m, cold, "gone"), { [cold]: "mark" });
  assert.deepStrictEqual(M.checkMaterial(m), []);
  assert.deepStrictEqual(M.linksIn(`See [[it|${cold}]], a cold front.`, structuredClone(m)).filter((x) => x.to), []);
  assert.ok(!M.allTerms(m).some((x) => x.id === cold));
  assert.deepStrictEqual(M.allTerms(m, true).map((x) => x.id), [cold]);
  assert.strictEqual(M.termsAsked([{ id: "a", t: "What is a cold front?", o: [] }], structuredClone(m)).size, 0);
  const newer = structuredClone(m);
  made(text, newer, "d1");
  assert.strictEqual(newer.terms[cold].off, "gone");
  M.setOff(m, cold);
  assert.deepStrictEqual(m, had);
  m.terms[cold].off = "maybe";
  assert.strictEqual(M.checkMaterial(m).length, 1);
});
it("knows a name of two capital letters, written the same way only", () => {
  const m = made(text.replace("| Cold front | The", "| Cold front, CF | The").replace("| Air mass |", "| Air mass, am |"));
  assert.deepStrictEqual(M.termsIn("I am at a cf, a CF, or CFs.", m, new Set()).filter((x) => x.to).map((x) => x.s), ["CF"]);
});
it("tells which terms a newer version would remove, and which words may be terms", () => {
  const m = made(), newer = structuredClone(m);
  made(text.replace(/\| Air mass \|.*\n/, "").replace("### Fog\n", "### Fog\n\nA **dew point** (DP) comes first.\n"), newer, "d1");
  assert.deepStrictEqual(M.lostTerms(m, newer).map((x) => x.w[0]), ["Air mass"]);
  assert.deepStrictEqual(M.maybeTerms(m, "d1"), ["Cumulus", "Stratus", "pressure"]);
  assert.deepStrictEqual(M.maybeTerms(newer, "d1"), ["Cumulus", "Stratus", "dew point", "pressure"]);
  const he = M.blank();
  M.addTo(he, "סיכום", M.fromMarkdown("# ענן\n\nהערפל (Fog) הוא **ענן נמוך (Stratus)** ליד **חזית קרה** (Cold front).\n\n# מילון\n\n| מונח | English | הגדרה |\n|---|---|---|\n| חזית | Cold front | אוויר קר |"));
  assert.deepStrictEqual(M.maybeTerms(he, "d1").sort(), ["Fog", "Stratus"]);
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
it("finds a document's terms once for whoever asks, as one or several, and knows a glossary from a table that compares", () => {
  const m = made(), seen = new Set(), found = (s) => M.termsIn(s, m, seen).filter((x) => x.to).map((x) => x.s);
  assert.deepStrictEqual(found("Two air masses meet at a cold front, and a Cold front is steep."), ["air masses", "cold front"]);
  assert.deepStrictEqual(found("An air mass near a warm front."), ["warm front"]);
  assert.strictEqual(M.termsIn("**A barometer** fell", m, new Set()).map((x) => x.s).join(""), "**A barometer** fell");
  assert.ok(M.isGlossary(partNamed(m, "Glossary")[1].b[0], "Glossary"));
  assert.ok(!M.isGlossary(partNamed(m, "Cold front")[1].b.find((b) => b[0] === "table"), "Cold front"));
});
it("gives the questions whose own words have a term, and none for a term that's only an option", () => {
  const m = made(), B = require("../src/bank.js"), all = B.listQuestions(questions), got = M.termsAsked(all, m), texts = (s) => [...new Set([...(got.get(termNamed(m, s)[0]) || [])].map((id) => questions.questions[id].t))];
  assert.deepStrictEqual(texts("Cold front"), ["What does a cold front push up as it moves?"]);
  assert.deepStrictEqual(texts("Barometer"), []);
  assert.deepStrictEqual([...M.termsAsked([{ id: "a", t: "What comes next?", o: [], lead: "A warm front is near." }, { id: "b", t: "What is fog?", o: [] }], m).get(termNamed(m, "Warm front")[0])], ["a"]);
});
const leads = (m, s, words, isCell) => M.placesIn(words, m, partNamed(m, s)[0], isCell).filter((x) => x.to).map((x) => [x.s, m.parts[x.to].t]);
it("keeps a document's links to its own places: by a name in it, by a title, and by the link's words when the name isn't there", () => {
  const m = made(), rows = partNamed(m, "")[1].b.find((b) => b[0] === "table")[1].slice(1).map((r) => r[0]);
  assert.deepStrictEqual(M.checkMaterial(m), []);
  assert.deepStrictEqual(rows.map((c) => leads(m, "", c)[0]), [["Clouds", "1. Clouds and rain"], ["Fronts, day by day", "2. Fronts and storms"], ["Wind", "3. Pressure and wind"]]);
  const other = made("# One\n\n[out](https://example.com), ![pic](#two), [nowhere](#x1), [**bold**](#two), [the second](#fog-1)\n\n# Two {#two}\n\n## Fog\n\nLow.\n\n# Three\n\n## Fog\n\nHigh."), words = partNamed(other, "One")[1].b[0][1], [, second] = Object.keys(other.parts).filter((k) => other.parts[k].t === "Fog");
  assert.strictEqual(words, `out, pic, nowhere, [[**bold**|${partNamed(other, "Two")[0]}]], [[the second|${second}]]`);
  assert.strictEqual(M.plain(words), "out, pic, nowhere, bold, the second");
  // A newer version keeps the ids, so its links are made again to the same places.
  const had = structuredClone(m);
  made(text, m, "d1");
  assert.deepStrictEqual(m, had);
});
it("links where a document names a chapter, or has a part's title in quotes, and not a book's chapter", () => {
  const m = made();
  assert.deepStrictEqual(leads(m, "Fog", "See chapter 3, Chapter 9, chapter 2 of the book, chapter 3.2 and chapter 1."), [["chapter 3", "3. Pressure and wind"]]);
  assert.deepStrictEqual(leads(m, "Fog", 'It\'s in "Cold front" and in "fog", not in "nothing".'), [["Cold front", "Cold front"]]);
  assert.deepStrictEqual(leads(m, "Fog", "Chapter 2 – fronts", true), [["Chapter 2 – fronts", "2. Fronts and storms"]]);
  assert.deepStrictEqual(leads(m, "Fog", "Chapter 2 – fronts"), [["Chapter 2", "2. Fronts and storms"]]);
  assert.deepStrictEqual(leads(m, "Fog", "Chapter 2 – something else", true), [["Chapter 2", "2. Fronts and storms"]]);
  const he = M.blank();
  M.addTo(he, "סיכום", M.fromMarkdown("# מפה\n\nטקסט\n\n# פרק 1 – עננים וגשם\n\nטקסט\n\n# פרק 2 – חזיתות\n\nטקסט\n\n# מקורות שנקראו\n\nטקסט"));
  assert.deepStrictEqual(leads(he, "מפה", 'פירוט בפרק 2, ב"מקורות שנקראו" ובפרק 1 בספר, לפי תשפ"ו.'), [["בפרק 2", "פרק 2 – חזיתות"], ["מקורות שנקראו", "מקורות שנקראו"]]);
  assert.deepStrictEqual(leads(he, "מפה", "פרק 1 – ענני גשם", true), [["פרק 1 – ענני גשם", "פרק 1 – עננים וגשם"]]);
  const two = made("# Chapter 1: Fog\n\nLow.\n\n# Chapter 1: Rain\n\nWet.\n\n# End\n\nBye.");
  assert.deepStrictEqual(leads(two, "End", "See chapter 1."), []);
});
it("keeps the links inside a Word file, over a tab in its contents too", () => {
  const p = (words, head = "") => `<w:p>${head ? `<w:pPr><w:pStyle w:val="${head}"/></w:pPr>` : ""}${words}</w:p>`, r = (s) => `<w:r><w:t>${s}</w:t></w:r>`, link = (at, s) => `<w:hyperlink w:anchor="${at}">${s}</w:hyperlink>`, name = (s) => `<w:bookmarkStart w:id="1" w:name="${s}"/><w:bookmarkEnd w:id="1"/>`;
  const xml = "<w:document><w:body>" + p(r("Map"), "Heading1") + p(link("_Toc2", r("The rain one") + "<w:r><w:tab/></w:r>" + r("7"))) + p(r("See ") + link("_Toc1", r("the") + r(" clouds")) + r(".")) + p(name("_Toc1") + r("Clouds"), "Heading1") + p(r("Low.")) + name("_Toc2") + p(r("Rain"), "Heading1") + p(r("Wet.")) + "</w:body></w:document>";
  const m = M.blank();
  M.addTo(m, "Word", M.fromLines(require("../src/docx.js").read({ "word/document.xml": xml })));
  const [map] = partNamed(m, "Map"), all = m.parts[map].b.flatMap(([k, x]) => (k === "table" ? x.flat() : [x]));
  assert.deepStrictEqual(all.flatMap((s) => leads(m, "Map", s)), [["The rain one", "Rain"], ["the clouds", "Clouds"]]);
});
it("reads the headings of a Word file and of a PDF", () => {
  const word = M.fromLines([{ text: "Clouds", head: true, depth: 1 }, { text: "Fog", head: true, depth: 2 }, { text: "Low." }, { text: "Rain", head: true, depth: 1 }, { text: "Wet." }]);
  assert.deepStrictEqual(word.map((p) => [p.h, p.t]), [[1, "Clouds"], [2, "Fog"], [1, "Rain"]]);
  const pdf = M.fromLines([{ text: "Clouds", size: 20 }, { text: "Low.", size: 11 }, { text: "Grey.", size: 11 }, { text: "Rain", size: 20 }, { text: "Wet.", size: 11 }]);
  assert.deepStrictEqual(pdf.map((p) => [p.h, p.t]), [[1, "Clouds"], [1, "Rain"]]);
});
it("keeps where the course teaches a term until its definition changes, and refuses a source it can't show", () => {
  const m = made(), [id, x] = Object.entries(m.terms)[0], words = "## Glossary\n\n| Term | Definition |\n|---|---|\n| Fog | A low cloud |\n", g = M.blank();
  M.addTo(g, "G", M.fromMarkdown(words));
  const [fog] = Object.keys(g.terms), src = { is: "in", at: "Lecture 4, 35:31" };
  g.terms[fog].src = src;
  M.addTo(g, "G", M.fromMarkdown(words), "d1");
  assert.deepStrictEqual(g.terms[fog].src, src);
  M.addTo(g, "G", M.fromMarkdown(words.replace("low", "cold")), "d1");
  assert.strictEqual(g.terms[fog].src, undefined);
  const says = (s) => { x.src = s; const why = { me: {}, claude: {}, whys: { "s5-4": { text: "Cold air.", by: "claude", src: s } } }; return [M.checkMaterial(m).length, M.checkProposals(why, questions, m).length]; };
  for (const s of [src, { is: "part", at: "Slides 9" }, { is: "later" }, { is: "none" }]) assert.deepStrictEqual(says(s), [0, 0], JSON.stringify(s));
  for (const s of [{ is: "in" }, { is: "part", at: " " }, { is: "maybe", at: "Lecture 4" }, { is: "none", by: "me" }, { is: "in", at: "x".repeat(201) }, "Lecture 4"]) assert.deepStrictEqual(says(s), [1, 1], JSON.stringify(s));
  assert.ok(m.terms[id]);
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
it("a proposal to an unsure question says why it's unsure, and needs no option when none is right", () => {
  const check = (x) => M.checkProposals({ me: {}, claude: { "s5-4": x }, whys: {} }, questions, made());
  assert.deepStrictEqual(check({ pick: [1], doubt: "Its wording is loose." }), []);
  assert.deepStrictEqual(check({ text: "None of these.", doubt: "An option is cut off." }), []);
  for (const x of [{ pick: [1], doubt: "" }, { pick: [1], doubt: 3 }, { doubt: "No answer in it." }, { text: "No option and no reason." }, { pick: [9], doubt: "No such option." }]) assert.ok(check(x).length, JSON.stringify(x));
});
it("a proposal goes with its option when the options are fixed, and is gone without it", () => {
  const p = () => ({ me: { a: { pick: [0] } }, claude: { a: { pick: [2], text: "why", doubt: "cut off" } }, whys: {} }), after = (was, now, x = p()) => { M.refitProposals(x, "a", was, now); return x; };
  assert.deepStrictEqual(after(["A", "B", "C"], ["A", "New", "B", "C"]), { me: { a: { pick: [0] } }, claude: { a: { pick: [3], text: "why" } }, whys: {} });
  assert.deepStrictEqual(after(["A", "B", "C"], ["A", "B"]).claude, {});
  assert.deepStrictEqual(after(["A", "B", "C"], ["A", "B", "C2"]).claude.a.pick, [2]);
  const words = () => ({ me: {}, claude: { a: { text: "None of them.", doubt: "cut off" } }, whys: {} });
  assert.deepStrictEqual([after(["A"], ["A"], words()).claude.a.text, after(["A"], ["A", "B"], words()).claude], ["None of them.", {}]);
});
it("Claude hears of unsure questions only when there are some, answers before it sees the marks, and must say why", () => {
  const { askRules, takeProposals } = require("../src/askprops.js"), rules = askRules({ n: 3, unsure: 2, hasMaterial: true });
  for (const x of ["marks.json", "Only then open marks.json", "only together with the answers", "2 of them", "\n6. Write"]) assert.ok(rules.includes(x), x);
  assert.ok(!/marks\.json|undefined/.test(askRules({ n: 3, hasMaterial: true })) && !/undefined|\$\{/.test(rules));
  const file = structuredClone(questions);
  file.questions["s3-3"].doubt = ["marks"];
  const back = (x) => takeProposals({ done: true, claude: { "s3-3": x } }, ["s3-3"], file, made(), M).bad;
  assert.ok(back({ pick: [1] }).length);
  assert.deepStrictEqual(back({ pick: [1], doubt: "Two readings." }), []);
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
