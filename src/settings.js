// The Settings page: sync, the boards, looks and backups. app.js starts it.
// What is this device's own (theme, language, the connection) stays in
// localStorage; the boards and features are the person's, so they
// sync, in meta/prefs.
(function () {
  const TOKEN_PAGE = "https://github.com/settings/personal-access-tokens/new?name=Task+Center&description=Lets+Task+Center+keep+tasks+in+one+private+repo&expires_in=none&contents=write";
  const REPO_PAGE = "https://github.com/new?name=task-center-data&visibility=private&description=My+Task+Center+tasks";

  function startSettings({ i18n, motion, store, sync, theme, tasks, version }) {
    const { t } = i18n;
    const { readLink, scan, tidy } = window.TaskCenter;
    const { $, say, download } = window.TaskCenter.dom;

    // ---- Sync ----
    const line = (s) => ({
      device: () => t("Tasks are kept on this device only"),
      syncing: () => t("Syncing…"),
      synced: () => t("Synced across your devices"),
      offline: () => t("Offline, so changes are saved here and sync later"),
      auth: () => t("GitHub refused the token, so nothing syncs. Connect again in Settings."),
      ratelimit: () => t("GitHub asked for a pause. Syncing goes on in a few minutes."),
      missing: () => t("Sync stopped: many tasks are missing here. See Settings."),
      tooold: () => t("Your tasks were saved by a newer version. Reload the app to go on syncing."),
      error: () => t("Couldn't sync: {why}", { why: s.detail || "" }),
    })[s.mode]();
    const GOOD = ["synced", "syncing"];

    sync.onState((s) => {
      const text = line(s);
      for (const id of ["sync", "syncNow"]) {
        $(id).textContent = text;
        $(id).className = "sync " + (s.mode === "synced" ? "ok" : GOOD.includes(s.mode) ? "" : s.mode === "device" ? "" : "warn");
      }
      const on = s.mode !== "device";
      $("syncOff").hidden = on;
      $("syncOn").hidden = !on;
      $("syncMissing").hidden = s.mode !== "missing";
      if (s.mode === "missing") $("missText").textContent = t("{n} of {of} tasks that were synced are gone from this device. Remove them everywhere, or bring them back?", { n: s.count, of: s.of });
      if (on) {
        const { owner, repo } = sync.where;
        $("syncRepo").textContent = owner + "/" + repo;
        $("syncRepo").href = "https://github.com/" + owner + "/" + repo;
      } else $("share").hidden = true;
    });

    const WHY = {
      offline: () => t("GitHub didn't answer. Check the connection and try again."),
      auth: () => t("GitHub refused this token. Check that it's copied whole and has Contents set to read and write."),
      notfound: () => t("No such repo, or the token can't see it. Check the name and that the token was given this repo."),
      public: () => t("That repo is public, so anyone could read your tasks. Make it private first."),
      name: () => t("That isn't a repo name."),
      ratelimit: () => t("GitHub asked for a pause. Try again in a few minutes."),
    };
    let owner = "";

    // Setting sync up, a page at a time: "ask", then "scan" (another device
    // has it) or 1 to 3 (the first device). The form sits under "scan" and 3.
    // A phone may reload the app while its person is on GitHub, so the step
    // is kept on this device. The token never is, before Connect.
    const STEP = "task-center.setup";
    const ORDER = ["ask", "scan", "1", "2", "3"];
    let at = "ask";
    function drawStep(filled) {
      const n = Number(at) || 0;
      for (const el of $("setup").querySelectorAll("[data-page]")) el.hidden = el.dataset.page !== at;
      $("setupBars").hidden = !n;
      $("setupBars").setAttribute("aria-label", t("Step {n} of {of}", { n, of: 3 }));
      [...$("setupBars").children].forEach((bar, i) => bar.classList.toggle("on", i < n));
      $("ghForm").hidden = at !== "scan" && at !== "3";
      $("ghRepoBox").hidden = at !== "3";
      $("ghTokenName").textContent = at === "3" ? t("Token") : t("Link from the other device");
      // The phone and desktop builds don't ask for the camera.
      $("scanBox").hidden = filled || window.Keel.platform.bundled;
    }
    function turnTo(page, filled) {
      at = page;
      try {
        if (Number(at)) localStorage.setItem(STEP, at);
        else localStorage.removeItem(STEP);
      } catch (e) { /* private window: a reload starts over */ }
      if (at === "ask") {
        owner = $("ghToken").value = "";
        $("ghRepo").value = $("ghRepo").defaultValue;
      }
      say("ghMsg", "");
      say("scanMsg", "");
      drawStep(filled);
    }
    async function turn(page) {
      const dir = ORDER.indexOf(page) > ORDER.indexOf(at) ? 1 : -1;
      endScan();
      await motion.pageOut($("setup"), true, dir);
      turnTo(page);
      $("setup").querySelector(`[data-page="${page}"] h3`).focus({ preventScroll: true });
      if ($("syncOff").getBoundingClientRect().top < 0) $("syncOff").scrollIntoView();
      motion.pageIn($("setup"), true, dir);
    }
    try { at = ORDER.find((p) => p === localStorage.getItem(STEP)) || at; } catch (e) { /* starts at the question */ }
    drawStep();
    $("setup").addEventListener("click", (e) => {
      const b = e.target.closest("[data-setup]");
      if (b) turn(b.dataset.setup);
    });
    $("setupBack").addEventListener("click", () => turn(at === "3" ? "2" : "ask"));

    function fill(link) {
      owner = link.owner;
      $("ghToken").value = link.token;
      $("ghRepo").value = link.repo;
      say("ghMsg", t("This link connects to {repo}. Press Connect only if that's your own repo.", { repo: link.owner + "/" + link.repo }));
    }
    $("ghToken").addEventListener("input", () => {
      const link = readLink($("ghToken").value);
      if (link) fill(link);
      else owner = "";
    });
    // Scanning fills the form in, as a setup link does, and waits for Connect.
    const NOCAM = {
      refused: () => t("The camera is off for this app. Allow it in your browser's site settings, or use your phone's camera app."),
      none: () => t("No camera can be used here. Use your phone's camera app, or paste the link below."),
      busy: () => t("Another app is using the camera. Close it and try again."),
      error: () => t("The camera didn't start. Use your phone's camera app, or paste the link below."),
    };
    let stopScan = null;
    function endScan() {
      if (stopScan) stopScan();
      stopScan = null;
      $("scanView").hidden = true;
      $("scanGo").hidden = false;
    }
    $("scanGo").addEventListener("click", () => {
      say("scanMsg", "");
      $("scanGo").hidden = true;
      $("scanView").hidden = false;
      stopScan = scan({
        video: $("scanVideo"),
        onCode(text) {
          const link = readLink(text);
          if (!link) { say("scanMsg", t("That isn't a Task Center code. Scan the one under Add another device."), true); return false; }
          endScan();
          turnTo("scan", true);
          fill(link);
          $("ghGo").scrollIntoView({ block: "center" });
          $("ghGo").focus({ preventScroll: true });
          return true;
        },
        onFail(why) { endScan(); say("scanMsg", NOCAM[why](), true); },
      });
    });
    $("scanStop").addEventListener("click", endScan);
    window.addEventListener("hashchange", endScan);
    document.addEventListener("visibilitychange", () => { if (document.hidden) endScan(); });
    $("tokenPage").href = TOKEN_PAGE;
    $("repoPage").href = REPO_PAGE;
    $("ghForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const token = $("ghToken").value.trim();
      let repo = $("ghRepo").value.trim();
      if (repo.includes("/")) [owner, repo] = repo.replace(/^https:\/\/github\.com\//, "").split("/");
      if (!token || !repo) return say("ghMsg", t("Paste the token and the repo's name first."), true);
      $("ghGo").disabled = true;
      say("ghMsg", t("Connecting…"));
      try {
        await sync.connect({ token, repo, owner });
        turnTo("ask");
      } catch (err) {
        say("ghMsg", (WHY[err.kind] || (() => t("Couldn't connect: {why}", { why: err.detail || err.message })))(), true);
      }
      $("ghGo").disabled = false;
    });
    $("ghNow").addEventListener("click", () => sync.now());
    $("missRemove").addEventListener("click", () => sync.settleMissing(true));
    $("missKeep").addEventListener("click", () => sync.settleMissing(false));
    $("ghShare").addEventListener("click", () => {
      const on = $("share").hidden;
      $("share").hidden = !on;
      if (!on) return;
      const link = sync.link(location.href);
      $("shareLink").value = link;
      const code = window.Keel.qr.svg(link, { size: 220 });
      $("shareQr").innerHTML = code || "";
      say("shareMsg", code ? "" : t("This link is too long for a QR code. Copy it and open it on the other device."));
    });
    $("shareCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("shareLink").value); say("shareMsg", t("Copied")); }
      catch (e) { $("shareLink").select(); say("shareMsg", t("Copy the selected link")); }
    });

    // A button whose first press asks and whose second does it.
    function twice(id, ask, go) {
      const b = $(id), text = b.textContent;
      let timer = 0;
      const off = () => { clearTimeout(timer); delete b.dataset.sure; b.textContent = text; };
      b.addEventListener("click", () => {
        if (b.dataset.sure) { off(); go(); return; }
        b.dataset.sure = "1";
        b.textContent = ask;
        timer = setTimeout(off, 5000);
      });
    }
    twice("ghOff", t("Press again to disconnect"), () => sync.disconnect());

    // ---- Boards ----
    const savePrefs = (change) => store.doc("meta/prefs").set({ ...((store.all().meta || {}).prefs || {}), ...change });
    const drawBoards = () => { $("boardList").innerHTML = tasks.boardRows(); };
    store.collection("items").onSnapshot(drawBoards);
    store.doc("meta/prefs").onSnapshot(drawBoards);

    // ---- Features ----
    function drawFeatures() {
      const box = $("featurePrefs"), at = box.contains(document.activeElement) ? document.activeElement.dataset.feature : "";
      box.replaceChildren(...tasks.features().map((f) => {
        const row = document.createElement("label"), on = document.createElement("input"), name = document.createElement("b");
        row.className = "swl";
        on.className = "sw";
        on.type = "checkbox";
        on.checked = f.on;
        on.disabled = f.locked;
        on.dataset.feature = f.key;
        on.addEventListener("change", () => {
          const now = ((store.all().meta || {}).prefs || {}).features || {};
          savePrefs({ features: { ...now, [f.key]: on.checked } });
        });
        name.textContent = f.name;
        const words = document.createElement("span");
        words.append(name);
        if (f.note) {
          const note = document.createElement("small");
          note.textContent = f.note;
          words.append(note);
        }
        row.append(words, on);
        return row;
      }));
      if (at) box.querySelector(`[data-feature="${at}"]`).focus();
    }
    for (const id of ["prefs", "run"]) store.doc("meta/" + id).onSnapshot(drawFeatures);
    store.collection("items").onSnapshot(drawFeatures);

    // ---- Looks ----
    $("setLang").replaceChildren(new Option(t("Same as this device"), ""), ...i18n.list().map((l) => new Option(l.name, l.code)));
    $("setLang").value = i18n.choice;
    $("setLang").addEventListener("change", (e) => { if (i18n.set(e.target.value)) location.reload(); });
    const THEME_NAMES = {
      light: t("Light"), paper: t("Paper"), ocean: t("Ocean"), blossom: t("Blossom"), lavender: t("Lavender"), lemon: t("Lemon"), contrast: t("High contrast"),
      dark: t("Dark"), black: t("Black"), midnight: t("Midnight"), arcade: t("Arcade"), coffee: t("Coffee"),
    };
    for (const kind of ["light", "dark"])
      $(kind + "Themes").innerHTML = theme.THEMES[kind].map((n) =>
        `<button type="button" class="th" data-th="${n}"><span class="thp" aria-hidden="true"><span data-theme="${n}">${"<i></i>".repeat(6)}</span></span>${THEME_NAMES[n]}</button>`).join("");
    function drawThemes() {
      const auto = theme.auto();
      $("themeAuto").checked = auto;
      $("lightName").textContent = auto ? t("When this device is light") : t("Light themes");
      $("darkName").textContent = auto ? t("When this device is dark") : t("Dark themes");
      for (const b of $("themes").querySelectorAll("[data-th]")) {
        const n = b.dataset.th;
        b.setAttribute("aria-pressed", auto ? n === theme.picked("light") || n === theme.picked("dark") : n === theme.now());
      }
    }
    $("themeAuto").addEventListener("change", (e) => { theme.follow(e.target.checked); drawThemes(); });
    $("themes").addEventListener("click", (e) => {
      const b = e.target.closest("[data-th]");
      if (b) { theme.pick(b.dataset.th); drawThemes(); }
    });
    drawThemes();

    // ---- Backup ----
    $("saveCopy").addEventListener("click", () => {
      download("task-center-" + new Date().toLocaleDateString("en-CA") + ".json", "application/json",
        JSON.stringify({ app: "Task Center", format: 1, saved: new Date().toISOString(), tasks: store.all() }, null, 1));
    });
    // A copy adds to what's here, and what's here wins, so opening an old
    // copy never undoes newer work.
    $("openCopy").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const got = JSON.parse(await file.text());
        if (got.app !== "Task Center" || !got.tasks) throw new Error("not a copy");
        const from = tidy(got.tasks), was = store.all(), next = {};
        let added = 0;
        for (const c of Object.keys(from)) {
          next[c] = { ...from[c], ...(was[c] || {}) };
          added += c === "items" ? Object.keys(next[c]).length - Object.keys(was[c] || {}).length : 0;
        }
        store.replace(next);
        sync.now();
        say("copyMsg", i18n.tn(added, "Brought back {n} task.", "Brought back {n} tasks."));
      } catch (err) {
        say("copyMsg", t("That file isn't a Task Center copy, so nothing was changed."), true);
      }
    });

    $("version").textContent = t("Version {v}", { v: version });

    // A setup link: the token leaves the address bar first, and nothing
    // connects until the person has seen where to and pressed Connect.
    function openLink() {
      const link = readLink(location.hash);
      if (!link) return;
      history.replaceState(null, "", location.pathname + location.search + "#settings/sync");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      turnTo("scan", true);
      fill(link);
    }
    window.addEventListener("hashchange", openLink);
    openLink();
    // For the welcome page, whose person said they have it on another device.
    return { scanPage: () => turnTo("scan") };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startSettings = startSettings;
})();
