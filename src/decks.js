// The Anki decks someone added to a bank, on window.TaskCenter.decks (and module.exports in Node): what's in decks.json, which
// term each picture is of, and the cards they make. Draws and saves nothing; deckpages.js does, and apkg.js opens the file.
//
// banks/<bank>/decks.json, apart from the course material so a shared bank never takes it along:
//   decks  { <id>: { name, n } }   the id is made of the deck's first note, so the same deck added again is the same one
//   cards  { <deck>-<note>: { d: its deck, n, name, def, view, pics: [names in pictures/], to, maybe, own, out, by, why, mine } }
//     to      the first name of the term it's of. Kept by name, as flashcards are, since a term's id can go to another term
//     maybe   names of terms it may be of, the likeliest first, until someone says
//     own     true: the person said it has no term. With none of the three it joins by itself once a term has its very name
//     out     true: left out of the cards and from under the term. Put back, it's as it was before
//     by, why "claude" when Claude joined it, and what it said. mine: true once the person chose, which nothing changes by itself
//
// A picture is named by what's in it and its size, deck-<hash>-<width>x<height>.webp: the deck's own names give the answer away.
(function () {
  const isNode = typeof module !== "undefined" && module.exports;
  const cards = isNode ? require("./cards.js") : window.TaskCenter.cards;
  const PIC = /^deck-[0-9a-f]{16}-(\d+)x(\d+)\.(?:webp|jpg)$/, CARD = "pic/";
  const blankDecks = () => ({ decks: {}, cards: {} });
  const isDeckPic = (name) => name.startsWith("deck-");
  const picSize = (name) => { const m = PIC.exec(name); return m ? { w: +m[1], h: +m[2] } : null; };
  // One whose deck was removed on another device while it was changed on this one is nobody's.
  const cardsIn = (file, d) => Object.entries(file.cards).filter(([, c]) => (d ? c.d === d : true) && file.decks[c.d]).map(([id, c]) => ({ ...c, id })).sort((a, b) => file.decks[a.d].n - file.decks[b.d].n || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0) || a.n - b.n);
  const picsIn = (file) => new Set(cardsIn(file).flatMap((c) => c.pics));

  // ---- Which term ----
  // A function of a card: its term, or null. By the first name before any other, as a renamed term keeps the old one beside it.
  function termFinder(terms) {
    const low = (s) => s.toLowerCase(), first = new Map(), any = new Map();
    for (const x of terms) { if (!first.has(low(x.w[0]))) first.set(low(x.w[0]), x); for (const s of x.w) if (!any.has(low(s))) any.set(low(s), x); }
    const termNamed = (s) => first.get(low(s)) || any.get(low(s)) || null;
    return (c) => (c.out || c.own ? null : c.to ? termNamed(c.to) : c.maybe ? null : termNamed(c.name));
  }
  // "out", "joined", "check", or "new" when no term has its name.
  const deckState = (c, term) => (c.out ? "out" : term ? "joined" : c.maybe && c.maybe.length ? "check" : "new");
  const needsLook = (c, term) => !c.mine && /check|new/.test(deckState(c, term));
  // What the person said of a card: { to: a term's first name }, "own", "out" or "in" for one that was left out.
  function cardChosen(card, what) {
    const { out, mine, ...kept } = card, { to, own, maybe, by, why, ...c } = kept;
    if (what === "in") return kept;
    if (what === "out") return { ...kept, out: true };
    return { ...c, ...(what === "own" ? { own: true } : { to: what.to }), mine: true };
  }

  // ---- A deck that was just read ----
  const deckIdOf = (read) => "a" + Math.min(...read.map((c) => c.id)).toString(36);
  // matched: what apkg.js's match() gives; pics: Map of a picture's name in the deck to its name here; had: the cards of the
  // same deck from before. What was matched or chosen then stays, unless the card has another name now.
  function deckCards(matched, { deck, terms, pics, had = {} }) {
    const nameOf = new Map(terms.map((x) => [x.id, x.w[0]])), out = {};
    matched.forEach(({ card, is, to, view }, n) => {
      const id = deck + "-" + card.id.toString(36), was = had[id], names = [...new Set(to.map((k) => nameOf.get(k)))];
      const its = { d: deck, n, name: card.name, ...(card.def ? { def: card.def } : {}), pics: card.pics.map((p) => pics.get(p)).filter(Boolean) };
      if (was && was.name === card.name) { const { d, n: at, name, def, pics: old, ...kept } = was; out[id] = { ...kept, ...its, ...(!its.def && def ? { def } : {}) }; } else out[id] = { ...its, ...(view ? { view } : {}), ...(is === "joined" ? { to: names[0] } : names.length ? { maybe: names } : {}) };
    });
    return out;
  }
  const goneFrom = (had, now) => Object.keys(had).filter((id) => !now[id]);

  // ---- What Claude said ----
  // file: { done, claude: { <card>: { to: a term's first name, or null for none, sure: "sure", "likely" or "unsure", why } } }
  function takeMatches(file, cards, names) {
    if (!file || typeof file.claude !== "object" || !file.claude) return { claude: {}, done: false, bad: ["not a matches file"] };
    const claude = Object.fromEntries(Object.entries(file.claude).filter(([id]) => cards[id])), bad = [];
    for (const [id, x] of Object.entries(claude)) {
      if (!x || typeof x !== "object") bad.push(id + " isn't an object");
      else if (x.to !== null && !names.has(x.to)) bad.push(id + ": no term has the first name " + JSON.stringify(x.to));
      else if (!["sure", "likely", "unsure"].includes(x.sure)) bad.push(id + ": sure has to be sure, likely or unsure");
      else if (typeof x.why !== "string" || !x.why.trim() || x.why.length > 400) bad.push(id + ": why has to be a sentence or two");
    }
    return { claude, done: file.done === true, bad };
  }
  // A card Claude is sure of is joined, unless its name said another term. Everything else waits for the person, with what
  // Claude thinks first. What the person already chose stays.
  function withClaude(cards, claude) {
    const out = {};
    for (const [id, c] of Object.entries(cards)) {
      const x = claude[id], { to, maybe = [], own, by, why, ...rest } = c;
      if (!x || c.mine || c.out || (to && to === x.to)) { out[id] = c; continue; }
      const said = { ...rest, why: x.why.trim() }, others = [to, ...maybe].filter((s) => s && s !== x.to);
      if (!x.to) out[id] = others.length ? { ...said, maybe: others } : said;
      else out[id] = x.sure === "sure" && !to ? { ...said, to: x.to, by: "claude" } : { ...said, maybe: [x.to, ...others] };
    }
    return out;
  }

  // ---- Flashcards ----
  // A card for each picture, in the shape of cards.js's deckOf, with the deck's card in `pic`. Its record is under "pic/<card>".
  function pictureDeck(file, terms, records, exam) {
    const termOf = termFinder(terms), out = [];
    for (const c of cardsIn(file)) {
      const x = termOf(c), name = CARD + c.id, card = records[name];
      if (c.out || !c.pics.length || (card && card.out)) continue;
      out.push({ id: x ? x.id : "", x: x || { w: [c.name], def: c.def || "", chapter: null }, pic: c, name, card, state: cards.cardState(card), due: card && card.s > 0 ? cards.dueOf(card, exam, name) : null });
    }
    return out;
  }
  // The pictures of each term: Map of its id to its cards.
  function picsByTerm(file, terms) {
    const termOf = termFinder(terms), out = new Map();
    for (const c of cardsIn(file)) { const x = termOf(c); if (x && c.pics.length) out.set(x.id, [...(out.get(x.id) || []), c]); }
    return out;
  }
  // The same list, with no two about one term within `gap` of each other as long as there are others to put between them: the
  // first would give the second away.
  function apart(list, keyOf, gap = 3) {
    const left = [...list], out = [];
    while (left.length) {
      const last = out.slice(-gap).map(keyOf), i = left.findIndex((c) => !keyOf(c) || !last.includes(keyOf(c)));
      out.push(...left.splice(Math.max(0, i), 1));
    }
    return out;
  }

  const api = { CARD, blankDecks, isDeckPic, picSize, cardsIn, picsIn, termFinder, deckState, needsLook, chosen: cardChosen, deckIdOf, deckCards, goneFrom, takeMatches, withClaude, pictureDeck, picsByTerm, apart };
  if (!isNode) { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.decks = api; } else module.exports = api;
})();
