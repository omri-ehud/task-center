// Question banks that a few people use together, on
// window.TaskCenter.createSharedBanks. bankjoin.js makes everyone's copies
// one; this file gets them from person to person, the way groups.js does for
// boards and through the same public gist (HELLO there). Its messages:
//   { k: "bank", board, id, name, n, who, key, gist, at }  you're asked to a bank, and this is its key now
//   { k: "bankjoined", board, who, gist }                  I pressed Join
//   { k: "out", board }                                    you're no longer on it
// `board` is the key the bank has among groups.js's keys, `id` its id here. An app from before this ignores the first two.
//
// Each person keeps one secret gist per bank with what they added and changed (bankjoin.js `sideOf`), packed and locked, and
// secret gists with the pictures, each under a key of its own that's in the packed part. The bank everyone's copies add up
// to is in each person's own bankstore.js, so leaving or stopping takes nothing away.
//
// The person's own part syncs between their devices in meta/groups:
//   banks: { <key>: { id, owner, at: the owner's gist, gist, keys: [newest first], asked: { <login>: when },
//            in: { <login>: { at, gist } }, out: no longer on it, got: it arrived } }
(function () {
  const SENT = "task-center.sharedbanks", FILE = "bank.txt", FORMAT = 1;
  const KEYS_KEPT = 4, LEFT_FOR = 30 * 864e5, MOST = 9e5, PICS_IN_ONE = 6e5; // GitHub cuts a gist's file at about a million letters

  function createSharedBanks({ groups, banks, storage = window.localStorage, clock = Date.now }) {
    const { locks, bankjoin: J } = window.TaskCenter;
    let link; // what groups.js lends: its side of meta, its way to GitHub
    const sharedOf = () => link.ownSide().banks || {};
    const keyFor = (id) => Object.keys(sharedOf()).find((k) => sharedOf()[k].id === id && !sharedOf()[k].out);
    const invites = new Map(), trouble = new Map(), views = new Map(), subs = [];
    const tellPages = () => { for (const f of subs) f(); };
    // What was sent last from this device, so the same isn't sent again.
    let sent = {};
    try { sent = JSON.parse(storage.getItem(SENT)) || {}; } catch (e) { /* it's sent once more */ }
    const keepSent = (k, sig) => { sent = { ...sent, [k]: sig }; try { storage.setItem(SENT, JSON.stringify(sent)); } catch (e) { /* full: it's sent once more next time */ } };
    const empty = () => ({ questions: { info: { bank: { name: "", format: window.TaskCenter.bank.FORMAT } }, sittings: {}, topics: {}, questions: {} }, answers: {}, material: { docs: {}, parts: {}, terms: {} }, proposals: { me: {}, claude: {}, whys: {} }, shared: J.blankShared(), fresh: window.TaskCenter.fresh.blank() });
    async function wholeOf(id) {
      const [answers, material, proposals] = await Promise.all([banks.answers(id), banks.material(id), banks.proposals(id)]);
      return { questions: banks.get(id), answers, material, proposals, shared: banks.shared(id), fresh: banks.fresh(id) };
    }

    // ---- Reading the others ----
    const ways = new Map(); // a bank: the gists it was read from, to read them whole again
    const readAfresh = (k) => { for (const p of ways.get(k) || []) link.forgetRead(p); };
    async function readFrom(k, login, gist) {
      if (!/^\w+$/.test(gist || "")) return null; // someone else wrote it, so it may not lead anywhere but to a gist
      const path = "/gists/" + gist, r = await link.getFresh(path);
      ways.set(k, new Set([...(ways.get(k) || []), path]));
      if (!r || r.same || link.ownerOf(r.data) !== login || !r.data.files[FILE]) return null;
      const text = link.content(r.data.files[FILE]);
      for (const key of sharedOf()[k].keys) {
        let side;
        try { side = await locks.unpack(await locks.openBytes(key, text)); } catch (e) { continue; } // an older or a newer key
        if (side.v > FORMAT) throw link.failure("tooold");
        return { side, from: login };
      }
      return null;
    }
    async function getPictures(id, names, pics) {
      const from = new Map();
      for (const name of names) if (pics[name] && !(await banks.pictureBytes(id, name))) from.set(pics[name].gist, [...(from.get(pics[name].gist) || []), name]);
      for (const [gist, its] of from) {
        const r = /^\w+$/.test(gist) && (await link.api("GET", "/gists/" + gist));
        for (const name of its) {
          const file = r && r.data.files[name + ".txt"];
          if (!file) continue;
          try { await banks.keepPicture(id, name, await locks.openBytes(pics[name].key, link.content(file))); } catch (e) { /* it says it isn't here, and is looked for again */ }
        }
      }
    }
    const picturesIn = (parts) => [...new Set(Object.values(parts.questions.questions).flatMap((q) => q.pic || []))];

    async function readBank(k) {
      const b = sharedOf()[k], { login, name } = link.ownSide(), here = !!banks.get(b.id), mine = b.owner === login, sides = [];
      if (banks.astray.delete(b.id)) readAfresh(k);
      const was = here ? banks.shared(b.id) : J.blankShared(), on = mine ? Object.fromEntries(Object.entries(b.in || {}).map(([p, x]) => [p, { gist: x.gist }])) : { ...was.on };
      if (!mine) {
        const first = await readFrom(k, b.owner, b.at);
        if (first) {
          sides.push(first);
          for (const p of Object.keys(on)) delete on[p];
          for (const [p, gist] of Object.entries(first.side.on || {})) if (typeof gist === "string") on[p] = { gist };
        }
        if (!here && !first) return;
      }
      for (const [p, x] of Object.entries(on)) if (p !== login) { const s = await readFrom(k, p, x.gist); if (s) sides.push(s); }
      const left = sides.filter((s) => s.side.left).map((s) => s.from), changedOn = JSON.stringify(on) !== JSON.stringify(was.on || {});
      if (!sides.length && !changedOn && here) return getPictures(b.id, picturesIn(await wholeOf(b.id)), was.pics || {});
      const now = clock();
      let again = false;
      const takeAll = (parts) => {
        const { shared } = parts;
        Object.assign(shared.it, { code: k, live: k, me: login, owner: b.owner });
        if (!shared.it.seen) shared.it.seen = now;
        shared.people[login] = { name };
        if (J.markOwn(parts, now)) again = true;
        const got = J.takeSides(parts, sides, now, { quiet: !here });
        for (const { side, from } of sides) for (const [pic, [gist, key]] of Object.entries(side.pics || {})) {
          const had = shared.pics[pic];
          if (!had || (had.who !== login && !on[had.who] && had.who !== b.owner)) shared.pics[pic] = { gist: String(gist), key: String(key), who: from };
        }
        if (here) for (const [a, ps] of [["joined", Object.keys(on).filter((p) => !shared.on[p])], ["left", Object.keys(shared.on).filter((p) => !on[p])]]) for (const p of ps) if (p !== login) shared.log[a + "/" + p + "@" + now] = { a, k: "", who: p, at: now, got: now };
        shared.on = on;
        again = again || got.again;
      };
      if (here) await banks.whole(b.id, takeAll);
      else {
        const parts = empty();
        takeAll(parts);
        if (!parts.questions.info.bank.name) return; // only a part of it came
        await getPictures(b.id, picturesIn(parts), parts.shared.pics);
        await banks.put(b.id, parts);
        await link.change((n) => { n.banks[k].got = true; });
      }
      if (again) readAfresh(k);
      if (here) { const parts = await wholeOf(b.id); await getPictures(b.id, picturesIn(parts), parts.shared.pics); }
      // Someone who left still has the key, so the bank gets a new one.
      if (mine && left.length) await newBankKey(k, (x) => { for (const p of left) delete x.in[p]; });
      tellPages();
    }

    // ---- Sending one's own ----
    async function sendPictures(id, parts, members) {
      const { shared } = parts, { me } = shared.it, own = Object.entries(parts.questions.questions).filter(([k]) => { const m = shared.marks["i/" + k]; return m && (m[0] === me || (me === shared.it.owner && !members.includes(m[0]))); }).flatMap(([, q]) => q.pic || []);
      const add = {}, files = [];
      for (const name of new Set(own)) {
        const had = shared.pics[name], bytes = (!had || (!had.big && !members.includes(had.who))) && (await banks.pictureBytes(id, name));
        if (!bytes) continue;
        const key = locks.newKey(), content = await locks.lockBytes(key, bytes);
        if (content.length > MOST) add[name] = { big: true, who: me };
        else files.push({ name, key, content });
      }
      while (files.length) {
        const some = {}, its = [];
        for (let size = 0; files.length && (!its.length || size + files[0].content.length < PICS_IN_ONE); ) { const f = files.shift(); size += f.content.length; its.push(f); some[f.name + ".txt"] = { content: f.content }; }
        const r = await link.api("POST", "/gists", { body: { files: some, public: false, description: "Task Center question bank pictures, locked" } });
        if (!r) throw link.failure("auth");
        for (const f of its) add[f.name] = { gist: r.data.id, key: f.key, who: me };
      }
      if (Object.keys(add).length) await banks.change(id, "shared", (s) => { Object.assign(s.pics, add); });
    }
    async function writeBank(k, more = {}) {
      const b = sharedOf()[k], { login } = link.ownSide(), members = [b.owner, ...Object.keys(banks.shared(b.id).on)];
      if (!more.left) await sendPictures(b.id, await wholeOf(b.id), members);
      const parts = await wholeOf(b.id), { shared } = parts, side = { ...J.sideOf(parts, { members }), pics: Object.fromEntries(Object.entries(shared.pics).filter(([, x]) => x.who === login && !x.big).map(([name, x]) => [name, [x.gist, x.key]])), ...more };
      if (b.owner === login) side.on = Object.fromEntries(Object.entries(b.in || {}).map(([p, x]) => [p, x.gist]));
      const sig = J.hashOf([side, b.keys[0]]);
      if (b.gist && sent[k] === sig) return;
      const content = await locks.lockBytes(b.keys[0], await locks.pack(side));
      if (content.length > MOST) throw link.failure("big");
      const body = { files: { [FILE]: { content } } };
      if (!b.gist || !(await link.api("PATCH", "/gists/" + b.gist, { body }))) {
        const r = await link.api("POST", "/gists", { body: { ...body, public: false, description: "Task Center question bank, locked" } });
        if (!r) throw link.failure("auth");
        await link.change((n) => { Object.assign(n.banks[k], { gist: r.data.id }, b.owner === login ? { at: r.data.id } : {}); });
      }
      keepSent(k, sig);
    }
    const newBankKey = (k, also) => link.change((n) => {
      const x = n.banks[k];
      x.keys = [locks.newKey(), ...x.keys].slice(0, KEYS_KEPT);
      also(x, n);
    });
    async function bankRound() {
      await banks.ready;
      for (const k of Object.keys(sharedOf())) {
        const b = sharedOf()[k], here = banks.get(b.id), { login } = link.ownSide();
        // One that isn't here yet comes with the person's own sync first, when another device of theirs has it.
        if (b.out || (!here && (b.got || b.owner === login)) || (here && banks.shared(b.id).it.live !== k)) continue;
        try {
          await readBank(k);
          if (banks.get(b.id)) await writeBank(k);
          if (trouble.delete(k)) tellPages();
        } catch (e) {
          if (trouble.get(k) !== (e.kind || "error")) { trouble.set(k, e.kind || "error"); tellPages(); }
          readAfresh(k);
          if (!["big", "tooold"].includes(e.kind)) throw e;
        }
      }
    }

    // ---- What people say to each other ----
    function bankMessages() {
      const { login, name } = link.ownSide(), out = [];
      for (const [k, b] of Object.entries(sharedOf())) {
        const file = banks.get(b.id);
        if (!b.gist || b.out || !file) continue;
        if (b.owner !== login) out.push([b.owner, { k: "bankjoined", board: k, who: name, gist: b.gist }]);
        else for (const p of Object.keys({ ...b.asked, ...b.in })) out.push([p, { k: "bank", board: k, id: b.id, name: file.info.bank.name, who: name, key: b.keys[0], gist: b.gist, at: (b.asked || {})[p] || b.in[p].at }]);
      }
      return out;
    }
    const bankPeople = () => Object.values(sharedOf()).flatMap((b) => [b.owner, ...Object.keys(b.asked || {}), ...Object.keys(b.in || {})]);
    // Everything one person says now: an invitation that isn't in it any more is off.
    function heard(from, all) {
      for (const [k, i] of invites) if (i.from === from && !all.some((m) => m.k === "bank" && m.board === k)) { invites.delete(k); tellPages(); }
    }
    async function hearOne(from, m) {
      const b = sharedOf()[m.board], { login, no = {} } = link.ownSide();
      if (m.k === "bank" && typeof m.key === "string" && typeof m.gist === "string") {
        if (!b || (b.out && b.owner === from)) {
          if (no[m.board] >= String(m.at || "") || invites.has(m.board)) return;
          invites.set(m.board, { from, who: String(m.who || from), name: String(m.name || ""), id: String(m.id || ""), key: m.key, gist: m.gist });
          tellPages();
        } else if (b.owner === from && (b.keys[0] !== m.key || b.at !== m.gist)) {
          await link.change((n) => { const x = n.banks[m.board]; Object.assign(x, { at: m.gist, keys: [...new Set([m.key, ...x.keys])].slice(0, KEYS_KEPT) }); });
          readAfresh(m.board);
        }
      } else if (m.k === "out" && b && b.owner === from && !b.out) {
        await makeOwn(b.id);
        await link.change((n) => { const x = n.banks[m.board]; x.out = true; throwLater(n, x.gist, 0); });
        tellPages();
      } else if (m.k === "bankjoined" && b && b.owner === login && typeof m.gist === "string") {
        const asked = (b.asked || {})[from], had = (b.in || {})[from];
        if (!asked && (!had || had.gist === m.gist)) return;
        await link.change((n) => {
          const x = n.banks[m.board];
          delete (x.asked || {})[from];
          x.in = { ...x.in, [from]: { at: had ? had.at : link.timeNow(), gist: m.gist } };
        });
      }
    }
    const throwLater = (n, gist, after) => { if (gist) n.old = { ...n.old, [gist]: new Date(clock() + after).toISOString() }; };

    // ---- What the person does ----
    // From here on the bank is only theirs, with everything in it and everyone's names.
    const makeOwn = (id) => banks.get(id) && banks.whole(id, ({ shared }) => { shared.it = { me: shared.it.me, owner: shared.it.me, seen: shared.it.seen, was: shared.it.code, code: "own-" + link.randomId() }; shared.on = {}; shared.pics = {}; });
    const picGists = (id) => { const { pics, it } = banks.shared(id); return [...new Set(Object.values(pics).filter((x) => x.who === it.me && x.gist).map((x) => x.gist))]; };
    // what: { answers, material, claude, mine }, false for what isn't shared, and { fresh: true } to share Claude's new questions.
    async function beginBank(id, what) {
      const { login, name } = link.ownSide(), k = "b" + clock().toString(36) + "-" + link.randomId();
      await banks.whole(id, (parts) => {
        const { shared } = parts, without = J.withoutOf(what);
        if (!shared.it.code) J.startShared(parts, { code: k, me: login, name, without, keepMine: what.mine === false }, clock());
        else {
          J.renamePerson(shared, shared.it.me, login);
          if (what.mine === false) for (const q of new Set([...Object.keys(parts.proposals.me), ...Object.keys(parts.proposals.whys)])) shared.alone[q] = true;
          shared.without = without;
        }
        Object.assign(parts.shared.it, { code: k, live: k, owner: login });
      });
      await link.change((n) => { n.banks = { ...n.banks, [k]: { id, owner: login, keys: [locks.newKey()], got: true } }; });
      return k;
    }
    async function askTo(k, login) {
      await link.change((n) => {
        const x = n.banks[k];
        x.asked = { ...x.asked, [login]: link.timeNow() };
        if ((n.over || {})[k]) delete n.over[k][login];
      });
      groups.now();
      tellPages();
    }
    async function takeOffBank(k, login) {
      await newBankKey(k, (x, n) => {
        for (const list of [x.asked, x.in]) if (list) delete list[login];
        n.over = { ...n.over, [k]: { ...(n.over || {})[k], [login]: link.timeNow() } };
      });
      groups.now();
      tellPages();
    }
    // Gives the bank's id here once it's in, or null while it's on its way.
    async function joinBank(k) {
      const i = invites.get(k), { login } = link.ownSide();
      let id = "";
      // One that was left keeps what the person did there.
      for (const b of banks.list()) if (banks.shared(b.id).it.was === k) id = b.id;
      const back = !!id;
      if (!id) id = /^[a-z0-9-]{1,40}$/.test(i.id) && !banks.get(i.id) ? i.id : "bank-" + link.randomId();
      if (back) await banks.whole(id, ({ shared }) => { Object.assign(shared.it, { code: k, live: k, me: login, owner: i.from }); });
      await link.change((n) => { n.banks = { ...n.banks, [k]: { id, owner: i.from, at: i.gist, keys: [i.key], ...(back ? { got: true } : {}) } }; });
      invites.delete(k);
      await groups.now();
      tellPages();
      return id;
    }
    async function declineBank(k) {
      invites.delete(k);
      await link.change((n) => { n.no = { ...n.no, [k]: link.timeNow() }; });
      tellPages();
    }
    async function forgetBank(k, gists, after) {
      await link.change((n) => { delete n.banks[k]; for (const g of gists) throwLater(n, g, after); });
      trouble.delete(k);
      tellPages();
    }
    async function leaveBank(k) {
      const { id, gist } = sharedOf()[k], pics = picGists(id);
      await groups.settled();
      await writeBank(k, { left: true });
      await makeOwn(id);
      await forgetBank(k, [gist, ...pics], LEFT_FOR);
    }
    // The owner ends it. Everyone keeps the bank as it is with them.
    async function stopBank(k) {
      const { id, gist, asked, in: on } = sharedOf()[k], pics = picGists(id);
      await groups.settled();
      await link.change((n) => { n.over = { ...n.over, [k]: Object.fromEntries(Object.keys({ ...asked, ...on }).map((p) => [p, link.timeNow()])) }; });
      await makeOwn(id);
      await forgetBank(k, [gist, ...pics], 0);
      groups.now();
    }
    // The bank is about to be removed here.
    const letGoOf = async (id) => { const k = keyFor(id); if (k) await (sharedOf()[k].owner === link.ownSide().login ? stopBank(k) : leaveBank(k)); };

    // What the pages need to know about one bank, or null when it isn't shared.
    function aboutBank(id) {
      const k = Object.keys(sharedOf()).find((x) => sharedOf()[x].id === id);
      if (!k) return null;
      const b = sharedOf()[k], { login, name } = link.ownSide(), { people, on } = banks.shared(id), ids = [...new Set([login, b.owner, ...Object.keys(on)])];
      return { key: k, owner: b.owner, mine: b.owner === login, out: !!b.out, asked: Object.keys(b.asked || {}), trouble: trouble.get(k), people: ids.map((p) => ({ login: p, me: p === login, name: p === login ? name : (people[p] || {}).name || p })) };
    }

    groups.also((lent) => { link = lent; return { contacts: bankPeople, messages: bankMessages, heard, receive: hearOne, round: bankRound }; });
    banks.onChange(() => { if (Object.keys(sharedOf()).length) link.soon(); });
    return {
      begin: beginBank, ask: askTo, takeOff: takeOffBank, join: joinBank, decline: declineBank, leave: leaveBank, stop: stopBank, letGo: letGoOf, about: aboutBank, drop: (k) => forgetBank(k, [], 0),
      invites: () => [...invites].map(([key, { from, who, name }]) => ({ key, from, who, name })),
      coming: () => Object.values(sharedOf()).filter((b) => !b.got && !b.out).map((b) => b.id),
      isShared: (id) => !!keyFor(id),
      onChange: (f) => { subs.push(f); },
    };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createSharedBanks = createSharedBanks;
})();
