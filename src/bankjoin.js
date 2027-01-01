// Joining several people's copies of one question bank, with nothing drawn or
// sent: on window.TaskCenter.bankjoin (and module.exports in Node).
//
// A shared bank is an ordinary bank in everyone's own app. Beside it is
// `shared` (bankstore.js keeps it in shared.json), which says who each thing
// in it is from:
//
//   it      { code: the same in every copy, me, owner, live: its key in groups.js's meta, seen: when What's new was read }
//   people  { <login>: { name } }, everyone who was ever on it
//   marks   { <key>: [who, when, hash] }, who wrote each thing last. A changed thing has another hash, so an edit is noticed
//           wherever it was made: on another device, or by Claude in the repo
//   added   { <question>: [who, when, how] }, and how is "hand", "files" or "claude"
//   recs    what has no place in the bank itself: the others' proposals, reports, and answers to "Same question?"
//   log     the changes, { a, k, who, at, got: when it came here, was }
//   gone    { <question>: { q, a } }, what was removed, to put back
//   on      { <login>: { gist } }, who's on it now beside the owner; pics { <picture>: { gist, key, who } }, where each is (sharedbanks.js)
//   without { material, claude, answers: true }, what the owner didn't share, and { fresh: false } once they did share Claude's new questions; alone { <question>: true }, own proposals kept to oneself
//
// A key is <kind>/<id>. A person sends only what their own marks are on (`sideOf`), and `takeSides` lets the later change of
// two win. Who may do what is checked when a copy is read, so it holds whatever another app sends.
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  const B = inNode ? require("./bank.js") : window.TaskCenter.bank, M = inNode ? require("./material.js") : window.TaskCenter.material;
  const { bareWords, askedWords, asksSame } = inNode ? require("./examread.js") : window.TaskCenter.examRead;
  const { same: alikeAll, plain: isMap } = inNode ? require("./merge.js") : window.TaskCenter.merge;
  const DAY = 864e5, LOG_KEPT = 300, NONE = "-";
  const HOWS = ["hand", "files", "claude"];
  // In the order they're taken: a question needs its exam, and its answer needs the question.
  const KINDS = ["name", "s", "t", "md", "mp", "mt", "q", "w", "c", "i", "g", "d", "a", "p", "y", "me", "mw", "r", "f", "n", "k", "fs", "fq"];
  const OF_QUESTION = ["w", "c", "i", "g", "d", "a"], OWNERS = ["name", "md", "mp"], RECS = ["me", "mw", "r", "f", "n", "k"], OWN = ["me", "mw", "r"];
  const MATERIAL = { md: "docs", mp: "parts", mt: "terms" }, FRESH = { fs: "sets", fq: "qs" }; // FRESH: what fresh.js has
  const SHARES = ["material", "claude", "answers", "fresh"];
  // Which fields of a question go under which kind; the rest go with the question itself.
  const WORDS = ["t", "o", "lead", "was"], GROUP = ["g", "w", "rel", "apart"], PLACE = ["s", "n", "neg", "clin", "gap", "note", "maybe"];
  const LOGGED = { q: "exam", w: "words", c: "topic", i: "pic", a: "answer", name: "name" };

  const blankShared = () => ({ it: {}, people: {}, marks: {}, added: {}, recs: {}, log: {}, gone: {}, without: {}, alone: {}, on: {}, pics: {} });
  const kindIn = (key) => key.slice(0, key.indexOf("/")), idOf = (key) => key.slice(key.indexOf("/") + 1);
  const sortedFields = (v) => (Array.isArray(v) ? v.map(sortedFields) : isMap(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortedFields(v[k])])) : v);
  // A short name for a value, the same whatever order its fields came in.
  function hashOf(v) {
    if (v == null) return NONE;
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (const ch of JSON.stringify(sortedFields(v))) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  const pickFields = (q, fields) => Object.fromEntries(fields.filter((f) => q[f] != null).map((f) => [f, q[f]]));
  const orNone = (o) => (Object.keys(o).length ? o : null);

  // ---- How a question got in ----
  // One typed in has the time it was added in its id; one read from an exam file has a number.
  const typedAt = (k) => { const at = parseInt((/-([a-z0-9]{8})$/.exec(k) || [])[1], 36); return at > 1.6e12 && at < 2.6e12 ? at : 0; };
  const howOf = (shared, k) => (shared.added[k] || [])[2] || (typedAt(k) ? "hand" : "files");
  const adderOf = (shared, k) => (shared.added[k] || [])[0];

  // ---- One thing in a bank, by its key ----
  function valueOf(parts, key) {
    const { questions: f, answers, material, proposals: p, shared } = parts, kind = kindIn(key), id = idOf(key), q = f.questions[id];
    if (kind === "name") return f.info.bank[id];
    if (kind === "s") return f.sittings[id];
    if (kind === "t") return f.topics[id];
    if (MATERIAL[kind]) return material[MATERIAL[kind]][id];
    if (FRESH[kind]) return parts.fresh && parts.fresh[FRESH[kind]][id];
    if (kind === "p") return q && p.claude[id];
    if (kind === "y") return q && (p.whys[id] || {}).by === "claude" ? p.whys[id] : null;
    if (RECS.includes(kind)) {
      const [who, k] = id.split("/");
      if (who !== shared.it.me || !["me", "mw"].includes(kind)) return shared.recs[key];
      if (!f.questions[k] || shared.alone[k]) return null;
      return kind === "me" ? p.me[k] : (p.whys[k] || {}).by === "me" ? p.whys[k] : null;
    }
    if (!q) return null;
    if (kind === "q") return { ...pickFields(q, PLACE), by: shared.added[id] };
    if (kind === "w") return pickFields(q, WORDS);
    if (kind === "g") return orNone(pickFields(q, GROUP));
    if (kind === "c") return q.topic;
    if (kind === "i") return (q.pic || []).length ? q.pic : null;
    return kind === "d" ? q.doubt : answers[id];
  }
  function putValue(parts, key, v) {
    const { questions: f, answers, material, proposals: p, shared } = parts, kind = kindIn(key), id = idOf(key), q = f.questions[id];
    const setOne = (map, k) => { if (v == null) delete map[k]; else map[k] = structuredClone(v); };
    const swap = (fields) => { for (const x of fields) delete q[x]; Object.assign(q, structuredClone(v || {})); };
    if (kind === "name") setOne(f.info.bank, id);
    else if (kind === "s") setOne(f.sittings, id);
    else if (kind === "t") setOne(f.topics, id);
    else if (MATERIAL[kind]) setOne(material[MATERIAL[kind]], id);
    else if (FRESH[kind]) setOne(parts.fresh[FRESH[kind]], id);
    else if (kind === "p") setOne(p.claude, id);
    else if (kind === "y") { if ((p.whys[id] || {}).by !== "me") setOne(p.whys, id); } // an explanation of one's own stays in front
    else if (RECS.includes(kind)) {
      const [who, k] = id.split("/");
      if (who !== shared.it.me || !["me", "mw"].includes(kind)) setOne(shared.recs, key);
      else if (kind === "me") setOne(p.me, k);
      else if (v || (p.whys[k] || {}).by === "me") setOne(p.whys, k);
    } else if (kind === "q") {
      if (v == null) { delete f.questions[id]; delete answers[id]; return; }
      const { by, ...place } = v;
      for (const x of PLACE) if (q) delete q[x];
      f.questions[id] = { ...q, ...structuredClone(place) };
    } else if (kind === "w") swap(WORDS);
    else if (kind === "g") swap(GROUP);
    else if (kind === "c") setOne(q, "topic");
    else if (kind === "i") setOne(q, "pic");
    else if (kind === "d") setOne(q, "doubt");
    else {
      setOne(answers, id);
      const has = B.kindsOf(answers[id]);
      if (has.length) q.has = has;
      else delete q.has;
    }
  }
  const isLeftOut = (shared, kind) => (shared.without.material && MATERIAL[kind]) || (shared.without.claude && (kind === "p" || kind === "y")) || (shared.without.answers && kind === "a") || (!!FRESH[kind] && shared.without.fresh !== false);
  // Every key there's something under. What someone who isn't the owner has of their own beside the shared material isn't in it.
  function keysOf(parts) {
    const { questions: f, material, proposals: p, shared } = parts, { me, owner } = shared.it, out = [];
    const addKeys = (kind, ids) => { if (!isLeftOut(shared, kind)) for (const id of ids) if (valueOf(parts, kind + "/" + id) != null && (me === owner || !(OWNERS.includes(kind) || MATERIAL[kind]) || shared.marks[kind + "/" + id])) out.push(kind + "/" + id); };
    addKeys("name", ["name", "recent"]);
    addKeys("s", Object.keys(f.sittings));
    addKeys("t", Object.keys(f.topics));
    for (const [kind, c] of Object.entries(MATERIAL)) addKeys(kind, Object.keys(material[c]));
    for (const kind of ["q", ...OF_QUESTION]) addKeys(kind, Object.keys(f.questions));
    if (parts.fresh) for (const [kind, c] of Object.entries(FRESH)) addKeys(kind, Object.keys(parts.fresh[c]));
    addKeys("p", Object.keys(p.claude));
    addKeys("y", Object.keys(p.whys));
    addKeys("me", Object.keys(p.me).map((k) => me + "/" + k));
    addKeys("mw", Object.keys(p.whys).map((k) => me + "/" + k));
    for (const key of Object.keys(shared.recs)) addKeys(kindIn(key), [idOf(key)]);
    return out;
  }

  // ---- Who may do what ----
  // Everyone adds, and fixes words, topic and picture. The answer that came with a question, and taking a question away, are for
  // whoever added it and the owner, and so is changing a new question by Claude; the bank's name and the course material are
  // the owner's.
  function isAllowed(shared, who, key, v) {
    const kind = kindIn(key), id = idOf(key);
    if (who === shared.it.me && !shared.it.live) return true; // a copy from a file is one's own
    if (who === shared.it.owner) return !OWN.includes(kind) || id.startsWith(who + "/");
    if (OWNERS.includes(kind)) return false;
    if (OWN.includes(kind)) return id.startsWith(who + "/");
    if (FRESH[kind]) return !shared.marks[key] || shared.marks[key][0] === who;
    return !(kind === "a" || (kind === "q" && v == null)) || !shared.added[id] || adderOf(shared, id) === who;
  }

  // ---- Noticing what was changed here ----
  // `first`: nobody had said anything of it. `had`: it was there. `was`: what it was, or undefined when nobody knows any more.
  function noteChange(parts, key, who, at, now, { first, had, was }, v) {
    const { shared } = parts, kind = kindIn(key), k = idOf(key), a = kind !== "q" ? LOGGED[kind] : v == null ? "gone" : first ? "add" : !had ? "back" : LOGGED.q;
    if (!a) return;
    shared.log[key + "@" + at] = { a, k, who, at, got: now, ...(was !== undefined && kind !== "q" ? { was: structuredClone(was) } : {}) };
    const all = Object.entries(shared.log);
    if (all.length > LOG_KEPT * 1.2) for (const [id] of all.sort((x, y) => x[1].got - y[1].got).slice(0, all.length - LOG_KEPT)) delete shared.log[id];
  }
  const stopMarks = (shared, k) => { for (const kind of OF_QUESTION) delete shared.marks[kind + "/" + k]; };
  // Puts this person's mark on what isn't as it was last marked. `before`: the bank before the change, for what it was; `quiet`
  // keeps it out of the changes. True when something had no right to change, so it has to be read from the others again.
  function markOwn(parts, now, { before, quiet } = {}) {
    const { shared } = parts, { marks, added } = shared, { me } = shared.it, here = keysOf(parts), there = new Set(here);
    let undo = false;
    const markOne = (key, v) => {
      const m = marks[key], kind = kindIn(key), k = idOf(key);
      if (m && !isAllowed(shared, me, key, v)) { delete marks[key]; if (kind === "q") stopMarks(shared, k); undo = true; return; }
      if (kind === "q" && v != null) { delete shared.gone[k]; if (!added[k]) added[k] = [me, typedAt(k) || now, howOf(shared, k)]; v = valueOf(parts, key); }
      const at = Math.max(now, m ? m[1] + 1 : 0), had = !!m && m[2] !== NONE;
      // Putting back someone else's question brings its answer back as theirs.
      marks[key] = [isAllowed(shared, me, key, v) ? me : adderOf(shared, k), at, hashOf(v)];
      if (kind === "q" && v == null) {
        if (before && before.questions.questions[k]) shared.gone[k] = structuredClone({ q: before.questions.questions[k], a: before.answers[k] });
        stopMarks(shared, k);
      }
      // A new question's words and the rest come with it.
      if (!quiet && (m || kind === "q")) noteChange(parts, key, me, at, now, { first: !m, had, was: !had ? null : before ? valueOf(before, key) ?? null : undefined }, v);
    };
    for (const key of here) {
      const v = valueOf(parts, key), m = marks[key];
      if (!m || m[2] !== hashOf(v)) markOne(key, v);
    }
    for (const [key, m] of Object.entries(marks)) {
      const kind = kindIn(key), id = idOf(key);
      if (m[2] === NONE || there.has(key) || !marks[key] || isLeftOut(shared, kind)) continue;
      if (OF_QUESTION.includes(kind) && !parts.questions.questions[id]) continue; // goes with its question
      if (kind === "y" && (parts.proposals.whys[id] || {}).by === "me") continue;
      markOne(key, null);
    }
    return undo;
  }

  // ---- What one person sends, and taking what the others sent ----
  // `members`: who sends for themselves. The owner also passes on what's from anyone else, and a file (`all`) has everything.
  function sentBy(parts, { members = [], all = false } = {}) {
    const { shared } = parts, { me, owner, code } = shared.it, recs = {};
    for (const [key, [who, at]] of Object.entries(shared.marks)) {
      if (isLeftOut(shared, kindIn(key))) continue;
      if (who === me) recs[key] = [valueOf(parts, key) ?? null, at];
      else if (all || (me === owner && !members.includes(who))) recs[key] = [valueOf(parts, key) ?? null, at, who];
    }
    return { v: 1, code, from: me, owner, name: (shared.people[me] || {}).name || "", recs, ...(all || me === owner ? { people: shared.people, without: shared.without } : {}) };
  }
  const ID = /^[\w-]{1,80}$/, LOGIN = /^[a-z0-9-]{1,60}$/, PIC = /^[\w-]{1,60}\.(?:png|jpg|webp)$/;
  const isWords = (s) => typeof s === "string", areWords = (l) => Array.isArray(l) && l.every(isWords), isBy = (b) => Array.isArray(b) && LOGIN.test(b[0]) && Number.isFinite(b[1]) && HOWS.includes(b[2]);
  const isPick = (l) => l == null || (Array.isArray(l) && l.every((n) => Number.isInteger(n) && n >= 0));
  const onlyHas = (v, fields) => isMap(v) && Object.keys(v).every((f) => fields.includes(f));
  const isProposal = (v) => isMap(v) && isPick(v.pick) && (v.text == null || isWords(v.text)) && (v.from == null || areWords(v.from)) && !!((v.pick || []).length || v.text);
  const FITS = {
    name: isWords,
    s: (v) => onlyHas(v, B.FIELDS.sittings) && isWords(v.name),
    t: (v) => onlyHas(v, B.FIELDS.topics) && isWords(v.name),
    md: (v) => isMap(v) && isWords(v.name), mp: isMap, mt: isMap,
    q: (v) => onlyHas(v, [...PLACE, "by"]) && ID.test(v.s) && isBy(v.by) && !B.tells(v.note),
    w: (v) => onlyHas(v, WORDS) && isWords(v.t) && !!v.t.trim() && areWords(v.o) && ![v.t, v.lead, ...v.o].some(B.tells),
    c: (v) => ID.test(v), i: (v) => areWords(v) && v.every((n) => PIC.test(n)),
    g: (v) => onlyHas(v, GROUP) && (v.rel == null || areWords(v.rel)),
    d: (v) => areWords(v) && v.length > 0 && v.every((x) => B.DOUBTS.includes(x)),
    a: (v) => isMap(v) && Array.isArray(v.given) && v.given.length > 0 && v.given.every((g) => isMap(g) && B.FROM.includes(g.from) && isPick(g.pick) && (g.text == null || isWords(g.text))),
    p: isProposal, me: isProposal, y: (v) => isMap(v) && v.by === "claude" && isWords(v.text), mw: (v) => isMap(v) && isWords(v.text),
    r: (v) => isMap(v) && isWords(v.why) && isWords(v.text || ""), f: Number.isFinite, n: (v) => v === true, k: (v) => v === true,
    fs: (v) => isMap(v) && Number.isFinite(v.at) && areWords(v.topics) && isMap(v.left),
    fq: (v) => isMap(v) && ID.test(v.set) && (v.topic == null || ID.test(v.topic)) && [v.t, v.text].every(isWords) && !!v.t.trim() && areWords(v.o) && v.o.length > 1 && areWords(v.wrong) && areWords(v.from) && Number.isInteger(v.pick) && v.pick >= 0 && v.pick < v.o.length,
  };
  function isKey(key) {
    const kind = kindIn(key), ids = idOf(key).split(OWN.includes(kind) || kind === "mw" ? "/" : "|");
    return KINDS.includes(kind) && ids.length === (["me", "mw", "r", "n", "k"].includes(kind) ? 2 : 1) && ids.every((x) => ID.test(x));
  }
  const winsOver = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]); // [when, who]
  // A link in someone's words to material that isn't here is only words.
  const noLooseLinks = (v, m) => ({ ...v, ...(v.text ? { text: v.text.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, (all, w, to) => (m.terms[to] || m.parts[to] ? all : w)) } : {}), ...(v.from ? { from: v.from.filter((p) => m.parts[p]) } : {}) });

  // Gives { changed, again }: again when something rests on what hasn't come yet, so everyone is to be read once more.
  function takeSides(parts, sides, now, { quiet } = {}) {
    const { shared } = parts, { marks, added } = shared, { owner, me } = shared.it, best = new Map();
    let changed = false, again = false;
    for (const { side, from } of sides) {
      const trusted = !from || from === owner; // a file has no sender, and the owner passes on what others left
      if (trusted && side.people) for (const [p, x] of Object.entries(side.people)) if (LOGIN.test(p) && isMap(x) && !(shared.people[p] || {}).name) { shared.people[p] = { name: String(x.name || p).slice(0, 40) }; changed = true; }
      if (trusted && me !== owner && side.without && !alikeAll(shared.without, side.without)) { shared.without = pickFields(side.without, SHARES); changed = true; }
      const said = from && String(side.name || from).slice(0, 40);
      if (from && (shared.people[from] || {}).name !== said) { shared.people[from] = { name: said }; changed = true; }
      for (const [key, rec] of Object.entries(side.recs || {})) {
        if (!Array.isArray(rec)) continue;
        const [v, at, whose] = rec, who = trusted && LOGIN.test(whose || "") ? whose : from || side.from, m = marks[key], b = best.get(key);
        if (!isKey(key) || !Number.isFinite(at) || at > now + DAY || !LOGIN.test(who || "") || isLeftOut(shared, kindIn(key)) || !(v === null || FITS[kindIn(key)](v))) continue;
        if ((m && !winsOver([at, who], [m[1], m[0]])) || (b && !winsOver([at, who], [b.at, b.who]))) continue;
        best.set(key, { v, at, who });
      }
    }
    const kindTurn = (key) => KINDS.indexOf(kindIn(key)), f = parts.questions;
    for (const key of [...best.keys()].sort((a, b) => kindTurn(a) - kindTurn(b))) {
      const { at, who } = best.get(key), kind = kindIn(key), id = idOf(key), m = marks[key];
      let { v } = best.get(key);
      if (kind === "q" && v && !f.questions[id]) {
        const w = best.get("w/" + id);
        if (!w || !w.v || !f.sittings[v.s]) { again = true; continue; }
        if (!added[id]) added[id] = v.by;
      } else if (OF_QUESTION.includes(kind) && !f.questions[id]) {
        if (!(marks["q/" + id] || [])[2]) again = true;
        continue;
      }
      if (!isAllowed(shared, who, key, v)) continue;
      if (kind === "q" && v) {
        if (!f.sittings[v.s]) { again = true; continue; }
        v = { ...v, by: added[id] };
        if (v.maybe && !f.sittings[v.maybe.s]) delete v.maybe;
      }
      if (kind === "w" && !v) continue;
      if (kind === "c" && v && !f.topics[v]) { again = true; continue; }
      if (kind === "s" && !v && Object.values(f.questions).some((q) => q.s === id)) continue;
      if (kind === "t" && !v && Object.values(f.questions).some((q) => q.topic === id)) continue;
      if (FRESH[kind] && !parts.fresh) continue;
      if (["p", "y", "me", "mw", "fq"].includes(kind) && v) v = noLooseLinks(v, parts.material);
      const had = !!m && m[2] !== NONE, was = had ? valueOf(parts, key) ?? null : null;
      if (kind === "q" && !v) {
        if (f.questions[id]) shared.gone[id] = structuredClone({ q: f.questions[id], a: parts.answers[id] });
        stopMarks(shared, id);
      }
      putValue(parts, key, v);
      if (kind === "q" && v && shared.gone[id]) {
        if (shared.gone[id].a) { putValue(parts, "a/" + id, shared.gone[id].a); marks["a/" + id] = [adderOf(shared, id), at, hashOf(shared.gone[id].a)]; }
        delete shared.gone[id];
      }
      marks[key] = [who, at, hashOf(kind === "y" || (OWN.includes(kind) && id.startsWith(me + "/")) ? v : valueOf(parts, key))];
      if (!quiet && (m || kind === "q")) noteChange(parts, key, who, at, now, { first: !m, had, was }, v);
      changed = true;
    }
    if (changed) joinTwins(parts);
    return { changed, again };
  }

  // ---- The same question from two people ----
  const wordsKey = (q) => bareWords(q.t) + "|" + q.o.map(bareWords).sort().join("|");
  const pairKey = (kind, a, b) => kind + "/" + [a, b].sort().join("|");
  const rightWords = (q, a) => (B.rightOf(a) || []).map((n) => bareWords(q.o[n] || ""));
  // What every app works out by itself has the same mark in all of them, from when its questions were last changed. So it's older
  // than whatever a person does about it, on any device.
  function markAlike(parts, key, ids) {
    const { marks, it } = parts.shared, at = Math.max(...ids.flatMap((id) => ["q/", "w/", "a/"].map((k) => (marks[k + id] || [0, 0])[1])), marks[key] ? marks[key][1] + 1 : 0);
    marks[key] = [it.owner, at, hashOf(valueOf(parts, key))];
  }
  // Word for word the same is one question. Every app works it out alike, so they agree without asking. Two that came with
  // different answers wait under Check the questions, once.
  function joinTwins(parts) {
    const { questions: { questions }, answers, shared } = parts, by = new Map();
    for (const id of Object.keys(questions).sort()) { const k = wordsKey(questions[id]); if (!questions[id].apart) by.set(k, [...(by.get(k) || []), id]); }
    for (const ids of by.values()) {
      if (new Set(ids.map((id) => adderOf(shared, id))).size < 2) continue;
      const own = new Map(Object.keys(questions).map((id) => [id, questions[id].g]));
      sameQuestion(questions, ids);
      for (const [id, g] of own) if (questions[id].g !== g) markAlike(parts, "g/" + id, ids);
      for (const [i, a] of ids.entries()) for (const b of ids.slice(i + 1)) {
        const x = rightWords(questions[a], answers[a]), y = rightWords(questions[b], answers[b]), key = pairKey("k", a, b);
        if (adderOf(shared, a) === adderOf(shared, b) || shared.recs[key] || !x.length || !y.length || x.some((s) => y.includes(s))) continue;
        shared.recs[key] = true;
        markAlike(parts, key, [a, b]);
        for (const id of [a, b]) { questions[id].doubt = [...new Set([...(questions[id].doubt || []), "clash"])]; markAlike(parts, "d/" + id, [a, b]); }
      }
    }
  }
  // Puts the questions in one repeat group, with everything that's already in a group with one of them.
  function sameQuestion(questions, ids) {
    const groups = [...new Set(ids.map((id) => questions[id].g).filter(Boolean))].sort(), g = groups[0] || "g-" + [...ids].sort()[0];
    for (const [id, q] of Object.entries(questions)) if (ids.includes(id) || groups.includes(q.g)) q.g = g;
  }
  // Pairs from two people that may be one question: [{ a, b }], the closest first. `may` leaves out what can't be shown.
  function closePairs(parts, may = () => true) {
    const { questions: { questions }, shared } = parts, by = new Map(), out = [];
    for (const [id, q] of Object.entries(questions)) {
      if (!may({ ...q, id })) continue;
      const who = adderOf(shared, id);
      by.set(who, [...(by.get(who) || []), { id, q, words: askedWords(q) }]);
    }
    const lists = [...by.values()];
    for (const [i, list] of lists.entries()) for (const x of list) for (const y of lists.slice(i + 1).flat()) {
      if ((x.q.g && x.q.g === y.q.g) || shared.recs[pairKey("n", x.id, y.id)]) continue;
      const near = asksSame(x.words, y.words);
      if (near) out.push({ a: x.id, b: y.id, near });
    }
    return out.sort((x, y) => y.near - x.near);
  }

  // ---- What the pages ask ----
  // The changes, newest first, without those about a question `may` leaves out.
  const changesIn = (parts, may = () => true) => Object.entries(parts.shared.log).map(([id, x]) => ({ ...x, id })).filter((x) => ["name", "joined", "left"].includes(x.a) || may({ ...(parts.questions.questions[x.k] || (parts.shared.gone[x.k] || {}).q), id: x.k })).sort((a, b) => b.got - a.got || b.at - a.at);
  // The questions others added since `seen`.
  const newIn = (parts, seen, may) => [...new Set(changesIn(parts, may).filter((x) => x.a === "add" && x.who !== parts.shared.it.me && x.got > seen && parts.questions.questions[x.k]).map((x) => x.k))];
  // The reports nobody answered yet, by question: Map of its id to [{ who, why, text, at }]. A later fix of its words answers one too.
  function reportsIn({ questions: { questions }, shared }) {
    const out = new Map();
    for (const [key, v] of Object.entries(shared.recs)) {
      if (kindIn(key) !== "r") continue;
      const [who, k] = idOf(key).split("/"), at = (shared.marks[key] || [0, 0])[1], fixed = (shared.marks["w/" + k] || [0, 0])[1];
      if (questions[k] && at > (shared.recs["f/" + k] || 0) && at > fixed) out.set(k, [...(out.get(k) || []), { ...v, who, at }]);
    }
    return out;
  }
  // What the others reported about a term, an explanation, a proposal or a new question of Claude's, whose key (mistakes.js) stands in place of a
  // question: [{ who, key, why, text, at, is }].
  const mistakesIn = (shared) => Object.entries(shared.recs).filter(([key]) => kindIn(key) === "r" && /^[typm]_/.test(idOf(key).split("/")[1]) && idOf(key).split("/")[0] !== shared.it.me).map(([key, v]) => { const [who, k] = idOf(key).split("/"); return { ...v, who, key: k }; });
  // What the others proposed for a question: [{ who, pick, text, at }].
  const proposedBy = (shared, k, kind = "me") => Object.entries(shared.recs).filter(([key]) => kindIn(key) === kind && idOf(key).split("/")[1] === k).map(([key, v]) => ({ ...v, who: idOf(key).split("/")[0] }));

  // ---- Starting, and starting over ----
  // The bank's `without`, from what was ticked. Claude's new questions are shared only when someone says so, also in a bank that
  // was shared before there were any.
  const withoutOf = (what) => ({ ...Object.fromEntries(["material", "claude", "answers"].filter((x) => what[x] === false).map((x) => [x, true])), ...(what.fresh ? { fresh: false } : {}) });
  // Makes a bank ready to be shared by `me`. Everything in it so far is theirs.
  function startShared(parts, { code, me, name, without = {}, keepMine = false }, now) {
    parts.shared = { ...blankShared(), it: { code, me, owner: me, seen: now }, people: { [me]: { name } }, without };
    if (keepMine) for (const k of new Set([...Object.keys(parts.proposals.me), ...Object.keys(parts.proposals.whys)])) parts.shared.alone[k] = true;
    markOwn(parts, now, { quiet: true });
  }
  // A person who had shared only by file has a GitHub name from now on.
  function renamePerson(shared, from, to) {
    if (from === to) return;
    const its = (map) => Object.fromEntries(Object.entries(map).map(([key, v]) => (OWN.concat("mw").includes(kindIn(key)) && idOf(key).startsWith(from + "/") ? [kindIn(key) + "/" + to + idOf(key).slice(from.length), v] : [key, v])));
    for (const f of ["me", "owner"]) if (shared.it[f] === from) shared.it[f] = to;
    shared.people[to] = { ...shared.people[from], ...shared.people[to] };
    delete shared.people[from];
    shared.marks = its(shared.marks);
    shared.recs = its(shared.recs);
    for (const map of [shared.marks, shared.added]) for (const [k, x] of Object.entries(map)) if (x[0] === from) map[k] = [to, ...x.slice(1)];
    for (const x of Object.values(shared.log)) if (x.who === from) x.who = to;
  }

  const api = { HOWS, blankShared, hashOf, howOf, adderOf, typedAt, valueOf, putValue, mayChange: isAllowed, markOwn, sideOf: sentBy, takeSides, pairKey, sameQuestion, closePairs, changesIn, newIn, reportsIn, mistakesIn, proposedBy, withoutOf, startShared, renamePerson };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.bankjoin = api; }
  if (inNode) module.exports = api;
})();
