// Flashcards in Exam prep, on window.TaskCenter.createCardPages. cards.js works out when each comes back, and practice.js
// shows the pages:
//
//   #prep/<bank>/cards          today's cards, other ways to study, and how far each chapter is
//   #prep/<bank>/cards/<what>   going through them: today, hard, missed, weak, ch-<a chapter's part>, deck-<an Anki deck>, or mix, a list picked on the Terms page
//
// And wherever a term's definition shows (a summary, an explanation, a question, the Terms page), testHtml() asks for it
// first and then takes the rating, on the same card as the one in the daily review. A picture from an Anki deck (deckpages.js)
// is a card of its own beside its term's: it shows the picture and asks which term it is.
//
// `b:<bank>.cards` is { perDay, paused, keep: the exam day after which the person chose to go on }. `prefs.prep.two` true
// gives two buttons in place of four, `ask` false shows a definition straight away, `both` false never asks from the definition
// to the name, and `cardLine` false leaves today's cards off Today.
//
// Which cards come first, and which are "in questions", is read only from the words of questions that practice may show:
// never from their options, which would hint at an answer, and never from an exam saved for later.
(function () {
  const BACK_IN = 5, MORE = 10, SECONDS = 10; // cards before a missed one is asked again, new ones added on request, and how long one takes

  function createCardPages(kit) {
    const { t, tn, esc, el, $, root, banks, B, LOC, tasks, kept, did, bankAbout, setAbout, keepDoc, unwrite, trySave, openQs, showPrefs, setShow, examDay, examOf, toExam, daysTo, upTo, rowLink, doButton, barLine, srcTag, heading, drawPrep, goTo, pageHere, bankHere } = kit;
    const { cards: C, material: M, decks: D } = window.TaskCenter;
    const todayIs = () => C.dayAt(Date.now());
    const cardsLink = (id, what) => "#prep/" + id + "/cards" + (what ? "/" + what : "");
    const deckLook = (id) => ({ perDay: C.PERDAY, ...bankAbout(id).cards });

    // ---- What's kept ----
    const cardKey = (id, name) => "c:" + id + ":" + name;
    function recordsOf(id) {
      const start = cardKey(id, "");
      return Object.fromEntries(Object.entries(kept()).filter(([k]) => k.startsWith(start)).map(([k, c]) => [k.slice(start.length), c]));
    }
    // The exam's day, or null with none to come. `over`: the day of the one that was, when no other is set.
    function examOn(id) {
      const x = examOf(id), day = examDay(id) || (x && x.last), on = day && C.dayAt(day);
      return !on ? {} : on < todayIs() ? { over: on } : { exam: on };
    }
    const teachOrder = (m) => M.sortTerms(M.allTerms(m), ["topic"], m, []);
    function deckFor(id, m) {
      const records = recordsOf(id), exam = examOn(id).exam || null;
      return [...C.deckOf(teachOrder(m), records, exam), ...kit.decks.cards(id, m, records, exam)];
    }
    const dayPlan = (id, deck, more) => ({ today: todayIs(), exam: examOn(id).exam || null, perDay: deckLook(id).perDay, ...more });
    // How many of the questions name each term.
    const askedBy = (id, m, missed) => M.termsAsked(B.unitsOf(openQs(id)).filter((u) => !missed || B.stateOf(u, did(id)) === "missed").flatMap((u) => u.all), m);
    // Every term's record at once, for a list of them.
    function bookOf(id, m) { const all = recordsOf(id); return { all, names: C.cardNames(M.allTerms(m), (s) => Object.hasOwn(all, s)) }; }
    // Finds them ahead of Start, a few questions at a time, so a phone doesn't stand still when it's pressed.
    async function findAhead(id, m) {
      const qs = openQs(id), here = pageHere();
      for (let n = 0; n < qs.length && pageHere() === here; n += 5) { M.termsAsked(qs.slice(n, n + 5), m); await new Promise((done) => setTimeout(done, 20)); }
    }
    function cardFor(id, m, k, { all, names } = bookOf(id, m)) { const name = names.get(k) || m.terms[k].w[0]; return { name, card: all[name] }; }
    // The terms that hold someone back: not known yet, and in questions they missed or missed as cards. The most telling first.
    async function weakTerms(id) {
      const m = await banks.material(id), asked = askedBy(id, m, true);
      return deckFor(id, m).filter((c) => !c.pic && c.state !== "known").map((c) => ({ id: c.id, name: c.x.w[0], card: c.name, asked: (asked.get(c.id) || []).length, missed: (c.card && c.card.x) || 0 })).filter((x) => x.asked || x.missed).sort((a, b) => b.asked + b.missed - a.asked - a.missed);
    }
    const learned = async (id) => C.isLearned(deckFor(id, await banks.material(id)));
    // What there is for today, or nothing while it's paused or waits to hear whether to go on after the exam.
    function dueToday(id, deck) {
      const look = deckLook(id), { over } = examOn(id), { due, fresh } = C.todays(deck, dayPlan(id));
      return look.paused || (over && look.keep !== over) ? 0 : due.length + fresh.length;
    }
    // Today's line: a row for each bank whose cards were begun, or that has an exam ahead.
    async function todayLine() {
      if (showPrefs().cardLine === false) return "";
      const rows = await Promise.all(banks.list().map(async ({ id, name }) => {
        const deck = deckFor(id, await banks.material(id)), n = deck.some((c) => c.card && c.card.s) || examOn(id).exam ? dueToday(id, deck) : 0;
        return n ? `<div class="linkoff skline"><b>${tn(n, "{n} card for today", "{n} cards for today")}<small dir="auto">${esc(name)}</small></b><a class="act go" href="${esc(cardsLink(id))}">${t("Go over them")}</a></div>` : "";
      }));
      return rows.join("");
    }
    // Saves a card, and gives back what puts it as it was.
    async function saveCard(id, name, card) {
      const key = cardKey(id, name), was = kept()[key];
      if (!(await trySave(() => keepDoc(key, card)))) return null;
      kit.settleTasks();
      return () => (was ? keepDoc(key, was) : unwrite(key));
    }

    // ---- Words ----
    const daysWords = (n) => (n <= 0 ? t("today") : n === 1 ? t("tomorrow") : n < 60 ? tn(n, "{n} day", "{n} days") : tn(Math.round(n / 30), "{n} month", "{n} months"));
    const comesBack = (card, name, id) => {
      const due = C.dueOf(card, examOn(id).exam, name), n = C.daysFrom(todayIs(), due);
      return n <= 0 ? t("Comes back today") : n === 1 ? t("Comes back tomorrow") : t("Comes back on {d}", { d: new Date(due + "T00:00").toLocaleDateString(LOC, { day: "numeric", month: "long" }) });
    };
    const RATES = () => (showPrefs().two ? [[C.AGAIN, t("Not yet")], [C.GOOD, t("I knew it")]] : [[C.AGAIN, t("Again")], [C.HARD, t("Hard")], [C.GOOD, t("Good")], [C.EASY, t("Easy")]]);
    // The buttons, each with when the card would come back.
    function rateHtml(does, id, k, name, card) {
      const { exam } = examOn(id), now = Date.now();
      return `<div class="frate" dir="${document.documentElement.dir || "ltr"}" role="group" aria-label="${t("How well did you know it?")}">${RATES().map(([g, words]) => doButton(does, `${words}<small>${daysWords(C.daysFrom(todayIs(), C.dueOf(C.rated(card, g, now), exam, name)))}</small>`, { v: k, cls: "", more: ` data-g="${g}"` })).join("")}</div>`;
    }

    // ---- Its page ----
    async function homePage(id) {
      const m = await banks.material(id), up = upTo(id), title = t("Flashcards"), deck = deckFor(id, m);
      if (!M.allTerms(m).length && !deck.length) return { title, up, html: `<p class="empty">${t("No terms yet. They come from a glossary in the course material.")}</p><div class="eq"><a class="act go" href="#prep/${esc(id)}/addmat">${t("Add course material")}</a>${kit.decks.way(id)}</div>` };
      const look = deckLook(id), { exam, over } = examOn(id), plan = dayPlan(id), day = C.todays(deck, plan), count = (s) => deck.filter((c) => c.state === s).length;
      const missed = askedBy(id, m, true), hard = deck.filter((c) => C.isHardCard(c.card)).length, ofMissed = deck.filter((c) => missed.has(c.id)).length, docs = Object.entries(m.docs).sort(([, a], [, b]) => a.n - b.n);
      const n = day.due.length + day.fresh.length, goOn = look.keep === over;
      const dayBox = (head, words, more) => `<div class="fday"><b>${head}</b>${words ? `<span>${words}</span>` : ""}${more}</div>`;
      const now = look.paused ? dayBox(t("The cards are paused"), t("Nothing is asked until you turn them on again."), doButton("cardpause", t("Turn them on"), { cls: "act go" }))
        : over && !goOn ? dayBox(t("The exam was on {d}", { d: new Date(over + "T00:00").toLocaleDateString(LOC, { day: "numeric", month: "long" }) }), t("Keep the cards coming, so you still know it later, or pause them?"), `<div class="eq">${doButton("cardkeep", t("Keep them coming"), { v: over, cls: "act go" })}${doButton("cardpause", t("Pause them"), { v: "on" })}</div>`)
        : n ? dayBox(tn(n, "{n} card for today", "{n} cards for today"), [[day.due.length && t("{n} to review", { n: day.due.length }), day.fresh.length && t("{n} new", { n: day.fresh.length })].filter(Boolean).join(", ") + ".", tn(Math.ceil((n * SECONDS) / 60), "About {n} minute.", "About {n} minutes.")].join(" "), `<a class="act go" href="${esc(cardsLink(id, "today"))}">${t("Start")}</a>`)
        : dayBox(t("Done for today"), nextLine(deck), day.waiting ? `<a class="act go" href="${esc(cardsLink(id, "more"))}">${tn(Math.min(MORE, day.waiting), "{n} more new card", "{n} more new cards")}</a>` : "");
      const others = [
        `<button type="button" class="prow" data-prep="cardchapters"><b>${t("One chapter")}</b><small>${t("Pick it")}</small>${kit.arrow}</button>`,
        hard ? rowLink(cardsLink(id, "hard"), t("Hardest for me"), tn(hard, "{n} card", "{n} cards")) : "",
        ofMissed ? rowLink(cardsLink(id, "missed"), t("In questions I missed"), tn(ofMissed, "{n} card", "{n} cards")) : "",
        ...Object.entries(banks.decks(id).decks).sort(([, a], [, b]) => a.n - b.n).map(([k, x]) => { const its = deck.filter((c) => c.pic && c.pic.d === k).length; return its ? rowLink(cardsLink(id, "deck-" + k), x.name, tn(its, "{n} picture", "{n} pictures")) : ""; }),
        rowLink("#prep/" + id + "/terms", t("Any mix"), t("Choose the terms")),
        docs.length ? rowLink("#prep/" + id + "/read/" + docs[0][0], t("While reading the summary"), t("Press any term")) : "",
        openQs(id).length ? `<button type="button" class="prow" data-prep="cardask"><b>${t("While doing questions")}</b><small>${t("Press any term")}</small>${kit.arrow}</button>` : "",
      ].join("");
      const byChapter = new Map();
      for (const c of deck) { const p = c.x.chapter, k = p ? p.id : "-"; byChapter.set(k, [...(byChapter.get(k) || []), c]); }
      const chapters = [...byChapter].map(([k, its]) => { const knows = its.filter((c) => c.state === "known").length; return `<a class="prow tall" href="${esc(cardsLink(id, "ch-" + k))}"><b dir="auto">${esc(k === "-" ? t("No topic") : its[0].x.chapter.t || t("Beginning"))}</b><small>${t("{a} of {b} known", { a: knows, b: its.length })}</small>${barLine(knows, its.length)}</a>`; }).join("");
      const it = examOf(id);
      return {
        title, ready: () => findAhead(id, m), sub: exam ? daysTo(new Date(exam + "T00:00")) : banks.get(id).info.bank.name, up, stats: [[count("known"), t("known")], [count("learning"), t("learning")], [count("new"), t("not started")]],
        html: `<div class="pcols"><div>${now}<section>${heading(t("Study something else"))}${others}</section></div><section id="cardChapters" tabindex="-1">${heading(t("By chapter"))}${chapters || `<p class="empty">${t("Every term was taken out of your cards.")}</p>`}</section></div>
<section class="fset">${heading(t("New cards a day"))}<label class="stack fnum"><input type="number" id="cardN" min="0" max="200" inputmode="numeric" data-bank="${esc(id)}" value="${look.perDay}" aria-label="${t("New cards a day")}"></label>${paceLine(day, plan)}${exam ? `<p class="hint">${t("Nothing new comes in the last 3 days before the exam. Every card you started comes once more then.")}</p>` : it || over ? "" : `<p class="hint">${t("Connect the bank to an exam and the cards are timed to it.")} <a class="lk" href="#prep/${esc(id)}/set">${t("Bank settings")}</a></p>`}<p class="hint">${t("A card is known once you'd still remember it in a week.")} <a class="lk" href="#settings/prep">${t("Flashcard settings")}</a>${exam && it ? ` <a class="lk" href="${esc(toExam(it))}">${t("Exam page")}</a>` : ""}</p></section>
<section>${heading(t("Use them in Anki"))}<p class="hint">${t("Makes a file of your cards. On a computer, open Anki and choose File, then Import. A newer file updates the cards there and keeps their progress. What you rated here doesn't go with it.")}</p><div class="eq">${doButton("cardanki", t("Save a file for Anki"))}</div></section>
<section>${heading(t("Pictures from Anki"))}<p class="hint">${t("A deck of pictures joins your terms: each picture becomes a card that asks which term it is.")}</p><div class="eq">${kit.decks.way(id)}</div></section>`,
      };
    }
    function nextLine(deck) {
      const next = deck.map((c) => c.due).filter(Boolean).sort()[0];
      if (!next) return "";
      const n = deck.filter((c) => c.due === next).length, on = C.daysFrom(todayIs(), next);
      return on === 1 ? tn(n, "{n} card comes tomorrow.", "{n} cards come tomorrow.") : tn(n, "{n} card comes on {d}.", "{n} cards come on {d}.", { d: new Date(next + "T00:00").toLocaleDateString(LOC, { day: "numeric", month: "long" }) });
    }
    // Whether every term is started in time, at this many a day.
    function paceLine(day, plan) {
      const p = C.pace(day.waiting, { ...plan, begun: day.begun });
      if (!day.waiting) return `<p>${t("You started all of them.")}</p>`;
      if (!p) return `<p>${tn(day.waiting, "{n} not started yet.", "{n} not started yet.")}</p>`;
      if (p.fits >= day.waiting) return `<p>${t("At this pace you start all of them in time for the exam.")}</p>`;
      return `<p class="late">${t("At this pace {a} of the {b} you haven't started get in before the exam.", { a: p.fits, b: day.waiting })}${p.need && p.need <= 200 ? " " + t("{n} a day fits them all.", { n: p.need }) : ""}</p>`;
    }
    // Its row on the bank's page: nothing without terms.
    async function rowFor(id) {
      const m = await banks.material(id), deck = deckFor(id, m);
      if (!deck.length) return "";
      const { due, fresh } = C.todays(deck, dayPlan(id)), n = due.length + fresh.length, look = deckLook(id);
      return rowLink(cardsLink(id), t("Flashcards"), look.paused ? t("Paused") : n ? t("{n} for today", { n }) : t("Done for today"));
    }

    // ---- Going through them ----
    // { id, what, left: the names still to come, total, past: [{ name, was, left, total }] for Undo, open: the definition shows }
    let ses = null, busy = false;
    async function beginCards(id, what) {
      const m = await banks.material(id), deck = deckFor(id, m), on = todayIs();
      const soonest = (a, b) => (a.due || on + "~") < (b.due || on + "~") ? -1 : (a.due || on + "~") > (b.due || on + "~") ? 1 : 0;
      let its = [];
      if (what === "today" || what === "more") {
        const asked = askedBy(id, m), { due, fresh } = C.todays(deck, dayPlan(id, deck, { first: (c) => (asked.get(c.id) || []).length, more: what === "more" ? MORE : 0 }));
        its = D.apart([...due, ...fresh], (c) => c.id);
      } else if (what === "hard") its = deck.filter((c) => C.isHardCard(c.card)).sort((a, b) => b.card.d - a.card.d);
      else if (what === "missed") { const asked = askedBy(id, m, true); its = deck.filter((c) => asked.has(c.id)).sort(soonest); }
      else if (what === "weak") its = (await weakTerms(id)).map((x) => deck.find((c) => c.name === x.card));
      else if (what.startsWith("ch-")) its = deck.filter((c) => (c.x.chapter ? c.x.chapter.id : "-") === what.slice(3)).sort(soonest);
      else if (what.startsWith("deck-")) its = D.apart(deck.filter((c) => c.pic && c.pic.d === what.slice(5)).sort(soonest), (c) => c.id);
      ses = { id, what, left: its.map((c) => c.name), total: its.length, past: [], open: false };
    }
    // The list as it stands on the Terms page, in its order.
    async function studyThese(ids) {
      const id = bankHere(), deck = deckFor(id, await banks.material(id)), at = new Map(deck.map((c) => [c.pic ? c.name : c.id, c.name]));
      const names = [...new Set(ids.map((k) => at.get(k)).filter(Boolean))];
      ses = { id, what: "mix", left: names, total: names.length, past: [], open: false };
      goTo(cardsLink(id, "mix"));
    }
    const nameOfRun = (id, m, what) => (what.startsWith("deck-") ? (banks.decks(id).decks[what.slice(5)] || { name: t("Flashcards") }).name : what === "hard" ? t("Hardest for me") : what === "missed" ? t("In questions I missed") : what === "weak" ? t("Terms to work on") : what === "mix" ? t("Any mix") : what.startsWith("ch-") ? (m.parts[what.slice(3)] || {}).t || t("One chapter") : t("Daily review"));
    async function runPage(id, what) {
      if (!ses || ses.id !== id || ses.what !== what) await beginCards(id, what);
      const m = await banks.material(id), at = new Map(deckFor(id, m).map((c) => [c.name, c]));
      // What was taken out or removed since isn't asked.
      const left = ses.left.filter((s) => at.has(s));
      ses.total -= ses.left.length - left.length;
      ses.left = left;
      const base = { title: nameOfRun(id, m, what), sub: banks.get(id).info.bank.name, up: [cardsLink(id), t("Flashcards")] }, c = at.get(left[0]), undo = ses.past.length ? doButton("cardundo", t("Undo"), { cls: "lk" }) : "";
      if (!c) {
        const wait = what === "today" || what === "more" ? Math.min(MORE, [...at.values()].filter((x) => x.state === "new").length) : 0;
        return { ...base, html: `<section class="pend">${ses.total ? `<p class="big">${tn(ses.total, "{n} card done", "{n} cards done")}</p>` : `<p>${what === "mix" ? t("Choose the terms on the Terms page.") : t("Nothing is left here for now.")}</p>`}<p>${nextLine([...at.values()])}</p><div class="eq"><a class="act go" href="${esc(cardsLink(id))}">${t("Back to the flashcards")}</a>${wait ? doButton("cardmore", tn(wait, "{n} more new card", "{n} more new cards")) : ""}</div>${undo}</section>` };
      }
      if (c.pic) return { ...base, ...pictureCard(id, c, ses.total - left.length, undo) };
      const done = ses.total - left.length, turned = showPrefs().both !== false && C.isTurned(c.x, c.card), definition = `<p dir="auto">${esc(c.x.def)}</p>`;
      const names = `<h2 dir="auto">${esc(c.x.w[0])}</h2>${c.x.w.length > 1 ? `<small dir="auto">${esc(c.x.w.slice(1).join(", "))}</small>` : ""}`;
      return {
        ...base,
        ready: () => { const b = root.querySelector('.fb [data-g="3"]') || root.querySelector(".fb button"); if (b) b.focus({ preventScroll: true }); },
        html: `<section class="frun"><div class="fbar">${barLine(done, ses.total)}<small>${t("{a} of {b}", { a: done + 1, b: ses.total })}</small>${undo}</div><div class="fc" aria-live="polite"><small dir="auto">${esc(c.x.chapter ? c.x.chapter.t : "")}</small>${turned ? definition : names}${ses.open ? kit.dots([kit.mistakes.choice("t_" + c.id)]) + (turned ? names : definition) + srcTag(c.x) : `<small>${turned ? t("Which term is it?") : ""}</small>`}</div>${ses.open ? await stuckHtml(id, c) : ""}
<div class="fb">${ses.open ? rateHtml("cardgo", id, c.id, c.name, c.card) : doButton("cardopen", turned ? t("Show the term") : t("Show the definition"), { cls: "act go" })}</div><div class="flinks">${doButton("tplace", t("Open in the summary"), { v: c.id, cls: "lk" })}${doButton("cardskip", t("Take out of my cards"), { v: c.id, cls: "lk" })}${ses.open ? kit.mistakes.line(id, "t_" + c.id, c.x) : ""}</div><p class="hint fkeys">${showPrefs().two ? t("On a keyboard, 1 and 2 rate it.") : t("On a keyboard, 1 to 4 rate it.")}</p></section>`,
      };
    }
    // A picture, and then the name of what's in it with the term's definition.
    function pictureCard(id, c, done, undo) {
      const { w, def, chapter } = c.x, own = c.pic.def && c.id ? c.pic.def : "";
      return {
        ready: () => { const b = root.querySelector('.fb [data-g="3"]') || root.querySelector(".fb button"); if (b) b.focus({ preventScroll: true }); },
        html: `<section class="frun"><div class="fbar">${barLine(done, ses.total)}<small>${t("{a} of {b}", { a: done + 1, b: ses.total })}</small>${undo}</div><div class="fc fpic" aria-live="polite">${kit.decks.pic(c.pic)}${ses.open ? `<h2 dir="auto">${esc(w[0])}</h2>${w.length > 1 ? `<small dir="auto">${esc(w.slice(1).join(", "))}</small>` : ""}${c.pic.view ? `<small dir="auto">${esc(c.pic.view)}</small>` : ""}${def ? `<p dir="auto">${esc(def)}</p>` : ""}${own ? `<p dir="auto">${esc(own)}</p>` : ""}${c.id ? srcTag(c.x) : ""}${chapter ? `<small dir="auto">${esc(chapter.t)}</small>` : ""}` : `<small>${t("Which term is it?")}</small>`}</div>
<div class="fb">${ses.open ? rateHtml("cardgo", id, c.id, c.name, c.card) : doButton("cardopen", t("Show the answer"), { cls: "act go" })}</div><div class="flinks">${ses.open && c.id ? doButton("tplace", t("Open in the summary"), { v: c.id, cls: "lk" }) : ""}${ses.open ? `<a class="lk" href="#prep/${esc(id)}/decks/${esc(c.pic.d)}/${esc(c.pic.id)}">${t("Change its term")}</a>` : ""}${doButton("cardskip", t("Take out of my cards"), { v: c.id, cls: "lk" })}</div><p class="hint fkeys">${showPrefs().two ? t("On a keyboard, 1 and 2 rate it.") : t("On a keyboard, 1 to 4 rate it.")}</p></section>`,
      };
    }
    // For a card that keeps being missed: where it's taught, and the questions about it.
    async function stuckHtml(id, c) {
      if (!C.isStuck(c.card)) return "";
      const units = await kit.mat.askedAbout(id, c.id);
      return `<div class="examnote fstuck"><p>${t("You missed this one {n} times. Reading about it can help more than another try.", { n: c.card.x })}</p><div class="eq">${doButton("tplace", t("Read about it"), { v: c.id })}${units.length ? doButton("cardabout", tn(units.length, "Practise its question", "Practise its {n} questions"), { v: c.id }) : ""}</div></div>`;
    }
    // One at a time: a second press before the first is saved would rate the card twice.
    async function turnCard(change, card) {
      if (busy || !ses) return;
      busy = true;
      try {
        const [name] = ses.left, { id } = ses, was = { name, left: ses.left, total: ses.total }, back = await saveCard(id, name, card(kept()[cardKey(id, name)]));
        if (!back) return;
        ses.past.push({ ...was, back });
        change(name, ses.left.slice(1));
        ses.open = false;
        await drawPrep(1);
      } finally { busy = false; }
    }
    const rateIt = (g) => turnCard((name, rest) => { if (g === C.AGAIN) rest.splice(BACK_IN, 0, name); ses.left = rest; }, (card) => C.rated(card, g, Date.now()));
    const withoutIn = ({ in: put, ...card } = {}) => ({ ...card, out: true });
    const dropCard = () => turnCard((name, rest) => { ses.left = rest; ses.total--; }, withoutIn);
    async function cardBack() {
      if (busy || !ses.past.length) return;
      busy = true;
      try {
        const last = ses.past.at(-1);
        if (!(await trySave(last.back))) return;
        ses.past.pop();
        Object.assign(ses, { left: last.left, total: last.total, open: true });
        await drawPrep(-1);
      } finally { busy = false; }
    }
    const isRunning = () => /\/cards\/./.test(pageHere()) && !root.hidden && root.checkVisibility();
    document.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !ses || !ses.open || !/^[1-4]$/.test(e.key) || !isRunning() || e.target.closest("input, textarea, select, dialog, [role=dialog]")) return;
      const rate = RATES()[e.key - 1];
      if (rate) { e.preventDefault(); rateIt(rate[0]); }
    });

    // ---- Testing yourself where a term is read ----
    const shown = new Map(); // by term: "open" once its definition was asked for, "rated" after its rating
    // What a term's box starts with: whether it's remembered, then its definition and the buttons.
    function testHtml(id, m, k, book) {
      const x = m.terms[k], names = esc(x.w.join(", ")), { name, card } = cardFor(id, m, k, book), at = shown.get(k), definition = () => `<p dir="auto"><b>${names}:</b> ${esc(x.def)}</p>${srcTag(x)}${kit.decks.under(id, m, k)}`;
      if (!C.isIn(x, card)) return `<div class="ftest noc" data-k="${esc(k)}">${definition()}${x.off === "gone" ? "" : `<div class="mdo">${doButton("cardin", t("Add to my cards"), { v: k, cls: "lk" })}</div>`}</div>`;
      if (!at && showPrefs().ask !== false) return `<div class="ftest cov" data-k="${esc(k)}"><p dir="auto"><b>${names}</b></p><p dir="auto">${t("Do you remember it?")}</p>${doButton("cardshow", t("Show the definition"), { v: k, cls: "act go" })}</div>`;
      return `<div class="ftest" data-k="${esc(k)}">${definition()}${at === "rated" ? `<p class="fback" dir="auto" role="status">${comesBack(card, name, id)}</p>` : rateHtml("cardrate", id, k, name, card)}</div>`;
    }
    // For the term's menu, which has it only while the term is in the cards.
    const cardChoice = (id, m, k, book) => ["cardout", k, t("Take out of my cards"), !C.isIn(m.terms[k], cardFor(id, m, k, book).card)];
    // Draws the box that was pressed again, with the focus kept in it.
    async function redrawTest(b, k) {
      const old = b && b.closest(".ftest");
      if (!old || !old.isConnected) return;
      const id = bankHere(), box = el("div", ""), held = old.contains(document.activeElement);
      box.innerHTML = testHtml(id, await banks.material(id), k);
      const now = box.firstElementChild, choice = old.parentNode.querySelector('option[value^="cardout|"]');
      old.before(now);
      if (choice) choice.hidden = now.classList.contains("noc");
      if (held) { const to = now.querySelector('[data-g="3"], button'); if (to) to.focus({ preventScroll: true }); else { now.tabIndex = -1; now.focus({ preventScroll: true }); } }
      old.remove();
      kit.explain.stay();
      if (!now.closest(".tip")) now.scrollIntoView({ block: "nearest" });
    }
    async function changeCard(k, change, words, at, b) {
      const id = bankHere(), m = await banks.material(id), { name, card } = cardFor(id, m, k), was = shown.get(k), next = change(card), back = await saveCard(id, name, next);
      if (!back) return;
      if (at) shown.set(k, at); else shown.delete(k);
      if (b) await redrawTest(b, k); else await drawPrep();
      const revert = async () => { await back(); if (was) shown.set(k, was); else shown.delete(k); if (b && root.querySelector(`.ftest[data-k="${CSS.escape(k)}"]`)) await redrawTest(root.querySelector(`.ftest[data-k="${CSS.escape(k)}"] > *`), k); else if (/\/terms$/.test(pageHere())) drawPrep(); };
      tasks.toast(words(m.terms[k].w[0], next, name, id), revert);
    }

    const does = {
      cardanki: async () => {
        const id = bankHere(), { name } = banks.get(id).info.bank;
        kit.download(id + "-anki.txt", "text/plain;charset=utf-8", C.ankiFile(id, name, deckFor(id, await banks.material(id)).filter((c) => !c.pic)));
      },
      cardabout: (k) => kit.practiseAbout(bankHere(), k),
      cardopen: () => { ses.open = true; drawPrep(); },
      cardgo: (v, b) => rateIt(Number(b.dataset.g)),
      cardskip: dropCard,
      cardundo: cardBack,
      cardmore: async () => { const { id } = ses; await beginCards(id, "more"); if (pageHere() === cardsLink(id, "more")) drawPrep(1); else goTo(cardsLink(id, "more")); },
      cardchapters: () => { const to = $("cardChapters"); to.scrollIntoView({ block: "start", behavior: "smooth" }); (to.querySelector("a") || to).focus({ preventScroll: true }); },
      cardask: async () => {
        const was = showPrefs().explain;
        if (!was && !(await setShow({ explain: true }))) return;
        goTo("#prep/" + bankHere() + "/go");
        if (!was) tasks.toast(t("Terms in questions can be pressed now."), () => setShow({ explain: false }));
      },
      cardpause: (v) => setAsked(v ? { paused: true } : { paused: false, keep: examOn(bankHere()).over }),
      cardkeep: (v) => setAsked({ keep: v }),
      cardmix: () => studyThese(kit.mat.listed()),
      cardshow: (k, b) => { shown.set(k, "open"); return redrawTest(b, k); },
      cardrate: (k, b) => changeCard(k, (card) => C.rated(card, Number(b.dataset.g), Date.now()), (w, card, name, id) => w + ". " + comesBack(card, name, id), "rated", b),
      cardout: (k, b) => changeCard(k, withoutIn, (w) => t("{w} won't come up in your cards.", { w }), "", b.closest(".mdef").querySelector(".ftest > *")),
      cardin: (k, b) => changeCard(k, ({ out, ...card } = {}) => ({ ...card, in: true }), (w) => t("{w} is in your cards.", { w }), "open", b),
    };
    const setAsked = (change) => { const id = bankHere(); return trySave(() => setAbout(id, { cards: { ...bankAbout(id).cards, ...change } })); };
    function cardsChanged(x) {
      if (x.id !== "cardN") return false;
      setAsked({ perDay: Math.min(200, Math.max(0, Math.round(Number(x.value)) || 0)) });
      return true;
    }
    // Another page was opened: a run that was left starts over next time, unless it was left to read about a term.
    const cardsLeft = (at) => { if (!/\/(cards|read|decks)\//.test(at)) ses = null; if (!/\/read\//.test(at)) shown.clear(); };
    // How each term stands, for the Terms page: Map of its id to its deck entry. What isn't there isn't in the cards.
    const cardsStanding = (id, m) => { const deck = deckFor(id, m), by = new Map(deck.map((c) => [c.name, c])), names = C.cardNames(M.allTerms(m), (s) => by.has(s)); return new Map(M.allTerms(m).filter((x) => by.has(names.get(x.id))).map((x) => [x.id, by.get(names.get(x.id))])); };
    const coverTerm = (k) => shown.delete(k);

    return { pages: { cards: (id, what) => (what ? runPage(id, what) : homePage(id)) }, row: rowFor, learned, weak: weakTerms, todayLine, hasCards: async (id) => deckFor(id, await banks.material(id)).length > 0, test: testHtml, choice: cardChoice, book: bookOf, standing: cardsStanding, pictures: (id, m) => deckFor(id, m).filter((c) => c.pic), cover: coverTerm, does, changed: cardsChanged, left: cardsLeft };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createCardPages = createCardPages;
})();
