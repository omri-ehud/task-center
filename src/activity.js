// What the app did lately, for a problem report, on
// window.TaskCenter.createActivity: opened, went offline, synced, changed a
// task. Kept on this device for three days, 300 lines at most, never synced.
// A line says which kind of thing changed and which fields, never what a
// task is called or holds, and never an address or the token.
//
//   const log = createActivity({ store, sync, version })   starts writing
//   log.asText()             the lines for a report, newest first
//   withActivity(text, log)  a report with these lines at its end, or
//                            without any when `log` is ""
//   splitLog(text)           the report's two parts, { rest, log }
//   asComment(log)           the log as a comment for a GitHub issue
//   holdsLog(text)           whether an issue or a comment has a log in it
(function () {
  const KEY = "task-center.activity", KEEP = 300, DAYS = 3;
  const HEAD = "Activity, newest first (UTC):";
  const MARK = "<!-- task-center-log -->";
  const LINE = /^\d\d-\d\d \d\d:\d\d /;
  const PAGES = ["settings", "history", "report", "exam"];

  // en-only: whoever fixes the app reads it, whatever language it runs in
  const ONE = { items: "a task", awaiting: "a waiting item", skipped: "a skipped item", past: "a past exam", exams: "an exam", meta: "the settings", practice: "exam practice" };

  function changeOf({ c, was, now }) {
    if (c === "ticks") return now && now.done !== false ? "ticked a task" : "unticked a task";
    const what = ONE[c] || "something";
    if (!was) return "added " + what;
    if (!now) return "removed " + what;
    const fields = [...new Set([...Object.keys(was), ...Object.keys(now)])]
      .filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]) && /^[A-Za-z]{1,20}$/.test(k));
    return "changed " + what + (fields.length ? ": " + fields.join(", ") : "");
  }

  function createActivity({ store, sync, version, storage = window.localStorage }) {
    const { same } = window.TaskCenter.merge;
    function recent() {
      try {
        const v = JSON.parse(storage.getItem(KEY) || "[]"), from = Date.now() - DAYS * 86400000;
        return Array.isArray(v) ? v.filter((x) => x && x.at >= from && typeof x.what === "string") : [];
      } catch (e) { return []; }
    }
    function jot(what) {
      const all = recent(), last = all[all.length - 1];
      // The same thing over and over is one line with a count.
      if (last && last.what === what) { last.n = (last.n || 1) + 1; last.at = Date.now(); }
      else all.push({ at: Date.now(), what });
      try { storage.setItem(KEY, JSON.stringify(all.slice(-KEEP))); } catch (e) { /* storage full or blocked: not kept */ }
    }

    jot("opened the app, " + version);
    store.onEdit((change) => { if (!same(change.was, change.now)) jot(changeOf(change)); });
    // A sync every minute that moved nothing isn't news, unless the last one failed.
    let mode = "";
    sync.onState((s) => {
      if (s.mode === "syncing") return;
      const code = /^GitHub \d{3}\b/.exec(s.detail || "");
      if (s.mode === "synced") {
        if (mode !== "synced" || s.sent || s.got) jot("synced: sent " + (s.sent || 0) + ", got " + (s.got || 0));
      } else if (s.mode !== mode) jot(s.mode === "device" ? "sync isn't connected" : "sync stopped: " + s.mode + (code ? ", " + code[0] : ""));
      mode = s.mode;
    });
    if (window.addEventListener) {
      window.addEventListener("offline", () => jot("went offline"));
      window.addEventListener("online", () => jot("went back online"));
      window.addEventListener("hashchange", () => {
        const page = location.hash.slice(1).split("/")[0];
        if (!page || PAGES.includes(page)) jot("opened " + (page ? "the page " + page : "the lists"));
      });
    }

    const stamp = (at) => new Date(at).toISOString().replace("T", " ").slice(5, 16);
    return { asText: () => recent().reverse().map((x) => stamp(x.at) + " " + x.what + (x.n > 1 ? " ×" + x.n : "")).join("\n") };
  }

  // A report without its log, and the log on its own ("" when there's none).
  // Only the log's own lines count: what the person typed around them stays.
  function splitLog(text) {
    const lines = text.split("\n"), at = lines.indexOf(HEAD);
    if (at < 0) return { rest: text, log: "" };
    let end = at + 1;
    while (end < lines.length && (!lines[end] || LINE.test(lines[end]))) end++;
    const log = lines.splice(at, end - at).join("\n").trimEnd();
    return { rest: lines.join("\n").replace(/\n+$/, ""), log };
  }
  function withActivity(text, log) {
    const { rest } = splitLog(text);
    return log ? rest.replace(/\n+$/, "") + "\n\n" + HEAD + "\n\n" + log : rest;
  }
  // The comment that holds a log on GitHub. tools/delete-logs.js finds it
  // again by MARK, which GitHub doesn't show, or by the log's first line.
  const asComment = (log) => MARK + "\n```\n" + log + "\n```";
  const holdsLog = (text) => text.includes(MARK) || text.split(/\r?\n/).some((l) => l.replace(/^[>\s]+/, "").trim() === HEAD);

  if (typeof window !== "undefined") {
    window.TaskCenter = window.TaskCenter || {};
    Object.assign(window.TaskCenter, { createActivity, withActivity, splitLog, asComment, holdsLog });
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { createActivity, withActivity, splitLog, asComment, holdsLog };
})();
