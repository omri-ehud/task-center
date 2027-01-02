// Task Center: starts the app. start.js has set the theme and language in
// the head; keel's files (src/keel/) load before this,
// then the app's own: merge.js, store.js, sync.js, tasks.js, settings.js, welcome.js.
(function () {
  const APP_VERSION = "0.52.1";
  const K = window.Keel, TC = window.TaskCenter;
  const { $ } = TC.dom;

  const { i18n, theme, wordsReady } = TC;
  const t = i18n.t;

  // The web copy works offline through sw.js. A bundled app (phone,
  // desktop) has its files on the device and no service worker. A new
  // release is stored and waits (sw.js) while this page runs the old one,
  // so the update bar offers a reload. The first worker of all replaces
  // nothing, so it says nothing. The browser itself looks for a release only
  // when the page loads, so an open app asks every few minutes while it's on
  // screen, and on coming back to it.
  //
  // Opening the app right after a release starts the old files and gets the
  // new ones a moment later. If nothing was touched by then, the page loads
  // again by itself. A link that connects sync, opens the add form or shares a board has
  // been used up by then, so those pages get the bar.
  const CHECK_EVERY = 300000, CHECK_AGAIN = 60000, JUST_OPENED = 15000, TAKES_OVER = 2000;
  const opened = Date.now(), plainStart = !/^#(add|connect|join)/.test(location.hash);
  let touched = false;
  for (const type of ["pointerdown", "keydown", "input", "wheel"]) {
    window.addEventListener(type, () => { touched = true; }, { capture: true, once: true, passive: true });
  }
  function watchVersion() {
    const sw = navigator.serviceWorker;
    let had = !!sw.controller, checked = Date.now(), pressed = false, leaving = false;
    const offer = (load) => {
      $("updateText").textContent = t("A new version is ready.");
      $("updateBtn").textContent = t("Reload");
      $("updateBtn").onclick = load;
      $("updateClose").onclick = () => { $("update").hidden = true; };
      $("update").hidden = false;
    };
    const justOpened = () => plainStart && !touched && Date.now() - opened < JUST_OPENED;
    const reload = () => { leaving = true; location.reload(); };
    const loaded = new Promise((done) => { if (document.readyState === "complete") done(); else window.addEventListener("load", done, { once: true }); });
    sw.addEventListener("controllerchange", () => {
      if (pressed || (had && justOpened())) reload();
      // Another tab brought the new version, or something was typed while it came.
      else if (had) offer(reload);
      had = true;
    });
    sw.register("sw.js").then((reg) => {
      const takeOver = (late) => {
        if (!reg.waiting) { reload(); return; }
        reg.waiting.postMessage("take over");
        setTimeout(() => { if (reg.waiting) late(); }, TAKES_OVER);
      };
      // The browser can put a takeover off while the old version still serves
      // this page's files, so it's asked for once they're all in. If it
      // doesn't come, the bar stays or shows, and Reload loads the page again.
      const byHand = () => offer(() => { pressed = true; takeOver(reload); });
      const ready = async () => {
        if (!reg.waiting || !reg.active) return;
        await loaded;
        // While this page waits to load again, a still newer version is the next
        // page's to bring: taking over now would leave this one waiting for good.
        if (justOpened() && !leaving) takeOver(byHand);
        else byHand();
      };
      const follow = (worker) => { if (worker) worker.addEventListener("statechange", ready); };
      reg.addEventListener("updatefound", () => follow(reg.installing));
      follow(reg.installing);
      ready();
      const seek = (since) => {
        if (document.visibilityState !== "visible" || Date.now() - checked < since) return;
        checked = Date.now();
        reg.update().catch(() => { /* offline: the next time */ });
      };
      document.addEventListener("visibilitychange", () => seek(CHECK_AGAIN));
      window.addEventListener("focus", () => seek(CHECK_AGAIN));
      setInterval(() => seek(CHECK_EVERY), CHECK_AGAIN);
    }).catch((e) => K.errlog.note("sw", String(e)));
  }
  if ("serviceWorker" in navigator && location.protocol === "https:" && !K.platform.bundled) wordsReady.then(watchVersion);

  // A newer release on GitHub, for the apps; the web copy updates itself.
  // Its name is the one on the release's assets (TaskCenter.apk) and in
  // the test build cache sw.js serves from. On the channel "unreleased"
  // (releases.setChannel(), kept on this device) the newest build of main
  // is offered too, from the site's unreleased/ (tools/unreleased.js).
  // keel's update.js puts it on the bar: on Android, Update downloads the
  // APK and opens the installer; elsewhere the browser has it. A closed
  // bar stays closed until a newer one.
  const releases = K.releases.create({ name: "TaskCenter", repo: () => (K.platform.build && K.platform.build.repo) || null });
  const updater = K.update.create({ name: "TaskCenter" });
  if (K.platform.bundled) {
    Promise.all([K.platform.ready, wordsReady]).then(([b]) => {
      updater.clearOld({ version: APP_VERSION, sha: b && b.sha });
      const kind = K.platform.desktopOs === "windows" ? "windows" : K.platform.os === "android" ? "android" : null;
      return releases.check({ version: APP_VERSION, sha: b && b.sha, at: b && b.builtAt }, kind);
    }).then((u) => {
      if (u) updater.offer(u, { bar: $("update"), text: $("updateText"), btn: $("updateBtn"), close: $("updateClose") }, t);
    }).catch(() => { /* offline: ask again next launch */ });
  }

  // Browsers may clear a site's storage when space runs short or the site
  // goes unused, unless it asked them not to. Chrome and Safari decide by
  // themselves; Firefox asks the person, so it waits for the first change
  // made here. A refusal is asked again next launch, as browsers grant it to
  // sites that get used.
  function keepData(store) {
    const s = navigator.storage;
    if (!s || !s.persist || K.platform.bundled) return;
    let asked = false;
    store.onEdit(async () => {
      if (asked) return;
      asked = true;
      try { if (!(await s.persisted())) await s.persist(); } catch (e) { K.errlog.note("storage", String(e)); }
    });
  }

  // Motion: keel's moves on its own springs, a little livelier than its own on a computer.
  const motion = K.motion.create({ desktop: { sheet: [480, 37], control: [700, 45] } });
  motion.press("button, .act, .tbtn, .choice, select, .row input", { px: 5, most: 0.2 });
  // A mouse has no finger to swipe with, so its wheel and a drag move the rows that scroll sideways.
  K.place.sideRows(".tabs, #quickTpls");

  // A reload leaves this page on screen until the new one is drawn, so it
  // says so. Shown with no animation: on a fast reload there's time for one
  // frame at most. It goes again if the page is still here after all: the
  // reload was stopped, or Back brought the page out of the browser's cache.
  const LOADING_FOR = 15000;
  const loading = (on) => { $("loading").hidden = !on; };
  window.addEventListener("beforeunload", () => {
    loading(true);
    setTimeout(() => loading(false), LOADING_FOR);
  });
  window.addEventListener("pageshow", () => loading(false));

  // The page itself, once its words are in.
  wordsReady.then(() => {
    i18n.apply();
    const store = TC.createStore({ key: "task-center.data" });
    keepData(store);
    const sync = TC.createSync({ store, joining: TC.joining });
    const sure = TC.dom.createSure(motion);
    TC.startMenus({ motion, place: K.place });
    const groups = TC.createGroups({ store, sync });
    const banks = TC.createBanks({ sync }), shared = TC.createSharedBanks({ groups, banks }), cards = TC.createCards({ i18n, groups, shared });
    const moves = TC.createMoves({ motion });
    const tasks = TC.startTasks({ i18n, motion, banks, cards, moves, groups, lessons: TC.createLessons({ i18n, store, sync, esc: TC.dom.esc }), expect: sync.expect });
    const { shareBank } = TC.startSharing({ i18n, motion, groups, banks, shared, sync, tasks, cards, sure });
    TC.startPractice({ i18n, motion, moves, place: K.place, store, sync, banks, groups, shared, faces: cards, shareBank, tasks, sure });
    const settings = TC.startSettings({ i18n, motion, store, sync, theme, tasks, version: APP_VERSION });
    TC.startTransfer({ i18n, store, sync, tasks, sure });
    TC.startHistory({ i18n, store, sync, tasks, sure });
    const activity = TC.createActivity({ store, sync, version: APP_VERSION });
    TC.startReport({ i18n, store, sync, activity, version: APP_VERSION });
    TC.startFeatures({ i18n, motion, store, tasks });
    TC.startSetMenu({ i18n, motion, store, sync, tasks, version: APP_VERSION });
    TC.startWelcome({ i18n, motion, store, sync, settings, theme, tasks, sure });
    const builds = K.platform.bundled ? null : TC.startBuilds({ i18n, releases });
    TC.startNews({ i18n, motion, store, sync, tasks, banks, builds, locale: tasks.locale, version: APP_VERSION });
    TC.startHints({ i18n, motion, store, sync, tasks });
    sync.now();
  });
})();
