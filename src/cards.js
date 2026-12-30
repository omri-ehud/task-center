// Flashcards for the terms of a bank's course material, on window.TaskCenter.cards (and module.exports in Node): when each
// comes back, and which come today. Nothing here draws or saves; cardpages.js does.
//
// A card is one record in the store's `practice`, "c:<bank>:<the term's name>":
//   { s, d, at, g, n, x, since }   s: the days until there's a 90% chance to still know it, d: how hard it is, 1 to 10,
//                                  at: when it was last rated, g: that rating, n: times rated, x: times missed, since: the day it began
//                                  "c:<bank>:pic/<card>" is a picture's, from an Anki deck (decks.js)
//   { out: true }                  taken out of the cards. { in: true } put in, for a term that isn't one by itself
// It's kept by name since a term's id can go to another term once it's removed (idsFrom in material.js).
//
// The day it comes back isn't kept but worked out from `at` and `s`, so moving the exam moves every card.
// The method is FSRS-6, the one Anki uses, with its default weights: https://github.com/open-spaced-repetition/fsrs4anki
// It was written here from its published formulas and compared with ts-fsrs 5.4.2 (MIT). test/cards.test.js has that library's numbers.
(function () {
  const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
  const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
  const LONGEST = 36500, LAST = 3; // LAST: the days before an exam with nothing new, when everything learned comes once more
  const KNOWN = 7; // a card counts as known once it would still be remembered after this many days
  const PERDAY = 30, STUCK = 5, PICS = 3; // PICS: one in this many new cards is a picture from an Anki deck, while there are both
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), round8 = (n) => Math.round(n * 1e8) / 1e8;

  // ---- Days: "YYYY-MM-DD", in the person's own time ----
  const twoDigits = (n) => String(n).padStart(2, "0");
  const dayAt = (at) => { const d = new Date(at); return d.getFullYear() + "-" + twoDigits(d.getMonth() + 1) + "-" + twoDigits(d.getDate()); };
  const numOf = (day) => Date.UTC(+day.slice(0, 4), day.slice(5, 7) - 1, +day.slice(8, 10)) / 864e5;
  const dayPlus = (day, n) => new Date((numOf(day) + n) * 864e5).toISOString().slice(0, 10);
  const daysFrom = (a, b) => numOf(b) - numOf(a);

  // ---- FSRS-6 ----
  const DECAY = -W[20], FACTOR = Math.pow(0.9, 1 / DECAY) - 1;
  // The chance to still know it after t days.
  const stillKnown = (t, s) => Math.pow(1 + (FACTOR * t) / s, DECAY);
  const firstHard = (g) => W[4] - Math.exp((g - 1) * W[5]) + 1;
  const harder = (d, g) => clamp(W[7] * firstHard(EASY) + (1 - W[7]) * (d - (W[6] * (g - 3) * (10 - d)) / 9), 1, 10);
  function steadier(s, d, g, t) {
    // Rated twice in a day: there was hardly time to forget, so it moves only a little.
    if (t <= 0) { const by = Math.pow(s, -W[19]) * Math.exp(W[17] * (g - 3 + W[18])); return s * (g === AGAIN ? by : Math.max(1, by)); }
    const r = stillKnown(t, s);
    if (g === AGAIN) return Math.min(s / Math.exp(W[17] * W[18]), W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]));
    return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * (g === HARD ? W[15] : 1) * (g === EASY ? W[16] : 1));
  }
  const isStarted = (card) => !!card && card.s > 0;

  // The card after it was rated g at `now`.
  function rated(card, g, now) {
    const was = card || {}, on = isStarted(was), at = new Date(now).toISOString(), t = on ? Math.max(0, daysFrom(dayAt(was.at), dayAt(now))) : 0;
    const s = on ? clamp(steadier(was.s, was.d, g, t), 0.001, LONGEST) : Math.max(W[g - 1], 0.1);
    const d = on ? harder(was.d, g) : clamp(firstHard(g), 1, 10), { out, ...rest } = was;
    return { ...rest, s: round8(s), d: round8(d), at, g, n: (was.n || 0) + 1, x: (was.x || 0) + (g === AGAIN ? 1 : 0), since: was.since || dayAt(now) };
  }

  // ---- When it comes back ----
  // A small number of its own for each card, always the same, to spread them over the last days.
  const spread = (key, n) => { let h = 7; for (const c of key) h = (h * 31 + c.codePointAt(0)) >>> 0; return h % n; };
  // `exam`: its day, or null. Nothing waits past it: a card that would comes once more in the last days before it, and one
  // that was gone over in those days already is done.
  function dueOf(card, exam, key = "") {
    const day = dayAt(card.at);
    if (card.g === AGAIN) return day;
    const due = dayPlus(day, Math.min(LONGEST, Math.max(1, Math.round(card.s)))), from = exam && dayPlus(exam, -LAST);
    return exam && day < from && due >= exam ? dayPlus(from, spread(key, LAST)) : due;
  }
  // "new", "learning" or "known".
  const cardState = (card) => (!isStarted(card) ? "new" : card.g !== AGAIN && Math.round(card.s) >= KNOWN ? "known" : "learning");
  // Missed so often that seeing it again isn't what helps.
  const isStuck = (card) => isStarted(card) && card.x >= STUCK;
  // A known card is asked the other way round every second time: from the definition to the name, unless that says the name.
  const isTurned = (x, card) => cardState(card) === "known" && card.n % 2 === 1 && !x.w.some((s) => x.def.toLowerCase().includes(s.toLowerCase()));
  // Learned enough to call the whole deck done: all begun, and nine in ten known.
  const isLearned = (deck) => deck.length > 0 && deck.every((c) => c.state !== "new") && deck.filter((c) => c.state === "known").length >= deck.length * 0.9;
  const isHardCard = (card) => isStarted(card) && (card.x > 0 || card.d >= 5);

  // ---- The deck ----
  // Each term's record: Map of a term's id to its key's last part. A renamed term is found by a name it kept, unless that's
  // another term's first name. Two terms with the same first name are one card.
  function cardNames(terms, has) {
    const first = new Set(terms.map((x) => x.w[0]));
    return new Map(terms.map((x) => [x.id, [x.w[0], ...x.w.slice(1).filter((s) => !first.has(s))].find(has) || x.w[0]]));
  }
  // terms: those of the course material, in the order it teaches them; records: { <name>: card }.
  // Returns [{ id, x: the term, name, card, state, due }], one for each name, without what was taken out.
  function deckOf(terms, records, exam) {
    const names = cardNames(terms, (s) => Object.hasOwn(records, s)), seen = new Set(), out = [];
    for (const x of terms) {
      const name = names.get(x.id), card = records[name];
      if (seen.has(name) || !isIn(x, card)) continue;
      seen.add(name);
      out.push({ id: x.id, x, name, card, state: cardState(card), due: isStarted(card) ? dueOf(card, exam, name) : null });
    }
    return out;
  }
  // A general word that isn't marked in the summary isn't a card until it's put in.
  const isIn = (x, card) => x.off !== "gone" && !(card && card.out) && (!x.off || !!(card && card.in) || isStarted(card));

  // The days left to begin new cards, today with them. Null with no exam.
  const daysLeft = (today, exam) => (exam ? Math.max(0, daysFrom(today, exam) - LAST) : null);
  // What comes today: what's due, the longest-waiting first, and then new ones, those that `first` puts first.
  // `more`: new ones over the day's number, asked for after it was reached.
  function todays(deck, { today, exam, perDay = PERDAY, first = () => 0, more = 0 }) {
    const due = deck.filter((c) => c.due && c.due <= today).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
    const begun = deck.filter((c) => c.card && c.card.since === today).length, room = exam && !daysLeft(today, exam) && exam >= today ? 0 : Math.max(0, perDay - begun);
    const waiting = deck.filter((c) => c.state === "new").map((c, n) => ({ c, n, at: first(c) })).sort((a, b) => b.at - a.at || a.n - b.n).map((w) => w.c);
    const all = room + more, ofPics = Math.max(0, Math.ceil((perDay + more) / PICS) - deck.filter((c) => c.pic && c.card && c.card.since === today).length);
    // So many pictures and the rest terms. What one of the two has too few of, the other fills.
    const pics = waiting.filter((c) => c.pic), words = waiting.filter((c) => !c.pic), n = Math.min(all, pics.length, Math.max(ofPics, all - words.length)), chosen = new Set([...pics.slice(0, n), ...words.slice(0, all - n)]);
    return { due, fresh: waiting.filter((c) => chosen.has(c)), waiting: waiting.length, begun };
  }
  // How many of the new ones begin before the exam, and how many a day it would take for all of them.
  function pace(waiting, { today, exam, perDay = PERDAY, begun = 0 }) {
    const days = daysLeft(today, exam);
    if (days == null) return null;
    const fits = days ? Math.min(waiting, Math.max(0, perDay - begun) + perDay * (days - 1)) : 0;
    return { fits, need: days ? Math.ceil((waiting + begun) / days) : 0 };
  }

  // ---- For Anki ----
  // A text file that Anki's Import reads. The first column is each note's own id, so a newer file updates the cards that are
  // there and leaves their progress. It's made of the bank and the name, never of when a card was rated.
  function ankiFile(bank, name, deck) {
    const asHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\r?\n/g, "<br>").replace(/\t/g, " ");
    const guid = (s) => [7, 77].map((h) => { for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h.toString(16).padStart(8, "0"); }).join("");
    const deckPart = (s) => asHtml(s).replace(/:{2,}/g, ":"), side = (s) => `<div dir="auto">${s}</div>`;
    const rows = deck.map(({ x, name: card }) => [guid(bank + "/" + card), [name, ...(x.chapter && x.chapter.t ? [x.chapter.t] : [])].map(deckPart).join("::"), "Task_Center", side(asHtml(x.w[0])) + (x.w.length > 1 ? side(asHtml(x.w.slice(1).join(", "))) : ""), side(asHtml(x.def))]);
    return ["#separator:tab", "#html:true", "#notetype:Basic", "#guid column:1", "#deck column:2", "#tags column:3", ...rows.map((r) => r.join("\t"))].join("\n") + "\n";
  }

  const api = { AGAIN, HARD, GOOD, EASY, LAST, PERDAY, dayAt, dayPlus, daysFrom, rated, dueOf, cardState, isHardCard, isStuck, isTurned, isLearned, isIn, cardNames, deckOf, daysLeft, todays, pace, ankiFile };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.cards = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
