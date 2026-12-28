// Keeps this device's tasks and the person's private GitHub repo the
// same, on window.TaskCenter.createSync. The transport is keel's
// github.js; what goes in the repo is here:
//
//   task-center.json      { "format": 1 }, so an older app never writes over newer data
//   tasks/<collection>.json   { "<id>": doc }, one file per collection
//
// A sync reads what changed since the last one, merges it with what
// changed here (merge.js, against `base`, what both last agreed on), and
// writes the result as one commit on the exact head it read. If another
// device wrote in between, GitHub refuses the commit and the sync starts
// over from the new head, so nothing is written over.
//
//   sync.onState(f)     f({ mode, at, ... }): "device" (not connected), "syncing",
//                       "synced", "offline", "auth", "ratelimit", "missing",
//                       "tooold", "error". "synced" comes with how many docs
//                       were { sent, got }
//   sync.now()          a sync as soon as the running one is done
//   sync.connect({ token, repo, owner })   checks the repo first; throws { kind }
//   sync.disconnect()   forgets the token; the tasks stay on this device
//   sync.versions({ from, until, count })  commits that changed tasks, newest
//                       first: [{ sha, at }], from commit `from`, or up to a time
//   sync.tasksAt(shas)  what each of them held: [{ items, ticks }]
//   sync.expect(paths)  the person asked for these to go ("items/a1"), so sync
//                       doesn't stop to ask about them
//   sync.link(address)  a link that connects another device
//   sync.head           the commit the tasks were last read from
//   sync.repo           the repo's other files, for the question banks: tree(head),
//                       blob(sha), keepBlob(bytes), commit(files, message, head).
//                       And its other branches: branches(), startBranch(name, files,
//                       message), dropBranch(name), and size() of the repo in bytes
//   sync.api(method, path, { body, etag })  GitHub outside the repo, for group
//                       boards: { data, etag }, null for a 404, or { same: true }
//                       when what `etag` names hasn't changed
(function () {
  const FORMAT = 1, MARK = "task-center.json", DIR = "tasks/";
  const EDIT_WAIT = 2000, POLL = 60000, LIMIT_WAIT = 300000;

  const bytes = (s) => new TextEncoder().encode(s);
  const unb64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
  const fail = (kind, message) => Object.assign(new Error(message), { kind });
  const NAME = /^[A-Za-z0-9._-]{1,100}$/;

  // Ids in order, one field a line, so a commit's diff shows what changed.
  function fileText(docs) {
    const out = {};
    for (const id of Object.keys(docs).sort()) out[id] = docs[id];
    return JSON.stringify(out, null, 1) + "\n";
  }
  // How many docs differ between two sets of collections.
  const differ = (a, b, same) => [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce((n, c) => {
    const x = a[c] || {}, y = b[c] || {};
    return n + [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((id) => !same(x[id], y[id])).length;
  }, 0);
  const ids = (all) => Object.keys(all).filter((c) => c !== "ticks" && c !== "practice").flatMap((c) => Object.keys(all[c]).map((id) => c + "/" + id));

  // The connection in a setup link (or a whole link pasted in), or null.
  function readLink(text) {
    const m = /#connect=(?:(\w+)\.([\w.-]+)\/([\w.-]+)|([\w-]+))/.exec(text || "");
    if (!m) return null;
    if (m[1]) return NAME.test(m[2]) && NAME.test(m[3]) ? { token: m[1], owner: m[2], repo: m[3] } : null;
    // 0.1.0's links, which were too long for a QR code.
    try {
      const { t: token, o: owner, r: repo } = JSON.parse(unb64url(m[4]));
      return typeof token === "string" && token && NAME.test(owner) && NAME.test(repo) ? { token, owner, repo } : null;
    } catch (e) { return null; }
  }

  function createSync({ store, storage = window.localStorage, github = window.Keel.github, guard = window.Keel.syncguard, merge = window.TaskCenter.merge, tidy = window.TaskCenter.tidy, joining }) {
    const CFG = "task-center.sync", BASE = "task-center.base";
    const read = (k) => { try { return JSON.parse(storage.getItem(k) || "null"); } catch (e) { return null; } };
    let cfg = read(CFG);
    // { head, seen, shas, docs }: the commit both sides last agreed on, the
    // ones before it, each file's sha and what they held.
    let base = read(BASE) || fresh();
    // A collection this version is the first to know: the version before noted its file's sha and dropped what it held, so
    // the file is read again. Taking it for empty would write over what another device put there.
    let unread = false;
    for (const c of Object.keys(tidy({}))) if (base.shas[DIR + c + ".json"] && !base.docs[c]) { delete base.shas[DIR + c + ".json"]; unread = true; }
    let state = { mode: cfg ? "syncing" : "device", at: null };
    let running = null, again = false, timer = 0, heldUntil = 0;
    let expected = new Set(), lost = []; // what the person asked to remove, and what the last stop was about
    const subs = [];
    const gh = github.client(() => cfg);

    function fresh() { return { head: null, seen: [], shas: {}, docs: {} }; }
    function setState(mode, more) {
      state = { mode, at: mode === "synced" ? new Date() : state.at, ...more };
      for (const f of subs) f(state);
    }
    function keepBase(next) {
      base = next;
      storage.setItem(BASE, JSON.stringify(base));
    }

    // The branch's head, or null for a repo with nothing in it.
    async function headNow() {
      try {
        const r = await gh.json("GET", "git/ref/heads/" + encodeURIComponent(cfg.branch));
        return r && r.object.sha;
      } catch (e) {
        if (e.status === 409) return null;
        throw e;
      }
    }

    // What the repo holds at `head`; files that didn't change since the last
    // sync aren't fetched again.
    async function remote(head) {
      const tree = await repo.tree(head);
      const at = Object.fromEntries(tree.filter((f) => f.type === "blob").map((f) => [f.path, f.sha]));
      const text = async (sha) => github.b64decode(await gh.blob(sha));
      if (at[MARK] && at[MARK] !== base.shas[MARK]) guard.guardFormat(JSON.parse(await text(at[MARK])).format, FORMAT, "Task Center");
      const docs = {}, shas = { [MARK]: at[MARK] };
      for (const path of Object.keys(at)) {
        const m = /^tasks\/([a-z]+)\.json$/.exec(path);
        if (!m) continue;
        shas[path] = at[path];
        docs[m[1]] = at[path] === base.shas[path] ? base.docs[m[1]] : JSON.parse((await text(at[path])) || "{}");
      }
      return { docs: tidy(docs), shas };
    }

    async function once() {
      for (let n = 1; ; n++) {
        let head = await headNow();
        if (!head) {
          // The first commit of an empty repo has to be a file on its own.
          await gh.putFile(MARK, { text: JSON.stringify({ format: FORMAT }) + "\n", message: "Start Task Center's data" });
          head = await headNow();
          if (!head) throw fail("error", "the repo has no commits yet");
        }
        // GitHub can answer with a commit from just before our last write.
        // Taking it for news would undo that write here.
        if (base.seen.includes(head)) head = base.head;
        const there = head === base.head && !unread ? { docs: tidy(base.docs), shas: base.shas } : await remote(head);
        // A repo with tasks in it already: what a new, empty app starts with stays behind (lessons.js), and the settings
        // agreed on are the repo's.
        const fresh = !base.head && joining && Object.keys(there.docs.items).length ? joining(store.all(), there.docs) : null;
        if (fresh) {
          store.replace(fresh);
          base.docs = { ...base.docs, meta: { ...base.docs.meta, prefs: there.docs.meta.prefs } };
          if (!there.docs.meta.prefs) delete base.docs.meta.prefs;
        }
        const mine = store.all();
        guard.guardMissing({ base: ids(base.docs).filter((p) => !expected.has(p)), here: ids(mine), there: ids(there.docs) });
        const merged = merge.all(base.docs, mine, there.docs);
        const files = Object.keys(merged).filter((c) => !merge.same(merged[c], there.docs[c] || {}))
          .map((c) => ({ path: DIR + c + ".json", text: fileText(merged[c]) }));
        const shas = { ...there.shas }, seen = base.head && base.head !== head ? [...base.seen, base.head] : base.seen;
        let next = { head, seen, shas, docs: merged };
        if (files.length) {
          if (!shas[MARK]) files.push({ path: MARK, text: JSON.stringify({ format: FORMAT }) + "\n" });
          let commit;
          try {
            commit = await gh.commitFiles(files, "Update tasks", { parent: head });
          } catch (e) {
            if (e.moved && n < 5) continue;
            throw e;
          }
          for (const f of files) shas[f.path] = await github.blobSha(f.text);
          next = { head: commit, seen: [...seen, head], shas, docs: merged };
        }
        next.seen = next.seen.slice(-20);
        // What was changed here while the sync ran goes on top.
        store.replace(merge.all(mine, store.all(), merged));
        keepBase(next);
        unread = false;
        // Only what was removed while it ran is still to go.
        const here = new Set(ids(store.all()));
        expected = new Set(ids(merged).filter((p) => expected.has(p) && !here.has(p)));
        return { sent: differ(merged, there.docs, merge.same), got: differ(merged, mine, merge.same) };
      }
    }

    async function run() {
      if (!cfg) return;
      if (running) { again = true; return running; }
      if (Date.now() < heldUntil) return;
      clearTimeout(timer);
      running = (async () => {
        const as = cfg;
        const moved = { sent: 0, got: 0 };
        try {
          do {
            again = false;
            const { sent, got } = await once();
            moved.sent += sent;
            moved.got += got;
          } while (again && cfg === as);
          if (cfg === as) setState("synced", moved);
        } catch (e) {
          if (cfg !== as) return;
          if (e.kind === "ratelimit") heldUntil = Date.now() + LIMIT_WAIT;
          const known = ["offline", "auth", "ratelimit", "missing", "tooold"].includes(e.kind);
          if (e.kind === "missing") lost = e.ids;
          setState(known ? e.kind : "error", { count: e.ids && e.ids.length, of: e.of, detail: e.detail || e.message });
          if (!known && window.Keel.errlog) window.Keel.errlog.note("sync", String(e.message));
        } finally { running = null; }
      })();
      return running;
    }
    function soon() {
      if (!cfg) return;
      if (state.mode !== "missing") setState("syncing");
      if (running) again = true;
      clearTimeout(timer);
      timer = setTimeout(run, EDIT_WAIT);
    }

    // Checks that the repo is there and private before anything is kept or sent.
    async function connect({ token, repo, owner }) {
      const try_ = github.client({ token, owner, repo, branch: "" });
      if (!owner) owner = await try_.me();
      if (!NAME.test(owner) || !NAME.test(repo)) throw fail("name", "not a repo name");
      const info = await try_.repoInfo(owner, repo);
      if (!info) throw fail("notfound", "no such repo, or the token can't see it");
      if (!info.private) throw fail("public", "the repo is public");
      const next = { token, owner, repo, branch: info.default_branch || "main" };
      if (running) await running;
      if (!cfg || cfg.owner !== owner || cfg.repo !== repo) keepBase(fresh());
      storage.setItem(CFG, JSON.stringify(next));
      cfg = next;
      heldUntil = 0;
      setState("syncing");
      await run();
    }
    function disconnect() {
      cfg = null;
      clearTimeout(timer);
      storage.removeItem(CFG);
      storage.removeItem(BASE);
      base = fresh();
      setState("device");
    }

    function expect(paths) { for (const p of paths) expected.add(p); }

    // The answer to "missing": the tasks gone from this device go
    // everywhere, or come back here.
    function settleMissing(remove) {
      if (remove) expect(lost);
      else {
        const all = structuredClone(store.all());
        for (const path of guard.missing({ base: ids(base.docs), here: ids(all) })) {
          const at = path.indexOf("/"), c = path.slice(0, at), id = path.slice(at + 1);
          (all[c] = all[c] || {})[id] = base.docs[c][id];
        }
        store.replace(all);
      }
      return run();
    }

    // ---- Earlier versions ----
    const files = new Map(); // a file's sha: what it holds, which never changes
    async function versions({ from, until, count }) {
      const list = await gh.json("GET", "commits?path=tasks&per_page=" + count + "&sha=" + encodeURIComponent(from || cfg.branch) + (until ? "&until=" + encodeURIComponent(until) : ""));
      return (list || []).map((c) => ({ sha: c.sha, at: c.commit.author.date }));
    }
    async function tasksAt(shas) {
      const file = (sha) => {
        if (!sha) return {};
        if (!files.has(sha)) {
          const got = gh.blob(sha).then((b) => JSON.parse(github.b64decode(b) || "{}"));
          files.set(sha, got);
          got.catch(() => files.delete(sha));
        }
        return files.get(sha);
      };
      const one = async (sha) => {
        const tree = await repo.tree(sha);
        const at = (c) => (tree.find((f) => f.path === DIR + c + ".json") || {}).sha;
        const [items, ticks] = await Promise.all([file(at("items")), file(at("ticks"))]);
        const docs = tidy({ items, ticks });
        return { items: docs.items, ticks: docs.ticks };
      };
      // A few at a time: GitHub refuses a burst.
      const out = [];
      for (let n = 0; n < shas.length; n += 5) out.push(...(await Promise.all(shas.slice(n, n + 5).map(one))));
      return out;
    }

    async function api(method, path, { body, etag } = {}) {
      if (!cfg) throw fail("device", "not connected");
      const r = await gh.request(github.API + path, { method, body, etag });
      if (r.status === 304) return { same: true };
      if (r.status === 404) return null;
      if (!r.ok) throw github.httpError(r.status, await r.text(), r);
      return { data: r.status === 204 ? null : await r.json(), etag: r.headers.get("etag") };
    }

    const repo = {
      tree: async (head) => (await gh.json("GET", "git/trees/" + head + "?recursive=1")).tree,
      blob: (sha) => gh.blob(sha),
      keepBlob: (bytes) => gh.createBlob(bytes),
      commit: (files, message, head) => gh.commitFiles(files, message, { parent: head }),
      // Branches beside the one that syncs, which it never reads: exam files on their way to Claude (byclaude.js).
      branches: async () => (await gh.json("GET", "git/matching-refs/heads/") || []).map((r) => ({ name: r.ref.replace("refs/heads/", ""), sha: r.object.sha })).filter((b) => b.name !== cfg.branch),
      startBranch: (name, files, message) => gh.commitFiles(files, message, { branch: name, root: async () => [] }),
      async dropBranch(name) {
        if (name === cfg.branch) throw fail("error", "that's the branch that syncs");
        const r = await gh.request(github.API + "/repos/" + cfg.owner + "/" + cfg.repo + "/git/refs/heads/" + name.split("/").map(encodeURIComponent).join("/"), { method: "DELETE" });
        if (!r.ok && r.status !== 404 && r.status !== 422) throw github.httpError(r.status, await r.text(), r);
      },
      size: async () => (await gh.repoInfo()).size * 1024,
    };

    store.onEdit(soon);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" || state.mode === "syncing") run(); });
      window.addEventListener("online", run);
      setInterval(() => { if (document.visibilityState === "visible") run(); }, POLL);
    }

    return {
      get state() { return state; },
      get head() { return cfg && base.head; },
      repo,
      get where() { return cfg && { owner: cfg.owner, repo: cfg.repo }; },
      onState(f) { subs.push(f); f(state); },
      now: run, connect, disconnect, settleMissing, versions, tasksAt, api, expect,
      link: (address) => address.split("#")[0] + "#connect=" + cfg.token + "." + cfg.owner + "/" + cfg.repo,
    };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createSync = createSync;
  window.TaskCenter.readLink = readLink;
})();
