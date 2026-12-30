// apkg.js: reading an Anki deck and finding the terms of its cards. The two decks were made and exported by Anki 26.11, in
// its own format and in the one for older versions, with made-up cards.
const assert = require("assert"), fs = require("fs"), path = require("path");
const A = require("../src/apkg.js"), fzstd = require("../src/vendor/fzstd/fzstd.js");

let passed = 0;
const it = async (name, f) => { try { await f(); passed++; console.log("  ok - " + name); } catch (e) { console.log("  FAIL - " + name + "\n    " + e.message); process.exitCode = 1; } };
const deck = (kind) => new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", `anki-${kind}.apkg`)));
const term = (id, ...w) => ({ id, w, def: "x" });
const how = (name, terms) => { const [{ is, to, view }] = A.match([{ name }], terms); return [is, to.join(), view]; };

(async () => {
  for (const kind of ["new", "old"]) await it(`reads a deck in Anki's ${kind} format`, async () => {
    const d = await A.read(deck(kind), fzstd), by = Object.fromEntries(d.cards.map((c) => [c.name, c]));
    assert.strictEqual(d.name, "Clouds & fronts");
    assert.deepStrictEqual(d.cards.map((c) => c.name).sort(), ["Cumulus", "Dew point", "Rain shadow", "cold front (map)", "סטרטוס"].sort());
    assert.deepStrictEqual(d.left, { covered: 1, cloze: 1, empty: 1 });
    assert.deepStrictEqual([by["cold front (map)"].pics, by["cold front (map)"].tags, by["סטרטוס"].pics], [["cold front (map).png"], ["week1"], ["ענן.png"]]);
    assert.strictEqual(by["Dew point"].def, "The temperature\nat which air is full & dew forms", "words only, and no script");
    assert.strictEqual(by["Rain shadow"].def, "long ".repeat(3000).trim(), "a card longer than a page of the database");
    assert.deepStrictEqual([...d.picture("ענן.png").subarray(1, 4)], [80, 78, 71], "a PNG");
    assert.strictEqual(d.picture("none.png"), null);
  });
  await it("says so when a file isn't a deck", async () => {
    await assert.rejects(A.read(new Uint8Array(900), fzstd), /unknown/);
    const cut = deck("new");
    await assert.rejects(A.read(cut.subarray(0, cut.length / 2), fzstd), /unknown/);
  });

  const T = [term("1", "חזית קרה", "Cold front"), term("2", "Sea breeze", "SB"), term("3", "ענני סטרטוס", "Stratus cloud"), term("4", "Front"), term("5", "Eye", "עין"), term("6", "Eye", "Storm's eye"), { ...term("7", "Hail"), off: "gone" }];
  await it("joins a card whose name is a term's, however it's written", () => {
    for (const s of ["cold front", "Cold-Front", "The cold fronts", "חזית קרה", "החזית הקרה", "חֲזִית קָרָה"]) assert.deepStrictEqual(how(s, T), ["joined", "1", ""], s);
    assert.deepStrictEqual(how("Sea breeze (SB)", T), ["joined", "2", ""], "both of its names");
  });
  await it("asks about a name that isn't quite a term's", () => {
    assert.deepStrictEqual(how("Cold front (map)", T), ["check", "1", "map"], "a view can hide another meaning");
    assert.deepStrictEqual(how("Eye", T), ["check", "5,6", ""], "two terms with one name");
    assert.deepStrictEqual(how("Cold front (Sea breeze)", T), ["check", "1,2", ""]);
    assert.deepStrictEqual(how("Cold frnt", T), ["check", "1", ""], "a slip of one letter");
    assert.deepStrictEqual(how("Cold front (lateral)", [...T, { ...term("8", "Lateral"), off: "mark" }]), ["check", "1", "lateral"], "a general word is a view");
    assert.deepStrictEqual(how("What happens at a cold front?", T), ["check", "1,4", ""], "the longest name in a question first");
  });
  await it("calls the rest new, with no guess from a part of a name", () => {
    for (const s of ["Edge of front", "Anvil", "Hail"]) assert.deepStrictEqual(how(s, T), ["new", "", ""], s);
  });
  console.log(`\n${passed} passed`);
})();
