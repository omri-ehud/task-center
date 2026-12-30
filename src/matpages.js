// Course material in Exam prep, and what stands beside an answer: explanations and proposed answers, on
// window.TaskCenter.createMaterialPages. material.js has what's in the files, and practice.js shows the pages:
//
//   #prep/<bank>/read/<doc or part>   a document's chapters, or the chapter with that part, opened there
//   #prep/<bank>/terms                every term of every document, to search, each opening its place
//   #prep/<bank>/addmat               adding a document, or a newer version of one
//   #prep/<bank>/propose/<question>   the person's own answer to a question, or an explanation of the supplied one
//
// A proposal never touches the supplied answer or a score, and shows only where that answer, or that there's none, already
// does. `prefs.prep.proposed` false hides proposals, `whys` false the explanations, and `prefs.prep.marks` false leaves a document's terms unmarked.
(function () {
  function createMaterialPages(kit) {
    const { t, tn, esc, el, $, sure, root, banks, B, FROM, did, tasks, trySave, upTo, letter, way, questionHtml, plainOption, givenHtml, doButton, srcTag, rowLink, heading, drawPrep, goTo, showPrefs, pageHere, bankHere, openQs, options, sortButton, practiseAbout, cards, topicSelect, topicPicks, hasTopic } = kit;
    const TC = window.TaskCenter, M = TC.material, C = TC.cards, { decode } = TC.formats;
    const SURE = { sure: t("Sure"), likely: t("Likely"), unsure: t("Not sure") };
    const wide = matchMedia("(min-width: 1000px)");
    const placeLink = (id, at) => "#prep/" + id + "/read/" + at;
    const matDocs = (m) => Object.entries(m.docs).map(([id, d]) => ({ ...d, id })).sort((a, b) => a.n - b.n);
    const termsOf = (m, d) => M.allTerms(m).filter((x) => x.d === d);
    const chaptersOf = (m, d) => M.partsOf(m, d).filter((p) => p.h === 1);

    // ---- Drawing a document ----
    // Its words are only ever text: everything goes through esc(), and what's read in them is **, the way to another part, and
    // a term the first time each chapter says it. `on`: { m, part, seen: the terms that chapter has said, or null for none }.
    const wordHtml = (x, does) => `<button type="button" class="${does === "word" ? "tword" : "term"}" data-prep="${does}" data-v="${esc(x.to)}">${esc(x.s)}</button>`;
    const pieceHtml = (x, { m, seen }) => (x.to ? wordHtml(x, "term") : seen ? M.termsIn(x.s, m, seen).map((y) => (y.to ? wordHtml(y, "word") : esc(y.s))).join("") : esc(x.s));
    const rich = (s, on, isCell) => M.placesIn(s, on.m, on.part, isCell).map((x) => pieceHtml(x, on)).join("").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    function blockHtml([kind, x], on) {
      const itemHtml = (i) => `<li dir="auto">${typeof i === "string" ? rich(i, on) : rich(i[0], on) + i[1].map((b) => blockHtml(b, on)).join("")}</li>`;
      if (kind === "p") return `<p dir="auto">${rich(x, on)}</p>`;
      if (kind !== "table") return `<${kind}>${x.map(itemHtml).join("")}</${kind}>`;
      const tableRow = (r, tag) => `<tr>${r.map((c) => `<${tag}${tag === "th" ? ' scope="col"' : ""} dir="auto">${rich(c, on, true)}</${tag}>`).join("")}</tr>`;
      return `<div class="mtable" tabindex="0" role="group" aria-label="${t("Table")}"><table>${tableRow(x[0], "th")}${x.slice(1).map((r) => tableRow(r, "td")).join("")}</table></div>`;
    }
    // A glossary has each definition beside its term already, so nothing is marked there.
    function partBlocks(m, p, seen) {
      return p.b.map((b) => blockHtml(b, { m, part: p.id, seen: M.isGlossary(b, p.t) ? null : seen })).join("");
    }
    function chapterHtml(m, parts, at) {
      const seen = showPrefs().marks === false ? null : new Set();
      return parts.map((p) => `<section class="mpart" id="p-${esc(p.id)}"><${p.h === 1 ? "h2" : "h3"} dir="auto"${p.id === at ? ' class="here"' : ""}>${esc(p.t || t("Beginning"))}</${p.h === 1 ? "h2" : "h3"}>${partBlocks(m, p, seen)}</section>`).join("");
    }
    function chapterParts(m, part) {
      const { d, n } = m.parts[part], all = M.partsOf(m, d), from = all.filter((p) => p.h === 1 && p.n <= n).pop() || all[0], next = all.find((p) => p.h === 1 && p.n > from.n);
      return { parts: all.filter((p) => p.n >= from.n && (!next || p.n < next.n)), before: all.filter((p) => p.h === 1 && p.n < from.n).pop(), next };
    }
    // The way the whole document reads, so a Hebrew one's tables and lists start at the right in an English app too.
    const wayOf = (parts) => (/[\u0590-\u05ff]/.test(parts.map((p) => p.t).join(" ") + JSON.stringify(parts[0].b)) ? "rtl" : "ltr");
    // Marks the first place that says one of a term's names, and brings it into view.
    function showPlace(box, at, term, inPane) {
      const part = box.querySelector("#p-" + CSS.escape(at));
      if (!part) return;
      const found = term && [...part.querySelectorAll("p, li, td, th")].find((x) => !x.querySelector("p, li, td") && term.w.some((s) => x.textContent.toLowerCase().includes(s.toLowerCase())));
      if (found) found.classList.add("mhit");
      const to = found && found.offsetTop - part.offsetTop > 300 ? found : part;
      if (inPane) box.scrollTop = to.offsetTop - box.offsetTop - 12;
      else to.scrollIntoView({ block: to === part ? "start" : "center" });
    }

    // ---- Its pages ----
    const ANY = { find: "", topic: null, doc: "", show: "", sort: [] };
    let listed = []; // the terms the Terms page shows, in its order
    let back = null, aim = {}, find = "", seek = ANY, unfoldedTerms = new Set(); // back: { hash, words } to the question it was opened from; aim: { at, x, up }, the term to mark there, and the way back to the list or the card it was opened from; find: what's searched for in a document; seek: what the terms are filtered and sorted by
    async function readingPage(id, at) {
      const m = await banks.material(id), up = upTo(id);
      if (m.docs[at]) {
        const { name } = m.docs[at], terms = termsOf(m, at).length;
        return { title: name, sub: [tn(chaptersOf(m, at).length, "{n} chapter", "{n} chapters"), terms ? tn(terms, "{n} term", "{n} terms") : ""].filter(Boolean).join(", "), up, html: `<label class="pfilt mfind"><span class="find"><span>${t("Search it")}</span><input type="search" id="mFind" dir="auto" autocomplete="off" data-bank="${esc(id)}" data-doc="${esc(at)}" value="${esc(find)}"></span></label><div id="mRows">${contents(id, m, at)}</div>${kit.together.mayReplace(id, at) ? `<div class="eq"><a class="act" href="#prep/${esc(id)}/addmat/${esc(at)}">${t("Bring in a newer version")}</a>${doButton("matdrop", t("Remove it"), { v: at, cls: "act warn" })}</div>` : ""}` };
      }
      if (!m.parts[at]) return { title: t("Not found"), up, html: `<p>${t("This place isn't in the course material any more.")}</p>` };
      const { d } = m.parts[at], { parts, before, next } = chapterParts(m, at), term = aim.at === at && aim.x, from = back;
      const chapterStep = (p, words) => (p ? `<a class="act" href="${esc(placeLink(id, p.id))}">${words}</a>` : "");
      return {
        title: m.docs[d].name, sub: term ? t("Opened at {w}", { w: term.w[0] }) : parts[0].t, up: aim.up || [placeLink(id, d), t("All chapters")],
        html: `<article class="mread" dir="${wayOf(parts)}">${chapterHtml(m, parts, at)}</article><div class="eq">${chapterStep(before, t("Chapter before"))}${chapterStep(next, t("Next chapter"))}</div>${from ? `<div class="mback"><span>${esc(from.words)}</span><a class="act go" href="${esc(from.hash)}">${t("Back to the question")}</a></div>` : ""}`,
        ready: () => requestAnimationFrame(() => { if (parts[0].id !== at || term) showPlace(root, at, term); reopen(); }),
      };
    }
    // The chapters, or what fits the search: terms first, then the parts whose title or words have it.
    function contents(id, m, d) {
      const words = find.toLocaleLowerCase(), has = (s) => s.toLocaleLowerCase().includes(words);
      if (!words) return chaptersOf(m, d).map((p) => rowLink(placeLink(id, p.id), p.t || t("Beginning"), "")).join("");
      const terms = termsOf(m, d).filter((x) => x.w.some(has)).slice(0, 12), parts = M.partsOf(m, d).filter((p) => has(p.t) || has(M.plain(JSON.stringify(p.b)))).slice(0, 30);
      return terms.map((x) => `<div class="mterm" dir="auto">${doButton("term", esc(x.w.join(", ")), { v: x.id, cls: "term" })} <span>${esc(x.def)}</span></div>`).join("") + parts.map((p) => { const c = M.chapterOf(m, p.id); return `<a class="qrow" href="${esc(placeLink(id, p.id))}"><b dir="auto">${esc(p.t || t("Beginning"))}</b>${c && c.id !== p.id ? `<small dir="auto">${esc(c.t)}</small>` : ""}</a>`; }).join("") || `<p class="empty">${t("Nothing in it fits.")}</p>`;
    }
    // ---- Every term ----
    const TERMSORTS = () => ({ recent: t("Recent"), topic: t("Topic"), due: t("Due soonest"), hard: t("Hardest for me"), added: t("Newly added"), old: t("Longest since reviewed") });
    async function termsPage(id) {
      const m = await banks.material(id), all = [...M.allTerms(m), ...M.allTerms(m, true)], docs = matDocs(m).filter((d) => all.some((x) => x.d === d.id));
      if (!all.length && !kit.decks.alone(id, m).length) return { title: t("Terms"), up: upTo(id), html: `<p class="empty">${t("No terms yet. They come from a glossary in the course material.")}</p><div class="eq">${kit.decks.way(id)}</div>` };
      const topics = [...docs.flatMap((d) => chaptersOf(m, d.id)).filter((p) => all.some((x) => x.chapter && x.chapter.id === p.id)).map((p) => [p.id, p.t || t("Beginning")]), ...(all.some((x) => !x.chapter) ? [["-", t("No topic")]] : [])];
      return {
        title: t("Terms"), sub: banks.get(id).info.bank.name, up: upTo(id),
        html: `<form class="pfilt" id="termForm" data-bank="${esc(id)}"><label class="find"><span>${t("Search the terms")}</span><input type="search" data-seek="find" id="tFind" dir="auto" autocomplete="off" value="${esc(seek.find)}"></label>
<label${docs.length > 1 ? "" : ' class="lone"'}><span>${t("Topic")}</span>${topicSelect('data-seek="topic" id="tTopic"', topics, seek.topic)}</label>
${docs.length > 1 ? `<label><span>${t("Document")}</span><select data-seek="doc" id="tDoc">${options([["", t("All documents")], ...docs.map((d) => [d.id, d.name])], seek.doc)}</select></label>` : ""}
<div class="qshow"><label><span>${t("Show")}</span><select data-seek="show" id="tShow">${options([["", t("All the terms")], ["asked", t("In questions")], ["missed", t("In ones I missed")], ["due", t("Due now")], ["learning", t("Learning")], ["known", t("Known")], ["new", t("Not started")], ["out", t("Not in my cards")], ["pics", t("With a picture")], ["mark", t("Unmarked terms")], ["gone", t("Removed terms")]], seek.show)}</select></label>${sortButton('id="tSort" data-seek="sort"', TERMSORTS(), seek.sort, t("A to Z"))}</div></form><div class="eq">${kit.decks.way(id)}</div><div id="tRows">${termRows(id, m)}</div>`,
      };
    }
    // What can be done to a term where its definition shows, behind three dots. `marked` false where it isn't marked by itself, but a link that was written.
    const termActs = (id, m, k, marked = true, book) => {
      const x = m.terms[k], key = "t_" + k;
      if (x.off === "gone") return doButton("termback", t("Put it back"), { v: k, cls: "lk" });
      return kit.mistakes.line(id, key, x) + kit.dots([...(!marked ? [] : [x.off ? ["termback", k, t("Mark it again")] : ["unmark", k, t("Unmark it")]]), cards.choice(id, m, k, book), ["termoff", k, t("Remove from terms")], kit.mistakes.choice(key)]);
    };
    async function switchTerm(k, off, words) {
      const id = bankHere(), name = (await banks.material(id)).terms[k].w[0];
      let was;
      if (!(await trySave(() => banks.change(id, "material", (m) => { was = M.setOff(m, k, off); })))) return;
      tasks.toast(words(name), () => banks.change(id, "material", (m) => { for (const [i, x] of Object.entries(was)) if (m.terms[i]) { if (x) m.terms[i].off = x; else delete m.terms[i].off; } }));
    }
    // The terms that the bank's questions and their options name. Answers aren't read, and an exam saved for later isn't either.
    const askedIn = (id, m, missed) => M.termsAsked(B.unitsOf(openQs(id)).filter((u) => !missed || B.stateOf(u, did(id)) === "missed").flatMap((u) => u.all), m, { options: true });
    const isDue = (c) => !!c.due && c.due <= C.dayAt(Date.now());
    // The orders that go by the person's own cards. A term with no card, or one that wasn't started, goes last.
    const cardSorts = (stands) => {
      const byCard = (f) => (x) => { const c = stands.get(x.id); return c && c.due ? f(c) : Infinity; };
      return { due: byCard((c) => Date.parse(c.due)), hard: byCard((c) => -c.card.d), old: byCard((c) => Date.parse(c.card.at)), added: (x) => -Number(x.id.split("-t")[1] || 0) };
    };
    function termRows(id, m) {
      const words = seek.find.toLocaleLowerCase(), asked = /asked|missed/.test(seek.show) && askedIn(id, m, seek.show === "missed"), stands = cards.standing(id, m);
      const pictures = new Map();
      for (const c of cards.pictures(id, m)) pictures.set(c.id, [...(pictures.get(c.id) || []), c]);
      const inShow = { pics: (x) => pictures.has(x.id), mark: (x) => x.off === "mark", out: (x) => !stands.has(x.id), due: (x) => stands.has(x.id) && isDue(stands.get(x.id)), learning: (x) => isAt(x, "learning"), known: (x) => isAt(x, "known"), new: (x) => isAt(x, "new") }[seek.show], isAt = (x, s) => stands.has(x.id) && stands.get(x.id).state === s;
      const fits = M.allTerms(m, seek.show === "gone").filter((x) => (!inShow || inShow(x)) && hasTopic(seek.topic, x.chapter && x.chapter.id) && (!seek.doc || x.d === seek.doc) && (!asked || asked.has(x.id)) && (!words || [...x.w, x.def].some((s) => s.toLocaleLowerCase().includes(words))));
      const list = seek.sort.length ? M.sortTerms(fits, seek.sort, m, openQs(id), cardSorts(stands)) : fits, able = list.filter((x) => stands.has(x.id)), book = cards.book(id, m);
      // Pictures of no term have a row each after the terms, where nothing asks for what only a term has.
      const alone = /^(pics)?$/.test(seek.show) && !seek.topic && !seek.doc ? kit.decks.alone(id, m).filter((c) => !words || [c.name, c.def || ""].some((s) => s.toLocaleLowerCase().includes(words))) : [], inCards = new Set((pictures.get("") || []).map((c) => c.pic.id));
      // With only the ones that have a picture shown, the test asks by the pictures.
      listed = [...(seek.show === "pics" ? list.flatMap((x) => pictures.get(x.id).map((c) => c.name)) : able.map((x) => x.id)), ...alone.filter((c) => inCards.has(c.id)).map((c) => kit.CARD + c.id)];
      const aloneRow = (c) => `<details class="sheet tdet"><summary><b dir="auto">${esc(c.name)}</b><small dir="auto">${esc(kit.decks.nameOf(id, c))}</small></summary><div class="mdef"><div class="tpics"><div>${kit.decks.pic(c)}</div></div><p dir="auto">${c.def ? esc(c.def) : t("No definition yet.")}</p><div class="mdo"><a class="lk" href="#prep/${esc(id)}/decks/${esc(c.d)}/${esc(c.id)}">${c.def ? t("Change it") : t("Write one, or join a term")}</a></div></div></details>`;
      if (alone.length) setTimeout(() => kit.drawPictures(id));
      return `<p class="hint" role="status">${tn(list.length + alone.length, "{n} term", "{n} terms")}${seek.sort.map((k, n) => (n ? ", " : " · ") + TERMSORTS()[k]).join("")}</p>${listed.length ? doButton("cardmix", tn(listed.length, "Test me on it", "Test me on these {n}")) : ""}${list.map((x) => `<details class="sheet tdet" data-term="${esc(x.id)}"${unfoldedTerms.has(x.id) ? " open" : ""}><summary><b dir="auto">${esc(x.w.join(", "))}</b><small dir="auto">${esc(x.chapter ? x.chapter.t : "")}</small></summary><div class="mdef">${cards.test(id, m, x.id, book)}<div class="mdo">${doButton("tplace", t("Open in the summary"), { v: x.id, cls: "lk" })}${termActs(id, m, x.id, true, book)}</div></div></details>`).join("") + alone.map(aloneRow).join("") || `<p class="empty">${seek.topic && !seek.topic.length ? t("No topic is checked. Check one to see its terms.") : t("No term fits.")}</p>`}`;
    }
    async function seekTerms(x) {
      const id = x.form.dataset.bank;
      seek = { ...seek, [x.dataset.seek]: x.id === "tTopic" ? topicPicks(x) : x.dataset.picks == null ? x.value.trim() : x.dataset.picks.split(" ").filter(Boolean) };
      const m = await banks.material(id);
      if ($("tRows")) $("tRows").innerHTML = termRows(id, m);
    }
    // What's unfolded stays so when the list is filtered, and on the way back from the summary.
    root.addEventListener("toggle", ({ target: d }) => { if (d.matches("[data-term]")) { unfoldedTerms[d.open ? "add" : "delete"](d.dataset.term); if (!d.open) recover(d); } }, true);
    // Folded again, its definition is asked for the next time.
    async function recover(d) {
      const id = bankHere(), k = d.dataset.term, box = d.querySelector(".ftest");
      cards.cover(k);
      const m = await banks.material(id);
      if (box && box.isConnected && !d.open && m.terms[k]) box.outerHTML = cards.test(id, m, k);
    }
    const materialRows = async (id) => {
      const m = await banks.material(id);
      return `<section>${heading(t("Course material"))}${matDocs(m).map((d) => { const n = termsOf(m, d.id).length; return rowLink(placeLink(id, d.id), d.name, [tn(chaptersOf(m, d.id).length, "{n} chapter", "{n} chapters"), n ? tn(n, "{n} term", "{n} terms") : ""].filter(Boolean).join(", ")); }).join("")}${Object.keys(m.terms).length ? rowLink("#prep/" + id + "/terms", t("Terms"), t("All, with definitions")) : ""}${rowLink("#prep/" + id + "/addmat", t("Add course material"), Object.keys(m.docs).length ? "" : t("A summary, or any document about the course"))}</section>`;
    };
    // The chapter to read before practising a topic.
    async function readFirst(id, topic) {
      const m = await banks.material(id), at = topic && M.chapterFor(m, topic);
      return at ? `<p class="hint">${t("Read about it first:")} <a class="lk" href="${esc(placeLink(id, at))}"><bdi>${esc(m.parts[at].t)}</bdi></a></p>` : "";
    }

    // ---- Adding a document ----
    let got = null; // { bank, name, parts, into } once a file was read
    async function readDoc(f) {
      const bytes = new Uint8Array(await f.arrayBuffer()), kind = (/\.(\w+)$/.exec(f.name) || ["", ""])[1].toLowerCase();
      if (kind === "docx") {
        const files = await TC.formats.unzip(bytes, { also: TC.docx.wanted, most: 1e8 });
        return M.fromLines(TC.docx.read(Object.fromEntries(files.filter((p) => TC.docx.wanted(p.name) && !TC.docx.isPicture(p.name)).map((p) => [p.name, decode(p.bytes)]))));
      }
      if (kind === "pdf") {
        const doc = await TC.pdfRead.open(bytes);
        doc.close();
        return doc.thin ? [] : M.fromLines(doc.lines);
      }
      return textParts(decode(bytes), /^html?$/.test(kind));
    }
    // Parsed apart from the page, so nothing in it runs or loads.
    const textParts = (text, isHtml) => (isHtml ? M.fromHtml(new DOMParser().parseFromString(text, "text/html").body) : M.fromMarkdown(text));
    async function addMatPage(id, into) {
      const m = await banks.material(id), old = m.docs[into], mine = got && got.bank === id ? got : null;
      let found = "";
      if (mine) {
        const test = M.blank(), d = M.addTo(test, "x", mine.parts), topics = B.inTurn(banks.get(id)).map((x) => x.name), fit = topics.filter((x) => M.chapterFor(test, x)).length, terms = Object.keys(test.terms).length;
        let gone = [], maybe = M.maybeTerms(test, d);
        if (old) {
          const next = structuredClone(m);
          M.addTo(next, old.name, mine.parts, into);
          gone = M.lostTerms(m, next);
          maybe = M.maybeTerms(next, into);
        }
        const foldList = (id, title, names) => (names.length ? `<details class="sheet" id="${id}"><summary>${title}<small>${names.length}</small></summary><p dir="auto">${esc(names.join(", "))}</p></details>` : "");
        const fact = (name, words) => `<div class="prow"><b>${name}</b><small>${words}</small></div>`;
        found = `<section>${heading(t("Found in it"))}${fact(t("Chapters"), chaptersOf(test, d).length)}${fact(t("Terms with a definition"), terms || t("None, it has no glossary"))}${topics.length ? fact(t("Topics that match a chapter"), t("{a} of {b}", { a: fit, b: topics.length })) : ""}${foldList("matLost", t("Terms it would remove"), gone.map((x) => x.w[0]))}${foldList("matMaybe", t("Words that may be terms"), maybe)}${gone.length ? `<p class="mwarn">${tn(gone.length, "Replacing it takes {n} term off the Terms page, since the new version doesn't have it.", "Replacing it takes {n} terms off the Terms page, since the new version doesn't have them.")}</p>` : ""}<div class="eq"><button type="submit" class="act go">${old ? t("Replace it") : t("Add it")}</button></div></section>`;
      }
      return {
        title: old ? t("Bring in a newer version") : t("Add course material"), sub: old ? old.name : banks.get(id).info.bank.name, up: old ? [placeLink(id, into), old.name] : upTo(id),
        html: `<form id="matForm" class="pform" data-bank="${esc(id)}" data-into="${esc(old ? into : "")}"><div class="stack"><label><span>${t("Name")}</span><input type="text" id="matName" dir="auto" maxlength="80" value="${esc(mine ? mine.name : old ? old.name : "")}" placeholder="${t("Such as Course summary")}"></label></div><p>${t("Word, PDF, a web page or text. It's read on this device and goes only to your private repo.")}</p><div class="eq"><label class="act file${mine ? "" : " go"}">${t("Choose a file")}<input type="file" id="matFile" accept=".docx,.pdf,.html,.htm,.md,.txt"></label></div><details><summary>${t("Paste the text instead")}</summary><textarea id="matText" rows="6" dir="auto" aria-label="${t("Paste the text instead")}"></textarea><div class="eq">${doButton("matread", t("Read it"))}</div></details><p class="msg" id="matMsg" role="status"></p>${found}</form>`,
      };
    }
    const matSay = (words) => { $("matMsg").textContent = words; $("matMsg").classList.add("bad"); };
    async function takeDoc(read, name) {
      const { bank } = $("matForm").dataset, typed = $("matName").value.trim();
      let parts = [];
      try { parts = await read(); } catch (e) { window.Keel.errlog.note("course material", String(e && e.name)); return matSay(t("It can't be opened")); }
      if (!parts.length) return matSay(t("No text was found in it. A scan can't be read here."));
      got = { bank, name: typed || name, parts };
      drawPrep();
    }
    // A document as it was in `was`, the bank's material before it was replaced or removed.
    const docAsWas = (id, d, was) => banks.change(id, "material", (m) => { M.dropFrom(m, d); for (const c of ["docs", "parts", "terms"]) for (const [k, x] of Object.entries(was[c])) if (k === d || x.d === d) m[c][k] = x; });
    async function saveDoc(form) {
      const { bank: id, into } = form.dataset, name = $("matName").value.trim();
      if (!got) return matSay(t("Choose a file first."));
      if (!name) return matSay(t("Give it a name first."));
      const was = await banks.material(id);
      let d;
      if (!(await trySave(() => banks.change(id, "material", (m) => { d = M.addTo(m, name, got.parts, into, kit.together.docsFrom(id)); })))) return;
      tasks.toast(into ? t("Replaced.") : t("Added."), into ? () => docAsWas(id, into, was) : undefined);
      got = null;
      goTo(placeLink(id, d));
    }

    // ---- A term ----
    let paneAt = null, scrolled = 0; // { id, part }: what's open beside the question, on a wide screen
    // Settings can be open over the page, so the address isn't always this one's.
    const isQuestion = () => /^#prep\/[^/]+\/(go|q|mock)\b/.test(pageHere());
    async function openPlace(id, part, term) {
      if (isQuestion() && wide.matches) {
        const inside = $("mPane") && $("mPane").contains(document.activeElement);
        paneAt = { id, part };
        await drawPrep();
        if (!$("mPane")) return;
        // The link that was pressed there is gone with its chapter.
        if (inside) $("mPane").focus({ preventScroll: true });
        return showPlace($("mPane"), part, term, true);
      }
      if (isQuestion()) back = { hash: pageHere(), words: $("headline").textContent };
      aim = { at: part, x: term, up: /\/terms$/.test(pageHere()) ? [pageHere(), t("Terms")] : /\/cards\//.test(pageHere()) ? [pageHere(), t("Flashcards")] : null };
      goTo(placeLink(id, part));
    }
    // A definition open in place: { i, k, line }, the term's place among the page's terms, the term, and the words it's in.
    let unfolded = null;
    const termsHere = () => [...root.querySelectorAll(".prop .term, .compare .term, .mread .tword")];
    // What a definition opens under: the term's line, or the whole table it's in. In a list it opens inside the item.
    const foldHere = () => root.querySelector(".prop .mdef, .compare .mdef, .mread .mdef");
    const besideOf = (b) => b.closest(".mtable, li, p");
    function lineWords(line) {
      const copy = line.cloneNode(true);
      for (const x of copy.querySelectorAll(".mdef")) x.remove();
      return copy.textContent;
    }
    // The questions about a term, of those there are to practise, and where in the summary they were asked for.
    let askedAt = null; // { id, k: the term, part, open: true once they're being practised, so it opens again on the way back }
    // One that has the term only in an option isn't among them: getting there from the term would hint at the answer.
    async function askedAbout(id, k) {
      const units = B.unitsOf(openQs(id)), ids = new Set(M.termsAsked(units.flatMap((u) => u.all), await banks.material(id)).get(k));
      return units.filter((u) => u.all.some((q) => ids.has(q.id)));
    }
    // What practising them is called, and the way back to the place in the summary it began at.
    async function aboutTerm(id, k) {
      const m = await banks.material(id), x = m.terms[k], part = askedAt && askedAt.id === id && askedAt.k === k && m.parts[askedAt.part] ? askedAt.part : x && x.p;
      return x ? { title: x.w[0], up: [placeLink(id, part), M.chapterOf(m, part).t || t("Beginning")] } : { title: t("Practise") };
    }
    // Put back after each drawing, unless the page has other words now.
    async function unfold() {
      const at = unfolded, id = bankHere(), m = at && (await banks.material(id)), units = at ? await askedAbout(id, at.k) : [];
      if (at !== unfolded) return;
      const old = foldHere();
      if (old) old.remove();
      for (const b of termsHere()) b.removeAttribute("aria-expanded");
      const from = at && termsHere()[at.i], x = at && m.terms[at.k];
      if (!x || !from || from.dataset.v !== at.k || lineWords(besideOf(from)) !== at.line) { unfolded = null; return; }
      const box = el("div", "mdef"), row = el("div", "mdo"), chapter = M.chapterOf(m, x.p), line = besideOf(from), inside = from.closest(".mpart");
      box.innerHTML = cards.test(id, m, at.k);
      // Not when the place it would open is the one it's in, or is beside it already.
      if (inside ? inside.id !== "p-" + x.p : !$("mPane")) {
        const more = el("button", "lk", inside ? t("Go to where it's taught") : t("Open in the summary"));
        more.type = "button";
        more.title = chapter ? chapter.t : "";
        more.addEventListener("click", () => openPlace(id, x.p, x));
        row.append(more);
      }
      row.insertAdjacentHTML("beforeend", termActs(id, m, at.k, !from.hasAttribute("data-own")));
      box.append(row);
      // Beside a question there's only the definition: practising others would leave that one.
      if (inside && !from.closest(".mpane") && units.length) {
        askedAt = { id, k: at.k, part: inside.id.slice(2) };
        const state = { done: t("Right", { _: "mine" }), missed: t("Missed"), new: t("Not tried") };
        box.insertAdjacentHTML("beforeend", `<h4>${tn(units.length, "{n} question asks about it", "{n} questions ask about it")}</h4><div class="mask">${units.map((u) => doButton("about", `<span dir="auto">${esc(u.q.t)}</span><small>${state[B.stateOf(u, did(id))]}</small>`, { v: at.k, cls: "", more: ` data-qn="${esc(u.q.id)}"` })).join("")}</div>${doButton("about", tn(units.length, "Practise it", "Practise these {n}"), { v: at.k, cls: "act go" })}`);
      }
      from.setAttribute("aria-expanded", "true");
      if (line.nodeName === "LI") line.insertBefore(box, line.querySelector(":scope > ul, :scope > ol, :scope > .mtable")); else line.after(box);
    }
    // `prefs.prep.terms`: "here" unfolds the definition under its line, "summary" opens the place in the summary, and
    // "both", when it's left out, does the two. On a narrow screen the summary would hide the question, so there "both"
    // unfolds it and leaves the summary one press away.
    async function openTerm(k, b) {
      const id = bankHere(), m = await banks.material(id), x = m.terms[k], { terms = "both" } = showPrefs(), i = termsHere().indexOf(b);
      if (!x) return m.parts[k] ? openPlace(id, k) : undefined;
      if (terms === "summary" || i < 0) return openPlace(id, x.p, x);
      const again = foldAt(b, k, i);
      if (!again && terms === "both" && wide.matches && isQuestion()) await openPlace(id, x.p, x);
      await showFold(i);
    }
    // A term in the summary itself always opens where it's read: "the summary" is already here.
    async function openWord(k, b) {
      const i = termsHere().indexOf(b);
      foldAt(b, k, i);
      await showFold(i);
    }
    // Back from practising a term's questions, it's open as it was.
    function reopen() {
      const b = askedAt && askedAt.open && root.querySelector("#p-" + CSS.escape(askedAt.part) + ` .tword[data-v="${CSS.escape(askedAt.k)}"]`);
      if (!b) return;
      askedAt.open = false;
      if (!unfolded) openWord(askedAt.k, b);
    }
    // Opens a term's definition, or closes it when it's the one that's open, and tells which.
    function foldAt(b, k, i) {
      const again = !!unfolded && unfolded.i === i && unfolded.k === k;
      cards.cover(k);
      unfolded = again ? null : { i, k, line: lineWords(besideOf(b)) };
      return again;
    }
    async function showFold(i) {
      await unfold();
      const now = termsHere()[i], box = foldHere();
      if (now) now.focus({ preventScroll: true });
      if (box) box.scrollIntoView({ block: "nearest" });
    }
    // What's open beside the question goes when another page is opened, and stays from one question to the next.
    async function besideQuestion(html) {
      scrolled = $("mPane") ? $("mPane").scrollTop : 0;
      if (!paneAt || !isQuestion() || !wide.matches || paneAt.id !== bankHere()) { paneAt = null; return html; }
      const m = await banks.material(paneAt.id);
      if (!m.parts[paneAt.part]) return html;
      const { parts } = chapterParts(m, paneAt.part);
      return `<div class="mside"><div>${html}</div><aside id="mPane" class="mpane" tabindex="-1" aria-label="${t("Course material")}"><div class="eq"><b dir="auto">${esc(m.docs[m.parts[paneAt.part].d].name)}</b>${doButton("paneoff", t("Close"))}</div><article class="mread" dir="${wayOf(parts)}">${chapterHtml(m, parts, paneAt.part)}</article></aside></div>`;
    }

    const keepPlace = () => { if ($("mPane")) $("mPane").scrollTop = scrolled; if (unfolded) unfold(); };

    // ---- Beside an answer ----
    // A line can break after a button, so what ends the words after a term is held to it (U+2060).
    const linked = (text, m) => M.linksIn(text, m).map((x, i, all) => { const s = x.to ? `<button type="button" class="term" data-prep="term" data-v="${esc(x.to)}"${x.own ? " data-own" : ""}>${esc(x.s)}</button>` : (i && all[i - 1].to && /^[.,:;?!)]/.test(x.s) ? "\u2060" : "") + esc(x.s); return x.bold ? `<b>${s}</b>` : s; }).join("");
    const wordsHtml = (text, m) => (text || "").split(/\n+/).filter(Boolean).map((s) => `<p dir="auto">${linked(s, m)}</p>`).join("");
    const restsOn = (id, x, m) => ((x.beyond && !x.src ? `<p class="hint">${t("This isn't in your course material.")}</p>` : (x.from || []).some((p) => m.parts[p]) ? `<p class="hint">${t("From:")} ${x.from.filter((p) => m.parts[p]).map((p) => `<button type="button" class="term" data-prep="term" data-v="${esc(p)}"><bdi>${esc(m.parts[p].t || t("Beginning"))}</bdi></button>`).join(", ")}</p>` : "")) + srcTag(x);
    // Whoever got it wrong can propose, and so can anyone when nothing was supplied.
    const canPropose = (id, q, answer, pick) => { const ok = B.rightOf(answer); return !ok || (pick != null ? !ok.includes(pick) : (did(id)(q.id) || {}).s === "missed"); };
    // The supplied answer, or that there's none, and then what explains it and what was proposed instead. `quiet`: with nothing to press.
    async function answerHtml(id, q, answer, { pick = null, quiet = false } = {}) {
      const [m, p] = await Promise.all([banks.material(id), banks.proposals(id)]), why = p.whys[q.id], out = [givenHtml(q, answer)], given = !!((answer || {}).given || []).length, to = "#prep/" + id + "/propose/" + q.id;
      // The three dots of something Claude wrote, after the way to its report once there's one. What the person wrote is only edited.
      const besides = (key, x, more = []) => `<span class="beside">${kit.mistakes.line(id, key, x)}${kit.dots([...more, kit.mistakes.choice(key)])}</span>`;
      if (why && given && showPrefs().whys !== false) out.push(`<div class="prop"><div class="by"><small>${why.by === "claude" ? t("Why, by Claude") : t("Why, by you")}</small>${quiet ? "" : why.by === "claude" ? besides("y_" + q.id, why, [["propedit", to + "/why", t("Edit")]]) : `<a class="lk" href="${esc(to)}/why">${t("Edit")}</a>`}</div>${wordsHtml(why.text, m)}${restsOn(id, why, m)}</div>`);
      if (given && showPrefs().whys !== false) out.push(kit.together.whysHtml(id, q, (s) => wordsHtml(s, m)));
      const everyones = showPrefs().proposed !== false && kit.together.proposedHtml(id, q, p, (s) => wordsHtml(s, m), quiet || !p.claude[q.id] ? "" : besides("p_" + q.id, p.claude[q.id]));
      if (everyones) out.push(everyones);
      else if (showPrefs().proposed !== false) {
        for (const who of ["claude", "me"]) {
          const x = p[who][q.id];
          if (!x) continue;
          out.push(`<div class="prop" data-by="${who}"><div class="by"><small>${who === "claude" ? t("Claude's proposal, not official") : t("Your proposal")}</small>${who === "claude" ? `<small>${SURE[x.sure] || ""}</small>${quiet ? "" : besides("p_" + q.id, x)}` : quiet ? "" : `<a class="lk" href="${esc(to)}">${t("Edit")}</a>`}</div>${(x.pick || []).map((n) => `<p dir="${way(q)}"><i>${esc(letter(q, n))}</i> <b><bdi>${esc(q.o[n] || "")}</bdi></b></p>`).join("")}${wordsHtml(x.text, m)}${x.doubt ? `<p><b>${t("Why it's unsure")}</b></p>${wordsHtml(x.doubt, m)}` : ""}${restsOn(id, x, m)}</div>`);
        }
      }
      if (quiet) return out.join("");
      const adds = [showPrefs().proposed !== false && !p.me[q.id] && canPropose(id, q, answer, pick) ? `<a class="act" href="${esc(to)}">${t("Propose my answer")}</a>` : "", given && !why ? `<a class="act" href="${esc(to)}/why">${t("Explain the answer")}</a>` : ""].join("");
      from.set(q.id, { hash: pageHere(), pick });
      return out.join("") + (adds ? `<div class="eq">${adds}</div>` : "");
    }

    // With nothing supplied, a proposal is still covered until it's asked for.
    async function hasProposal(id, k) { const p = await banks.proposals(id); return showPrefs().proposed !== false && !!(p.me[k] || p.claude[k] || kit.together.hasOthers(id, k)); }

    // ---- Writing one ----
    const from = new Map(); // by question, where its answer was shown last: to go back there, and to start with the option that was picked
    async function proposePage(id, k, what) {
      const raw = banks.get(id).questions[k], up = ["#prep/" + id + "/q/" + k, t("The question")];
      if (!raw) return { title: t("Question not found"), html: "", up: upTo(id) };
      const q = { ...raw, id: k }, p = await banks.proposals(id), isWhy = what === "why", had = isWhy ? p.whys[k] : p.me[k], shown = from.get(k), now = had && had.pick ? had.pick[0] : shown ? shown.pick : null;
      const pickOption = (text, n) => `<label class="opt"><input type="radio" name="propPick" value="${n}"${now === n ? " checked" : ""}><span><i>${esc(letter(q, n))}</i> <bdi>${esc(text)}</bdi></span></label>`;
      return {
        title: isWhy ? t("Explain the answer") : t("Propose my answer"), sub: banks.get(id).info.bank.name, up: shown ? [shown.hash, t("The question")] : up,
        html: `<form id="propForm" class="qcard" data-bank="${esc(id)}" data-qn="${esc(k)}" data-what="${isWhy ? "why" : "me"}">${questionHtml(q, isWhy ? plainOption(q) : pickOption)}<label class="pnote"><span>${isWhy ? t("Why this is the answer") : t("Why you think so")}</span><textarea id="propText" rows="5" dir="auto">${esc(had ? had.text || "" : "")}</textarea></label><p class="hint">${t("Terms from your course material become links by themselves.")}${isWhy ? "" : " " + t("A proposal changes neither the supplied answer nor your score.")}</p>${kit.together.aloneTick(id, k)}<p class="eerr" id="propErr" role="alert"></p><div class="eq"><button type="submit" class="act go">${t("Save")}</button>${had ? doButton("propdrop", t("Remove it"), { v: k, cls: "act warn" }) : ""}</div></form>`,
      };
    }
    const goBackTo = (id, k) => goTo((from.get(k) || { hash: "#prep/" + id + "/q/" + k }).hash);
    async function saveProp(form) {
      const { bank: id, qn: k, what } = form.dataset, q = banks.get(id).questions[k], picked = form.querySelector("[name=propPick]:checked"), text = $("propText").value.trim(), isWhy = what === "why";
      if (!isWhy && q.o.length && !picked) return ($("propErr").textContent = t("Pick an option first."));
      if (!text && (isWhy || !q.o.length)) return ($("propErr").textContent = t("Write it first."));
      const tick = $("propShare"), at = new Date().toISOString(), rec = isWhy ? { text, by: "me", at } : { ...(picked ? { pick: [Number(picked.value)] } : {}), ...(text ? { text } : {}), at };
      if (await trySave(() => banks.whole(id, ({ proposals, shared }) => { proposals[isWhy ? "whys" : "me"][k] = rec; if (tick) { if (tick.checked) delete shared.alone[k]; else shared.alone[k] = true; } }), t("Saved"))) goBackTo(id, k);
    }

    const does = {
      term: (v, b) => openTerm(v, b),
      word: (v, b) => openWord(v, b),
      about: (v, b) => { askedAt.open = true; practiseAbout(bankHere(), v, b.dataset.qn); },
      tplace: async (k) => { const id = bankHere(), x = (await banks.material(id)).terms[k]; if (x) openPlace(id, x.p, x); },
      unmark: (k) => switchTerm(k, "mark", (w) => t("{w} isn't marked any more.", { w })),
      termoff: (k) => switchTerm(k, "gone", (w) => t("{w} was removed from the terms.", { w })),
      termback: (k) => switchTerm(k, null, (w) => t("{w} is back.", { w })),
      propedit: (to) => goTo(to),
      paneoff: () => { paneAt = null; drawPrep(); },
      matread: () => takeDoc(async () => textParts($("matText").value, /<(p|h[1-6]|table|ul|ol)\b/i.test($("matText").value)), t("Course summary")),
      matdrop: async (d) => {
        const id = bankHere(), was = await banks.material(id), { name } = was.docs[d];
        if (!(await sure({ title: t("Remove {b}?", { b: name }), text: t("Explanations stay, but their links to it stop working."), yes: t("Remove"), no: t("Keep it") }))) return;
        if (await trySave(() => banks.change(id, "material", (m) => M.dropFrom(m, d)))) { goTo("#prep/" + id); tasks.toast(t("Removed."), () => docAsWas(id, d, was)); }
      },
      propdrop: async (k) => {
        const { bank: id, what } = $("propForm").dataset, c = what === "why" ? "whys" : "me", was = (await banks.proposals(id))[c][k];
        if (await trySave(() => banks.change(id, "proposals", (p) => { delete p[c][k]; }))) { goBackTo(id, k); tasks.toast(t("Removed."), async () => { await banks.change(id, "proposals", (p) => { p[c][k] = was; }); }); }
      },
    };
    function matChanged(x) {
      if (x.matches("select[data-seek]")) { seekTerms(x); return true; }
      if (x.id !== "matFile") return false;
      const [f] = x.files;
      if (f) takeDoc(() => readDoc(f), f.name.replace(/\.\w+$/, ""));
      return true;
    }
    async function matTyped(x) {
      if (x.id === "tFind") return seekTerms(x);
      if (x.id !== "mFind") return;
      find = x.value.trim();
      const m = await banks.material(x.dataset.bank);
      if ($("mRows")) $("mRows").innerHTML = contents(x.dataset.bank, m, x.dataset.doc);
    }
    const matSent = (form) => { const f = { matForm: saveDoc, propForm: saveProp }[form.id]; if (f) f(form); return !!f; };
    // A page of its own was left: the way back and the marked term are for the next one that's opened from a question.
    const matLeft = (at) => { if (!/\/(read\/|go\/about-)/.test(at)) askedAt = null; if (!/\/read\//.test(at)) { back = null; aim = {}; find = ""; if (!/\/terms$/.test(at)) { seek = ANY; unfoldedTerms.clear(); } } if (!/\/addmat/.test(at)) got = null; };
    return { pages: { read: readingPage, terms: termsPage, addmat: addMatPage, propose: proposePage }, rows: materialRows, readFirst, askedAbout, aboutTerm, answerHtml, wordsHtml, linked, restsOn, SURE, termActs, listed: () => listed, hasProposal, beside: besideQuestion, settle: keepPlace, does, changed: matChanged, typed: matTyped, sent: matSent, left: matLeft };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createMaterialPages = createMaterialPages;
})();
