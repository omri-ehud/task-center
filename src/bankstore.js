// The question banks on this device and in the person's private repo, on
// window.TaskCenter.createBanks. They're too big for localStorage, where the
// tasks are, so they're in IndexedDB: questions, answers and pictures apart,
// and an answer is read only when something asks for it. bank.js says what's
// in the files.
//
// In the repo: banks/<id>/questions.json, answers.json, material.json (the
// course's summaries), proposals.json (material.js has both), shared.json
// (who each thing is from, once the bank is shared: bankjoin.js), decks.json
// (Anki decks: decks.js) and fresh.json (new questions by Claude: fresh.js), and banks/<id>/pictures/<name>. After every sync of the tasks, sync() here looks
// whether the branch moved or something here changed, and only then asks GitHub.
// Two devices' changes are merged question by question (merge.js), and a
// commit goes on the exact head it was made from, as in sync.js.
//
//   banks.ready                 once what's here was read
//   banks.list()                [{ id, name, n }]
//   banks.get(id)               the questions file; don't change it, use edit
//   banks.answers(id)           a promise of { <question>: answer }
//   banks.material(id)          a promise of the course material, the same object until it changes; banks.proposals(id) too
//   banks.shared(id)            who everything in it is from, at once
//   banks.decks(id)             its Anki decks, at once; banks.fresh(id) Claude's new questions
//   banks.change(id, what, f)   f changes one of those five
//   banks.whole(id, f)          f changes any of { questions, answers, material, proposals, shared, decks, fresh } at once; false leaves it all
//   banks.astray                the banks where something was changed that only someone else may, so it has to come from them again
//   banks.picture(id, name)     a promise of an address to show, or null
//   banks.edit(id, f, g)        f changes the questions file, g its answers
//   banks.put(id, { questions, answers, pictures })   a whole bank, from a file
//   banks.remove(id)            here, and in the repo at the next sync
//   banks.keepPicture(id, name, bytes)   a picture of one of its questions, or of a deck. A deck's goes to the repo only once a
//                               card has it, and is deleted there, and on every device, once none does
//   banks.dropPicture(id, name) a deck's picture that no card has, off this device
//   banks.aside                 get(key), put(key, v), drop(key): what only this device needs while a bank is made from files
//                               (making.js). It never syncs, and what's under "<id>/" goes with that bank
//   banks.onChange(f)
(function () {
  const DB = "task-center", STORES = ["banks", "answers", "pictures", "meta"], EDIT_WAIT = 2000;
  const PATH = /^banks\/([a-z0-9-]{1,40})\/(questions\.json|answers\.json|material\.json|proposals\.json|shared\.json|decks\.json|fresh\.json|pictures\/([\w-]{1,60}\.(?:png|jpg|webp)))$/;
  // What's beside the questions, all kept in the "answers" store: how each is there and in its file. An app from before the
  // last five leaves their files alone.
  const SIDES = {
    answers: { key: (id) => id, out: (a) => ({ answers: a }), back: (f) => f.answers || {}, none: () => ({}) },
    material: { key: (id) => id + "/material", out: (m) => m, back: (f) => f, none: () => ({ docs: {}, parts: {}, terms: {} }) },
    proposals: { key: (id) => id + "/proposals", out: (p) => p, back: (f) => f, none: () => ({ me: {}, claude: {}, whys: {} }) },
    shared: { key: (id) => id + "/shared", out: (s) => s, back: (f) => f, none: () => window.TaskCenter.bankjoin.blankShared() },
    decks: { key: (id) => id + "/decks", out: (d) => d, back: (f) => f, none: () => window.TaskCenter.decks.blankDecks() },
    fresh: { key: (id) => id + "/fresh", out: (q) => q, back: (f) => f, none: () => window.TaskCenter.fresh.blank() },
  };
  const SIDE_NAMES = Object.keys(SIDES);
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

  function createBanks({ sync, shelf = openShelf(), merge = window.TaskCenter.merge, bank = window.TaskCenter.bank, decks = window.TaskCenter.decks, github = window.Keel.github }) {
    // Each bank: { q: questions, base: { q, a, shas: { <path in the bank>: sha } }, dirty, gone }. base is what the repo and
    // this device last agreed on; its answers are in the "answers" store beside the ones in use, { a, base }.
    const all = new Map(), subs = [], urls = new Map(), kept = new Map(), atOnce = { shared: new Map(), decks: new Map(), fresh: new Map() }, sent = new Map(); // kept: the material and proposals that were asked for; atOnce: every bank's `shared`, `decks` and `fresh`; sent: pictures GitHub has from a round that didn't end
    let meta = { where: "", head: null, seen: [] }, running = null, again = false, timer = 0, stamp = 0;
    const tellSubs = () => { for (const f of subs) f(); };
    const keepRecord = (id, rec) => { all.set(id, rec); return shelf.put("banks", id, rec); };
    const readSide = async (id, what) => (await shelf.get("answers", SIDES[what].key(id))) || { a: SIDES[what].none(), base: SIDES[what].none() };
    const putSide = (id, what, v) => { kept.delete(id + "/" + what); if (atOnce[what]) atOnce[what].set(id, v.a); return shelf.put("answers", SIDES[what].key(id), v); };
    async function sideOf(id, what) {
      const k = id + "/" + what;
      if (!kept.has(k)) kept.set(k, readSide(id, what).then((v) => v.a));
      return kept.get(k);
    }

    const opening = (async () => {
      try {
        for (const id of await shelf.keys("banks")) { for (const what of Object.keys(atOnce)) atOnce[what].set(id, (await readSide(id, what)).a); all.set(id, await shelf.get("banks", id)); }
        meta = (await shelf.get("meta", "sync")) || meta;
      } catch (e) { window.Keel.errlog.note("banks", String(e)); }
      tellSubs();
    })();

    function sendSoon() {
      clearTimeout(timer);
      timer = setTimeout(syncNow, EDIT_WAIT);
    }
    // One change at a time, so none is made on what another is about to replace. In a shared bank, whatever changed is marked as
    // this person's in the same write (bankjoin.js).
    let line = Promise.resolve();
    const astray = new Set();
    function wholeBank(id, f) {
      const mine = line.then(async () => {
        const rec = all.get(id), held = {}, was = { questions: rec.q };
        for (const what of SIDE_NAMES) { held[what] = await readSide(id, what); was[what] = held[what].a; }
        const now = structuredClone(was);
        if (f(now) === false) return;
        if (now.shared.it.code && window.TaskCenter.bankjoin.markOwn(now, Date.now(), { before: was })) astray.add(id);
        const changed = SIDE_NAMES.filter((what) => !merge.same(was[what], now[what]));
        if (!changed.length && merge.same(was.questions, now.questions)) return;
        for (const what of changed) await putSide(id, what, { ...held[what], a: now[what] });
        await keepRecord(id, { ...all.get(id), q: now.questions, dirty: ++stamp });
        tellSubs();
        sendSoon();
      });
      line = mine.catch(() => { /* whoever asked for it hears */ });
      return mine;
    }
    const editBank = (id, f, g) => wholeBank(id, (p) => { f(p.questions); if (g) g(p.answers); });
    const changeSide = (id, what, f) => wholeBank(id, (p) => { f(p[what]); });
    // What isn't given stays as it is.
    async function putBank(id, { questions, answers = {}, pictures = {}, material, proposals, shared, decks, fresh }) {
      const rec = all.get(id) || { base: { q: {}, shas: {} } }, sides = { answers, material, proposals, shared, decks, fresh };
      for (const [name, bytes] of Object.entries(pictures)) await shelf.put("pictures", id + "/" + name, bytes);
      for (const what of SIDE_NAMES) if (sides[what]) await putSide(id, what, { ...(await readSide(id, what)), a: sides[what] });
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
      for (const what of SIDE_NAMES) { kept.delete(id + "/" + what); await shelf.drop("answers", SIDES[what].key(id)); }
      await shelf.drop("banks", id);
      all.delete(id);
      for (const m of Object.values(atOnce)) m.delete(id);
    }
    // Gives back what undoes it.
    async function remove(id) {
      const rec = all.get(id), sides = {}, pics = {};
      for (const what of SIDE_NAMES) sides[what] = (await readSide(id, what)).a;
      for (const key of await shelf.keys("pictures")) if (key.startsWith(id + "/")) pics[key.slice(id.length + 1)] = await shelf.get("pictures", key);
      await keepRecord(id, { ...rec, gone: true, dirty: ++stamp });
      tellSubs();
      sendSoon();
      return async () => {
        if (all.has(id)) await keepRecord(id, rec); // not gone from the repo yet, so nothing happened
        else await putBank(id, { questions: rec.q, ...sides, pictures: pics });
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

    const dropPicture = (id, name) => { const key = id + "/" + name; if (urls.has(key)) { URL.revokeObjectURL(urls.get(key)); urls.delete(key); } return shelf.drop("pictures", key); };

    // ---- The repo ----
    const fileWords = (v) => JSON.stringify(v, null, 1) + "\n";
    async function round() {
      const { repo, where, head: newest } = sync;
      if (!where || !newest) return false;
      const at = where.owner + "/" + where.repo;
      if (meta.where !== at) {
        // Another repo, or the first time: what's here has never been there.
        for (const [id, rec] of all) await keepRecord(id, { ...rec, base: { q: {}, shas: {} }, dirty: ++stamp });
        for (const id of all.keys()) for (const what of SIDE_NAMES) await putSide(id, what, { a: (await readSide(id, what)).a, base: SIDES[what].none() });
        meta = { where: at, head: null, seen: [] };
      }
      // GitHub can answer with a commit from before our last write, as in sync.js.
      const head = meta.seen.includes(newest) ? meta.head : newest, waits = [...all.values()].some((r) => r.dirty);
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
        const isGone = !shas["questions.json"], held = {}, was = rec.dirty;
        for (const what of SIDE_NAMES) held[what] = await readSide(id, what);
        if (isGone) {
          if (rec.base.shas["questions.json"] && !was) { done.push(() => dropHere(id)); continue; }
          // Removed on another device, and changed here since: a change is never lost to a removal, so all of it goes back.
          rec = { ...rec, base: { q: {}, shas: {} } };
          for (const what of SIDE_NAMES) held[what].base = SIDES[what].none();
        }
        const sameFile = (p) => rec.base.shas[p] === shas[p];
        const readFile = async (p, had) => (!shas[p] ? {} : sameFile(p) ? had : JSON.parse(github.b64decode(await repo.blob(shas[p])) || "{}"));
        const theirs = await readFile("questions.json", rec.base.q);
        if (theirs.info && theirs.info.bank.format > bank.FORMAT) continue; // a newer app's: left alone until this one is updated
        const q = merge.all(rec.base.q, rec.q, theirs), next = { ...shas }, now = {}, outs = [["questions.json", q, theirs]];
        for (const what of SIDE_NAMES) {
          const { out, back, none } = SIDES[what], file = what + ".json", there = await readFile(file, out(held[what].base)), v = merge.all(out(held[what].base), out(held[what].a), there);
          now[what] = { ...none(), ...back(v) };
          // The last five have a file only once there's something in it.
          if (what === "answers" || shas[file] || Object.values(now[what]).some((x) => Object.keys(x).length)) outs.push([file, v, there]);
        }
        for (const [p, v, t] of outs) {
          if (merge.same(v, t)) continue;
          files.push({ path: "banks/" + id + "/" + p, text: fileWords(v) });
          next[p] = await github.blobSha(fileWords(v));
        }
        // Pictures never change: a new one has a new name. A deck's that no card has is dropped where it was before, and one
        // that was never there waits: its deck is still being checked on this device.
        const wanted = decks.picsIn(now.decks), isLoose = (name) => decks.isDeckPic(name) && !wanted.has(name), loose = [];
        const mine = (await shelf.keys("pictures")).filter((k) => k.startsWith(id + "/")).map((k) => k.slice(id.length + 1));
        for (const p of Object.keys(shas)) {
          const name = p.startsWith("pictures/") && p.slice(9);
          if (name && isLoose(name)) { files.push({ path: "banks/" + id + "/" + p, sha: null }); delete next[p]; continue; }
          if (name && !mine.includes(name)) await shelf.put("pictures", id + "/" + name, github.base64ToBytes(await repo.blob(shas[p])));
        }
        for (const name of mine) {
          const p = "pictures/" + name, key = at + "/" + id + "/" + name;
          if (isLoose(name)) { if (rec.base.shas[p]) loose.push(name); continue; }
          if (shas[p]) continue;
          if (!sent.has(key)) sent.set(key, await repo.keepBlob(await shelf.get("pictures", id + "/" + name)));
          files.push({ path: "banks/" + id + "/" + p, sha: next[p] = sent.get(key) });
        }
        done.push(async () => {
          // What was changed here while this ran goes on top.
          const late = all.get(id) || rec, changed = late.dirty !== was;
          if (late.gone) { again = true; return; } // removed meanwhile: the next round tells the repo
          for (const what of SIDE_NAMES) {
            const { out, back } = SIDES[what], a = now[what];
            await putSide(id, what, { a: changed ? back(merge.all(out(held[what].a), out((await readSide(id, what)).a), out(a))) : a, base: a });
          }
          for (const name of loose) if (!decks.picsIn(atOnce.decks.get(id)).has(name)) await dropPicture(id, name);
          await keepRecord(id, { q: changed ? merge.all(rec.q, late.q, q) : q, base: { q, shas: next }, dirty: changed && late.dirty });
        });
      }
      const commit = files.length ? await repo.commit(files, "Update question banks", head) : head;
      // In line with the changes made here, or one that's half written is written over.
      const ends = line.then(async () => { for (const f of done) await f(); });
      line = ends.catch(() => { /* whoever syncs hears */ });
      await ends;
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
      ready: opening, edit: editBank, put: putBank, remove, picture: pictureOf, pictureBytes: (id, name) => shelf.get("pictures", id + "/" + name), aside, keepPicture: (id, name, bytes) => shelf.put("pictures", id + "/" + name, bytes), dropPicture, sync: syncNow,
      list: () => openBanks().map(([id, r]) => ({ id, name: r.q.info.bank.name, n: Object.keys(r.q.questions).length })).sort((a, b) => a.name.localeCompare(b.name)),
      get: (id) => { const r = all.get(id); return r && !r.gone && r.q.info ? r.q : null; },
      answers: async (id) => (await readSide(id, "answers")).a, material: (id) => sideOf(id, "material"), proposals: (id) => sideOf(id, "proposals"), shared: (id) => atOnce.shared.get(id) || SIDES.shared.none(), decks: (id) => atOnce.decks.get(id) || SIDES.decks.none(), fresh: (id) => atOnce.fresh.get(id) || SIDES.fresh.none(), change: changeSide, whole: wholeBank, astray,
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
