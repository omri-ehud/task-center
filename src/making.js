// Making a question bank from a folder of exam files, with nothing sent
// anywhere, on window.TaskCenter.createMaking. practice.js shows its pages:
//
//   #prep/new              the name and the files, then the exams found in them
//   #prep/<bank>/addfiles  more files for a bank that's there: what they'd add, in three groups, and nothing goes in before it's pressed
//   #prep/<bank>/topics    the list of topics, which waits to be approved
//   #prep/<bank>/made      the report: how many questions, from where, and what was left out
//   #prep/<bank>/check     the unsure questions, each gone from the page once it's done with
//
// docx.js, olddoc.js and pdfread.js open the files and examread.js finds the questions. Each exam is saved in the bank as soon as it's
// read, and until the last one is in, the files wait in banks.aside, so closing the app loses nothing. An unsure question
// keeps `doubt` in the bank. The picture of its page, and an answer that fits none of its options, are in banks.aside
// under "<bank>/<question>" until it's checked. No page here shows an answer unless it's asked for.
(function () {
  const MOST = 3e8, SHOW = 20, LOOSE = "s0"; // the sitting of the questions whose exam nobody knows

  function createMaking(kit) {
    const { t, tn, esc, $, banks, raw, B, FROM, trySave, tasks, doButton, bankLink, rowLink, barLine, heading, way, sitLine, questionHtml, plainOption, givenHtml, isUnsure, isHeld, slug, upTo, upFrom, examNamed, setAbout, motion, moves, root, drawPrep, goTo } = kit;
    const TC = window.TaskCenter, R = TC.examRead;
    const WHY = {
      few: t("Fewer options than the other questions"), none: t("No options were found"), two: t("Two options are marked"), key: t("Its answer couldn't be matched to an option"),
      odd: t("Something in it is out of order"), picture: t("A picture that belongs to it isn't here"), words: t("Its words may differ from the file's own text"),
      marks: t("The exam file marks more than one option"), clash: t("The exam file gives two different answers"), fit: t("Its wording doesn't fit its options"),
    };
    const OUT = {
      scan: t("A scan that wasn't read"), none: t("No questions found"), old: t("An old Word file. Save it as .docx or PDF"), bad: t("It can't be opened"), big: t("Too big"), key: t("An answer key with no exam"),
    };
    const ROLE = { questions: t("Questions"), both: t("Questions with answers"), key: t("Answer key"), marked: t("Copy with the answers marked"), student: t("Copy a student marked"), guesses: t("A student's list of answers"), out: t("Leave out") };
    const WHY_FROM = { same: t("The same question is in that exam"), file: t("The file it's from suggests it") };
    const NTH = ["", t("first session"), t("second session"), t("third session")];

    const picName = (type) => "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + "." + type;
    const adding = TC.createAdding({ ...kit, picName }), claude = TC.createByClaude({ ...kit, picName, adding }), scans = TC.createScanStep(kit);

    // What's being made: { into: the bank they're added to, or nothing for a new one, name, id, stage: "read", "found", "scan", "save" or "send", at, of, files: [{ name, bytes, got, view }], exams, done: [places] }.
    // `got` is what examread.js made of the file, `view` how to get its pictures.
    let job = null, unfinished = null, looked = null;
    const isGoing = () => !!job && job.stage !== "found";

    // ---- Reading the files ----
    async function openOne(f) {
      const kind = (/\.(\w+)$/.exec(f.name) || ["", ""])[1].toLowerCase(), out = (why) => ({ name: f.name, stem: f.name.split("/").pop(), kind: why, qs: [], lines: [] });
      try {
        if (kind === "doc") {
          let lines;
          try { lines = TC.oldDoc.read(f.bytes); } catch { return void (f.got = out("old")); }
          f.got = R.readFile({ name: f.name, lines });
        } else if (kind === "docx") {
          const parts = await TC.formats.unzip(f.bytes, { also: TC.docx.wanted, most: 1e8 }), words = {}, pics = {};
          for (const p of parts) if (TC.docx.isPicture(p.name)) pics[p.name] = p.bytes; else if (TC.docx.wanted(p.name)) words[p.name] = TC.formats.decode(p.bytes);
          f.view = { pic: (name) => pics[name] };
          f.got = R.readFile({ name: f.name, lines: TC.docx.read(words) });
        } else if (kind === "txt") f.got = R.readFile({ name: f.name, lines: TC.formats.decode(f.bytes).split(/\r?\n/).map((text) => ({ text, marks: [], pics: [] })) });
        else {
          const doc = await TC.pdfRead.open(f.bytes);
          f.view = doc;
          f.got = f.scanned ? R.readFile({ name: f.name, lines: f.scanned.lines }) : R.readFile({ name: f.name, lines: doc.lines, thin: doc.thin });
          if (!f.got.qs.length && !scans.scansOf([f]).length) doc.close();
        }
        takeParts(f);
      } catch (e) {
        window.Keel.errlog.note("exam file", String(e && e.name)); // never its name or words
        f.got = out("bad");
      }
    }
    // A file that names several exams becomes a file for each, and `part` says which.
    function takeParts(f) {
      f.parts = R.splitExams(f.got);
      if (f.part != null) f.got = f.parts[f.part] || f.got;
    }
    async function readAll() {
      job.stage = "read";
      for (job.at = 0; job.at < job.files.length; job.at++) {
        drawIfHere();
        await openOne(job.files[job.at]);
      }
    }
    const isHere = () => (job && job.into ? location.hash === "#prep/" + job.into + "/addfiles" : /^#prep\/new(?:\/|$)/.test(location.hash)), drawIfHere = () => { if (isHere()) drawPrep(); };
    async function takeFiles(list) {
      const { exam, into = "" } = $("newForm").dataset, name = into ? raw.get(into).info.bank.name : $("nName").value.trim(), all = [...list], files = all.filter((f) => /\.(pdf|docx?|txt)$/i.test(f.name) && !/^[~.]/.test(f.name)), msg = (words) => { $("nMsg").textContent = words; $("nMsg").classList.add("bad"); };
      if (!files.length) return msg(all.length ? t("There's no PDF or Word file here.") : "");
      if (files.reduce((n, f) => n + f.size, 0) > MOST) return msg(t("That's more than {n} MB. Choose fewer files at a time.", { n: MOST / 1e6 }));
      if (unfinished && !into) await dropUnfinished();
      const inFolder = (files[0].webkitRelativePath || "").split("/");
      job = { name: name || (inFolder.length > 1 ? inFolder[0] : ""), into, exam, stage: "read", at: 0, files: [], exams: [], done: [], skipped: all.length - files.length };
      try {
        for (const f of files) job.files.push({ name: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      } catch (e) { job = null; return msg(t("These files can't be read. Choose them again.")); }
      await readAll();
      if (scans.scansOf(job.files).length) job.hasReader = await scans.isReaderHere();
      pairFiles();
      job.stage = "found";
      drawIfHere();
    }
    const idsOf = (e, files) => e.files.map((x) => files[x.at].name + "|" + (files[x.at].part || 0)).sort().join("\n");
    // Which files are one exam. Once scans were read they're paired again, and an exam with the same files keeps what the person said about it.
    function pairFiles() {
      const was = new Map(job.exams.filter((e) => !e.gone).map((e) => [idsOf(e, job.files), { e, into: e.into == null ? null : idsOf(job.exams[e.into], job.files), roles: e.files.map((x) => [job.files[x.at].name, x.role]) }]));
      job.files = job.files.flatMap(({ parts, ...f }) => (parts && parts.length > 1 ? parts.map((got, part) => ({ ...f, got, part })) : [f]));
      job.exams = R.pairUp(job.files.map((f) => f.got)).map((e) => ({ ...e, name: examName(e) }));
      // The app can't read these, but Claude may: a scan goes to it unless it's taken off, and what holds no questions only if it's put on.
      for (const e of job.exams) if (forClaude(e.files[0])) { e.files[0].role = "questions"; e.toRead = true; }
      if (job.into) for (const e of job.exams) if (keyOnly(e)) e.out = false; // a key alone is for an exam of the bank
      const now = new Map(job.exams.map((e, i) => [idsOf(e, job.files), i]));
      for (const e of job.exams) {
        const had = was.get(idsOf(e, job.files));
        if (!had || e.files.some((x) => job.files[x.at].scanned)) continue;
        const { name, mixed, to, out } = had.e;
        Object.assign(e, { name, mixed, to, out, into: now.has(had.into) ? now.get(had.into) : null });
        for (const x of e.files) x.role = (had.roles.find(([n]) => n === job.files[x.at].name) || [0, x.role])[1];
      }
    }
    async function readTheScans() {
      const mine = job;
      Object.assign(job, { stage: "scan", noScans: false, scan: { getting: !job.hasReader, at: 0, of: 1, share: 0, name: "" } });
      drawIfHere();
      await scans.readScans(job, (f) => {
        f.got = R.readFile({ name: f.name, lines: f.scanned.lines });
        takeParts(f);
      });
      if (job !== mine) return;
      pairFiles();
      job.stage = "found";
      drawIfHere();
    }
    const forClaude = (x) => ["scan", "none"].includes(job.files[x.at].got.kind);
    const byWay = () => (job.here ? "device" : claude.way());
    const examName = (e) => [e.year, NTH[e.moed], e.sem ? t("semester {n}", { n: e.sem }) : ""].filter(Boolean).join(", ") || e.stem;
    // Nothing says when it was. The person can say it's part of another exam, or that nobody knows which exams its questions are from.
    const isBare = (e) => !e.year && !e.moed && !e.sem, intoOf = (e) => (e.into != null && !job.exams[e.into].gone && !job.exams[e.into].out ? job.exams[e.into] : null);
    const gotOf = () => job.files.map((f) => f.got);
    const whyOut = (e) => OUT[job.files[e.files[0].at].got.kind] || t("Left out");

    // ---- The exams found ----
    const canUse = (e) => hasQs(e) || (e.toRead && byWay() !== "device");
    const hasQs = (e) => e.files.some((x) => x.role !== "out" && job.files[x.at].got.qs.length);
    const rolesOf = (e) => [...new Set(e.files.filter((x) => x.role !== "out").map((x) => ROLE[x.role]))].join(" + ");
    function examRow(e, i) {
      const left = e.out || !canUse(e), { qs, missing, told } = left ? { qs: [], missing: [], told: 0 } : R.putTogether(e, gotOf());
      const roles = rolesOf(e), sure = qs.filter((q) => q.doubt.length).length;
      const { notes, files } = insideOf(e, i, { missing, told, sure });
      return `<details class="sheet mexam" data-mexam="${i}"${job.open === i ? " open" : ""}><summary><b dir="auto">${esc(e.name)}</b><small>${left ? whyOut(e) : !hasQs(e) ? t("Claude reads it from the page") : `${e.mixed ? t("Exam unknown") : intoOf(e) ? t("Part of {e}", { e: `<bdi>${esc(intoOf(e).name)}</bdi>` }) : roles}, ${tn(qs.length, "{n} question", "{n} questions")}`}</small>${notes.map((n) => `<small class="mnote">${n}</small>`).join("")}</summary><div class="stack">${canUse(e) ? nameField(e, i) : ""}${files}${canUse(e) ? outBox(e, i) : ""}</div></details>`;
    }
    const nameField = (e, i) => `<label><span>${t("Exam and session")}</span><input type="text" data-mname="${i}" dir="auto" maxlength="80" value="${esc(e.name)}"></label>`;
    const outBox = (e, i) => `<label class="pref"><input type="checkbox" data-mout="${i}"${e.out ? " checked" : ""}><span>${t("Leave this exam out")}</span></label>`;
    // What there is to say about an exam that was found, and its files, each with what it is and which exam it's from.
    function insideOf(e, i, { missing, told, sure }) {
      const jobFile = (x) => job.files[x.at], short = (n) => n.split("/").pop();
      const others = job.exams.map((x, n) => [n, x]).filter(([n, x]) => n !== i && !x.gone && !(x.out && !canUse(x)));
      const fileRow = (x, n) => {
        const { got } = jobFile(x), scan = forClaude(x), can = scan ? ["questions", "both", "marked", "student", "key", "out"] : got.kind === "key" ? ["key", "guesses", "out"] : got.key || got.qs.some((q) => q.said != null) ? ["both", "marked", "student", "out"] : ["questions", "marked", "student", "out"];
        return `<div class="mfile"><p class="hint" dir="auto">${esc(short(jobFile(x).name))}</p>${got.kind === "key" || got.qs.length || (scan && canUse(e)) ? `<label><span>${t("What it is")}</span><select data-mrole="${i}.${n}">${can.map((r) => `<option value="${r}"${r === x.role ? " selected" : ""}>${ROLE[r]}</option>`).join("")}</select></label>${others.length || e.files.length > 1 ? `<label><span>${t("Which exam it's from")}</span><select data-mmove="${i}.${n}"><option value="">${esc(e.name)}</option>${others.map(([k, o]) => `<option value="${k}">${esc(o.name)}</option>`).join("")}${e.files.length > 1 ? `<option value="new">${t("An exam of its own")}</option>` : ""}</select></label>` : ""}` : ""}</div>`;
      };
      const notes = [
        missing.length ? t("Not found: question {list}", { list: missing.slice(0, 12).join(", ") + (missing.length > 12 ? "…" : "") }) : "",
        told ? tn(told, "{n} question has its answer inside its words and is left out", "{n} questions have their answer inside their words and are left out") : "",
        e.files.some((x) => jobFile(x).got.back) ? t("Its Hebrew was stored back to front and was turned around, so look it over") : "",
        e.files.some((x) => jobFile(x).scanned) ? (e.files.some((x) => (jobFile(x).scanned || {}).tiny) ? t("Read from a scan with tiny print, so expect wrong words. A sharper scan reads better.") : t("Read from a scan, so a word here and there can be wrong.")) : "",
        byWay() === "device" && e.files.some((x) => x.role === "key" && forClaude(x)) ? t("Its answer key can't be read here, so its answers are left out") : "",
        sure ? tn(sure, "{n} unsure question", "{n} unsure questions") : "",
      ].filter(Boolean);
      return { notes, files: e.files.map(fileRow).join("") };
    }
    // What leaves the device, said before it does.
    function wayHtml(way) {
      if (way === "device") return "";
      if (way === "chat") return `<p class="hint">${t("You give the files to Claude yourself, in an ordinary chat. The app gets them ready, one exam at a time.")}</p>`;
      const syl = job.syllabus ? `<bdi>${esc(job.syllabus.name)}</bdi>` : t("Without one, Claude suggests the topics. You approve the list either way.");
      return `<p class="hint">${t("The files go to your private repo, and Claude reads them there. The bank comes back to the app.")}</p><div class="card stack"><b>${t("A summary or syllabus, if you have one")}</b><p class="hint">${syl}</p><div class="eq"><label class="act file">${t("Choose a file")}<input type="file" id="mSyll" accept=".pdf,.docx,.txt,.md"></label></div></div>${kit.sync.where ? "" : `<p class="msg bad">${t("Your private repo isn't connected on this device.")} <a href="#settings/sync">${t("Open Sync")}</a></p>`}`;
    }
    const openExams = () => job.exams.map((e, i) => ({ e, i })).filter(({ e }) => !e.gone);
    const whichHtml = ({ e, i }, on) => `<label><span dir="auto">${esc(e.name)}, ${tn(R.putTogether(e, gotOf()).qs.length, "{n} question", "{n} questions")}</span><select data-mfrom="${i}"><option value="">${t("One exam, its date isn't known")}</option><option value="mixed"${e.mixed ? " selected" : ""}>${t("Several exams, or I don't know")}</option>${on.filter((x) => x.i !== i && !x.e.mixed && !intoOf(x.e)).map((x) => `<option value="${x.i}"${intoOf(e) === x.e ? " selected" : ""}>${esc(x.e.name)}</option>`).join("")}</select></label>`;
    const scanOffer = () => (byWay() === "device" ? scans.offerHtml(job) : "");
    // For who left them out and thought again.
    const scanAgain = () => (byWay() === "device" && job.noScans && scans.scansOf(job.files).length ? `<div class="eq">${doButton("sread", t("Read the scans"))}</div>` : "");
    function foundPage() {
      const list = openExams(), on = list.filter(({ e }) => !e.out && canUse(e)), off = list.filter(({ e }) => e.out || !canUse(e)), way = byWay();
      const bare = on.filter(({ e }) => isBare(e) && hasQs(e)), real = on.filter(({ e }) => !e.mixed && !intoOf(e)).length, whole = new Set(job.files.map((f) => f.bytes)).size;
      const n = on.reduce((k, { e }) => k + R.putTogether(e, gotOf()).qs.length, 0), offer = scanOffer();
      return {
        title: t("Exams found"), sub: [job.name, tn(whole, "{n} file", "{n} files")].filter(Boolean).join(", "), up: upFrom(examNamed(job.exam)), stats: on.length ? [[real, t("exams")], [n, t("questions")]] : [],
        html: `${on.length ? `<p class="hint">${t("Copies of the same exam were joined. Press an exam to rename it, change what a file is, or leave it out.")}</p>` : offer ? "" : `<p class="empty">${t("No questions were found in these files. It works best with typed exams whose questions and options are numbered.")}</p>`}${offer}<section>${on.map(({ e, i }) => examRow(e, i)).join("")}</section>
${bare.length ? `<section>${heading(t("Exam not certain"))}<div class="stack pform"><p class="hint">${t("These files don't say which exam they are. If you don't know either, their questions go to practice and mock exams, and to no past exam.")}</p>${bare.map((x) => whichHtml(x, on)).join("")}</div></section>` : ""}
${off.length ? `<section>${heading(t("Left out"))}${off.map(({ e, i }) => examRow(e, i)).join("")}${scanAgain()}</section>` : ""}${job.skipped ? `<p class="hint">${tn(job.skipped, "{n} file of another kind was skipped.", "{n} files of other kinds were skipped.")}</p>` : ""}
<form id="makeForm" class="stack pform">${on.length ? `<label><span>${t("What is it about?")}</span><input type="text" id="mName" dir="auto" autocomplete="off" maxlength="80" placeholder="${t("Such as Statistics")}" value="${esc(job.name)}" required></label>` : ""}${on.length ? wayHtml(way) : ""}<div class="eq">${on.length ? `<button type="submit" class="act go">${way === "device" ? tn(on.length, "Make a bank from {n} exam", "Make a bank from {n} exams") : tn(on.length, "Give Claude {n} exam", "Give Claude {n} exams")}</button>` : ""}${on.length && way !== "device" ? doButton("mhere", t("Make it on this device instead")) : ""}${doButton("mother", t("Choose other files"))}</div></form>`,
      };
    }

    // ---- The exams found, for a bank that's there ----
    const keyOnly = (e) => !hasQs(e) && e.files.some((x) => ["key", "guesses"].includes(x.role) && job.files[x.at].got.key);
    // An exam as bankadd.js takes it. What a question has besides, its pictures and its place on the page, is made ready only once it goes in.
    function whichExam(e) {
      const base = { name: e.mixed ? t("Exam unknown") : e.name, year: e.year, ...(e.mixed ? { mixed: true } : {}), to: e.to };
      if (keyOnly(e)) {
        const its = e.files.filter((x) => job.files[x.at].got.key);
        return { ...base, qs: [], key: Object.assign({}, ...its.map((x) => job.files[x.at].got.key)), keyFrom: its.some((x) => x.role === "guesses") ? "student" : "official" };
      }
      const { qs, missing, told } = R.putTogether(e, gotOf());
      return { ...base, missing, told, qs: qs.map((q) => ({ ...q, ready: () => readyQ(job.into, q), aside: () => asideOf(q) })) };
    }
    // What goes to Claude: the exams that would be new, and what only it can read. The rest is for exams that are there, which the app adds itself.
    const goesOut = (e, plan) => byWay() !== "device" && (!hasQs(e) ? !keyOnly(e) : !!plan && plan.isNew);
    const canAdd = (e) => canUse(e) || keyOnly(e);
    async function foundToAdd() {
      const list = openExams(), on = list.filter(({ e }) => !e.out && canAdd(e)), read = on.filter(({ e }) => hasQs(e) || keyOnly(e)).map((x) => ({ ...x, exam: whichExam(x.e) }));
      const { plans } = await adding.planFor(job.into, read.map((x) => x.exam)), all = read.map((x, n) => ({ ...x, plan: plans[n] }));
      return { all, blind: on.filter((x) => !all.some((y) => y.e === x.e)), off: list.filter(({ e }) => e.out || !canAdd(e)) };
    }
    const addsAny = (p) => p.add.length + p.give.length + p.mend.length > 0;
    function additionRow({ e, i, exam, plan }) {
      const bank = raw.get(job.into), isKey = !!exam.key, { notes, files } = insideOf(e, i, { missing: plan.isNew && !e.mixed ? exam.missing : [], told: exam.told || 0, sure: plan.add.filter((x) => (x.q.doubt || []).length).length });
      const name = plan.isNew || !plan.to || e.mixed ? exam.name : bank.sittings[plan.to].name, line = plan.isNew ? `${rolesOf(e)}, ${tn(plan.add.length, "{n} question", "{n} questions")}` : !plan.to ? t("An answer key. Say which exam it's for.") : adding.saidOf(plan) || (isKey ? t("Its answers aren't new") : t("The same questions are in the bank"));
      const chooser = `<label><span>${t("Exam in your bank")}</span><select data-mto="${i}">${plan.to || !isKey ? "" : `<option value="">${t("Choose the exam")}</option>`}${isKey ? "" : `<option value="new"${plan.isNew && !e.mixed ? " selected" : ""}>${t("None, it's a new exam")}</option>`}${B.examsOf(bank).map((x) => `<option value="${esc(x.id)}"${plan.to === x.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}${isKey ? "" : `<option value="mixed"${e.mixed ? " selected" : ""}>${t("Several exams, or I don't know")}</option>`}</select></label>`;
      return `<details class="sheet mexam" data-mexam="${i}"${job.open === i ? " open" : ""}><summary><b dir="auto">${esc(name)}</b><small>${line}</small>${[...adding.keptOf(plan), ...notes].map((n) => `<small class="mnote">${n}</small>`).join("")}</summary><div class="stack">${chooser}${plan.isNew && !e.mixed ? nameField(e, i) : ""}${files}${outBox(e, i)}</div></details>`;
    }
    async function addFoundPage() {
      const { all, blind, off } = await foundToAdd(), way = byWay(), id = job.into, whole = new Set(job.files.map((f) => f.bytes)).size;
      const fresh = all.filter((x) => x.plan.isNew && x.plan.add.length), open = all.filter((x) => !x.plan.isNew && (addsAny(x.plan) || !x.plan.to)), none = all.filter((x) => !fresh.includes(x) && !open.includes(x)), sum = (what) => all.reduce((n, x) => n + x.plan[what].length, 0);
      const out = [...all.filter((x) => goesOut(x.e, x.plan) && fresh.includes(x)), ...blind], here = all.filter((x) => !out.includes(x) && addsAny(x.plan));
      const rowsUnder = (words, rows) => (rows.length ? `<section>${heading(words)}${rows.join("")}</section>` : "");
      const send = out.length && way !== "device", offer = scanOffer();
      return {
        title: t("Exams found"), sub: t("To add to {b}, {f}", { b: job.name, f: tn(whole, "{n} file", "{n} files") }), up: upTo(id), stats: [[fresh.length + blind.length, t("new exams")], [sum("add"), t("new questions")], [sum("give"), t("new answers")]],
        html: `${offer}${rowsUnder(t("New exams"), [...fresh.map(additionRow), ...blind.map(({ e, i }) => examRow(e, i))])}${rowsUnder(t("For exams you already have"), open.map(additionRow))}${rowsUnder(t("Nothing new in them"), none.map(additionRow))}${rowsUnder(t("Left out"), [...off.map(({ e, i }) => examRow(e, i)), ...(off.length ? [scanAgain()] : [])])}${job.skipped ? `<p class="hint">${tn(job.skipped, "{n} file of another kind was skipped.", "{n} files of other kinds were skipped.")}</p>` : ""}
<form id="addFilesForm" class="stack pform"><p class="hint">${out.length || here.length ? t("What you practised, your topics and what you fixed stay as they are.") : open.length ? t("Say which exam the answer key is for, and its answers go in.") : offer ? "" : t("There's nothing here the bank doesn't have.")}</p>${send ? wayHtml(way) : ""}${send && here.length ? `<p class="hint">${t("What's for exams you already have is added on this device, right away.")}</p>` : ""}<div class="eq">${send ? `<button type="submit" class="act go">${tn(out.length, "Give Claude {n} exam", "Give Claude {n} exams")}</button>` : here.length ? `<button type="submit" class="act go">${t("Add to the bank")}</button>` : ""}${send ? doButton("mhere", t("Add it on this device instead")) : ""}${doButton("mother", t("Choose other files"))}</div></form>`,
      };
    }
    async function addAll() {
      const { all, blind } = await foundToAdd(), id = job.into, out = [...all.filter((x) => goesOut(x.e, x.plan) && x.plan.add.length), ...blind], here = all.filter((x) => !out.includes(x) && addsAny(x.plan));
      if (out.length && !(await giveClaude(byWay(), out, () => here.length === 0 || adding.bringIn(id, here.map((x) => x.exam))))) return;
      if (!out.length) {
        Object.assign(job, { stage: "save", at: 0, of: here.length });
        drawIfHere();
        const ok = await trySave(() => adding.bringIn(id, here.map((x) => x.exam)));
        if (!ok) { job.stage = "found"; return drawIfHere(); }
        const wasHere = isHere();
        closeFiles();
        job = null;
        if (wasHere) goTo("#prep/" + id + "/made");
      }
    }

    // ---- Into the bank, an exam at a time ----
    // Where a question stands in its file, for the check page: a picture of the page, or a Word file's own lines.
    async function sourceOf(q, file) {
      if (file.view && file.view.picture) {
        try { return await file.view.picture(q.lines, file.got.lines); } catch (e) { return { type: "", lines: q.lines.map((l) => l.text) }; }
      }
      return { type: "", lines: q.lines.map((l) => l.text) };
    }
    async function readyQ(id, q) {
      const { view } = job.files[q.from], pic = [];
      for (const at of q.pics) {
        const bytes = view && view.pic && view.pic(at), type = at.split(".").pop().toLowerCase().replace("jpeg", "jpg");
        if (bytes) { const name = picName(type); await banks.keepPicture(id, name, bytes); pic.push(name); }
      }
      return { pic };
    }
    const asideOf = async (q) => ({ ...(await sourceOf(q, job.files[q.from])), held: q.held, covered: q.covered, ...(q.faint ? { faint: q.faint } : {}) });
    const recordOf = (e) => ({ name: e.name, ...(e.year ? { year: e.year } : {}), ...(e.n ? { n: e.n } : {}) });
    // Every exam has a sitting of its own, by its turn. What's from no known exam shares one, and a part goes with its exam.
    async function saveExam(e, on) {
      const turnOf = (x) => "s" + (on.findIndex((o) => o.e === x) + 1), into = intoOf(e), home = into || e;
      const { qs, missing } = R.putTogether(e, gotOf()), own = turnOf(e), s = e.mixed ? LOOSE : turnOf(home), add = {}, answers = {};
      for (const q of qs) {
        const k = own + "-" + (q.i + 1), { pic } = await readyQ(job.id, q);
        if (q.doubt.length) await banks.aside.put(job.id + "/" + k, await asideOf(q));
        add[k] = { s, n: q.n, t: q.t, o: q.o, ...(q.lead ? { lead: q.lead } : {}), ...(pic.length ? { pic } : {}), ...(q.neg ? { neg: true } : {}), ...(q.clin ? { clin: true } : {}), ...(q.doubt.length ? { doubt: q.doubt } : {}) };
        if (q.given.length) { answers[k] = { given: q.given }; add[k].has = B.kindsOf(answers[k]); }
      }
      await banks.edit(job.id, (f) => {
        f.sittings[s] = e.mixed ? { name: t("Exam unknown"), mixed: true } : recordOf(home);
        // A number the exam already has isn't this question's.
        if (into) { const had = new Set(Object.values(f.questions).filter((q) => q.s === s).map((q) => q.n)); for (const q of Object.values(add)) if (had.has(q.n)) q.n = 0; }
        Object.assign(f.questions, add);
        R.joinSame(f.questions);
        B.guessExams(f, Object.keys(f.questions));
      }, (a) => Object.assign(a, answers));
      return e.mixed || into ? [] : missing;
    }
    // The exams that go in, the ones with a year numbered by their time, and the names of the files that don't.
    function chosenExams() {
      const on = openExams().filter(({ e }) => !e.out && canUse(e));
      on.filter(({ e }) => e.year).reverse().forEach(({ e }, i) => { e.n = i + 1; });
      return on;
    }
    const leftOut = () => openExams().filter(({ e }) => e.out || !canUse(e)).flatMap(({ e }) => e.files.map((x) => ({ name: job.files[x.at].name.split("/").pop(), why: e.out && canUse(e) ? "" : job.files[x.at].got.kind })));
    const closeFiles = () => { for (const v of new Set(job.files.map((f) => f.view))) if (v && v.close) v.close(); };
    // What Claude is asked for: the parts with the exam they're from, and all that's from no known exam as one.
    function askedOf(on) {
      const out = [];
      on.forEach(({ e }, i) => {
        if (intoOf(e)) return;
        const files = [e, ...on.map((x) => x.e).filter((x) => intoOf(x) === e)].flatMap((x) => x.files), loose = e.mixed && out.find((x) => x.mixed);
        if (loose) loose.files.push(...files);
        else out.push({ s: e.mixed ? LOOSE : "s" + (i + 1), files, ...(e.mixed ? { name: t("Exam unknown"), mixed: true } : { name: e.name, year: e.year, n: e.n }) });
      });
      return out;
    }
    // `on`: the exams that go. `also` is what's saved beside them, for a bank that's there. Gives back whether it went.
    async function giveClaude(way, on, also = () => true) {
      const big = claude.tooBig(job.files);
      if (way === "repo" && !kit.sync.where) return false;
      if (way === "repo" && big) return void tasks.toast(t("{f} is over 40 MB, too big to send.", { f: big.name.split("/").pop() }));
      const p = { name: job.name, into: job.into, exam: job.exam, files: job.files, syllabus: job.syllabus, left: leftOut(), exams: askedOf(on) };
      Object.assign(job, { stage: "send", at: 0, of: p.exams.flatMap((e) => e.files).length });
      drawIfHere();
      const went = await trySave(async () => { await also(); await (way === "chat" ? claude.toChat(p) : claude.handOver(p, (at, of) => { Object.assign(job, { at, of }); drawIfHere(); })); });
      if (went) { closeFiles(); job = null; } else { job.stage = "found"; drawIfHere(); }
      return went;
    }
    async function saveAll() {
      const on = chosenExams();
      Object.assign(job, { stage: "save", at: 0, of: on.length });
      const ok = await trySave(async () => {
        if (!job.id || !banks.get(job.id)) {
          Object.assign(job, { id: slug(job.name), done: [] });
          await banks.put(job.id, { questions: { info: { bank: { name: job.name, format: B.FORMAT } }, sittings: {}, topics: {}, questions: {} } });
          if (job.exam) await setAbout(job.id, { exam: job.exam });
          await banks.aside.put(job.id + "/.made", { left: leftOut(), missing: {} });
        }
        for (const [turn, { e, i }] of on.entries()) {
          job.at = turn;
          drawIfHere();
          if (job.done.includes(i)) continue;
          // What's needed to go on after the app was closed.
          await banks.aside.put("making", { name: job.name, id: job.id, exams: job.exams, done: job.done, files: job.files.map(({ name, bytes, part, scanned }) => ({ name, bytes, ...(part == null ? {} : { part }), ...(scanned ? { scanned } : {}) })) });
          const missing = await saveExam(e, on);
          job.done.push(i);
          if (missing.length) { const made = await banks.aside.get(job.id + "/.made"); await banks.aside.put(job.id + "/.made", { ...made, missing: { ...made.missing, ["s" + (turn + 1)]: missing } }); }
        }
        await banks.aside.drop("making");
      });
      if (!ok) { job.stage = "found"; return drawIfHere(); }
      const { id } = job;
      closeFiles();
      job = null;
      if (isHere()) goTo("#prep/" + id + "/topics");
    }
    async function dropUnfinished() {
      await banks.aside.drop("making");
      unfinished = null;
    }

    // ---- The first page ----
    const dropJob = () => { closeFiles(); job = null; };
    function goingPage() {
      if (job.stage === "scan") return { sub: job.name, html: scans.goingHtml(job) };
      const saving = job.stage === "save", sends = job.stage === "send", of = saving || sends ? job.of : job.files.length;
      return { sub: job.name, html: `<section class="pend" role="status"><p class="big">${saving ? t("Saving exam {a} of {b}", { a: job.at + 1, b: of }) : sends ? t("Sending file {a} of {b}", { a: job.at + 1, b: of }) : t("Reading file {a} of {b}", { a: Math.min(job.at + 1, of), b: of })}</p>${barLine(job.at, of)}<p class="hint">${saving ? t("Each exam is kept as soon as it's in. If you close the app, it goes on from there.") : sends ? t("Keep the app open until they're all sent.") : claude.way() === "device" ? t("Nothing leaves this device.") : t("Nothing leaves this device yet.")}</p></section>` };
    }
    const filesBox = (words) => { const folder = "webkitdirectory" in document.createElement("input"); return `<div class="drop"><b>${t("Your exam files")}</b><p class="hint">${words}</p><div class="eq">${folder ? `<label class="act go file">${t("Choose a folder")}<input type="file" id="mFolder" webkitdirectory multiple></label>` : ""}<label class="act file${folder ? "" : " go"}">${t("Choose files")}<input type="file" id="mFiles" multiple accept=".pdf,.docx,.doc,.txt"></label></div><p class="msg" id="nMsg" role="status"></p></div>`; };
    async function addFilesPage(id) {
      const base = { title: t("Add exam files"), sub: raw.get(id).info.bank.name, up: upTo(id) };
      if (isGoing()) return { ...base, ...goingPage() };
      if (job && job.into !== id) dropJob();
      if (job) return addFoundPage();
      return { ...base, html: `<form id="newForm" class="stack pform" data-into="${esc(id)}">${filesBox(claude.way() === "device" ? t("PDF and Word: new exams, answer keys, or better copies of exams you have. They're read on this device and sent nowhere.") : t("PDF and Word: new exams, answer keys, or better copies of exams you have. The app reads them first, and you choose what Claude gets."))}<p class="hint">${t("What you practised, your topics and what you fixed stay as they are.")}</p></form>` };
    }
    async function newPage(examId) {
      const exam = examNamed(examId), base = { title: t("New bank"), up: upFrom(exam) };
      if (isGoing()) return { ...base, ...goingPage() };
      if (job && job.into) dropJob();
      if (job) return foundPage();
      await (looked = looked || banks.aside.get("making").then((was) => { unfinished = was || null; }, () => { /* a private window can refuse to keep anything */ }));
      const goOn = unfinished ? `<div class="card"><p dir="auto">${t("{b} isn't finished: {a} of its exams are in.", { b: `<bdi>${esc(unfinished.name)}</bdi>`, a: unfinished.done.length })}</p><div class="eq">${doButton("mgoon", t("Go on"), { cls: "act go" })}${doButton("mstop", t("Leave it as it is"))}</div></div>` : "";
      return {
        ...base,
        html: `${goOn}<form id="newForm" class="stack pform" data-exam="${esc((exam || {}).id || "")}"><label><span>${t("What is it about?")}</span><input type="text" id="nName" dir="auto" autocomplete="off" maxlength="80" placeholder="${t("Such as Statistics")}"></label>${filesBox(claude.way() === "device" ? t("PDF and Word, questions and answer keys together. They're read on this device and sent nowhere.") : t("PDF and Word, questions and answer keys together. The app reads them first, and you choose what Claude gets."))}<div class="eq"><button type="submit" class="act">${t("Start an empty bank")}</button></div></form>`,
      };
    }

    // ---- Topics ----
    let plan = { id: "", list: [], edit: -1, asks: false };
    async function topicsPage(id) {
      const file = banks.get(id);
      if (plan.id !== id) plan = { id, edit: -1, asks: false, list: (await banks.aside.get(id + "/.topics")) || B.inTurn(file).map((x) => ({ name: x.name, words: "", id: x.id })) };
      const { list } = plan, row = (x, i) => (plan.edit === i ? `<form class="mtopic" id="topicForm"><label><span class="vh">${t("Topic")}</span><input type="text" id="tName" dir="auto" autocomplete="off" maxlength="80" value="${esc(x.name)}"></label><button type="submit" class="act go">${t("Save")}</button>${x.name ? doButton("tdrop", t("Remove"), { v: i }) : ""}</form>` : `<div class="prow"><b dir="auto">${i + 1}. ${esc(x.name)}</b>${doButton("tedit", t("Edit"), { cls: "lk", v: i, more: ` aria-label="${esc(t("Edit {t}", { t: x.name }))}"` })}</div>`);
      return {
        title: t("Topics"), sub: list.length ? t("Approve the list before the questions are sorted") : file.info.bank.name, up: upTo(id),
        html: `${list.length ? `<section>${list.map(row).join("")}<div class="eq">${plan.edit < 0 ? doButton("tok", tn(list.length, "Approve {n} topic", "Approve {n} topics"), { cls: "act go" }) : ""}${plan.edit < 0 ? doButton("tadd", t("Add a topic")) : ""}</div></section>` : `<p>${t("Give a summary or a syllabus of the course, and its headings become the topics. You see the list before anything is sorted.")}</p>`}
<section>${list.length ? heading(t("Want another list?")) : ""}<div class="eq"><label class="act file${list.length ? "" : " go"}">${t("Choose a summary or syllabus")}<input type="file" id="tFile" accept=".pdf,.docx,.txt,.md"></label>${doButton("task", t("Let Claude suggest one"), { more: ` aria-expanded="${plan.asks}"` })}${list.length ? "" : doButton("tadd", t("Write them myself"))}</div><p class="msg" id="tMsg" role="status"></p>
${plan.asks ? `<div class="card stack"><p>${t("Copy the questions, paste them into a chat with Claude, and bring its list back here. That sends Claude the questions and never the answers. A free account is enough.")}</p><div class="eq">${doButton("tcopy", t("Copy the questions"), { cls: "act go" })}<a class="act" href="https://claude.ai/new" target="_blank" rel="noopener">${t("Open Claude")}</a></div><label><span>${t("Claude's list")}</span><textarea id="tPaste" rows="5" dir="auto"></textarea></label><div class="eq">${doButton("tuse", t("Use this list"))}</div></div>` : ""}</section>
<div class="eq">${bankLink(id, "/made", t("Go on without topics"), "lk")}</div>`,
      };
    }
    const keepPlan = async (change) => { plan = { ...plan, ...change }; await trySave(() => banks.aside.put(plan.id + "/.topics", plan.list)); drawPrep(); };
    const topicSay = (words) => { $("tMsg").textContent = words; $("tMsg").classList.add("bad"); };
    async function readSyllabus(file) {
      const f = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
      if (/\.md$/i.test(f.name)) f.got = { lines: TC.formats.decode(f.bytes).split(/\r?\n/).map((l) => ({ text: l.replace(/^#+\s*/, ""), head: /^#/.test(l) })) };
      else await openOne(f);
      if (f.view && f.view.close) f.view.close();
      const list = R.topicsIn(f.got.lines);
      if (!list.length) return topicSay(t("No list of topics was found in this file. Try another one, or write the topics yourself."));
      await keepPlan({ list, edit: -1, asks: false });
    }
    const askTopics = (id) => {
      const seen = B.unitsOf(B.listQuestions(banks.get(id))).map((u) => u.q.t);
      return `${t("These are questions from past exams of one course. Suggest 6 to 15 topics that cover them, in the order the course would teach them. Answer only with the list, a line for each topic: its name, a colon, and the 5 to 12 words that show best that a question belongs to it, in the language of the questions. Don't answer the questions.")}\n\n${seen.map((s) => "- " + s).join("\n")}`;
    };
    async function approve(id) {
      const { list } = plan, had = banks.get(id).topics, ids = [];
      let n = Object.keys(had).length;
      for (const x of list) { let k = x.id && had[x.id] ? x.id : ""; while (!k) { n++; if (!had["t" + n]) k = "t" + n; } ids.push(k); }
      const ok = await trySave(async () => {
        await banks.edit(id, (f) => {
          f.topics = Object.fromEntries(list.map((x, i) => [ids[i], { name: x.name, n: i + 1 }]));
          for (const q of Object.values(f.questions)) if (q.topic && !f.topics[q.topic]) delete q.topic;
          const open = Object.fromEntries(Object.entries(f.questions).filter(([, q]) => !q.topic));
          for (const [k, at] of Object.entries(R.sortBy(list, open))) f.questions[k].topic = ids[at];
        });
        await banks.aside.drop(id + "/.topics");
      });
      if (!ok) return;
      plan = { id: "", list: [], edit: -1, asks: false };
      goTo("#prep/" + id + "/made");
    }

    // ---- The report ----
    const unsureOf = (id) => B.listQuestions(banks.get(id), (q) => isUnsure(id, q)).filter((q) => kit.together.mayFix(id, q.id));
    // What someone on a shared bank reported, without what waits here for another reason.
    const reportsOf = (id) => kit.together.reported(id).filter(({ q }) => !q.doubt && !q.maybe);
    const waitingFor = (id) => unsureOf(id).length + toPlace(id).length + reportsOf(id).length;
    // The ones with a guess about their exam, which only a person settles. Not while that exam is saved for later.
    const toPlace = (id) => B.listQuestions(banks.get(id), (q) => q.maybe && !q.doubt && !isHeld(id, q));
    // The way to Claude's answers, while an unsure question has none.
    async function unsureRow(id) {
      const n = (await kit.ask.unsure(id)).length, there = kit.bankAbout(id).ask;
      return n || there ? rowLink("#prep/" + id + "/claude", t("Ask Claude about the unsure ones"), there ? t("Waiting for Claude") : tn(n, "An answer to {n}, and why it's unsure", "An answer to each of {n}, and why it's unsure")) : "";
    }
    async function madePage(id) {
      const file = banks.get(id), qs = B.listQuestions(file), made = (await banks.aside.get(id + "/.made")) || { left: [], missing: {} }, unsure = waitingFor(id), loose = qs.filter((q) => q.loose), back = B.unitsOf(qs).filter((u) => u.times > 1).length, bare = qs.filter((q) => !q.topic).length;
      const countRow = (name, small, n) => `<div class="prow"><b dir="auto">${esc(name)}${small ? `<small>${small}</small>` : ""}</b><small>${n}</small></div>`;
      const sits = B.examsOf(file).map((x) => {
        const s = x.id, mine = qs.filter((q) => q.s === s), from = [...new Set(mine.flatMap((q) => q.has || []))].map((f) => FROM[f]), lost = made.missing[s] || [];
        return countRow(x.name, [from.length ? t("{list}: {a} of {b} with an answer", { list: from.join(", "), a: mine.filter((q) => (q.has || []).length).length, b: mine.length }) : t("No answers supplied"), lost.length ? t("Not found: question {list}", { list: lost.slice(0, 12).join(", ") }) : ""].filter(Boolean).join(". "), mine.length);
      });
      const agreedOf = ([a, b]) => t("{a} of {b}", { a, b });
      return {
        title: adding.justAdded(id) ? t("Added to your bank") : t("Your bank is ready"), sub: file.info.bank.name, up: upTo(id), stats: [[qs.length, t("questions")], [sits.length, t("exams")], [unsure, t("unsure", { _: "questions" })]],
        html: `<div class="eq">${bankLink(id, "", t("Open the bank"), "act go")}${unsure ? bankLink(id, "/check", tn(unsure, "Check {n} unsure question", "Check {n} unsure questions")) : ""}</div>${await unsureRow(id)}${claude.filesHtml(id)}${adding.justAdded(id) ? `<section>${heading(t("What was added"))}${adding.justAdded(id).map((x) => countRow(x.name, x.said, "")).join("")}</section>` : ""}<section>${heading(t("From each exam"))}${sits.join("")}</section>
${loose.length ? `<section>${heading(t("Which exam they're from"))}${countRow(t("Known"), "", qs.length - loose.length)}${countRow(t("Probably known"), t("Only you can confirm it, in Check the questions"), loose.filter((q) => q.maybe).length)}${countRow(t("Exam unknown"), t("In practice and mock exams, and in no past exam"), loose.filter((q) => !q.maybe).length)}</section>` : ""}
<section>${heading(t("All together"))}${countRow(t("Came back in another exam"), "", back)}${bare ? countRow(t("No topic yet"), t("Give one on the question's page, or change the topics"), bare) : ""}${(made.agreed || {}).topics ? countRow(t("Claude gave the same topic twice"), t("It sorted the questions two times, apart"), agreedOf(made.agreed.topics)) : ""}${(made.agreed || {}).repeats ? countRow(t("Claude found the same repeats twice"), "", agreedOf(made.agreed.repeats)) : ""}</section>
${made.left.length ? `<section>${heading(t("Files left out"))}${made.left.map((x) => countRow(x.name, OUT[x.why] || "", "")).join("")}</section>` : ""}<section>${rowLink("#prep/" + id + "/topics", t("Topics"), tn(Object.keys(file.topics).length, "{n} topic", "{n} topics"))}</section>
<p class="hint">${made.by === "claude" ? t("The words were copied by Claude, and the app compared them with the files where it could. Look at the exam itself when a question seems odd.") : t("The words were read by the app, not by a person. Look at the exam itself when a question seems odd.")}</p>`,
      };
    }

    // ---- Checking the unsure ones ----
    let most = SHOW, still = false, seen = {}, turn = 0; // seen: the topics and the order of the page, for its bank; turn: which drawing of the cards is the newest
    const shownAt = new Map(); // the address of each picture on the page, let go once its question is done with
    async function sourceHtml(id, k, q) {
      const rec = await banks.aside.get(id + "/" + k);
      if (!rec) return "";
      const key = id + "/" + k;
      if (rec.bytes && !shownAt.has(key)) shownAt.set(key, URL.createObjectURL(new Blob([rec.bytes], { type: "image/jpeg" })));
      const inside = rec.bytes ? `<img class="mshot" src="${shownAt.get(key)}" alt="${esc(t("This question on its page"))}">` : `<div class="mshot words" dir="${way(q)}">${rec.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>`;
      // The page itself can show the answer.
      const shut = rec.covered ? `<details><summary>${t("Show the page. It can show the answer.")}</summary>${inside}</details>` : inside;
      const keep = q.doubt.includes("picture") && rec.bytes && !rec.covered ? `<div class="eq">${doButton("ckeep", t("Use this as its picture"), { v: k })}</div>` : "";
      return `<div class="msource"><p class="hint">${rec.bytes ? t("On the page") : t("In the file")}</p>${shut}${keep}</div>`;
    }
    const checkStats = (id) => { const n = waitingFor(id), qs = Object.values(banks.get(id).questions); return [[qs.length, t("questions")], [qs.filter((q) => !q.doubt && !q.maybe).length - reportsOf(id).length, t("look fine")], [n, t("unsure", { _: "questions" })]]; };
    // What the page has: `all` to check, `list` what of it shows, in order, their `topics`, and in how many exams each was asked.
    function toCheck(id) {
      if (seen.bank !== id) seen = { bank: id, topic: null, sort: ["recent"] };
      const file = banks.get(id), all = [...unsureOf(id), ...toPlace(id), ...reportsOf(id).map((x) => ({ ...x.q, report: x }))], topics = kit.topicsOf(file, all).filter(([k]) => all.some((q) => (q.topic || "-") === k));
      // A checked topic with nothing left to check is gone from the menu. Once all of them are, every topic shows again.
      if (seen.topic && seen.topic.length && !topics.some(([k]) => seen.topic.includes(k))) seen.topic = null;
      const times = new Map(B.unitsOf(B.listQuestions(file, (q) => !isHeld(id, q))).flatMap((u) => u.all.map((q) => [q.id, u.times])));
      const rows = all.filter((q) => kit.hasTopic(seen.topic, q.topic)).map((q) => ({ id: q.id, q, all: [q] }));
      const list = B.sortUnits(rows, seen.sort, { file, did: kit.did(id), asked: (u) => times.get(u.id), turn: new Map(all.map((q, n) => [q.id, n])) }).map((u) => u.q);
      return { file, all, topics, times, list };
    }
    const checkFilters = ({ topics }) => `<div class="pfilt few"><div class="qshow"><label><span>${t("Topic")}</span>${kit.topicSelect('id="cTopic"', topics, seen.topic)}</label>${kit.sortButton('id="cSort"', kit.SORTS(), seen.sort)}</div></div>`;
    const checkCount = ({ list }) => tn(list.length, "{n} unsure question", "{n} unsure questions") + (seen.sort.join() === "recent" ? "" : " · " + seen.sort.map((x) => kit.SORTS()[x]).join(", "));
    async function checkCards(id, { file, times, list }) {
      const answers = await banks.answers(id);
      const tags = (q) => `<span class="qtags"><span class="kind" dir="auto">${esc(kit.topicName(file, q.topic))}</span>${times.get(q.id) > 1 ? `<small>${tn(times.get(q.id), "Asked in {n} exam", "Asked in {n} exams")}</small>` : ""}</span>`;
      const [m, p] = await Promise.all([banks.material(id), banks.proposals(id)]), whyList = (q) => q.doubt.map((d) => `<p>${WHY[d]}</p>`).join("");
      // What the file marks beside Claude's answer, covered: it's the answer. Why it's unsure is in there too, since that can hint
      // at it, except how it was read wrong, which is what the person looks for on its page.
      const answersHtml = (q) => {
        const claudes = kit.showPrefs().proposed === false ? null : p.claude[q.id], given = answers[q.id], why = p.whys[q.id], said = claudes ? claudes.text || (why && why.by === "claude" ? why.text : "") : "";
        if (!claudes && !given) return "";
        const name = claudes && given ? t("Compare the answers. It gives them away.") : claudes ? t("Show Claude's answer. It gives the answer away.") : t("Show what the file marks. It gives the answer away.");
        const claudesHtml = claudes ? `<div class="given"><small>${t("Claude, not official")}</small>${(claudes.pick || []).map((n) => `<p dir="${way(q)}"><i>${esc(kit.letter(q, n))}</i> <bdi>${esc(q.o[n] || "")}</bdi></p>`).join("") || `<p>${t("None of these options")}</p>`}<small>${kit.mat.SURE[claudes.sure] || ""}</small></div>` : "";
        return `<div class="msource compare"><details><summary>${name}</summary>${B.isMisread(q) && !(claudes && claudes.doubt) ? "" : `<div class="unsure"><small>${t("Why it's unsure")}</small>${B.isMisread(q) ? "" : whyList(q)}${claudes && claudes.doubt ? kit.mat.wordsHtml(claudes.doubt, m) : ""}</div>`}<div class="two">${given ? `<div>${givenHtml(q, given)}</div>` : ""}${claudesHtml ? `<div>${claudesHtml}</div>` : ""}</div>${said ? `<div class="said"><small>${t("Claude's explanation")}</small>${kit.mat.wordsHtml(said, m)}${claudes.text ? kit.mat.restsOn(id, claudes, m) : ""}</div>` : ""}</details></div>`;
      };
      // The words of a scan that were hard to read, underlined. A short one counts only when it's a word by itself.
      const underlined = (faint) => (s) => s.split(/(\s+)/).map((w) => (faint.some((f) => (f.length > 2 ? w.includes(f) : R.bareWords(w) === R.bareWords(f))) ? `<u class="faint">${esc(w)}</u>` : esc(w))).join("");
      const checkCard = (q, source, faint = []) => { const both = answersHtml(q); return `<section class="qcard mcheck" data-check="${esc(q.id)}"><div class="qtop"><b>${sitLine(file, q)}</b>${tags(q)}</div>${B.isMisread(q) || !both ? `<div class="mwhy">${q.doubt.map((d) => `<p>${d === "words" && faint.length ? t("Some words were hard to read. They're underlined.") : WHY[d]}</p>`).join("")}</div>` : ""}${source}<div>${source ? `<p class="hint">${t("What the app read")}</p>` : ""}${questionHtml(q, plainOption(q, undefined, underlined(faint)), underlined(faint))}</div>${both}<div class="eq">${doButton("cok", B.isMisread(q) ? t("Looks right") : t("Keep as it is"), { cls: "act go", v: q.id })}${bankLink(id, "/add/" + esc(q.id), t("Fix it"))}${doButton("cout", t("Leave out", { _: "question" }), { v: q.id })}</div></section>`; };
      const placeCard = (q) => `<section class="qcard mcheck" data-check="${esc(q.id)}"><div class="qtop"><b>${t("Which exam is it from?")}</b>${tags(q)}</div>${questionHtml(q, plainOption(q))}<p class="hint">${t("Probably from {e}.", { e: `<bdi>${esc(file.sittings[q.maybe.s].name)}</bdi>` })} ${WHY_FROM[q.maybe.why]}.</p><label class="stack"><span>${t("Exam")}</span><select data-placed="${esc(q.id)}">${B.examsOf(file).filter((x) => !(kit.bankAbout(id).saved || {})[x.id]).map((x) => `<option value="${esc(x.id)}"${x.id === q.maybe.s ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label><div class="eq">${doButton("cplace", t("It's from this exam"), { cls: "act go", v: q.id })}${doButton("cloose", t("Leave it unknown"), { v: q.id })}</div></section>`;
      const cards = await Promise.all(list.slice(0, most).map(async (q) => (q.report ? kit.together.reportCard(id, q.report) : q.doubt ? checkCard(q, (await sourceHtml(id, q.id, q)) + (await kit.together.clashHtml(id, q)), ((await banks.aside.get(id + "/" + q.id)) || {}).faint) : placeCard(q))));
      return list.length ? `<div class="mlist">${cards.join("")}</div>${list.length > most ? `<div class="eq">${doButton("cmore", t("Show more"))}</div>` : ""}` : `<p class="empty">${t("No topic is checked. Check one to see its questions.")}</p>`;
    }
    async function checkPage(id) {
      const its = toCheck(id), { file } = its, held = B.listQuestions(file, (q) => (q.doubt || q.maybe) && isHeld(id, q)).length;
      const later = held ? `<p class="hint">${tn(held, "{n} more is in an exam saved for later. It shows here once you took that exam.", "{n} more are in exams saved for later. They show here once you took those exams.")}</p>` : "";
      return {
        title: t("Check the questions"), sub: file.info.bank.name, up: upTo(id), stats: checkStats(id),
        html: its.all.length ? `<p class="hint">${t("Questions that may have been read wrong stay out of practice until you check them. Each one goes away once you're done with it.")}</p>${later}${await unsureRow(id)}<div id="cFilt">${checkFilters(its)}</div><p class="hint" id="cCount" role="status">${checkCount(its)}</p><div id="cRows">${await checkCards(id, its)}</div>` : `<section class="pend"><p class="big">${t("Nothing is left to check.")}</p>${later}<div class="eq">${bankLink(id, "", t("Open the bank"), "act go")}</div></section>`,
      };
    }
    // Only what's under the menus, so the one that's open keeps its select.
    async function redrawChecks() {
      const id = seen.bank, its = toCheck(id), mine = ++turn, html = await checkCards(id, its);
      if (mine !== turn || !$("cRows") || seen.bank !== id) return;
      $("cCount").textContent = checkCount(its);
      $("cRows").innerHTML = html;
      kit.drawPictures(id);
    }
    function letGo(key) {
      URL.revokeObjectURL(shownAt.get(key));
      shownAt.delete(key);
      return banks.aside.drop(key);
    }
    // Changes the bank, and takes the question's card off the page while the others close up.
    async function doneWith(k, change, g, said) {
      const id = location.hash.split("/")[1], key = id + "/" + k, was = banks.get(id).questions[k], rec = await banks.aside.get(key), answer = (await banks.answers(id))[k];
      still = true;
      const ok = await trySave(async () => { await banks.edit(id, change, g); await letGo(key); });
      still = false;
      if (!ok) return;
      const cards = [...root.querySelectorAll("[data-check]")], gone = cards.find((c) => c.dataset.check === k), before = motion.measure(cards.filter((c) => c !== gone));
      if (gone) {
        if (!motion.reduced()) moves.away({ el: gone, r: gone.getBoundingClientRect() });
        const next = cards[cards.indexOf(gone) + 1];
        gone.remove();
        motion.flip(before);
        if (next) next.querySelector(".act.go").focus({ preventScroll: true });
      }
      const left = checkStats(id);
      document.querySelectorAll("#stats .stat b").forEach((b, i) => { b.textContent = left[i][0]; });
      if (cards.length < 2) drawPrep();
      else {
        const its = toCheck(id);
        $("cFilt").innerHTML = checkFilters(its);
        $("cCount").textContent = checkCount(its);
      }
      tasks.toast(said, async () => {
        if (rec) await banks.aside.put(key, rec);
        await banks.edit(id, (f) => { f.questions[k] = was; }, answer ? (a) => { a[k] = answer; } : null);
      });
    }

    const does = {
      ...claude.does,
      sread: readTheScans,
      sleave: () => { job.noScans = true; drawPrep(); },
      sstop: () => TC.scanRead.stop(),
      mhere: () => { job.here = true; drawPrep(); },
      mother: () => { dropJob(); looked = null; drawPrep(); },
      mgoon: async () => {
        const u = unfinished;
        unfinished = null;
        if (!banks.get(u.id)) { await dropUnfinished(); return drawPrep(); } // the bank was removed meanwhile
        job = { ...u, stage: "read", at: 0 };
        await readAll();
        await saveAll();
      },
      mstop: async () => { await dropUnfinished(); drawPrep(); },
      tedit: (v) => { plan.edit = Number(v); drawPrep().then(() => $("tName").focus()); },
      tadd: () => { plan = { ...plan, list: [...plan.list, { name: "", words: "" }], edit: plan.list.length }; drawPrep().then(() => $("tName").focus()); },
      tdrop: (v) => keepPlan({ list: plan.list.filter((_, i) => i !== Number(v)), edit: -1 }),
      tok: () => approve(plan.id),
      task: () => { plan.asks = !plan.asks; drawPrep(); },
      tcopy: async () => {
        try { await navigator.clipboard.writeText(askTopics(plan.id)); tasks.toast(t("Copied")); }
        catch (e) { tasks.toast(t("This browser didn't let the app copy.")); }
      },
      tuse: () => {
        const list = R.topicsFrom($("tPaste").value);
        if (!list.length) return topicSay(t("Paste Claude's list first."));
        keepPlan({ list, edit: -1, asks: false });
      },
      cok: (k) => doneWith(k, (f) => { delete f.questions[k].doubt; }, null, t("Checked.")),
      cout: (k) => doneWith(k, (f) => { delete f.questions[k]; }, (a) => { delete a[k]; }, t("Question removed.")),
      cplace: (k) => {
        const id = location.hash.split("/")[1], s = root.querySelector(`[data-placed="${CSS.escape(k)}"]`).value, file = banks.get(id), q = file.questions[k];
        // It's in that exam already, so this was a second copy. What only the copy had, an answer, goes in with it as its own question.
        const twin = q.g && Object.entries(file.questions).find(([, x]) => x.s === s && x.g === q.g), spare = twin && ((twin[1].has || []).length || !(q.has || []).length);
        return spare ? doneWith(k, (f) => { delete f.questions[k]; }, (a) => { delete a[k]; }, t("It was in that exam already, so there's one copy now.")) : doneWith(k, (f) => B.placeIn(f, k, s), null, t("Its exam is set."));
      },
      cloose: (k) => doneWith(k, (f) => { delete f.questions[k].maybe; }, null, t("Its exam stays unknown.")),
      ckeep: async (k) => {
        const id = location.hash.split("/")[1], rec = await banks.aside.get(id + "/" + k), name = picName("jpg");
        await banks.keepPicture(id, name, rec.bytes);
        doneWith(k, (f) => { const q = f.questions[k]; q.pic = [...(q.pic || []), name]; q.doubt = q.doubt.filter((d) => d !== "picture"); if (!q.doubt.length) delete q.doubt; }, null, t("The picture is with its question."));
      },
      cmore: () => { most += SHOW; drawPrep(); },
    };
    function makingChanged(x) {
      const { mrole, mmove, mname, mout, mfrom, mto } = x.dataset, exam = (v) => { const [i, n] = v.split(".").map(Number); return { i, n, e: job.exams[i] }; };
      if (claude.changed(x)) return true;
      if (x.id === "cTopic") { seen.topic = kit.topicPicks(x); redrawChecks(); return true; }
      if (x.id === "cSort") { seen.sort = x.dataset.picks.split(" "); redrawChecks(); return true; }
      if (x.id === "mSyll") { const [f] = x.files; if (f) f.arrayBuffer().then((b) => { job.syllabus = { name: f.name, bytes: new Uint8Array(b) }; drawPrep(); }); }
      else if (x.id === "mFolder" || x.id === "mFiles") takeFiles(x.files);
      else if (x.id === "tFile") { if (x.files[0]) readSyllabus(x.files[0]); }
      else if (mname) { const e = job.exams[Number(mname)]; job.open = Number(mname); if (x.value.trim()) e.name = x.value.trim(); drawPrep(); }
      else if (mfrom) { const e = job.exams[Number(mfrom)]; e.mixed = x.value === "mixed"; e.into = /^\d/.test(x.value) ? Number(x.value) : null; drawPrep(); }
      else if (mto) { const e = job.exams[Number(mto)]; e.mixed = x.value === "mixed"; e.to = e.mixed ? "" : x.value; job.open = Number(mto); drawPrep(); }
      else if (mout) { job.exams[Number(mout)].out = x.checked; job.open = Number(mout); drawPrep(); }
      else if (mrole) { const { i, n, e } = exam(mrole); e.files[n].role = x.value; job.open = i; drawPrep(); }
      else if (mmove) {
        const { i, n, e } = exam(mmove), [f] = e.files.splice(n, 1);
        if (x.value === "new") { const { got } = job.files[f.at], own = { files: [f], year: got.year || "", moed: got.moed || 0, sem: got.sem || 0, stem: got.stem, out: false, ...(forClaude(f) ? { toRead: true } : {}) }; job.exams.push({ ...own, name: got.stem }); job.open = job.exams.length - 1; }
        else { const to = job.exams[Number(x.value)]; to.files.push(f); if (to.out && hasQs(to)) to.out = false; job.open = Number(x.value); }
        if (!e.files.length) e.gone = true;
        if (job.open === i) job.open = -1;
        drawPrep();
      } else return false;
      return true;
    }
    // A question read wrong was put right on its page: `o` is its options now, `change` writes the form into the file.
    async function fixed(id, k, o, change) {
      const key = id + "/" + k, was = banks.get(id).questions[k], rec = (await banks.aside.get(key)) || {}, had = ((await banks.answers(id))[k] || {}).given || [];
      const given = B.refit([...had, ...(rec.held || [])], was.o, o), lost = had.length + (rec.held || []).length > given.length;
      const ok = await trySave(async () => {
        await banks.edit(id, (f) => {
          const q = change(f), has = B.kindsOf({ given });
          delete q.doubt;
          if (has.length) q.has = has; else delete q.has;
        }, (a) => { if (given.length) a[k] = { given }; else delete a[k]; });
        await banks.change(id, "proposals", (p) => TC.material.refitProposals(p, k, was.o, o));
        await letGo(key);
      }, lost ? t("Saved. Its answer didn't fit the options, so it was left out.") : t("Saved"));
      if (ok) goTo("#prep/" + id + "/check");
    }
    const FORMS = { newForm: startEmpty, makeForm: () => { const name = $("mName").value.trim(); if (!name) return; job.name = name; if (byWay() === "device") saveAll(); else giveClaude(byWay(), chosenExams()); }, addFilesForm: addAll, topicForm: () => { const name = $("tName").value.trim(); keepPlan({ list: name ? plan.list.map((x, i) => (i === plan.edit ? { ...x, name } : x)) : plan.list.filter((_, i) => i !== plan.edit), edit: -1 }); } };
    const makingSent = (form) => { const f = FORMS[form.id]; if (f) f(form); return !!f; };
    async function startEmpty(form) {
      const name = $("nName").value.trim(), id = slug(name), { exam } = form.dataset;
      if (!name) { $("nMsg").textContent = t("Write what it's about first."); $("nMsg").classList.add("bad"); return; }
      const ok = await trySave(async () => {
        await banks.put(id, { questions: { info: { bank: { name, format: B.FORMAT } }, sittings: {}, topics: {}, questions: {} } });
        if (exam) await setAbout(id, { exam });
      });
      if (ok) goTo("#prep/" + id + "/add");
    }
    return { pages: { new: newPage, addfiles: addFilesPage, topics: topicsPage, made: madePage, check: checkPage, ...claude.pages }, claude, does, changed: makingChanged, sent: makingSent, sourceHtml, fixed, toPlace, unsure: (id) => unsureOf(id).length, waiting: waitingFor, isStill: () => still };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createMaking = createMaking;
})();
