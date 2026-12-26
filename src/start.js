// Runs in the head, before anything is painted: the theme and the language,
// on window.TaskCenter. A reload once showed a white page with no tasks
// until the last script had run. Now the first paint is the finished page:
// the theme is set here, the language's words hold the paint while they
// load, and `blocking="render"` on app.js holds it until app.js has drawn.
// A browser without these holds (Firefox) shows the empty page for that
// moment, in the right colours and direction.
(function () {
  const TC = (window.TaskCenter = window.TaskCenter || {});

  // Words go through t() in English; src/lang/<code>.js has each other
  // language (test/i18n.test.js checks they match). The language follows
  // the device until one is picked in Settings. Its words are loaded here
  // and not by keel, which can't hold the paint for them.
  const i18n = window.Keel.i18n.create({ key: "task-center.lang", langs: ["en", "he"], load: false });
  TC.i18n = i18n;
  TC.wordsReady = i18n.lang === "en" ? Promise.resolve() : new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "src/lang/" + i18n.lang + ".js" + new URL(document.currentScript.src).search;
    s.setAttribute("blocking", "render");
    s.onload = resolve;
    s.onerror = () => {
      window.Keel.errlog.note("i18n", "no table for " + i18n.lang);
      resolve();
    };
    document.head.append(s);
  });

  // Two themes are kept, one for when the system is light and one for when
  // it's dark, and the page follows the system between them. With that off,
  // KEY holds the one theme that's always on. Settings shows them in this
  // order. Their colours are in styles.css, which has loaded by now.
  const THEMES = {
    light: ["light", "paper", "ocean", "blossom", "lavender", "lemon", "contrast"],
    dark: ["dark", "black", "midnight", "arcade", "coffee"],
  };
  const KEY = "task-center.theme";
  const system = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const halfOf = (name) => Object.keys(THEMES).find((k) => THEMES[k].includes(name));
  const kept = {}; // still picks a theme in a private window, until it closes
  const recall = (key) => {
    try { return localStorage.getItem(key) || ""; } catch (e) { return kept[key] || ""; }
  };
  const stash = (key, v) => {
    kept[key] = v;
    try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch (e) { /* kept has it */ }
  };
  // A name this version doesn't have counts as none.
  const always = () => (halfOf(recall(KEY)) ? recall(KEY) : "");
  const picked = (kind) => (halfOf(recall(KEY + "." + kind)) === kind ? recall(KEY + "." + kind) : kind);
  const current = () => always() || picked(system && system.matches ? "dark" : "light");
  function show() {
    const root = document.documentElement;
    root.dataset.theme = current();
    // The bar above an installed app has the colour of the page's head.
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = getComputedStyle(root).getPropertyValue("--head").trim();
  }
  show();
  if (system && system.addEventListener) system.addEventListener("change", show);
  TC.theme = {
    THEMES,
    now: current,
    picked,
    auto: () => !always(),
    follow(on) {
      stash(KEY, on ? "" : current());
      show();
    },
    pick(name) {
      stash(KEY + "." + halfOf(name), name);
      if (always()) stash(KEY, name);
      show();
    },
  };
})();
