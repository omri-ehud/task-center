// The past exams of a question bank, on window.TaskCenter.createPastExams:
// the list of them, a page for each, and what ties one to the same exam on a
// course's exam page. practice.js shows the pages:
//
//   #prep/<bank>/exams                      every exam the questions came from
//   #prep/<bank>/exam/<sitting>             about one: taking it, what's missing in it, saving it for later
//   #prep/<bank>/exam/<sitting>/<attempt>   taking it, on mock.js's page
//
// A real exam isn't a mock: a mock is only a person's own mix. An attempt is
// practice/m:<id> with `s`, the sitting (mock.js).
//
// b:<bank>.past is { <sitting>: the id of the same exam among the course's pastExams, or "" when a person said it's none }.
// The app only suggests a pair. Once a person confirmed it, Check my answers ticks that exam there, and fills its score in
// if the box is empty and at least ENOUGH of the questions have something official to check against.
(function () {
  const ENOUGH = 0.8, FEW = 12;

  function createPastExams(kit) {
    const { t, tn, esc, $, sure, banks, B, tasks, bankAbout, setAbout, trySave, did, examOf, upTo, bankLink, rowLink, heading, way, mocks } = kit;
    const R = window.TaskCenter.examRead;
    const isKept = (id, s) => !!(bankAbout(id).saved || {})[s];
    const canCheck = (q) => (q.has || []).some((f) => f !== "student");
    // What taking it asks: all its questions, without the ones that may have been read wrong, unless the person wants those too.
    const sheetOf = (id, s) => B.listQuestions(banks.get(id), (q) => q.s === s && (!B.isMisread(q) || !!bankAbout(id).unsure));
    // How many of an exam's questions the person already met in practice, here or in another exam that asked the same.
    function practised(id, qs) {
      const units = B.unitsOf(B.listQuestions(banks.get(id))), met = new Set(units.filter((u) => B.stateOf(u, did(id)) !== "new").flatMap((u) => u.all.map((q) => q.id)));
      return qs.filter((q) => met.has(q.id)).length;
    }
    const percent = ({ right, wrong }) => Math.round((right / (right + wrong)) * 100) + "%";

    // ---- The list ----
    function standing(id, s) {
      const runs = mocks.runsOf(id, s), last = runs.find((m) => m.checked);
      if (runs.some((m) => !m.ended)) return t("Not finished");
      if (last) return last.checked.right + last.checked.wrong ? `<b>${percent(last.checked)}</b>` : t("Taken");
      return runs.length ? t("Not checked yet") : isKept(id, s) ? t("Saved for later") : t("Not taken");
    }
    function examLine(id, x) {
      const qs = sheetOf(id, x.id), n = practised(id, qs), can = qs.filter(canCheck).length, lost = B.gapsIn(banks.get(id), x.id).length;
      const notes = [tn(qs.length, "{n} question", "{n} questions"), lost ? tn(lost, "{n} missing", "{n} missing") : "", !can ? t("no official answers") : "", n && !mocks.runsOf(id, x.id).length ? tn(n, "{n} already practised", "{n} already practised") : ""].filter(Boolean);
      return `<a class="prow" href="#prep/${esc(id)}/exam/${esc(x.id)}"><b dir="auto">${esc(x.name)}<small>${notes.join(", ")}</small></b><small>${standing(id, x.id)}</small>${kit.arrow}</a>`;
    }
    function shelfPage(id) {
      const file = banks.get(id), exams = B.examsOf(file).filter((x) => sheetOf(id, x.id).length), done = exams.filter((x) => mocks.runsOf(id, x.id).some((m) => m.ended)).length;
      const loose = B.listQuestions(file).filter((q) => q.loose).length;
      return {
        title: t("Past exams"), sub: file.info.bank.name, up: upTo(id), stats: exams.length ? [[exams.length, t("exams")], [done, t("taken", { _: "exams" })]] : [],
        html: `<p class="hint">${t("The real exams your questions came from. Press one to take it.")}</p><section>${exams.map((x) => examLine(id, x)).join("") || `<p class="empty">${t("No exams yet.")}</p>`}<div class="eq">${bankLink(id, "/addfiles", t("Add exam files"))}</div></section>${loose ? `<section>${heading(t("Exam not certain"))}<p class="hint">${tn(loose, "Nobody knows for sure which exam {n} question is from. It's in practice and mock exams, and in no past exam.", "Nobody knows for sure which exam {n} questions are from. They're in practice and mock exams, and in no past exam.")}</p>${kit.making.toPlace(id).length ? `<div class="eq">${bankLink(id, "/check", t("Check the guesses"))}</div>` : ""}</section>` : ""}`,
      };
    }

    // ---- About one exam ----
    const inWords = (list) => (list.length > 1 ? t("{list} and {n}", { list: list.slice(0, -1).join(", "), n: list[list.length - 1] }) : String(list[0]));
    function notesOf(id, x, qs) {
      const file = banks.get(id), lost = B.gapsIn(file, x.id), can = qs.filter(canCheck).length, part = qs.filter((q) => q.gap).length, unsure = B.listQuestions(file, (q) => q.s === x.id).length - qs.length;
      return [
        [x.made ? t("Written down from memory.") : "", lost.length ? tn(lost.length, "Question {list} is missing, so it's shorter than the real exam.", "Questions {list} are missing, so it's shorter than the real exam.", { list: lost.length > FEW ? lost.slice(0, FEW).join(", ") + "…" : inWords(lost) }) : ""].filter(Boolean).join(" "),
        part ? tn(part, "{n} question has a part missing in the source.", "{n} questions have a part missing in the source.") : "",
        !can ? t("It has no official answers, so there's no score. You mark the questions yourself at the end.") : can < qs.length ? t("Only {a} of its {b} questions have an official answer. The rest aren't in the score, and you mark them yourself.", { a: can, b: qs.length }) : "",
        // For one that's saved, the check page has none of them yet.
        unsure ? tn(unsure, "{n} question may have been read wrong, so it's left out.", "{n} questions may have been read wrong, so they're left out.") + (isKept(id, x.id) ? "" : " " + bankLink(id, "/check", t("Check the questions"), "lk")) : "",
      ].filter(Boolean);
    }
    function examPage(id, s) {
      const file = banks.get(id), x = B.examsOf(file).find((e) => e.id === s), up = ["#prep/" + id + "/exams", t("Past exams")];
      if (!x) return { title: t("Exam not found"), up, html: "" };
      const qs = sheetOf(id, s), runs = mocks.runsOf(id, s), open = runs.find((m) => !m.ended), kept = isKept(id, s), can = qs.filter(canCheck).length, theirs = coursePast(id), pair = theirs.find((p) => p.id === (bankAbout(id).past || {})[s]);
      const aboutRow = (words, value, small = "") => `<div class="prow"><b>${words}${small ? `<small>${small}</small>` : ""}</b><small>${value}</small></div>`, safe = (u) => (/^https?:/i.test(u || "") ? u : ""), away = (u, words) => (safe(u) ? `<a class="act" target="_blank" rel="noopener noreferrer" href="${esc(u)}">${words}</a>` : "");
      const files = pair ? away(pair.url, t("Exam file")) + away(pair.answers, t("Answers file")) : "", stateWords = { done: t("Right", { _: "mine" }), missed: t("Missed"), new: t("Not tried") };
      const units = B.unitsOf(B.listQuestions(file)), stateHere = (q) => stateWords[B.stateOf(units.find((u) => u.all.some((y) => y.id === q.id)), did(id))];
      return {
        title: x.name, sub: file.info.bank.name, up,
        html: `${notesOf(id, x, qs).map((n) => `<p class="examnote">${n}</p>`).join("")}
${open ? `<section class="pend"><p class="big">${t("You're in the middle of it.")}</p><div class="eq"><a class="act go" href="${esc(mocks.runHash(id, open.id, s))}">${t("Go on with it")}</a></div></section>` : qs.length ? `<form id="takeForm" class="stack pform" data-bank="${esc(id)}" data-sit="${esc(s)}"><label><span>${t("Minutes, 0 for no clock")}</span><input type="number" id="takeMin" min="0" max="300" value="${mocks.MINUTES}" inputmode="numeric"></label><p class="hint">${t("No answers show until you end the exam and press Check my answers.")}</p><div class="eq"><button type="submit" class="act go" value="start">${t("Take this exam")}</button><button type="submit" class="act" value="print">${t("Print it")}</button></div></form>` : `<p class="empty">${t("No questions yet.")}</p>`}
${runs.length ? `<section>${heading(t("Your attempts"))}${runs.map((m) => rowLink(mocks.runHash(id, m.id, s), mocks.mockWhen(m.at), mocks.scoreText(m))).join("")}</section>` : ""}
<section>${heading(t("About this exam"))}${aboutRow(t("Questions"), String(qs.length))}${aboutRow(t("Can be scored"), t("{a} of {b}", { a: can, b: qs.length }), t("With an official key or a highlighted copy"))}${aboutRow(t("Already practised"), t("{a} of {b}", { a: practised(id, qs), b: qs.length }), t("Here, or in another exam that asked the same"))}
<label class="swl"><span><b>${t("Save it for later")}</b><small>${t("Its questions stay out of practice, mock exams and the lists until you take it.")}</small></span><input type="checkbox" class="sw" id="xSave" data-save="${esc(s)}" data-bank="${esc(id)}"${kept ? " checked" : ""}></label></section>
${theirs.length ? `<section>${heading(t("On the course's exam page"))}<div class="pform stack"><label><span>${t("The same exam there")}</span><select id="xPair" data-bank="${esc(id)}" data-sit="${esc(s)}"><option value="">${t("None")}</option>${theirs.map((p) => `<option value="${esc(p.id)}"${pair === p ? " selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label><p class="hint">${t("Once you check your answers, it's ticked there. Its score is filled in if the box is empty and most of the questions can be scored.")}</p></div>${files ? `<div class="eq">${files}</div>` : ""}</section>` : ""}
${kept ? `<p class="hint">${t("Its questions show here after you take it.")}</p>` : `<details class="sheet"><summary><b>${t("Its questions")}</b><small>${tn(qs.length, "{n} question", "{n} questions")}</small></summary>${qs.map((q) => `<a class="qrow" href="#prep/${esc(id)}/q/${esc(q.id)}"><b dir="${way(q)}">${q.n ? q.n + ". " : ""}${esc(q.t)}</b><small>${stateHere(q)}</small></a>`).join("")}</details>`}`,
      };
    }
    async function takeIt(form, how) {
      const { bank: id, sit: s } = form.dataset, { name } = banks.get(id).sittings[s], clock = $("takeMin").value;
      if (isKept(id, s) && !(await sure({ title: t("Take {e} now?", { e: name }), text: t("It's saved for later. Once you end it, its questions join practice and the lists."), yes: t("Take it now"), no: t("Not yet") }))) return;
      await mocks.startRun({ bank: id, name, s, qs: sheetOf(id, s).map((q) => q.id) }, clock, how);
    }

    // ---- With the course's exam page ----
    const coursePast = (id) => { const x = examOf(id); return x ? tasks.pastExams(x.id) : []; };
    // What the app thinks is the same exam, for the ones nobody answered about: [{ bank, s, name, past }].
    function guesses(id) {
      const answered = bankAbout(id).past || {}, taken = new Set(Object.values(answered)), file = banks.get(id);
      const open = B.examsOf(file).filter((x) => answered[x.id] === undefined), theirs = coursePast(id).filter((p) => !taken.has(p.id));
      return R.pairPast(open, theirs).map(([x, past]) => ({ bank: id, s: x.id, name: x.name, past }));
    }
    const banksOf = (examId) => banks.list().filter((b) => bankAbout(b.id).exam === examId).map((b) => b.id);
    function sameForm(examId) {
      const all = banksOf(examId).flatMap(guesses);
      return all.length ? `<form class="card xbank xoffer" id="sameForm"><h2>${tn(all.length, "Is this the same exam?", "Are these the same exams?")}</h2><p>${t("They look alike by their dates. A connected exam can be taken from here, and its score is filled in for you.")}</p>${all.map((g) => `<label class="pref"><input type="checkbox" checked data-same="${esc(JSON.stringify([g.bank, g.s, g.past.id]))}"><span><bdi>${esc(g.past.title)}</bdi><small>${t("In your bank: {e}", { e: `<bdi>${esc(g.name)}</bdi>` })}</small></span></label>`).join("")}<div class="eq"><button type="submit" class="act go">${t("Connect the checked ones")}</button></div></form>` : "";
    }
    // The way from a past exam's row on the course's page to its page here.
    function pastLink(examId, pastId) {
      for (const id of banksOf(examId)) {
        const [s] = Object.entries(bankAbout(id).past || {}).find(([s, p]) => p === pastId && banks.get(id).sittings[s]) || [];
        if (s) return bankLink(id, "/exam/" + esc(s), mocks.runsOf(id, s).length ? t("Your attempts") : t("Take this exam"), "lk mk");
      }
      return "";
    }
    async function setPairs(list, said) {
      const was = new Map(list.map(([id]) => [id, bankAbout(id).past]));
      const ok = await trySave(async () => { for (const [id, s, p] of list) await setAbout(id, { past: { ...bankAbout(id).past, [s]: p } }); });
      if (!ok) return;
      if (said) tasks.toast(said, async () => { for (const [id, past] of was) await setAbout(id, { past: past || {} }); });
      for (const [id, s, p] of list) if (p) await fillIn(id, s);
    }
    // The first attempt that was checked gives the score, and one that's there already stays.
    async function fillIn(id, s) {
      const p = (bankAbout(id).past || {})[s], first = mocks.runsOf(id, s).filter((m) => m.checked).pop(), here = p && coursePast(id).find((x) => x.id === p);
      if (!here || !first) return;
      const { right, wrong, open } = first.checked, of = right + wrong, score = of && of / (of + open) >= ENOUGH ? Math.round((right / of) * 100) : null;
      const undo = await tasks.fillPast(p, score);
      if (undo) tasks.toast(undo.scored ? t("Ticked on the course's exam page, with the score {n}.", { n: score }) : t("Ticked on the course's exam page."), undo.back);
    }

    const pastChanged = (x) => {
      if (x.id !== "xPair") return false;
      const { bank: id, sit: s } = x.dataset, others = Object.entries(bankAbout(id).past || {}).filter(([k, p]) => p === x.value && p && k !== s).map(([k]) => [id, k, ""]);
      setPairs([...others, [id, s, x.value]], x.value ? t("Connected.") : "");
      return true;
    };
    const pastSent = (form, how) => form.id === "takeForm" && (takeIt(form, how), true);
    $("exPast").addEventListener("submit", (e) => {
      if (e.target.id !== "sameForm") return;
      e.preventDefault();
      setPairs([...e.target.querySelectorAll("[data-same]")].map((b) => { const [id, s, p] = JSON.parse(b.dataset.same); return [id, s, b.checked ? p : ""]; }), t("Saved"));
    });
    // The exam to suggest for a prep task: one that's saved for later before the others, newest first, and none that was taken.
    const toTake = (id) => B.examsOf(banks.get(id)).filter((x) => sheetOf(id, x.id).length && !mocks.runsOf(id, x.id).length).sort((a, b) => isKept(id, b.id) - isKept(id, a.id))[0];
    return { pages: { exams: shelfPage, exam: (id, s, k) => (k ? mocks.page(id, k) : examPage(id, s)) }, changed: pastChanged, sent: pastSent, checked: fillIn, sameForm, pastLink, toTake };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createPastExams = createPastExams;
})();
