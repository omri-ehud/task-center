// Mock exams, on window.TaskCenter.createMocks: making one from a mix of
// questions, and the pages for taking, checking and printing an exam.
// practice.js gives it the pages under #prep/<bank>/mock and the pieces they
// share. A real past exam isn't a mock, but it's taken on the same pages:
// pastexams.js starts it.
//
// Either is the store's practice/m:<id>: { bank, at, name, qs: [ids], picks:
// { <question>: option }, minutes, ended, checked: { right, wrong, open } },
// and `s`, the sitting, when it's a past exam.
// Until it's ended nothing about the answers is even read, and then only "Check my
// answers" reads them. A student's guess never counts (bank.js scoreOf). A mock can take in questions that Claude wrote
// (freshpages.js), only when that's ticked, and they have a score of their own: checked.own { right, wrong }.
(function () {
  const SIZE = 30, MINUTES = 90, WEAKEST = 3;

  function createMocks(kit) {
    const { t, tn, esc, el, $, sure, LOC, banks, B, tasks, kept, did, bankAbout, setAbout, keepDoc, unwrite, trySave, openQs, topicName, bankLink, doButton, rowLink, heading, letter, way, questionHtml, plainOption, qAt, okOf, answerFor, footOf, markQ, drawPrep, goTo, settleTasks } = kit;
    // The past exam it is, or "" for a mock. Before past exams had pages of their own, one was a mock with the exam's name.
    function examOfRun(m) {
      const file = banks.get(m.bank);
      return m.s || (file && (B.examsOf(file).find((x) => x.name === m.name && m.qs.every((q) => !file.questions[q] || file.questions[q].s === x.id)) || {}).id) || "";
    }
    const everyRun = (id) => Object.entries(kept()).filter(([k, m]) => k.startsWith("m:") && m.bank === id).map(([k, m]) => ({ ...m, id: k.slice(2) })).sort((a, b) => (a.at < b.at ? 1 : -1));
    const of = (id) => everyRun(id).filter((m) => !examOfRun(m)), runsOf = (id, s) => everyRun(id).filter((m) => (s ? examOfRun(m) === s : examOfRun(m)));
    const runHash = (id, k, s) => "#prep/" + id + (s ? "/exam/" + s + "/" : "/mock/") + k;
    const mockWhen = (iso) => new Date(iso).toLocaleDateString(LOC, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const changeMock = (k, c) => keepDoc("m:" + k, { ...kept()["m:" + k], ...c });
    const ownScore = (m) => { const { own } = m.checked || {}; return own ? t("Written by Claude: {a} of {b}", { a: own.right, b: own.right + own.wrong }) : ""; };
    const scoreText = (m) => (!m.ended ? t("Not finished") : !m.checked ? t("Not checked yet") : [m.checked.right + m.checked.wrong || !m.checked.own ? t("{a} of {b}", { a: m.checked.right, b: m.checked.right + m.checked.wrong }) : "", ownScore(m)].filter(Boolean).join(". "));

    // ---- Making one ----
    function mockStart(id) {
      const file = banks.get(id), open = openQs(id), units = B.unitsOf(open), withKey = units.filter((u) => u.all.some(hasKey)).length, had = of(id), topics = mixTopics(id, units), tried = units.some((u) => B.stateOf(u, did(id)) !== "new");
      const quick = (v, words) => doButton("mtopics", words, { v });
      return {
        title: t("Mock exam"), sub: file.info.bank.name, up: ["#prep/" + id, file.info.bank.name], ready: showMix,
        html: `<form id="mockForm" class="stack pform" data-bank="${esc(id)}"><p class="hint">${t("Your own mix of questions, by how often each topic is asked. Real exams are in {a}Past exams{b}.", { a: `<a href="#prep/${esc(id)}/exams">`, b: "</a>" })}</p>
${topics.length > 1 ? `<fieldset id="mockTopics"><legend>${t("Topics to include")}</legend><div class="eq">${quick("all", t("Check all"))}${quick("none", t("Uncheck all"))}${quick("swap", t("Swap"))}${tried && topics.length > WEAKEST ? quick("weak", t("Weakest {n}", { n: WEAKEST })) : ""}</div><div class="mtopics">${topics.map((x) => `<label class="pref"><input type="checkbox" value="${esc(x.id)}" checked><span dir="auto">${esc(x.name)}<small></small></span></label>`).join("")}</div></fieldset>` : ""}
<label><span>${t("How many")}</span><input type="number" id="mockN" min="5" max="100" value="${Math.min(SIZE, units.length)}" inputmode="numeric"></label>
<label class="pref"><input type="checkbox" id="mockKey"><span>${tn(withKey, "Only questions with an answer to check against ({n})", "Only questions with an answer to check against ({n})")}</span></label>
${kit.fresh.open(id).length ? `<label class="pref"><input type="checkbox" id="mockFresh"><span>${t("Add questions written by Claude")}<small>${t("They get a score of their own, apart from the real ones.")}</small></span></label>` : ""}
<p class="hint" id="mockHave" role="status"></p>
<label><span>${t("Minutes, 0 for no clock")}</span><input type="number" id="mockMin" min="0" max="300" value="${MINUTES}" inputmode="numeric"></label>
<p class="hint">${t("No answers show until you end the exam and press Check my answers.")}</p><div class="eq"><button type="submit" class="act go" value="start">${t("Start")}</button><button type="submit" class="act" value="print">${t("Print it")}</button></div><p class="msg" id="mockMsg" role="status"></p></form>
${had.length ? `<section>${heading(t("Your mock exams"))}${had.map((m) => rowLink("#prep/" + id + "/mock/" + m.id, m.name, `${esc(mockWhen(m.at))}, ${scoreText(m)}`)).join("")}</section>` : ""}`,
      };
    }
    const hasKey = (q) => (q.has || []).some((f) => f !== "student");
    // The topics there's anything to ask from, in their order, and "" for the questions with none.
    const mixTopics = (id, units) => [...B.inTurn(banks.get(id)), { id: "", name: topicName(banks.get(id), "") }].filter((x) => units.some((u) => (u.q.topic || "") === x.id));
    const topicBoxes = () => [...$("mockForm").querySelectorAll("#mockTopics input")];
    // What a mix can take. With only checked questions, a repeat is asked in the version that has an answer.
    const mixUnits = (id) => B.unitsOf([...($("mockKey").checked ? openQs(id).filter(hasKey) : openQs(id)), ...($("mockFresh") && $("mockFresh").checked ? kit.fresh.open(id) : [])]);
    const howMany = () => Math.min(100, Math.max(1, Math.round(Number($("mockN").value)) || SIZE));
    // The counts beside the topics and under them, and only what the choice of questions needs.
    function showMix() {
      const form = $("mockForm"), units = mixUnits(form.dataset.bank), boxes = topicBoxes(), inTopic = (k) => units.filter((u) => (u.q.topic || "") === k).length;
      for (const b of boxes) b.parentNode.querySelector("small").textContent = tn(inTopic(b.value), "{n} question", "{n} questions");
      const n = boxes.length ? boxes.filter((b) => b.checked).reduce((sum, b) => sum + inTopic(b.value), 0) : units.length;
      $("mockHave").textContent = n && n < howMany() ? tn(n, "Only {n} question fits, so the mock will have {n}.", "Only {n} questions fit, so the mock will have {n}.") : tn(n, "{n} question to pick from", "{n} questions to pick from");
      $("mockMsg").textContent = "";
    }
    function pickQuestions(id) {
      const file = banks.get(id), boxes = topicBoxes(), on = boxes.filter((b) => b.checked).map((b) => b.value), fits = (q) => !boxes.length || on.includes(q.topic || "");
      if (boxes.length && !on.length) return { none: t("Check at least one topic."), qs: [] };
      const open = openQs(id).filter(fits), recent = open.filter((q) => B.isRecent(file, q.s)), some = on.length < boxes.length;
      return {
        name: !some ? t("Mixed mock") : on.length === 1 ? t("Mock: {topic}", { topic: topicName(file, on[0]) }) : t("Mock of {n} topics", { n: on.length }),
        qs: B.mockOf(mixUnits(id).filter((u) => fits(u.q)), recent.length ? recent : open, howMany()),
      };
    }
    async function beginMock(form, how) {
      const id = form.dataset.bank, { name, qs, none } = pickQuestions(id);
      if (!qs.length) {
        $("mockMsg").textContent = none || t("No questions fit. Untick the box, or turn exams back on in the bank's settings.");
        return;
      }
      await startRun({ bank: id, name, qs }, $("mockMin").value, how);
    }
    async function startRun(what, clock, how) {
      const k = Date.now().toString(36), id = what.bank, minutes = Math.min(300, Math.max(0, Math.round(Number(clock)) || 0));
      if (!(await trySave(() => keepDoc("m:" + k, { ...what, at: new Date().toISOString(), picks: {}, minutes })))) return;
      goTo(runHash(id, k, what.s));
      if (how === "print") printMock(id, k);
    }
    // On paper: the questions as they stand, with room for a mark, and no answers.
    async function printMock(id, k) {
      const m = kept()["m:" + k], page = $("printed");
      page.replaceChildren(el("h1", "", banks.get(id).info.bank.name + ", " + m.name), el("p", "", [tn(m.qs.length, "{n} question", "{n} questions"), m.minutes ? tn(m.minutes, "{n} minute", "{n} minutes") : ""].filter(Boolean).join(", ")));
      for (const [n, qid] of m.qs.entries()) {
        const q = qAt(id, qid);
        if (!q) continue;
        const box = el("section", "pq");
        box.dir = way(q);
        if (q.lead) box.append(el("p", "", q.lead));
        box.append(el("h2", "", n + 1 + ". " + q.t));
        for (const name of q.pic || []) {
          const img = el("img"), at = await banks.picture(id, name);
          if (!at) continue;
          img.src = at;
          await img.decode().catch(() => { /* printed without it */ });
          box.append(img);
        }
        for (const [i, o] of q.o.entries()) {
          const p = el("p", "", letter(q, i) + ". "), words = el("bdi", "", o);
          p.append(words);
          box.append(p);
        }
        if (q.fresh) box.append(el("p", "", t("Written by Claude") + ". " + t("Not from an exam.")));
        page.append(box);
      }
      window.print();
    }

    // ---- Taking one ----
    let ticking = 0;
    const leftOf = (m) => Math.max(0, Date.parse(m.at) + m.minutes * 60000 - Date.now());
    const clockText = (ms) => { const s = Math.ceil(ms / 1000), two = (n) => String(n).padStart(2, "0"); return Math.floor(s / 60) + ":" + two(s % 60); };
    function runClock(k) {
      clearInterval(ticking);
      const m = kept()["m:" + k];
      if (!m || m.ended || !m.minutes) return;
      const showClock = () => {
        const box = $("mockClock"), left = leftOf(m);
        if (!box) return clearInterval(ticking);
        box.textContent = left ? clockText(left) : t("Time's up");
        box.classList.toggle("late", left < 300000);
      };
      showClock();
      ticking = setInterval(showClock, 1000);
    }
    async function mockPage(id, k) {
      const file = banks.get(id), m = kept()["m:" + k], s = m && m.bank === id && examOfRun(m), up = s ? ["#prep/" + id + "/exam/" + s, m.name] : ["#prep/" + id + "/mock", t("Mock exam")];
      if (!m || m.bank !== id) return { title: t("Exam not found"), up, html: "" };
      const qs = m.qs.map((q) => qAt(id, q)).filter(Boolean), n = Object.keys(m.picks).length;
      const head = { title: m.name, up, sub: file.info.bank.name };
      if (m.ended && m.checked) return { ...head, ...(await checkedPage(id, k, m, qs)) };
      const over = !!m.ended;
      const mockOption = (q) => (text, i) => (over ? plainOption(q, (x) => (m.picks[q.id] === x ? "sel" : ""))(text, i) : `<button type="button" class="opt ${m.picks[q.id] === i ? "sel" : ""}" data-prep="mpick" data-v="${i}" data-qn="${esc(q.id)}" data-m="${esc(k)}" aria-pressed="${m.picks[q.id] === i}"><i>${esc(letter(q, i))}</i><bdi>${esc(text)}</bdi></button>`);
      return {
        ...head, ready: () => runClock(k),
        html: `${over ? `<section class="pend"><p class="big">${t("You ended this exam.")}</p><p>${tn(qs.length - n, "{n} question has no answer from you.", "{n} questions have no answer from you.")}</p><div class="eq">${doButton("mcheck", t("Check my answers"), { v: k, cls: "act go" })}${doButton("mprint", t("Print it"), { v: k })}</div></section>` : `<div class="mbar"><span><b id="mockN2">${n}</b> ${t("of {n} answered", { n: qs.length })}</span>${m.minutes ? `<b id="mockClock" role="timer"></b>` : ""}${doButton("mend", t("End exam"), { v: k, cls: "act go" })}</div>`}
${qs.map((q, i) => `<section class="qcard" id="m-${esc(q.id)}"><div class="qtop"><b>${t("Question {n}", { n: i + 1 })}</b></div>${questionHtml(q, mockOption(q))}${q.fresh ? `<p class="qfoot"><span>${kit.fresh.TAG}</span><span>${t("Not from an exam.")}</span></p>` : ""}</section>`).join("")}
${over ? "" : `<div class="eq">${doButton("mend", t("End exam"), { v: k, cls: "act go" })}${doButton("mprint", t("Print it"), { v: k })}</div>`}`,
      };
    }
    async function checkedPage(id, k, m, qs) {
      const answers = await banks.answers(id), s = B.scoreOf(qs.filter((q) => !q.fresh).map((q) => q.id), m.picks, answers), mine = ownOf(qs, m.picks), of = s.right.length + s.wrong.length, file = banks.get(id);
      const by = {};
      for (const [list, key] of [[[...s.right, ...mine.right], "right"], [[...s.wrong, ...mine.wrong], "wrong"]]) for (const q of list) { const x = qs.find((y) => y.id === q).topic || ""; (by[x] = by[x] || { right: 0, wrong: 0 })[key]++; }
      const topics = Object.entries(by).filter(([, x]) => x.wrong).sort((a, b) => b[1].wrong - a[1].wrong);
      const own = mine.right.length + mine.wrong.length, card = async (q) => {
        const ok = okOf(q, answers), pick = m.picks[q.id], how = [...s.right, ...mine.right].includes(q.id) ? "yes" : [...s.wrong, ...mine.wrong].includes(q.id) ? "no" : "", state = (did(id)(q.id) || {}).s;
        return `<section class="qcard"><div class="qtop"><b>${t("Question {n}", { n: m.qs.indexOf(q.id) + 1 })}</b><small class="verdict ${how}">${how === "yes" ? t("Right") : how === "no" ? (pick == null ? t("Not answered") : t("Not this one")) : t("Nothing official to check against")}</small></div>${questionHtml(q, plainOption(q, (n) => [pick === n ? "sel" : "", ok && ok.includes(n) ? "yes" : ok && pick === n ? "no" : ""].join(" ")))}${await answerFor(id, q, answers, { pick })}${how ? "" : `<div class="eq markit" role="group" aria-label="${t("How did it go?")}">${doButton("mmark", t("Missed"), { v: "missed", more: ` data-qn="${esc(q.id)}" data-bank="${esc(id)}" aria-pressed="${state === "missed"}"` })}${doButton("mmark", t("Right", { _: "mine" }), { v: "done", more: ` data-qn="${esc(q.id)}" data-bank="${esc(id)}" aria-pressed="${state === "done"}"` })}</div>`}${q.fresh ? "" : kit.prog.slipRow(id, q.id)}<p class="qfoot">${footOf(id, q)}</p></section>`;
      };
      const cardGroup = async (words, list) => (list.length ? `<section>${heading(words, String(list.length))}${(await Promise.all(qs.filter((q) => list.includes(q.id)).map(card))).join("")}</section>` : "");
      return {
        stats: own && !of ? null : [[of ? Math.round((s.right.length / of) * 100) + "%" : "0", t("score")], [s.right.length, t("right")], [s.wrong.length, t("not right")]],
        html: `<section class="pend">${of || !own ? `<p class="big">${own ? t("Real exams: {a} of {b}", { a: s.right.length, b: of }) : t("{a} right out of {b}", { a: s.right.length, b: of })}</p>` : ""}${own ? `<p class="big">${t("Written by Claude: {a} of {b}", { a: mine.right.length, b: own })}</p>` : ""}${s.open.length ? `<p>${tn(s.open.length, "{n} question has nothing official to check against, so it isn't in the score.", "{n} questions have nothing official to check against, so they aren't in the score.")}</p>` : ""}${topics.length ? `<p>${t("To work on: {list}", { list: topics.slice(0, 3).map(([x, c]) => `<bdi>${esc(topicName(file, x))}</bdi> (${c.wrong})`).join(", ") })}</p>` : ""}<div class="eq">${s.wrong.length ? bankLink(id, "/go/missed", t("Questions you missed"), "act go") : ""}${doButton("mprint", t("Print it"), { v: k })}${doButton("mdrop", examOfRun(m) ? t("Remove this attempt") : t("Remove this mock"), { v: k, cls: "act warn" })}</div></section>${await cardGroup(t("Not right"), [...s.wrong, ...mine.wrong])}${await cardGroup(t("Nothing official to check against"), s.open)}${await cardGroup(t("Right"), [...s.right, ...mine.right])}`,
      };
    }

    // How the ones Claude wrote went, apart from the real ones.
    const ownOf = (qs, picks) => { const its = qs.filter((q) => q.fresh), good = (q) => picks[q.id] === q.pick; return { right: its.filter(good).map((q) => q.id), wrong: its.filter((q) => !good(q)).map((q) => q.id) }; };
    const does = {
      mtopics: (v, b) => {
        const weak = v === "weak" ? B.weakTopics(mixUnits(b.form.dataset.bank), did(b.form.dataset.bank)).slice(0, WEAKEST).map((x) => x.id) : [];
        for (const x of topicBoxes()) x.checked = v === "all" || (v === "swap" ? !x.checked : weak.includes(x.value));
        showMix();
      },
      // Drawn in place, so the page stays where it is.
      mpick: async (v, b) => {
        const k = b.dataset.m, m = kept()["m:" + k], n = Number(v), picks = { ...m.picks };
        if (picks[b.dataset.qn] === n) delete picks[b.dataset.qn];
        else picks[b.dataset.qn] = n;
        if (!(await trySave(() => changeMock(k, { picks })))) return;
        for (const x of b.parentNode.children) {
          const on = picks[b.dataset.qn] === Number(x.dataset.v);
          x.classList.toggle("sel", on);
          x.setAttribute("aria-pressed", on);
        }
        $("mockN2").textContent = Object.keys(picks).length;
      },
      mend: async (k) => {
        const m = kept()["m:" + k], blank = m.qs.length - Object.keys(m.picks).length;
        if (blank && !(await sure({ title: t("End the exam?"), text: tn(blank, "{n} question has no answer yet.", "{n} questions have no answer yet."), yes: t("End exam"), no: t("Keep going") }))) return;
        if (await trySave(() => changeMock(k, { ended: new Date().toISOString() }))) {
          // An exam saved for later has been seen now, so practice has it from here on.
          const { saved } = bankAbout(m.bank), left = Object.fromEntries(Object.entries(saved || {}).filter(([s, on]) => on && !B.listQuestions(banks.get(m.bank), (q) => q.s === s).every((q) => B.isMisread(q) || m.qs.includes(q.id))));
          if (saved) await trySave(() => setAbout(m.bank, { saved: left }));
          drawPrep(1);
          settleTasks();
        }
      },
      mcheck: async (k) => {
        const m = kept()["m:" + k], qs = m.qs.map((q) => qAt(m.bank, q)).filter(Boolean), s = B.scoreOf(qs.filter((q) => !q.fresh).map((q) => q.id), m.picks, await banks.answers(m.bank)), own = ownOf(qs, m.picks);
        for (const q of [...s.right, ...own.right]) await markQ(m.bank, q, true);
        for (const q of [...s.wrong, ...own.wrong]) await markQ(m.bank, q, false);
        if (!(await trySave(() => changeMock(k, { checked: { right: s.right.length, wrong: s.wrong.length, open: s.open.length, ...(own.right.length + own.wrong.length ? { own: { right: own.right.length, wrong: own.wrong.length } } : {}) } })))) return;
        drawPrep(1);
        if (examOfRun(m)) kit.past.checked(m.bank, examOfRun(m));
      },
      mmark: async (v, b) => { await markQ(b.dataset.bank, b.dataset.qn, v === "done"); drawPrep(); },
      mprint: (k) => printMock(kept()["m:" + k].bank, k),
      mdrop: async (k) => {
        const m = kept()["m:" + k], s = examOfRun(m);
        if (!(await trySave(() => unwrite("m:" + k)))) return;
        tasks.toast(s ? t("Attempt removed.") : t("Mock removed."), async () => { await keepDoc("m:" + k, m); drawPrep(); });
        goTo("#prep/" + m.bank + (s ? "/exam/" + s : "/mock"));
      },
    };
    const formChanged = (x) => !!x.closest("#mockForm") && (showMix(), true);
    return { of, clockText, runsOf, startRun, runHash, scoreText, mockWhen, MINUTES, start: mockStart, page: mockPage, does, begin: beginMock, changed: formChanged };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createMocks = createMocks;
})();
