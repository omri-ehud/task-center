// The Welcome board: what its tasks are and when one ticks itself, on
// window.TaskCenter.createLessons. welcome.js puts them there after the
// questions, and only for the features that were picked.
//
// They're ordinary tasks on the board WELCOME, each with a `step`: the part
// of the board it's under. They never count as the person's own: they stay
// out of what's exported, what Claude is sent and what the skills read, and
// a removed one isn't kept in `skipped`. `joining` leaves them behind when
// this device connects to a list that already exists.
(function () {
  const WELCOME = "bwelcome";
  const isLesson = (i) => !!i && !!i.step && i.tab === WELCOME;

  // What this device brings to a repo that already has tasks: not its Welcome board, nor the choices made for a new,
  // empty app. A board made here that has tasks comes along. Gives { items, ticks, meta } to hold instead,
  // or null for a device with no Welcome board, whose tasks and settings merge like any other. When this device started says
  // nothing of when the list did, so what it `knows` (invites.js) stays behind too.
  function joining(from, there) {
    const { knows, ...set } = from.meta.prefs || {}, { prefs, ...meta } = from.meta;
    const here = knows ? { ...from, meta: Object.keys(set).length ? { ...meta, prefs: set } : meta } : from;
    if (!(((here.meta.prefs || {}).tabs || {})[WELCOME] || {}).made && !Object.values(here.items).some(isLesson)) return knows && !there.meta.prefs ? here : null;
    const own = Object.entries(here.items).filter(([, i]) => !isLesson(i)), gone = new Set(Object.keys(here.items).filter((id) => isLesson(here.items[id])));
    const items = Object.fromEntries(own), ticks = Object.fromEntries(Object.entries(here.ticks).filter(([id]) => !gone.has(id)));
    const mine = ((here.meta.prefs || {}).tabs) || {}, theirs = there.meta.prefs, used = new Set(own.map(([, i]) => i.tab)), tabs = { ...(theirs || {}).tabs };
    for (const k of Object.keys(mine)) if (mine[k] && mine[k].made && used.has(k) && !tabs[k]) tabs[k] = mine[k];
    const { tabs: t, features: f, ...rest } = set, next = { ...(theirs || rest), ...(Object.keys(tabs).length ? { tabs } : {}) };
    return { ...here, items, ticks, meta: { ...meta, ...(Object.keys(next).length ? { prefs: next } : {}) } };
  }

  function createLessons({ i18n, store, sync, esc }) {
    const { t } = i18n;
    const { device, bundled } = window.Keel.platform;
    const PARTS = { first: t("First steps"), features: t("Your features"), yours: t("Make it yours") };
    let mode = "device", offer = null, put = false, heard = () => {};
    const installed = () => bundled || put || window.matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
    const HOW = {
      ios: t("On iPhone, do this before adding tasks: the home screen app keeps its own list. In Safari, press Share, then Add to Home Screen."),
      android: t("It opens like an app and works offline. In the browser's menu, press Add to home screen."),
    };

    // Every lesson. `on(got)` says if someone who got those boards and features gets it. `done(all)` ticks it by itself.
    // `go` is a button on it.
    const own = (all) => Object.values(all.items).filter((i) => !isLesson(i));
    const prefsIn = (all) => all.meta.prefs || {};
    const INSTALL = {
      id: "install", step: device === "ios" ? "first" : "yours",
      title: device === "ios" || device === "android" ? t("Put it on your home screen") : t("Install it on this computer"),
      note: HOW[device] || t("It opens like an app and works offline. Look for Install in the browser's address bar or menu."),
      on: () => !installed(), done: installed,
      go: () => (offer ? `<button type="button" class="act" data-lesson="install">${t("Install")}</button>` : ""),
    };
    const LIST = [
      ...(INSTALL.step === "first" ? [INSTALL] : []),
      { id: "tick", step: "first", title: t("Tick this task"), note: t("Press the box beside it. Done tasks wait at the bottom.") },
      { id: "name", step: "first", title: t("Open this task and change its name"), note: t("Press its name to open it."), done: (all) => all.items["w-name"].title !== all.items["w-name"].given },
      { id: "add", step: "first", title: t("Add your first task"), note: t("With a date or without one."), done: (all) => own(all).length > 0, go: () => `<button type="button" class="act" data-lesson="add">${t("Add task")}</button>` },
      { id: "subtasks", step: "features", title: t("Finish a task with subtasks"), note: t("Open them and tick them one by one."), on: (g) => g.subtasks, more: () => ({ subtasks: Object.fromEntries([t("Open the subtasks"), t("Tick one"), t("Watch the bar fill up")].map((title, n) => ["s" + n, { title, n }])) }) },
      { id: "repeat", step: "features", title: t("Tick a task that comes back"), note: t("It moves on to tomorrow by itself. Remove it when you've seen it."), on: (g) => g.repeat, more: () => ({ repeat: "daily", due: new Date().toLocaleDateString("en-CA") }) },
      { id: "templates", step: "features", title: t("Save a task you add often as a template"), note: t("Press Add task, then New template. After that it's one tap away."), on: (g) => g.templates, done: (all) => Object.keys(prefsIn(all).templates || {}).length > 0 },
      { id: "quick", step: "features", title: t("Write a whole task in one line"), note: t("In the box on Today, with its day and time."), on: (g) => g.quick },
      { id: "exam", step: "features", title: t("Add an exam and what to prepare"), note: t("At the bottom of the Courses board."), on: (g) => g.courses, done: (all) => own(all).some((i) => i.type === "exam") },
      { id: "calendar", step: "features", title: t("Put a task on Google Calendar"), note: t("Open one of your tasks and look for Calendar."), on: (g) => g.calendar, done: (all) => own(all).some((i) => i.eventId || i.calAsked) },
      { id: "claude", step: "features", title: t("Ask Claude what to do first"), note: t("In the bar on Today. You see the text before it goes."), on: (g) => g.claude },
      { id: "board", step: "yours", title: t("Add a board, or change one"), note: t("Press a board, then Board at the top, to change it."), go: () => `<button type="button" class="act" data-board="">${t("Add board")}</button>` },
      { id: "sync", step: "yours", title: t("See your tasks on every device"), note: t("Free, in a private repo in your own GitHub account."), on: (g) => g.devices && mode === "device", done: () => mode !== "device", go: () => `<a class="act" href="#settings/sync">${t("Set up sync")}</a>` },
      ...(INSTALL.step === "yours" ? [INSTALL] : []),
      { id: "end", step: "yours", title: t("Remove this board when you're done"), note: t("Its tasks go with it. Yours stay."), go: () => `<button type="button" class="act" data-lesson="end">${t("Remove board")}</button>` },
    ];
    const byId = (id) => LIST.find((x) => "w-" + x.id === id);

    // The tasks for someone who got `got`: { <id>: doc }.
    const lessonsFor = (got) =>
      Object.fromEntries(LIST.filter((x) => !x.on || x.on(got)).map((x) => ["w-" + x.id, { tab: WELCOME, type: "task", source: "page", status: "active", step: x.step, n: LIST.indexOf(x), title: x.title, given: x.title, note: x.note, ...(x.more ? x.more() : {}) }]));

    // Ticks what was done since the last look, once: unticked by hand, it stays that way until the app opens again.
    const did = new Set();
    function tickDone() {
      const all = store.all();
      for (const x of LIST) {
        const id = "w-" + x.id;
        if (!x.done || !isLesson(all.items[id])) { did.delete(id); continue; }
        if (did.has(id) || !x.done(all)) continue;
        did.add(id);
        if (!all.ticks[id]) store.doc("ticks/" + id).set({ done: true, at: new Date().toISOString() });
      }
    }
    store.collection("items").onSnapshot(tickDone);
    store.doc("meta/prefs").onSnapshot(tickDone);
    sync.onState((s) => { mode = s.mode; tickDone(); });
    // Chromium offers its own install window, once per page load.
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; heard(); });
    window.addEventListener("appinstalled", () => { put = true; tickDone(); });

    // The board, in its parts. row(i) draws a task.
    const boardHtml = (open, row) =>
      Object.keys(PARTS).map((p) => {
        const its = open.filter((i) => i.step === p).sort((a, b) => a.n - b.n);
        return its.length ? `<section><h2>${esc(PARTS[p])}<small>${i18n.number(its.length)}</small></h2>${its.map(row).join("")}</section>` : "";
      }).join("");
    const lessonButton = (i) => {
      const x = isLesson(i) && byId(i.id), b = x && x.go ? x.go() : "";
      return b ? `<div class="lgo">${b}</div>` : "";
    };
    async function install() {
      const o = offer;
      offer = null;
      await o.prompt();
      heard();
    }
    return {
      make: lessonsFor, html: boardHtml, button: lessonButton, install,
      onChange: (f) => { heard = f; },
      // Something is still there to learn, so the hints wait.
      left: () => { const { items, ticks } = store.all(); return Object.keys(items).some((id) => isLesson(items[id]) && !ticks[id]); },
    };
  }

  const api = { WELCOME, isLesson, joining, createLessons };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; Object.assign(window.TaskCenter, api); }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
