// Task Center: starts the app. keel's files (src/keel/) load before it,
// then the app's own: merge.js, store.js, sync.js, tasks.js, settings.js, welcome.js.
(function () {
  const APP_VERSION = "0.7.0";
  const K = window.Keel, TC = window.TaskCenter;
  const { $ } = TC.dom;

  // Words go through t() in English; src/lang/<code>.js has each other
  // language (test/i18n.test.js checks they match). The language follows
  // the device until one is picked in Settings.
  const i18n = K.i18n.create({ key: "task-center.lang", langs: ["en", "he"], version: APP_VERSION });
  const t = i18n.t;

  // The theme follows the system's light or dark until one is picked.
  const theme = (() => {
    const KEY = "task-center.theme";
    const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const choice = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
    const show = () => { document.documentElement.dataset.theme = choice() || (dark && dark.matches ? "dark" : "light"); };
    show();
    if (dark && dark.addEventListener) dark.addEventListener("change", show);
    return {
      choice,
      set(v) {
        try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* private window: the system's */ }
        show();
      },
    };
  })();

  // The web copy works offline through sw.js. A bundled app (phone,
  // desktop) has its files on the device and no service worker. A new
  // release is stored and waits (sw.js) while this page runs the old one,
  // so the update bar offers a reload. The first worker of all replaces
  // nothing, so it says nothing. An app left open for days isn't loaded
  // again by itself: coming back to it looks for a release, once an hour.
  const CHECK_EVERY = 3600000;
  function watchVersion() {
    const sw = navigator.serviceWorker;
    let checked = Date.now(), reloading = false;
    const offer = (reload) => {
      $("updateText").textContent = t("A new version is ready.");
      $("updateBtn").textContent = t("Reload");
      $("updateBtn").onclick = reload;
      $("updateClose").onclick = () => { $("update").hidden = true; };
      $("update").hidden = false;
    };
    let had = !!sw.controller;
    sw.addEventListener("controllerchange", () => {
      if (reloading) location.reload();
      // Another tab asked for the new version: this one still runs the old.
      else if (had) offer(() => location.reload());
      had = true;
    });
    sw.register("sw.js").then((reg) => {
      const ready = () => {
        if (!reg.waiting || !reg.active) return;
        offer(() => {
          if (!reg.waiting) return location.reload();
          reloading = true;
          reg.waiting.postMessage("take over");
        });
      };
      const follow = (worker) => { if (worker) worker.addEventListener("statechange", ready); };
      reg.addEventListener("updatefound", () => follow(reg.installing));
      follow(reg.installing);
      ready();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" || Date.now() - checked < CHECK_EVERY) return;
        checked = Date.now();
        reg.update().catch(() => { /* offline: the next time */ });
      });
    }).catch((e) => K.errlog.note("sw", String(e)));
  }
  if ("serviceWorker" in navigator && location.protocol === "https:" && !K.platform.bundled) i18n.ready.then(watchVersion);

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
    Promise.all([K.platform.ready, i18n.ready]).then(([b]) => {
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

  // Motion: keel's moves, for the add form's sheet and the toast.
  const motion = K.motion.create();

  // The page itself, once its words are in.
  i18n.ready.then(() => {
    i18n.apply();
    const store = TC.createStore({ key: "task-center.data" });
    keepData(store);
    const sync = TC.createSync({ store });
    const tasks = TC.startTasks({ i18n, motion, store });
    TC.startSettings({ i18n, store, sync, theme, tasks, version: APP_VERSION });
    TC.startWelcome({ i18n, motion, store, sync });
    sync.now();
  });
})();
