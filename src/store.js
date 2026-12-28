// The tasks on this device: every collection, in localStorage, on
// window.TaskCenter.createStore. The app works from here whether or not
// it's online or connected; sync.js moves changes to and from the repo.
//
//   store.doc("items/a1").get() / .set(doc) / .delete() / .onSnapshot(f)
//   store.collection("items").onSnapshot(f)   f({ docs }), now and on every change
//   store.all()                               { items: { a1: doc }, ticks: {...}, ... }
//   store.replace(next)                       what a sync or a restore puts in
//   store.onEdit(f)                           f({ c, was, now }) after a change made here
(function () {
  const COLLECTIONS = ["items", "ticks", "meta", "awaiting", "skipped", "past", "exams", "practice"];

  // What's in `from` and safe to keep: known collections of plain objects.
  function tidy(from) {
    const out = {};
    for (const c of COLLECTIONS) {
      out[c] = {};
      const docs = from && from[c];
      if (!docs || typeof docs !== "object" || Array.isArray(docs)) continue;
      for (const id of Object.keys(docs)) {
        const d = docs[id];
        if (id !== "__proto__" && d && typeof d === "object" && !Array.isArray(d)) out[c][id] = d;
      }
    }
    return out;
  }

  function createStore({ key, storage = window.localStorage, merge = window.TaskCenter.merge }) {
    const load = () => {
      try { return tidy(JSON.parse(storage.getItem(key) || "{}")); } catch (e) { return tidy({}); }
    };
    let data = load();
    const subs = [], editors = [];

    const snap = (id, v) => ({ id, exists: v !== undefined, data: () => structuredClone(v) });
    const list = (c) => ({ docs: Object.keys(data[c] || {}).map((id) => snap(id, data[c][id])) });
    const tell = (names) => { for (const s of subs) if (names.includes(s.c)) queueMicrotask(s.f); };

    // Saved first, so a full or blocked storage is an error the caller sees
    // and the page never shows what wasn't kept.
    function keep(next) {
      storage.setItem(key, JSON.stringify(next));
      data = next;
    }
    function edit(c, id, v) {
      const docs = { ...(data[c] || {}) }, was = docs[id];
      if (v === undefined) delete docs[id];
      else docs[id] = structuredClone(v);
      keep({ ...data, [c]: docs });
      tell([c]);
      for (const f of editors) f({ c, was, now: docs[id] });
    }
    function watch(c, f) {
      subs.push({ c, f });
      queueMicrotask(f);
    }
    function replace(next) {
      const was = data;
      keep(tidy(next));
      tell(COLLECTIONS.filter((c) => !merge.same(was[c], data[c])));
    }

    // Another tab of the app wrote: show it here too.
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      data = load();
      tell(COLLECTIONS);
    });

    return {
      doc(path) {
        const at = path.indexOf("/"), c = path.slice(0, at), id = path.slice(at + 1);
        const now = () => snap(id, data[c] && data[c][id]);
        return {
          get: async () => now(),
          set: async (v) => edit(c, id, v),
          delete: async () => edit(c, id, undefined),
          onSnapshot: (f) => watch(c, () => f(now())),
        };
      },
      collection: (c) => ({ onSnapshot: (f) => watch(c, () => f(list(c))) }),
      all: () => data,
      replace,
      onEdit: (f) => { editors.push(f); },
    };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createStore = createStore;
  window.TaskCenter.tidy = tidy;
})();
