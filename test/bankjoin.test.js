// Joining several people's copies of a bank: `node test/bankjoin.test.js`.
const assert = require("assert");
const J = require("../src/bankjoin.js"), B = require("../src/bank.js");
const sample = require("./fixtures/sample-bank.js").en;

const T0 = Date.parse("2026-12-29T08:00:00Z"), MIN = 6e4;
const whole = () => ({ questions: structuredClone(sample.questions), answers: structuredClone(sample.answers.answers), material: { docs: {}, parts: {}, terms: {} }, proposals: { me: {}, claude: {}, whys: {} }, shared: J.blankShared() });
const bare = (me, code, owner) => ({ ...whole(), questions: { info: { bank: { name: "", format: 1 } }, sittings: {}, topics: {}, questions: {} }, answers: {}, shared: { ...J.blankShared(), it: { me, owner, code, live: code, seen: 0 }, people: { [me]: { name: me } } } });
// Dana's bank, with Noa and Omer on it. `say(from, to...)` is what an app does when it reads another's copy.
function three() {
  const dana = whole();
  J.startShared(dana, { code: "c1", me: "dana", name: "Dana" }, T0); dana.shared.it.live = "c1";
  const all = { dana, noa: bare("noa", "c1", "dana"), omer: bare("omer", "c1", "dana") }, members = ["dana", "noa", "omer"];
  let now = T0;
  const say = (from, ...to) => { now += MIN; return to.map((x) => J.takeSides(all[x], [{ from, side: structuredClone(J.sideOf(all[from], { members })) }], now, { quiet: now === T0 + MIN })); };
  const edit = (who, f) => { now += MIN; const before = structuredClone(all[who]); f(all[who]); return J.markOwn(all[who], now, { before }); };
  say("dana", "noa", "omer");
  return { ...all, say, edit, now: () => now };
}
const plain = (p) => { const q = structuredClone(p.questions); for (const x of Object.values(q.questions)) for (const k of Object.keys(x)) if (Array.isArray(x[k]) && !x[k].length) delete x[k]; return q; };
const addQ = (id, t, o, given) => (p) => { p.questions.questions[id] = { s: "s5", n: 40, t, o, topic: "t1", ...(given == null ? {} : { has: ["official"] }) }; if (given != null) p.answers[id] = { given: [{ from: "official", pick: [given] }] }; };
const typed = (n) => "s5-" + (T0 + n * MIN).toString(36);
const RAIN = ["What falls from a rain cloud?", ["Water drops", "Sand", "Leaves", "Salt"]];

const tests = [];
const test = (name, f) => tests.push([name, f]);

