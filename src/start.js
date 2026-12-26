// Runs in the head, before anything is painted: the theme and the language,
// on window.TaskCenter. A reload once showed a white page with no tasks
// until the last script had run. Now the first paint is the finished page:
// the theme is set here, the language's words hold the paint while they
// load, and index.html's <link rel="expect"> holds it until app.js has drawn.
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

  // The theme follows the system's light or dark until one is picked.
  const KEY = "task-center.theme";
  const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const choice = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const show = () => { document.documentElement.dataset.theme = choice() || (dark && dark.matches ? "dark" : "light"); };
  show();
  if (dark && dark.addEventListener) dark.addEventListener("change", show);
  TC.theme = {
    choice,
    set(v) {
      try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* private window: the system's */ }
      show();
    },
  };
})();
