// The question banks on this device and in the person's private repo, on
// window.TaskCenter.createBanks. They're too big for localStorage, where the
// tasks are, so they're in IndexedDB: questions, answers and pictures apart,
// and an answer is read only when something asks for it. bank.js says what's
// in the files.
//
// In the repo: banks/<id>/questions.json, banks/<id>/answers.json and
// banks/<id>/pictures/<name>. After every sync of the tasks, sync() here looks
// whether the branch moved or something here changed, and only then asks GitHub.
// Two devices' changes are merged question by question (merge.js), and a
// commit goes on the exact head it was made from, as in sync.js.
//
//   banks.ready                 once what's here was read
//   banks.list()                [{ id, name, n }]
//   banks.get(id)               the questions file; don't change it, use edit
//   banks.answers(id)           a promise of { <question>: answer }
//   banks.picture(id, name)     a promise of an address to show, or null
//   banks.edit(id, f, g)        f changes the questions file, g its answers
//   banks.put(id, { questions, answers, pictures })   a whole bank, from a file
//   banks.remove(id)            here, and in the repo at the next sync
//   banks.keepPicture(id, name, bytes)   a picture of one of its questions
//   banks.aside                 get(key), put(key, v), drop(key): what only this device needs while a bank is made from files
//                               (making.js). It never syncs, and what's under "<id>/" goes with that bank
//   banks.onChange(f)
(function () {
  const DB = "task-center", STORES = ["banks", "answers", "pictures", "meta"], EDIT_WAIT = 2000;
  const PATH = /^banks\/([a-z0-9-]{1,40})\/(questions\.json|answers\.json|pictures\/([\w-]{1,60}\.(?:png|jpg|webp)))$/;
  const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

  // The four stores, each a map of records by key. A test build has a copy under a name of its own (builds.js).
  function openShelf(name = (window.TaskCenterTest ? "testing:" : "") + DB) {
    const db = new Promise((done, fail) => {
      const ask = window.indexedDB.open(name, 1);
      ask.onupgradeneeded = () => { for (const s of STORES) ask.result.createObjectStore(s); };
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => fail(ask.error);
    });
    db.catch(() => { /* a private window can refuse: whoever asks next hears it */ });
    const onShelf = async (store, mode, f) => {
      const tx = (await db).transaction(store, mode), ask = f(tx.objectStore(store));
      return new Promise((done, fail) => {
        tx.oncomplete = () => done(ask.result);
        tx.onabort = tx.onerror = () => fail(tx.error);
      });
    };
    return {
      get: (store, key) => onShelf(store, "readonly", (s) => s.get(key)),
      keys: (store) => onShelf(store, "readonly", (s) => s.getAllKeys()),
      put: (store, key, v) => onShelf(store, "readwrite", (s) => s.put(v, key)),
      drop: (store, key) => onShelf(store, "readwrite", (s) => s.delete(key)),
      close: async () => (await db).close(),
    };
  }

  function createBanks({ sync, shelf = openShelf(), merge = window.TaskCenter.merge, bank = window.TaskCenter.bank, github = window.Keel.github }) {
    // Each bank: { q: questions, base: { q, a, shas: { <path in the bank>: sha } }, dirty, gone }. base is what the repo and
    // this device last agreed on; its answers are in the "answers" store beside the ones in use, { a, base }.
    const all = new Map(), subs = [], urls = new Map();
    let meta = { where: "", head: null, seen: [] }, running = null, again = false, timer = 0, stamp = 0;
    const tellSubs = () => { for (const f of subs) f(); };
    const keepRecord = (id, rec) => { all.set(id, rec); return shelf.put("banks", id, rec); };
    const readAnswers = async (id) => (await shelf.get("answers", id)) || { a: {}, base: {} };

    const opening = (async () => {
      try {
        for (const id of await shelf.keys("banks")) all.set(id, await shelf.get("banks", id));
        meta = (await shelf.get("meta", "sync")) || meta;
      } catch (e) { window.Keel.errlog.note("banks", String(e)); }
      tellSubs();
    })();

    function sendSoon() {
      clearTimeout(timer);
      timer = setTimeout(syncNow, EDIT_WAIT);
    }
    async function editBank(id, f, g) {
      const rec = all.get(id), q = structuredClone(rec.q);
      f(q);
      if (g) {
        const held = await readAnswers(id), a = structuredClone(held.a);
        g(a);
        await shelf.put("answers", id, { ...held, a });
      }
      await keepRecord(id, { ...rec, q, dirty: ++stamp });
      tellSubs();
      sendSoon();
    }
    async function putBank(id, { questions, answers = {}, pictures = {} }) {
      const rec = all.get(id) || { base: { q: {}, shas: {} } }, held = await readAnswers(id);
      for (const [name, bytes] of Object.entries(pictures)) await shelf.put("pictures", id + "/" + name, bytes);
      await shelf.put("answers", id, { ...held, a: answers });
      await keepRecord(id, { ...rec, q: questions, gone: false, dirty: ++stamp });
      tellSubs();
      sendSoon();
    }
    const ASIDE = "aside:", aside = {
      get: (key) => shelf.get("meta", ASIDE + key),
      put: (key, v) => shelf.put("meta", ASIDE + key, v),
      drop: (key) => shelf.drop("meta", ASIDE + key),
    };
    async function dropHere(id) {
      if (all.get(id).dirty && !all.get(id).gone) return; // brought back meanwhile
      for (const key of await shelf.keys("meta")) if (key.startsWith(ASIDE + id + "/")) await shelf.drop("meta", key);
      for (const key of await shelf.keys("pictures")) if (key.startsWith(id + "/")) await shelf.drop("pictures", key);
      await shelf.drop("answers", id);
      await shelf.drop("banks", id);
      all.delete(id);
    }
    // Gives back what undoes it.
    async function remove(id) {
      const rec = all.get(id), held = await readAnswers(id), pics = {};
      for (const key of await shelf.keys("pictures")) if (key.startsWith(id + "/")) pics[key.slice(id.length + 1)] = await shelf.get("pictures", key);
      await keepRecord(id, { ...rec, gone: true, dirty: ++stamp });
      tellSubs();
      sendSoon();
      return async () => {
        if (all.has(id)) await keepRecord(id, rec); // not gone from the repo yet, so nothing happened
        else await putBank(id, { questions: rec.q, answers: held.a, pictures: pics });
        tellSubs();
      };
    }
    async function pictureOf(id, name) {
      const key = id + "/" + name;
      if (!urls.has(key)) {
        const bytes = await shelf.get("pictures", key);
        if (!bytes) return null;
        urls.set(key, URL.createObjectURL(new Blob([bytes], { type: TYPES[name.split(".").pop()] })));
      }
      return urls.get(key);
    }

    // ---- The repo ----
    const fileWords = (v) => JSON.stringify(v, null, 1) + "\n";
    async function round() {
      const { repo, where, head: now } = sync;
      if (!where || !now) return false;
      const at = where.owner + "/" + where.repo;
      if (meta.where !== at) {
        // Another repo, or the first time: what's here has never been there.
        for (const [id, rec] of all) await keepRecord(id, { ...rec, base: { q: {}, shas: {} }, dirty: ++stamp });
        for (const id of all.keys()) await shelf.put("answers", id, { a: (await readAnswers(id)).a, base: {} });
        meta = { where: at, head: null, seen: [] };
      }
      // GitHub can answer with a commit from before our last write, as in sync.js.
      const head = meta.seen.includes(now) ? meta.head : now, waits = [...all.values()].some((r) => r.dirty);
      if (head === meta.head && !waits) return false;
      const there = {};
      for (const f of await repo.tree(head)) {
        const m = PATH.exec(f.path);
        if (m) (there[m[1]] = there[m[1]] || {})[m[2]] = f.sha;
      }
      const files = [], done = [];
      for (const id of new Set([...Object.keys(there), ...all.keys()])) {
        const shas = there[id] || {};
        let rec = all.get(id) || { q: {}, base: { q: {}, shas: {} } };
        if (rec.gone) {
          files.push(...Object.keys(shas).map((p) => ({ path: "banks/" + id + "/" + p, sha: null })));
          done.push(() => dropHere(id));
          continue;
        }
        const isGone = !shas["questions.json"], held = await readAnswers(id), was = rec.dirty;
        if (isGone) {
          if (rec.base.shas["questions.json"] && !was) { done.push(() => dropHere(id)); continue; }
          // Removed on another device, and changed here since: a change is never lost to a removal, so all of it goes back.
          rec = { ...rec, base: { q: {}, shas: {} } };
          held.base = {};
        }
        const sameFile = (p) => rec.base.shas[p] === shas[p];
        const readFile = async (p, had) => (!shas[p] ? {} : sameFile(p) ? had : JSON.parse(github.b64decode(await repo.blob(shas[p])) || "{}"));
        const theirs = await readFile("questions.json", rec.base.q);
        if (theirs.info && theirs.info.bank.format > bank.FORMAT) continue; // a newer app's: left alone until this one is updated
        const theirA = await readFile("answers.json", { answers: held.base });
        const q = merge.all(rec.base.q, rec.q, theirs), a = merge.all({ answers: held.base }, { answers: held.a }, theirA).answers;
        const next = { ...shas };
        for (const [p, v, t] of [["questions.json", q, theirs], ["answers.json", { answers: a }, theirA]]) {
          if (merge.same(v, t)) continue;
          files.push({ path: "banks/" + id + "/" + p, text: fileWords(v) });
          next[p] = await github.blobSha(fileWords(v));
        }
        // Pictures never change: a new one has a new name.
        const mine = (await shelf.keys("pictures")).filter((k) => k.startsWith(id + "/")).map((k) => k.slice(id.length + 1));
        for (const p of Object.keys(shas)) {
          const name = p.startsWith("pictures/") && p.slice(9);
          if (name && !mine.includes(name)) await shelf.put("pictures", id + "/" + name, github.base64ToBytes(await repo.blob(shas[p])));
        }
        for (const name of mine) {
          const p = "pictures/" + name;
          if (!shas[p]) files.push({ path: "banks/" + id + "/" + p, sha: next[p] = await repo.keepBlob(await shelf.get("pictures", id + "/" + name)) });
        }
        done.push(async () => {
          // What was changed here while this ran goes on top.
          const late = all.get(id) || rec, changed = late.dirty !== was;
          if (late.gone) { again = true; return; } // removed meanwhile: the next round tells the repo
          const heldNow = await readAnswers(id);
          await shelf.put("answers", id, { a: changed ? merge.all({ answers: held.a }, { answers: heldNow.a }, { answers: a }).answers : a, base: a });
          await keepRecord(id, { q: changed ? merge.all(rec.q, late.q, q) : q, base: { q, shas: next }, dirty: changed && late.dirty });
        });
      }
      const commit = files.length ? await repo.commit(files, "Update question banks", head) : head;
      for (const f of done) await f();
      meta = { where: at, head: commit, seen: [...meta.seen, meta.head, head].filter((s) => s && s !== commit).slice(-20) };
      await shelf.put("meta", "sync", meta);
      return done.length > 0;
    }
    async function syncNow() {
      await opening;
      if (running) { again = true; return running; }
      clearTimeout(timer);
      running = (async () => {
        try {
          for (let n = 1; ; n++) {
            again = false;
            try {
              if (await round()) tellSubs();
              if (!again) break;
            } catch (e) {
              if (!e.moved || n >= 5) throw e;
              await sync.now(); // another device wrote in between: the tasks first, which finds the new head
            }
          }
        } catch (e) {
          if (e.kind !== "offline") window.Keel.errlog.note("banks", String(e.message));
        } finally { running = null; }
      })();
      return running;
    }
    sync.onState((s) => { if (s.mode === "synced") syncNow(); });

    const openBanks = () => [...all].filter(([, r]) => !r.gone && r.q.info);
    return {
      ready: opening, edit: editBank, put: putBank, remove, picture: pictureOf, aside, keepPicture: (id, name, bytes) => shelf.put("pictures", id + "/" + name, bytes), sync: syncNow,
      list: () => openBanks().map(([id, r]) => ({ id, name: r.q.info.bank.name, n: Object.keys(r.q.questions).length })).sort((a, b) => a.name.localeCompare(b.name)),
      get: (id) => { const r = all.get(id); return r && !r.gone && r.q.info ? r.q : null; },
      answers: async (id) => (await readAnswers(id)).a,
      onChange: (f) => { subs.push(f); },
    };
  }

  // For a test build: its own copy of the banks, and the copy gone again after it.
  async function copyShelf() {
    const from = openShelf(DB), to = openShelf("testing:" + DB);
    for (const s of STORES.slice(0, 3)) for (const key of await from.keys(s)) await to.put(s, key, await from.get(s, key));
    await from.close();
    await to.close();
  }
  const dropShelf = () => { if (window.indexedDB) window.indexedDB.deleteDatabase("testing:" + DB); };

  window.TaskCenter = window.TaskCenter || {};
  Object.assign(window.TaskCenter, { createBanks, copyShelf, dropShelf });
})();
