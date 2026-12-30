// decks.js: the Anki decks of a bank, which term each picture is of, and the cards they make: `node test/decks.test.js`.
const assert = require("assert");
const D = require("../src/decks.js"), A = require("../src/apkg.js"), C = require("../src/cards.js");

let passed = 0;
const it = (name, f) => { try { f(); passed++; console.log("  ok - " + name); } catch (e) { console.log("  FAIL - " + name + "\n    " + e.message); process.exitCode = 1; } };
const T = [{ id: "1", w: ["חזית קרה", "Cold front"], def: "x" }, { id: "2", w: ["Cumulus"], def: "y" }, { id: "3", w: ["Jet stream"], def: "z" }];
const note = (id, name, more) => ({ id, name, def: "", pics: [name + ".png"], tags: [], ...more });
const NOTES = [note(1000, "Cold front"), note(1001, "Cumulus (side)"), note(1002, "Anvil"), note(1003, "Jet stream", { def: "Fast wind" })];
const pics = new Map([...NOTES.map((c, n) => [c.name + ".png", `deck-000000000000000${n}-40x30.webp`]), ["new.png", "deck-000000000000000f-40x30.webp"]]);
const build = (notes, had) => D.deckCards(A.match(notes, T), { deck: "ars", terms: T, pics, had });
const file = (cards) => ({ decks: { ars: { name: "Clouds", n: 1 } }, cards });
const stateOf = (c, terms = T) => D.deckState(c, D.termFinder(terms)(c));