test("a joined bank is the same bank, answers too, and says who added what and how", () => {
  const { dana, noa } = three();
  assert.deepStrictEqual(plain(noa), plain(dana));
  assert.deepStrictEqual(noa.answers, dana.answers);
  assert.deepStrictEqual(B.checkQuestions(noa.questions), []);
  assert.deepStrictEqual([noa.shared.added["s5-1"][0], J.howOf(noa.shared, "s5-1"), Object.keys(noa.shared.log).length], ["dana", "files", 0]);
  assert.strictEqual(J.markOwn(noa, T0 + 9e6), false);
  assert.deepStrictEqual(Object.keys(J.sideOf(noa).recs), [], "what came from someone else is sent as one's own");
});
test("a question someone adds reaches everyone, with their name, and shows as new until it was seen", () => {
  const { dana, noa, omer, say, edit } = three(), id = typed(3);
  edit("noa", addQ(id, ...RAIN, 0));
  say("noa", "dana", "omer");
  for (const p of [dana, omer]) {
    assert.deepStrictEqual([p.questions.questions[id].t, p.questions.questions[id].has, p.answers[id].given[0].pick, p.shared.added[id][0], J.howOf(p.shared, id)], [RAIN[0], ["official"], [0], "noa", "hand"]);
    assert.deepStrictEqual([J.newIn(p, 0), J.newIn(p, Infinity), J.newIn(p, 0, (q) => q.s !== "s5")], [[id], [], []]);
  }
  assert.deepStrictEqual(J.newIn(noa, 0), [], "one's own question is news");
});
test("two people change different things of a question and both stay; the same thing, and the later one wins with the earlier in the changes", () => {
  const { dana, noa, omer, say, edit } = three(), was = dana.questions.questions["s5-1"].t;
  edit("dana", (p) => { p.questions.questions["s5-1"].topic = "t2"; });
  edit("noa", (p) => { p.questions.questions["s5-1"].t = "Which gas is most of the air?"; });
  edit("omer", (p) => { p.questions.questions["s5-1"].t = "Most of the air is which gas?"; });
  say("dana", "noa", "omer"); say("noa", "dana", "omer"); say("omer", "dana", "noa");
  for (const p of [dana, noa, omer]) assert.deepStrictEqual([p.questions.questions["s5-1"].t, p.questions.questions["s5-1"].topic], ["Most of the air is which gas?", "t2"]);
  const words = J.changesIn(dana).filter((x) => x.a === "words");
  assert.deepStrictEqual(words.map((x) => [x.who, x.was.t]), [["omer", "Which gas is most of the air?"], ["noa", was]]);
});
test("a change is noticed wherever it was made, and in whatever order its fields are", () => {
  const { dana, noa, say, now } = three();
  dana.questions.questions["s5-2"] = Object.fromEntries(Object.entries(dana.questions.questions["s5-2"]).reverse());
  J.markOwn(dana, now() + 1);
  assert.strictEqual(Object.keys(dana.shared.log).length, 0);
  dana.questions.questions["s5-2"].t = "Put in by Claude, straight in the repo";
  J.markOwn(dana, now() + 2);
  say("dana", "noa");
  assert.strictEqual(noa.questions.questions["s5-2"].t, "Put in by Claude, straight in the repo");
});
test("only whoever added a question, and the owner, take it away or change its answer; it can be put back", () => {
  const { dana, noa, omer, say, edit, now } = three(), id = typed(3);
  assert.strictEqual(edit("noa", (p) => { delete p.questions.questions["s5-1"]; delete p.answers["s5-1"]; }), true, "nothing says it has to be read again");
  say("noa", "dana");
  assert.ok(dana.questions.questions["s5-1"]);
  say("dana", "noa");
  assert.ok(noa.questions.questions["s5-1"], "it didn't come back");
  // Another app may send what it has no right to.
  const forged = { v: 1, code: "c1", name: "Noa", recs: { "q/s5-1": [null, now() + 1], "a/s5-2": [{ given: [{ from: "official", pick: [3] }] }, now() + 1], "name/name": ["Mine", now() + 1], "r/omer/s5-1": [{ why: "x" }, now() + 1] } }, was = JSON.stringify([dana.questions, dana.answers]);
  J.takeSides(dana, [{ from: "noa", side: forged }], now() + 2);
  assert.strictEqual(JSON.stringify([dana.questions, dana.answers]), was);
  assert.ok(!dana.shared.recs["r/omer/s5-1"]);
  edit("noa", addQ(id, ...RAIN, 0));
  say("noa", "dana", "omer");
  edit("dana", (p) => { delete p.questions.questions[id]; delete p.answers[id]; });
  say("dana", "noa", "omer");
  assert.ok(!noa.questions.questions[id] && !omer.answers[id]);
  assert.deepStrictEqual(omer.shared.gone[id].a.given[0].pick, [0]);
  edit("omer", (p) => { p.questions.questions[id] = p.shared.gone[id].q; p.answers[id] = p.shared.gone[id].a; });
  say("omer", "dana", "noa");
  assert.deepStrictEqual([dana, noa].map((p) => [p.questions.questions[id].t, p.answers[id].given[0].pick, p.shared.added[id][0]]), [[RAIN[0], [0], "noa"], [RAIN[0], [0], "noa"]]);
});
test("the same question from two people counts once, and with two answers it waits to be checked, once", () => {
  const { dana, noa, omer, say, edit } = three(), a = typed(3), b = typed(4), other = typed(5);
  edit("noa", addQ(a, ...RAIN, 0));
  edit("omer", addQ(b, RAIN[0] + " ", [...RAIN[1]].reverse(), 0));
  say("noa", "dana", "omer"); say("omer", "dana", "noa");
  for (const p of [dana, noa, omer]) {
    const q = p.questions.questions;
    assert.ok(q[a].g && q[a].g === q[b].g);
    assert.deepStrictEqual([q[a].doubt, q[b].doubt], [["clash"], ["clash"]]);
    assert.strictEqual(B.unitsOf(B.listQuestions(p.questions, (x) => x.g === q[a].g))[0].times, 1);
  }
  edit("dana", (p) => { delete p.questions.questions[a].doubt; });
  edit("noa", addQ(other, "Another one entirely, about the wind", ["a", "b"]));
  say("dana", "noa", "omer"); say("noa", "dana", "omer");
  assert.deepStrictEqual([dana, noa, omer].map((p) => p.questions.questions[a].doubt), [undefined, undefined, undefined], "it's asked about again");
});
test("close questions are kept both and asked about, until someone says", () => {
  const { dana, noa, say, edit } = three(), a = typed(3), b = typed(4);
  edit("noa", addQ(a, "What falls from a big rain cloud in winter?", RAIN[1]));
  edit("dana", addQ(b, "What falls from a rain cloud in winter?", [...RAIN[1].slice(0, 3), "Dust"]));
  say("noa", "dana");
  const pair = J.closePairs(dana)[0];
  assert.deepStrictEqual([pair.a, pair.b].sort(), [a, b].sort());
  assert.deepStrictEqual(J.closePairs(dana, (q) => q.id !== a).filter((x) => [x.a, x.b].includes(a)), []);
  edit("dana", (p) => { p.shared.recs[J.pairKey("n", a, b)] = true; });
  say("dana", "noa");
  assert.ok(![...J.closePairs(dana), ...J.closePairs(noa)].some((x) => [x.a, x.b].includes(a) && [x.a, x.b].includes(b)));
});
test("proposals keep their names, and one kept to oneself stays", () => {
  const { dana, noa, omer, say, edit } = three();
  edit("noa", (p) => { p.proposals.me["s5-1"] = { pick: [2], text: "Because [[air|d1-t1]]", at: "x" }; p.proposals.me["s5-2"] = { pick: [1], at: "x" }; p.shared.alone["s5-2"] = true; });
  edit("dana", (p) => { p.proposals.claude["s5-1"] = { pick: [1], text: "So" }; });
  say("noa", "dana", "omer"); say("dana", "noa", "omer");
  assert.deepStrictEqual(J.proposedBy(omer.shared, "s5-1").map((x) => [x.who, x.pick, x.text]), [["noa", [2], "Because air"]]);
  assert.deepStrictEqual([J.proposedBy(dana.shared, "s5-2"), noa.proposals.claude["s5-1"].pick, J.changesIn(dana).length], [[], [1], 0]);
  edit("noa", (p) => { delete p.proposals.me["s5-1"]; });
  say("noa", "dana", "omer");
  assert.deepStrictEqual(J.proposedBy(omer.shared, "s5-1"), []);
});
test("a report shows for everyone until someone answers it or fixes the words", () => {
  const { dana, noa, omer, say, edit, now } = three();
  edit("noa", (p) => { p.shared.recs["r/noa/s5-1"] = { why: "words" }; p.shared.recs["r/noa/s5-2"] = { why: "answer", text: "Look at the book" }; });
  say("noa", "dana", "omer");
  assert.deepStrictEqual([...J.reportsIn(omer)].map(([k, l]) => [k, l[0].who, l[0].why]), [["s5-1", "noa", "words"], ["s5-2", "noa", "answer"]]);
  edit("omer", (p) => { p.questions.questions["s5-1"].t += "!"; p.shared.recs["f/s5-2"] = now(); });
  say("omer", "dana", "noa");
  for (const p of [dana, noa, omer]) assert.strictEqual(J.reportsIn(p).size, 0);
});
test("what the owner left out never goes, and the owner passes on what's from someone who left", () => {
  const dana = whole(), id = typed(3);
  dana.material.docs.d1 = { name: "Summary", n: 1 };
  dana.proposals.claude["s5-1"] = { pick: [1] };
  dana.proposals.me["s5-2"] = { pick: [1] };
  J.startShared(dana, { code: "c1", me: "dana", name: "Dana", without: { material: true, claude: true }, keepMine: true }, T0); dana.shared.it.live = "c1";
  const noa = bare("noa", "c1", "dana"), omer = bare("omer", "c1", "dana");
  assert.ok(!Object.keys(J.sideOf(dana).recs).some((k) => /^(md|p|me)\//.test(k)));
  J.takeSides(noa, [{ from: "dana", side: J.sideOf(dana) }], T0 + 1, { quiet: true });
  addQ(id, ...RAIN, 0)(noa);
  noa.material.docs.d1 = { name: "Noa's own", n: 1 };
  J.markOwn(noa, T0 + 2);
  const side = J.sideOf(noa);
  assert.ok(!side.recs["md/d1"]);
  J.takeSides(dana, [{ from: "noa", side }], T0 + 3);
  J.takeSides(omer, [{ from: "dana", side: J.sideOf(dana, { members: ["dana", "omer"] }) }], T0 + 4, { quiet: true });
  assert.deepStrictEqual([omer.questions.questions[id].t, omer.shared.added[id][0], omer.shared.people.noa.name], [RAIN[0], "noa", "noa"]);
});
test("a question whose exam hasn't come yet waits, and asks to be read again", () => {
  const { dana, noa, omer, say, edit } = three(), id = "s9-" + (T0 + 5 * MIN).toString(36);
  edit("dana", (p) => { p.questions.sittings.s9 = { name: "2026, first session", year: "2026", n: 9 }; });
  say("dana", "noa");
  edit("noa", (p) => { addQ(id, ...RAIN)(p); p.questions.questions[id].s = "s9"; });
  assert.deepStrictEqual([say("noa", "omer")[0].again, omer.questions.questions[id]], [true, undefined]);
  say("dana", "omer");
  assert.strictEqual(say("noa", "omer")[0].again, false);
  assert.strictEqual(omer.questions.questions[id].t, RAIN[0]);
});
test("sharing by file first and by GitHub later is one person", () => {
  const dana = whole();
  J.startShared(dana, { code: "c1", me: "file-abc", name: "Dana" }, T0); dana.shared.it.live = "c1";
  dana.shared.recs["r/file-abc/s5-1"] = { why: "words" };
  J.markOwn(dana, T0 + 1);
  J.renamePerson(dana.shared, "file-abc", "dana");
  assert.strictEqual(J.markOwn(dana, T0 + 2), false);
  assert.ok(!JSON.stringify(dana.shared).includes("file-abc"));
  assert.deepStrictEqual([dana.shared.it.owner, dana.shared.people.dana.name, [...J.reportsIn(dana)].length], ["dana", "Dana", 1]);
});

let failed = 0;
for (const [name, f] of tests) {
  try { f(); console.log("  ok - " + name); } catch (e) { failed++; console.log("  FAIL - " + name + "\n    " + String(e.stack).split("\n").slice(0, 12).join("\n    ")); }
}
console.log(tests.length - failed + " passed");
process.exitCode = failed ? 1 : 0;
