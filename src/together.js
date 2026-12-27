// A group board as every person on it holds it, and how the copies become
// one, on window.TaskCenter.together. Nobody owns the order of changes, so
// each field of each task carries when it was set, and the latest wins:
//
//   { "items/<id>": { "<field>": [value, time] }, "ticks/<id>": ...,
//     "people/<login>": { name, gist }, "board/it": { name, icon, tags, cats, last } }
//
// A field inside another, like a subtask's title, is a field of its own
// ("subtasks\n<id>\ntitle"), so two people can change one task's subtasks. A
// field taken off is null. A task taken off has `gone`, and a change made
// after that brings it back.
//
// The copies come from other people, so what's read is checked field by
// field (KINDS): a broken one is left out, and one the app doesn't know is
// carried along untouched, never drawn.
(function () {
  const IN = "\n", KEEP_GONE = 90 * 864e5;
  const { same, plain } = window.TaskCenter.merge;

  const isText = (v) => typeof v === "string", isNumber = (v) => typeof v === "number" && Number.isFinite(v);
  const day = (v) => isText(v) && /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?Z?)?$/.test(v) && !isNaN(new Date(v));
  const texts = (v) => Array.isArray(v) && v.every(isText);
  const KINDS = {
    items: { title: isText, type: isText, tags: texts, course: isText, due: day, repeat: isText, repeatDay: isNumber, lastDone: day, prio: isNumber, note: isText, takes: isText, url: isText, opens: day, heldAt: day, waitingFor: isText, added: day, status: isText, who: { "*": (v) => v === true }, subtasks: { "*": { title: isText, n: isNumber, done: day } } },
    ticks: { done: (v) => v === true, at: day, by: isText },
    people: { name: isText, gist: isText },
    board: { name: isText, icon: isText, tags: { "*": (v) => v === false || isNumber(v) }, cats: { "*": (v) => v === false || isNumber(v) }, last: texts },
  };
  const fieldsFor = (id) => KINDS[id.slice(0, id.indexOf("/"))];
  const safe = (path) => !path.split(IN).includes("__proto__");

  // What a field's value has to be, or undefined for one this version doesn't know.
  function check(kind, path) {
    let k = kind;
    for (const part of path.split(IN)) k = k && typeof k === "object" ? (Object.hasOwn(k, part) ? k[part] : k["*"]) : undefined;
    return typeof k === "function" ? k : undefined;
  }
  function fieldsOf(doc, kind, at = "", out = {}) {
    for (const [k, v] of Object.entries(doc)) {
      const path = at + k, ok = check(kind, path);
      if (ok) { if (ok(v)) out[path] = v; }
      else if (plain(v)) fieldsOf(v, kind, path + IN, out);
    }
    return out;
  }

  // When everything in it was set, at the latest.
  const latest = (docs) => Math.max(0, ...Object.values(docs).flatMap((d) => Object.values(d).map(([, t]) => t)));

  // Writes one doc at the time `at`, or takes it off when there's no `doc`. False when nothing changed.
  function putDoc(docs, id, doc, at) {
    const was = docs[id] || {}, now = { ...was };
    if (!doc) {
      if (!shown(docs, id)) return false;
      now.gone = [true, at];
    } else {
      const next = fieldsOf(doc, fieldsFor(id)), back = !shown(docs, id);
      for (const path of Object.keys(next)) if (back || !was[path] || !same(was[path][0], next[path])) now[path] = [next[path], at];
      for (const path of Object.keys(was)) if (path !== "gone" && check(fieldsFor(id), path) && !(path in next) && was[path][0] !== null) now[path] = [null, at];
    }
    if (same(was, now)) return false;
    docs[id] = now;
    return true;
  }

  // One doc as the app uses it, or null when it's gone or was never there.
  function shown(docs, id) {
    const doc = docs[id];
    if (!doc) return null;
    const { gone, ...fields } = doc;
    if (gone && gone[0] && Object.values(fields).every(([, t]) => t <= gone[1])) return null;
    const out = {};
    for (const [path, [v]] of Object.entries(fields)) {
      const ok = check(fieldsFor(id), path);
      if (!ok || !ok(v)) continue;
      const parts = path.split(IN), last = parts.pop();
      let o = out;
      for (const p of parts) o = Object.hasOwn(o, p) ? o[p] : (o[p] = {});
      o[last] = v;
    }
    return out;
  }
  // Every one of a collection: { <id>: doc }.
  function listOf(docs, c) {
    const out = {};
    for (const id of Object.keys(docs)) if (id.startsWith(c + "/")) {
      const d = shown(docs, id);
      if (d) out[id.slice(c.length + 1)] = d;
    }
    return out;
  }

  // The later of two entries. At the very same moment every copy has to pick the same one.
  const isLater = (a, b) => b[1] > a[1] || (b[1] === a[1] && JSON.stringify(b[0]) > JSON.stringify(a[0]));
  // Brings someone's copy into this one. True when that changed anything.
  function mix(docs, from) {
    let changed = false;
    if (!plain(from)) return changed;
    for (const [id, doc] of Object.entries(from)) {
      if (!plain(doc) || !Object.hasOwn(KINDS, id.slice(0, id.indexOf("/"))) || id.endsWith("/__proto__")) continue;
      const mine = docs[id] || {}, next = { ...mine }, over = mine.gone && Object.keys(mine).length === 1 ? mine.gone[1] : -1; // tidied away here
      for (const [path, e] of Object.entries(doc)) {
        if (!safe(path) || !Array.isArray(e) || e.length !== 2 || !isNumber(e[1]) || e[1] <= over) continue;
        if (!next[path] || isLater(next[path], e)) next[path] = e;
      }
      if (same(mine, next)) continue;
      docs[id] = next;
      changed = true;
    }
    return changed;
  }
  // What was taken off long ago keeps only the note that it was.
  function tidyGone(docs, now) {
    for (const [id, d] of Object.entries(docs))
      if (d.gone && Object.keys(d).length > 1 && d.gone[1] < now - KEEP_GONE && !shown(docs, id)) docs[id] = { gone: d.gone };
  }

  window.TaskCenter.together = { put: putDoc, shown, list: listOf, mix, latest, tidyGone };
})();
