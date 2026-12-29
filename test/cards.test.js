// cards.js: when a flashcard comes back, what an exam changes, and which cards come today. The terms are made up.
process.env.TZ = "Asia/Jerusalem";
const assert = require("assert");
const C = require("../src/cards.js"), M = require("../src/material.js");

let passed = 0;
const it = (name, f) => { try { f(); passed++; console.log("  ok - " + name); } catch (e) { console.log("  FAIL - " + name + "\n    " + e.message); process.exitCode = 1; } };
const at = (day, time = "10:00") => new Date(day + "T" + time).getTime();
const after = (...steps) => steps.reduce((card, [g, day]) => C.rated(card, g, at(day)), undefined);
const term = (id, w, off) => ({ id, w: [].concat(w), def: "x", ...(off ? { off } : {}) });

it("rates like ts-fsrs 5.4.2, whose numbers these are", () => {
  let day = "2027-01-01", card;
  for (const [g, days, s, d] of [[3, 0, 2.3065, 2.1181], [3, 2, 10.9643, 2.1112], [4, 9, 68.0882, 1], [1, 30, 3.3153, 7.027], [3, 0, 3.3153, 7.0152], [2, 3, 6.5767, 8.0038], [3, 5, 12.915, 7.991]]) {
    day = C.dayPlus(day, days);
    card = C.rated(card, g, at(day));
    assert.ok(Math.abs(card.s - s) < 1e-3 && Math.abs(card.d - d) < 1e-3, `${g} after ${days} days: ${card.s}, ${card.d}`);
  }
  assert.deepStrictEqual([card.n, card.x, card.since], [7, 1, "2027-01-01"]);
});
it("brings a missed card back the same day, and the others in the order of the buttons", () => {
  const dues = [1, 2, 3, 4].map((g) => C.dueOf(after([g, "2027-01-01"]), null));
  assert.deepStrictEqual(dues, ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-09"]);
});
it("counts days by the person's own clock, not by hours", () => {
  const late = C.rated(undefined, C.HARD, at("2027-01-01", "23:50"));
  assert.strictEqual(C.dueOf(late, null), "2027-01-02");
  assert.ok(C.rated(late, C.GOOD, at("2027-01-02", "00:10")).s > C.rated(late, C.GOOD, at("2027-01-01", "23:55")).s, "ten minutes over midnight isn't a new day");
});
it("moves a card less when it's gone over early", () => {
  const card = after([3, "2027-01-01"], [3, "2027-01-03"]);
  const early = C.rated(card, C.GOOD, at("2027-01-04")).s, onTime = C.rated(card, C.GOOD, at("2027-01-14")).s;
  assert.ok(card.s < early && early < onTime);
});
it("brings every card once more in the last three days before an exam, never after it, and moves with it", () => {
  const card = after([4, "2027-01-08"]);
  assert.strictEqual(C.dueOf(card, null, "a"), "2027-01-16");
  assert.strictEqual(C.dueOf(card, "2027-01-17", "a"), "2027-01-16", "one that comes in time stays");
  const dues = ["a", "b", "c", "d", "e", "f"].map((k) => C.dueOf(card, "2027-01-14", k));
  assert.ok(dues.every((d) => ["2027-01-11", "2027-01-12", "2027-01-13"].includes(d)) && new Set(dues).size > 1, dues.join());
  assert.strictEqual(C.dueOf(after([4, "2027-01-12"]), "2027-01-14", "a"), "2027-01-20", "gone over in those days: done with");
});
it("calls a card known once it lasts a week, and hard when it was missed", () => {
  assert.deepStrictEqual([undefined, after([3, "2027-01-01"]), after([4, "2027-01-01"]), after([4, "2027-01-01"], [1, "2027-01-05"])].map(C.cardState), ["new", "learning", "known", "learning"]);
  assert.deepStrictEqual([undefined, after([3, "2027-01-01"]), after([1, "2027-01-01"])].map(C.isHardCard), [false, false, true]);
});
it("makes one card for a name, none for a removed or a general word, and lets a person choose", () => {
  const terms = [term("d1-t1", "Rain"), term("d1-t2", "Air", "mark"), term("d1-t3", "Old", "gone"), term("d2-t1", "Rain"), term("d1-t4", "Fog"), term("d1-t5", "Sun", "mark")];
  assert.deepStrictEqual(C.deckOf(terms, { Fog: { out: true }, Sun: { in: true } }, null).map((c) => c.id), ["d1-t1", "d1-t5"]);
  const { in: put, ...rated } = C.rated({ out: true }, C.GOOD, at("2027-01-01"));
  assert.ok(!("out" in rated), "rated again, it's in the cards");
});
it("finds a renamed term by a name it kept, and never by another term's", () => {
  const was = { Rain: after([3, "2027-01-01"]) };
  assert.strictEqual(C.deckOf([term("d1-t9", ["Rainfall", "Rain"])], was, null)[0].state, "learning");
  assert.deepStrictEqual(C.deckOf([term("d1-t1", "Rain"), term("d1-t9", ["Rainfall", "Rain"])], was, null).map((c) => c.state), ["learning", "new"]);
});
it("doesn't give a new term the progress of a removed one whose id it got", () => {
  const doc = (rows) => M.fromMarkdown("# A\n\n## 1. One\n\nWords.\n\n## Glossary\n\n| Term | Definition |\n|---|---|\n" + rows.map((r) => `| ${r} | What ${r} is. |`).join("\n"));
  const m = M.blank();
  M.addTo(m, "A", doc(["Rain", "Fog"]));
  const [id] = Object.entries(m.terms).find(([, x]) => x.w[0] === "Fog"), records = { Fog: after([4, "2027-01-01"]) };
  M.addTo(m, "A", doc(["Rain"]), "d1");
  M.addTo(m, "A", doc(["Rain", "Hail"]), "d1");
  assert.strictEqual(m.terms[id] && m.terms[id].w[0], "Hail", "ids aren't used again any more, so the name isn't needed for this");
  assert.strictEqual(C.deckOf(M.allTerms(m), records, null).find((c) => c.name === "Hail").state, "new");
});
it("gives what's due first, then new ones in the order asked for, up to the day's number", () => {
  const terms = ["A", "B", "C", "D", "E"].map((w, n) => term("d1-t" + n, w)), records = { A: after([3, "2027-01-01"]), B: after([1, "2027-01-02"]) };
  const deck = C.deckOf(terms, records, null), plan = { today: "2027-01-03", exam: null, perDay: 2, first: (c) => (c.name === "E" ? 1 : 0) };
  const names = (list) => list.map((c) => c.name).join("");
  assert.deepStrictEqual([names(C.todays(deck, plan).due), names(C.todays(deck, plan).fresh)], ["BA", "EC"]);
  // One that began today counts in the day's number, and more can be asked for.
  assert.strictEqual(C.todays(C.deckOf(terms, { ...records, C: after([4, "2027-01-03"]) }, null), plan).fresh.length, 1);
  assert.strictEqual(C.todays(deck, { ...plan, more: 1 }).fresh.length, 3);
});
it("starts nothing new in the last days, and says whether all of them fit before", () => {
  const deck = C.deckOf([term("d1-t1", "A")], {}, "2027-01-17"), on = (today) => C.todays(deck, { today, exam: "2027-01-17" }).fresh.length;
  assert.deepStrictEqual([on("2027-01-13"), on("2027-01-14"), on("2027-01-17")], [1, 0, 0]);
  assert.deepStrictEqual(C.pace(600, { today: "2027-01-01", exam: "2027-01-17", perDay: 30 }), { fits: 390, need: 47 });
  assert.deepStrictEqual(C.pace(100, { today: "2027-01-01", exam: "2027-01-17", perDay: 30, begun: 30 }).fits, 100);
  assert.strictEqual(C.pace(5, { today: "2027-01-01", exam: null }), null);
});
it("takes the later review of a card that two devices went over, and joins what else changed", () => {
  const merge = require("../src/merge.js"), base = after([3, "2027-01-01"]), mine = C.rated(base, C.GOOD, at("2027-01-03", "08:00")), theirs = C.rated(base, C.AGAIN, at("2027-01-03", "09:00"));
  const all = (b, m, t) => merge.all({ practice: { "c:w:Rain": b } }, { practice: { "c:w:Rain": m } }, { practice: { "c:w:Rain": t } }).practice["c:w:Rain"];
  assert.deepStrictEqual(all(base, mine, theirs), theirs);
  assert.deepStrictEqual(all(base, theirs, mine), theirs);
  assert.deepStrictEqual(all(undefined, theirs, mine), theirs, "a device that joins keeps its own later review");
  assert.deepStrictEqual(all(base, { ...base, out: true }, theirs), { ...theirs, out: true });
});
it("turns a known card round every second time, unless its definition says the name", () => {
  const known = after([4, "2027-01-01"]), x = { w: ["Rain"], def: "Water that falls." };
  assert.deepStrictEqual([C.isTurned(x, known), C.isTurned(x, { ...known, n: 2 }), C.isTurned(x, after([3, "2027-01-01"])), C.isTurned({ ...x, def: "rain that falls" }, known)], [true, false, false, false]);
});
it("calls the deck learned when all of it began and nine in ten are known", () => {
  const terms = Array.from({ length: 10 }, (_, n) => term("d1-t" + n, "T" + n)), all = Object.fromEntries(terms.map((x) => [x.w[0], after([4, "2027-01-01"])]));
  const learned = (records) => C.isLearned(C.deckOf(terms, records, null)), { T0, ...most } = all;
  assert.deepStrictEqual([learned(all), learned({ ...most, T0: after([1, "2027-01-01"]) }), learned(most), C.isLearned([])], [true, true, false, false]);
});
it("writes a file Anki can import, the same ids every time, with nothing that breaks its lines", () => {
  const deck = C.deckOf([{ ...term("d1-t1", ["Cold front", "CF"]), def: "Cold <b> &\nair\t\"moves\"", chapter: { t: "2. Fronts::storms" } }], {}, null), file = C.ankiFile("w", "Weather", deck), [row, ...rest] = file.split("\n").filter((l) => l && !l.startsWith("#"));
  const [guid, where, tag, front, back, ...more] = row.split("\t");
  assert.deepStrictEqual([rest.length, more.length, where, tag], [0, 0, "Weather::2. Fronts:storms", "Task_Center"]);
  assert.ok(/^[0-9a-f]{16}$/.test(guid) && front.includes("Cold front") && front.includes("CF") && back.includes("Cold &lt;b&gt; &amp;<br>air &quot;moves&quot;"), row);
  assert.strictEqual(C.ankiFile("w", "Weather", [{ ...deck[0], x: { ...deck[0].x, def: "Other" } }]).includes(guid), true);
  assert.strictEqual(C.ankiFile("other", "Weather", deck).includes(guid), false);
});
console.log(passed + " passed");
