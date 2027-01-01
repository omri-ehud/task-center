// What a question bank is and what can be worked out from one, with nothing
// drawn or saved: on window.TaskCenter.bank (and module.exports in Node).
//
// A bank is two files, so an answer is never in the same place as its question:
//
//   questions { info: { bank: { name, format, recent } }, sittings: { <id>: {...} }, topics: { <id>: { name, n } }, questions: { <id>: {...} } }
//   answers   { answers: { <question>: { given: [{ from, pick: [option, from 0], text }] } } }
//
//   a sitting   { name, year, n, made, mixed }    n: its place in time, none when the year isn't known. made: "again" for one
//               people wrote down from memory. mixed: no exam at all, but the place of the questions whose exam nobody knows
//   a question  { s: sitting, n: its number there, t: text, o: [options], topic, lead: text shared with its neighbours,
//               pic: [names], g: its repeat group, w: "reworded" beside the others of the group, rel: [questions close to it],
//               neg, clin: asks what isn't so, tells of a patient, gap: part of it is missing in the source,
//               has: which kinds of answer the other file holds, note, was: { t, o } from before a fix,
//               apart: the group a person took it out of, doubt: why it needs a look, until a person checked it,
//               maybe: { s, why }, only in a mixed sitting: the exam it's probably from, until a person says }
//
// `from` is "official" (the course's key), "marked" (a copy with the answers highlighted) or "student" (a guess). Only the
// first two count towards a score.
//
// What the person did is in the store's `practice`, apart from both: q:<bank>:<question> is
// { s: "done" or "missed", at, due: when a missed one comes back, r: right answers since, note,
// slip: why it was missed, if the person said (progress.js) }.
(function () {
  const FORMAT = 1, DAY = 864e5, BACK = [2, 4]; // days until a missed question returns, and again after one right answer
  const FROM = ["official", "marked", "student"], COUNTS = ["official", "marked"];
  const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

  // ---- Checking a file ----
  const FIELDS = {
    sittings: ["name", "year", "n", "made", "mixed"],
    topics: ["name", "n"],
    questions: ["s", "n", "t", "o", "topic", "lead", "pic", "g", "w", "rel", "neg", "clin", "gap", "has", "note", "was", "apart", "doubt", "maybe"],
  };
  const tells = (s) => /תשובה נכונה|התשובה הנכונה היא|correct answer:|the answer is/i.test(s || "");
  // Why a question read from a file may be wrong, for its `doubt`: too few options, none, two marked, an answer nobody could
  // place, something out of order, a picture that isn't here, words that differ from the file's own.
  const MISREAD = ["few", "none", "two", "key", "odd", "picture", "words"];
  // Read right, but the exam file itself is unclear: it marks several options, gives two answers, or its words don't fit.
  const DOUBTS = [...MISREAD, "marks", "clash", "fit"];
  // Why an exam is only probable: the same question is in it, or the file the question is from suggests it.
  const MAYBES = ["same", "file"];
  const isMisread = (q) => (q.doubt || []).some((d) => MISREAD.includes(d));
  // What's wrong with a questions file, as a list of lines; empty when it's fine. A field it doesn't know is refused, so an
  // answer can't come in under another name.
  function checkQuestions(file) {
    const bad = [];
    if (!isObject(file) || !isObject(file.info) || !isObject(file.info.bank) || !isObject(file.questions) || !isObject(file.sittings) || !isObject(file.topics)) return ["not a questions file"];
    if (typeof file.info.bank.name !== "string" || !file.info.bank.name.trim()) bad.push("the bank has no name");
    if (file.info.bank.format > FORMAT) bad.push("made by a newer version");
    for (const [part, fields] of Object.entries(FIELDS)) {
      for (const [id, d] of Object.entries(file[part])) {
        if (!isObject(d)) { bad.push(id + " isn't a record"); continue; }
        for (const k of Object.keys(d)) if (!fields.includes(k)) bad.push(id + " has " + k);
      }
    }
    for (const [id, q] of Object.entries(file.questions)) {
      if (!isObject(q)) continue;
      if (typeof q.t !== "string" || !q.t.trim()) bad.push(id + " has no text");
      if (!Array.isArray(q.o) || q.o.some((o) => typeof o !== "string")) bad.push(id + " has no list of options");
      if (!file.sittings[q.s]) bad.push(id + " is from no sitting");
      if (q.topic && !file.topics[q.topic]) bad.push(id + " has an unknown topic");
      if (q.doubt && (!Array.isArray(q.doubt) || !q.doubt.length || q.doubt.some((d) => !DOUBTS.includes(d)))) bad.push(id + " has an unknown doubt");
      if (q.maybe && !(isObject(q.maybe) && MAYBES.includes(q.maybe.why) && file.sittings[q.maybe.s] && !file.sittings[q.maybe.s].mixed && (file.sittings[q.s] || {}).mixed)) bad.push(id + " has an exam it can't be from");
      if (q.has && (!Array.isArray(q.has) || q.has.some((f) => !FROM.includes(f)))) bad.push(id + " has an unknown kind of answer");
      if ([q.t, q.lead, q.note, ...(Array.isArray(q.o) ? q.o : [])].some(tells)) bad.push(id + " tells its answer");
    }
    return bad;
  }
  function checkAnswers(file, questions) {
    if (!isObject(file) || !isObject(file.answers)) return ["not an answers file"];
    const bad = [];
    for (const [id, a] of Object.entries(file.answers)) {
      const q = questions.questions[id];
      if (!q) bad.push(id + " isn't in the bank");
      else if (!isObject(a) || !Array.isArray(a.given) || !a.given.length) bad.push(id + " has an empty answer");
      else for (const g of a.given) {
        if (!FROM.includes(g.from)) bad.push(id + " doesn't say where its answer is from");
        if ((g.pick || []).some((n) => !(n >= 0 && n < q.o.length))) bad.push(id + " picks an option it doesn't have");
      }
    }
    return bad;
  }
  // The answers that still hold once a question's options were fixed. A key names a letter, so it keeps its place; a marked
  // option is the one with the same words. What fits no option is left out, never moved to another.
  function refit(given, was, now) {
    const refitted = (g, n) => (g.from !== "official" && was[n] != null && was.length !== now.length ? now.indexOf(was[n]) : n);
    return given.map((g) => (g.pick ? { ...g, pick: g.pick.map((n) => refitted(g, n)) } : g)).filter((g) => !g.pick || g.pick.every((n) => n >= 0 && n < now.length));
  }
  // Which kinds of answer a question has, for its `has`.
  const sourcesOf = (answer) => FROM.filter((f) => ((answer || {}).given || []).some((g) => g.from === f));

  // ---- Reading a bank ----
  // Newest sitting first and in its order there; the ones with no year come last. `loose`: nobody knows which exam it's from.
  function listQuestions(file, pick = () => true) {
    const sitTurn = (q) => (file.sittings[q.s] || {}).n || 0;
    return Object.entries(file.questions).filter(([, q]) => pick(q)).map(([id, q]) => ({ ...q, id, ...((file.sittings[q.s] || {}).mixed ? { loose: true } : {}) })).sort((a, b) => sitTurn(b) - sitTurn(a) || !!a.loose - !!b.loose || a.s.localeCompare(b.s) || (a.n || Infinity) - (b.n || Infinity) || 0);
  }
  // The real exams of a bank, newest first, and the numbers one lacks between its first question and its last.
  const examsOf = (file) => Object.entries(file.sittings).filter(([, s]) => !s.mixed).map(([id, s]) => ({ ...s, id })).sort((a, b) => (b.n || 0) - (a.n || 0));
  function gapsIn(file, s) {
    const ns = new Set(Object.values(file.questions).filter((q) => q.s === s).map((q) => q.n)), out = [];
    for (let n = 1; n < Math.max(0, ...ns); n++) if (!ns.has(n)) out.push(n);
    return out;
  }
  // Puts a question whose exam wasn't known in that exam. Its number stays only if nothing there has it.
  function placeIn(file, id, s) {
    const q = file.questions[id];
    if (Object.values(file.questions).some((x) => x !== q && x.s === s && x.n === q.n)) q.n = 0;
    q.s = s;
    delete q.maybe;
  }
  // Guesses for the questions with no exam, among `ids`: one that's also in a known exam is probably from there. Never settled here.
  function guessExams(file, ids) {
    const known = listQuestions(file, (q) => q.g && !file.sittings[q.s].mixed);
    for (const id of ids) {
      const q = file.questions[id], there = file.sittings[q.s].mixed && q.g && !q.maybe && known.find((x) => x.g === q.g);
      if (there) q.maybe = { s: there.s, why: "same" };
    }
  }
  const isRecent = (file, sid) => ((file.sittings[sid] || {}).year || "") >= (file.info.bank.recent || "");
  // Questions that repeat are one thing to learn: { id, all: [newest first], q: the newest, times: in how many sittings }.
  function unitsOf(list) {
    const by = new Map();
    for (const q of list) {
      const k = q.g ? "g:" + q.g : q.id;
      if (by.has(k)) by.get(k).push(q);
      else by.set(k, [q]);
    }
    return [...by.values()].map((all) => ({ id: all[0].id, all, q: all[0], times: new Set(all.filter((q) => !q.loose).map((q) => q.s)).size || 1 }));
  }
  const inTurn = (file) => Object.entries(file.topics).map(([id, x]) => ({ ...x, id })).sort((a, b) => a.n - b.n);

  // ---- What the person knows ----
  // `did` gives what's kept for a question. A repeat counts by the version tried last.
  const lastOf = (unit, did) => unit.all.map((q) => did(q.id)).filter((d) => d && d.s).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  const stateOf = (unit, did) => (lastOf(unit, did) || {}).s || "new";
  const isBack = (unit, did, now) => { const d = lastOf(unit, did); return !!d && d.s === "missed" && Date.parse(d.due) <= now; };
  function marked(was, right, now) {
    const { note, slip } = was || {}, at = new Date(now).toISOString(), keep = note ? { note } : {};
    const backAt = (n) => new Date(now + BACK[n] * DAY).toISOString();
    if (!right) return { ...keep, s: "missed", at, due: backAt(0), r: 0 };
    if (was && was.s === "missed" && !was.r) return { ...keep, s: "missed", at, due: backAt(1), r: 1, ...(slip ? { slip } : {}) };
    return { ...keep, s: "done", at };
  }
  function countUnits(units, did) {
    const n = { done: 0, missed: 0, new: 0 };
    for (const u of units) n[stateOf(u, did)]++;
    return n;
  }
  // The topics to work on, weakest first: the bigger the share that's missed or not tried, the weaker. What's missed weighs double.
  function weakTopics(units, did) {
    const by = {};
    for (const u of units) if (u.q.topic) (by[u.q.topic] = by[u.q.topic] || []).push(u);
    return Object.entries(by).map(([id, its]) => {
      const n = countUnits(its, did);
      return { id, left: n.new + n.missed, weak: (n.new + 2 * n.missed) / its.length };
    }).filter((x) => x.left).sort((a, b) => b.weak - a.weak || b.left - a.left);
  }
  // The rows of a list, sorted by each of `how` in turn: `recent` sittings first, the most `asked`, by `topic`, or `old`: never
  // practised, then the day longest ago. Rows alike in all of it: one question's times together under `asked`, then by `turn`.
  function sortUnits(rows, how, { file, did, asked, turn }) {
    const topics = new Map(inTurn(file).map((x, n) => [x.id, n])), sittings = new Map();
    for (const u of rows) sittings.set(u.q.s, Math.min(turn.get(u.q.id), sittings.get(u.q.s) ?? Infinity));
    const by = {
      recent: (u) => sittings.get(u.q.s),
      asked: (u) => -asked(u),
      topic: (u) => topics.get(u.q.topic) ?? topics.size,
      old: (u) => Date.parse(((lastOf(u, did) || {}).at || "").slice(0, 10)) || 0,
    };
    const keys = [...how.map((x) => by[x]), ...(how.includes("asked") ? [(u) => turn.get(u.id)] : []), (u) => turn.get(u.q.id)];
    return rows.map((u) => ({ u, at: keys.map((k) => k(u)) })).sort((a, b) => a.at.reduce((d, x, n) => d || x - b.at[n], 0)).map((x) => x.u);
  }
  // What to practise, in order: the missed ones whose day came, then what wasn't tried, most repeated first.
  function queueOf(units, did, now) {
    const back = units.filter((u) => isBack(u, did, now)), fresh = units.filter((u) => stateOf(u, did) === "new");
    return [...back, ...fresh.sort((a, b) => b.times - a.times)];
  }

  // ---- Mock exams ----
  function shuffled(list, rand) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  // `n` questions with the topics in the proportions `like` has them in, one from each repeat group, in the topics' order.
  function mockOf(units, like, n, rand = Math.random) {
    const pool = {}, share = {};
    for (const u of shuffled(units, rand)) (pool[u.q.topic || ""] = pool[u.q.topic || ""] || []).push(u);
    for (const q of like) share[q.topic || ""] = (share[q.topic || ""] || 0) + 1;
    const want = Object.keys(pool).map((k) => ({ k, exact: ((share[k] || 0) / Math.max(1, like.length)) * n }));
    const out = [];
    for (const w of want) {
      w.got = Math.min(Math.floor(w.exact), pool[w.k].length);
      out.push(...pool[w.k].splice(0, w.got));
    }
    // What rounding left over goes to the topics it took the most from, and then to any with questions left.
    want.sort((a, b) => b.exact - b.got - (a.exact - a.got));
    for (const all of [false, true]) {
      for (let more = true; more && out.length < n; ) {
        more = false;
        for (const w of want) if (out.length < n && pool[w.k].length && (all || w.exact > 0)) { out.push(pool[w.k].shift()); more = true; }
      }
    }
    return out.map((u) => u.q.id);
  }
  // The options that count as right, or null when nothing official says.
  function rightOf(answer) {
    const g = ((answer || {}).given || []).filter((x) => COUNTS.includes(x.from) && x.pick && x.pick.length).sort((a, b) => COUNTS.indexOf(a.from) - COUNTS.indexOf(b.from))[0];
    return g ? g.pick : null;
  }
  // Whether Claude's proposal picks none of the options that were supplied: the official ones, or without any, the students'.
  function disagrees(proposal, answer) {
    const pick = (proposal || {}).pick || [], given = rightOf(answer) || ((answer || {}).given || []).flatMap((x) => x.pick || []);
    return !!pick.length && !!given.length && !given.some((n) => pick.includes(n));
  }
  // picks: { <question>: option }. `open` have nothing official to check against, so they're outside the score.
  function scoreOf(qs, picks, answers) {
    const out = { right: [], wrong: [], open: [] };
    for (const id of qs) {
      const ok = rightOf(answers[id]);
      out[!ok ? "open" : ok.includes(picks[id]) ? "right" : "wrong"].push(id);
    }
    return out;
  }

  // ---- Statistics ----
  function statsOf(file, list) {
    const units = unitsOf(list), sits = Object.entries(file.sittings).map(([id, s]) => ({ ...s, id, qs: list.filter((q) => q.s === id) })).filter((s) => s.qs.length);
    const dated = sits.filter((s) => s.n).sort((a, b) => a.n - b.n), topics = inTurn(file);
    const firstAsked = (u) => Math.min(...u.all.map((q) => file.sittings[q.s].n || Infinity));
    const seen = dated.map((s) => ({ ...s, again: s.qs.filter((q) => q.g && firstAsked(units.find((u) => u.all.some((x) => x.id === q.id))) < s.n) }));
    // A topic's share of the questions, in the older half of the sittings and in the newer half.
    const half = Math.floor(dated.length / 2), share = (part, id) => {
      const qs = part.flatMap((s) => s.qs);
      return qs.length ? qs.filter((q) => q.topic === id).length / qs.length : 0;
    };
    return {
      units, seen,
      repeats: units.filter((u) => u.times > 1).sort((a, b) => b.times - a.times || b.all.length - a.all.length),
      topics: topics.map((x) => {
        const qs = list.filter((q) => q.topic === x.id);
        return { ...x, qs, units: units.filter((u) => u.q.topic === x.id).length, by: sits.map((s) => ({ id: s.id, n: s.qs.filter((q) => q.topic === x.id).length })), was: share(dated.slice(0, half), x.id), is: share(dated.slice(half), x.id) };
      }),
      kinds: { neg: list.filter((q) => q.neg), clin: list.filter((q) => q.clin), pic: list.filter((q) => (q.pic || []).length) },
    };
  }

  // How many questions there are, how many different ones, and whose answer each of those has: the best any of its versions has,
  // in the order of `by`. claude and me are proposals (material.js), kept apart from what an exam supplied.
  function answerCounts(list, proposals) {
    const units = unitsOf(list), by = { official: 0, student: 0, claude: 0, me: 0 }, has = (kinds) => (q) => (q.has || []).some((f) => kinds.includes(f));
    const CHECKS = { official: has(COUNTS), student: has(["student"]), claude: (q) => !!proposals.claude[q.id], me: (q) => !!proposals.me[q.id] };
    for (const u of units) {
      const whose = Object.keys(by).find((k) => u.all.some(CHECKS[k]));
      if (whose) by[whose]++;
    }
    return { all: list.length, units: units.length, answered: Object.values(by).reduce((a, b) => a + b, 0), by };
  }

  const api = { FORMAT, FIELDS, FROM, DOUBTS, checkQuestions, checkAnswers, tells, isMisread, refit, kindsOf: sourcesOf, listQuestions, examsOf, gapsIn, placeIn, guessExams, isRecent, unitsOf, inTurn, lastOf, stateOf, isBack, marked, countUnits, weakTopics, sortUnits, queueOf, mockOf, rightOf, disagrees, scoreOf, statsOf, answerCounts };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.bank = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
