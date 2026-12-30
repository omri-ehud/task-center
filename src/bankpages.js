// The other pages of a question bank, on window.TaskCenter.createBankPages: the
// list of its questions, statistics, the answer sheet, its settings, adding and
// fixing a question, and opening a bank from its files. practice.js shows
// them under #prep/<bank>/<name> and has the pieces they share.
//
// Statistics work from the questions file alone. The list reads the answers only
// to know where Claude's proposal differs, and shows none of them. The answer
// sheet reads a sitting's answers only when it's opened there.
(function () {
  const SHOW = 40, COUNTKEY = "task-center-bank-counts"; // whether the counts over the list are open, on this device

  function createBankPages(kit) {
    const { i18n, t, tn, esc, $, download, sure, root, banks, B, tasks, FROM, did, bankAbout, setAbout, trySave, bankLink, openQs, sitOn, showPrefs, isHeld, isSure, slug, upTo, making, topicName, toExam, doButton, rowLink, heading, way, sitLine, givenHtml, mat, drawPrep, goTo } = kit, { material: M, bankjoin: J } = window.TaskCenter, { raw, shared, together } = kit;
    const { options, sortButton, topicsOf, topicSelect, topicPicks, hasTopic, SORTS } = kit;
    const newestFirst = (file) => Object.entries(file.sittings).sort((a, b) => (b[1].n || 0) - (a[1].n || 0));

    // ---- All questions ----
    const blank = { bank: "", topic: null, sit: "", state: "", all: false, sort: ["recent"], find: "", max: SHOW };
    let look = blank, contested = new Set(); // contested: where Claude's proposal isn't the supplied answer
    function questionRows(id) {
      const file = banks.get(id), list = B.listQuestions(file, (q) => (look.sit ? q.s === look.sit : sitOn(id, file, q.s) && !isHeld(id, q)) && isSure(id, q)), units = B.unitsOf(list), words = look.find.toLocaleLowerCase();
      // Repeats count over the whole bank, also when one sitting is open. An exam saved for later doesn't show in them.
      const every = new Map(B.unitsOf(B.listQuestions(file, (q) => q.s === look.sit || !isHeld(id, q))).flatMap((u) => u.all.map((q) => [q.id, u.times]))), asked = (u) => every.get(u.q.id);
      const differs = (q) => contested.has(q.id);
      const holds = (q) => (look.state !== "differs" || differs(q)) && hasTopic(look.topic, q.topic) && (!words || [q.t, q.lead, ...q.o].join(" ").toLocaleLowerCase().includes(words));
      const rows = look.state === "differs" ? units.filter((u) => u.all.some(differs)).map((u) => ({ ...u, q: u.all.find(differs) })) : units.filter((u) => (look.state === "again" ? (look.sit ? asked(u) : u.times) > 1 : !look.state || B.stateOf(u, did(id)) === look.state));
      // A question that repeats is one row, its newest wording, or with `all` a row for each time it was asked.
      const fits = look.all ? rows.flatMap((u) => u.all.filter(holds).map((q) => ({ ...u, q }))) : rows.filter((u) => hasTopic(look.topic, u.q.topic) && u.all.some((q) => holds({ ...q, topic: u.q.topic })));
      const out = B.sortUnits(fits, look.sort, { file, did: did(id), asked, turn: new Map(list.map((q, n) => [q.id, n])) });
      const STATE = { done: t("Right", { _: "mine" }), missed: t("Missed"), new: "" };
      const questionRow = (u) => { const n = asked(u), s = STATE[B.stateOf(u, did(id))]; return `<a class="qrow" href="#prep/${esc(id)}/q/${esc(u.q.id)}"><b dir="${way(u.q)}">${esc(u.q.t)}</b><span class="qtags"><span class="kind" dir="auto">${esc(topicName(file, u.q.topic))}</span>${n > 1 ? `<small>${tn(n, "Asked in {n} exam", "Asked in {n} exams")}</small>` : ""}${s ? `<small>${s}</small>` : ""}</span><small>${sitLine(file, u.q)}</small></a>`; };
      return `<p class="hint" role="status">${tn(out.length, "{n} question", "{n} questions")}${look.sort.join() === "recent" ? "" : " · " + look.sort.map((x) => SORTS()[x]).join(", ")}</p>${out.slice(0, look.max).map(questionRow).join("") || `<p class="empty">${look.topic && !look.topic.length ? t("No topic is checked. Check one to see its questions.") : t("No question fits.")}</p>`}${out.length > look.max ? `<div class="eq">${doButton("lmore", t("Show more"))}</div>` : ""}`;
    }
    // How many questions the whole bank has, and whose answers. Only counts, so they include an exam saved for later.
    async function countsHtml(id) {
      const n = B.answerCounts(B.listQuestions(banks.get(id)), await banks.proposals(id)), num = (x) => i18n.number(x);
      const numberRow = (words, note, x, cls = "") => `<div class="prow${cls}"><b>${words}${note ? `<small>${note}</small>` : ""}</b><strong>${num(x)}</strong></div>`;
      const whose = [[t("Official"), t("The course's key or a highlighted copy"), n.by.official, true], [t("Made by Claude"), t("Proposals, not official"), n.by.claude, true], [t("Suggested by students"), t("Came with the exam, not official"), n.by.student], [t("Your proposals"), "", n.by.me]];
      let isOpen = false;
      try { isOpen = localStorage.getItem(COUNTKEY) === "1"; } catch { /* storage is off: closed */ }
      return `<details class="sheet qcounts" id="qCounts"${isOpen ? " open" : ""}><summary><b>${t("The bank in numbers")}</b><small>${tn(n.all, "{n} question", "{n} questions")}</small></summary><div>${numberRow(t("All questions"), t("The whole bank, with exams saved for later"), n.all)}${numberRow(t("Different questions"), t("One that came back counts once"), n.units)}${numberRow(t("Different questions with an answer"), "", n.answered)}${whose.filter(([, , x, always]) => x || always).map(([words, note, x]) => numberRow(words, note, x, " under")).join("")}</div></details>`;
    }
    root.addEventListener("toggle", (e) => {
      if (e.target.id !== "qCounts") return;
      try { localStorage.setItem(COUNTKEY, e.target.open ? "1" : ""); } catch { /* storage is off: it's closed next time */ }
    }, true);
    // An exam saved for later doesn't count, so the choice doesn't tell of one.
    async function contestedIn(id) {
      if (showPrefs().proposed === false) return new Set();
      const [{ claude }, answers] = await Promise.all([banks.proposals(id), banks.answers(id)]);
      return new Set(B.listQuestions(banks.get(id), (q) => !isHeld(id, q)).map((q) => q.id).filter((k) => B.disagrees(claude[k], answers[k])));
    }
    async function listPage(id) {
      if (look.bank !== id) look = { ...blank, bank: id };
      const file = banks.get(id);
      contested = await contestedIn(id);
      if (look.state === "differs" && !contested.size) look = { ...look, state: "" };
      return {
        title: t("All questions"), sub: file.info.bank.name, up: upTo(id),
        html: `${await countsHtml(id)}<form class="pfilt" id="lookForm"><label class="find"><span>${t("Search the questions")}</span><input type="search" id="qFind" dir="auto" autocomplete="off" value="${esc(look.find)}"></label>
<label><span>${t("Topic")}</span>${topicSelect('id="qTopic"', topicsOf(file, B.listQuestions(file)), look.topic)}</label>
<label><span>${t("Exam")}</span><select id="qSit">${options([["", t("All exams")], ...newestFirst(file).filter(([k]) => !(bankAbout(id).saved || {})[k]).map(([k, s]) => [k, s.name])], look.sit)}</select></label>
<div class="qshow"><label><span>${t("Show")}</span><select id="qState">${options([["", t("All of them")], ["new", t("Not tried")], ["missed", t("Missed")], ["done", t("Right", { _: "mine" })], ["again", t("Asked more than once")], ...(contested.size ? [["differs", t("Claude disagrees")]] : [])], look.state)}</select></label>${sortButton('id="qSort"', SORTS(), look.sort)}</div>
<label class="pref"><input type="checkbox" id="qOnce"${look.all ? "" : " checked"}><span>${t("Hide repeated questions")}</span></label>${making.unsure(id) ? `<label class="pref"><input type="checkbox" id="qUnsure" data-bank="${esc(id)}"${bankAbout(id).unsure ? " checked" : ""}><span>${tn(making.unsure(id), "Show the {n} unsure question, here and in practice", "Show the {n} unsure questions, here and in practice")}</span></label>` : ""}</form><div id="qRows" data-bank="${esc(id)}">${questionRows(id)}</div>`,
      };
    }
    const redrawRows = () => { $("qRows").innerHTML = questionRows(look.bank); };

    // ---- Statistics ----
    // A count opens the questions behind it.
    const openList = (words, change) => doButton("lgo", words, { cls: "lk", v: JSON.stringify(change) });
    function stats(id) {
      const file = banks.get(id), qs = openQs(id), s = B.statsOf(file, qs), pct = (x) => Math.round(x * 100) + "%", total = qs.length;
      const sits = newestFirst(file).filter(([k]) => qs.some((q) => q.s === k)).reverse(), most = Math.max(1, ...s.topics.flatMap((x) => x.by.map((b) => b.n)));
      const heatCell = (x, k) => { const { n } = x.by.find((b) => b.id === k); return `<td data-heat="${n ? Math.ceil((n / most) * 4) : 0}">${n || ""}</td>`; };
      const moved = s.topics.filter((x) => Math.abs(x.is - x.was) >= 0.04).sort((a, b) => Math.abs(b.is - b.was) - Math.abs(a.is - a.was));
      const thin = s.topics.filter((x) => x.units <= 3), part = (x) => t("{n} of {m}, {p}", { n: x.length, m: total, p: pct(total ? x.length / total : 0) });
      const again = s.seen.slice(1).reverse();
      return {
        title: t("Statistics"), sub: file.info.bank.name, up: upTo(id), stats: [[total, t("questions")], [s.units.length, t("different ones")], [s.repeats.length, t("came back")]],
        html: `<section>${heading(t("Most repeated"), t("counted once in each exam"))}${s.repeats.slice(0, 12).map((u) => `<a class="qrow" href="#prep/${esc(id)}/q/${esc(u.q.id)}"><b dir="${way(u.q)}">${esc(u.q.t)}</b><small>${tn(u.times, "{n} past exam", "{n} past exams")}${u.all.some((q) => q.w) ? ", " + t("some reworded") : ""}</small></a>`).join("") || `<p class="empty">${t("Nothing came back so far.")}</p>`}${s.repeats.length > 12 ? `<div class="eq">${openList(tn(s.repeats.length, "See all {n}", "See all {n}"), { state: "again", sort: ["asked"] })}</div>` : ""}</section>
<section>${heading(t("Topics by exam"), t("how many questions each had"))}<div class="heatbox" tabindex="0" role="group" aria-label="${t("Topics by exam")}"><table class="heat"><thead><tr><th scope="col">${t("Topic")}</th>${sits.map(([, x]) => `<th scope="col"><span dir="auto">${esc(x.name)}</span></th>`).join("")}<th scope="col">${t("All")}</th></tr></thead><tbody>${s.topics.filter((x) => x.qs.length).map((x) => `<tr><th scope="row"><button type="button" class="lk" data-prep="lgo" data-v="${esc(JSON.stringify({ topic: x.id }))}" dir="auto">${esc(x.name)}</button></th>${sits.map(([k]) => heatCell(x, k)).join("")}<td><b>${x.qs.length}</b></td></tr>`).join("")}</tbody></table></div></section>
<section>${heading(t("How much came back"), t("questions that were asked before"))}${again.length ? again.map((x) => `<div class="prow tall"><b dir="auto">${esc(x.name)}</b><small>${t("{a} of {b}", { a: x.again.length, b: x.qs.length })}</small>${kit.barLine(x.again.length, x.qs.length)}</div>`).join("") : `<p class="empty">${t("It takes two exams with a known year.")}</p>`}</section>
<section>${heading(t("Topics that changed"), t("older exams against newer ones"))}${moved.length ? moved.map((x) => `<div class="prow"><b dir="auto">${esc(x.name)}</b><small>${t("{a} before, {b} lately", { a: pct(x.was), b: pct(x.is) })}</small></div>`).join("") : `<p class="empty">${t("None of them moved much.")}</p>`}</section>
<section>${heading(t("Kinds of questions"))}<div class="prow"><b>${t("Ask what isn't so")}</b><small>${part(s.kinds.neg)}</small></div><div class="prow"><b>${t("Tell of a patient or a case")}</b><small>${part(s.kinds.clin)}</small></div><div class="prow"><b>${t("Have a picture")}</b><small>${part(s.kinds.pic)}</small></div></section>
${thin.length ? `<section>${heading(t("Topics with few questions"), t("study these from the material"))}${thin.map((x) => `<div class="prow"><b dir="auto">${esc(x.name)}</b><small>${tn(x.units, "{n} different question", "{n} different questions")}</small></div>`).join("")}</section>` : ""}`,
      };
    }

    // ---- The answer sheet ----
    function answers(id) {
      const file = banks.get(id), saved = bankAbout(id).saved || {};
      return {
        title: t("Answer sheet"), sub: file.info.bank.name, up: upTo(id),
        html: `<p class="hint">${t("Copied from the source, and each says where it's from. Opening an exam shows all its answers.")}</p>${newestFirst(file).map(([k, s]) => { const qs = B.listQuestions(file, (q) => q.s === k), n = qs.filter((q) => (q.has || []).length).length; return `<details class="sheet" data-sheet="${esc(k)}" data-bank="${esc(id)}"><summary><b dir="auto">${esc(s.name)}</b><small>${saved[k] ? t("Saved for later") + ", " : ""}${t("{a} of {b} with an answer", { a: n, b: qs.length })}</small></summary><div></div></details>`; }).join("")}`,
      };
    }
    root.addEventListener("toggle", async (e) => {
      const d = e.target;
      if (!d.matches("[data-sheet]")) return;
      const id = d.dataset.bank, file = banks.get(id), box = d.querySelector("div");
      if (!d.open) return box.replaceChildren(); // closed, they're off the page again
      // One saved for later gives only what was supplied.
      const got = await banks.answers(id), isSaved = (bankAbout(id).saved || {})[d.dataset.sheet];
      box.innerHTML = (await Promise.all(B.listQuestions(file, (q) => q.s === d.dataset.sheet).map(async (q) => `<div class="srow"><b>${q.n || ""}</b><div><a href="#prep/${esc(id)}/q/${esc(q.id)}" dir="${way(q)}">${esc(q.t)}</a>${isSaved ? givenHtml(q, got[q.id]) : await mat.answerHtml(id, q, got[q.id], { quiet: true })}</div></div>`))).join("");
    }, true);

    // ---- A bank's settings ----
    async function setPage(id) {
      const file = banks.get(id), report = await banks.aside.get(id + "/.made"), a = bankAbout(id), hasMore = Object.keys((await banks.material(id)).docs).length > 0, exams = tasks.isOn("exams") ? tasks.exams() : [], recent = file.info.bank.recent;
      const sw = (name, words, on, note) => `<label class="swl"><span><b>${words}</b>${note ? `<small>${note}</small>` : ""}</span><input type="checkbox" class="sw" id="${name}" data-bank="${esc(id)}"${on ? " checked" : ""}></label>`;
      const linked = exams.find((x) => x.id === a.exam);
      const which = (recent ? sw("bRecent", t("Only {y} and later", { y: `<bdi>${esc(recent)}</bdi>` }), a.recent, t("Practice, mock exams and statistics leave the older ones out.")) : "") + (Object.values(file.sittings).some((s) => s.made) ? sw("bAgain", t("Exams written down from memory"), !a.noAgain, t("Their wording may be a little off.")) : "");
      return {
        title: t("Bank settings"), sub: file.info.bank.name, up: upTo(id),
        html: `<div class="card"><div class="stack"><label><span>${t("Name")}</span><input type="text" id="bName" dir="auto" maxlength="80"${together.mayName(id) ? "" : " disabled"} value="${esc(file.info.bank.name)}" data-bank="${esc(id)}"></label>
${exams.length ? `<label><span>${t("Exam")}</span><select id="bExam" data-bank="${esc(id)}">${options([["", t("No exam from my tasks")], ...exams.map((x) => [x.id, x.title])], a.exam || "")}</select></label>` : ""}
${linked ? "" : `<label><span>${t("Exam date")}</span><input type="date" id="bDate" value="${esc(a.date || "")}" data-bank="${esc(id)}"></label>`}</div></div>
${linked ? `<section>${heading(t("Prep tasks"))}${rowLink(toExam(linked), linked.title, t("Suggested on the exam's page"))}</section>` : ""}
${which || together.mineRow(id) ? `<section>${heading(t("What to practise"))}${which ? `<div class="card">${which}</div>` : ""}${together.mineRow(id)}</section>` : ""}
<section>${heading(t("Past exams"))}${rowLink("#prep/" + id + "/exams", t("Past exams"), t("Take one, or save it for later"))}</section>
<section>${heading(t("Questions and files"))}${rowLink("#prep/" + id + "/addfiles", t("Add exam files"), t("New exams, or answers for the ones here"))}${rowLink("#prep/" + id + "/add", t("Add a question"), "")}${rowLink("#prep/" + id + "/topics", t("Topics"), t("Change the list and sort the questions"))}${report ? rowLink("#prep/" + id + "/made", t("How it was made"), t("What was read from each file")) : ""}${making.claude.setRow(id)}<div class="eq">${doButton("outq", t("Save the questions as a file"), { v: id })}${doButton("outa", t("Save the answers as a file"), { v: id })}${hasMore ? doButton("outm", t("Save the course material and proposals"), { v: id }) : ""}</div><p class="hint">${t("Two files, so you can give the questions to someone without the answers.")}</p><div class="eq">${together.shareRow(id) ? bankLink(id, "/share", t("Share this bank")) : ""}${doButton("bdrop", t("Remove this bank"), { v: id, cls: "act warn" })}</div></section>`,
      };
    }

    // ---- Adding and fixing a question ----
    async function addPage(id, k) {
      const file = banks.get(id), q = k && file.questions[k], sits = newestFirst(file), was = q || { t: "", o: ["", "", "", ""], topic: "", s: (sits[0] || [""])[0] };
      const sitName = (file.sittings[was.s] || {}).name || "", name = q ? topicName(file, q.topic) : "";
      // One that was read wrong can have an option missing.
      const spare = !q ? [""] : B.isMisread(q) ? Array(Math.max(1, 4 - q.o.length)).fill("") : [];
      return {
        title: q ? t("Fix a question") : t("Add a question"), sub: file.info.bank.name, up: !q ? upTo(id) : q.doubt ? ["#prep/" + id + "/check", t("Check the questions")] : ["#prep/" + id + "/q/" + k, t("Question {n}", { n: q.n })],
        html: `${q && q.doubt ? await making.sourceHtml(id, k, q) : ""}<form id="addForm" class="stack pform" data-bank="${esc(id)}" data-qn="${esc(k || "")}"><label><span>${t("Question")}</span><textarea id="aText" rows="3" dir="auto" required>${esc(was.t)}</textarea></label>
<fieldset class="aopts"><legend>${t("Options, in the order of the exam")}</legend>${[...was.o, ...spare].map((o, n) => `<label><span class="vh">${t("Option {n}", { n: n + 1 })}</span><input type="text" data-opt dir="auto" value="${esc(o)}" placeholder="${t("Option {n}", { n: n + 1 })}"></label>`).join("")}</fieldset>
${q && file.sittings[q.s].mixed ? `<label><span>${t("Exam")}</span><select id="aExam">${options([["", t("Exam unknown")], ...B.examsOf(file).map((s) => [s.id, s.name])], "")}</select></label>` : ""}<label><span>${t("Topic")}</span><input type="text" id="aTopic" list="aTopics" dir="auto" autocomplete="off" value="${esc(q && q.topic ? name : "")}"></label><datalist id="aTopics">${B.inTurn(file).map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist>
${q ? "" : `<label><span>${t("Exam and session")}</span><input type="text" id="aSit" list="aSits" dir="auto" autocomplete="off" value="${esc(sitName)}" placeholder="${t("Such as 2025, first session")}" required></label><datalist id="aSits">${[...sits.map(([, s]) => s.name), ...(sits.some(([, s]) => s.mixed) ? [] : [t("Exam unknown")])].map((s) => `<option value="${esc(s)}">`).join("")}</datalist><p class="hint">${t("If you don't know, write Exam unknown.")}</p>
<label><span>${t("Its answer")}</span><select id="aPick"><option value="">${t("I don't have it")}</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n - 1}">${t("Option {n}", { n })}</option>`).join("")}</select></label><label><span>${t("Where the answer is from")}</span><select id="aFrom">${options(Object.entries(FROM), "official")}</select></label>`}
<label><span>${t("Same question as")}</span><select id="aSame">${options([["", t("None")], ...sameAs(file, k)], (q && q.g) || "")}</select></label>
<p class="eerr" id="aErr" role="alert"></p><div class="eq"><button type="submit" class="act go">${q ? t("Save") : t("Add")}</button></div>${q && together.mayRemove(id, k) ? `<div class="eq">${doButton("qdrop", t("Remove this question"), { v: k, cls: "act warn", more: ` data-bank="${esc(id)}"` })}</div>` : ""}</form>`,
      };
    }
    // Each repeat group, and each question with no group, by its newest wording. A question's own is its group's id.
    const sameAs = (file, k) => B.unitsOf(B.listQuestions(file)).filter((u) => !(u.all.length === 1 && u.q.id === k)).map((u) => [u.q.g || "q:" + u.q.id, u.q.t.slice(0, 90)]);
    // A new one is named after its words, so two people who add the same exam or topic to a shared bank add one.
    const idFor = (map, name, first) => Object.keys(map).find((x) => map[x].name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()) || first + "-" + J.hashOf(name.toLocaleLowerCase());
    // What the form says is read before it's saved, since the save waits its turn and the page may be gone by then.
    const readForm = (form) => ({ text: $("aText").value.trim(), o: [...form.querySelectorAll("[data-opt]")].map((x) => x.value.trim()).filter(Boolean), topic: $("aTopic").value.trim(), same: $("aSame").value, exam: $("aExam") && $("aExam").value });
    function putQuestion(f, { text, o, topic, same, exam }, k) {
      const q = f.questions[k] || {};
      if (topic) {
        const at = idFor(f.topics, topic, "t");
        if (!f.topics[at]) f.topics[at] = { name: topic, n: 1 + Math.max(0, ...Object.values(f.topics).map((x) => x.n)) };
        q.topic = at;
      } else delete q.topic;
      if (q.t && !B.isMisread(q) && (q.t !== text || JSON.stringify(q.o) !== JSON.stringify(o)) && !q.was) q.was = { t: q.t, o: q.o };
      Object.assign(q, { t: text, o });
      if (k && exam) B.placeIn(f, k, exam);
      if (same.startsWith("q:")) {
        const other = same.slice(2);
        q.g = f.questions[other].g = "g-" + other;
      } else if (same) q.g = same;
      else delete q.g;
      f.questions[k] = q;
      return q;
    }
    async function saveQuestion(form) {
      const { bank: id, qn: k } = form.dataset, file = banks.get(id), said = readForm(form), o = [...form.querySelectorAll("[data-opt]")].filter((x) => x.value.trim()), wrong = (words) => { $("aErr").textContent = words; };
      if (!$("aText").value.trim()) return wrong(t("Write the question first."));
      if (k && B.isMisread(file.questions[k])) return making.fixed(id, k, o.map((x) => x.value.trim()), (f) => putQuestion(f, said, k));
      if (k) {
        // An answer names an option by its place, so taking one away could make it name another.
        if (o.length !== file.questions[k].o.length && (file.questions[k].has || []).length) return wrong(t("This question has an answer, so it keeps as many options as it has."));
        if (await trySave(() => banks.whole(id, ({ questions: f, proposals }) => { const was = f.questions[k].o; delete putQuestion(f, said, k).doubt; M.refitProposals(proposals, k, was, said.o); }), t("Saved"))) goTo("#prep/" + id + (file.questions[k].doubt ? "/check" : "/q/" + k));
        return;
      }
      const sit = $("aSit").value.trim(), pick = $("aPick").value;
      if (!sit) return wrong(t("Say which exam it's from."));
      if (pick !== "" && Number(pick) >= o.length) return wrong(t("The answer is an option you didn't write."));
      const s = idFor(file.sittings, sit, "s"), key = s + "-" + Date.now().toString(36), from = $("aFrom").value;
      const ok = await trySave(() => banks.edit(id, (f) => {
        if (!f.sittings[s]) {
          const year = (/\d{4}(?:-\d\d)?/.exec(sit) || [""])[0];
          f.sittings[s] = { name: sit, ...(sit === t("Exam unknown") ? { mixed: true } : {}), ...(year ? { year, n: 1 + Math.max(0, ...Object.values(f.sittings).map((x) => x.n || 0)) } : {}) };
        }
        const q = putQuestion(f, said, key);
        q.s = s;
        q.n = 1 + Math.max(0, ...Object.values(f.questions).filter((x) => x.s === s && x !== q).map((x) => x.n));
        if (pick !== "") q.has = [from];
      }, pick === "" ? null : (a) => { a[key] = { given: [{ from, pick: [Number(pick)] }] }; }), t("Question added."));
      if (!ok) return;
      await drawPrep();
      $("aText").focus();
    }

    // ---- A bank from its files ----
    // Started on an exam's page, the bank is connected to that exam.
    const openPage = (examId) => ({
      title: t("Open a bank file"), up: kit.upFrom(kit.examNamed(examId)),
      html: `<div class="pform"><p>${t("Choose the questions file, and the answers, pictures and course material too if you have them. Nothing leaves this device unless sync is on, and then it goes to your own private repo.")}</p><label class="act go file">${t("Choose files")}<input type="file" id="bFiles" data-exam="${esc((kit.examNamed(examId) || {}).id || "")}" multiple accept=".json,.png,.jpg,.webp,application/json,image/*"></label><p class="msg" id="bMsg" role="status"></p></div>`,
    });
    async function openFiles(files, exam) {
      const fileSay = (words) => { $("bMsg").textContent = words; $("bMsg").classList.add("bad"); }, pictures = {}, sides = [];
      let questions = null, answers = null, material, proposals, fresh;
      try {
        for (const f of files) {
          if (/\.(png|jpg|webp)$/.test(f.name)) { pictures[f.name] = new Uint8Array(await f.arrayBuffer()); continue; }
          const got = JSON.parse(await f.text());
          if (got.recs) sides.push(got);
          else if (got.questions) questions = got;
          else if (got.answers) answers = got;
          else if (got.material && got.proposals) ({ material, proposals, fresh } = got);
        }
      } catch (e) { return fileSay(t("That isn't a bank file.")); }
      if (sides.length) { const why = await together.takeFiles(sides, exam); return why ? fileSay(why) : undefined; }
      if (!questions) return fileSay(t("Choose the questions file too."));
      const bad = [...B.checkQuestions(questions), ...(answers ? B.checkAnswers(answers, questions) : []), ...(material ? M.checkMaterial(material) : []), ...(proposals ? M.checkProposals(proposals, questions, material) : []), ...(fresh ? window.TaskCenter.fresh.checkFresh(fresh, questions, material) : [])];
      if (bad.length) return fileSay(t("This file can't be used: {why}", { why: bad.slice(0, 3).join(", ") }));
      // The same bank again takes the place of the one here, after asking.
      const same = banks.list().find((b) => b.name === questions.info.bank.name);
      // On a shared one, what the file doesn't have would go from everyone's.
      if (same && raw.shared(same.id).it.code) return fileSay(t("You share a bank with this name. Rename it first, or open files that were saved to share."));
      if (same && !(await sure({ title: t("Replace {b}?", { b: same.name }), text: t("You already have a bank with this name. Its questions and answers are replaced, and what you practised stays."), yes: t("Replace"), no: t("Cancel") }))) return;
      const id = same ? same.id : slug(questions.info.bank.name);
      // What each question says about its answer is true only with the answers here.
      for (const [k, q] of Object.entries(questions.questions)) {
        const has = answers ? B.kindsOf(answers.answers[k]) : [];
        if (has.length) q.has = has;
        else delete q.has;
      }
      if (await trySave(() => banks.put(id, { questions, answers: answers ? answers.answers : {}, pictures, material, proposals, fresh }), tn(Object.keys(questions.questions).length, "{n} question added.", "{n} questions added.")) && (!exam || (await trySave(() => setAbout(id, { exam }))))) goTo("#prep/" + id);
    }

    // ---- What's pressed, typed and sent ----
    const does = {
      lmore: () => { look.max += SHOW; redrawRows(); },
      lgo: (v) => { const id = location.hash.split("/")[1]; look = { ...blank, bank: id, ...JSON.parse(v) }; goTo("#prep/" + id + "/list"); },
      outq: (id) => download(id + "-questions.json", "application/json", JSON.stringify(raw.get(id), null, 1)),
      outm: async (id) => {
        // One about a question that was removed since would keep the file from opening.
        const { questions } = banks.get(id), proposals = Object.fromEntries(Object.entries(await banks.proposals(id)).map(([who, all]) => [who, Object.fromEntries(Object.entries(all).filter(([k]) => questions[k]))]));
        download(id + "-material.json", "application/json", JSON.stringify({ material: await banks.material(id), proposals, ...(Object.keys(raw.fresh(id).qs).length ? { fresh: { ...raw.fresh(id), wait: {} } } : {}) }, null, 1));
      },
      outa: async (id) => download(id + "-answers.json", "application/json", JSON.stringify({ answers: await banks.answers(id) }, null, 1)),
      bdrop: async (id) => {
        const b = banks.list().find((x) => x.id === id);
        if (!(await sure({ title: t("Remove {b}?", { b: b.name }), text: tn(b.n, "This removes its {n} question and the answers, on all your devices.", "This removes its {n} questions and the answers, on all your devices."), yes: t("Remove"), no: t("Keep it") }))) return;
        let undo;
        if (!(await trySave(async () => { await shared.letGo(id); undo = await banks.remove(id); }))) return;
        goTo("#prep/banks");
        tasks.toast(t("Bank removed."), undo);
      },
      qdrop: async (k, b) => {
        const id = b.dataset.bank, q = banks.get(id).questions[k], a = (await banks.answers(id))[k];
        if (!(await trySave(() => banks.edit(id, (f) => { delete f.questions[k]; }, a ? (x) => { delete x[k]; } : null)))) return;
        goTo("#prep/" + id + "/list");
        tasks.toast(t("Question removed."), () => banks.edit(id, (f) => { f.questions[k] = q; }, a ? (x) => { x[k] = a; } : null));
      },
    };
    const LOOK = { qSit: "sit", qState: "state" };
    function pageChanged(x) {
      const id = x.dataset.bank;
      if (LOOK[x.id]) { look = { ...look, [LOOK[x.id]]: x.value, max: SHOW }; redrawRows(); }
      else if (x.id === "qTopic") { look = { ...look, topic: topicPicks(x), max: SHOW }; redrawRows(); }
      else if (x.id === "qSort") { look = { ...look, sort: x.dataset.picks.split(" "), max: SHOW }; redrawRows(); }
      else if (x.id === "qOnce") { look = { ...look, all: !x.checked, max: SHOW }; redrawRows(); }
      else if (x.id === "qUnsure") trySave(() => setAbout(id, { unsure: x.checked })).then(redrawRows);
      else if (x.id === "bFiles") openFiles([...x.files], x.dataset.exam).finally(() => { x.value = ""; });
      else if (x.id === "bName") { if (x.value.trim()) trySave(() => banks.edit(id, (f) => { f.info.bank.name = x.value.trim(); }), t("Saved")); }
      else if (x.id === "bExam") trySave(() => setAbout(id, { exam: x.value })).then(() => drawPrep());
      else if (x.id === "bDate") trySave(() => setAbout(id, { date: x.value }), t("Saved"));
      else if (x.id === "bRecent") trySave(() => setAbout(id, { recent: x.checked }));
      else if (x.id === "bAgain") trySave(() => setAbout(id, { noAgain: !x.checked }));
      else if (x.dataset.save) trySave(() => setAbout(id, { saved: { ...bankAbout(id).saved, [x.dataset.save]: x.checked } }));
    }
    function pageTyped(x) {
      if (x.id !== "qFind") return;
      look = { ...look, find: x.value.trim(), max: SHOW };
      redrawRows();
    }
    async function sent(form) {
      if (form.id === "addForm") return saveQuestion(form);
    }
    return { list: listPage, stats, answers, set: setPage, add: addPage, open: openPage, does, changed: pageChanged, typed: pageTyped, sent };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createBankPages = createBankPages;
})();
