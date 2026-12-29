// Group boards: boards that a few people use together, on
// window.TaskCenter.createGroups. Each person keeps, in their own GitHub
// account, one secret gist per board with a locked copy of it, a file per
// device. Every app reads everyone's copies and makes them one
// (together.js), so nobody writes to anybody else's account.
//
// How people find each other: everyone who turned sharing on has one public
// gist, HELLO. It holds { v, pub, box }: the public half of their key, and
// messages, each locked for one person (locks.js):
//   { k: "in", board, name, icon, who, key, gist, at }  you're on this board, and this is its key now
//   { k: "joined", board, who, gist }               I pressed Join
//   { k: "out", board }                             you're no longer on it
// The person who shared a board is the only one who adds and removes people.
// Removing someone gives the board a new key, which they never get.
//
// The person's own side syncs between their devices in meta/groups:
//   { login, name, pair: [public, private], hello, from: { <login>: when }, no: { <board>: when },
//     boards: { <board>: { owner, at, gist, keys: [newest first], asked: { <login>: when }, in: { <login>: when }, out } },
//     over: { <board>: { <login>: when } }, old: { <gist>: when to delete it } }
// The boards themselves are only on the device (CACHE) and in the gists.
//
// `groups.db` is the store with the group boards' tasks and settings in it,
// so tasks.js and boards.js read and write all boards alike. A task goes to
// a group board, or comes back from one, by changing its `tab`.
(function () {
  const HELLO = "task-center-hello.json", CACHE = "task-center.groups", FORMAT = 1;
  const EDIT_WAIT = 2000, KEYS_KEPT = 4, LEFT_FOR = 30 * 864e5;
  const KEY = /^b[a-z0-9]+-[a-z0-9]{10,}$/;
  const OURS = ["name", "icon", "tags", "cats"]; // of a board's settings, what everyone on it shares

  function createGroups({ store, sync, storage = window.localStorage, clock = Date.now }) {
    const { locks, together, merge } = window.TaskCenter;
    const failure = (kind) => Object.assign(new Error(kind), { kind });
    const timeNow = () => new Date(clock()).toISOString();
    const randomId = () => locks.newKey().replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 12);

    // ---- What's kept ----
    const ownSide = () => (store.all().meta || {}).groups || {};
    const boardsOf = () => ownSide().boards || {};
    async function change(f) {
      const next = structuredClone(ownSide());
      f(next);
      await store.doc("meta/groups").set(next);
    }
    // { device, said, known: { <login>: { gist, pub } }, boards: { <board>: { docs, dirty } } }
    let raw = null, cache = readCache();
    function readCache() {
      raw = storage.getItem(CACHE);
      let c = null;
      try { c = JSON.parse(raw); } catch (e) { /* starts over: it's all in the gists too */ }
      return { device: randomId(), known: {}, boards: {}, ...c };
    }
    function keepCache(next) {
      // Another tab of the app may have written since.
      if (storage.getItem(CACHE) !== raw) {
        const theirs = readCache().boards;
        for (const k of Object.keys(next.boards)) if (theirs[k]) {
          const docs = { ...next.boards[k].docs };
          together.mix(docs, theirs[k].docs);
          next.boards[k] = { docs, dirty: next.boards[k].dirty || theirs[k].dirty };
        }
      }
      const text = JSON.stringify(next);
      storage.setItem(CACHE, text);
      raw = text;
      cache = next;
    }
    const keepBoard = (k, docs, dirty) => keepCache({ ...cache, boards: { ...cache.boards, [k]: { docs, dirty } } });
    const docsOf = (k) => (cache.boards[k] || { docs: {} }).docs;
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("storage", (e) => {
      if (e.key !== CACHE) return;
      cache = readCache();
      tellAll();
    });

    const subs = [];
    let views = new Map(), told = false;
    function tellAll() {
      views = new Map();
      if (told) return;
      told = true;
      queueMicrotask(() => { told = false; for (const f of subs) f(); });
    }
    function boardView(k) {
      if (!views.has(k)) {
        const docs = docsOf(k), items = together.list(docs, "items");
        for (const id of Object.keys(items)) Object.assign(items[id], { tab: k, source: "page", title: items[id].title || "" });
        views.set(k, { items, ticks: together.list(docs, "ticks"), people: together.list(docs, "people"), board: together.shown(docs, "board/it") || {} });
      }
      return views.get(k);
    }

    // ---- Changing a board ----
    // Every change is later than all it was made on, whatever the device's clock says.
    // `last` is what the board says happened: [what, the task or person, who did it].
    function editBoard(k, list, last) {
      const docs = { ...docsOf(k) }, at = Math.max(clock(), together.latest(docs) + 1);
      let changed = false;
      for (const [id, doc] of list) changed = together.put(docs, id, doc, at) || changed;
      if (!changed) return;
      if (last) {
        const [did, what, by = ownSide().login] = last;
        docs["board/it"] = { ...docs["board/it"], last: [[by, did, what], at] };
      }
      keepBoard(k, docs, true);
      tellAll();
      syncSoon();
    }
    const isShared = (k) => !!k && Object.hasOwn(boardsOf(), k);
    const homeOf = (c, id) => Object.keys(boardsOf()).find((k) => boardView(k)[c][id]);

    // ---- The store, with the group boards in it ----
    const snapOf = (id, v) => ({ id, exists: !!v, data: () => structuredClone(v) });
    function allPrefs() {
      const own = (store.all().meta || {}).prefs, keys = Object.keys(boardsOf());
      if (!keys.length) return own;
      const tabs = { ...(own || {}).tabs };
      for (const k of keys) tabs[k] = { ...tabs[k], ...boardView(k).board, made: true, group: true };
      return { ...own, tabs };
    }
    async function setPrefs(next) {
      const tabs = { ...next.tabs };
      for (const k of Object.keys(boardsOf())) {
        const { made, group, last, ...all } = tabs[k] || {}, own = { ...all }, ours = {};
        for (const f of OURS) {
          if (own[f]) ours[f] = own[f];
          delete own[f];
        }
        if (ours.name) editBoard(k, [["board/it", { ...boardView(k).board, ...ours }]], ["set"]);
        tabs[k] = own;
      }
      await store.doc("meta/prefs").set({ ...next, tabs });
    }
    function allDocs() {
      const now = store.all(), out = { ...now, items: { ...now.items }, ticks: { ...now.ticks }, meta: { ...now.meta, ...(allPrefs() ? { prefs: allPrefs() } : {}) } };
      for (const k of Object.keys(boardsOf())) for (const c of ["items", "ticks"]) Object.assign(out[c], boardView(k)[c]);
      return out;
    }
    const events = new Map(); // a task on the calendar, taken to a group board: its own event, if it comes back
    async function takeFromMine(id) {
      const { eventId } = store.all().items[id];
      if (eventId) events.set(id, eventId);
      sync.expect(["items/" + id]);
      await store.doc("items/" + id).delete();
      if (store.all().ticks[id]) await store.doc("ticks/" + id).delete();
    }
    async function setItem(id, v) {
      const from = homeOf("items", id), to = v && isShared(v.tab) ? v.tab : null, was = allDocs().items[id], tick = allDocs().ticks[id];
      if (to) {
        const ticks = tick && from !== to ? [["ticks/" + id, { ...tick, by: tick.by || ownSide().login }]] : [];
        const did = !was || from !== to ? "added" : v.lastDone !== was.lastDone ? "ticked" : "changed";
        editBoard(to, [["items/" + id, v], ...ticks], [did, v.title]);
      } else if (v) {
        const { who, ...own } = v;
        if (from && events.has(id)) own.eventId = events.get(id);
        await store.doc("items/" + id).set(own);
        if (from && tick) await store.doc("ticks/" + id).set({ done: true, at: tick.at });
      }
      if (from && from !== to) editBoard(from, [["items/" + id], ["ticks/" + id]], ["removed", was.title]);
      else if (!from && was && (to || !v)) await (to ? takeFromMine(id) : store.doc("items/" + id).delete());
    }
    async function setTick(id, v) {
      const k = homeOf("items", id) || homeOf("ticks", id);
      if (!k) return v ? store.doc("ticks/" + id).set(v) : store.doc("ticks/" + id).delete();
      const { title } = boardView(k).items[id] || {};
      editBoard(k, [["ticks/" + id, v && { done: true, at: v.at, by: v.by || ownSide().login }]], title === undefined ? null : [v ? "ticked" : "unticked", title]);
    }
    function docAt(path) {
      const [c, id] = path.split("/");
      if (path === "meta/prefs") return { get: async () => snapOf(id, allPrefs()), set: setPrefs, onSnapshot: (f) => watchBoth("meta", () => f(snapOf(id, allPrefs()))) };
      if (c !== "items" && c !== "ticks") return store.doc(path);
      const set = c === "items" ? setItem : setTick;
      return { get: async () => snapOf(id, allDocs()[c][id]), set: (v) => set(id, v), delete: () => set(id) };
    }
    function watchBoth(c, f) {
      store.collection(c).onSnapshot(f);
      subs.push(f);
    }
    const collection = (c) =>
      c === "items" || c === "ticks" ? { onSnapshot: (f) => watchBoth(c, () => { const its = allDocs()[c]; f({ docs: Object.keys(its).map((id) => snapOf(id, its[id])) }); }) } : store.collection(c);

    // ---- GitHub ----
    const etags = new Map(); // a path: what GitHub last called its answer, so an unchanged one costs nothing
    async function getFresh(path) {
      const r = await sync.api("GET", path, { etag: etags.get(path) });
      if (r && r.etag) etags.set(path, r.etag);
      if (!r) etags.delete(path);
      return r;
    }
    const ownerOf = (gist) => ((gist.owner || {}).login || "").toLowerCase();
    const content = (file) => { if (file.truncated) throw failure("big"); return file.content; };

    // The shared question banks (sharedbanks.js) go the same way, in the same rounds.
    let guest = null;
    const lendTo = (make) => { guest = make({ ownSide, change, getFresh, forgetRead: (path) => etags.delete(path), ownerOf, content, failure, timeNow, randomId, soon: () => syncSoon(), api: (...a) => sync.api(...a) }); };

    // ---- Hearing from people ----
    let invites = new Map(); // a board: { from, who, name, icon, key, gist }
    const loginsOn = (k) => Object.keys(boardView(k).people);
    function contacts() {
      const { login, from = {} } = ownSide(), all = new Set(Object.keys(from));
      for (const [k, b] of Object.entries(boardsOf())) for (const p of [b.owner, ...Object.keys(b.asked || {}), ...Object.keys(b.in || {}), ...loginsOn(k)]) all.add(p);
      if (guest) for (const p of guest.contacts()) all.add(p);
      all.delete(login);
      return [...all];
    }
    async function findHello(login) {
      const r = await getFresh("/users/" + encodeURIComponent(login) + "/gists?per_page=100");
      const hit = r && !r.same && r.data.find((g) => g.files[HELLO] && ownerOf(g) === login);
      return hit && hit.id;
    }
    async function hear(login) {
      const was = cache.known[login] || {}, gist = was.gist || (await findHello(login));
      if (!gist) return;
      const r = await getFresh("/gists/" + gist);
      if (r && r.same) return;
      const file = r && ownerOf(r.data) === login && r.data.files[HELLO];
      let said = null;
      try { said = file && JSON.parse(content(file)); } catch (e) { /* not one of ours */ }
      if (!said || typeof said.pub !== "string" || !Array.isArray(said.box)) {
        const { [login]: gone, ...known } = cache.known;
        etags.delete("/users/" + encodeURIComponent(login) + "/gists?per_page=100");
        return keepCache({ ...cache, known });
      }
      if (was.pub !== said.pub) keepCache({ ...cache, known: { ...cache.known, [login]: { gist, pub: said.pub } } });
      const key = await locks.between(ownSide().pair[1], said.pub);
      const heard = [];
      for (const text of said.box) {
        try { heard.push(await locks.open(key, text)); } catch (e) { /* for someone else */ }
      }
      const ours = heard.filter((m) => m && KEY.test(m.board));
      // Only what's no longer said goes: the rest can be joined while this runs.
      for (const [k, i] of invites) if (i.from === login && !ours.some((m) => m.k === "in" && m.board === k)) invites.delete(k);
      if (guest) guest.heard(login, ours);
      for (const m of ours) await receive(login, m);
      tellAll();
    }
    async function receive(from, m) {
      const b = boardsOf()[m.board];
      if (m.k === "in" && typeof m.key === "string" && typeof m.gist === "string") {
        if (!b) {
          if (!((ownSide().no || {})[m.board] >= String(m.at || ""))) invites.set(m.board, { from, who: String(m.who || from), name: String(m.name || ""), icon: String(m.icon || ""), key: m.key, gist: m.gist });
        } else if (b.owner === from && (b.keys[0] !== m.key || b.at !== m.gist || b.out)) {
          await change((n) => {
            const x = n.boards[m.board];
            Object.assign(x, { at: m.gist, keys: [...new Set([m.key, ...x.keys])].slice(0, KEYS_KEPT) });
            delete x.out;
          });
          readAgain(m.board);
        }
      } else if (m.k === "out" && b && b.owner === from && !b.out) await change((n) => { n.boards[m.board].out = true; });
      else if (m.k === "joined" && b && b.owner === ownSide().login && typeof m.gist === "string") {
        const asked = !!(b.asked || {})[from], known = boardView(m.board).people[from];
        if (!asked && !((b.in || {})[from] && known && known.gist !== m.gist)) return;
        if (asked) await change((n) => {
          const x = n.boards[m.board];
          delete x.asked[from];
          x.in = { ...x.in, [from]: timeNow() };
        });
        editBoard(m.board, [["people/" + from, { name: String(m.who || from).slice(0, 40), gist: m.gist }]], asked ? ["joined", "", from] : null);
      } else if (guest) await guest.receive(from, m);
    }
    // Reads a board whole again, and writes this device's copy with its newest key.
    function readAgain(k) {
      for (const p of [boardsOf()[k].at, boardsOf()[k].gist, ...Object.values(boardView(k).people).map((x) => x.gist)]) etags.delete("/gists/" + p);
      keepBoard(k, docsOf(k), true);
    }

    // ---- Saying it to people ----
    function messages() {
      const { login, name, over = {} } = ownSide(), out = [];
      for (const [k, b] of Object.entries(boardsOf())) {
        if (!b.gist || b.out) continue;
        const { board } = boardView(k);
        if (b.owner !== login) out.push([b.owner, { k: "joined", board: k, who: name, gist: b.gist }]);
        else for (const p of Object.keys({ ...b.asked, ...b.in })) out.push([p, { k: "in", board: k, name: board.name, icon: board.icon, who: name, key: b.keys[0], gist: b.gist, at: (b.asked || {})[p] || b.in[p] }]);
      }
      for (const [k, them] of Object.entries(over)) for (const p of Object.keys(them)) out.push([p, { k: "out", board: k }]);
      if (guest) out.push(...guest.messages());
      return out.filter(([p]) => cache.known[p]);
    }
    async function sayHello() {
      const { pair, hello } = ownSide(), all = messages(), sig = JSON.stringify([hello, pair[0], all.map(([p, m]) => [cache.known[p].pub, m])]);
      if (cache.said === sig) return;
      const box = [];
      for (const [p, m] of all) box.push(await locks.lock(await locks.between(pair[1], cache.known[p].pub), m));
      const body = { files: { [HELLO]: { content: JSON.stringify({ v: FORMAT, pub: pair[0], box }) } } };
      if (!(await sync.api("PATCH", "/gists/" + hello, { body }))) return newHello(body);
      keepCache({ ...cache, said: sig });
    }
    async function newHello(body) {
      const r = await sync.api("POST", "/gists", { body: { ...body, public: true, description: "Task Center: how people share boards with me" } });
      if (!r) throw failure("auth");
      await change((n) => { n.hello = r.data.id; });
    }

    // ---- A board's gists ----
    const trouble = new Map(); // a board: the `kind` of what keeps it from syncing
    let problem; // the same for all of them
    // Adds every copy in someone's gist that a key opens to `got`.
    async function readGist(login, gist, keys, got, fresh) {
      if (!/^\w+$/.test(gist)) return; // someone else wrote it, so it may not lead anywhere but to a gist
      const path = "/gists/" + gist, r = await getFresh(path);
      if (!r || r.same || ownerOf(r.data) !== login) return;
      fresh.push(path);
      for (const file of Object.values(r.data.files)) {
        const text = content(file);
        for (const key of keys) {
          let copy;
          try { copy = await locks.open(key, text); } catch (e) { continue; } // an older or a newer key
          if (copy.v > FORMAT) throw failure("tooold");
          got.push(copy.docs);
          break;
        }
      }
    }
    async function readBoard(k) {
      const { login } = ownSide(), b = boardsOf()[k], from = {};
      for (const [p, x] of Object.entries(boardView(k).people)) from[p] = x.gist;
      from[b.owner] = b.at; // the invitation knows best where the owner's is
      if (b.gist) from[login] = b.gist;
      const got = [], fresh = [];
      try {
        for (const [p, gist] of Object.entries(from)) if (gist) await readGist(p, gist, b.keys, got, fresh);
      } catch (e) {
        for (const path of fresh) etags.delete(path); // so the next try reads them again
        throw e;
      }
      const docs = { ...docsOf(k) };
      let changed = false;
      for (const d of got) changed = together.mix(docs, d) || changed;
      if (!changed) return;
      together.tidyGone(docs, clock());
      keepBoard(k, docs, (cache.boards[k] || {}).dirty);
      tellAll();
    }
    async function writeBoard(k) {
      const { login, name } = ownSide(), b = boardsOf()[k], was = docsOf(k);
      const body = { files: { [cache.device + ".txt"]: { content: await locks.lock(b.keys[0], { v: FORMAT, docs: was }) } } };
      if (b.gist && (await sync.api("PATCH", "/gists/" + b.gist, { body }))) {
        if (docsOf(k) === was) keepBoard(k, was, false);
        return;
      }
      const r = await sync.api("POST", "/gists", { body: { ...body, public: false, description: "Task Center group board, locked" } });
      if (!r) throw failure("auth");
      await change((n) => { Object.assign(n.boards[k], { gist: r.data.id }, b.owner === login ? { at: r.data.id } : {}); });
      editBoard(k, [["people/" + login, { name, gist: r.data.id }]]);
      return writeBoard(k);
    }
    // Someone who left still has the key, so the board gets a new one.
    async function noticeLeft(k) {
      const b = boardsOf()[k];
      if (b.owner !== ownSide().login) return;
      const left = Object.keys(b.in || {}).filter((p) => ((docsOf(k)["people/" + p] || {}).gone || [])[0] && !boardView(k).people[p]);
      if (left.length) await newKey(k, (x) => { for (const p of left) delete x.in[p]; });
    }
    async function newKey(k, also) {
      await change((n) => {
        const x = n.boards[k];
        x.keys = [locks.newKey(), ...x.keys].slice(0, KEYS_KEPT);
        also(x, n);
      });
      keepBoard(k, docsOf(k), true);
    }
    async function throwOut() {
      for (const [gist, at] of Object.entries(ownSide().old || {})) {
        if (new Date(at) > clock()) continue;
        await sync.api("DELETE", "/gists/" + gist);
        await change((n) => { delete n.old[gist]; });
      }
    }

    // ---- When ----
    let running = null, again = false, timer = 0;
    async function oneRound() {
      for (const p of contacts()) await hear(p);
      for (const k of Object.keys(boardsOf())) {
        if (boardsOf()[k].out) continue;
        try {
          await readBoard(k);
          await noticeLeft(k);
          if (!boardsOf()[k].gist || cache.boards[k].dirty) await writeBoard(k);
          if (trouble.delete(k)) tellAll();
        } catch (e) {
          if (trouble.get(k) !== e.kind) tellAll();
          trouble.set(k, e.kind || "error");
          if (!["big", "tooold"].includes(e.kind)) throw e;
        }
      }
      if (guest) await guest.round();
      await sayHello();
      await throwOut();
    }
    async function syncBoards() {
      if (!ownSide().hello || !sync.where) return;
      if (running) { again = true; return running; }
      clearTimeout(timer);
      running = (async () => {
        try {
          do { again = false; await oneRound(); } while (again);
          problem = undefined;
        } catch (e) {
          problem = e.kind || "error";
          tellAll();
          if (!e.kind && window.Keel.errlog) window.Keel.errlog.note("groups", String(e.message));
        } finally { running = null; }
      })();
      return running;
    }
    function syncSoon() {
      if (running) again = true;
      clearTimeout(timer);
      timer = setTimeout(syncBoards, EDIT_WAIT);
    }
    // After each sync of the person's own tasks: every minute, and when the app comes back.
    sync.onState((s) => {
      if (s.mode === "synced") syncBoards();
    });

    // ---- What the person does ----
    async function turnSharingOn(name) {
      const { data: me } = await sync.api("GET", "/user"), login = me.login.toLowerCase();
      const pair = ownSide().pair || (await locks.newPair()), body = { files: { [HELLO]: { content: JSON.stringify({ v: FORMAT, pub: pair[0], box: [] }) } } };
      const had = ownSide().hello || (await findHello(login));
      await change((n) => { Object.assign(n, { login, pair, name: name || n.name || me.name || me.login }); });
      if (had && (await sync.api("PATCH", "/gists/" + had, { body }))) await change((n) => { n.hello = had; });
      else await newHello(body);
      await syncBoards();
    }
    // Who has this name on GitHub: { login, name }, or null.
    async function lookUp(name) {
      const r = /^[a-z0-9-]{1,39}$/i.test(name) && (await sync.api("GET", "/users/" + name));
      return r ? { login: r.data.login.toLowerCase(), name: r.data.name || r.data.login } : null;
    }
    // Turns `board` ({ name, icon, tags, cats }) and its tasks into a group board. Gives its key.
    async function begin(board, ids) {
      const { login, name } = ownSide(), k = "b" + clock().toString(36) + "-" + randomId(), now = store.all();
      await change((n) => { n.boards = { ...n.boards, [k]: { owner: login, keys: [locks.newKey()] } }; });
      const list = [["board/it", board], ["people/" + login, { name }]];
      for (const id of ids) {
        list.push(["items/" + id, now.items[id]]);
        if (now.ticks[id]) list.push(["ticks/" + id, { ...now.ticks[id], by: login }]);
      }
      editBoard(k, list);
      for (const id of ids) await takeFromMine(id);
      return k;
    }
    async function ask(k, login) {
      await change((n) => {
        const x = n.boards[k];
        x.asked = { ...x.asked, [login]: timeNow() };
        if ((n.over || {})[k]) delete n.over[k][login];
      });
      syncBoards();
    }
    async function takeOff(k, login) {
      const { name } = boardView(k).people[login] || {};
      await newKey(k, (x, n) => {
        for (const list of [x.asked, x.in]) if (list) delete list[login];
        n.over = { ...n.over, [k]: { ...(n.over || {})[k], [login]: timeNow() } };
      });
      if (name) editBoard(k, [["people/" + login]], ["took", name]);
      syncBoards();
    }
    async function joinBoard(k) {
      const i = invites.get(k), { login, name } = ownSide();
      await change((n) => { n.boards = { ...n.boards, [k]: { owner: i.from, at: i.gist, keys: [i.key] } }; });
      invites.delete(k);
      const docs = {};
      together.put(docs, "people/" + login, { name }, 1); // the board's own list wins over it
      keepBoard(k, docs, true);
      tellAll();
      await syncBoards();
    }
    async function decline(k) {
      invites.delete(k);
      await change((n) => { n.no = { ...n.no, [k]: timeNow() }; });
      tellAll();
    }
    // Off this device and every other one of theirs. The gist goes `after` a while, once everyone has read it.
    async function forget(k, after) {
      while (running) await running;
      const { gist } = boardsOf()[k], { [k]: gone, ...boards } = cache.boards;
      await change((n) => {
        delete n.boards[k];
        if (gist) n.old = { ...n.old, [gist]: new Date(clock() + after).toISOString() };
      });
      keepCache({ ...cache, boards });
      trouble.delete(k);
      tellAll();
    }
    async function leaveBoard(k) {
      while (running) await running;
      const id = "people/" + ownSide().login, me = together.shown(docsOf(k), id);
      editBoard(k, [[id]], ["left", ""]);
      try { await writeBoard(k); } catch (e) {
        editBoard(k, [[id, me]]);
        throw e;
      }
      await forget(k, LEFT_FOR);
      syncBoards();
    }
    // Its tasks as a board of the person's own, under new ids, so an invitation back never mixes the two. Gives its key.
    async function keepCopy(k) {
      const { items, ticks, board } = boardView(k), to = "b" + clock().toString(36), now = store.all(), end = "-" + randomId().slice(0, 5);
      const next = { ...now, items: { ...now.items }, ticks: { ...now.ticks } }, saved = (now.meta || {}).prefs || {};
      for (const [id, { who, ...item }] of Object.entries(items)) {
        next.items[id + end] = { ...item, tab: to };
        if (ticks[id]) next.ticks[id + end] = { done: true, at: ticks[id].at };
      }
      const { last, ...set } = board, { [k]: own, ...tabs } = saved.tabs || {};
      next.meta = { ...now.meta, prefs: { ...saved, tabs: { ...tabs, [to]: { ...own, ...set, made: true } } } };
      store.replace(next);
      await forget(k, 0);
      return to;
    }
    // The person who shared it ends it for everyone, and keeps the tasks.
    async function stopSharing(k) {
      const b = boardsOf()[k];
      await change((n) => { n.over = { ...n.over, [k]: Object.fromEntries(Object.keys({ ...b.asked, ...b.in }).map((p) => [p, timeNow()])) }; });
      const to = await keepCopy(k);
      syncBoards();
      return to;
    }
    // A link said who wants to share: their invitation is looked for from now on.
    async function listen(login) {
      if (!(ownSide().from || {})[login]) await change((n) => { n.from = { ...n.from, [login]: timeNow() }; });
      await syncBoards();
    }

    // Everything the pages need to know about one group board.
    function aboutBoard(k) {
      const { login } = ownSide(), b = boardsOf()[k];
      if (!b) return null;
      const { board, people: all } = boardView(k), last = (docsOf(k)["board/it"] || {}).last;
      const who = Object.entries(all).map(([p, x]) => ({ login: p, name: x.name || p, me: p === login })).sort((x, y) => y.me - x.me || x.name.localeCompare(y.name));
      const [by, did, what] = board.last || [];
      return { key: k, name: board.name || "", people: who, asked: Object.keys(b.asked || {}), owner: b.owner, mine: b.owner === login, out: !!b.out, loading: !board.name, trouble: trouble.get(k) || problem, last: did && { by, did, what, at: new Date(last[1]) } };
    }
    // Everyone they share a board with, for the next one: { login, name, boards: [names] }.
    function friends() {
      const out = new Map();
      for (const k of Object.keys(boardsOf())) {
        const a = aboutBoard(k);
        for (const p of a.people) if (!p.me) out.set(p.login, { login: p.login, name: p.name, boards: [...((out.get(p.login) || {}).boards || []), a.name] });
      }
      return [...out.values()];
    }

    return {
      db: { doc: docAt, collection, all: allDocs },
      isGroup: isShared, about: aboutBoard, friends, turnOn: turnSharingOn, lookUp, begin, ask, takeOff, join: joinBoard, decline, leave: leaveBoard, keepCopy, stop: stopSharing, listen,
      drop: (k) => forget(k, 0),
      now: syncBoards, also: lendTo,
      async settled() { while (running) await running; },
      get me() { const { login, name, hello, from } = ownSide(); return { login, name, on: !!hello, from: Object.keys(from || {}) }; },
      invites: () => [...invites].map(([key, { from, who, name, icon }]) => ({ key, from, who, name, icon })),
      onChange(f) { watchBoth("meta", f); },
    };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createGroups = createGroups;
})();
