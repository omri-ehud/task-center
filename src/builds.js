// Test builds and unreleased builds, on window.TaskCenter.startBuilds: the
// switch and the list in Settings, About. A test build is an open pull
// request of this repo labelled "test build"; the unreleased one is main's
// newest commit, when it has notes in changes/ that no release took yet.
//
// keel's releases.js and sw-preview.js open one: sw.js serves that commit's
// files in place of the release's. Either runs on a copy of the tasks made
// here, without the sync token, which testrun.js keeps it to. So nothing
// done in one reaches the real tasks or the private repo.
//
// Only this repo's own branches are listed, never a fork's: anyone can open
// a pull request from a fork, and its code would run at this address.
(function () {
  const LABEL = "test build", COPY = "testing:", INFO = "testing-build";
  const LEFT_OUT = ["task-center.sync", "task-center.base"];
  const KEEP = 60000; // ms an answer from GitHub is used again

  function startBuilds({ i18n, releases }) {
    const { t } = i18n;
    const { dom: { $, say }, copyShelf, dropShelf } = window.TaskCenter;
    // Inside a build: { kind, title, back() }, from testrun.js. Its localStorage is the copy.
    const inside = window.TaskCenterTest || null;
    const API = "https://api.github.com/repos/" + releases.repo() + "/";

    // What the last build left here goes, now that the release runs again.
    if (!inside) {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(COPY) || k === INFO) localStorage.removeItem(k);
      } catch (e) { /* private window: nothing was kept */ }
      dropShelf();
    }

    const answers = new Map();
    async function fromGitHub(path, type = "json") {
      const had = answers.get(path);
      if (had && Date.now() - had.at < KEEP) return had.got;
      let r;
      try { r = await fetch(API + path, { cache: "no-store", headers: { Accept: type === "json" ? "application/vnd.github+json" : "application/vnd.github.raw+json" } }); }
      catch (e) { throw Object.assign(new Error("offline"), { kind: "offline" }); }
      if (r.status === 404) return null;
      if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { kind: r.status === 403 || r.status === 429 ? "ratelimit" : "offline" });
      const got = type === "json" ? await r.json() : await r.text();
      answers.set(path, { at: Date.now(), got });
      return got;
    }
    const WHY = {
      offline: () => t("GitHub didn't answer. Check the connection and try again."),
      ratelimit: () => t("GitHub asked for a pause. Try again in a few minutes."),
      room: () => t("There's no room on this device for a copy of your tasks."),
      worker: () => t("This browser can't open builds yet. Reload the app and try again."),
    };
    const why = (e) => (WHY[e.kind] || WHY.offline)();

    // Whether the worker that would serve the build is one that keeps it to
    // the copy. An older one, still running after an update, wouldn't.
    const guards = () => new Promise((done) => {
      if (!releases.webReady) return done(false);
      const line = new MessageChannel();
      line.port1.onmessage = (e) => done(e.data === true);
      navigator.serviceWorker.controller.postMessage("guards builds?", [line.port2]);
      setTimeout(() => done(false), 2000);
    });
    async function openBuild(build) {
      if (!(await guards())) throw Object.assign(new Error("no worker"), { kind: "worker" });
      try {
        for (const k of Object.keys(localStorage)) {
          if (/^task-?center/.test(k) && !LEFT_OUT.includes(k)) localStorage.setItem(COPY + k, localStorage.getItem(k));
        }
        await copyShelf();
        localStorage.setItem(INFO, JSON.stringify({ ...build, repo: releases.repo() }));
      } catch (e) { throw Object.assign(e, { kind: "room" }); }
      if (!(await releases.open(build))) throw Object.assign(new Error("no cache"), { kind: "worker" });
    }

    // ---- Unreleased builds ----
    const unsent = async (at) => ((await fromGitHub("contents/changes?ref=" + at)) || []).filter((f) => f.name.endsWith(".md") && f.name !== "README.md");
    $("unrel").checked = !!inside && inside.kind === "unreleased";
    $("unrel").disabled = !!inside && inside.kind !== "unreleased";
    $("unrel").addEventListener("change", async () => {
      if (inside) return inside.back();
      $("unrel").disabled = true;
      say("unrelMsg", t("Looking…"));
      try {
        if (!(await unsent("main")).length) say("unrelMsg", t("Nothing is waiting: every merged change is already released."));
        else {
          const main = await fromGitHub("commits/main");
          await openBuild({ kind: "unreleased", sha: main.sha, title: "Unreleased", branch: "main" });
          return;
        }
      } catch (e) { say("unrelMsg", why(e), true); }
      $("unrel").checked = false;
      $("unrel").disabled = false;
    });

    // ---- Test builds ----
    const fits = (p) => p.head.repo && p.head.repo.full_name === p.base.repo.full_name && p.labels.some((l) => l.name === LABEL);
    async function drawBuilds() {
      const list = $("testList");
      if (inside) {
        list.replaceChildren();
        $("testAgain").hidden = true;
        say("testMsg", t("You're in a build now. Go back first to open another one."));
        return;
      }
      say("testMsg", t("Looking…"));
      try {
        const pulls = ((await fromGitHub("pulls?state=open&per_page=100")) || []).filter(fits);
        list.replaceChildren(...pulls.map((p) => {
          const li = document.createElement("li"), who = document.createElement("div"), name = document.createElement("b"), about = document.createElement("small"), go = document.createElement("button");
          name.textContent = p.title;
          name.dir = "auto";
          about.textContent = t("#{n}, changed {when}", { n: String(p.number), when: since(p.updated_at) });
          who.append(name, about);
          go.type = "button";
          go.className = "act go";
          go.dataset.build = p.number;
          go.textContent = t("Open");
          go.setAttribute("aria-label", t("Open {name}", { name: p.title }));
          go.addEventListener("click", async () => {
            go.disabled = true;
            try { await openBuild({ kind: "test", sha: p.head.sha, title: p.title, pr: p.number, branch: p.head.ref }); }
            catch (e) { say("testMsg", why(e), true); go.disabled = false; }
          });
          li.append(who, go);
          return li;
        }));
        say("testMsg", pulls.length ? "" : t("No test builds right now."));
      } catch (e) { say("testMsg", why(e), true); }
    }
    function since(at) {
      const min = Math.round((Date.now() - new Date(at)) / 60000);
      return min < 60 ? i18n.relative(-min, "minute") : min < 1440 ? i18n.relative(-Math.round(min / 60), "hour") : i18n.relative(-Math.round(min / 1440), "day");
    }
    $("testAgain").addEventListener("click", () => { answers.clear(); drawBuilds(); });
    const buildsOpened = () => { if (location.hash === "#settings/tests") drawBuilds(); };
    window.addEventListener("hashchange", buildsOpened);
    buildsOpened();

    // For the changelog, inside a build: the notes of what it has and no release does.
    return {
      notes: async () => {
        if (!inside) return [];
        try { return await Promise.all((await unsent(inside.sha)).map((f) => fetch("changes/" + f.name).then((r) => (r.ok ? r.text() : "")))); }
        catch (e) { return []; }
      },
    };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startBuilds = startBuilds;
})();
