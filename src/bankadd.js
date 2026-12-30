// Adding exams to a question bank that's there already, with nothing drawn or saved: on window.TaskCenter.bankAdd (and
// module.exports in Node). making.js reads the files and shows what they'd change, and byclaude.js brings what Claude made.
//
//   exam    what comes in: { name, year, mixed, qs: [{ n, t, o, given, claude, topicName, group, ... }], key: { <number>: [options] }, keyFrom, to }. `key` is an
//           answer key with no questions. `group`: the ones Claude says are the same question. `to` is what the person said: an exam of the bank, "new", or nothing for the app's guess
//   planAll(parts, exams, { may })   what each would do, one after the other: { plans, after }, with `after` the bank as it would be
//   addExams(parts, exams, { may })    does it to parts ({ questions, answers, proposals }), and gives back { plans, leaveAgain }
//
//   plan    { to: the exam it goes with, isNew, add: [{ k, q, from }], give: [{ k, given }],
//             mend: [{ k, q, from }], same, other, clash, unfit, barred }
//
// Nothing the person has is written over. An answer goes in only where the bank has none of its kind, and one that says something
// else than the bank's is only counted (`clash`). The one thing replaced is a question that may have been read wrong, by the
// same question read well (`mend`). Two people who add the same exam to a shared bank give its questions the same ids.
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  const B = inNode ? require("./bank.js") : window.TaskCenter.bank, R = inNode ? require("./examread.js") : window.TaskCenter.examRead;
  const J = inNode ? require("./bankjoin.js") : window.TaskCenter.bankjoin, M = inNode ? require("./material.js") : window.TaskCenter.material;
  const ALIKE = 0.7, SOME = 0.3, FEW = 3, TELLING = 12; // how much two exams share to be one, also when their dates agree; how many questions prove it; how many words of a topic count
  const { bareWords } = R;

  // ---- The same question ----
  const bothWords = (q) => [q.t, q.was && q.was.t].filter(Boolean).map(bareWords).filter(Boolean);
  const sameWords = (a, b) => { const has = bothWords(b); return bothWords(a).some((w) => has.includes(w)); };
  function sameOptions(a, b) {
    const has = new Set([...b.o, ...((b.was || {}).o || [])].map(bareWords).filter(Boolean)), mine = a.o.map(bareWords).filter(Boolean);
    return mine.length > 0 && has.size > 0 && mine.filter((w) => has.has(w)).length * 2 >= Math.min(mine.length, b.o.length);
  }
  // Many questions only say "which is correct", so words alone don't make two the same: the number or the options say so too.
  function twinOf(q, list, loose) {
    const near = list.filter((x) => sameWords(q, x)), atPlace = !loose && q.n ? list.filter((x) => x.n === q.n) : [];
    return near.find((x) => sameOptions(q, x)) || near.find((x) => atPlace.includes(x)) || near.find((x) => !x.o.length || !q.o.length) || atPlace.find((x) => sameOptions(q, x)) || null;
  }

  // ---- Which exam it is ----
  const inSitting = (file, s) => Object.entries(file.questions).filter(([, q]) => q.s === s).map(([k, q]) => ({ ...q, k }));
  const datesDiffer = (a, b) => ["moed", "sem"].some((k) => a[k] && b[k] && a[k] !== b[k]) || (a.years.length > 0 && b.years.length > 0 && !a.years.some((y) => b.years.includes(y)));
  function examFor(file, e) {
    const exams = B.examsOf(file).map((x) => ({ ...x, date: R.examDates(x.name, x.year) })), mine = R.examDates(e.name, e.year), named = exams.filter((x) => bareWords(x.name) === bareWords(e.name));
    if (e.mixed) return (Object.entries(file.sittings).find(([, s]) => s.mixed) || [""])[0];
    const dated = exams.filter((x) => R.sameDate(mine, x.date)), byDate = named.length === 1 ? named[0] : dated.length === 1 ? dated[0] : null;
    if (e.key) return byDate ? byDate.id : "";
    const shares = exams.filter((x) => !datesDiffer(mine, x.date)).map((x) => {
      const there = inSitting(file, x.id), both = e.qs.filter((q) => twinOf(q, there)).length;
      return { id: x.id, both, of: Math.min(there.length, e.qs.length), most: Math.max(there.length, e.qs.length) };
    }).filter((x) => x.of).sort((a, b) => b.both / b.of - a.both / a.of || b.both - a.both);
    const best = shares.find((x) => x.both / x.of >= ALIKE && (x.both >= FEW || x.both / x.most >= ALIKE || x.id === (byDate || {}).id));
    if (best) return best.id;
    const there = byDate && shares.find((x) => x.id === byDate.id);
    return byDate && (!there || there.both / there.of >= SOME) ? byDate.id : "";
  }

  // ---- What it changes ----
  // Where an option of the file is in the bank's question: by its words, or by its place when the rest are in the same places.
  function optionAt(n, from, to) {
    const words = from.map(bareWords), there = to.map(bareWords), at = there.indexOf(words[n]);
    if (words[n] && there[n] === words[n]) return n;
    if (words[n] && at >= 0) return at;
    return from.length === to.length && words.filter((w, i) => w && w === there[i]).length * 2 >= from.length ? n : -1;
  }
  const sameList = (a = [], b = []) => [...a].sort().join() === [...b].sort().join();
  const freshId = (map, id) => { let out = id; while (map[out]) out += "b"; return out; };
  function planOne({ questions: file, answers }, e, may) {
    const isNew = e.to === "new" || (!e.to && !examFor(file, e)), plan = { to: "", isNew: isNew && !e.key, add: [], give: [], mend: [], same: 0, other: 0, clash: 0, unfit: 0, barred: 0 };
    plan.to = !isNew ? e.to || examFor(file, e) : e.key ? "" : freshId(file.sittings, "s-" + J.hashOf(e.name.trim().toLocaleLowerCase()));
    if (!plan.to) return plan; // a key nobody can place yet
    const there = isNew ? [] : inSitting(file, plan.to), loose = !!(file.sittings[plan.to] || e).mixed, used = new Set(), taken = new Set();
    function giveTo(x, given) {
      const had = (answers[x.k] || {}).given || [], more = [];
      for (const g of given) {
        const was = had.find((h) => h.from === g.from);
        if (was) { if (!sameList(was.pick, g.pick) || (was.text || "") !== (g.text || "")) plan.clash++; }
        else if ((g.pick || []).some((n) => n < 0 || n >= x.o.length)) plan.unfit++;
        else if (!may(x.k)) plan.barred++;
        else more.push(g);
      }
      if (more.length) plan.give.push({ k: x.k, given: more });
      return more.length > 0;
    }
    if (e.key) {
      for (const x of there) if (x.n && e.key[x.n] && !giveTo(x, [{ from: e.keyFrom || "official", pick: e.key[x.n] }])) plan.same++;
      return plan;
    }
    e.qs.forEach((q, from) => {
      const twin = twinOf(q, there.filter((x) => !used.has(x.k)), loose), { given = [] } = q;
      if (!twin) {
        if (!loose && q.n && there.some((x) => x.n === q.n)) return void plan.other++;
        const k = freshId({ ...file.questions, ...Object.fromEntries([...taken].map((x) => [x, true])) }, plan.to + "-x" + J.hashOf([bareWords(q.t), q.o.map(bareWords), q.n || 0]));
        taken.add(k);
        return void plan.add.push({ k, q, from });
      }
      used.add(twin.k);
      const had = (answers[twin.k] || {}).given || [];
      if (B.isMisread(twin) && !B.isMisread(q) && B.refit(had, twin.o, q.o).length === had.length && may(twin.k)) {
        plan.mend.push({ k: twin.k, q, from });
        giveTo({ ...twin, o: q.o }, given);
        return;
      }
      const placed = given.map((g) => (g.pick ? { ...g, pick: g.pick.map((n) => optionAt(n, q.o, twin.o)) } : g));
      if (!giveTo(twin, placed)) plan.same++;
    });
    return plan;
  }

  // ---- Into the bank ----
  // Its place in time, between the ones before and after it, so the others keep theirs.
  function turnIn(file, e) {
    const timeOf = (name, year) => { const { years, sem = 0, moed = 0 } = R.examDates(name, year); return years.length ? years[years.length - 1] * 100 + sem * 10 + moed : 0; }, mine = timeOf(e.name, e.year);
    if (!mine) return 0;
    const all = B.examsOf(file).filter((x) => x.n).map((x) => ({ n: x.n, at: timeOf(x.name, x.year) })), before = all.filter((x) => x.at && x.at <= mine).map((x) => x.n), lowest = before.length ? Math.max(...before) : 0, after = all.map((x) => x.n).filter((n) => n > lowest);
    return after.length ? (lowest + Math.min(...after)) / 2 : lowest + 1;
  }
  const FIELDS = ["lead", "pic", "neg", "clin", "gap", "doubt"];
  const storedOf = (q) => ({ n: q.n || 0, t: q.t, o: q.o, ...Object.fromEntries(FIELDS.filter((f) => (Array.isArray(q[f]) ? q[f].length : q[f])).map((f) => [f, q[f]])) });
  function putIn({ questions: file, answers, proposals }, e, plan) {
    const nowHas = (k) => { const has = B.kindsOf(answers[k]); if (has.length) file.questions[k].has = has; else delete file.questions[k].has; };
    if (plan.isNew && plan.add.length) {
      const n = e.mixed ? 0 : turnIn(file, e), year = e.year || (/\d{4}(?:-\d\d)?/.exec(e.name) || [""])[0];
      file.sittings[plan.to] = { name: e.name, ...(e.mixed ? { mixed: true } : {}), ...(year && !e.mixed ? { year } : {}), ...(n ? { n } : {}) };
    }
    for (const { k, q } of plan.add) {
      file.questions[k] = { s: plan.to, ...storedOf(q) };
      if ((q.given || []).length) answers[k] = { given: q.given };
      if (q.claude) proposals.claude[k] = q.claude;
      nowHas(k);
    }
    for (const { k, q } of plan.mend) {
      const x = file.questions[k], was = x.o;
      delete x.doubt;
      Object.assign(x, { t: q.t, o: q.o }, q.lead ? { lead: q.lead } : {}, (q.pic || []).length ? { pic: q.pic } : {});
      if (answers[k]) answers[k] = { given: B.refit(answers[k].given, was, q.o) };
      if (q.doubt && q.doubt.length) x.doubt = q.doubt;
      M.refitProposals(proposals, k, was, q.o);
    }
    for (const { k, given } of plan.give) { answers[k] = { given: [...((answers[k] || {}).given || []), ...given] }; nowHas(k); }
  }
  // Questions Claude found to be one in other words, among the new ones. A group the bank has already wins.
  function joinGroups(file, plans) {
    const by = {};
    for (const { k, q } of plans.flatMap((p) => p.add)) if (q.group) (by[q.group] = by[q.group] || []).push(k);
    for (const ks of Object.values(by)) {
      if (new Set(ks.map((k) => file.questions[k].s)).size < 2) continue;
      const g = ks.map((k) => file.questions[k].g).find(Boolean) || "g-" + ks[0];
      for (const k of ks) if (!file.questions[k].g) file.questions[k].g = g;
    }
  }
  // A topic Claude gave goes by its name. A bank with no topics yet takes the ones it made, which the person approved there.
  function nameTopics(file, plans) {
    const none = !Object.keys(file.topics).length, plainName = (s) => s.trim().toLocaleLowerCase();
    for (const { k, q } of plans.flatMap((p) => p.add)) {
      if (!q.topicName) continue;
      let [at] = Object.entries(file.topics).find(([, x]) => plainName(x.name) === plainName(q.topicName)) || [];
      if (!at && none) { at = "t-" + J.hashOf(plainName(q.topicName)); file.topics[at] = { name: q.topicName, n: q.topicTurn || 1 }; }
      if (at) file.questions[k].topic = at;
    }
  }
  // The topics the bank has, for the new questions alone: the topic of the same question in another exam, or else the one whose
  // name, and the words its questions use more than others do, fit best. What fits none stays without one.
  function sortNew(file, keys) {
    const all = Object.values(file.questions), topics = B.inTurn(file), count = topics.map(() => ({}));
    if (!topics.length) return;
    topics.forEach((x, i) => { for (const q of all) if (q.topic === x.id) for (const w of new Set(bareWords(q.t).split(" ").filter((s) => s.length > 3))) count[i][w] = (count[i][w] || 0) + 1; });
    const telling = (c) => Object.keys(c).filter((w) => c[w] > 1 && c[w] * 2 > count.reduce((n, o) => n + (o[w] || 0), 0)).sort((a, b) => c[b] - c[a] || (a < b ? -1 : 1)).slice(0, TELLING);
    const open = {};
    for (const k of keys) {
      const q = file.questions[k];
      if (q.topic) continue;
      const twin = q.g && all.find((x) => x.g === q.g && x.topic);
      if (twin) q.topic = twin.topic; else open[k] = q;
    }
    for (const [k, at] of Object.entries(R.sortBy(topics.map((x, i) => ({ name: x.name, words: telling(count[i]).join(" ") })), open))) file.questions[k].topic = topics[at].id;
  }

  function addExams(parts, exams, { may = () => true } = {}) {
    const { questions: file, answers, proposals } = parts, was = structuredClone({ q: file.questions, t: file.topics, a: answers, p: proposals.claude }), plans = [];
    for (const e of exams) { const plan = planOne(parts, e, may); plans.push(plan); putIn(parts, e, plan); }
    const added = plans.flatMap((p) => p.add.map((x) => x.k));
    if (added.length) {
      R.joinSame(file.questions);
      joinGroups(file, plans);
      nameTopics(file, plans);
      // One with no known exam that's now the same as another may get a guess, unless a person already left it unknown.
      B.guessExams(file, Object.keys(file.questions).filter((k) => !was.q[k] || !was.q[k].g));
      sortNew(file, added);
    }
    // Takes out what went in and brings back what it changed, and leaves what was done since to anything else.
    const changed = Object.keys(was.q).filter((k) => JSON.stringify([was.q[k], was.a[k], was.p[k]]) !== JSON.stringify([file.questions[k], answers[k], proposals.claude[k]]));
    const leaveAgain = (now) => {
      const asItWas = (map, k, v) => { if (v === undefined) delete map[k]; else map[k] = structuredClone(v); };
      for (const k of [...added, ...changed]) {
        if (!now.questions.questions[k]) continue;
        asItWas(now.questions.questions, k, was.q[k]); asItWas(now.answers, k, was.a[k]); asItWas(now.proposals.claude, k, was.p[k]);
      }
      if (!Object.keys(was.t).length) for (const k of Object.keys(now.questions.topics)) if (!Object.values(now.questions.questions).some((q) => q.topic === k)) delete now.questions.topics[k];
      for (const p of plans) if (p.isNew && !Object.values(now.questions.questions).some((q) => q.s === p.to)) delete now.questions.sittings[p.to];
    };
    return { plans, leaveAgain };
  }
  function planAll({ questions, answers }, exams, how) {
    const after = structuredClone({ questions, answers, proposals: { me: {}, claude: {}, whys: {} } });
    return { ...addExams(after, exams, how), after };
  }

  const api = { planAll, addExams };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.bankAdd = api; }
  if (inNode) module.exports = api;
})();
