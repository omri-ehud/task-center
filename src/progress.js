// How far someone is with a bank's questions and what helps most next, on window.TaskCenter.progress (and module.exports in
// Node): each topic and kind of question, the last seven days, why questions were missed, and the next steps in order.
// Nothing here draws or saves, and nothing here knows an answer; progpages.js shows it.
//
// The last result of each question is with the question (bank.js `marked`), so what changed over time needs one more record:
//   l:<bank>:<day>   { <question>: 1 or 0 }   how each question tried on that day went the last time, 1 for right
// By question and not as counts, so two devices used on one day add up to that day (merge.js).
//
// A topic or a kind says nothing about someone before MIN answers: until then it's "early".
(function () {
  const isNode = typeof module !== "undefined" && module.exports;
  const B = isNode ? require("./bank.js") : window.TaskCenter.bank;
  const MIN = 5, KNOW = 0.85, WORK = 0.7; // the share that's right, from which a topic is known, and under which it needs work
  const GAP = 0.15; // how far under the rest a kind of question has to be before it's worth saying
  const UNTRIED = 0.6; // what a question that wasn't tried weighs beside a missed one
  const SOON = 10; // days before the exam from which a whole exam comes first
  const WEEK = 7, SLIPS = ["know", "mix", "read", "guess"];
  const KINDS = { neg: (u) => !!u.q.neg, clin: (u) => !!u.q.clin, pic: (u) => (u.q.pic || []).length > 0, again: (u) => u.times > 1 };

  const logKey = (id, day) => "l:" + id + ":" + day;
  const triedOf = (n) => n.done + n.missed, rateOf = (n) => (triedOf(n) ? n.done / triedOf(n) : 0);

  // How one group of questions stands.
  function howIsIt(units, did) {
    const n = B.countUnits(units, did), tried = triedOf(n), rate = rateOf(n);
    // With much of it not tried, nobody knows it yet, however well the rest went.
    const at = tried < Math.min(MIN, units.length) ? "early" : rate < WORK ? "work" : rate < KNOW || n.new > units.length * 0.4 ? "near" : "know";
    return { ...n, tried, rate, at };
  }
  // How many questions of each topic a recent exam has, and how many it has in all, on average. Every dated one counts when none is recent.
  function examShare(file, units) {
    const qs = units.flatMap((u) => u.all).filter((q) => !q.loose), recent = qs.filter((q) => B.isRecent(file, q.s)), from = recent.length ? recent : qs;
    const exams = new Set(from.map((q) => q.s)).size || 1, by = {};
    for (const q of from) by[q.topic || ""] = (by[q.topic || ""] || 0) + 1 / exams;
    return { all: from.length / exams, by };
  }
  // The questions of the days `from` up to `to`, both in it: each by its last day there.
  function daysOf(logs, from, to) {
    const last = {};
    for (const day of Object.keys(logs).sort()) if (day >= from && day <= to) Object.assign(last, logs[day]);
    const all = Object.values(last);
    return { n: all.length, right: all.filter(Boolean).length };
  }

  // units: what there is to practise; did: what's kept for a question; logs: { <day>: record }; today: "YYYY-MM-DD";
  // back(n): the day n days before it.
  function progressOf({ file, units, did, logs, today, back }) {
    const n = B.countUnits(units, did), share = examShare(file, units);
    const topics = B.inTurn(file).map((x) => {
      const its = units.filter((u) => u.q.topic === x.id);
      return { id: x.id, name: x.name, units: its, ask: share.by[x.id] || 0, ...howIsIt(its, did) };
    }).filter((x) => x.units.length);
    const kinds = Object.entries(KINDS).map(([k, is]) => {
      const its = units.filter(is), rest = B.countUnits(units.filter((u) => !is(u)), did);
      return { id: k, units: its, ...howIsIt(its, did), rest: { done: rest.done, tried: triedOf(rest) } };
    }).filter((x) => x.units.length);
    const everMissed = new Set(Object.values(logs).flatMap((l) => Object.keys(l).filter((q) => !l[q]))), slips = Object.fromEntries(SLIPS.map((s) => [s, 0]));
    for (const u of units) {
      const d = B.lastOf(u, did);
      if (d && d.s === "missed" && SLIPS.includes(d.slip)) slips[d.slip]++;
    }
    return {
      n, topics, kinds, slips, ask: share.all,
      won: units.filter((u) => B.stateOf(u, did) === "done" && u.all.some((q) => everMissed.has(q.id))).length,
      week: daysOf(logs, back(WEEK - 1), today), before: daysOf(logs, back(2 * WEEK - 1), back(WEEK)),
    };
  }
  // The kinds that go clearly worse than the rest, the worst first.
  const weakKinds = ({ kinds }) => kinds.map((k) => ({ ...k, gap: k.rest.tried ? k.rest.done / k.rest.tried - k.rate : 0 })).filter((k) => k.tried >= MIN && k.missed >= 3 && k.rest.tried >= MIN && k.gap >= GAP).sort((a, b) => b.gap - a.gap);
  // Why most were missed, once enough of them say why and one reason stands out.
  function mainSlip({ slips }) {
    const all = Object.values(slips).reduce((a, b) => a + b, 0), [k, n] = Object.entries(slips).sort((a, b) => b[1] - a[1])[0];
    return all >= MIN && n >= all * 0.4 ? { id: k, n, all } : null;
  }

  // What to do, the most useful first: [{ is: "start", "topic", "missed", "kind", "terms", "exam" or "mock", ... }]. Every step has
  // something to do right away. days: until the exam, or null; terms: how many hold them back; exam: a past exam that wasn't taken.
  function nextSteps(p, { did, now, days, terms = 0, exam = null, mocked = false, all }) {
    const out = [], queue = (units) => B.queueOf(units, did, now).length;
    if (triedOf(p.n) < MIN) out.push({ is: "start", n: queue(all) });
    else {
      // A topic by what it can still give: how much of an exam it is, times the share of it that isn't right yet.
      const gain = (x) => ((x.ask || 0.1) * (x.missed + UNTRIED * x.new)) / x.units.length;
      const topic = p.topics.map((x) => ({ x, n: queue(x.units), gain: gain(x) })).filter((x) => x.n).sort((a, b) => b.gain - a.gain)[0];
      if (topic) out.push({ is: "topic", topic: topic.x, n: topic.n, most: p.topics.every((x) => x === topic.x || x.ask < topic.x.ask) });
      const due = all.filter((u) => B.isBack(u, did, now)).length, kind = weakKinds(p)[0];
      if (due) out.push({ is: "missed", n: due });
      if (kind) out.push({ is: "kind", kind, n: kind.missed + kind.new });
    }
    if (terms) out.push({ is: "terms", n: terms });
    const whole = exam ? { is: "exam", exam } : triedOf(p.n) >= MIN && !mocked ? { is: "mock" } : null;
    if (whole) out.splice(days != null && days <= SOON && triedOf(p.n) >= MIN ? 0 : out.length, 0, whole);
    return out.filter((x) => x.n !== 0);
  }
  // How many new questions a day reach all of them by the day before the exam.
  const paceOf = (left, days) => (days == null || days < 1 || !left ? null : Math.ceil(left / days));

  const api = { MIN, SOON, SLIPS, KINDS, logKey, progressOf, weakKinds, triedOf, mainSlip, nextSteps, paceOf };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.progress = api; }
  if (isNode) module.exports = api;
})();
