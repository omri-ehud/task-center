// Reported mistakes (src/mistakes.js): `node test/mistakes.test.js`. What's made here is about the weather, not a real course.
const assert = require("assert");
const M = require("../src/material.js"), J = require("../src/bankjoin.js"), R = require("../src/mistakes.js");

let passed = 0;
const it = (name, f) => { try { f(); passed++; console.log("  ok - " + name); } catch (e) { console.log("  FAIL - " + name + "\n    " + e.message); process.exitCode = 1; } };
const SUMMARY = "## 1. Fronts\n\nA cold front is steep.\n\n## Glossary\n\n| Term | Definition |\n|---|---|\n| Cold front | Warm air pushes in. |\n| Barometer | It measures pressure. |\n";
const make = () => { const material = M.blank(); M.addTo(material, "Summary", M.fromMarkdown(SUMMARY)); return { material, proposals: { me: {}, claude: { q2: { pick: [0], text: "First.", sure: "likely", from: ["d1-1"], at: "x" } }, whys: { q1: { text: "Because.", by: "claude", beyond: undefined } } }, questions: { questions: { q1: { t: "One?", o: ["a", "b"] }, q2: { t: "Two?", o: ["a", "b"] } } } }; };
const cold = (m) => Object.keys(m.terms).find((k) => m.terms[k].w[0] === "Cold front");
const take = (checked, asked, p = make()) => R.takeChecked({ done: true, checked }, asked, p.questions, p.material, M);

it("finds the thing a report is about, and none once it's removed", () => {
  const { material, proposals } = make(), k = cold(material);
  assert.strictEqual(R.thingAt("t_" + k, material, proposals).def, "Warm air pushes in.");
  assert.strictEqual(R.thingAt("y_q1", material, proposals).text, "Because.");
  assert.strictEqual(R.thingAt("p_q2", material, proposals).text, "First.");
  assert.strictEqual(R.thingAt("p_q1", material, proposals), null);
  M.setOff(material, k, "gone");
  assert.strictEqual(R.thingAt("t_" + k, material, proposals), null);
});
it("takes only what was asked for, and says what can't be used", () => {
  const { material } = make(), key = "t_" + cold(material);
  assert.deepStrictEqual(take({ [key]: { say: "It's the other way round.", def: "Cold air pushes in.", from: ["d1-1"] }, y_q1: { say: "Fine." } }, [key]), { claude: { [key]: { say: "It's the other way round.", def: "Cold air pushes in.", from: ["d1-1"] } }, done: true, bad: [] });
  assert.deepStrictEqual(take({ y_q1: { say: "Fine.", beyond: true }, p_q2: { say: "It's the second.", pick: [1], text: "Second." } }, ["y_q1", "p_q2"]).bad, []);
  for (const [k, x] of [[key, { def: "No reason given." }], [key, { say: "s", def: " " }], [key, { say: "s", from: ["d9-9"] }], [key, { say: "s", text: "wrong field" }], ["y_q1", { say: "s", text: "[[x|d9-1]]" }], ["y_q1", { say: "s", pick: [1] }], ["p_q2", { say: "s", pick: [7], text: "t" }], ["p_q2", { say: "s", text: "no option" }]]) assert.ok(take({ [k]: x }, [k]).bad.length, JSON.stringify(x));
  assert.ok(R.takeChecked(null, [], {}, {}, M).bad.length && R.takeChecked({ done: true }, [], {}, {}, M).bad.length);
});
it("puts a correction in: the term and its glossary, an explanation, a proposal", () => {
  const p = make(), k = cold(p.material), was = JSON.stringify(p.material);
  R.useFix("t_" + k, { say: "s", def: "Cold air pushes in." }, p, M, "now");
  assert.strictEqual(p.material.terms[k].def, "Cold air pushes in.");
  assert.ok(!JSON.stringify(p.material).includes("Warm air pushes in.") && JSON.stringify(p.material.parts).includes("Cold air pushes in."));
  M.setDef(p.material, k, "Warm air pushes in.");
  assert.strictEqual(JSON.stringify(p.material), was);
  // In someone else's document only the term changes.
  R.useFix("t_" + k, { say: "s", def: "Cold air pushes in." }, p, M, "now", false);
  assert.ok(JSON.stringify(p.material.parts).includes("Warm air pushes in."));
  R.useFix("y_q1", { say: "s", text: "Since.", beyond: true }, p, M, "now");
  assert.deepStrictEqual(p.proposals.whys.q1, { text: "Since.", by: "claude", at: "now" });
  // Where the old words are taught goes with them.
  p.proposals.claude.q2.src = p.material.terms[k].src = { is: "in", at: "Lecture 4, 35:31" };
  R.useFix("t_" + k, { say: "s", def: "Cold air wins." }, p, M, "now");
  assert.ok(!p.material.terms[k].src);
  R.useFix("p_q2", { say: "s", pick: [1], text: "Second.", beyond: true }, p, M, "now");
  assert.deepStrictEqual(p.proposals.claude.q2, { pick: [1], text: "Second.", sure: "likely", beyond: true, at: "now" });
  assert.deepStrictEqual(M.checkProposals(p.proposals, p.questions, p.material), []);
});
it("keeps reports about terms apart from the ones about questions in a shared bank", () => {
  const shared = { ...J.blankShared(), it: { me: "omri", code: "c" }, recs: { "r/dana/t_d1-t1": { why: "wrong", at: 5, is: "h" }, "r/omri/y_q1": { why: "unclear", at: 6, is: "h" }, "r/dana/q1": { why: "words", at: 7 } }, marks: { "r/dana/q1": ["dana", 7, "h"], "r/dana/t_d1-t1": ["dana", 5, "h"] } };
  assert.deepStrictEqual(J.mistakesIn(shared), [{ who: "dana", key: "t_d1-t1", why: "wrong", at: 5, is: "h" }]);
  assert.deepStrictEqual([...J.reportsIn({ questions: { questions: { q1: {} } }, shared }).keys()], ["q1"]);
});
it("brings a report to the others on the bank, and its end", () => {
  const parts = (me) => ({ questions: { info: { bank: { name: "B" } }, sittings: { s1: { name: "2024" } }, topics: {}, questions: {} }, answers: {}, material: M.blank(), proposals: { me: {}, claude: {}, whys: {} }, shared: { ...J.blankShared(), it: { me, owner: "omri", code: "c", live: "x" } } });
  const a = parts("omri"), b = parts("dana");
  b.shared.recs["r/dana/t_d1-t1"] = { why: "wrong", text: "Look again", at: 5, is: "h" };
  J.markOwn(b, 1000);
  J.takeSides(a, [{ side: J.sideOf(b), from: "dana" }], 1001);
  assert.deepStrictEqual(J.mistakesIn(a.shared).map((r) => [r.who, r.text]), [["dana", "Look again"]]);
  a.shared.recs["f/t_d1-t1"] = 2000;
  J.markOwn(a, 2000);
  J.takeSides(b, [{ side: J.sideOf(a), from: "omri" }], 2001);
  assert.strictEqual(b.shared.recs["f/t_d1-t1"], 2000);
});
console.log(passed + " passed");
