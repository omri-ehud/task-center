// Runs inside a test build or an unreleased build, before any of its own
// scripts. sw.js puts it in the page, always from the release, so it holds
// whatever the build's code does:
//
//   in the head  localStorage is a copy ("testing:" before each key), made by
//                builds.js. The sync token isn't in it and can't be added, and
//                nothing can be written to GitHub.
//   in the body  the bar on top: which build this is, a newer one of it, and
//                Go back.
//
// Its words are here and not in src/lang/, which is the build's.
(function () {
  const REPO = "https://api.github.com/repos/";

  if (!document.body) {
    const COPY = "testing:", INFO = "testing-build";
    const S = Storage.prototype, { getItem, setItem, removeItem } = S;
    const real = window.localStorage;
    const NEVER = ["task-center.sync", "task-center.base"];
    let info = {};
    try { info = JSON.parse(getItem.call(real, INFO)) || {}; } catch (e) { /* the bar says "Test build" */ }
    const key = (s, k) => (s === real ? COPY + k : k);
    S.getItem = function (k) { return getItem.call(this, key(this, k)); };
    S.removeItem = function (k) { removeItem.call(this, key(this, k)); };
    S.setItem = function (k, v) {
      if (this === real && NEVER.includes(String(k))) throw new Error("sync is off in a test build");
      setItem.call(this, key(this, k), v);
    };
    S.clear = function () { for (const k of Object.keys(this)) if (this !== real || k.startsWith(COPY)) removeItem.call(this, k); };
    // Another tab's change arrives under the copy's key. The real tasks' changes stay out.
    window.addEventListener("storage", (e) => {
      if (!e.isTrusted || e.storageArea !== real) return;
      e.stopImmediatePropagation();
      if (!e.key || !e.key.startsWith(COPY)) return;
      window.dispatchEvent(new StorageEvent("storage", { key: e.key.slice(COPY.length), oldValue: e.oldValue, newValue: e.newValue, storageArea: real }));
    }, true);
    const get = window.fetch;
    window.fetch = function (what, opts) {
      const method = String((opts && opts.method) || (what && what.method) || "GET").toUpperCase();
      const to = new URL((what && what.url) || String(what), location.href);
      if (to.hostname === "api.github.com" && !["GET", "HEAD"].includes(method)) return Promise.reject(new TypeError("a test build can't write to GitHub"));
      return get.apply(this, arguments);
    };
    window.TaskCenterTest = {
      ...info,
      back: () => location.replace("./?release"),
      moveTo: (sha) => setItem.call(real, INFO, JSON.stringify({ ...info, sha })),
    };
    return;
  }

  const HE = {
    "Test build": "גרסת בדיקה", "Unreleased build": "גרסה שעוד לא יצאה",
    "A copy of your tasks, not synced": "עותק של המשימות שלך, בלי סנכרון",
    "This build is finished. Go back to the app.": "הגרסה הזאת הסתיימה. אפשר לחזור לאפליקציה.",
    "There's a newer one": "יש גרסה חדשה יותר", "Update": "עדכון", "Go back": "חזרה",
  };
  const word = (s) => (document.documentElement.lang === "he" && HE[s]) || s;
  const now = window.TaskCenterTest;
  const bar = document.createElement("div"), who = document.createElement("div"), name = document.createElement("b"), line = document.createElement("span");
  const barButton = (id, text, go) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = id;
    b.textContent = text;
    b.addEventListener("click", go);
    return b;
  };
  bar.className = "testrun";
  name.textContent = now.kind === "unreleased" ? word("Unreleased build") : now.title || word("Test build");
  name.dir = "auto";
  line.textContent = word("A copy of your tasks, not synced");
  line.setAttribute("role", "status");
  who.append(name, line);
  bar.append(who, barButton("testBack", word("Go back"), now.back));
  // Beside the body, not in it: the app makes everything in the body out of reach while a window is open.
  document.documentElement.insertBefore(bar, document.body);

  // Whether it moved on: a newer commit is offered, and one that was merged,
  // closed or released says so. Offline, or with GitHub busy, it says nothing.
  const askRepo = async (path) => {
    const r = await fetch(REPO + now.repo + "/" + path, { cache: "no-store", headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  };
  async function catchUp() {
    let sha = "", over = false;
    if (now.kind === "unreleased") {
      over = !(await askRepo("contents/changes?ref=main")).some((f) => f.name.endsWith(".md") && f.name !== "README.md");
      if (!over) sha = (await askRepo("commits/main")).sha;
    } else {
      const p = await askRepo("pulls/" + now.pr);
      over = p.state !== "open";
      sha = p.head.sha;
    }
    if (over) line.textContent = word("This build is finished. Go back to the app.");
    else if (sha !== now.sha) {
      line.textContent = word("There's a newer one");
      bar.insertBefore(barButton("testNewer", word("Update"), () => newer(sha)), bar.lastChild);
    }
  }
  // The copy stays, so what was being tried goes on in the newer build.
  async function newer(sha) {
    const files = await caches.open("taskcenter-preview"), at = await files.match("./preview.json");
    await files.put("./preview.json", new Response(JSON.stringify({ ...(await at.json()), sha }), { headers: { "Content-Type": "application/json" } }));
    await caches.delete("taskcenter-preview-" + now.sha);
    now.moveTo(sha);
    location.reload();
  }
  if (now.repo && now.sha) catchUp().catch(() => {});
})();