it("keeps each card with the first name of its term, what it may be, or neither", () => {
  assert.strictEqual(D.deckIdOf(NOTES), "a" + (1000).toString(36));
  const c = build(NOTES);
  assert.deepStrictEqual(c["ars-rs"], { d: "ars", n: 0, name: "Cold front", pics: ["deck-0000000000000000-40x30.webp"], to: "חזית קרה" });
  assert.deepStrictEqual([c["ars-rt"].maybe, c["ars-rt"].view, c["ars-ru"].maybe, c["ars-rv"].def], [["Cumulus"], "side", undefined, "Fast wind"]);
  assert.deepStrictEqual(Object.values(c).map((x) => stateOf(x)), ["joined", "check", "new", "joined"]);
});
it("joins a name no term had once a term has it, and finds a term whose first name changed", () => {
  const c = build(NOTES), more = [...T, { id: "4", w: ["סדן", "Anvil"], def: "" }];
  assert.strictEqual(stateOf(c["ars-ru"], more), "joined");
  assert.strictEqual(stateOf(D.chosen(c["ars-ru"], "own"), more), "new", "not one the person said has no term");
  assert.strictEqual(D.termFinder([{ id: "9", w: ["Front, cold", "חזית קרה"], def: "" }])(c["ars-rs"]).id, "9");
});
it("goes by what the person says, and puts back what was left out as it was", () => {
  const c = build(NOTES)["ars-rt"], yes = D.chosen(c, { to: "Cumulus" });
  assert.deepStrictEqual([stateOf(yes), yes.mine, yes.maybe, yes.view], ["joined", true, undefined, "side"]);
  assert.ok(D.needsLook(c, null) && !D.needsLook(D.chosen(c, "own"), null));
  assert.strictEqual(stateOf(D.chosen(c, "out")), "out");
  assert.deepStrictEqual(D.chosen(D.chosen(c, "out"), "in"), c);
});
it("adding the same deck again keeps what was chosen, brings what's new, and says what isn't there any more", () => {
  const had = build(NOTES);
  had["ars-ru"] = { ...D.chosen(had["ars-ru"], { to: "Cumulus" }), def: "Written here" };
  const now = build([note(1002, "Anvil", { pics: ["new.png"] }), { ...NOTES[0], name: "Cumulus" }, note(1009, "Jet stream")], had);
  assert.deepStrictEqual([now["ars-ru"].to, now["ars-ru"].def, now["ars-ru"].pics], ["Cumulus", "Written here", ["deck-000000000000000f-40x30.webp"]]);
  assert.strictEqual(now["ars-rs"].to, "Cumulus", "another name is matched again");
  assert.strictEqual(now["ars-s1"].to, "Jet stream");
  assert.deepStrictEqual(D.goneFrom(had, now), ["ars-rt", "ars-rv"]);
});
it("takes only what Claude can say, and leaves what the person chose", () => {
  const cards = build(NOTES), names = new Set(T.map((x) => x.w[0])), said = (to, sure) => ({ to, sure, why: "It is white." });
  cards["ars-rv"].mine = true;
  const good = D.takeMatches({ done: true, claude: { "ars-rt": said("Cumulus", "sure"), other: said("x", "sure") } }, cards, names);
  assert.deepStrictEqual([good.done, good.bad, Object.keys(good.claude)], [true, [], ["ars-rt"]]);
  for (const x of [said("Cold front", "sure"), said("Cumulus", "very"), { to: null, sure: "sure" }, null]) assert.strictEqual(D.takeMatches({ claude: { "ars-rt": x } }, cards, names).bad.length, 1);
  assert.strictEqual(D.takeMatches([], cards, names).bad.length, 1);
  const out = D.withClaude(cards, { "ars-rs": said("Cumulus", "sure"), "ars-rt": said("Cumulus", "sure"), "ars-ru": said("Cumulus", "likely"), "ars-rv": said(null, "sure") });
  assert.deepStrictEqual([out["ars-rs"].to, out["ars-rs"].maybe], [undefined, ["Cumulus", "חזית קרה"]], "one that was joined by its name isn't moved without asking");
  assert.deepStrictEqual([out["ars-rt"].to, out["ars-rt"].by, out["ars-rt"].maybe], ["Cumulus", "claude", undefined]);
  assert.deepStrictEqual([out["ars-ru"].to, out["ars-ru"].maybe], [undefined, ["Cumulus"]]);
  assert.strictEqual(out["ars-rv"], cards["ars-rv"]);
  assert.deepStrictEqual(D.withClaude(cards, { "ars-rs": said(null, "sure") })["ars-rs"].maybe, ["חזית קרה"], "it doubts a match by name");
});
it("makes a card of each picture, with a record of its own and the term's words", () => {
  const f = file(build(NOTES)), at = new Date(2026, 11, 20, 9).getTime(), records = { "pic/ars-rs": C.rated(null, C.GOOD, at), "pic/ars-rv": { out: true } };
  f.cards["ars-ru"] = D.chosen(f.cards["ars-ru"], "out");
  f.cards["b-1"] = { d: "b", n: 0, name: "Lost", pics: ["deck-0000000000000009-40x30.webp"] };
  const deck = D.pictureDeck(f, T, records, null);
  assert.deepStrictEqual(deck.map((c) => [c.name, c.id, c.x.w[0], c.state]), [["pic/ars-rs", "1", "חזית קרה", "learning"], ["pic/ars-rt", "", "Cumulus (side)", "new"]]);
  assert.strictEqual(deck[0].due, "2026-12-22");
  assert.deepStrictEqual([...D.picsByTerm(f, T)].map(([k, cs]) => [k, cs.length]), [["1", 1], ["3", 1]]);
  assert.strictEqual(D.picsIn(f).size, 4, "a card of a deck that's gone holds no picture");
  assert.deepStrictEqual([D.picSize("deck-0000000000000000-40x30.webp"), D.picSize("map.png"), D.isDeckPic("map.png")], [{ w: 40, h: 30 }, null, false]);
});
it("a third of the day's new cards are pictures, and either fills in for the other", () => {
  const some = (n, pic) => Array.from({ length: n }, (_, i) => ({ name: (pic ? "p" : "t") + i, state: "new", ...(pic ? { pic: {} } : {}) })), count = (deck, more) => { const { fresh } = C.todays(deck, { today: "2026-12-30", perDay: 9, ...more }); return [fresh.length, fresh.filter((c) => c.pic).length]; };
  assert.deepStrictEqual(count([...some(20), ...some(20, true)]), [9, 3]);
  assert.deepStrictEqual(count([...some(2), ...some(20, true)]), [9, 7]);
  assert.deepStrictEqual(count([...some(20), ...some(1, true)]), [9, 1]);
  assert.deepStrictEqual(count([...some(20), ...some(20, true)].map((c, i) => (i > 37 ? { ...c, state: "learning", card: { since: "2026-12-30" } } : c))), [7, 1]);
});
it("keeps two about one term apart while others can go between", () => {
  assert.strictEqual(D.apart(["a1", "a2", "b1", "c1", "d1"], (s) => s[0]).join(), "a1,b1,c1,d1,a2");
  assert.strictEqual(D.apart(["a1", "a2"], (s) => s[0]).join(), "a1,a2");
  assert.strictEqual(D.apart(["x", "y"], () => "").join(), "x,y", "with no term there's nothing to give away");
});
console.log(passed + " passed");
