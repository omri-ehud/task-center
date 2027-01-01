// The pages of the new questions Claude wrote for a bank (fresh.js), on window.TaskCenter.createFreshPages. practice.js shows them:
//   fresh            how they're going, by topic, and what was asked for
//   fresh/ask        asking for more, and what's on its way
//   fresh/<set>      one set: its questions, with the answers folded
// They're practised on the ordinary pages under go/claude~ (all), go/claude~<topic> and go/claude~~<set>. Everywhere one shows,
// it says it's by Claude and not from an exam, where an exam's name would stand.
//
// In the store's practice/b:<bank>:
//   fresh  { on: they're in normal practice too, mine: only the ones this person asked for,
//            ask: { step: 1 while they're written or 2 while they're solved, chat: true in an ordinary chat, branch, at, key: what
//                   fresh.json's `wait` is locked with, order: { topics, n, want }, left, qs: how many } }
//
// Asking goes the way askprops.js does, twice: a branch in the private repo and a link that opens Claude there. In an ordinary chat
// it's a file to attach, and the answer is opened or pasted here. Nothing of an exam that's saved for later is sent.
(function () {
  const START = 10, FEWEST = 2, LOOK_EVERY = 45000, STYLE = 3, STYLE_MOST = 12, MISSED_MOST = 10, ALL = "claude~";

  function createFreshPages(kit) {
    const { t, tn, esc, $, el, i18n, sure, sync, raw, banks, B, did, bankAbout, setAbout, trySave, tasks, openQs, isHeld, isUnsure, topicName, together, mat, making, mistakes, upTo, heading, barLine, triedLine, triedBar, statsHead, bankLink, doButton, rowLink, options, dots, questionHtml, plainOption, letter, way, download, drawPrep, goTo, pageHere, bankHere } = kit;
    const TC = window.TaskCenter, F = TC.fresh, { repo } = sync, { locks, handover: { blocksIn } } = TC;
    const freshAbout = (id) => bankAbout(id).fresh || {}, setFresh = (id, change) => setAbout(id, { fresh: { ...freshAbout(id), ...change } });
    const NAME = t("Claude's questions"), TAG = `<span class="srctag"><span>${t("Written by Claude")}</span></span>`;

    // ---- The questions ----
    const setsOf = (id) => Object.entries(raw.fresh(id).sets).map(([k, s]) => ({ ...s, id: k })).sort((a, b) => b.at - a.at);
    // Who asked for a set in a shared bank, or "" for this person.
    const askerOf = (id, set) => { const s = raw.shared(id), who = (s.marks["fs/" + set] || [])[0]; return s.it.code && who && who !== s.it.me ? who : ""; };
    const oneQ = (id, k) => { const x = raw.fresh(id).qs[k]; return x && { ...x, id: k, fresh: true, has: ["fresh"] }; };
    const allQs = (id) => Object.keys(raw.fresh(id).qs).map((k) => oneQ(id, k)).filter((q) => !freshAbout(id).mine || !askerOf(id, q.set));
    // What there is to practise: not the ones somebody reported, until that's settled.
    const isAway = (id, k) => { const x = raw.fresh(id).qs[k]; return !!x && mistakes.isOut(id, "m_" + k, x); };
    const openFresh = (id) => allQs(id).filter((q) => !isAway(id, q.id));
    const unitsHere = (id, fits = () => true) => B.unitsOf(openFresh(id).filter(fits));
    const isFresh = (what) => what.startsWith(ALL);
    // The ones a run is about, by what stands in its address.
    const unitsFor = (id, what) => { const w = what.slice(ALL.length); return unitsHere(id, (q) => !w || (w[0] === "~" ? q.set === w.slice(1) : (q.topic || "-") === w)); };
    const setDay = (s) => i18n.date(new Date(s.at), { day: "numeric", month: "long" });
    function runNames(id, what) {
      const w = what.slice(ALL.length), s = w[0] === "~" && raw.fresh(id).sets[w.slice(1)];
      return { title: s ? setDay(s) : w && w[0] !== "~" ? topicName(banks.get(id), w) : NAME, up: s ? ["#prep/" + id + "/fresh/" + w.slice(1), setDay(s)] : ["#prep/" + id + "/fresh", NAME] };
    }
    // Claude's own among the real ones that weren't tried yet, spread evenly, so neither kind waits for the other to end.
    function spreadIn(real, own) {
      const all = [...real.map((u, i) => [u, (i + 1) / real.length]), ...own.map((u, i) => [u, (i + 1) / own.length])];
      return all.sort((a, b) => a[1] - b[1]).map(([u]) => u);
    }

    // Under a question of Claude's, before it's answered and after.
    function footHtml(id, q) {
      const who = askerOf(id, q.set), x = raw.fresh(id).qs[q.id];
      return [TAG, t("Not from an exam.") + (who ? " " + esc(t("Asked for by {who}.", { who: together.whoName(id, who) })) : ""), mistakes.line(id, "m_" + q.id, x), dots([mistakes.choice("m_" + q.id), ...(together.mayDrop(id, q.id) ? [["frdrop", q.id, t("Remove this question")]] : [])])];
    }
    async function ownAnswerHtml(id, q, { pick = null } = {}) {
      const m = await banks.material(id), wrong = q.o.map((_, n) => n).filter((n) => n !== q.pick && q.wrong[n]).sort((a, b) => (b === pick) - (a === pick) || a - b);
      return `<div class="given"><small>${t("Claude's answer, not official")}</small><p dir="${way(q)}"><i>${esc(letter(q, q.pick))}</i> <bdi>${esc(q.o[q.pick])}</bdi></p></div><div class="prop"><div class="by"><small>${t("Why")}</small></div>${mat.wordsHtml(q.text, m)}${wrong.map((n) => `<p dir="${way(q)}"><b>${esc(letter(q, n))}:</b> ${mat.linked(q.wrong[n], m)}</p>`).join("")}${mat.restsOn(id, q, m)}</div>`;
    }

    // ---- The page ----
    const setQs = (id, set) => allQs(id).filter((q) => q.set === set);
    const topicList = (id, topics) => topics.map((x) => topicName(banks.get(id), x)).join(", ");
    async function freshPage(id, more) {
      if (more === "ask") return freshAskPage(id);
      if (more) return freshSetPage(id, more);
      const file = banks.get(id), units = unitsHere(id), { on, mine, ask } = freshAbout(id), s = raw.shared(id), sets = setsOf(id).filter((x) => !mine || !askerOf(id, x.id)), from = [...new Set(units.map((u) => u.q.topic || "-"))];
      const others = setsOf(id).some((x) => askerOf(id, x.id)), tick = (what, words, small, is) => `<label class="pref"><input type="checkbox" data-fresh="${what}" data-bank="${esc(id)}"${is ? " checked" : ""}><span>${words}${small ? `<small>${small}</small>` : ""}</span></label>`;
      const topics = [...B.inTurn(file).map((x) => x.id), "-"].filter((x) => from.includes(x)).map((x) => { const c = B.countUnits(units.filter((u) => (u.q.topic || "-") === x), did(id)); return `<a class="prow tall" href="#prep/${esc(id)}/go/${ALL}${esc(x)}"><b dir="auto">${esc(topicName(file, x))}</b><small>${triedLine(c)}</small>${triedBar(c)}</a>`; }).join("");
      return {
        title: NAME, sub: file.info.bank.name, up: upTo(id), stats: units.length ? statsHead(B.countUnits(units, did(id))) : null,
        html: `<p class="hint">${t("New questions Claude wrote from your course material. None of them was in an exam, and they never count as one.")}</p>
<div class="eq">${units.length ? bankLink(id, "/go/" + ALL, t("Practise them"), "act go") : ""}${bankLink(id, "/fresh/ask", ask ? t("Waiting for Claude") : t("Ask for questions"), units.length ? "act" : "act go")}</div>
${sets.length || others ? tick("on", t("Include them in normal practice"), "", on) : ""}${others ? tick("mine", t("Show only the ones I asked for"), "", mine) : ""}${s.it.code && s.it.owner === s.it.me ? tick("share", t("Share them with everyone on the bank"), t("Theirs come here too. What was shared can't be taken back."), s.without.fresh === false) : ""}
${sets.length ? `<div class="pcols"><section>${heading(t("By topic"))}${topics || `<p class="empty">${t("No questions here.")}</p>`}</section><section>${heading(t("What you asked for"))}${sets.map((x) => { const n = setQs(id, x.id).length, who = askerOf(id, x.id); return `<a class="prow" href="#prep/${esc(id)}/fresh/${esc(x.id)}"><b>${esc(setDay(x))}<small dir="auto">${esc([who ? together.whoName(id, who) : "", topicList(id, x.topics)].filter(Boolean).join(": "))}</small></b><small>${tn(n, "{n} question", "{n} questions")}</small>${kit.arrow}</a>`; }).join("")}</section></div>` : ""}`,
      };
    }
    // How many didn't come in, and why. Never which: one that's close to a question of a saved exam would tell what's in it.
    const LEFT = { held: (n) => tn(n, "{n} because the second Claude answered it otherwise", "{n} because the second Claude answered them otherwise"), close: (n) => tn(n, "{n} too close to a real question", "{n} too close to a real question"), again: (n) => tn(n, "{n} too close to another new one", "{n} too close to another new one"), form: (n) => tn(n, "{n} with something missing or wrong in it", "{n} with something missing or wrong in them") };
    const leftWords = (left) => { const its = Object.entries(LEFT).filter(([k]) => left[k]), n = its.reduce((sum, [k]) => sum + left[k], 0); return n ? tn(n, "{n} was left out: {why}.", "{n} were left out: {why}.", { why: its.map(([k, f]) => f(left[k])).join(", ") }) : ""; };
    async function freshSetPage(id, set) {
      const s = raw.fresh(id).sets[set], base = { title: NAME, sub: banks.get(id).info.bank.name, up: ["#prep/" + id + "/fresh", NAME] };
      if (!s) return { ...base, html: `<p class="empty">${t("No questions here.")}</p>` };
      const qs = setQs(id, set), open = unitsHere(id, (q) => q.set === set), left = leftWords(s.left), mayAll = qs.every((q) => together.mayDrop(id, q.id));
      const oneHtml = async (q) => `<details class="sheet"><summary><b dir="${way(q)}">${esc(q.t)}</b>${isAway(id, q.id) ? `<small>${t("Reported")}</small>` : ""}</summary>${questionHtml(q, plainOption(q))}<details><summary>${t("Show the answer")}</summary>${await ownAnswerHtml(id, q)}</details><p class="qfoot">${footHtml(id, q).filter(Boolean).map((x) => `<span>${x}</span>`).join("")}</p></details>`;
      return {
        ...base, title: setDay(s), stats: open.length ? statsHead(B.countUnits(open, did(id))) : null,
        html: `<p class="hint" dir="auto">${esc(topicList(id, s.topics))}</p>${left ? `<p class="hint">${left}</p>` : ""}<div class="eq">${open.length ? bankLink(id, "/go/" + ALL + "~" + esc(set), t("Practise these"), "act go") : ""}${mayAll ? doButton("frsetdrop", t("Remove this set"), { v: set, cls: "act warn" }) : ""}</div><section>${heading(t("The questions"), String(qs.length))}${(await Promise.all(qs.map(oneHtml))).join("")}</section>`,
      };
    }
    const freshRow = (id) => { const n = allQs(id).length; return rowLink("#prep/" + id + "/fresh", NAME, freshAbout(id).ask ? t("Waiting for Claude") : n ? tn(n, "{n} question", "{n} questions") : t("Ask for new ones")); };

    // ---- Asking ----
    const found = new Map();
    let lookedAt = 0;
    const askSaid = (words) => { if ($("freshMsg")) $("freshMsg").textContent = words; };
    const missedIn = (id, topic) => B.unitsOf(openQs(id)).filter((u) => (u.q.topic || "-") === topic && B.stateOf(u, did(id)) === "missed");
    // The bank's topics with how many different real questions each has, the fewest first.
    const topicsHere = (id) => { const units = B.unitsOf(openQs(id)); return B.inTurn(banks.get(id)).map((x) => ({ id: x.id, name: x.name, n: units.filter((u) => u.q.topic === x.id).length, missed: missedIn(id, x.id).length })).sort((a, b) => a.n - b.n); };
    const fewFirst = (list) => list.slice(0, FEWEST).map((x) => x.id);
    async function freshAskPage(id) {
      const base = { title: t("Ask for questions"), sub: banks.get(id).info.bank.name, up: ["#prep/" + id + "/fresh", NAME] }, { ask } = freshAbout(id);
      if (ask) return waitingPage(id, ask, base);
      if (!Object.keys((await banks.material(id)).docs).length) return { ...base, html: `<p>${t("Claude writes them only from your course material, so add a summary first.")}</p><div class="eq">${bankLink(id, "/addmat", t("Add course material"), "act go")}</div>` };
      const list = topicsHere(id), few = fewFirst(list), quick = (v, words) => doButton("frtopics", words, { v }), n = setsOf(id).length;
      return {
        ...base,
        html: `<form id="freshForm" class="stack pform" novalidate data-bank="${esc(id)}">${list.length ? `<fieldset><legend>${t("Topics")}</legend><div class="eq">${quick("few", t("Fewest real questions"))}${list.some((x) => x.missed) ? quick("missed", t("What I missed")) : ""}${quick("none", t("Uncheck all"))}</div><div class="mtopics">${list.map((x) => `<label class="pref"><input type="checkbox" name="topic" value="${esc(x.id)}" data-missed="${x.missed}"${few.includes(x.id) ? " checked" : ""}><span dir="auto">${esc(x.name)}<small>${tn(x.n, "{n} real question", "{n} real questions")}</small></span></label>`).join("")}</div></fieldset>` : ""}
<label><span>${t("How many")}</span><input type="number" id="freshN" min="1" max="${F.MOST}" value="${START}" inputmode="numeric"></label>${n ? "" : `<p class="hint">${t("Start with a few and look them over before you ask for more.")}</p>`}
<label><span>${t("What they test")}</span><select id="freshWant">${options([["think", t("Mostly understanding")], ["know", t("Mostly remembering")]], "think")}</select></label>
<p class="hint">${t("Claude gets your course material and a few real questions as examples of style, without their answers. Nothing from an exam you saved for later is sent.")}</p><p class="hint">${t("Then a second Claude solves them without seeing the answers, and only the ones where both agree come in.")}</p>${raw.shared(id).it.code && raw.shared(id).without.fresh === false ? `<p class="hint">${t("Everyone on the bank sees them, with your name.")}</p>` : ""}
<p class="eerr" id="freshErr" role="alert"></p><div class="eq">${sync.where ? `<button type="submit" class="act go" value="repo">${t("Send to Claude")}</button>` : ""}<button type="submit" class="act${sync.where ? "" : " go"}" value="chat">${t("Use an ordinary chat")}</button></div><p class="hint">${sync.where ? t("Send to Claude goes through a branch in your private repo and needs Claude Pro or higher. An ordinary chat works with any Claude account.") : t("An ordinary chat works with any Claude account.")}</p></form>`,
      };
    }
    function waitingPage(id, ask, base) {
      const { step, chat, order, qs } = ask, got = found.get(id), n = got ? Object.keys(got.claude).length : 0, bad = got ? got.bad : [], of = step === 1 ? order.n : qs;
      const head = `<section class="pend" role="status"><p class="big">${step === 1 ? t("Step 1 of 2: Claude writes the questions") : t("Step 2 of 2: another Claude solves them")}</p>${step === 2 ? `<p>${tn(qs, "{n} question is written. It comes in if both have the same answer.", "{n} questions are written. The ones with the same answer from both come in.")}</p>` : ""}${n ? `<p>${t("{a} of {b} so far", { a: n, b: of })}</p>` : ""}${barLine(n, of)}</section>`;
      const words = `<p class="msg" id="freshMsg" role="status">${bad.length ? t("Some of what Claude saved can't be used: {why}", { why: esc(bad.slice(0, 3).join(", ")) }) : ""}</p>`, stop = `<div class="eq">${doButton("frstop", t("Stop"), { v: id, cls: "act warn" })}</div>`, partly = step === 1 && n ? doButton("fruse", tn(n, "Go on with the {n} that's fine", "Go on with the {n} that are fine"), { v: id }) : "";
      if (chat) {
        const link = "https://claude.ai/new?q=" + encodeURIComponent(t("Read the attached file {f} and do what it says.", { f: "“" + chatFile(step) + "”" }));
        return { ...base, html: `${head}<ol class="csteps"><li><p>${t("Get the file for Claude.")}</p><div class="eq">${doButton("frget", t("Get the file"), { v: id })}</div></li><li><p>${step === 1 ? t("Open Claude, attach it and press send.") : t("Open a new chat, attach it and press send. In the chat from before, Claude has seen the answers.")}</p><div class="eq"><a class="act" id="freshGo" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${t("Open Claude")}</a></div></li><li><p>${t("Save the file it makes, and open it here.")}</p><div class="eq"><label class="act go file">${t("Open the file")}<input type="file" id="freshBack" accept=".json,.txt,application/json,text/plain"></label></div><details><summary>${t("It wrote it in the chat instead")}</summary><div class="stack"><label><span>${t("Paste its whole answer")}</span><textarea rows="4" dir="ltr" id="freshPaste"></textarea></label><div class="eq">${doButton("frpaste", t("Use it"), { v: id })}</div></div></details></li></ol>${words}<div class="eq">${partly}</div>${stop}` };
      }
      return {
        ...base, ready: () => { if (sync.where && Date.now() - lookedAt > LOOK_EVERY) lookFresh(id).then(() => { if (/\/fresh\/ask$/.test(pageHere())) drawPrep(); }, () => { /* the page says so when it's asked */ }); },
        html: `${head}<ol class="csteps"><li>${step === 1 ? t("Open Claude and press send there. The message is filled in.") : t("Open Claude again and press send. It's a new session, which hasn't seen the answers.")}</li><li>${t("It works by itself, and doesn't tell you the answers.")}</li><li>${step === 1 ? t("Come back here for the second step.") : t("Come back here. The questions go in once it's finished.")}</li></ol><div class="eq"><a class="act go" id="freshGo" href="${sync.where ? esc(making.claude.linkTo(ask)) : "#settings/sync"}"${sync.where ? ' target="_blank" rel="noopener noreferrer"' : ""}>${sync.where ? t("Open Claude") : t("Open Sync")}</a>${doButton("frlook", t("Look now"), { v: id })}${partly}</div>${words}${stop}`,
      };
    }
    const chatFile = (step) => (step === 1 ? t("write questions") : t("solve questions")) + ".txt";

    // What the first session gets. A real question goes along only if nothing like it is in an exam saved for later.
    async function writeParts(id, order) {
      const file = banks.get(id), open = openQs(id), held = new Set(B.listQuestions(raw.get(id), (q) => isHeld(id, q)).map((q) => q.g).filter(Boolean)), mayGo = (q) => !held.has(q.g) && !isUnsure(id, q) && !q.gap && !(q.pic || []).length && q.o.length > 1;
      const units = B.unitsOf(open.filter(mayGo)), inIt = units.filter((u) => !order.topics.length || order.topics.includes(u.q.topic)), per = {}, picked = new Map();
      if (order.missed) for (const u of inIt.filter((x) => B.stateOf(x, did(id)) === "missed").slice(0, MISSED_MOST)) picked.set(u.id, { u, missed: true });
      for (const u of inIt.length ? inIt : units) if (picked.size < STYLE_MOST + MISSED_MOST && !picked.has(u.id) && (per[u.q.topic] = (per[u.q.topic] || 0) + 1) <= STYLE) picked.set(u.id, { u });
      const examples = Object.fromEntries([...picked.values()].map(({ u: { q }, missed }, n) => ["e" + (n + 1), { ...(q.topic ? { topic: q.topic } : {}), ...(q.lead ? { lead: q.lead } : {}), t: q.t, o: q.o, ...(missed ? { missed } : {}) }]));
      const counts = open.map((q) => q.o.length).filter((n) => n > 1).sort((a, b) => a - b), opts = counts[Math.floor(counts.length / 2)] || 4, rtl = open.filter((q) => way(q) === "rtl").length * 2 > open.length;
      return {
        rules: { order, opts, he: i18n.lang === "he", heBank: rtl, missed: Object.values(examples).some((x) => x.missed) },
        its: { "order.json": { topics: order.topics.map((x) => ({ id: x, name: topicName(file, x) })), had: Object.values(raw.fresh(id).qs).map(({ t: words, o }) => ({ t: words, o })) }, "examples.json": examples, "material.json": await banks.material(id) },
      };
    }
    // What the second one gets: no answers, and nothing that hints at one.
    const solveParts = async (id, drafts) => ({ its: { "questions.json": { questions: Object.fromEntries(Object.entries(drafts).map(([k, { t: words, o }]) => [k, { t: words, o }])) }, "material.json": await banks.material(id) }, rules: { n: Object.keys(drafts).length, he: i18n.lang === "he" } });
    async function sendBranch(id, step, { rules, its }) {
      const branch = (step === 1 ? "questions-" : "solve-") + id + "-" + Date.now().toString(36), out = [{ path: "INSTRUCTIONS.md", text: step === 1 ? F.writeRules(rules) : F.solveRules(rules) }, { path: "check.js", text: step === 1 ? F.WRITE_CHECK : F.SOLVE_CHECK }];
      for (const [path, v] of Object.entries(its)) out.push({ path, text: JSON.stringify(v, null, 1) });
      for (const n of ["fresh.js", "examread.js", "bank.js"]) out.push({ path: n, text: await (await fetch("src/" + n)).text() });
      await repo.startBranch(branch, out, step === 1 ? "New questions to write" : "Questions to solve");
      return branch;
    }
    async function askFor(form, how) {
      const id = form.dataset.bank, boxes = [...form.querySelectorAll("[name=topic]")], on = boxes.filter((b) => b.checked), n = Math.round(Number($("freshN").value));
      if (boxes.length && !on.length) return ($("freshErr").textContent = t("Check at least one topic."));
      if (!(n >= 1 && n <= F.MOST)) return ($("freshErr").textContent = t("Ask for {a} to {b} questions at a time.", { a: 1, b: F.MOST }));
      const order = { topics: on.map((b) => b.value), n, want: $("freshWant").value, ...(form.dataset.missed ? { missed: true } : {}) }, ask = { step: 1, order, at: Date.now(), ...(how === "chat" ? { chat: true } : {}) };
      if (await trySave(async () => { if (!ask.chat) ask.branch = await sendBranch(id, 1, await writeParts(id, order)); await setFresh(id, { ask }); })) { found.delete(id); lookedAt = 0; drawPrep(1); }
    }
    const readDrafts = async (id) => { const { key } = freshAbout(id).ask, { now } = raw.fresh(id).wait; return now ? locks.unpack(await locks.openBytes(key, now.text)) : {}; };
    async function readBack(id, file) {
      const { step, order } = freshAbout(id).ask;
      return step === 1 ? F.takeNew(file, order, { material: await banks.material(id), real: Object.values(raw.get(id).questions), had: Object.values(raw.fresh(id).qs) }) : F.takeSolved(file, Object.keys(await readDrafts(id)));
    }
    async function lookFresh(id) {
      const { ask } = freshAbout(id);
      if (!ask || ask.chat || !sync.where) return;
      lookedAt = Date.now();
      const got = await TC.backOnBranch(repo, ask.branch, ask.step === 1 ? F.NEW : F.SOLVED, ask.step === 1 ? "order.json" : "questions.json", (file) => ({ claude: (file && file.claude) || {}, done: !!file && file.done === true, file }));
      if (!got) { found.delete(id); return; }
      await tookBack(id, { ...(await readBack(id, got.file)), branch: got.branch });
    }
    // What came is kept until the step can end, which it does by itself when all is well.
    async function tookBack(id, got) {
      const { step } = freshAbout(id).ask;
      found.set(id, got);
      if (got.done && (step === 2 || !got.bad.length)) await (step === 1 ? startSolving(id) : takeAgreed(id));
    }
    async function dropBranches(id) {
      const { ask } = freshAbout(id), got = found.get(id);
      if (sync.where) for (const b of new Set([ask.branch, got && got.branch])) if (b) await repo.dropBranch(b);
    }
    async function startSolving(id) {
      const { ask } = freshAbout(id), { claude, left } = found.get(id), key = locks.newKey();
      if (!Object.keys(claude).length) return;
      if (!(await trySave(async () => {
        const drafts = Object.fromEntries(Object.values(claude).map((x, n) => ["n" + (n + 1), F.mixOptions(x)])), text = await locks.lockBytes(key, await locks.pack(drafts));
        await banks.change(id, "fresh", (f) => { f.wait.now = { text }; });
        const branch = ask.chat ? "" : await sendBranch(id, 2, await solveParts(id, drafts));
        await dropBranches(id);
        await setFresh(id, { ask: { ...ask, step: 2, key, left, qs: Object.keys(drafts).length, ...(branch ? { branch } : {}) } });
      }))) return;
      found.delete(id);
      drawPrep(1);
    }
    async function takeAgreed(id) {
      const { ask } = freshAbout(id), { claude } = found.get(id), drafts = await readDrafts(id), fine = Object.values(F.agreed(drafts, claude)), set = "set-" + Date.now().toString(36), left = { ...ask.left, held: Object.keys(drafts).length - fine.length };
      if (!(await trySave(async () => {
        await banks.change(id, "fresh", (f) => {
          delete f.wait.now;
          if (!fine.length) return;
          f.sets[set] = { at: Date.now(), topics: ask.order.topics, n: ask.order.n, want: ask.order.want, left };
          fine.forEach((x, n) => { f.qs[set.replace("set", "new") + "-" + (n + 1)] = { ...x, set }; });
        });
        await dropBranches(id);
        await setFresh(id, { ask: null });
      }))) return;
      found.delete(id);
      tasks.toast(fine.length ? tn(fine.length, "{n} new question is in.", "{n} new questions are in.") : t("None came in. The two didn't agree on any of them."));
      if (/\/fresh\/ask$/.test(pageHere())) goTo("#prep/" + id + "/fresh" + (fine.length ? "/" + set : ""));
    }
    async function takeText(id, text) {
      const { step } = freshAbout(id).ask, file = blocksIn(text).find((x) => x && x.claude);
      if (!file) return askSaid(t("There's no answer from Claude in it."));
      const got = await readBack(id, file), n = Object.keys(got.claude).length;
      // Here nothing more comes by itself, so what isn't there counts as not agreed.
      if (step === 2 && n && !got.done) got.done = true;
      if (!n) { found.delete(id); return askSaid(got.bad.length ? t("This can't be used: {why}", { why: got.bad.slice(0, 3).join(", ") }) : step === 1 ? leftWords(got.left) || t("There's no answer from Claude in it.") : t("These answers are for other questions. Attach the file from step 2.")); }
      await tookBack(id, { ...got, done: true });
      if (found.has(id)) drawPrep();
    }

    const does = {
      frtopics: (v, b) => {
        const { form } = b, boxes = [...form.querySelectorAll("[name=topic]")], few = fewFirst(topicsHere(form.dataset.bank));
        for (const x of boxes) x.checked = v === "few" ? few.includes(x.value) : v === "missed" && Number(x.dataset.missed) > 0;
        // Then the ones that were missed go along, so the new ones are about the same ideas.
        if (v === "missed") form.dataset.missed = "1";
        else delete form.dataset.missed;
      },
      frlook: async (id) => {
        const { step } = freshAbout(id).ask;
        try { await lookFresh(id); } catch (e) { return askSaid(e.kind === "offline" ? t("GitHub can't be reached right now.") : t("GitHub didn't let the app look. Check the connection in Settings, Sync.")); }
        const { ask } = freshAbout(id);
        if (!ask || ask.step !== step) return;
        await drawPrep();
        if (!found.get(id)) askSaid(t("Nothing yet."));
      },
      fruse: startSolving,
      frget: async (id) => {
        const { step, order } = freshAbout(id).ask, { rules, its } = step === 1 ? await writeParts(id, order) : await solveParts(id, await readDrafts(id));
        download(chatFile(step), "text/plain", (step === 1 ? F.writeRules : F.solveRules)({ ...rules, chat: true }) + F.inFile(its));
      },
      frpaste: (id) => takeText(id, $("freshPaste").value),
      frstop: async (id) => {
        if (await sure({ title: t("Stop waiting for Claude?"), text: t("What Claude wrote so far is deleted. A chat that's open in Claude isn't stopped."), yes: t("Stop"), no: t("Keep waiting") }) && (await trySave(async () => { await dropBranches(id); await banks.change(id, "fresh", (f) => { delete f.wait.now; }); await setFresh(id, { ask: null }); }))) { found.delete(id); drawPrep(1); }
      },
      frdrop: async (k) => {
        const id = bankHere(), was = raw.fresh(id).qs[k];
        if (!(await trySave(() => banks.change(id, "fresh", (f) => { delete f.qs[k]; })))) return;
        kit.leaveOut(k);
        drawPrep();
        tasks.toast(t("Question removed."), async () => { await banks.change(id, "fresh", (f) => { f.qs[k] = was; }); drawPrep(); });
      },
      frsetdrop: async (set) => {
        const id = bankHere(), s = raw.fresh(id).sets[set], qs = Object.fromEntries(Object.entries(raw.fresh(id).qs).filter(([, x]) => x.set === set));
        if (!(await trySave(() => banks.change(id, "fresh", (f) => { delete f.sets[set]; for (const k of Object.keys(qs)) delete f.qs[k]; })))) return;
        goTo("#prep/" + id + "/fresh");
        tasks.toast(t("Removed."), async () => { await banks.change(id, "fresh", (f) => { f.sets[set] = s; Object.assign(f.qs, qs); }); drawPrep(); });
      },
    };
    function freshChanged(x) {
      if (x.id === "freshBack") { if (x.files.length) x.files[0].text().then((s) => takeText(bankHere(), s)).finally(() => { x.value = ""; }); return true; }
      const what = x.dataset.fresh, id = x.dataset.bank;
      if (!what) return false;
      trySave(() => (what === "share" ? banks.change(id, "shared", (s) => { if (x.checked) s.without.fresh = false; else delete s.without.fresh; }) : setFresh(id, { [what]: x.checked }))).then(() => drawPrep());
      return true;
    }
    const freshSent = (form, how) => form.id === "freshForm" && (askFor(form, how || (sync.where ? "repo" : "chat")), true);
    return { pages: { fresh: freshPage }, row: freshRow, one: oneQ, open: openFresh, isFresh, isAway, unitsFor, runNames, spreadIn, on: (id) => !!freshAbout(id).on, foot: footHtml, answerHtml: ownAnswerHtml, TAG, NAME, does, changed: freshChanged, sent: freshSent };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createFreshPages = createFreshPages;
})();
