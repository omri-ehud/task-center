// Letting Claude make a question bank from exam files, on window.TaskCenter.createByClaude. Off until it's chosen in
// Settings, Exam prep (meta/prefs.prep.by). making.js reads the files and shows the exams first, as when the app makes the
// bank itself, and then hands them here. handover.js has what Claude is told and what's checked in what comes back.
//
//   "repo"   the files go to a branch of their own in the person's private repo, and a link opens a Claude session there.
//            What it pushes, on that branch or another, is found, checked and put in the bank. Pages: #prep/<bank>/wait,
//            and #prep/<bank>/files, which asks whether to delete the files.
//   "chat"   for an ordinary chat, which a free account has: one exam at a time, its files to attach and what Claude made to
//            open. Page: #prep/<bank>/chat. The files wait in banks.aside, on this device alone.
//
// For a bank that's there, `into` says which. In the repo the files then have a place of their own, as if they were a new bank, and
// what comes back joins the bank it's for (adding.js).
//
// In the store's practice/b:<bank>: hand { branch, name, into, sits, reads, files, size, at, from, came, kept } while the files are
// in the repo, so every device knows, and chat, how many exams still wait for one.
(function () {
  const WAYS = ["device", "repo", "chat"], MOST_FILE = 4e7, GITHUB_MOST = 1e10, LOOK_EVERY = 45000;
  const TYPES = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

  function createByClaude(kit) {
    const { t, tn, esc, $, i18n, download, sure, sync, store, banks, raw, adding, B, kept, bankAbout, setAbout, trySave, tasks, slug, upTo, picName, doButton, bankLink, rowLink, barLine, heading, drawPrep, goTo } = kit;
    const TC = window.TaskCenter, H = TC.handover, R = TC.examRead, J = TC.bankjoin, { repo } = sync;
    const bankWay = () => { const { by } = (((store.all().meta || {}).prefs || {}).prep) || {}; return WAYS.includes(by) ? by : "device"; };
    const chatSay = (words) => { const m = $("cMsg"); if (m) { m.textContent = words; m.classList.add("bad"); } };

    // ---- Into the repo ----
    // `p`: { name, into, exam, exams: [{ s, name, year, n, files: [{ at, role }] }], files: [{ name, bytes, got }], syllabus, left }
    async function handOver(p, step) {
      const exams = H.nameFiles(p.exams, p.files), id = slug(p.name), branch = "exams-" + id, all = exams.flatMap((e) => e.files), out = [];
      const syllabus = p.syllabus ? "syllabus." + p.syllabus.name.split(".").pop().toLowerCase() : "";
      const bankCode = await (await fetch("src/bank.js")).text();
      for (const [i, f] of all.entries()) {
        step(i, all.length);
        const { bytes, got } = p.files[f.at];
        out.push({ path: "files/" + f.as, sha: await repo.keepBlob(bytes) }, { path: "read/" + f.read, text: H.markedText(got.lines) });
      }
      if (syllabus) out.push({ path: syllabus, sha: await repo.keepBlob(p.syllabus.bytes) });
      out.push({ path: "INSTRUCTIONS.md", text: H.repoRules({ id, name: p.name, exams, lang: i18n.lang, syllabus, topics: p.into ? B.inTurn(raw.get(p.into)) : [] }) }, { path: "bank.js", text: bankCode }, { path: "check.js", text: H.CHECK });
      await repo.startBranch(branch, out, "Exam files for a question bank");
      const sits = Object.fromEntries(exams.map(({ s, name, year, n, mixed }) => [s, { name, ...(year ? { year } : {}), ...(n ? { n } : {}), ...(mixed ? { mixed } : {}) }]));
      await banks.aside.put(id + "/.made", { left: p.left, missing: {} });
      await setAbout(id, { ...(p.exam ? { exam: p.exam } : {}), hand: { branch, name: p.name, ...(p.into ? { into: p.into } : {}), sits, reads: Object.fromEntries(exams.map((e) => [e.s, e.files.map((f) => f.read)])), files: all.length, size: all.reduce((n, f) => n + p.files[f.at].bytes.length, 0), at: new Date().toISOString() } });
      goTo("#prep/" + id + "/wait");
    }
    const tooBig = (files) => files.find((f) => f.bytes.length > MOST_FILE);

    // ---- Out of it again ----
    const hands = () => Object.entries(kept()).filter(([k, d]) => k.startsWith("b:") && d.hand).map(([k, d]) => ({ ...d.hand, id: k.slice(2) }));
    const isWaiting = (h) => !h.came, trees = new Map(), found = new Map(); // trees by commit; what's there for each bank
    let looking = null, lookedAt = 0;
    const readText = async (sha) => window.Keel.github.b64decode(await repo.blob(sha));
    async function lookFor(h, heads) {
      let best = null;
      for (const b of heads) {
        if (!trees.has(b.sha)) trees.set(b.sha, Object.fromEntries((await repo.tree(b.sha)).map((f) => [f.path, f.sha])));
        const tree = trees.get(b.sha), at = "banks/" + h.id + "/";
        if (!tree[at + "questions.json"]) continue;
        let n = 0, report = {};
        // Claude may have pushed half a file, which the next push puts right.
        try { n = Object.keys(JSON.parse(await readText(tree[at + "questions.json"])).sittings).length; } catch (e) { /* counted as none */ }
        try { if (tree[at + "report.json"]) report = JSON.parse(await readText(tree[at + "report.json"])) || {}; } catch (e) { /* not done yet */ }
        const done = report.done === true;
        if (!best || done > best.done || (done === best.done && n > best.n)) best = { branch: b.name, sha: b.sha, tree, at, n, report, done };
      }
      return best;
    }
    // Looks in the repo for what Claude pushed, and takes in every bank that's finished.
    function lookInRepo() {
      looking = looking || (async () => {
        lookedAt = Date.now();
        try {
          const heads = await repo.branches();
          for (const h of hands().filter(isWaiting)) {
            const got = await lookFor(h, heads), had = found.get(h.id);
            if (got && !(had && had.sha === got.sha)) found.set(h.id, got);
            if (got && got.done && !(found.get(h.id).bad || []).length) await takeIn(h);
          }
        } finally { looking = null; }
      })();
      return looking;
    }
    // What Claude made, an exam at a time, as bankadd.js takes it. Its own ids mean nothing in the bank, so a topic goes by its name
    // and the questions it says are one by `group`.
    function examsMade({ questions: f, answers, claude }, sits, { ready, aside }) {
      return Object.entries(f.sittings).map(([s, x]) => ({
        ...x, ...sits[s],
        qs: B.listQuestions(f, (q) => q.s === s).map(({ id: k, topic, g, w, rel, maybe, has, loose, ...q }) => ({ ...q, given: (answers[k] || {}).given || [], ...(claude[k] ? { claude: claude[k] } : {}), ...(topic ? { topicName: f.topics[topic].name, topicTurn: f.topics[topic].n } : {}), ...(g ? { group: g } : {}), ready: ready(k, q), aside: aside(k) })),
      }));
    }
    const dated = (claude) => { const at = new Date().toISOString(); return Object.fromEntries(Object.entries(claude).map(([k, x]) => [k, { ...x, at }])); };
    async function takeIn(h) {
      const got = found.get(h.id), { tree, at, report } = got, json = async (path) => (tree[path] ? JSON.parse(await readText(tree[path])) : null);
      let back;
      try { back = H.takeBack({ questions: await json(at + "questions.json"), answers: await json(at + "answers.json") }, h); } catch (e) { if (e.kind) throw e; back = { bad: ["a file isn't whole"] }; }
      const { questions, answers, claude, bad } = back;
      if (bad.length) { got.bad = bad; return drawPrep(); }
      const words = {}, pictures = {}, bytesOf = async (path) => window.Keel.github.base64ToBytes(await repo.blob(tree[path]));
      for (const [s, reads] of Object.entries(h.reads)) if (questions.sittings[s]) words[s] = (await Promise.all(reads.filter((r) => tree["read/" + r]).map((r) => readText(tree["read/" + r])))).join("\n");
      H.compareWords(questions.questions, words);
      B.guessExams(questions, Object.keys(questions.questions));
      const shown = new Set(Array.isArray(report.covered) ? report.covered : Object.keys(questions.questions));
      for (const [k, q] of Object.entries(questions.questions)) {
        const lost = (q.pic || []).filter((p) => !tree[at + "pictures/" + p]);
        for (const p of q.pic || []) if (!lost.includes(p)) pictures[p] = await bytesOf(at + "pictures/" + p);
        if (lost.length) { q.pic = q.pic.filter((p) => !lost.includes(p)); if (!q.pic.length) delete q.pic; q.doubt = [...new Set([...(q.doubt || []), "picture"])]; }
        if (q.doubt && tree["pages/" + k + ".jpg"]) await banks.aside.put(h.id + "/" + k, { type: "jpg", bytes: await bytesOf("pages/" + k + ".jpg"), lines: [], held: [], covered: shown.has(k) });
      }
      const into = h.into && raw.get(h.into) ? h.into : "";
      if (into) {
        const handName = (p) => "p-" + J.hashOf([h.id, p]) + "." + p.split(".").pop();
        const ok = await trySave(async () => {
          await adding.bringIn(into, examsMade({ questions, answers, claude: dated(claude) }, h.sits, {
            ready: (k, q) => async () => { const pic = []; for (const p of q.pic || []) { await raw.keepPicture(into, handName(p), pictures[p]); pic.push(handName(p)); } return { pic }; },
            aside: (k) => () => raw.aside.get(h.id + "/" + k),
          }), "claude");
          const { id, ...hand } = h;
          await setAbout(id, { hand: { ...hand, came: true, from: copyIn(got) } });
        });
        if (!ok) return;
        for (const k of Object.keys(questions.questions)) await raw.aside.drop(h.id + "/" + k);
        found.delete(h.id);
        if (location.hash === "#prep/" + h.id + "/wait") goTo("#prep/" + into + "/made");
        return;
      }
      const made = (await banks.aside.get(h.id + "/.made")) || { left: [] }, isPair = (x) => Array.isArray(x) && x.length === 2 && x.every(Number.isInteger), { topics, repeats } = report.agreed || {};
      const missing = Object.fromEntries(Object.entries(report.missing || {}).filter(([s, ns]) => h.sits[s] && Array.isArray(ns) && ns.every(Number.isInteger)));
      const ok = await trySave(async () => {
        await banks.aside.put(h.id + "/.made", { ...made, missing, by: "claude", agreed: { ...(isPair(topics) ? { topics } : {}), ...(isPair(repeats) ? { repeats } : {}) } });
        await banks.put(h.id, { questions, answers, pictures, ...(Object.keys(claude).length ? { proposals: { me: {}, claude: dated(claude), whys: {} } } : {}) });
        const { id, ...hand } = h;
        await setAbout(id, { hand: { ...hand, came: true, from: copyIn(got) } });
      });
      if (!ok) return;
      found.delete(h.id);
      if (location.hash === "#prep/" + h.id + "/wait") goTo("#prep/" + h.id + "/made");
      else tasks.toast(t("Claude finished {b}.", { b: h.name }));
    }
    sync.onState((s) => { if (s.mode === "synced" && hands().some(isWaiting) && Date.now() - lookedAt > LOOK_EVERY) lookInRepo().then(drawIfWaiting, () => { /* the page says so when it's asked there */ }); });
    const drawIfWaiting = () => { if (/^#prep\/[^/]+\/wait$/.test(location.hash)) drawPrep(); };
    const claudeLink = (h) => { const { owner, repo: name } = sync.where; return "https://claude.ai/code/new?q=" + encodeURIComponent(t("Take the branch {b} (git fetch origin {b}), read INSTRUCTIONS.md there and do what it says.", { b: h.branch })) + "&repo=" + encodeURIComponent(owner + "/" + name) + "&branch=" + encodeURIComponent(h.branch); };

    const upOf = (h) => (h && h.into && banks.get(h.into) ? upTo(h.into) : ["#prep/banks", t("Your banks")]);
    function waitPage(id) {
      const h = hands().find((x) => x.id === id), of = Object.keys(h.sits).length, got = found.get(id), n = Math.min(got ? got.n : 0, of), bad = (got && got.bad) || [];
      return {
        title: t("With Claude"), sub: h.name, up: upOf(h),
        html: !sync.where ? `<p>${t("Connect your private repo on this device to see how it's going.")}</p><div class="eq"><a class="act go" href="#settings/sync">${t("Open Sync")}</a></div>` : `<section class="pend" role="status"><p class="big">${n ? t("{a} of {b} exams are in", { a: n, b: of }) : t("Waiting for Claude")}</p>${barLine(n, of)}</section>
<ol class="csteps"><li>${t("Open Claude and press send there. The message is filled in.")}</li><li>${h.into && Object.keys((raw.get(h.into) || { topics: {} }).topics).length ? t("It reads the exams by itself, and sorts them by the topics you have.") : t("It reads the exams by itself. At the end it asks you to approve the topics.")}</li><li>${h.into ? t("Come back here. They join your bank once it's finished.") : t("Come back here. The bank opens once it's finished.")}</li></ol>
<div class="eq"><a class="act go" id="cGo" href="${esc(claudeLink(h))}" target="_blank" rel="noopener noreferrer">${t("Open Claude")}</a>${doButton("clook", t("Look now"))}${n && !bad.length ? doButton("ctake", t("Use what's in so far"), { v: id }) : ""}</div><p class="msg" id="cMsg" role="status"></p>
${bad.length ? `<div class="card"><p>${t("What Claude saved can't be used yet: {why}", { why: esc(bad.slice(0, 3).join(", ")) })}</p><div class="eq">${doButton("cbad", t("Copy it for Claude"), { v: id })}</div></div>` : ""}
<p class="hint">${t("If Claude can't find your repo, {a}let it see the repo on GitHub{b} first.", { a: `<a href="https://github.com/apps/claude/installations/new" target="_blank" rel="noopener noreferrer">`, b: "</a>" })}</p><div class="eq">${doButton("cstop", t("Stop and delete the files"), { v: id, cls: "act warn" })}</div>`,
      };
    }

    // ---- Deleting the files ----
    let repoSize = null, asking = false;
    function askSize() {
      if (asking || !sync.where) return;
      asking = true;
      repo.size().then((n) => { repoSize = n; if (/\/(?:made|files)$/.test(location.hash)) drawPrep(); }, () => { /* offline: the other rows are enough */ }).finally(() => { asking = false; });
    }
    const inMb = (n) => t("{n} MB", { n: Math.max(0.1, Math.round(n / 1e5) / 10).toLocaleString(i18n.lang === "he" ? "he" : "en-GB") });
    function filesHtml(id) {
      const h = hands().find((x) => x.id === id);
      if (!h || !h.came) return "";
      if (repoSize == null) askSize();
      const sizeRow = (name, size) => `<div class="prow"><b>${name}</b><small><bdi>${size}</bdi></small></div>`, share = repoSize == null ? 0 : Math.round((repoSize / GITHUB_MOST) * 1000) / 10;
      return `<section>${heading(t("Delete the exam files from your repo?"))}<p>${t("The bank no longer needs them. The originals on your device stay.")}</p>${sizeRow(tn(h.files, "This {n} file", "These {n} files"), inMb(h.size))}${repoSize == null ? "" : sizeRow(t("Your repo now"), inMb(repoSize))}${sizeRow(t("GitHub's maximum"), "10 GB")}
<p class="hint">${repoSize == null ? "" : (share < 0.1 ? t("Your repo is at less than 0.1% of the maximum.") : t("Your repo is at {p}% of the maximum.", { p: share })) + " "}${t("GitHub keeps deleted files for a while, so the space may not come back at once.")}</p><div class="eq">${doButton("cdel", t("Delete them"), { v: id, cls: "act go" })}${h.kept ? "" : doButton("ckept", t("Keep them"), { v: id })}</div></section>`;
    }
    const filesPage = (id) => ({ title: t("Exam files in your repo"), sub: (hands().find((x) => x.id === id) || { name: "" }).name, up: banks.get(id) ? upTo(id) : upOf(hands().find((x) => x.id === id)), html: filesHtml(id) || `<p>${t("There are none.")}</p>` });
    // The branch Claude pushed to, if the exam files are in it too. One without them isn't ours to delete.
    const copyIn = (got) => (got && got.tree["INSTRUCTIONS.md"] && got.tree["read/01.txt"] ? got.branch : "");
    async function dropFiles(id) {
      const h = hands().find((x) => x.id === id);
      return trySave(async () => {
        // Claude's own branch holds a copy of them.
        for (const b of new Set([h.branch, h.from, copyIn(found.get(id))])) if (b) await repo.dropBranch(b);
        await setAbout(id, { hand: null });
        found.delete(id);
        repoSize = null;
      });
    }

    // ---- For an ordinary chat ----
    async function toChat(p) {
      const id = p.into || slug(p.name), had = p.into ? ((await banks.aside.get(id + "/.chat")) || { exams: [] }).exams : [], start = Math.max(0, ...had.map((e) => Number(e.s.slice(1))));
      const exams = H.nameFiles(p.into ? p.exams.map((e, i) => ({ ...e, s: "s" + (start + i + 1) })) : p.exams, p.files).map((e) => {
        const pics = [];
        const files = e.files.map((f) => {
          const file = p.files[f.at], names = {};
          for (const at of new Set(file.got.lines.flatMap((l) => l.pics || []))) {
            const bytes = file.view && file.view.pic && file.view.pic(at), type = at.split(".").pop().toLowerCase().replace("jpeg", "jpg");
            if (bytes && TYPES[type] && pics.length < 12) { names[at] = "picture-" + (pics.length + 1) + "." + type; pics.push({ as: names[at], bytes }); }
          }
          return { as: f.as, role: f.role, ...(f.part ? { part: true } : {}), text: H.markedText(file.got.lines, names), ...(/\.pdf$/.test(f.as) ? { bytes: file.bytes } : {}) };
        });
        return { s: e.s, ...(p.into ? { into: true } : {}), name: e.name, year: e.year, n: e.n, mixed: e.mixed, files, pics };
      });
      if (!p.into) {
        await banks.put(id, { questions: { info: { bank: { name: p.name, format: B.FORMAT } }, sittings: {}, topics: {}, questions: {} } });
        await banks.aside.put(id + "/.made", { left: p.left, missing: {}, by: "claude" });
      }
      await banks.aside.put(id + "/.chat", { exams: [...had, ...exams] });
      await setAbout(id, { ...(p.exam ? { exam: p.exam } : {}), chat: had.length + exams.length });
      goTo("#prep/" + id + "/chat");
    }
    const startName = (e) => e.s + " " + t("start here") + ".txt";
    const chatFiles = (id, e) => [
      new File([H.chatRules({ exam: e, name: banks.get(id).info.bank.name, lang: i18n.lang })], startName(e), { type: "text/plain" }),
      ...[...e.files.filter((f) => f.bytes), ...e.pics].map((f) => new File([f.bytes], e.s + "-" + f.as, { type: TYPES[f.as.split(".").pop()] })),
    ];
    async function chatPage(id) {
      const rec = await banks.aside.get(id + "/.chat"), base = { title: t("With Claude, in a chat"), sub: banks.get(id).info.bank.name, up: upTo(id) };
      if (!rec || !rec.exams.length) return { ...base, html: `<p>${bankAbout(id).chat ? t("The files are on the device where you chose them. Go on from there.") : t("No exam is waiting.")}</p><div class="eq">${bankLink(id, "", t("Open the bank"), "act go")}</div>` };
      const chatAsk = (e) => "https://claude.ai/new?q=" + encodeURIComponent(t("Read the attached file {f} first and do what it says. The exam is in it and in the other files.", { f: "“" + startName(e) + "”" }));
      const chatCard = (e, i) => { const n = 1 + e.pics.length + e.files.filter((f) => f.bytes).length; return `<details class="sheet" data-chat="${e.s}"${i ? "" : " open"}><summary><b dir="auto">${esc(e.name)}</b><small>${tn(n, "{n} file to attach", "{n} files to attach")}</small></summary><ol class="csteps"><li><p>${t("Get the files for Claude.")}</p><div class="eq">${doButton("cget", t("Get the files"), { v: e.s })}</div></li><li><p>${t("Open Claude, attach them all and press send.")}</p><div class="eq"><a class="act" href="${esc(chatAsk(e))}" target="_blank" rel="noopener noreferrer">${t("Open Claude")}</a></div></li><li><p>${t("Save the two files it makes, and open both here.")}</p><div class="eq"><label class="act go file">${t("Open both files")}<input type="file" data-cback="${e.s}" multiple accept=".json,.txt,application/json,text/plain"></label></div><details><summary>${t("It wrote them in the chat instead")}</summary><div class="stack"><label><span>${t("Paste its whole answer")}</span><textarea rows="4" dir="ltr" data-cpaste="${e.s}"></textarea></label><div class="eq">${doButton("cuse", t("Use it"), { v: e.s })}</div></div></details></li></ol></details>`; };
      return { ...base, html: `<p class="hint">${t("One exam at a time. Each one goes from here once its questions are in the bank.")}</p><p class="msg" id="cMsg" role="status"></p><section>${rec.exams.map(chatCard).join("")}</section>${Object.keys(banks.get(id).questions).length && !rec.exams.some((e) => e.into) ? `<div class="eq">${bankLink(id, "/topics", t("Go on without the rest"), "lk")}</div>` : ""}` };
    }
    async function takeChat(s, texts) {
      const id = location.hash.split("/")[1], rec = await banks.aside.get(id + "/.chat"), e = rec.exams.find((x) => x.s === s), all = texts.flatMap(H.blocksIn);
      const file = all.find((x) => x.questions && x.info), answers = all.find((x) => x.answers);
      if (!file) return chatSay(t("There's no questions file in it."));
      if (!answers) return chatSay(t("The answers file is missing. Open both files together. It's there even when no answers were supplied."));
      const { questions: got, answers: given, claude, bad } = H.takeBack({ questions: file, answers }, { sits: { [s]: { name: e.name, ...(e.year ? { year: e.year } : {}), ...(e.n ? { n: e.n } : {}), ...(e.mixed ? { mixed: true } : {}) } }, name: "x" });
      if (bad.length) return chatSay(t("This can't be used: {why}", { why: bad.slice(0, 3).join(", ") }));
      H.compareWords(got.questions, { [s]: e.files.map((f) => f.text).join("\n") });
      const others = rec.exams.filter((x) => x !== e), nowLeft = async () => { await (others.length ? banks.aside.put(id + "/.chat", { exams: others }) : banks.aside.drop(id + "/.chat")); await setAbout(id, { chat: others.length }); };
      if (e.into) {
        const coming = examsMade({ questions: got, answers: given, claude: dated(claude) }, {}, {
          ready: (k, q) => async () => { const pic = []; for (const x of e.pics.filter((y) => (q.pic || []).includes(y.as))) { const name = picName(x.as.split(".").pop()); await raw.keepPicture(id, name, x.bytes); pic.push(name); } return { pic }; },
          aside: () => () => null,
        });
        for (const x of coming) for (const q of x.qs) if ((q.pic || []).some((p) => !e.pics.some((y) => y.as === p))) q.doubt = [...new Set([...(q.doubt || []), "picture"])];
        if (await trySave(async () => { await adding.bringIn(id, coming, "claude"); await nowLeft(); })) goTo("#prep/" + id + (others.length ? "/chat" : "/made"));
        return;
      }
      const add = {}, addGiven = {}, own = (k) => (k.startsWith(s + "-") ? k : s + "-" + k);
      const ok = await trySave(async () => {
        for (const [k, { topic, pic = [], rel, ...q }] of Object.entries(got.questions)) {
          const names = [];
          for (const p of pic) {
            const held = e.pics.find((x) => x.as === p);
            if (held) { const name = picName(p.split(".").pop()); await banks.keepPicture(id, name, held.bytes); names.push(name); }
          }
          add[own(k)] = { ...q, ...(names.length ? { pic: names } : {}), ...(names.length < pic.length ? { doubt: [...new Set([...(q.doubt || []), "picture"])] } : {}) };
          if (given[k]) addGiven[own(k)] = given[k];
        }
        await banks.edit(id, (f) => { Object.assign(f.sittings, got.sittings); Object.assign(f.questions, add); R.joinSame(f.questions); B.guessExams(f, Object.keys(f.questions)); }, (a) => Object.assign(a, addGiven));
        if (Object.keys(claude).length) await banks.change(id, "proposals", (p) => { for (const [k, x] of Object.entries(dated(claude))) p.claude[own(k)] = x; });
        await nowLeft();
      }, tn(Object.keys(got.questions).length, "{n} question added.", "{n} questions added."));
      if (ok) goTo("#prep/" + id + (others.length ? "/chat" : "/topics"));
    }

    const does = {
      clook: async () => {
        const id = location.hash.split("/")[1];
        try { await lookInRepo(); } catch (e) { return chatSay(e.kind === "offline" ? t("GitHub can't be reached right now.") : t("GitHub didn't let the app look. Check the connection in Settings, Sync.")); }
        if (!hands().some((h) => h.id === id && isWaiting(h))) return;
        await drawPrep();
        chatSay(found.has(id) ? "" : t("Nothing yet."));
      },
      ctake: async (id) => { try { await takeIn(hands().find((h) => h.id === id)); } catch (e) { chatSay(t("GitHub can't be reached right now.")); } },
      cbad: async (id) => {
        try { await navigator.clipboard.writeText(found.get(id).bad.join("\n")); tasks.toast(t("Copied")); } catch (e) { tasks.toast(t("This browser didn't let the app copy.")); }
      },
      cstop: async (id) => {
        if (!(await sure({ title: t("Stop and delete the files?"), text: t("The exam files and what Claude made so far are deleted from your repo. A chat that's open in Claude isn't stopped."), yes: t("Delete"), no: t("Keep it") }))) return;
        const [to] = upOf(hands().find((x) => x.id === id));
        if (await dropFiles(id)) goTo(to);
      },
      cdel: async (id) => { const [to] = banks.get(id) ? upTo(id) : upOf(hands().find((x) => x.id === id)); if (await dropFiles(id)) { tasks.toast(t("The exam files are deleted from your repo.")); goTo(to); } },
      ckept: async (id) => { if (await trySave(() => setAbout(id, { hand: { ...bankAbout(id).hand, kept: true } }), t("Kept. You can delete them later in the bank's settings."))) goTo(banks.get(id) ? "#prep/" + id : upOf(hands().find((x) => x.id === id))[0]); },
      cget: async (s) => {
        const id = location.hash.split("/")[1], files = chatFiles(id, (await banks.aside.get(id + "/.chat")).exams.find((e) => e.s === s));
        if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files })) {
          try { return await navigator.share({ files }); } catch (e) { if (e.name === "AbortError") return; }
        }
        for (const f of files) { download(f.name, f.type, f); await new Promise((r) => setTimeout(r, 300)); } // a browser can drop files saved all at once
      },
      cuse: (s) => takeChat(s, [document.querySelector(`[data-cpaste="${s}"]`).value]),
    };
    // What a bank's own page, its settings and the list of banks say about files still on their way.
    const addedTo = (id) => hands().filter((h) => h.into === id);
    const noteRow = (id) => {
      const { hand, chat } = bankAbout(id), left = [...(hand && hand.came ? [{ ...hand, id }] : []), ...addedTo(id).filter((h) => h.came)].filter((h) => !h.kept);
      return addedTo(id).filter(isWaiting).map((h) => rowLink("#prep/" + h.id + "/wait", t("Exams on their way"), t("Waiting for Claude"))).join("") + left.map((h) => rowLink("#prep/" + h.id + "/files", t("The exam files are still in your repo"), t("Delete them?"))).join("") + (chat ? rowLink("#prep/" + id + "/chat", t("Go on with Claude"), tn(chat, "{n} exam is left", "{n} exams are left")) : "");
    };
    const setRow = (id) => { const { hand } = bankAbout(id); return [...(hand ? [{ ...hand, id }] : []), ...addedTo(id)].filter((h) => h.came).map((h) => rowLink("#prep/" + h.id + "/files", t("Exam files in your repo"), `<bdi>${inMb(h.size)}</bdi>`)).join(""); };
    const waitingRows = () => hands().filter((h) => !banks.get(h.id) && !(h.into && banks.get(h.into))).map((h) => rowLink("#prep/" + h.id + (h.came ? "/files" : "/wait"), h.name, h.came ? t("Its exam files are still in your repo") : t("Waiting for Claude"))).join("");
    function outside(id) {
      const h = hands().find((x) => x.id === id);
      return h ? (h.came ? filesPage(id) : waitPage(id)) : null;
    }
    const byChanged = (x) => { if (!x.dataset.cback) return false; if (x.files.length) Promise.all([...x.files].map((f) => f.text())).then((all) => takeChat(x.dataset.cback, all)); return true; };
    return { way: bankWay, linkTo: claudeLink, handOver, toChat, tooBig, pages: { files: filesPage, chat: chatPage }, does, changed: byChanged, filesHtml, noteRow, setRow, waitingRows, outside };
  }

  window.TaskCenter = window.TaskCenter || {};
  Object.assign(window.TaskCenter, { createByClaude, BANK_WAYS: WAYS });
})();
