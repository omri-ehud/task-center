// The Progress page of a question bank, on window.TaskCenter.createProgressPages: what to do next and why, where the person
// stands, what goes well and what doesn't. progress.js works it out; practice.js shows it at #prep/<bank>/progress, and
// tasks.js as a part of the exam's page.
//
// Also "Why did you miss it?" under a missed question: `slip` on what's kept for that question, one of progress.js SLIPS.
//
// It counts only what practice may show, and only results. No answer, and no term that's just in an option, is ever read for it.
(function () {
  const STEPS = 5, WELL = 3, TERMS = 8; // the most steps, topics that go well, and terms on the page

  function createProgressPages(kit) {
    const { t, tn, esc, banks, B, LOC, tasks, kept, did, openQs, showPrefs, keepDoc, trySave, examDay, examOf, upTo, bankLink, doButton, rowLink, arrow, heading, triedLine, triedBar, statsHead, drawPrep, cards, mocks, past } = kit;
    const { progress: P, cards: C } = window.TaskCenter;
    const KIND = { neg: t("Ask what isn't so"), clin: t("Tell of a patient or a case"), pic: t("Have a picture"), again: t("Come back in several exams") };
    const KIND_STEP = { neg: t("Questions that ask what isn't so"), clin: t("Questions that tell of a case"), pic: t("Questions with a picture"), again: t("Questions that come back in several exams") };
    const SLIP = { know: t("Didn't know it"), mix: t("Mixed things up"), read: t("Misread it"), guess: t("Guessed") };
    const ADVICE = {
      know: t("Read the material before you practise more. The step above says where to start."),
      mix: t("Put the things you mix up side by side, and go over their terms."),
      read: t("You know more than it shows. Read the question again before you choose, above all words like “not”."),
      guess: t("Before you look at the options, try to say the answer yourself."),
    };
    const ofTried = (x) => t("{a} of {b} right", { a: x.done, b: x.tried });
    const dayNow = () => C.dayAt(Date.now());

    // ---- Working it out ----
    const logsOf = (id) => { const start = P.logKey(id, ""); return Object.fromEntries(Object.entries(kept()).filter(([k]) => k.startsWith(start)).map(([k, l]) => [k.slice(start.length), l])); };
    // Writes down how a question went today. practice.js calls it with each mark.
    const logMark = (id, q, right) => { const key = P.logKey(id, dayNow()); return keepDoc(key, { ...kept()[key], [q]: right ? 1 : 0 }); };
    async function standOf(id) {
      const units = B.unitsOf(openQs(id)), now = Date.now(), day = examDay(id), left = day ? C.daysFrom(dayNow(), C.dayAt(day)) : null, days = left != null && left >= 0 ? left : null;
      const p = P.progressOf({ file: banks.get(id), units, did: did(id), logs: logsOf(id), today: dayNow(), back: (n) => C.dayPlus(dayNow(), -n) });
      const terms = await cards.weak(id);
      return { p, terms, days, steps: P.nextSteps(p, { did: did(id), now, days, all: units, terms: terms.length, exam: past.toTake(id), mocked: mocks.of(id).some((m) => m.ended) }).slice(0, STEPS) };
    }

    // ---- The steps ----
    // What a step says: its title, why it helps, where it goes, the words of its button, and the task it can become.
    function stepWords(id, s, { p, days }) {
      const to = (rest) => "#prep/" + id + rest, practise = (n) => tn(n, "Practise {n} question", "Practise {n} questions");
      if (s.is === "start") return { title: t("Practise a few questions first"), why: t("After {n} answers this page starts to say what to work on.", { n: P.MIN }), href: to("/go"), go: t("Practise") };
      if (s.is === "topic") {
        const x = s.topic, had = x.missed && x.new ? t("You missed {a} and haven't tried {b}.", { a: x.missed, b: x.new }) : x.missed ? tn(x.missed, "You missed {n}.", "You missed {n}.") : tn(x.new, "{n} isn't tried yet.", "{n} aren't tried yet."), ask = Math.round(x.ask), all = Math.round(p.ask);
        const share = ask && all ? (s.most ? t("About {a} of {b} questions in a recent exam, more than any other topic.", { a: ask, b: all }) : t("About {a} of {b} questions in a recent exam.", { a: ask, b: all })) : "";
        return { title: t("Practise {topic}", { topic: x.name }), why: [had, share].filter(Boolean).join(" "), href: to("/go/" + x.id), go: practise(s.n), task: { title: t("Practise {topic}", { topic: x.name }), prac: { kind: "topic", topic: x.id, n: Math.min(s.n, 20) } } };
      }
      if (s.is === "missed") return { title: t("Go over the questions you missed"), why: tn(s.n, "{n} is due again today", "{n} are due again today"), href: to("/go/missed"), go: practise(s.n), task: { title: t("Go over the questions you missed"), prac: { kind: "missed" } } };
      if (s.is === "kind") return { title: KIND_STEP[s.kind.id], why: t("You get {a} of {b} right, and {c} of {d} of the others", { a: s.kind.done, b: s.kind.tried, c: s.kind.rest.done, d: s.kind.rest.tried }), href: to("/go/kind-" + s.kind.id), go: practise(s.n), task: { title: KIND_STEP[s.kind.id], prac: { kind: "kinds", topic: s.kind.id, n: Math.min(s.n, 20) } } };
      if (s.is === "terms") return { title: tn(s.n, "Go over {n} term that holds you back", "Go over {n} terms that hold you back"), why: t("They're in questions you missed, or you keep missing them"), href: to("/cards/weak"), go: t("Test me"), task: { title: t("Go over the terms that hold you back"), prac: { kind: "weak", n: Math.min(s.n, 20) } } };
      const late = days != null && days > P.SOON ? " " + t("Best in the last {n} days before the exam.", { n: P.SOON }) : "";
      if (s.is === "exam") return { title: t("Take {e}", { e: s.exam.name }), why: t("You haven't taken it here yet.") + late, href: to("/exam/" + s.exam.id), go: t("Open it"), task: { title: t("Take a past exam"), prac: { kind: "exam" } } };
      return { title: t("Take a mock exam"), why: t("A mix of all the topics, against the clock.") + late, href: to("/mock"), go: t("Open it"), task: { title: t("Take a mock exam"), prac: { kind: "mock" } } };
    }
    // Only with an exam to put it under, and not while the same one waits there.
    function addButton(id, w, n) {
      const x = tasks.isOn("tasks") && examOf(id);
      if (!x || !w.task) return "";
      const have = tasks.pracOf(x.id).some((p) => p.bank === id && p.kind === w.task.prac.kind && p.topic === w.task.prac.topic);
      return have ? `<small class="ghave">${t("In your tasks")}</small>` : doButton("padd", t("Add to my tasks"), { v: id + "|" + n, cls: n ? "lk" : "act" });
    }
    let offered = {}; // by bank: the tasks behind the buttons on the page

    // ---- Drawing it ----
    const openAll = new Set(); // the banks whose full lists are open
    function allHtml(id, { p, terms }) {
      const AT = [["work", t("Work on these")], ["near", t("Getting there")], ["know", t("You know these")], ["early", t("Too early to tell")]];
      const groupBar = (href, name, small, x) => `<a class="prow tall" href="${esc(href)}"><b dir="auto">${esc(name)}${small ? `<small>${small}</small>` : ""}</b><small>${x.tried ? ofTried(x) : ""}${x.new ? `<br>${tn(x.new, "{n} not tried", "{n} not tried")}` : ""}</small>${triedBar(x)}</a>`;
      const topicBar = (x) => groupBar("#prep/" + id + "/go/" + x.id, x.name, Math.round(x.ask) ? t("About {a} of {b} in a recent exam", { a: Math.round(x.ask), b: Math.round(p.ask) }) : "", x);
      const topics = AT.map(([k, words]) => { const its = p.topics.filter((x) => x.at === k).sort((a, b) => (k === "early" ? b.ask - a.ask : a.rate - b.rate)); return its.length ? `<h3>${words}</h3>${its.map(topicBar).join("")}` : ""; }).join("");
      const kinds = p.kinds.map((x) => groupBar("#prep/" + id + "/go/kind-" + x.id, KIND[x.id], x.at === "early" ? t("Too early to tell") : "", x)).join("");
      const list = terms.slice(0, TERMS).map((x) => rowLink("#prep/" + id + (x.asked ? "/go/about-" + x.id : "/cards/weak"), x.name, x.asked ? tn(x.asked, "In {n} question you missed", "In {n} questions you missed") : tn(x.missed, "Missed {n} time", "Missed {n} times"))).join("");
      return `<details class="sheet gall" data-bank="${esc(id)}"${openAll.has(id) ? " open" : ""}><summary><b>${t("Every topic, kind and term")}</b></summary><div class="gtwo"><div><section>${heading(t("Topics"))}${topics || `<p class="empty">${t("No topics yet.")}</p>`}</section></div><div>${kinds ? `<section>${heading(t("Kinds of questions"))}${kinds}</section>` : ""}${list ? `<section>${heading(t("Terms to work on"))}${list}<div class="eq"><a class="act" href="#prep/${esc(id)}/cards/weak">${tn(terms.length, "Test me on it", "Test me on all {n}")}</a></div></section>` : ""}</div></div></details>`;
    }
    async function progressHtml(id) {
      const it = await standOf(id), { p, days } = it, steps = it.steps.map((s) => stepWords(id, s, it)), [first, ...then] = steps, all = p.n.done + p.n.missed + p.n.new;
      if (!all) return `<p class="empty">${t("Every exam is saved for later or switched off.")}</p>`;
      offered[id] = steps.map((w) => w.task);
      const next = first
        ? `<div class="fday gday"><small>${t("Do this next")}</small><b dir="auto">${esc(first.title)}</b><span>${esc(first.why)}</span><div class="eq"><a class="act go" href="${esc(first.href)}">${first.go}</a>${addButton(id, first, 0)}</div></div>`
        : `<div class="fday gday"><b>${t("Nothing needs you right now")}</b><span>${t("You got every question right that could be asked today. One you miss comes back here after a few days.")}</span></div>`;
      const rest = then.map((w, n) => `<li class="gstep"><a href="${esc(w.href)}"><b dir="auto">${esc(w.title)}</b><small>${esc(w.why)}</small></a>${addButton(id, w, n + 1)}${arrow}</li>`).join("");
      const pace = P.paceOf(p.n.new, days), slip = P.mainSlip(p), said = Object.entries(p.slips).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
      const weekShare = (w) => t("{a} of {b} right", { a: w.right, b: w.n });
      const stand = `<p class="big">${triedLine(p.n)}</p>${triedBar(p.n)}${pace ? `<p class="hint">${tn(pace, "At {n} new question a day you try all the rest before the exam.", "At {n} new questions a day you try all the rest before the exam.")}</p>` : ""}`;
      const week = p.week.n || p.before.n ? `<div class="prow"><b>${t("The last 7 days")}</b><small>${p.week.n ? weekShare(p.week) : t("Nothing tried")}</small></div>${p.before.n ? `<div class="prow"><b>${t("The 7 days before")}</b><small>${weekShare(p.before)}</small></div>` : ""}` : "";
      const took = [...mocks.of(id), ...mocks.runsOf(id)].filter((m) => m.checked && m.checked.right + m.checked.wrong).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4);
      const scores = took.map((m) => `<div class="prow"><b dir="auto">${esc(m.name)}<small>${new Date(m.at).toLocaleDateString(LOC, { day: "numeric", month: "short" })}</small></b><small>${Math.round((m.checked.right / (m.checked.right + m.checked.wrong)) * 100)}%</small></div>`).join("");
      const well = p.topics.filter((x) => x.at === "know" || (x.at === "near" && x.rate >= 0.8)).sort((a, b) => b.rate - a.rate).slice(0, WELL).map((x) => `<div class="prow"><b dir="auto">${esc(x.name)}</b><small>${ofTried(x)}</small></div>`).join("") + (p.won ? `<div class="prow"><b>${tn(p.won, "{n} question you once missed", "{n} questions you once missed")}</b><small>${tn(p.won, "You got it right since", "You got them right since")}</small></div>` : "");
      return `<div class="gtwo"><div>${next}${rest ? `<section>${heading(t("After that"))}<ol class="gsteps">${rest}</ol></section>` : ""}${said.length ? `<section>${heading(t("Why you missed questions"))}${said.map(([k, n]) => `<div class="prow"><b>${SLIP[k]}</b><small>${tn(n, "{n} question", "{n} questions")}</small></div>`).join("")}${slip ? `<p class="hint">${ADVICE[slip.id]}</p>` : ""}</section>` : ""}</div>
<div><section>${heading(t("Where you stand"))}${stand}${week}</section>${well ? `<section>${heading(t("What you do well"))}${well}</section>` : ""}${scores ? `<section>${heading(t("Your scores"))}${scores}</section>` : ""}</div></div>${allHtml(id, it)}`;
    }
    async function progressPage(id) {
      const file = banks.get(id);
      return { title: t("Progress"), sub: file.info.bank.name, up: upTo(id), stats: statsHead(B.countUnits(B.unitsOf(openQs(id)), did(id))), html: `<div class="gprog">${await progressHtml(id)}</div>` };
    }
    // On an exam's page. Drawn over only when something changed, so a button isn't swapped under a finger.
    let turn = 0;
    async function drawOn(box, examId, its) {
      const mine = ++turn;
      await banks.ready;
      const drawing = (await Promise.all(its.map(async (b) => (its.length > 1 ? `<h2 class="gbank" dir="auto">${esc(b.name)}</h2>` : "") + (await progressHtml(b.id))))).join("");
      if (mine !== turn || (box.dataset.exam === examId && box.innerHTML && box.drawn === drawing)) return;
      box.dataset.exam = examId;
      box.drawn = drawing;
      box.innerHTML = drawing;
      for (const i of box.querySelectorAll("[data-w]")) i.style.width = i.dataset.w + "%";
    }
    document.addEventListener("toggle", (e) => {
      const d = e.target;
      if (!d.classList || !d.classList.contains("gall")) return;
      if (d.open) openAll.add(d.dataset.bank);
      else openAll.delete(d.dataset.bank);
    }, true);

    // ---- Why it was missed ----
    // The four reasons, under a question that's marked as missed.
    function slipRow(id, q) {
      const d = did(id)(q) || {};
      if (d.s !== "missed" || showPrefs().slips === false) return "";
      return `<div class="gslip"><small id="slip-${esc(q)}">${t("Why did you miss it?")}</small><div class="eq" role="group" aria-labelledby="slip-${esc(q)}">${P.SLIPS.map((k) => doButton("slip", SLIP[k], { v: k, more: ` data-qn="${esc(q)}" data-bank="${esc(id)}" aria-pressed="${d.slip === k}"` })).join("")}</div></div>`;
    }

    const does = {
      slip: async (k, b) => {
        const key = "q:" + b.dataset.bank + ":" + b.dataset.qn, { slip, ...rest } = kept()[key] || {};
        if (await trySave(() => keepDoc(key, slip === k ? rest : { ...rest, slip: k }))) drawPrep();
      },
      padd: async (v) => {
        const [id, n] = v.split("|"), x = examOf(id), { title, prac } = offered[id][n];
        await trySave(async () => {
          const undo = await tasks.addPrep(x.id, [{ title, due: "", prac: { bank: id, ...prac, from: new Date().toISOString() } }]);
          tasks.toast(tn(1, "{n} prep task added.", "{n} prep tasks added."), undo);
          drawPrep();
        });
      },
    };
    const progressRow = (id) => rowLink("#prep/" + id + "/progress", t("Progress"), t("What to do next"));
    return { pages: { progress: progressPage }, row: progressRow, kindName: (k) => KIND_STEP[k], drawOn, slipRow, logMark, does };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createProgressPages = createProgressPages;
})();
