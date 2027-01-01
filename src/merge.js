// Three-way merging, for two devices that changed tasks at once: on
// window.TaskCenter.merge (and module.exports in Node). `base` is what
// both last agreed on, `mine` this device, `theirs` the repo.
//
// A task only one side changed takes that side. One both changed is
// merged field by field, and this device wins a field both changed. A
// task one side removed and the other changed stays: a change is never
// lost to a removal. With no base (a device joining), the repo wins.
// A flashcard both reviewed takes the later review whole: half of each would be a card nobody rated.
// A day's practice (progress.js) that both began is both together, not the repo's.
(function () {
  const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  function same(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
    if (!plain(a) || !plain(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
  }

  function fields(base, mine, theirs) {
    if (same(mine, theirs) || same(theirs, base)) return mine;
    if (same(mine, base)) return theirs;
    if (!plain(mine) || !plain(theirs)) return mine;
    const from = plain(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = fields(from[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  const REVIEW = ["s", "d", "at", "g", "n", "x", "since"];
  function laterCard(base, mine, theirs) {
    const out = fields(base, mine, theirs), late = (mine.at || "") >= (theirs.at || "") ? mine : theirs;
    for (const k of REVIEW) if (late[k] === undefined) delete out[k]; else out[k] = late[k];
    return out;
  }

  function doc(base, mine, theirs, isCard, isDay) {
    if (same(mine, theirs) || same(theirs, base)) return mine;
    if (same(mine, base)) return theirs;
    if (mine === undefined || theirs === undefined) return mine === undefined ? theirs : mine;
    if (isCard) return laterCard(base, mine, theirs);
    return base === undefined && !isDay ? theirs : fields(base, mine, theirs);
  }

  // Everything the store holds: { collection: { id: doc } }.
  function all(base, mine, theirs) {
    const out = {};
    for (const c of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const b = base[c] || {}, m = mine[c] || {}, t = theirs[c] || {};
      out[c] = {};
      for (const id of new Set([...Object.keys(t), ...Object.keys(m)])) {
        const v = doc(b[id], m[id], t[id], c === "practice" && id.startsWith("c:"), c === "practice" && id.startsWith("l:"));
        if (v !== undefined) out[c][id] = v;
      }
    }
    return out;
  }

  const api = { same, all, plain };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.merge = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
