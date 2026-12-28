// Mock exams, on window.TaskCenter.createMocks: making one, taking it, checking
// it and printing it. practice.js gives it the pages under #prep/<bank>/mock
// and the pieces they share.
//
// A mock is the store's practice/m:<id>: { bank, at, name, qs: [ids], picks:
// { <question>: option }, minutes, ended, checked: { right, wrong, open } }.
// Until it's ended nothing about the answers is even read, and then only "Check my
// answers" reads them. A student's guess never counts (bank.js scoreOf).
(function () {
  const SIZE = 30, MINUTES = 90;

  function createMocks(kit) {
    const { t, tn, esc, el, $, sure, LOC, banks, B, tasks, kept, did, bankAbout, setAbout, keepDoc, unwrite, trySave, openQs, topicName, bankLink, doButton, rowLink, heading, letter, way, sitLine, questionHtml, plainOption, mat, markQ, drawPrep, goTo, settleTasks } = kit;
    const of = (id) => Object.entries(kept()).filter(([k, m]) => k.startsWith("m:") && m.bank === id).map(([k, m]) => ({ ...m, id: k.slice(2) })).sort((a, b) => (a.at < b.at ? 1 : -1));
    const mockWhen = (iso) => new Date(iso).toLocaleDateString(LOC, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const changeMock = (k, c) => keepDoc("m:" + k, { ...kept()["m:" + k], ...c });
    const scoreText = (m) => (!m.ended ? t("Not finished") : !m.checked ? t("Not checked yet") : t("{a} of {b}", { a: m.checked.right, b: m.checked.right + m.checked.wrong }));

    // ---- Making one ----
    function mockStart(id) {
      const file = banks.get(id), saved = bankAbout(id).saved || {}, open = openQs(id), units = B.unitsOf(open), withKey = units.filter((u) => u.all.some(hasKey)).length, had = of(id);
      const sits = Object.entries(file.sittings).sort((a, b) => !!saved[b[0]] - !!saved[a[0]] || (b[1].n || 0) - (a[1].n || 0));
      return {
        title: t("Mock exam"), sub: file.info.bank.name, up: ["#prep/" + id, file.info.bank.name],
        html: `<form id="mockForm" class="stack pform" data-bank="${esc(id)}"><label><span>${t("Questions")}</span><select id="mockFrom"><option value="">${t("A mix, by how often each topic is asked")}</option>${sits.map(([k, s]) => `<option value="${esc(k)}">${esc(s.name)}${saved[k] ? ", " + t("saved for a mock") : ""}</option>`).join("")}</select></label>
<label id="mockNBox"><span>${t("How many")}</span><input type="number" id="mockN" min="5" max="100" value="${Math.min(SIZE, units.length)}" inputmode="numeric"></label>
<label class="pref" id="mockKeyBox"><input type="checkbox" id="mockKey"><span>${tn(withKey, "Only questions with an answer to check against ({n})", "Only questions with an answer to check against ({n})")}</span></label>
<label><span>${t("Minutes, 0 for no clock")}</span><input type="number" id="mockMin" min="0" max="300" value="${MINUTES}" inputmode="numeric"></label>
<p class="hint">${t("No answers show until you end the exam and press Check my answers.")}</p><div class="eq"><button type="submit" class="act go" value="start">${t("Start")}</button><button type="submit" class="act" value="print">${t("Print it")}</button></div><p class="msg" id="mockMsg" role="status"></p></form>
${had.length ? `<section>${heading(t("Your mock exams"))}${had.map((m) => rowLink("#prep/" + id + "/mock/" + m.id, m.name, `${esc(mockWhen(m.at))}, ${scoreText(m)}`)).join("")}</section>` : ""}`,
      };
    }
    const hasKey = (q) => (q.has || []).some((f) => f !== "student");
    function pickQuestions(id) {
      const file = banks.get(id), from = $("mockFrom").value;
      if (from) return { name: file.sittings[from].name, qs: B.listQuestions(file, (q) => q.s === from && (!B.isMisread(q) || bankAbout(id).unsure)).map((q) => q.id) };
      const open = openQs(id), only = $("mockKey").checked, recent = open.filter((q) => B.isRecent(file, q.s));
      // With only checked questions, a repeat is asked in the version that has an answer.
      const units = B.unitsOf(only ? open.filter(hasKey) : open), n = Math.min(100, Math.max(1, Math.round(Number($("mockN").value)) || SIZE));
      return { name: t("Mixed mock"), qs: B.mockOf(units, recent.length ? recent : open, n) };
    }
    async function beginMock(form, how) {
      const id = form.dataset.bank, { name, qs } = pickQuestions(id), minutes = Math.min(300, Math.max(0, Math.round(Number($("mockMin").value)) || 0));
      if (!qs.length) {
        $("mockMsg").textContent = t("No questions fit. Untick the box, or turn sittings back on in the bank's settings.");
        return;
      }
      const k = Date.now().toString(36);
      if (!(await trySave(() => keepDoc("m:" + k, { bank: id, at: new Date().toISOString(), name, qs, picks: {}, minutes })))) return;
      goTo("#prep/" + id + "/mock/" + k);
      if (how === "print") printMock(id, k);
    }
    // On paper: the questions as they stand, with room for a mark, and no answers.
    async function printMock(id, k) {
      const file = banks.get(id), m = kept()["m:" + k], page = $("printed");
      page.replaceChildren(el("h1", "", file.info.bank.name + ", " + m.name), el("p", "", [tn(m.qs.length, "{n} question", "{n} questions"), m.minutes ? tn(m.minutes, "{n} minute", "{n} minutes") : ""].filter(Boolean).join(", ")));
      for (const [n, qid] of m.qs.entries()) {
        const q = file.questions[qid];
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
      const file = banks.get(id), m = kept()["m:" + k], up = ["#prep/" + id + "/mock", t("Mock exam")];
      if (!m || m.bank !== id) return { title: t("Mock not found"), up, html: "" };
      const qs = m.qs.filter((q) => file.questions[q]).map((q) => ({ ...file.questions[q], id: q })), n = Object.keys(m.picks).length;
      const head = { title: m.name, up, sub: file.info.bank.name };
      if (m.ended && m.checked) return { ...head, ...(await checkedPage(id, k, m, qs)) };
      const over = !!m.ended;
      const mockOption = (q) => (text, i) => (over ? plainOption(q, (x) => (m.picks[q.id] === x ? "sel" : ""))(text, i) : `<button type="button" class="opt ${m.picks[q.id] === i ? "sel" : ""}" data-prep="mpick" data-v="${i}" data-qn="${esc(q.id)}" data-m="${esc(k)}" aria-pressed="${m.picks[q.id] === i}"><i>${esc(letter(q, i))}</i><bdi>${esc(text)}</bdi></button>`);
      return {
        ...head, ready: () => runClock(k),
        html: `${over ? `<section class="pend"><p class="big">${t("You ended this exam.")}</p><p>${tn(qs.length - n, "{n} question has no answer from you.", "{n} questions have no answer from you.")}</p><div class="eq">${doButton("mcheck", t("Check my answers"), { v: k, cls: "act go" })}${doButton("mprint", t("Print it"), { v: k })}</div></section>` : `<div class="mbar"><span><b id="mockN2">${n}</b> ${t("of {n} answered", { n: qs.length })}</span>${m.minutes ? `<b id="mockClock" role="timer"></b>` : ""}${doButton("mend", t("End exam"), { v: k, cls: "act go" })}</div>`}
${qs.map((q, i) => `<section class="qcard" id="m-${esc(q.id)}"><div class="qtop"><b>${t("Question {n}", { n: i + 1 })}</b></div>${questionHtml(q, mockOption(q))}</section>`).join("")}
${over ? "" : `<div class="eq">${doButton("mend", t("End exam"), { v: k, cls: "act go" })}${doButton("mprint", t("Print it"), { v: k })}</div>`}`,
      };
    }
    async function checkedPage(id, k, m, qs) {
      const answers = await banks.answers(id), s = B.scoreOf(qs.map((q) => q.id), m.picks, answers), of = s.right.length + s.wrong.length, file = banks.get(id);
      const by = {};
      for (const [list, key] of [[s.right, "right"], [s.wrong, "wrong"]]) for (const q of list) { const x = file.questions[q].topic || ""; (by[x] = by[x] || { right: 0, wrong: 0 })[key]++; }
      const topics = Object.entries(by).filter(([, x]) => x.wrong).sort((a, b) => b[1].wrong - a[1].wrong);
      const card = async (q) => {
        const ok = B.rightOf(answers[q.id]), pick = m.picks[q.id], how = s.right.includes(q.id) ? "yes" : s.wrong.includes(q.id) ? "no" : "", state = (did(id)(q.id) || {}).s;
        return `<section class="qcard"><div class="qtop"><b>${t("Question {n}", { n: m.qs.indexOf(q.id) + 1 })}</b><small class="verdict ${how}">${how === "yes" ? t("Right") : how === "no" ? (pick == null ? t("Not answered") : t("Not this one")) : t("Nothing official to check against")}</small></div>${questionHtml(q, plainOption(q, (n) => [pick === n ? "sel" : "", ok && ok.includes(n) ? "yes" : ok && pick === n ? "no" : ""].join(" ")))}${await mat.answerHtml(id, q, answers[q.id], { pick })}${how ? "" : `<div class="eq markit" role="group" aria-label="${t("How did it go?")}">${doButton("mmark", t("Missed"), { v: "missed", more: ` data-qn="${esc(q.id)}" data-bank="${esc(id)}" aria-pressed="${state === "missed"}"` })}${doButton("mmark", t("Done"), { v: "done", more: ` data-qn="${esc(q.id)}" data-bank="${esc(id)}" aria-pressed="${state === "done"}"` })}</div>`}<p class="qfoot"><span>${sitLine(file, q)}</span>${bankLink(id, "/q/" + esc(q.id), t("About this question"), "lk")}</p></section>`;
      };
      const cardGroup = async (words, list) => (list.length ? `<section>${heading(words, String(list.length))}${(await Promise.all(qs.filter((q) => list.includes(q.id)).map(card))).join("")}</section>` : "");
      return {
        stats: [[of ? Math.round((s.right.length / of) * 100) + "%" : "0", t("score")], [s.right.length, t("right")], [s.wrong.length, t("not right")]],
        html: `<section class="pend"><p class="big">${t("{a} right out of {b}", { a: s.right.length, b: of })}</p>${s.open.length ? `<p>${tn(s.open.length, "{n} question has nothing official to check against, so it isn't in the score.", "{n} questions have nothing official to check against, so they aren't in the score.")}</p>` : ""}${topics.length ? `<p>${t("To work on: {list}", { list: topics.slice(0, 3).map(([x, c]) => `<bdi>${esc(topicName(file, x))}</bdi> (${c.wrong})`).join(", ") })}</p>` : ""}<div class="eq">${s.wrong.length ? bankLink(id, "/go/missed", t("Questions you missed"), "act go") : ""}${doButton("mprint", t("Print it"), { v: k })}${doButton("mdrop", t("Remove this mock"), { v: k, cls: "act warn" })}</div></section>${await cardGroup(t("Not right"), s.wrong)}${await cardGroup(t("Nothing official to check against"), s.open)}${await cardGroup(t("Right"), s.right)}`,
      };
    }

    const does = {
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
          // A sitting saved for a mock has been seen now, so practice has it from here on.
          const { saved } = bankAbout(m.bank), left = Object.fromEntries(Object.entries(saved || {}).filter(([s, on]) => on && !B.listQuestions(banks.get(m.bank), (q) => q.s === s).every((q) => B.isMisread(q) || m.qs.includes(q.id))));
          if (saved) await trySave(() => setAbout(m.bank, { saved: left }));
          drawPrep(1);
          settleTasks();
        }
      },
      mcheck: async (k) => {
        const m = kept()["m:" + k], s = B.scoreOf(m.qs.filter((q) => banks.get(m.bank).questions[q]), m.picks, await banks.answers(m.bank));
        for (const q of s.right) await markQ(m.bank, q, true);
        for (const q of s.wrong) await markQ(m.bank, q, false);
        if (await trySave(() => changeMock(k, { checked: { right: s.right.length, wrong: s.wrong.length, open: s.open.length } }))) drawPrep(1);
      },
      mmark: async (v, b) => { await markQ(b.dataset.bank, b.dataset.qn, v === "done"); drawPrep(); },
      mprint: (k) => printMock(kept()["m:" + k].bank, k),
      mdrop: async (k) => {
        const m = kept()["m:" + k];
        if (!(await trySave(() => unwrite("m:" + k)))) return;
        tasks.toast(t("Mock removed."), async () => { await keepDoc("m:" + k, m); drawPrep(); });
        goTo("#prep/" + m.bank + "/mock");
      },
    };
    return { of, clockText, start: mockStart, page: mockPage, does, begin: beginMock };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createMocks = createMocks;
})();
