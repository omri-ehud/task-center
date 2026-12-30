// The pages of a question bank that a few people use together, on
// window.TaskCenter.createTogetherPages. practice.js shows them under
// #prep/<bank>/<name>:
//   together            who's on it, what's new, reported problems, what's still missing
//   share               what goes along, before the first person is asked; file: the bank as two files for a friend
//   joined              once a friend's bank is here: whether to keep one of its exams for later
//   mine                which of its questions are in one's own bank, by who added them and how
//   same                two questions that may be one
//   report/<question>   says what's wrong with one. Mistakes in terms and explanations are reported in mistakes.js, which keeps
//                       what everyone on the bank should see through sayMistake() here
// bankjoin.js works things out, sharedbanks.js gets it to people, and sharing.js has the window that asks and removes them.
//
// `raw` is the whole bank (bankstore.js), and `banks`, as on every page, is without the questions this person leaves out.
// Nothing here shows a question of an exam that's saved for later, not even in a count.
(function () {
  const HOWS = window.TaskCenter.bankjoin.HOWS, MANY = 40; // changes on the page

  function createTogetherPages(kit) {
    const { t, tn, esc, $, i18n, raw, banks, groups, shared, faces, B, tasks, bankAbout, setAbout, trySave, isHeld, sitLine, topicName, way, questionHtml, plainOption, letter, upTo, bankLink, doButton, rowLink, heading, drawPrep, goTo, slug, pageHere, showPrefs, download } = kit;
    const { bankjoin: J } = window.TaskCenter, { bytesToBase64, base64ToBytes } = window.Keel.github;
    const HOW = { hand: t("Typed by hand"), files: t("From exam files"), claude: t("Written by Claude") }, HOW_SHORT = { hand: t("By hand"), files: t("Files"), claude: t("Claude") };
    const WHY = { answer: t("The answer looks wrong"), words: t("The wording is wrong"), picture: t("The picture is wrong or missing"), topic: t("It's under the wrong topic"), other: t("Something else") };

    // ---- Who ----
    const sharedPart = (id) => raw.shared(id), partsHere = (id) => ({ questions: raw.get(id), shared: sharedPart(id) });
    const isJoint = (id) => !!sharedPart(id).it.code;
    const isMe = (id, login) => !login || login === sharedPart(id).it.me;
    const whoName = (id, login) => (isMe(id, login) ? t("You") : (sharedPart(id).people[login] || {}).name || login);
    const face = (id, login) => { const name = isMe(id, login) ? groups.me.name || t("You") : whoName(id, login); return faces.avatar(name, isMe(id, login)); };
    const listNames = (id, logins) => faces.namesOf(logins.map((p) => (p === "claude" ? t("Claude") : whoName(id, p))));
    const mayI = (id, key, v) => !isJoint(id) || J.mayChange(sharedPart(id), sharedPart(id).it.me, key, v);
    // A question that was read wrong is put right by whoever has its page, and so is one whose answers differ.
    const mayFix = (id, k) => mayI(id, "a/" + k), mayRemove = (id, k) => mayI(id, "q/" + k, null);
    // A friend's own document gets a number far from the owner's, which come here under theirs.
    const isFriend = (id) => isJoint(id) && sharedPart(id).it.owner !== sharedPart(id).it.me, docsFrom = (id) => (isFriend(id) ? 500 + Math.floor(Math.random() * 400) : 1);
    const mayReplace = (id, d) => !isFriend(id) || !sharedPart(id).marks["md/" + d];
    const mayShow = (id) => (q) => !isHeld(id, q) && isMine(id, q.id);

    // ---- Which questions are in one's own bank ----
    // Kept as { "<who>|<how>": true } of what's left out, where the person is "me", so it holds when the bank is shared later.
    const cellOf = (id, k) => { const s = sharedPart(id), who = J.adderOf(s, k); return (isMe(id, who) ? "me" : who) + "|" + J.howOf(s, k); };
    const isMine = (id, k) => { const { leave } = bankAbout(id); return !leave || !leave[cellOf(id, k)]; };
    function countCells(id) {
      const n = {};
      for (const k of Object.keys(raw.get(id).questions)) { const c = cellOf(id, k); n[c] = (n[c] || 0) + 1; }
      return n;
    }
    const canChoose = (id) => Object.keys(countCells(id)).length > 1;
    const mineLine = (id) => { const all = Object.keys(raw.get(id).questions); return t("{a} of {b} questions are in your bank", { a: all.filter((k) => isMine(id, k)).length, b: all.length }); };
    const mineRow = (id) => (canChoose(id) ? rowLink("#prep/" + id + "/mine", t("Choose your questions"), mineLine(id)) : "");
    function minePage(id) {
      const n = countCells(id), whos = [...new Set(Object.keys(n).map((c) => c.split("|")[0]))].sort((a, b) => (b === "me") - (a === "me") || whoName(id, a).localeCompare(whoName(id, b))), hows = HOWS.filter((h) => whos.some((w) => n[w + "|" + h])), { leave = {} } = bankAbout(id);
      const mineCell = (w, h) => { const c = w + "|" + h; return n[c] ? `<td><label><input type="checkbox" data-mine="${esc(c)}" data-bank="${esc(id)}"${leave[c] ? "" : " checked"} aria-label="${esc((w === "me" ? t("You") : whoName(id, w)) + ", " + HOW[h])}"><small>${i18n.number(n[c])}</small></label></td>` : `<td><small>0</small></td>`; };
      return {
        title: t("Choose your questions"), sub: raw.get(id).info.bank.name, up: upTo(id),
        html: `<p class="big" role="status">${mineLine(id)}</p><p class="hint">${t("Only your bank changes. Nobody else's does, and nothing is deleted.")}</p><table class="whom"><thead><tr><th scope="col">${t("Added by")}</th>${hows.map((h) => `<th scope="col">${HOW_SHORT[h]}</th>`).join("")}</tr></thead><tbody>${whos.map((w) => `<tr><th scope="row"><span class="byl">${face(id, w === "me" ? "" : w)}<b dir="auto">${esc(w === "me" ? t("You") : whoName(id, w))}</b></span></th>${hows.map((h) => mineCell(w, h)).join("")}</tr>`).join("")}</tbody></table>`,
      };
    }

    // ---- What's new ----
    const visits = new Map(); // a bank: when it was looked at before this visit, so what's new stays while the app is open
    const newOnes = (id) => (isJoint(id) ? J.newIn(partsHere(id), visits.has(id) ? visits.get(id) : sharedPart(id).it.seen || 0, mayShow(id)) : []);
    const reported = (id) => (isJoint(id) ? [...J.reportsIn(partsHere(id))].map(([k, its]) => ({ q: { ...raw.get(id).questions[k], id: k }, its })).filter((x) => mayShow(id)(x.q)) : []);
    const pairsHere = (id) => (isJoint(id) ? J.closePairs(partsHere(id), mayShow(id)) : []);
    const newWords = (n) => tn(n, "{n} new question", "{n} new questions");

    // ---- On the bank's own page ----
    // Two looks, meta/prefs.prep.together: a row that opens Together, or "people", who's on it with the news under them.
    function bankRow(id) {
      const a = shared.about(id);
      if (!a) return "";
      if (a.out) return `<div class="card pcard"><b>${t("This bank isn't shared with you any more")}</b><small>${t("Everything in it stays yours. Nothing new comes.")}</small><div class="eq"><button type="button" class="act" data-sh="fine" data-bank="${esc(id)}">${t("OK")}</button></div></div>`;
      const n = newOnes(id).length, bad = reported(id).length, some = a.people.slice(0, 4).map((p) => face(id, p.login)).join("");
      const wait = faces.troubleOf(a) || (a.people.length < 2 && a.asked.length ? esc(t("Waiting for {who} to join", { who: faces.namesOf(a.asked) })) : "");
      if (showPrefs().together !== "people") return `<a class="tg" href="#prep/${esc(id)}/together"><span class="avs">${some}</span><span><b>${t("Together")}</b>${wait ? `<small>${wait}</small>` : ""}</span>${n ? `<span class="nw">${tn(n, "{n} new", "{n} new", { _: "questions" })}</span>` : ""}${kit.arrow}</a>`;
      const changeLine = wait || [n ? newWords(n) : t("Nothing new"), bad ? tn(bad, "{n} reported problem", "{n} reported problems") : ""].filter(Boolean).join(", ");
      return `<div class="card pcard">${faces.peopleLine(a, { bank: id })}<small>${changeLine}</small><div class="eq">${n ? bankLink(id, "/go/new", tn(n, "Practise the {n} new", "Practise the {n} new"), "act go") : ""}${bankLink(id, "/together", t("Changes"))}</div></div>`;
    }
    const shareRow = (id) => (shared.about(id) ? "" : rowLink("#prep/" + id + "/share", t("Share this bank"), t("Everyone adds questions")));

    // ---- Together ----
    const LINE = {
      add: (who, n) => tn(n, "{who} added {n} question", "{who} added {n} questions", { who }),
      words: (who) => t("{who} fixed the words of a question", { who }), topic: (who) => t("{who} moved a question to another topic", { who }),
      pic: (who) => t("{who} changed the picture of a question", { who }), exam: (who) => t("{who} changed the details of a question", { who }),
      answer: (who) => t("{who} changed a supplied answer", { who }), gone: (who) => t("{who} removed a question", { who }), back: (who) => t("{who} put a question back", { who }),
      name: (who) => t("{who} renamed the bank", { who }), joined: (who) => t("{who} joined", { who }), left: (who) => t("{who} left", { who }),
    };
    const wordsRow = (id, k) => { const q = { ...raw.get(id).questions[k], id: k }; return `<a class="qrow" href="#prep/${esc(id)}/q/${esc(k)}"><b dir="${way(q)}">${esc(q.t)}</b><small>${sitLine(raw.get(id), q)}</small></a>`; };
    function changesHtml(id) {
      const file = raw.get(id), s = sharedPart(id), all = J.changesIn(partsHere(id), mayShow(id)).filter((x) => LINE[x.a]), rows = [];
      // Questions one person added one after another are one line.
      for (const x of all) { const last = rows[rows.length - 1]; if (x.a === "add" && last && last.a === "add" && last.who === x.who) last.ks.push(x.k); else rows.push({ ...x, ks: [x.k] }); }
      // Only the last change of a thing can be taken back.
      const isTopped = (x) => all.some((y) => y.a === x.a && y.k === x.k && y.at > x.at);
      const changeLine = (x) => {
        const ks = x.ks.filter((k) => file.questions[k]), q = file.questions[x.k] || (s.gone[x.k] || {}).q, when = faces.ago(new Date(x.at)), about = x.ks.length > 1 ? "" : q ? `<bdi>${esc(q.t.slice(0, 80))}</bdi>, ` : "";
        const act = x.a === "gone" ? (s.gone[x.k] && s.gone[x.k].q ? doButton("tback", t("Restore"), { v: x.k }) : "") : x.a === "add" ? (ks.length === 1 ? bankLink(id, "/q/" + esc(ks[0]), t("See")) : "") : ["words", "topic", "pic"].includes(x.a) && "was" in x && file.questions[x.k] && !isTopped(x) ? doButton("tundo", t("Undo"), { v: x.id }) : q && file.questions[x.k] ? bankLink(id, "/q/" + esc(x.k), t("See")) : "";
        const more = x.a === "words" && x.was ? `<details><summary>${t("As it was")}</summary><p dir="auto">${esc(x.was.t)}</p></details>` : ks.length > 1 ? `<details><summary>${t("See them")}</summary>${ks.slice(0, MANY).map((k) => wordsRow(id, k)).join("")}</details>` : "";
        return `<div class="chg">${face(id, x.who)}<div><b>${esc(LINE[x.a](whoName(id, x.who), x.ks.length))}</b><small>${about}${when}</small>${more}</div>${act}</div>`;
      };
      return rows.slice(0, MANY).map(changeLine).join("") || `<p class="empty">${t("Nothing has changed yet.")}</p>`;
    }
    const reportLines = (id, its) => its.map((r) => `<small><bdi>${esc(whoName(id, r.who))}</bdi>: ${WHY[r.why] || WHY.other}${r.text ? `. <bdi>${esc(r.text)}</bdi>` : ""}</small>`).join("");
    // The exams with a hole in their numbers, or with questions nobody supplied an answer for.
    function missingHtml(id) {
      const file = raw.get(id), { saved = {} } = bankAbout(id);
      return B.examsOf(file).filter((x) => !saved[x.id]).map((x) => {
        const holes = B.gapsIn(file, x.id), bare = B.listQuestions(file, (q) => q.s === x.id && !(q.has || []).length).length;
        const say = [holes.length ? tn(holes.length, "Question {list} is missing", "Questions {list} are missing", { list: runsOf(holes) }) : "", bare ? tn(bare, "{n} without an answer", "{n} without an answer") : ""].filter(Boolean).join(", ");
        return say ? rowLink("#prep/" + id + "/exam/" + x.id, x.name, say) : "";
      }).join("");
    }
    // 7, 8, 9 and 12 as "7-9, 12".
    const runsOf = (ns) => ns.reduce((out, n) => { const last = out[out.length - 1]; if (last && last[1] === n - 1) last[1] = n; else out.push([n, n]); return out; }, []).map(([a, b]) => (a === b ? i18n.number(a) : "\u2066" + i18n.number(a) + "-" + i18n.number(b) + "\u2069")).join(", ");
    async function togetherPage(id) {
      const a = shared.about(id), s = sharedPart(id), base = { title: t("Together"), sub: raw.get(id).info.bank.name, up: upTo(id) };
      if (!isJoint(id)) return { ...base, html: `<p class="empty">${t("This bank isn't shared.")}</p><div class="eq">${bankLink(id, "/share", t("Share this bank"), "act go")}</div>` };
      if (!visits.has(id)) visits.set(id, s.it.seen || 0);
      if (J.changesIn(partsHere(id)).some((x) => x.got > (s.it.seen || 0))) raw.change(id, "shared", (x) => { x.it.seen = Date.now(); });
      const added = {}, n = newOnes(id).length, bad = reported(id), pairs = pairsHere(id).length, missing = missingHtml(id);
      for (const k of Object.keys(raw.get(id).questions)) { const w = J.adderOf(s, k); added[w] = (added[w] || 0) + 1; }
      const people = a && !a.out ? `<section>${heading(t("People"))}${a.people.map((p) => faces.person(p.login, p.name, [p.login === a.owner ? t("Shared this bank") : "", tn(added[p.login] || 0, "Added {n} question", "Added {n} questions")].filter(Boolean).join(". "), "", p.me)).join("")}${a.asked.map((p) => faces.person(p, p, t("Hasn't joined yet"), "")).join("")}${faces.troubleOf(a) ? `<p class="eerr">${faces.troubleOf(a)}</p>` : ""}<div class="eq">${a.mine ? `<button type="button" class="act" data-sh="more" data-bank="${esc(id)}">${t("Add people")}</button>` : ""}<button type="button" class="act" data-sh="open" data-bank="${esc(id)}">${a.mine ? t("Manage people") : t("Leave bank")}</button></div></section>` : "";
      return {
        ...base,
        html: `${people}<section>${heading(t("What's new", { _: "bank" }))}${n ? `<div class="eq">${bankLink(id, "/go/new", tn(n, "Practise the {n} new", "Practise the {n} new"), "act go")}</div>` : ""}${pairs ? rowLink("#prep/" + id + "/same", t("Same question?"), tn(pairs, "{n} pair to look at", "{n} pairs to look at")) : ""}${changesHtml(id)}</section>
${bad.length ? `<section>${heading(t("Reported problems"))}${bad.map(({ q, its }) => `<div class="chg">${face(id, its[0].who)}<div><b dir="${way(q)}">${esc(q.t)}</b>${reportLines(id, its)}</div>${bankLink(id, "/check", t("Open"))}</div>`).join("")}</section>` : ""}${await kit.mistakes.row(id)}
${missing ? `<section>${heading(t("Still missing"))}${missing}</section>` : ""}
<section>${heading(t("More"))}${mineRow(id)}${rowLink("#prep/" + id + "/file", t("Give it as a file"), t("For a friend without GitHub"))}</section>`,
      };
    }

    // ---- Sharing it ----
    const shareTick = (name, words, small, more = " checked") => `<label class="pref"><input type="checkbox" name="${name}"${more}><span><b>${words}</b>${small ? `<small>${small}</small>` : ""}</span></label>`;
    async function sharePage(id) {
      const [m, p, answers] = await Promise.all([raw.material(id), raw.proposals(id), raw.answers(id)]), docs = Object.keys(m.docs).length, whys = Object.values(p.whys), n = Object.keys(raw.get(id).questions).length;
      return {
        title: t("Share this bank"), sub: raw.get(id).info.bank.name + ", " + tn(n, "{n} question", "{n} questions"), up: upTo(id),
        html: `<form id="bankShare" class="pform" data-bank="${esc(id)}"><p>${t("The people you add see everything you tick, add questions and fix them. What was shared can't be taken back.")}</p>${shareTick("questions", t("Questions, exams and topics"), t("Always shared"), " checked disabled")}${Object.keys(answers).length ? shareTick("answers", t("Supplied answers"), t("Each shows only after someone answers")) : ""}${docs ? shareTick("material", t("Course summary and its terms"), tn(docs, "{n} document", "{n} documents")) : ""}${Object.keys(p.claude).length || whys.some((x) => x.by === "claude") ? shareTick("claude", t("Claude's explanations and proposals")) : ""}${Object.keys(p.me).length || whys.some((x) => x.by === "me") ? shareTick("mine", t("My proposed answers"), t("They can show that you got a question wrong")) : ""}${Object.keys(raw.fresh(id).qs).length ? shareTick("fresh", t("Questions Claude wrote"), t("Not from an exam, and marked so for everyone"), "") : ""}<p class="hint">${t("Your progress, scores and notes always stay yours, and so does which exams you saved for later.")}</p><p class="eerr" id="bsErr" role="alert"></p><div class="eq"><button type="submit" class="act go" value="people">${t("Choose people")}</button><button type="submit" class="act" value="file">${t("Give it as a file")}</button></div></form>`,
      };
    }
    let picked = {}; // what was ticked, on the way to a file
    async function bankSent(form, how) {
      if (form.id === "bankShare") {
        const id = form.dataset.bank, what = Object.fromEntries(["answers", "material", "claude", "mine", "fresh"].filter((x) => form.elements[x]).map((x) => [x, form.elements[x].checked]));
        if (how === "file") { picked = { id, what }; return goTo("#prep/" + id + "/file"); }
        return kit.shareBank(id, what);
      }
      if (form.id === "fileForm") return saveFile(form.dataset.bank, how);
      if (form.id === "reportForm") return saveReport(form);
    }

    // ---- As a file ----
    // The same record of who added what goes in it, so a friend's file joins the bank here instead of taking its place.
    // Someone who opened a friend's file hasn't said their name yet.
    const ownName = (id) => (isJoint(id) ? (sharedPart(id).people[sharedPart(id).it.me] || {}).name : "") || groups.me.name || "";
    function filePage(id) {
      return {
        title: t("Give it as a file"), sub: raw.get(id).info.bank.name, up: shared.about(id) ? ["#prep/" + id + "/together", t("Together")] : upTo(id),
        html: `<form id="fileForm" class="stack pform" data-bank="${esc(id)}"><p>${t("Your friend opens the files in Exam prep, and can add questions and give you a file back. Opening it joins what's new to your bank.")}</p>${ownName(id) ? "" : `<label><span>${t("Your name, as others see it")}</span><input type="text" id="fName" dir="auto" maxlength="40" autocomplete="name" required></label>`}<div class="eq"><button type="submit" class="act go" value="questions">${t("Save the questions")}</button><button type="submit" class="act" value="answers">${t("Save the answers")}</button></div><p class="hint">${t("Two files, so you can give the questions to someone without the answers.")} ${t("The questions file has everything else you shared: pictures, the summary and proposals.")}</p><p class="hint">${t("Anyone who has the files can read them.")}</p></form>`,
      };
    }
    const newPerson = () => "file-" + Math.random().toString(36).slice(2, 12);
    async function saveFile(id, part) {
      const what = picked.id === id ? picked.what : {}, name = $("fName") ? $("fName").value.trim() : ownName(id);
      if (!name) return $("fName").focus();
      const ready = await trySave(() => raw.whole(id, (parts) => {
        const { it, people } = parts.shared;
        if (it.code) { people[it.me] = { ...people[it.me], name }; return; }
        J.startShared(parts, { code: "f" + Date.now().toString(36) + "-" + newPerson().slice(5), me: groups.me.login || newPerson(), name, without: J.withoutOf(what), keepMine: what.mine === false }, Date.now());
      }));
      if (!ready) return;
      const [answers, material, proposals] = await Promise.all([raw.answers(id), raw.material(id), raw.proposals(id)]), side = J.sideOf({ questions: raw.get(id), answers, material, proposals, shared: sharedPart(id), fresh: raw.fresh(id) }, { all: true });
      const isAnswer = ([key]) => key.startsWith("a/"), recs = Object.fromEntries(Object.entries(side.recs).filter((x) => isAnswer(x) === (part === "answers"))), pics = {};
      if (part === "questions") for (const n of new Set(Object.values(raw.get(id).questions).flatMap((q) => q.pic || []))) { const bytes = await raw.pictureBytes(id, n); if (bytes) pics[n] = bytesToBase64(bytes); }
      download(id + "-" + part + "-to-share.json", "application/json", JSON.stringify({ ...side, recs, pics }));
      if ($("fName")) drawPrep();
    }
    // `sides`: the files that were opened. Gives what's wrong, or nothing once they're in.
    async function takeShared(sides, exam) {
      const { code, owner } = sides[0], now = Date.now();
      if (sides.some((s) => s.code !== code || s.v !== 1 || typeof s.recs !== "object" || !s.recs)) return t("These files are from different banks.");
      const had = raw.list().find((b) => [sharedPart(b.id).it.code, sharedPart(b.id).it.was].includes(code)), whole = sides.find((s) => (s.recs["name/name"] || [])[0]);
      if (!had && !whole) return t("Choose the questions file too.");
      const id = had ? had.id : slug(String(whole.recs["name/name"][0])), given = sides.map((side) => ({ side, from: null }));
      const ok = await trySave(async () => {
        for (const s of sides) for (const [name, text] of Object.entries(s.pics || {})) if (/^[\w-]{1,60}\.(?:png|jpg|webp)$/.test(name) && !(await raw.pictureBytes(id, name))) await raw.keepPicture(id, name, base64ToBytes(String(text)));
        if (had) return raw.whole(id, (parts) => { J.markOwn(parts, now); J.takeSides(parts, given, now); });
        const me = groups.me.login || newPerson(), parts = { questions: { info: { bank: { name: "", format: B.FORMAT } }, sittings: {}, topics: {}, questions: {} }, answers: {}, material: { docs: {}, parts: {}, terms: {} }, proposals: { me: {}, claude: {}, whys: {} }, shared: { ...J.blankShared(), it: { code, me, owner: String(owner), seen: now } }, fresh: window.TaskCenter.fresh.blank() };
        J.takeSides(parts, given, now, { quiet: true });
        await raw.put(id, parts);
        if (exam) await setAbout(id, { exam });
      }, had ? t("What was new in the file is in your bank.") : t("The bank is here."));
      if (ok) goTo("#prep/" + id + (had ? "/together" : "/joined"));
      return "";
    }

    // ---- Just joined ----
    function joinedPage(id) {
      const { saved = {} } = bankAbout(id), exams = B.examsOf(raw.get(id));
      return {
        title: t("The bank is yours too"), sub: raw.get(id).info.bank.name,
        html: `<p>${t("Want to keep an exam for a mock later? Its questions stay out of practice and lists until you take it. Only you see this choice.")}</p>${exams.map((x) => `<label class="swl"><span><b dir="auto">${esc(x.name)}</b></span><input type="checkbox" class="sw" data-save="${esc(x.id)}" data-bank="${esc(id)}"${saved[x.id] ? " checked" : ""}></label>`).join("")}<div class="eq">${bankLink(id, "", t("Open the bank"), "act go")}</div>`,
      };
    }
    // The bank is on its way from the person who shared it.
    const onItsWay = (id) => (shared.coming().includes(id) ? { title: t("Getting the questions…"), up: ["#prep/banks", t("Your banks")], html: `<p>${t("The bank comes the next time their app is open. You can leave this page.")}</p>` } : null);

    // ---- Same question? ----
    function samePage(id) {
      const [pair] = pairsHere(id), base = { title: t("Same question?"), up: ["#prep/" + id + "/together", t("Together")] };
      if (!pair) return { ...base, sub: raw.get(id).info.bank.name, html: `<section class="pend"><p class="big">${t("Nothing is left to compare.")}</p><div class="eq">${bankLink(id, "/together", t("Back to Together"), "act go")}</div></section>` };
      const file = raw.get(id), s = sharedPart(id), its = [pair.a, pair.b].map((k) => ({ ...file.questions[k], id: k })), who = its.map((q) => J.adderOf(s, q.id));
      return {
        ...base, sub: t("From {who}", { who: listNames(id, who) }),
        html: `<div class="two">${its.map((q, i) => `<section class="qcard"><div class="qtop"><b>${esc(t("From {who}", { who: whoName(id, who[i]) }))}</b><small>${sitLine(file, q)}</small></div>${questionHtml(q, plainOption(q))}</section>`).join("")}</div><div class="eq">${doButton("tjoin", t("Yes, join them"), { cls: "act go", v: pair.a + "|" + pair.b })}${doButton("tkeep", t("No, keep both"), { v: pair.a + "|" + pair.b })}</div><p class="hint">${t("Joined questions count once in practice. Both wordings are kept.")}</p>`,
      };
    }

    // ---- Reporting a problem ----
    let cameFrom = "";
    // Under a question: who added it, and the way to say something is wrong with it.
    function footLine(id, k) {
      if (!isJoint(id)) return "";
      const s = sharedPart(id), [who, at] = s.added[k] || [];
      if (!who) return "";
      cameFrom = pageHere();
      return `${esc(t("Added by {who}, {when}", { who: whoName(id, who), when: i18n.date(new Date(at), { day: "numeric", month: "short" }) }))}, ${esc(HOW[J.howOf(s, k)].toLocaleLowerCase())}. ${bankLink(id, "/report/" + esc(k), t("Report a problem"), "lk")}`;
    }
    function reportPage(id, k) {
      const raw1 = raw.get(id).questions[k], back = [cameFrom || "#prep/" + id + "/q/" + k, t("The question")];
      if (!raw1) return { title: t("Question not found"), html: "", up: upTo(id) };
      const q = { ...raw1, id: k }, had = sharedPart(id).recs["r/" + sharedPart(id).it.me + "/" + k] || {};
      return {
        title: t("Report a problem"), sub: raw.get(id).info.bank.name, up: back,
        html: `<form id="reportForm" class="pform" data-bank="${esc(id)}" data-qn="${esc(k)}"><p dir="${way(q)}"><b>${esc(q.t)}</b></p><fieldset class="ways"><legend class="vh">${t("What's wrong?")}</legend>${Object.entries(WHY).map(([v, words], n) => `<label><input type="radio" name="why" value="${v}"${(had.why || "answer") === v || (!had.why && !n) ? " checked" : ""}><span><b>${words}</b></span></label>`).join("")}</fieldset><label class="pnote"><span>${t("A few words, if they help")}</span><textarea id="rText" rows="3" maxlength="300" dir="auto">${esc(had.text || "")}</textarea></label><p class="hint">${t("Everyone on the bank sees it, with your name.")}</p><div class="eq"><button type="submit" class="act go">${t("Report")}</button></div></form>`,
      };
    }
    // Reports about what stands beside the questions (mistakes.js), of what everyone on the bank has.
    const VALUE = { t: "mt/", y: "y/", p: "p/", m: "fq/" };
    const isCommon = (id, key) => isJoint(id) && !!(sharedPart(id).marks[VALUE[key[0]] + key.slice(2)] || [])[0];
    const saysOf = (id) => (isJoint(id) ? J.mistakesIn(sharedPart(id)) : []);
    const fineAt = (id, key) => (isJoint(id) ? sharedPart(id).recs["f/" + key] || 0 : 0);
    async function sayMistake(id, key, rec) {
      if (!isJoint(id)) return;
      const at = "r/" + sharedPart(id).it.me + "/" + key;
      if (rec ? isCommon(id, key) : sharedPart(id).recs[at]) await raw.change(id, "shared", (s) => { if (rec) s.recs[at] = rec; else delete s.recs[at]; });
    }
    // Nothing is wrong with it, for everyone. Gives what undoes that.
    async function settleMistake(id, key) {
      if (!isJoint(id) || !saysOf(id).concat(sharedPart(id).recs["r/" + sharedPart(id).it.me + "/" + key] || []).length) return async () => { /* nobody else saw it */ };
      const had = fineAt(id, key);
      await raw.change(id, "shared", (s) => { s.recs["f/" + key] = Date.now(); });
      return () => raw.change(id, "shared", (s) => { if (had) s.recs["f/" + key] = had; else delete s.recs["f/" + key]; });
    }
    async function saveReport(form) {
      const { bank: id, qn: k } = form.dataset, text = $("rText").value.trim(), why = form.elements.why.value;
      if (await trySave(() => raw.change(id, "shared", (s) => { s.recs["r/" + s.it.me + "/" + k] = { why, ...(text ? { text } : {}), at: Date.now() }; }), t("Reported. It's under Check the questions."))) goTo(cameFrom || "#prep/" + id + "/q/" + k);
    }
    const reportCard = (id, { q, its }) => `<section class="qcard mcheck" data-check="${esc(q.id)}"><div class="qtop"><b>${sitLine(raw.get(id), q)}</b><span class="kind" dir="auto">${esc(topicName(raw.get(id), q.topic))}</span></div><div class="mwhy">${reportLines(id, its)}</div>${questionHtml(q, plainOption(q))}<div class="eq">${doButton("rfine", t("It's fine"), { cls: "act go", v: q.id })}${bankLink(id, "/add/" + esc(q.id), t("Fix it"))}</div></section>`;
    // What the other copy says, when two people's answers to one question differ.
    async function clashHtml(id, q) {
      if (!isJoint(id) || !q.doubt.includes("clash")) return "";
      const file = raw.get(id), s = sharedPart(id), answers = await raw.answers(id), others = Object.keys(s.recs).filter((key) => key.startsWith("k/") && key.slice(2).split("|").includes(q.id)).map((key) => key.slice(2).split("|").find((x) => x !== q.id)).filter((k) => file.questions[k]);
      return others.map((k) => `<div class="msource"><details><summary>${esc(t("Show the answer from {who}. It gives the answer away.", { who: whoName(id, J.adderOf(s, k)) }))}</summary>${kit.givenHtml(file.questions[k], answers[k])}</details></div>`).join("");
    }

    // ---- Proposed answers, everyone's ----
    // null when nobody else proposed one, and then the page shows them the way it does alone.
    function proposedHtml(id, q, p, words, dots) {
      const s = sharedPart(id), others = isJoint(id) ? J.proposedBy(s, q.id) : [];
      if (!others.length) return null;
      const all = [...(p.me[q.id] ? [{ ...p.me[q.id], who: s.it.me }] : []), ...others, ...(p.claude[q.id] ? [{ ...p.claude[q.id], who: "claude" }] : [])], by = new Map();
      for (const x of all) for (const n of x.pick || []) by.set(n, [...(by.get(n) || []), x.who]);
      const options = [...by].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]).map(([n, whos]) => `<div dir="${way(q)}"><p><i>${esc(letter(q, n))}</i> <b><bdi>${esc(q.o[n] || "")}</bdi></b></p><span class="avs">${whos.filter((w) => w !== "claude").slice(0, 4).map((w) => face(id, w)).join("")}</span><small><bdi>${esc(listNames(id, whos))}</bdi></small></div>`).join("");
      const said = all.filter((x) => x.text).map((x) => `<div class="said"><small>${esc(x.who === "claude" ? t("Claude") : whoName(id, x.who))}</small>${words(x.text)}</div>`).join("");
      return `<div class="prop"><div class="by"><small>${t("Proposed answers, not official")}</small>${p.me[q.id] ? `<a class="lk" href="#prep/${esc(id)}/propose/${esc(q.id)}">${t("Edit")}</a>` : ""}${dots}</div><div class="votes">${options}</div>${said ? `<details><summary>${t("Why they think so")}</summary>${said}</details>` : ""}</div>`;
    }
    const whysHtml = (id, q, words) => (isJoint(id) ? J.proposedBy(sharedPart(id), q.id, "mw").map((x) => `<div class="prop"><div class="by"><small>${esc(t("Why, by {who}", { who: whoName(id, x.who) }))}</small></div>${words(x.text)}</div>`).join("") : "");
    const aloneTick = (id, k) => (isJoint(id) ? `<label class="pref"><input type="checkbox" id="propShare"${sharedPart(id).alone[k] ? "" : " checked"}><span><b>${t("Share with the bank")}</b><small>${t("The others see it with your name. It can show that you got the question wrong.")}</small></span></label>` : "");

    // ---- What's pressed ----
    const here = () => pageHere().split("/")[1];
    const pairIds = (v) => v.split("|");
    const does = {
      tback: async (k) => {
        const id = here();
        if (await trySave(() => raw.whole(id, (p) => { const { q, a } = p.shared.gone[k]; if (!p.questions.sittings[q.s]) return false; p.questions.questions[k] = q; if (a) p.answers[k] = a; }), t("It's back."))) drawPrep();
      },
      tundo: async (v) => {
        const id = here(), { was } = sharedPart(id).log[v], key = v.split("@")[0];
        if (await trySave(() => raw.whole(id, (p) => { J.putValue(p, key, was); }), t("It's as it was."))) drawPrep();
      },
      tjoin: (v) => trySave(() => raw.whole(here(), (p) => { J.sameQuestion(p.questions.questions, pairIds(v)); }), t("They count as one now.")).then(() => drawPrep(1)),
      tkeep: (v) => trySave(() => raw.change(here(), "shared", (s) => { s.recs[J.pairKey("n", ...pairIds(v))] = true; })).then(() => drawPrep(1)),
      rfine: async (k) => {
        const id = here(), had = sharedPart(id).recs["f/" + k];
        if (await trySave(() => raw.change(id, "shared", (s) => { s.recs["f/" + k] = Date.now(); }))) { drawPrep(); tasks.toast(t("Checked."), () => raw.change(id, "shared", (s) => { if (had) s.recs["f/" + k] = had; else delete s.recs["f/" + k]; })); }
      },
    };
    function bankChanged(x) {
      if (!x.dataset.mine) return false;
      const { [x.dataset.mine]: was, ...leave } = bankAbout(x.dataset.bank).leave || {};
      trySave(() => setAbout(x.dataset.bank, { leave: x.checked ? leave : { ...leave, [x.dataset.mine]: true } })).then(() => drawPrep());
      return true;
    }
    return { pages: { together: togetherPage, share: sharePage, file: filePage, joined: joinedPage, mine: minePage, same: samePage, report: reportPage }, row: bankRow, shareRow, mineRow, isMine, newOnes, reported, reportCard, whoName, isCommon, mistakes: saysOf, fineAt, sayMistake, settleMistake, clashHtml, footLine, mayFix, mayRemove, mayDrop: (id, k) => mayI(id, "fq/" + k, null), proposedHtml, whysHtml, hasOthers: (id, k) => isJoint(id) && J.proposedBy(sharedPart(id), k).length > 0, aloneTick, mayName: (id) => !isFriend(id), docsFrom, mayReplace, takeFiles: takeShared, onItsWay, does, changed: bankChanged, sent: (form, how) => ["bankShare", "fileForm", "reportForm"].includes(form.id) && (bankSent(form, how), true) };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createTogetherPages = createTogetherPages;
})();
