// Exam prep: the pages under #prep, on window.TaskCenter.startPractice. This
// file has the way around them, a bank's own page, practising, a question's
// page, and what ties a bank to an exam and its tasks. mock.js has the mock
// exams, pastexams.js the real ones, bankpages.js the list, statistics, answers and settings of a bank,
// making.js the ones that make a bank from exam files.
// tasks.js gives it the page and the bar; bank.js works things out and
// bankstore.js keeps the banks.
//
//   #prep               the only bank there is, or the list of them
//   #prep/banks         the list; #prep/new a new bank, #prep/open one from a file
//   #prep/<bank>        its page, and under it: go[/<topic>, missed, new or kind-<progress.js KINDS>], list, mock[/<id>],
//                       exams, exam/<sitting>[/<id>] (pastexams.js),
//                       q/<question>, stats, answers, set, add[/<question>], topics, made, check,
//                       matpages.js's read/<document or part>, addmat[/<document>], propose/<question>[/why],
//                       cardpages.js's cards[/<what>], deckpages.js's deck and decks,
//                       progpages.js's progress, askprops.js's claude, mistakes.js's reports, freshpages.js's fresh[/ask or a set], and togetherpages.js's together, share, file, joined, mine, same, report/<question>
//
// A question is one of the bank's, or one that Claude wrote (`fresh`), which only practising and mocks also show: qAt, okOf,
// answerFor and footOf below take either.
//
// What the person did is in the store's `practice`, so it syncs with the tasks:
//   q:<bank>:<question>   bank.js `marked`, and { note }
//   b:<bank>              { exam: an exam's id, date, saved: { <sitting>: true }, recent, noAgain, unsure, past (pastexams.js), ask (askprops.js), check (mistakes.js), cards (cardpages.js),
//                         leave (togetherpages.js), fresh (freshpages.js) }
//                         saved: exams kept for later, out of practice until they're taken
//   m:<id>                a mock exam, or a past exam that was taken (mock.js)
//   l:<bank>:<day>        how the questions tried on a day went (progress.js)
//   c:<bank>:<term>       a flashcard, by the term's name (cards.js), or pic/<card> for a picture of an Anki deck (decks.js)
//   r:<bank>:<key>        a mistake that was reported in a term, an explanation or Claude's proposal (mistakes.js)
// When an answer shows is meta/prefs.prep: { show: "each", "some", "end" or "never", n, and what practset.js switches:
// explain (off at first), topic, timer (off at first), size: "s", "m" or "l", whys, proposed, slips }.
//
// An answer is only put on the page once the person answered, asked for it, or
// opened it in the answer sheet, and it always says where it's from.
(function () {
  const ALL = "claude~", ALSO = 3; // ALL: every question Claude wrote (freshpages.js). ALSO: exams named after the first, before "and 4 more"

  function startPractice({ i18n, motion, moves, place, store, sync, banks: raw, groups, shared, faces, shareBank, tasks, sure }) {
    const { t, tn } = i18n;
    const { $, esc, el, download } = window.TaskCenter.dom;
    const { bank: B, createMocks, createPastExams, createBankPages, createMaterialPages, createAskProposals, createMaking, createTogetherPages, createExplain, createPracticeSettings, createCardPages, createDeckPages, createMistakes, createFreshPages, createProgressPages, progress: P } = window.TaskCenter;
    const root = $("prep"), LOC = tasks.locale;
    const FROM = { official: t("Official key"), marked: t("Highlighted copy"), student: t("Student suggestion, not official") };

    // The banks as every page has them: without the questions the person left out of theirs (togetherpages.js, mine). `raw` has all.
    const chosen = new Map();
    function getBank(id) {
      const file = raw.get(id), { leave } = bankAbout(id), side = raw.shared(id), was = chosen.get(id);
      if (!file || !leave || !Object.keys(leave).length) return file;
      if (was && was.file === file && was.leave === leave && was.side === side) return was.out;
      const questions = Object.fromEntries(Object.entries(file.questions).filter(([k]) => together.isMine(id, k))), used = (qs) => new Set(Object.values(qs).flatMap((q) => [q.s, (q.maybe || {}).s])), all = used(file.questions), left = used(questions);
      const out = { ...file, questions, sittings: Object.fromEntries(Object.entries(file.sittings).filter(([s]) => left.has(s) || !all.has(s))) };
      chosen.set(id, { file, leave, side, out });
      return out;
    }
    const banks = { ...raw, get: getBank, list: () => raw.list().map((b) => ({ ...b, n: Object.keys(getBank(b.id).questions).length })) };

    // ---- What's kept ----
    const kept = () => store.all().practice || {};
    const did = (id) => (q) => kept()["q:" + id + ":" + q];
    const bankAbout = (id) => kept()["b:" + id] || {};
    const keepDoc = (key, doc) => store.doc("practice/" + key).set(doc);
    const unwrite = (key) => store.doc("practice/" + key).delete();
    const setAbout = (id, change) => keepDoc("b:" + id, { ...bankAbout(id), ...change });
    const showPrefs = () => ({ show: "each", n: 10, ...((store.all().meta || {}).prefs || {}).prep });
    async function trySave(f, ok) {
      try {
        await f();
        if (ok) tasks.toast(ok);
        return true;
      } catch (e) {
        window.Keel.errlog.note("practice", String(e));
        tasks.toast(t("That didn't save. Try again."));
        return false;
      }
    }

    // ---- A bank as the person set it ----
    const sitOn = (id, file, sid) => { const a = bankAbout(id); return !(a.saved || {})[sid] && !(a.recent && !B.isRecent(file, sid)) && !(a.noAgain && file.sittings[sid].made); };
    // An unsure question is left out until it's checked, unless the person wants those too. One in an exam saved for
    // later isn't asked about before that exam is taken, which would show it early.
    const isHeld = (id, q) => { const { saved = {} } = bankAbout(id); return !!saved[q.s] || !!(q.maybe && saved[q.maybe.s]); };
    const isUnsure = (id, q) => !!q.doubt && !isHeld(id, q);
    const isSure = (id, q) => !isUnsure(id, q) || !!bankAbout(id).unsure;
    // What there is to practise: without the exams saved for later and what was switched off.
    const openQs = (id) => { const file = banks.get(id); return B.listQuestions(file, (q) => sitOn(id, file, q.s) && !isHeld(id, q) && isSure(id, q)); };
    const topicName = (file, k) => (file.topics[k] || { name: t("No topic") }).name;
    const examOf = (id) => tasks.exams().find((e) => e.id === bankAbout(id).exam);
    const toExam = (x) => "#exam/" + encodeURIComponent(x.id);
    const examDay = (id) => {
      const a = bankAbout(id), x = examOf(id);
      return x ? x.next : a.date ? new Date(a.date + "T00:00") : null;
    };
    function daysTo(day) {
      const now = new Date(), n = Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
      return n < 0 ? "" : n === 0 ? t("Exam today") : tn(n, "Exam in {n} day", "Exam in {n} days");
    }

    const explain = createExplain({ root, motion, place, esc, el, start: (k, m) => cards.test(run.id, m, k), cover: (k) => cards.cover(k), acts: (k, m) => mat.termActs(run.id, m, k), act: (b) => DOES[b.dataset.prep](b.dataset.v, b), choose: (sel) => chooseDots(sel) });

    // ---- Pieces the pages share ----
    const bankLink = (id, rest, words, cls = "act") => `<a class="${cls}" href="#prep/${esc(id)}${rest}">${words}</a>`;
    const doButton = (does, words, { v = "", cls = "act", more = "" } = {}) => `<button type="button" class="${cls}" data-prep="${does}" data-v="${esc(v)}"${more}>${words}</button>`;
    const sliders = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></svg>';
    const go = '<svg class="ic arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>';
    const rowLink = (href, name, small) => `<a class="prow" href="${esc(href)}"><b dir="auto">${esc(name)}</b><small>${small}</small>${go}</a>`;
    const barLine = (a, b) => `<div class="xbar"><i data-w="${b ? Math.round((a / b) * 100) : 0}"></i></div>`;
    // Where the course teaches a term or an explanation (`src` in material.js): only the lecture, with the exact place in its title.
    const TAUGHT = { in: (w) => w, part: (w) => t("{w}, partly", { w }), later: () => t("Not taught yet"), none: () => t("Not in the course") };
    const srcTag = ({ src }) => (src ? `<div><span class="srctag${src.at && /^(in|part)$/.test(src.is) ? "" : " no"}"${src.at ? ` title="${esc(src.at)}"` : ""}><span>${TAUGHT[src.is](`<bdi>${esc((src.at || "").split(",")[0])}</bdi>`)}</span></span></div>` : "");
    // How far someone is, from bank.js countUnits: "4 of 6 tried, 1 missed", and a bar with what's right, then what's missed.
    const { triedOf } = P, sumOf = (n) => triedOf(n) + n.new;
    const triedLine = (n) => [t("{a} of {b} tried", { a: triedOf(n), b: sumOf(n) }), n.missed ? tn(n.missed, "{n} missed", "{n} missed") : ""].filter(Boolean).join(", ");
    const triedBar = (n) => `<div class="xbar tries">${[["yes", n.done], ["no", n.missed]].map(([c, x]) => (x ? `<i class="${c}" data-w="${Math.round((x / sumOf(n)) * 100)}"></i>` : "")).join("")}</div>`;
    const SORTS = () => ({ recent: t("Recent"), asked: t("Most asked"), topic: t("Topic"), old: t("Longest since practised") });
    // The three lines that sort a list by several things in turn, over a select (menu.js). `none`: what the order is called with
    // nothing pressed; without it one is always on.
    const sortButton = (attrs, sorts, picks, none) => `<div class="qsort"><select ${attrs} data-picks="${picks.join(" ")}" aria-label="${t("Sort by")}" title="${t("Sort by")}">${none ? `<option value="" hidden>${none}</option>` : ""}${options(Object.entries(sorts), picks[0])}</select><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" /></svg></div>`;
    // Three dots over a select (menu.js), with what can be done to the thing it's beside: [what it does, to what, its words, true to leave it out for now].
    const dots = (list) => `<span class="tdots"><select data-dots aria-label="${t("More")}" title="${t("More")}"><option value="" hidden selected></option>${list.map(([does, v, words, isOut]) => `<option value="${esc(does + "|" + v)}"${isOut ? " hidden" : ""}>${words}</option>`).join("")}</select><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></span>`;
    function chooseDots(sel) {
      if (sel.dataset.dots == null) return false;
      const [does, v] = sel.value.split("|");
      sel.value = "";
      if (does) DOES[does](v, sel);
      return true;
    }
    // The topics of a list, as checkboxes (menu.js, data-checks). `list`: [id, name] of each, "-" for what has none. `on`: the
    // checked ones, or null for all, so a topic that's added later shows too.
    const topicsOf = (file, qs) => [...B.inTurn(file).map((x) => [x.id, x.name]), ...(qs.some((q) => !q.topic) ? [["-", t("No topic")]] : [])];
    const topicWords = (names, all) => (names.length === all ? t("All topics") : !names.length ? t("No topics") : names.length === 1 ? names[0] : t("{n} of {m} topics", { n: names.length, m: all }));
    const topicSelect = (attrs, list, on) => { const its = list.filter(([k]) => !on || on.includes(k)); return `<select ${attrs} data-checks data-picks="${esc(its.map(([k]) => k).join(" "))}"><option value="" hidden selected>${esc(topicWords(its.map(([, name]) => name), list.length))}</option><option value="*">${t("All / None")}</option>${options(list)}</select>`; };
    // What was pressed in it, once its closed box says so too.
    function topicPicks(sel) {
      const all = [...sel.options].slice(2), its = all.filter((o) => sel.dataset.picks.split(" ").includes(o.value));
      sel.options[0].textContent = topicWords(its.map((o) => o.textContent), all.length);
      return its.length === all.length ? null : its.map((o) => o.value);
    }
    const hasTopic = (on, k) => !on || on.includes(k || "-");
    const options = (list, now) => list.map(([v, name]) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(name)}</option>`).join("");
    const heading = (words, small) => `<h2>${words}${small ? `<small>${small}</small>` : ""}</h2>`;
    const isHe = (s) => /[\u0590-\u05ff]/.test(s || "");
    const way = (q) => (isHe(q.t + (q.lead || "")) ? "rtl" : "ltr");
    // The letters an exam gives its options, in the question's own language.
    const letter = (q, n) => (way(q) === "rtl" ? "אבגדהוזחטי" : "ABCDEFGHIJ")[n] || String(n + 1);
    const sitLine = (file, q) => { const x = file.sittings[q.s], s = `<bdi>${esc(x.mixed ? t("Exam unknown") : x.name)}</bdi>`; return x.mixed || !q.n ? s : t("{s}, question {n}", { s, n: q.n }); };
    // Which exam a question came from, each a way to that exam's page. One that's saved for later isn't named here.
    function fromLine(id, q) {
      const file = banks.get(id), { saved = {} } = bankAbout(id), x = file.sittings[q.s], examLink = (s) => `<a class="xfrom" href="#prep/${esc(id)}/exam/${esc(s)}"><bdi>${esc(file.sittings[s].name)}</bdi></a>`;
      const from = !x.mixed ? (q.n ? t("From {e}, question {n}.", { e: examLink(q.s), n: q.n }) : t("From {e}.", { e: examLink(q.s) })) : q.maybe && !saved[q.maybe.s] ? t("Probably from {e}.", { e: examLink(q.maybe.s) }) : t("Exam unknown") + ".";
      const others = !q.g ? [] : [...new Set(B.listQuestions(file, (y) => y.g === q.g && y.s !== q.s && !saved[y.s] && !(q.maybe && q.maybe.s === y.s)).filter((y) => !y.loose).map((y) => y.s))], more = others.length - ALSO;
      if (!others.length) return from;
      const list = others.slice(0, more > 1 ? ALSO : others.length).map(examLink).join(", ");
      return from + " " + (more > 1 ? t("Also in {list} and {n} more.", { list, n: more }) : t("Also in {list}.", { list }));
    }

    // The question's words and pictures. `o` draws its options: (text, n) => html, and `words` its text.
    function questionHtml(q, o, words = esc) {
      return `<div class="ask" dir="${way(q)}">${q.lead ? `<p class="lead">${words(q.lead)}</p>` : ""}<p class="qt">${words(q.t)}</p>${(q.pic || []).map((name) => `<img class="qpic" data-pic="${esc(name)}" alt="${esc(t("Picture of the question"))}">`).join("")}${q.gap ? `<p class="hint" dir="auto">${t("Part of this question is missing in the source.")}</p>` : ""}<div class="opts">${q.o.map(o).join("")}</div></div>`;
    }
    const plainOption = (q, cls = () => "", words = esc) => (text, n) => `<div class="opt ${cls(n)}"><i>${esc(letter(q, n))}</i><bdi>${words(text)}</bdi></div>`;
    // Every answer the bank has for a question, each with its source.
    function givenHtml(q, answer) {
      const given = (answer || {}).given || [];
      if (!given.length) return `<p class="given none">${t("No answer was supplied for this question.")}</p>`;
      return given.map((g) => `<div class="given"><small>${FROM[g.from]}</small>${(g.pick || []).map((n) => `<p dir="${way(q)}"><i>${esc(letter(q, n))}</i> <bdi>${esc(q.o[n] || "")}</bdi></p>`).join("")}${g.text ? `<p dir="auto">${esc(g.text)}</p>` : ""}</div>`).join("");
    }
    // Another sitting asked the same and has an answer. Only the way there: nothing is copied from it.
    function elsewhere(id, q) {
      if ((q.has || []).length || !q.g) return "";
      const file = banks.get(id), other = B.listQuestions(file, (x) => x.g === q.g && (x.has || []).length && !(bankAbout(id).saved || {})[x.s])[0];
      return other ? `<p class="hint">${t("An earlier version of this question has an answer.")} ${bankLink(id, "/q/" + esc(other.id), t("See it"), "lk")}</p>` : "";
    }
    async function drawPictures(id) {
      for (const img of document.querySelectorAll("img[data-pic]:not([src])")) {
        const at = await banks.picture(id, img.dataset.pic);
        if (at) img.src = at;
        else img.replaceWith(el("p", "hint", t("The picture isn't on this device yet.")));
      }
    }

    // ---- Marking ----
    // Progress goes by the real questions only, so one that Claude wrote stays out of its record.
    async function markQ(id, q, right) {
      const key = "q:" + id + ":" + q;
      if (await trySave(() => keepDoc(key, B.marked(kept()[key], right, Date.now()))) && (!banks.get(id).questions[q] || (await trySave(() => prog.logMark(id, q, right))))) settleTasks();
    }

    // ---- Home and a bank's page ----
    const onlyBank = (list) => (list.length === 1 ? list[0].id : null);
    function banksPage() {
      const list = banks.list();
      if (!list.length) {
        return {
          title: t("Exam prep"), sub: t("Practise real questions from past exams"),
          html: `${faces.bankInvites()}<section class="pintro"><p>${t("A question bank holds the questions of past exams, sorted by topic, with the answers kept apart. You practise them, take past exams and mock exams, and see which questions come back every year.")}</p><p>${t("Make one from the PDF and Word files of your exams, type the questions in yourself, or open a bank file.")}</p>${making.claude.waitingRows()}<div class="eq">${`<a class="act go" href="#prep/new">${t("New bank")}</a><a class="act" href="#prep/open">${t("Open a bank file")}</a>`}</div></section>`,
        };
      }
      return {
        title: t("Exam prep"), sub: tn(list.length, "{n} question bank", "{n} question banks"),
        html: `${faces.bankInvites()}<section>${list.map((b) => { const n = B.countUnits(B.unitsOf(openQs(b.id)), did(b.id)), day = examDay(b.id); return `<a class="prow tall" href="#prep/${esc(b.id)}"><b dir="auto">${esc(b.name)}</b><small>${triedLine(n)}</small>${day && daysTo(day) ? `<span class="hint">${daysTo(day)}</span>` : ""}${triedBar(n)}</a>`; }).join("")}${making.claude.waitingRows()}</section><div class="eq"><a class="act" href="#prep/new">${t("New bank")}</a><a class="act" href="#prep/open">${t("Open a bank file")}</a></div>`,
      };
    }
    function statsHead(n) {
      return [[n.done, t("right")], [n.missed, t("missed", { _: "questions" })], [n.new, t("not tried")]];
    }
    async function bankPage(id) {
      const file = banks.get(id), qs = openQs(id), units = B.unitsOf(qs), n = B.countUnits(units, did(id)), now = Date.now();
      const back = units.filter((u) => B.isBack(u, did(id), now)).length, weak = B.weakTopics(units, did(id))[0], ofWeak = weak && B.countUnits(units.filter((u) => u.q.topic === weak.id), did(id)), day = examDay(id), itsExam = examOf(id), unsure = making.waiting(id), exams = B.examsOf(file);
      const sub = [day && daysTo(day), tn(Object.keys(file.questions).length, "{n} question", "{n} questions"), tn(exams.length, "{n} exam", "{n} exams")].filter(Boolean).join(", ");
      const next = [
        weak ? rowLink("#prep/" + id + "/go/" + weak.id, topicName(file, weak.id), [ofWeak.new ? tn(ofWeak.new, "{n} not tried", "{n} not tried") : "", ofWeak.missed ? tn(ofWeak.missed, "{n} missed", "{n} missed") : ""].filter(Boolean).join(", ")) : "",
        back ? rowLink("#prep/" + id + "/go/missed", t("Questions you missed"), tn(back, "{n} to repeat", "{n} to repeat")) : "",
        making.claude.noteRow(id),
        unsure ? rowLink("#prep/" + id + "/check", t("Check the questions"), tn(unsure, "{n} unsure", "{n} unsure")) : "",
      ].join("");
      const topics = B.inTurn(file).map((x) => {
        const its = units.filter((u) => u.q.topic === x.id), c = B.countUnits(its, did(id));
        return its.length ? `<a class="prow tall" href="#prep/${esc(id)}/go/${esc(x.id)}"><b dir="auto">${esc(x.name)}</b><small>${triedLine(c)}</small>${triedBar(c)}</a>` : "";
      }).join("");
      const mocked = mocks.of(id);
      return {
        title: file.info.bank.name, sub, stats: statsHead(n), up: banks.list().length > 1 ? ["#prep/banks", t("All banks")] : null,
        html: !Object.keys(file.questions).length
          ? `${faces.bankInvites()}${together.row(id)}<p class="empty">${t("No questions yet.")}</p>${making.claude.noteRow(id)}<div class="eq">${bankLink(id, "/addfiles", t("Add exam files"), "act go")}${bankLink(id, "/add", t("Add a question"))}${bankLink(id, "/set", t("Bank settings"))}${itsExam ? `<a class="act" href="${esc(toExam(itsExam))}">${t("Exam page")}</a>` : ""}</div>`
          : `${faces.bankInvites()}${together.row(id)}<div class="go3">${bankLink(id, "/go", t("Practise"), "act go")}${bankLink(id, "/exams", t("Past exams"))}${bankLink(id, "/mock", t("Mock exam"))}${bankLink(id, "/list", t("All questions"))}</div>
<div class="pcols"><div><section>${heading(t("Practise next"))}${(await cards.row(id)) + next || `<p class="empty">${units.length ? t("You got every question right. One you miss comes back here after a few days.") : t("Every exam is saved for later or switched off.")}</p>`}</section>
<section>${heading(t("More"))}${prog.row(id)}${itsExam ? rowLink(toExam(itsExam), itsExam.title, t("Exam page")) : ""}${rowLink("#prep/" + id + "/stats", t("Statistics"), t("Repeats and topics by year"))}${rowLink("#prep/" + id + "/answers", t("Answer sheet"), t("Every supplied answer"))}${fresh.row(id)}${await ask.row(id)}${await mistakes.row(id)}${mocked.length ? rowLink("#prep/" + id + "/mock", t("Your mock exams"), String(mocked.length)) : ""}${together.shareRow(id)}${together.mineRow(id)}${rowLink("#prep/" + id + "/set", t("Bank settings"), t("Exam, topics and files"))}${banks.list().length === 1 ? rowLink("#prep/banks", t("Your banks"), t("Add another")) : ""}</section>${await mat.rows(id)}</div>
<section>${heading(t("Topics"))}${topics || `<p class="empty">${t("No topics yet.")}</p>`}</section></div>`,
      };
    }

    // ---- One question, the bank's or Claude's ----
    const qAt = (id, k) => { const q = banks.get(id).questions[k]; return q ? { ...q, id: k } : fresh.one(id, k); };
    const okOf = (q, answers) => (q.fresh ? [q.pick] : B.rightOf(answers[q.id]));
    const answerFor = async (id, q, answers, o) => (q.fresh ? fresh.answerHtml(id, q, o) : (await mat.answerHtml(id, q, answers[q.id], o)) + elsewhere(id, q));
    const footOf = (id, q) => (q.fresh ? fresh.foot(id, q) : [fromLine(id, q), bankLink(id, "/q/" + esc(q.id), t("About this question"), "lk"), together.footLine(id, q.id)]).filter(Boolean).map((x) => `<span>${x}</span>`).join("");

    // ---- Practising ----
    // The run of questions going on: { id, what, qs: [ids], at, picks: { <question>: option }, wait: [answered, not shown yet], secs: { <question>: how long it took },
    // seen: { <question>: true }, page: "" or "answers", right, n }.
    let run = null;
    // "about-<term>" is the questions about a term of the course material.
    const termOf = (what) => (/^about-(d\d+-t\d+)$/.exec(what) || [])[1];
    const askedKind = (what) => (/^kind-(\w+)$/.exec(what) || [])[1];
    async function beginRun(id, what, again) {
      const term = termOf(what), kind = P.KINDS[askedKind(what)], added = what === "new" ? together.newOnes(id) : [], units = term ? await mat.askedAbout(id, term) : fresh.isFresh(what) ? fresh.unitsFor(id, what) : B.unitsOf(openQs(id)).filter((u) => !what || what === "missed" || (what === "new" ? u.all.some((q) => added.includes(q.id)) : kind ? kind(u) : u.q.topic === what)), now = Date.now();
      // The ones about a term are few and were just listed, so all of them come, with the ones to work on first.
      let queue = term ? [...new Set([...B.queueOf(units, did(id), now), ...units])] : again || what === "new" ? units : what === "missed" ? units.filter((u) => B.stateOf(u, did(id)) === "missed").sort((a, b) => B.isBack(b, did(id), now) - B.isBack(a, did(id), now)) : kind ? [...new Set([...B.queueOf(units, did(id), now), ...units.filter((u) => B.stateOf(u, did(id)) === "missed")])] : B.queueOf(units, did(id), now);
      const own = fresh.on(id) && !term && !kind && what !== "new" && !fresh.isFresh(what) ? fresh.unitsFor(id, ALL).filter((u) => !what || what === "missed" || u.q.topic === what) : [], tried = (u) => B.stateOf(u, did(id)) !== "new";
      if (own.length) {
        const turn = again ? own : what === "missed" ? own.filter((u) => B.stateOf(u, did(id)) === "missed") : B.queueOf(own, did(id), now), late = again ? () => false : tried;
        queue = [...queue.filter(late), ...turn.filter(late), ...fresh.spreadIn(queue.filter((u) => !late(u)), turn.filter((u) => !late(u)))];
      }
      run = { id, what, qs: queue.map((u) => u.q.id), at: 0, picks: {}, wait: [], secs: {}, seen: {}, page: "", right: 0, n: 0, all: units.length + own.length };
    }
    // `first`: the question that was pressed.
    async function practiseAbout(id, term, first) {
      const what = "about-" + term;
      await beginRun(id, what);
      if (first) run.qs = [first, ...run.qs.filter((q) => q !== first)];
      goTo("#prep/" + id + "/go/" + what);
    }
    const runQ = () => run.at < run.qs.length && qAt(run.id, run.qs[run.at]);
    // One that was removed while it was being practised.
    const leaveOut = (k) => { if (run && run.qs.includes(k)) { if (run.qs.indexOf(k) < run.at) run.at--; for (const f of ["qs", "wait"]) run[f] = run[f].filter((x) => x !== k); } };
    const showNow = () => showPrefs().show === "each";
    // Counts only while the question is in view and waits for an answer.
    let counting = 0;
    function runTimer(q) {
      clearInterval(counting);
      const mine = run, clock = $("qClock"), drawTimer = () => { clock.textContent = mocks.clockText((mine.secs[q] || 0) * 1000); };
      if (!clock) return;
      drawTimer();
      if (mine.picks[q] != null || mine.seen[q]) return;
      counting = setInterval(() => {
        if (!clock.isConnected) return clearInterval(counting);
        if (document.hidden || !clock.checkVisibility()) return;
        mine.secs[q] = (mine.secs[q] || 0) + 1;
        drawTimer();
      }, 1000);
    }
    async function goPage(id, what) {
      if (!run || run.id !== id || run.what !== what) await beginRun(id, what);
      // One that was reported since the round began isn't asked any more. An answered one stays, with its answer.
      run.qs = run.qs.filter((k, n) => n < run.at || run.seen[k] || !fresh.isAway(id, k));
      const file = banks.get(id), term = termOf(what), about = term && (await mat.aboutTerm(id, term)), name = what === "missed" ? t("Questions you missed") : what === "new" ? t("New questions") : askedKind(what) ? prog.kindName(askedKind(what)) : what ? topicName(file, what) : t("Practise");
      const base = { title: name, sub: file.info.bank.name, up: ["#prep/" + id, file.info.bank.name], ...about, ...(fresh.isFresh(what) ? fresh.runNames(id, what) : {}) };
      if (run.page === "answers") return { ...base, html: await waitingHtml() };
      const q = runQ();
      if (!q) {
        const done = run.n ? `<p class="big">${t("{a} right out of {b}", { a: run.right, b: run.n })}</p>` : "";
        return { ...base, html: `<section class="pend">${done}<p>${run.n ? t("That's all of them for now.") : run.all ? t("Nothing is left here for now.") : t("No questions here.")}</p><div class="eq">${about && about.up ? `<a class="act go" href="${esc(about.up[0])}">${t("Back to the summary")}</a>` : bankLink(id, "", t("Back to the bank"), "act go")}${run.all ? doButton("again", t("Go over them all again")) : ""}</div></section>` };
      }
      const pick = run.picks[q.id], seen = run.seen[q.id], { show, explain: explains, topic, timer, size = "m" } = showPrefs();
      const answers = seen && show !== "never" && (q.has || []).length ? await banks.answers(id) : null, ok = answers && okOf(q, answers), state = (did(id)(q.id) || {}).s;
      const cls = (n) => [pick === n ? "sel" : "", ok && ok.includes(n) ? "yes" : ok && pick === n ? "no" : ""].join(" ");
      const m = explains ? await banks.material(id) : null, words = m ? (s) => explain.words(s, m) : esc;
      // An option with a term in it can't be one button, since the term is another: its own lies under the term and over the rest.
      const optionButton = (text, n) => {
        const inner = `<i>${esc(letter(q, n))}</i><bdi>${words(text)}</bdi>`, button = (c, more, x) => `<button type="button" class="${c}" data-prep="pick" data-v="${n}" aria-pressed="${pick === n}"${seen && show !== "never" ? " disabled" : ""}${more}>${x}</button>`;
        return words(text) === esc(text) ? button("opt " + cls(n), "", inner) : `<div class="opt ${cls(n)}">${button("optb", ` aria-label="${esc(letter(q, n) + " " + text)}"`, "")}${inner}</div>`;
      };
      const cover = !q.o.length && !seen && (showNow() || show === "never") ? `<div class="eq">${doButton("open", show === "never" ? t("I answered it") : t("Show the answer"), { cls: "act go" })}</div>` : "";
      let end = "";
      if (seen) {
        const verdict = ok ? `<p class="verdict ${ok.includes(pick) ? "yes" : "no"}" role="status">${ok.includes(pick) ? t("Right") : t("Not this one")}</p>` : "";
        const said = show === "never" ? `<p class="hint">${t("Answers are only in the answer sheet. You can change that in Settings.")}</p>` : (ok ? verdict : "") + (await answerFor(id, q, answers || {}, { pick }));
        end = `<div class="after">${said}<div class="eq markit" role="group" aria-label="${t("How did it go?")}">${doButton("mark", t("Missed"), { v: "missed", more: ` aria-pressed="${state === "missed"}"` })}${doButton("mark", t("Right", { _: "mine" }), { v: "done", more: ` aria-pressed="${state === "done"}"` })}${doButton("next", t("Next"), { cls: "act go" })}</div>${q.fresh ? "" : prog.slipRow(id, q.id)}</div>`;
      } else {
        const waits = run.wait.length && show !== "never" ? doButton("answers", t("See {n} answers", { n: run.wait.length })) : "";
        end = `<div class="eq">${doButton("next", pick != null && !showNow() ? t("Next") : t("Skip"), { cls: pick != null ? "act go" : "act" })}${waits}</div>`;
      }
      const tops = (topic === false ? "" : `<span class="kind" dir="auto">${esc(topicName(file, q.topic))}</span>`) + (timer ? `<b id="qClock" role="timer" aria-label="${t("Time on this question")}"></b>` : "");
      return {
        ...base, ready: () => runTimer(q.id),
        html: `${run.at || seen || term || what === "missed" || what === "new" || askedKind(what) || q.fresh || fresh.isFresh(what) ? "" : await mat.readFirst(id, topicName(file, what))}<section class="qcard" data-size="${esc(size)}"><div class="qtop">${tops}<span class="qset"><small>${t("{a} of {b}", { a: run.at + 1, b: run.qs.length })}</small><button type="button" class="act" id="pracSet" data-prep="settings" aria-haspopup="dialog" aria-label="${t("Practice settings")}">${sliders}<span>${t("Practice settings")}</span></button></span></div>${questionHtml(q, optionButton, words)}${cover}${end}<p class="qfoot">${footOf(id, q)}</p></section>`,
      };
    }
    // The answers of what was answered since the last look, all at once.
    async function waitingHtml() {
      const { id } = run, answers = await banks.answers(id);
      return `<p class="hint">${t("Questions with an official answer or a highlighted copy are marked for you. Mark the others yourself.")}</p>${(await Promise.all(run.wait.map(async (k) => {
        const q = qAt(id, k), ok = okOf(q, answers), pick = run.picks[k], state = (did(id)(k) || {}).s;
        return `<section class="qcard">${questionHtml(q, plainOption(q, (n) => [pick === n ? "sel" : "", ok && ok.includes(n) ? "yes" : ok && pick === n ? "no" : ""].join(" ")))}${await answerFor(id, q, answers, { pick })}${q.fresh ? `<p class="qfoot">${footOf(id, q)}</p>` : ""}<div class="eq markit" role="group" aria-label="${t("How did it go?")}">${doButton("mark", t("Missed"), { v: "missed", more: ` data-qn="${esc(k)}" aria-pressed="${state === "missed"}"` })}${doButton("mark", t("Right", { _: "mine" }), { v: "done", more: ` data-qn="${esc(k)}" aria-pressed="${state === "done"}"` })}</div>${q.fresh ? "" : prog.slipRow(id, k)}</section>`;
      }))).join("")}<div class="eq">${doButton("goon", t("Go on"), { cls: "act go" })}</div>`;
    }
    async function autoMark(id, q) {
      const ok = okOf(qAt(id, q), await banks.answers(id));
      if (!ok || run.picks[q] == null) return;
      const right = ok.includes(run.picks[q]);
      run.n++;
      if (right) run.right++;
      await markQ(id, q, right);
    }
    async function openWaiting() {
      run.page = "answers";
      for (const q of run.wait) if (!run.seen[q]) { run.seen[q] = true; await autoMark(run.id, q); }
      drawPrep(1);
    }

    // ---- A question's own page ----
    let shown = null, bare = null; // the question whose answer was asked for, and the one that had nothing to cover when it was opened
    async function questionPage(id, k) {
      const file = banks.get(id), raw = file.questions[k];
      if (!raw) return { title: t("Question not found"), html: `<div class="eq">${bankLink(id, "", t("Back to the bank"))}</div>`, up: ["#prep/" + id, file.info.bank.name] };
      const q = { ...raw, id: k }, { saved = {} } = bankAbout(id), all = B.listQuestions(file, (x) => (q.g && x.g === q.g && (!saved[x.s] || saved[q.s])) || x === raw), mine = did(id)(k) || {}, state = B.stateOf({ all }, did(id)), never = showPrefs().show === "never", isSaved = saved[q.s];
      // A friend's proposal that comes while the question is open is covered as any other.
      if (bare === k && together.hasOthers(id, k)) shown = bare = null;
      const answer = shown === k && !never ? (await banks.answers(id))[k] : null;
      const hasKey = (q.has || []).length > 0;
      // With nothing to cover, it counts as shown, so what the person proposes from here is there when they're back.
      if (!hasKey && !never && !(await mat.hasProposal(id, k))) shown = bare = k;
      const near = (q.rel || []).filter((x) => file.questions[x] && !saved[file.questions[x].s]);
      const version = (x) => `<li class="${x.id === k ? "here" : ""}"><a href="#prep/${esc(id)}/q/${esc(x.id)}"><span>${sitLine(file, x)}</span><small>${[x.w ? t("Reworded") : "", (x.has || []).map((f) => FROM[f]).join(", ") || t("No answer supplied")].filter(Boolean).join(", ")}</small></a></li>`;
      return {
        title: q.n ? t("Question {n}", { n: q.n }) : t("Question"), sub: file.sittings[q.s].mixed ? t("Exam unknown") : file.sittings[q.s].name, up: ["#prep/" + id, file.info.bank.name],
        html: `<section class="qcard"><div class="qtop"><span class="kind" dir="auto">${esc(topicName(file, q.topic))}</span><small>${state === "done" ? t("Right", { _: "mine" }) : state === "missed" ? t("Missed") : t("Not tried")}</small></div>${questionHtml(q, plainOption(q))}${isUnsure(id, q) ? `<p class="hint">${t("This is one of the unsure questions.")} ${together.mayFix(id, k) ? bankLink(id, "/check", t("Check it"), "lk") : ""}</p>` : ""}${isSaved ? `<p class="hint">${t("This exam is saved for later.")}</p>` : never ? `<p class="hint">${t("Answers are only in the answer sheet. You can change that in Settings.")}</p>` : shown === k ? (await mat.answerHtml(id, q, answer)) + elsewhere(id, q) : `<div class="cover"><span>${hasKey ? t("The supplied answer is covered") : t("No answer was supplied, but one is proposed")}</span>${doButton("reveal", t("Show"), { v: k })}</div>`}
<p class="qfoot">${[fromLine(id, q), together.footLine(id, k)].filter(Boolean).map((x) => `<span>${x}</span>`).join("")}</p><label class="pnote"><span>${t("Your note")}</span><textarea id="pNote" rows="2" dir="auto" data-qn="${esc(k)}">${esc(mine.note || "")}</textarea></label></section>
<section>${heading(all.length > 1 ? tn(all.length, "Asked {n} time", "Asked {n} times") : t("Asked once"))}<ul class="vers">${all.map(version).join("")}</ul>${all.length > 1 ? `<div class="eq">${doButton("split", t("This isn't the same question"), { v: k })}</div>` : ""}${near.length ? `<h3>${t("Close to it")}</h3><ul class="vers">${near.map((x) => version({ ...file.questions[x], id: x })).join("")}</ul>` : ""}</section>
${q.was ? `<section><details><summary>${t("As it was before the fix")}</summary>${questionHtml({ ...q, ...q.was }, plainOption(q))}<div class="eq">${doButton("unfix", t("Bring the original back"), { v: k })}</div></details></section>` : ""}
<div class="eq">${B.isMisread(q) && !together.mayFix(id, k) ? "" : bankLink(id, "/add/" + esc(k), t("Fix the wording or topic"))}${bankLink(id, "/list", t("All questions"))}</div>`,
      };
    }

    // ---- With the exam and its tasks ----
    // A prep task from here says what it's for (prac: { bank, kind, topic, n, from }), and is ticked once that much was done since.
    const inKind = (id, k, kind) => B.unitsOf(openQs(id)).some((u) => u.all.some((q) => q.id === k) && P.KINDS[kind](u));
    const doneSince = (id, from, topic, kind) => Object.entries(kept()).filter(([k, d]) => k.startsWith("q:" + id + ":") && d.at && d.at > from && ((q) => q && (!topic || q.topic === topic))(banks.get(id).questions[k.slice(id.length + 3)]) && (!kind || inKind(id, k.slice(id.length + 3), kind))).length;
    function reached({ bank: id, kind, topic, n, from }) {
      if (!banks.get(id)) return false;
      if (kind === "mock" || kind === "exam") return (kind === "mock" ? mocks.of(id) : mocks.runsOf(id)).some((m) => m.ended && m.ended > from);
      if (kind === "missed") return doneSince(id, from) > 0 && !B.unitsOf(openQs(id)).some((u) => B.isBack(u, did(id), Date.now()));
      if (kind === "weak") return Object.entries(kept()).filter(([k, c]) => k.startsWith("c:" + id + ":") && c.at > from).length >= n;
      return (kind === "kinds" ? doneSince(id, from, "", topic) : doneSince(id, from, topic)) >= n;
    }
    // Whether the terms are learned takes reading the material, so it's only looked at when a task waits for it.
    async function settleTasks() {
      const learned = new Set(), ofCards = tasks.pracOf().filter((p) => p.kind === "cards");
      if (ofCards.length) await banks.ready;
      for (const { bank: id } of ofCards) if (banks.get(id) && (await cards.learned(id))) learned.add(id);
      tasks.tickPrep((p) => (p.kind === "cards" ? learned.has(p.bank) : reached(p)));
    }
    // What a bank offers for its exam: the weak topics, what was missed, a mock and a past exam, spread over the days that are left.
    // The terms come last, for three days before it: by then every card is on its last round.
    async function offers(id) {
      const file = banks.get(id), units = B.unitsOf(openQs(id)), from = new Date().toISOString(), day = examDay(id);
      const out = B.weakTopics(units, did(id)).slice(0, 6).map((w) => ({ title: t("Practise {topic}", { topic: topicName(file, w.id) }), prac: { bank: id, kind: "topic", topic: w.id, n: Math.min(w.left, 20), from } }));
      if (units.some((u) => B.stateOf(u, did(id)) === "missed")) out.push({ title: t("Go over the questions you missed"), prac: { bank: id, kind: "missed", from } });
      out.push({ title: t("Take a mock exam"), prac: { bank: id, kind: "mock", from } });
      if (past.toTake(id)) out.push({ title: t("Take a past exam"), prac: { bank: id, kind: "exam", from } });
      const spread = out.length;
      if ((await cards.hasCards(id)) && !(await cards.learned(id))) out.push({ title: t("Learn the terms"), prac: { bank: id, kind: "cards", from }, said: t("Ticked once you started them all and know 9 in 10") });
      const left = day ? Math.floor((day - Date.now()) / 864e5) - 1 : 0;
      return out.map((x, n) => ({ ...x, note: x.said || (x.prac.n ? tn(x.prac.n, "{n} question", "{n} questions") : ""), due: left > 0 ? new Date(Date.now() + Math.max(1, Math.round(n < spread ? ((n + 1) / spread) * left : left - 2)) * 864e5).toLocaleDateString("en-CA") : "" }));
    }
    // ---- On an exam's page, which tasks.js draws ----
    const banksFor = (examId) => banks.list().filter((b) => bankAbout(b.id).exam === examId);
    const countOf = (id) => { const n = B.countUnits(B.unitsOf(openQs(id)), did(id)); return { ...n, all: sumOf(n) }; };
    // The questions tried over all of an exam's banks, or null with none to do. `any`: also for banks with nothing in them.
    function progress(examId, any) {
      const its = banksFor(examId).map((b) => countOf(b.id)), all = its.reduce((n, c) => n + c.all, 0);
      return all || (any && its.length) ? { tried: its.reduce((n, c) => n + triedOf(c), 0), all } : null;
    }
    function forExam(examId) {
      const mine = banksFor(examId), to = encodeURIComponent(examId);
      if (!mine.length) {
        const free = banks.list().filter((b) => !examOf(b.id));
        return `<section class="card xbank xoffer"><h2>${t("No question bank for this exam yet")}</h2><p>${t("With one, you can practise, and take past exams and mock exams from here.")}</p><div class="eq">${free.map((b) => `<button type="button" class="act" data-xconnect="${esc(b.id)}">${t("Connect {b}", { b: `<bdi>${esc(b.name)}</bdi>` })}</button>`).join("")}<a class="act" href="#prep/new/${esc(to)}">${t("New bank")}</a><a class="act" href="#prep/open/${esc(to)}">${t("Open a bank file")}</a></div></section>`;
      }
      return mine.map((b) => {
        const n = countOf(b.id), open = bankLink(b.id, "", t("Open the bank"));
        return `<section class="card xbank"><h2 dir="auto">${mine.length > 1 ? esc(b.name) : t("Question bank")}</h2>${b.n ? `<p class="big">${n.all ? t("{a} of {b} questions tried", { a: triedOf(n), b: n.all }) : t("Every exam is saved for later or switched off.")}</p>${n.missed ? `<p>${tn(n.missed, "{n} missed", "{n} missed")}</p>` : ""}${n.all ? triedBar(n) : ""}<div class="eq">${bankLink(b.id, "/go", t("Practise"), "act go")}${bankLink(b.id, "/exams", t("Past exams"))}${bankLink(b.id, "/mock", t("Mock exam"))}${open}</div>` : `<p>${t("No questions yet.")}</p><div class="eq">${bankLink(b.id, "/add", t("Add a question"), "act go")}${open}</div>`}</section>`;
      }).join("");
    }
    // The prep tasks its banks suggest, without the ones that are already waiting among the tasks.
    let offered = [];
    async function offerForm(examId) {
      const mine = banksFor(examId), have = tasks.pracOf(examId), same = (a, b) => a.bank === b.bank && a.kind === b.kind && a.topic === b.topic;
      offered = (await Promise.all(mine.map(async (b) => (await offers(b.id)).map((x) => ({ ...x, from: mine.length > 1 ? b.name : "" }))))).flat().filter((x) => !have.some((p) => same(p, x.prac)));
      if (!offered.length) return `<p class="empty">${t("Everything it would suggest is already in your tasks.")}</p>`;
      return `<p class="hint">${t("Pick which to add to your tasks. Each ticks itself once you did it in Exam prep.")}</p><form id="offerForm">${offered.map((x, n) => `<label class="pref"><input type="checkbox" data-offer="${n}"><span><bdi>${esc(x.title)}</bdi><small>${[x.note, x.due ? t("by {d}", { d: new Date(x.due + "T00:00").toLocaleDateString(LOC, { day: "numeric", month: "short" }) }) : "", x.from && `<bdi>${esc(x.from)}</bdi>`].filter(Boolean).join(", ")}</small></span></label>`).join("")}<p class="eerr" id="offerErr" role="alert"></p><button type="submit" class="act go">${t("Add these tasks")}</button></form>`;
    }
    const drawProgress = (box, examId) => prog.drawOn(box, examId, banksFor(examId));
    const exam = $("exampage"), offerBox = $("exOffer"), suggest = $("exSuggest"), examHere = () => decodeURIComponent(location.hash.replace("#exam/", ""));
    async function showOffers(on) {
      suggest.setAttribute("aria-expanded", on);
      if (!on) return motion.dropOut(offerBox).then(() => { if (suggest.getAttribute("aria-expanded") === "false") offerBox.hidden = true; });
      offerBox.innerHTML = await offerForm(examHere());
      if (suggest.getAttribute("aria-expanded") === "false") return;
      offerBox.hidden = false;
      motion.dropIn(offerBox);
    }
    suggest.addEventListener("click", () => showOffers(suggest.getAttribute("aria-expanded") !== "true"));
    exam.addEventListener("click", (e) => {
      const b = e.target.closest("[data-xconnect]"), step = e.target.closest("#exProgress [data-prep]");
      if (step) DOES[step.dataset.prep](step.dataset.v, step);
      if (!b) return;
      const id = b.dataset.xconnect, was = bankAbout(id).exam || "";
      trySave(async () => { await setAbout(id, { exam: examHere() }); tasks.toast(t("Connected."), () => setAbout(id, { exam: was })); });
    });
    offerBox.addEventListener("submit", (e) => {
      e.preventDefault();
      const picked = [...e.target.querySelectorAll("[data-offer]:checked")].map((x) => offered[x.dataset.offer]);
      if (!picked.length) return ($("offerErr").textContent = t("Tick at least one first."));
      trySave(async () => {
        const undo = await tasks.addPrep(examHere(), picked);
        showOffers(false);
        tasks.toast(tn(picked.length, "{n} prep task added.", "{n} prep tasks added."), undo);
      });
    });
    const missedNow = () => banks.list().reduce((n, b) => n + B.unitsOf(openQs(b.id)).filter((u) => B.isBack(u, did(b.id), Date.now())).length, 0);

    // ---- Which page, and drawing it ----
    const slug = (s) => (s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "bank") + "-" + Date.now().toString(36).slice(-4);
    const upTo = (id) => ["#prep/" + id, banks.get(id).info.bank.name];
    // A bank that's started on an exam's page is connected to that exam.
    const examNamed = (examId) => examId && tasks.exams().find((x) => x.id === examId);
    const upFrom = (x) => (x ? [toExam(x), x.title] : ["#prep/banks", t("Your banks")]);
    const kit = { CARD: window.TaskCenter.decks.CARD, dots, topicsOf, topicSelect, topicPicks, hasTopic, drawPictures, SORTS, i18n, store, sync, t, tn, esc, el, $, download, sure, motion, moves, slug, upTo, upFrom, examNamed, isSure, isUnsure, root, LOC, banks, B, tasks, FROM, kept, did, bankAbout, setAbout, keepDoc, unwrite, trySave, openQs, sitOn, isHeld, topicName, examDay, examOf, toExam, bankLink, doButton, rowLink, arrow: go, barLine, srcTag, options, sortButton, heading, letter, way, sitLine, fromLine, questionHtml, plainOption, givenHtml, showPrefs, markQ, drawPrep, goTo, settleTasks, practiseAbout, daysTo, explain, setShow: (change) => setShow(change), pageHere: () => at, bankHere: () => at.split("/")[1], raw, groups, shared, faces, shareBank, statsHead, triedLine, triedBar, qAt, okOf, answerFor, footOf, leaveOut };
    const together = createTogetherPages(kit);
    kit.together = together;
    const cards = createCardPages(kit);
    kit.cards = cards;
    const mat = createMaterialPages(kit);
    kit.mat = mat;
    const mocks = createMocks(kit), making = createMaking(kit), pages = createBankPages({ ...kit, making }), ask = createAskProposals({ ...kit, making }), past = createPastExams({ ...kit, making, mocks });
    Object.assign(kit, { past, ask, mocks });
    const prog = createProgressPages(kit);
    kit.prog = prog;
    const mistakes = createMistakes({ ...kit, making });
    kit.mistakes = mistakes;
    const fresh = createFreshPages({ ...kit, making });
    kit.fresh = fresh;
    const decks = createDeckPages({ ...kit, making });
    kit.decks = decks;
    let at = "", token = 0, drawnAt = null, drawn = "", leftAt = {}; // leftAt: how far down the page was that a summary or a form was opened from
    function goTo(hash) {
      if (location.hash === hash) drawPrep();
      else location.hash = hash;
    }
    async function pageAt(hash) {
      const [, id, part, more, last] = hash.slice(1).split("/").map(decodeURIComponent), only = onlyBank(banks.list());
      if (id === "new" || id === "open") return (making.pages[id] || pages[id])(part);
      if (id === "banks" || (!id && (!only || making.claude.waitingRows()))) return banksPage();
      const it = id || only;
      if (!banks.get(it)) return together.onItsWay(it) || making.claude.outside(it) || { title: t("Bank not found"), html: `<div class="eq"><a class="act go" href="#prep/banks">${t("Your banks")}</a></div>` };
      if (part === "go") return goPage(it, more || "");
      if (part === "q") return questionPage(it, more);
      if (part === "mock") return more ? mocks.page(it, more) : mocks.start(it);
      const draw = pages[part] || together.pages[part] || past.pages[part] || decks.pages[part] || mat.pages[part] || cards.pages[part] || ask.pages[part] || fresh.pages[part] || mistakes.pages[part] || prog.pages[part] || making.pages[part];
      return draw ? draw(it, more, last) : bankPage(it);
    }
    // `turn`: which way the page slides in, for a next question.
    async function drawPrep(turn, synced) {
      if (!root || root.hidden) return;
      const mine = ++token, isAside = (hash) => /\/(read|propose)\//.test(hash || "");
      if (at !== drawnAt) { mat.left(at); cards.left(at); decks.left(at); }
      const page = await banks.ready.then(() => pageAt(at || "#prep")), body = await mat.beside(page.html);
      if (mine !== token || root.hidden) return;
      // A sync that changes nothing here leaves the page alone, so a button isn't swapped under a finger.
      const now = JSON.stringify([at, page.title, page.sub, page.stats, page.up, body]), same = now === drawn;
      drawn = now;
      if (synced && same) return;
      if (isAside(at) && !isAside(drawnAt)) leftAt = { hash: drawnAt, y: window.scrollY };
      const typing = document.activeElement && root.contains(document.activeElement) && document.activeElement.id;
      // In <bdi>, so an English name keeps its order and still starts where Hebrew does.
      for (const [place, words] of [["headline", page.title], ["sub", page.sub]]) {
        $(place).dir = "";
        $(place).innerHTML = words ? `<bdi>${esc(words)}</bdi>` : "";
      }
      $("stats").innerHTML = (page.stats || []).map(([n, words]) => `<div class="stat"><b>${n}</b><span>${words}</span></div>`).join("");
      explain.shut();
      root.innerHTML = (page.up ? `<a class="pback" href="${esc(page.up[0])}"><span aria-hidden="true" class="arr">←</span> <bdi>${esc(page.up[1])}</bdi></a>` : "") + body;
      mat.settle();
      for (const i of root.querySelectorAll("[data-w]")) i.style.width = i.dataset.w + "%";
      drawPictures((at.split("/")[1] && banks.get(at.split("/")[1]) ? at.split("/")[1] : onlyBank(banks.list())) || "");
      if (page.ready) page.ready();
      if (typing && $(typing)) $(typing).focus({ preventScroll: true });
      if (at !== drawnAt) { if (drawnAt !== null) window.scrollTo(0, at === leftAt.hash ? leftAt.y : 0); drawnAt = at; if (!isAside(at) && !at.endsWith("/q/" + shown)) shown = null; }
      else if (turn) { root.scrollIntoView({ block: "start" }); motion.pageIn(root, true, turn); }
    }

    // ---- What the buttons do ----
    const DOES = {
      pick: async (v) => {
        const q = run.qs[run.at], first = !run.seen[q] && (run.picks[q] == null || run.wait.includes(q));
        run.picks[q] = Number(v);
        const { show, n } = showPrefs();
        if (show === "never" || show === "each") run.seen[q] = true;
        else if (!run.wait.includes(q)) run.wait.push(q);
        if (show === "each" && first) {
          run.wait = run.wait.filter((x) => x !== q); // from before the setting was changed
          await autoMark(run.id, q);
        }
        if (show === "some" && run.wait.length >= n) return openWaiting();
        drawPrep();
      },
      open: () => { run.seen[run.qs[run.at]] = true; drawPrep(); },
      mark: async (v, b) => {
        const q = b.dataset.qn || run.qs[run.at], key = "q:" + run.id + ":" + q, now = kept()[key] || {};
        if (now.s === v) return;
        await markQ(run.id, q, v === "done");
        // Pressed to correct it, so one right answer is enough.
        if (v === "done" && kept()[key].s !== "done") await keepDoc(key, { ...(now.note ? { note: now.note } : {}), s: "done", at: new Date().toISOString() });
        drawPrep();
      },
      next: () => {
        run.at++;
        if (run.at >= run.qs.length && run.wait.length && showPrefs().show !== "never") return openWaiting();
        drawPrep(1);
      },
      answers: openWaiting,
      goon: () => { run.wait = []; run.page = ""; if (run.picks[run.qs[run.at]] != null) run.at++; drawPrep(1); },
      again: async () => { await beginRun(run.id, run.what, true); drawPrep(1); },
      explain: (v, b) => explain.press(b),
      settings: async () => { const { terms } = await banks.material(run.id); explain.shut(); live.open(!Object.values(terms).some((x) => x.off !== "gone")); },
      reveal: (v) => { shown = v; bare = null; drawPrep(); },
      split: (v) => {
        const id = at.split("/")[1], was = banks.get(id).questions[v];
        trySave(async () => {
          await banks.edit(id, (f) => { const q = f.questions[v]; q.apart = q.g; delete q.g; delete q.w; });
          tasks.toast(t("It's counted on its own now."), () => banks.edit(id, (f) => { f.questions[v] = was; }));
        });
      },
      unfix: (v) => trySave(() => banks.edit(at.split("/")[1], (f) => { const q = f.questions[v]; q.t = q.was.t; q.o = q.was.o; delete q.was; }), t("The original is back.")),
      ...mocks.does, ...pages.does, ...mat.does, ...cards.does, ...decks.does, ...ask.does, ...mistakes.does, ...fresh.does, ...prog.does, ...making.does, ...together.does,
    };
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-prep]");
      if (b && DOES[b.dataset.prep]) DOES[b.dataset.prep](b.dataset.v, b);
    });
    root.addEventListener("change", (e) => {
      if (chooseDots(e.target)) return;
      if (e.target.id === "pNote") {
        const key = "q:" + at.split("/")[1] + ":" + e.target.dataset.qn, { note, ...rest } = kept()[key] || {}, now = e.target.value.trim();
        if (now === (note || "")) return;
        trySave(() => (now || rest.s ? keepDoc(key, now ? { ...rest, note: now } : rest) : unwrite(key)));
      } else if (!mocks.changed(e.target) && !fresh.changed(e.target) && !past.changed(e.target) && !making.changed(e.target) && !mat.changed(e.target) && !cards.changed(e.target) && !decks.changed(e.target) && !together.changed(e.target)) pages.changed(e.target);
    });
    root.addEventListener("input", (e) => { pages.typed(e.target); mat.typed(e.target); decks.typed(e.target); });
    root.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.id === "mockForm") mocks.begin(e.target, (e.submitter || {}).value); else if (!past.sent(e.target, (e.submitter || {}).value) && !fresh.sent(e.target, (e.submitter || {}).value) && !together.sent(e.target, (e.submitter || {}).value) && !making.sent(e.target) && !mat.sent(e.target)) pages.sent(e.target); });

    // ---- Its part of Settings ----
    const byBox = $("prepBy"), hereSw = $("termHere"), sumSw = $("termSummary"), markSw = $("termMarks"), askSw = $("cardAsk"), fourSw = $("cardFour"), bothSw = $("cardBoth"), lineSw = $("cardToday"), deckSw = $("deckClaude"), lookSel = $("prepTogether");
    const setShow = (change) => { const all = (store.all().meta || {}).prefs || {}; return trySave(() => store.doc("meta/prefs").set({ ...all, prep: { ...showPrefs(), ...change } })); };
    const live = createPracticeSettings({ motion, place, showPrefs, setShow });
    function drawPrefs() {
      live.draw();
      hereSw.checked = showPrefs().terms !== "summary";
      sumSw.checked = showPrefs().terms !== "here";
      markSw.checked = showPrefs().marks !== false;
      lookSel.value = showPrefs().together || "row";
      askSw.checked = showPrefs().ask !== false;
      fourSw.checked = !showPrefs().two;
      bothSw.checked = showPrefs().both !== false;
      lineSw.checked = showPrefs().cardLine !== false;
      deckSw.checked = showPrefs().decks === "claude";
      for (const x of byBox.querySelectorAll("input")) x.checked = x.value === making.claude.way();
    }
    // A term has to do something, so turning off the one that's left turns the other on.
    hereSw.addEventListener("change", () => setShow({ terms: !hereSw.checked ? "summary" : sumSw.checked ? "both" : "here" }));
    sumSw.addEventListener("change", () => setShow({ terms: !sumSw.checked ? "here" : hereSw.checked ? "both" : "summary" }));
    lookSel.addEventListener("change", () => setShow({ together: lookSel.value }));
    markSw.addEventListener("change", () => setShow({ marks: markSw.checked }));
    askSw.addEventListener("change", () => setShow({ ask: askSw.checked }));
    fourSw.addEventListener("change", () => setShow({ two: !fourSw.checked }));
    bothSw.addEventListener("change", () => setShow({ both: bothSw.checked }));
    lineSw.addEventListener("change", () => setShow({ cardLine: lineSw.checked }));
    deckSw.addEventListener("change", () => setShow({ decks: deckSw.checked ? "claude" : "name" }));
    byBox.addEventListener("change", (e) => { if (window.TaskCenter.BANK_WAYS.includes(e.target.value)) setShow({ by: e.target.value }); });
    store.doc("meta/prefs").onSnapshot(() => { drawPrefs(); drawAgain(); });
    // Drawn again because something synced, not because of a press. A page with a form waits for the person: what's
    // typed there would be lost, and a file being chosen would come back to a box that's gone.
    const drawAgain = () => { const [, id, page, more] = at.split("/"); if (!["new", "open"].includes(id) && !(["add", "addfiles", "topics", "chat", "addmat", "propose", "share", "file", "report", "deck"].includes(page) && banks.get(id)) && !(page === "mock" && !more && $("mockForm")) && !$("dkDef") && !$("dkFind") && !$("freshForm") && !($("freshPaste") || {}).value) drawPrep(0, true); };
    // An answer pressed here draws its own page; what another device did shows on the pages that only count.
    store.collection("practice").onSnapshot(() => { if (!/\/(go|mock|q|set|add|terms)\b|\/(exam\/[^/]+|cards|decks)\/./.test(at)) drawAgain(); });
    banks.onChange(() => { if (!making.isStill()) drawAgain(); });
    shared.onChange(drawAgain);

    tasks.setPrep({ show: (hash) => { at = hash === "#prep" ? "" : hash; drawPrep(); }, count: missedNow, forExam, progress, drawProgress, sameForm: past.sameForm, pastLink: past.pastLink });

    // ---- Its line on Today, and the tasks that tick themselves ----
    let lineWait = 0;
    const lineSoon = () => {
      clearTimeout(lineWait);
      lineWait = setTimeout(async () => { await banks.ready; $("cardLine").innerHTML = await cards.todayLine(); tasks.todayBars(); settleTasks(); }, 200);
    };
    store.collection("practice").onSnapshot(lineSoon);
    store.doc("meta/prefs").onSnapshot(lineSoon);
    banks.onChange(lineSoon);
    // Left open overnight, it's another day's cards.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) lineSoon(); });
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startPractice = startPractice;
})();
