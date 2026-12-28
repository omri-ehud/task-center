// What a new person sees: the welcome page over an empty app, four questions
// that set the app up, a summary, and then the Welcome board (lessons.js).
// Help in Settings asks the same questions again, with today's choices
// marked. Nothing is written before the last press, and there only what an
// answer changed (tasks.setUp).
//
// `task-center.start` in localStorage says this device was asked, so someone
// who already has tasks never meets the page. Having pressed "I already use
// it on another device" isn't an answer: without connecting, it shows again.
(function () {
  const KEY = "task-center.start";
  const PREP = "practice"; // the one answer to the first question that isn't a board
  const LOOKS = ["light", "dark", "ocean", "lavender", "midnight"];

  function startWelcome({ i18n, motion, store, sync, settings, theme, tasks, sure }) {
    const { t, tn } = i18n;
    const { $, esc, setCover } = window.TaskCenter.dom;
    const { WELCOME, createTemplates, createBoards } = window.TaskCenter;
    const page = $("welcome"), ask = $("wAsk"), open = $("wOpen");
    const IC = {
      ...createTemplates.ICONS, ...createBoards.ICONS,
      exam: '<path d="M3 9l9-4 9 4-9 4zM7 11v5c3 2 7 2 10 0v-5"/>',
      prep: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
      other: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
      idleon: '<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4M15 12h.01M17 14h.01"/>',
      again: '<path d="M4 12a8 8 0 0113.500-5.800L20 8.500M20 4v4.500h-4.500M20 12a8 8 0 01-13.500 5.800L4 15.500M4 20v-4.500h4.500"/>',
      steps: '<path d="M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M11 6h9M11 12h9M11 18h9"/>',
      line: '<path d="M3 8h18v8H3zM7 11v2"/>',
      cal: '<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>',
      ask: '<path d="M4 5h16v11H12l-5 4v-4H4z"/>',
      one: '<path d="M7 3h10v18H7zM11 18h2"/>',
      two: '<path d="M3 5h13v10H3zM15 9h6v11h-6zM6 19h6"/>',
    };
    const svg = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || IC.star}</svg>`;

    let was = null;
    try { was = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* unreadable: as if new */ }
    const answered = () => {
      was = { done: true };
      try { localStorage.setItem(KEY, JSON.stringify(was)); } catch (e) { /* private window: asked again next time */ }
    };

    // ---- The questions ----
    const ABOUT = {
      university: t("Your studies, with exams and lectures"), bwork: t("Projects and deadlines"), bhome: t("Errands, bills, appointments"),
      bhobbies: t("Things you do for fun"), [WELCOME]: t("Tasks that show how the app works"),
      [PREP]: t("Past exam questions and mock exams"),
    };
    const HELP = [
      ["repeat", "again", t("Repeating tasks"), t("Every day, week or month")],
      ["subtasks", "steps", t("Subtasks"), t("Split a big task into small steps")],
      ["templates", "star", t("Task templates"), t("Tasks you add often, one tap away")],
      ["quick", "line", t("Quick add"), t("One line: “dentist Tuesday 10:30”")],
      ["calendar", "cal", t("Google Calendar"), t("Put a task on your calendar")],
      ["claude", "ask", t("Ask Claude"), t("Get help with your tasks")],
    ];
    // redo: from Settings. had: how things were. a: the answers so far, { boards, help: [names], look, where }.
    let redo = false, had = null, a = null, at = 0, busy = false;
    const themeNow = () => (theme.auto() ? "auto" : theme.now());
    const QS = {
      boards: { many: true, title: () => t("What will you use it for?"), sub: () => (redo ? t("Your boards are marked. Pick more, or unmark one to remove it.") : t("Pick any. Each one gets its own board.")),
        options: () => had.boards.filter((b) => redo || ![WELCOME, "other", "idleon"].includes(b.key)).map((b) => [b.key, b.icon, b.name, redo && b.on && b.key !== WELCOME ? tn(b.n, "{n} task", "{n} tasks") : ABOUT[b.key] || ""]).concat([[PREP, "prep", t("Practising for exams"), ABOUT[PREP]]]) },
      help: { many: true, title: () => t("What would help you?"), sub: () => t("Pick any. The rest stays out of the way."), options: () => HELP },
      look: { title: () => t("How should it look?"), sub: () => t("There are more themes in Settings."),
        options: () => ["auto", ...LOOKS, ...(had.look !== "auto" && !LOOKS.includes(had.look) ? [had.look] : [])].map((k) => [k, "", k === "auto" ? t("Like my device") : settings.themeName(k), ""]) },
      where: { title: () => t("Where will you use it?"), sub: () => t("Your tasks stay yours either way."),
        options: () => [["here", "one", t("Only on this device"), t("Nothing to set up")], ["all", "two", t("On my other devices too"), t("Free, with a GitHub account")]] },
    };
    // With sync on, the last question has its answer.
    // Someone who only practises for exams has no tasks to set up.
    const onlyPrep = () => a.boards.length === 1 && a.boards[0] === PREP;
    const order = () => ["boards", ...(onlyPrep() ? [] : ["help"]), "look", ...(sync.state.mode === "device" ? ["where"] : [])];
    const isPicked = (q, k) => (QS[q].many ? a[q].includes(k) : a[q] === k);
    const namesPicked = (q) => QS[q].options().filter(([k]) => isPicked(q, k)).map((o) => o[2]);

    function optionHtml(q, [k, ic, name, about]) {
      const press = `data-pick="${esc(q)}" data-v="${esc(k)}" aria-pressed="${isPicked(q, k)}"`;
      if (q === "look") return `<button type="button" class="th" ${press}>${settings.themePicture(k === "auto" ? theme.picked(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : k)}${esc(name)}</button>`;
      return `<button type="button" class="wopt" ${press}><span class="bico">${svg(ic)}</span><span><b dir="auto">${esc(name)}</b><small>${esc(about)}</small></span><i class="${QS[q].many ? "" : "one"}" aria-hidden="true"></i></button>`;
    }
    const want = () => ({ boards: [...a.boards.filter((k) => k !== PREP), ...(redo || onlyPrep() ? [] : [WELCOME])], practice: a.boards.includes(PREP), features: Object.fromEntries(HELP.map(([k]) => [k, a.help.includes(k)])), devices: a.where === "all" });
    const isSame = () => { const c = tasks.setChange(want()); return !c.on.length && !c.gone.length && !c.hidden.length && !c.flips.length && !c.prep && a.look === had.look && a.where === had.where; };
    function summary() {
      const sumLine = (q, ic, name, text) => `<li><span class="bico">${svg(ic)}</span><div><b>${name}</b><small dir="auto">${esc(text)}</small></div><button type="button" class="act" data-w="to" data-v="${q}" aria-label="${esc(t("Change {what}", { what: name }))}">${t("Change")}</button></li>`;
      const boards = [...(redo || onlyPrep() ? [] : [t("Welcome")]), ...namesPicked("boards")], help = [...namesPicked("help"), ...(a.boards.includes("university") ? [t("Exams and lectures")] : [])];
      const { gone, hidden } = tasks.setChange(want()), n = gone.reduce((sum, b) => sum + b.n, 0);
      const warns = [n ? tn(n, "Removing {b} deletes {n} task.", "Removing {b} deletes {n} tasks.", { b: gone.filter((b) => b.n).map((b) => b.name).join(", ") }) : "",
        ...hidden.filter((b) => b.n).map((b) => tn(b.n, "{b} is hidden with its {n} task. Pick it again to see it.", "{b} is hidden with its {n} tasks. Pick it again to see them.", { b: b.name }))].filter(Boolean);
      return `<h1 tabindex="-1">${redo ? t("Your choices") : t("Your Task Center is ready")}</h1><p class="wsub">${!redo ? t("Here's what you got from your answers.") : isSame() ? t("Nothing changed.") : t("Nothing changes until you save.")}</p>
<ul class="wsum">${sumLine("boards", onlyPrep() ? "prep" : "boards", onlyPrep() ? t("What it's for") : t("Boards"), boards.join(", ") || t("None"))}${onlyPrep() ? "" : sumLine("help", "tune", t("Features"), help.join(", ") || t("Only the basics"))}${sumLine("look", "star", t("Look"), namesPicked("look").join(""))}${order().includes("where") ? sumLine("where", a.where === "all" ? "two" : "one", t("Devices"), namesPicked("where").join("")) : ""}</ul>
${warns.map((w) => `<p class="wwarn" dir="auto">${esc(w)}</p>`).join("")}<p class="wnote">${t("You can change all of this anytime in Settings.")}</p><p class="eerr" id="wErr" role="alert"></p>`;
    }
    const navButton = (does, words, cls = "") => `<button type="button" class="act ${cls}" data-w="${does}">${words}</button>`;
    function draw(way) {
      const qs = order(), q = qs[at], end = !q;
      ask.innerHTML = end
        ? `${redo ? `<div class="wbar">${navButton("close", t("Cancel"))}</div>` : ""}${summary()}<div class="wnav">${navButton("save", !redo ? t("Open my Task Center") : isSame() ? t("Done") : t("Save changes"), "go")}</div>`
        : `<div class="wbar"><span class="wdots" role="img" aria-label="${esc(t("Question {n} of {m}", { n: at + 1, m: qs.length }))}">${qs.map((x, n) => `<i class="${n <= at ? "on" : ""}"></i>`).join("")}</span>${redo ? navButton("close", t("Cancel")) : navButton("skip", t("Skip"))}</div>
<h1 tabindex="-1">${QS[q].title()}</h1><p class="wsub">${QS[q].sub()}</p><div class="wopts${q === "look" ? " looks" : ""}" role="group" aria-label="${esc(QS[q].title())}">${QS[q].options().map((o) => optionHtml(q, o)).join("")}</div>
<div class="wnav">${at || !redo ? navButton("back", t("Back")) : ""}${navButton("next", t("Next"), "go")}</div>`;
      page.scrollTop = 0;
      if (way) motion.pageIn(ask, true, way);
      ask.querySelector("h1").focus({ preventScroll: true });
    }

    // ---- Coming and going ----
    let leaving = false; // on its way down, when a press can already open it again
    async function cover(on) {
      setCover(page, on);
      page.inert = leaving = !on;
      if (on) return void (page.hidden = false);
      await motion.sink(page);
      if (leaving) page.hidden = true;
    }
    function askFrom(again) {
      redo = again;
      const now = tasks.setupNow();
      had = { ...now, look: themeNow(), where: sync.state.mode === "device" ? "here" : "all" };
      a = { boards: redo ? [...now.boards.filter((b) => b.on).map((b) => b.key), ...(now.practice ? [PREP] : [])] : [], help: redo ? HELP.map(([k]) => k).filter((k) => now.features[k]) : ["repeat", "subtasks", "templates"], look: had.look, where: had.where };
      at = 0;
      open.hidden = true;
      ask.hidden = false;
      if (redo) {
        page.setAttribute("aria-label", t("Set up again"));
        cover(true);
        motion.rise(page);
      }
      draw(redo ? 0 : 1);
    }
    async function finish() {
      if (busy) return;
      if (redo && isSame()) return cover(false);
      const { gone } = tasks.setChange(want()), n = gone.reduce((sum, b) => sum + b.n, 0);
      if (n && !(await sure({
        title: tn(n, "This deletes {n} task", "This deletes {n} tasks"),
        text: t("You unmarked {b}. Going on removes it, with every task on it.", { b: gone.filter((b) => b.n).map((b) => b.name).join(", ") }),
        yes: tn(n, "Delete {n} task", "Delete {n} tasks"), no: t("Go back"),
      }))) return;
      busy = true;
      try {
        const look = a.look, undo = await tasks.setUp(want(), !redo);
        if (look !== themeNow()) {
          theme.follow(look === "auto");
          if (look !== "auto") theme.pick(look);
          settings.drawThemes();
        }
        answered();
        if (redo) {
          const back = had.look;
          if (a.where !== had.where && a.where === "all") location.hash = "#settings/sync";
          tasks.toast(t("Saved"), async () => {
            await undo();
            theme.follow(back === "auto");
            if (back !== "auto") theme.pick(back);
            settings.drawThemes();
          });
        } else tasks.show(onlyPrep() ? PREP : WELCOME);
        await cover(false);
      } catch (e) {
        window.Keel.errlog.note("setup", String(e));
        $("wErr").textContent = t("That didn't save. Try again.");
      } finally { busy = false; }
    }

    const DOES = {
      next: () => { at++; draw(1); },
      back: () => {
        if (at) { at--; draw(-1); return; }
        ask.hidden = true;
        open.hidden = false;
        motion.pageIn(open, true, -1);
      },
      skip: () => { at = order().length; draw(1); },
      to: ({ v }) => { at = order().indexOf(v); draw(-1); },
      close: () => cover(false),
      save: finish,
    };
    ask.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || page.inert) return;
      if (b.dataset.w) return DOES[b.dataset.w](b.dataset);
      const { pick: q, v } = b.dataset;
      if (QS[q].many) a[q] = isPicked(q, v) ? a[q].filter((k) => k !== v) : [...a[q], v];
      else a[q] = v;
      for (const x of ask.querySelectorAll("[data-pick]")) x.setAttribute("aria-pressed", isPicked(q, x.dataset.v));
    });
    // Escape leaves the questions from Settings as they were. A new person's app isn't set up yet, so there's nowhere to go.
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || page.hidden || leaving || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      if (redo && !busy) cover(false);
    }, { capture: true });
    $("setAgain").addEventListener("click", () => askFrom(true));

    // ---- The welcome page ----
    $("wStart").addEventListener("click", () => askFrom(false));
    $("wConnect").addEventListener("click", () => {
      cover(false);
      settings.scanPage();
      location.hash = "#settings/sync";
    });
    const other = i18n.list().find((l) => l.code !== i18n.lang);
    $("wLang").textContent = other.name;
    $("wLang").lang = other.code;
    $("wLang").addEventListener("click", () => { if (i18n.set(other.code)) location.reload(); });

    // A link to a page of the app, such as a setup link, goes straight there.
    const isNew = () => !was && !Object.keys(store.all().items || {}).length && sync.state.mode === "device" && !location.hash;
    if (isNew()) cover(true);
    window.addEventListener("hashchange", () => {
      if ((!page.hidden && !leaving) || !isNew()) return;
      ask.hidden = true;
      open.hidden = false;
      cover(true);
    });
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startWelcome = startWelcome;
})();
