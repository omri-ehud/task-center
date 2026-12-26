// Boards, on window.TaskCenter.createBoards: which there are, what each is
// set to, and the window that adds, changes and removes one.
//
// A task's board is its `tab`. What the person sets syncs in
// meta/prefs.tabs: { <key>: { name, icon, courses, hidden, away, n, made,
// removed } }, only what differs from BUILT. A group board (groups.js) is
// there with `group`. `courses` gives a board exams,
// lectures and course names, `away` keeps it out of Today and Week. The
// three in BUILT are the ones the Claude skills write to, so a removed one
// comes back when a task turns up in it, and nothing is lost from sight.
// STARTERS are the boards a new person's answers add (welcome.js). They're
// made boards whose name and icon needn't be stored.
(function () {
  const ICONS = {
    work: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>',
    music: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
    boards: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    bring: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>',
    tune: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
  };

  // names draws and changes the tags and categories in a board's window (tags.js).
  // tasksIn(key) is every stored task of a board; move(tasks, key) and
  // remove(tasks) change them and give back what undoes it; open(key) shows a
  // board; toast(text, undo) says what happened.
  function createBoards({ i18n, store, esc, icon, picker, motion, isOn, names, leave, tasksIn, move, remove, open, toast }) {
    const { $, createDialog } = window.TaskCenter.dom;
    const BUILT = {
      university: { name: i18n.t("Courses"), icon: "exam", courses: true, n: 1 },
      idleon: { name: i18n.t("Idleon"), icon: "idleon", n: 2 },
      other: { name: i18n.t("Other tasks"), icon: "other", n: 3 },
    };
    const { WELCOME, isLesson } = window.TaskCenter;
    const STARTERS = {
      [WELCOME]: { name: i18n.t("Welcome"), icon: "star", n: 0 },
      bwork: { name: i18n.t("Work"), icon: "work", n: 4 },
      bhome: { name: i18n.t("Home"), icon: "home", n: 5 },
      bhobbies: { name: i18n.t("Hobbies"), icon: "heart", n: 6 },
    };
    const baseOf = (k) => BUILT[k] || STARTERS[k] || VIEWS[k] || {};
    const VIEWS = { today: { name: i18n.t("Today"), icon: "today", n: -2 }, week: { name: i18n.t("Week"), icon: "week", n: -1 } };
    let set = {}, all = new Map();

    // Reads the settings and works out which boards there are. `used` holds the boards' keys that tasks have.
    function setBoards(tabs, used) {
      set = tabs || {};
      all = new Map();
      // A task whose board was removed on another device shows on Other tasks, so that's there for it.
      const lost = [...used].some((k) => !BUILT[k] && !(set[k] && set[k].made));
      const keys = [...Object.keys(BUILT).filter((k) => !(set[k] && set[k].removed) || used.has(k) || (k === "other" && lost)), ...Object.keys(set).filter((k) => set[k] && set[k].made)];
      const make = (k) => {
        const base = baseOf(k), own = set[k] || {}, b = { key: k, was: base.name || "", ...base, ...own };
        b.name = own.name || base.name || i18n.t("Board");
        // Idleon stays off the bar until it's turned on or has tasks.
        b.hidden = own.hidden != null ? !!own.hidden : k === "idleon" && !used.has(k);
        return b;
      };
      for (const b of keys.map((k) => make(k)).sort((x, y) => x.n - y.n || x.key.localeCompare(y.key))) all.set(b.key, b);
      for (const k of Object.keys(VIEWS)) VIEWS[k].now = { ...make(k), view: true };
    }
    // The courses the skills keep and Idleon can be switched off with their features. Other boards stay.
    const FEATURE = { university: "courses", idleon: "idleon" };
    const isOpen = (k) => !FEATURE[k] || isOn(FEATURE[k]);
    const get = (k) => all.get(k) || (VIEWS[k] && VIEWS[k].now) || (k === "other" ? { key: k, was: BUILT.other.name, ...BUILT.other } : undefined);
    const usable = () => [...all.values()].filter((b) => isOpen(b.key));
    const views = () => [VIEWS.today.now, VIEWS.week.now];
    // Where a task can be put: not on Welcome, whose tasks show how the app works.
    const ownPlaces = () => usable().filter((b) => b.key !== WELCOME);
    // Where a task with no board goes. Without Other tasks it's the first plain board, and with none Other tasks comes back for it.
    const home = () => (all.has("other") ? "other" : (ownPlaces().find((b) => !b.group && !b.courses && b.key !== "idleon") || { key: "other" }).key);
    // A task without a known tab is one of the skills' courses.
    const stored = (tab) => (BUILT[tab] || /^b/.test(tab || "") ? tab : "university");
    const keyOf = (tab) => (all.has(stored(tab)) ? stored(tab) : home());

    // ---- The settings, saved ----
    async function save(change) {
      const ref = store.doc("meta/prefs"), s = await ref.get(), now = s.exists ? s.data() : {}, was = now.tabs || {}, tabs = { ...was };
      for (const k of Object.keys(change)) {
        if (change[k] === undefined) delete tabs[k];
        else tabs[k] = change[k];
      }
      await ref.set({ ...now, tabs });
      return () => save(Object.fromEntries(Object.keys(change).map((k) => [k, was[k]])));
    }
    const changed = (next) => save(Object.fromEntries(Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(set[k])).map((k) => [k, next[k]])));
    // Only what isn't the board's own default is kept, so its name still follows the language.
    function entry(k, v) {
      const base = baseOf(k), now = get(k), e = { ...set[k], ...v };
      delete e.removed;
      if (now && v.hidden === now.hidden && !(set[k] && set[k].hidden != null)) delete e.hidden;
      for (const f of ["name", "icon", "courses"]) if (e[f] === (base[f] || (f === "courses" ? false : ""))) delete e[f];
      if (!e.away) delete e.away;
      return e;
    }

    // The settings with new boards in them, for an import that writes everything at once. `look` is what the person set for one in its window.
    function withNew(prefs, news) {
      const n = Math.max(0, ...[...all.values()].map((x) => x.n)) + 1;
      return { ...prefs, tabs: { ...(prefs || {}).tabs, ...Object.fromEntries(news.map((b, k) => [b.key, { made: true, name: b.name, icon: "star", ...b.look, n: n + k }])) } };
    }

    // ---- The window ----
    const box = $("boardBox"), win = createDialog(box, motion), { shut } = win;
    let toImport = null; // opens Import for a board that isn't there yet, given what's typed for it
    let at = null; // the open board's key, "" for a new one
    const toggle = (id, label, on, hint) =>
      `<label class="swl"><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ""}</span><input type="checkbox" class="sw" id="${id}"${on ? " checked" : ""}></label>`;
    function formHtml(b) {
      const news = !b.key;
      return `<form novalidate><h2 dir="auto" tabindex="-1" autofocus>${news ? i18n.t("New board") : esc(b.name)}</h2>
<div class="ef"><label for="bd-name">${i18n.t("Name")}</label><input type="text" id="bd-name" dir="auto" maxlength="24" value="${esc(news ? "" : b.name)}" placeholder="${esc(b.was || "")}" aria-describedby="bd-err"><div class="eerr" id="bd-err" aria-live="polite"></div></div>
${b.view ? "" : `<div class="ef"><span class="elb" id="bd-il">${i18n.t("Icon")}</span>${picker(b.icon, "bd-il")}</div>`}
${b.view || b.group || b.key === "idleon" || b.key === WELCOME || !isOn("courses") ? "" : toggle("bd-courses", i18n.t("Courses board"), b.courses, i18n.t("Adds exams, lectures and course names"))}
${b.key === "today" || (!b.view && isOn("boardpage")) ? "" : toggle("bd-show", i18n.t("Show in the bar"), !b.hidden)}
${b.view ? "" : toggle("bd-in", i18n.t("Include in Today and Week"), !b.away)}
<p class="hint" id="bd-lost" role="status"></p>
${b.view ? "" : `<details class="names"><summary>${i18n.t("Tags and categories")}</summary><div id="bd-names"></div></details>`}
${news || b.view || b.key === WELCOME ? "" : b.group || b.made ? `<button type="button" class="act" data-bd="close" data-sh="open" data-b="${esc(b.key)}">${b.group ? i18n.t("People on this board") : i18n.t("Share with someone")}</button>` : `<p class="hint">${i18n.t("To share tasks with someone, add a board for them.")}</p>`}
<p class="eerr" id="bd-form" role="alert"></p>
<div class="eq"><button type="submit" class="act go">${news ? i18n.t("Add board") : i18n.t("Save")}</button><button type="button" class="act" data-bd="close">${i18n.t("Cancel")}</button>${news || b.view || b.group || (b.key !== WELCOME && ownPlaces().length < 2) ? "" : `<button type="button" class="act warn eend" data-bd="ask">${i18n.t("Remove board")}</button>`}${news ? `<button type="button" class="act pop eend" data-bd="import">${icon("bring")}${i18n.t("Import Board")}</button>` : ""}</div></form>`;
    }
    function removeHtml(b, n) {
      const to = ownPlaces().filter((x) => x.key !== b.key && !x.group);
      return `<form novalidate><h2 dir="auto" tabindex="-1" autofocus>${esc(i18n.t("Remove {b}?", { b: b.name }))}</h2>
<p>${i18n.tn(n, "It has {n} task. Choose what happens to it.", "It has {n} tasks. Choose what happens to them.")}</p>
${to.length ? `<div class="ef"><label for="bd-to">${i18n.t("Move them to")}</label><select id="bd-to">${to.map((x) => `<option value="${esc(x.key)}">${esc(x.name)}</option>`).join("")}</select></div>` : ""}
<p class="eerr" id="bd-form" role="alert"></p>
<div class="eq">${to.length ? `<button type="button" class="act go" data-bd="move">${i18n.t("Move and remove")}</button>` : ""}<button type="button" class="act warn" data-bd="drop">${i18n.tn(n, "Delete {n} task", "Delete {n} tasks")}</button><button type="button" class="act" data-bd="back">${i18n.t("Cancel")}</button></div></form>`;
    }
    function openBox(k) {
      const b = k ? get(k) : { key: "", icon: "star" };
      if (!b) return;
      at = k;
      box.innerHTML = formHtml(b);
      if (!b.view) {
        names.start(k, !!b.courses);
        names.draw($("bd-names"));
      }
      drawLost();
      if (!box.open) win.open();
      if (!k) $("bd-name").focus();
    }
    const notSaved = () => { $("bd-form").textContent = i18n.t("That didn't save. Try again."); };
    const checked = (id, or) => ($(id) ? $(id).checked : or);
    // A board can be out of the bar, or out of Today and Week. With both, nothing shows its tasks.
    function drawLost() {
      if (!$("bd-lost")) return;
      const lost = $("bd-show") && !$("bd-show").checked && !$("bd-in").checked;
      $("bd-lost").textContent = lost ? i18n.t("With both off, its tasks show only when you search.") : "";
    }

    // What the window has for a board, apart from its name.
    const lookOf = (b) => ({ icon: box.querySelector("[data-ic][aria-pressed=true]").dataset.ic, courses: checked("bd-courses", !!b.courses), away: !checked("bd-in", !b.away) });
    async function submit() {
      const b = at ? get(at) : { key: "", icon: "star" }, name = $("bd-name").value.trim() || b.was || "";
      if (!name) {
        $("bd-err").textContent = i18n.t("Enter a name.");
        $("bd-name").focus();
        return;
      }
      const v = { name, hidden: !checked("bd-show", !b.hidden) };
      if (!b.view) Object.assign(v, lookOf(b));
      const k = at || "b" + Date.now().toString(36);
      if (!at) Object.assign(v, { made: true, n: Math.max(0, ...[...all.values()].map((x) => x.n)) + 1 });
      try {
        const next = structuredClone({ ...set, [k]: entry(k, v) });
        if (!b.view) names.apply(next, k);
        const undo = await changed(next);
        const added = !at;
        shut();
        if (added) open(k);
        toast(added ? i18n.t("Board added") : i18n.t("Saved"), undo);
      } catch (e) {
        notSaved();
      }
    }
    // Welcome, gone at once with an Undo, from its last task.
    function endWelcome() {
      at = WELCOME;
      return drop();
    }

    // What the questions in Settings can change (welcome.js): each board of the person's own with how many tasks it has, and
    // then the ones they could have. An own board with the same name stands for the one the questions offer.
    function choices() {
      const own = [...all.values()].filter((b) => !b.group && (b.key === "idleon" ? isOpen(b.key) && !b.hidden : b.key !== "university" || isOpen(b.key)));
      const more = ["university", "bwork", "bhome", "bhobbies", WELCOME].filter((k) => !own.some((b) => b.key === k || b.name === baseOf(k).name)).map((k) => ({ key: k, ...baseOf(k) }));
      const asChoice = (b, on) => ({ key: b.key, name: b.name, icon: b.icon, courses: !!b.courses, n: tasksIn(b.key).filter((i) => !isLesson(i)).length, on });
      return [...own.map((b) => asChoice(b, true)), ...more.map((b) => asChoice(b, false))];
    }
    // The boards' settings with those in `on` there and those in `off` gone.
    function takeChoices(on, off) {
      const next = structuredClone(set);
      for (const k of on) {
        if (!BUILT[k]) next[k] = { ...next[k], made: true };
        else if (next[k]) for (const f of ["removed", "hidden"]) delete next[k][f];
      }
      for (const k of off) {
        leave(next, k);
        if (BUILT[k]) next[k] = { ...next[k], removed: true };
        else delete next[k];
      }
      return next;
    }

    // `to` is the board the tasks move to, or nothing to delete them.
    async function drop(to) {
      const k = at, b = get(k), its = tasksIn(k);
      try {
        const back = its.length ? await (to ? move(its, to) : remove(its)) : null;
        const next = structuredClone(set);
        leave(next, k); // a board it shares names with keeps them
        next[k] = BUILT[k] ? { ...next[k], removed: true } : undefined;
        const undo = await changed(next);
        shut();
        toast(i18n.t("{b} removed", { b: b.name }), async () => {
          await undo();
          if (back) await back();
        });
      } catch (e) {
        if (box.open) notSaved();
        else toast(i18n.t("That didn't save. Try again."));
      }
    }
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      if ($("bd-name")) submit();
    });
    box.addEventListener("click", (e) => {
      const ic = e.target.closest("[data-ic]"), b = e.target.closest("[data-bd]");
      if (ic) for (const x of box.querySelectorAll("[data-ic]")) x.setAttribute("aria-pressed", x === ic);
      if (!b) return;
      const does = b.dataset.bd;
      if (does.startsWith("name")) names.pressed($("bd-names"), b.dataset);
      else if (does === "close") shut();
      else if (does === "import") {
        const look = { ...lookOf({}), hidden: !checked("bd-show", true) }, name = $("bd-name").value.trim();
        shut();
        toImport({ name, look: Object.fromEntries(Object.entries(look).filter(([, v]) => v)) });
      }
      else if (does === "back") openBox(at);
      else if (does === "move") drop($("bd-to").value);
      else if (does === "drop") drop();
      else if (does === "ask") {
        const n = tasksIn(at).length;
        // Welcome's own tasks go without a question: they're the app's, not the person's.
        if (n && at !== WELCOME) box.innerHTML = removeHtml(get(at), n);
        else drop();
      }
    });
    box.addEventListener("change", (e) => {
      drawLost();
      if (e.target.id === "bd-courses") {
        names.start(at, e.target.checked);
        names.draw($("bd-names"));
      } else if ($("bd-names")) names.changed($("bd-names"), e.target);
    });
    box.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || e.target.id !== "bn-text") return;
      e.preventDefault(); // adds the name, and doesn't save the board
      names.addName($("bd-names"));
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-board]");
      if (b) openBox(b.dataset.board);
    });

    // Turns a board into a group board: its name, icon and names go along, and how it shows here stays the person's own.
    // start({ name, ... }) makes it and gives its key. Tasks that can't go keep the old board.
    async function toGroup(k, start, stays) {
      const next = structuredClone(set);
      leave(next, k); // it takes the names it shared along
      const { name, icon: ic, tags, cats, made, courses, ...own } = next[k], b = get(k);
      const to = await start({ name: b.name, icon: b.icon, ...(tags ? { tags } : {}), ...(cats ? { cats } : {}) });
      if (!stays) next[k] = undefined;
      next[to] = own;
      await changed(next);
      return to;
    }

    // ---- The list in Settings ----
    const lineOf = (b) =>
      [b.view ? i18n.t("Collects from your boards") : b.group ? i18n.t("Group board") : b.courses ? i18n.t("Courses board, with exams") : i18n.t("Tasks"), b.hidden && (b.view || !isOn("boardpage")) ? i18n.t("not in the bar") : "", b.away ? i18n.t("not in Today and Week") : ""].filter(Boolean).join(", ");
    const rows = () =>
      [...views(), ...usable()].map((b) => `<div class="brow"><span class="bico">${icon(b.icon)}</span><div><b dir="auto">${esc(b.name)}</b><small>${lineOf(b)}</small></div><button type="button" class="act" data-board="${esc(b.key)}" aria-label="${esc(i18n.t("Settings of {b}", { b: b.name }))}">${i18n.t("Settings")}</button></div>`).join("") +
      `<button type="button" class="act go" data-board="">+ ${i18n.t("Add board")}</button>`;

    // ---- The page of tiles, for who has many. count(key) gives { open, over, exams }. ----
    const tile = (b, n) =>
      `<button type="button" class="btile" data-tab="${esc(b.key)}"><span class="bico">${icon(b.icon)}</span><b dir="auto">${esc(b.name)}</b><small>${[i18n.t("{n} open", { n: n.open }), n.over ? `<em>${i18n.t("{n} overdue", { n: n.over })}</em>` : "", n.exams ? i18n.tn(n.exams, "{n} exam", "{n} exams") : ""].filter(Boolean).join(", ")}</small></button>`;
    const page = (count) =>
      `<div class="btiles">${usable().map((b) => tile(b, count(b.key))).join("")}<button type="button" class="btile new" data-board=""><span class="bico">${icon("plus")}</span><b>${i18n.t("Add board")}</b></button></div>`;

    return { raw: () => set, read: setBoards, get, list: usable, places: ownPlaces, choices, choose: takeChoices, endWelcome, views, isOpen, stored, keyOf, home, rows, page, toGroup, withNew, onImport: (f) => { toImport = f; } };
  }

  createBoards.ICONS = ICONS;
  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createBoards = createBoards;
})();
