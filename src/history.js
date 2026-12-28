// The "Earlier versions" page (#history, opened from Settings), on
// window.TaskCenter.startHistory. Every sync is a commit in the person's
// data repo; this lists what each one changed, newest first, and puts a
// change back. The working-out (compare, back) is also module.exports in
// Node.
(function () {
  const { same, plain } = typeof module !== "undefined" && module.exports ? require("./merge.js") : window.TaskCenter.merge;
  const both = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];

  // What differs between two versions ({ items, ticks }): a list of
  // { id, kind, part, before, after, tickBefore, tickAfter }. `part` is
  // "tick" for a tick alone, else "item". about(id, doc) says how a task
  // shows. A calendar mark alone is the app's bookkeeping, not a change.
  function compare(old, now, about) {
    const out = [];
    const past = {}; // past exams are ticked by an id of their own
    for (const v of [old, now]) for (const [id, i] of Object.entries(v.items))
      for (const p of Array.isArray(i.pastExams) ? i.pastExams : []) if (p && p.id) past[p.id] = { id, title: p.title };
    const unmarked = ({ calPending, calAsked, ...d }) => d;
    for (const id of both(old.items, now.items)) {
      const before = old.items[id], after = now.items[id];
      const row = { id, part: "item", before, after, tickBefore: old.ticks[id], tickAfter: now.ticks[id] };
      if (!before) out.push({ ...row, kind: "added" });
      else if (!after) out.push({ ...row, kind: "removed" });
      else if (!same(unmarked(before), unmarked(after))) {
        const a = about(id, before), b = about(id, after);
        out.push({ ...row, kind: before.lastDone !== after.lastDone && after.lastDone ? "done" : a.title !== b.title ? "renamed" : a.due !== b.due ? "date" : "edited" });
      }
    }
    for (const id of both(old.ticks, now.ticks)) {
      const a = old.ticks[id], b = now.ticks[id], owner = past[id];
      const before = old.items[id] || (owner && old.items[owner.id]), after = now.items[id] || (owner && now.items[owner.id]);
      if (!before || !after || same(a, b)) continue;
      const was = !!(a && a.done), is = !!(b && b.done);
      out.push({ id, part: "tick", kind: was === is ? "score" : is ? "ticked" : "unticked", before, after, tickBefore: a, tickAfter: b, past: owner && owner.title });
    }
    return out;
  }

  // `now` with one change taken out of it: what the change touched goes
  // back, and what was edited since stays.
  function back(now, before, after) {
    const out = { ...now };
    for (const k of both(before, after)) {
      if (["calPending", "calAsked"].includes(k) || same(before[k], after[k])) continue;
      const v = plain(before[k]) && plain(after[k]) && plain(now[k]) ? back(now[k], before[k], after[k]) : before[k];
      if (v === undefined) delete out[k];
      else out[k] = v;
    }
    return out;
  }

  const PAGE = 20, // versions asked for at a time
    ENOUGH = 8, // rows a filter wants before it stops looking further back
    TURNS = 5, // pages it looks through by itself
    MANY = 4; // more of one kind in one version share a row

  function startHistory({ i18n, store, sync, tasks, sure }) {
    const { t, tn } = i18n;
    const { $, say, el, bdi } = window.TaskCenter.dom;
    let rows = [], next = null, more = false, turn = 0, busy = false, readTo = null;

    const { about, locale } = tasks;
    const info = (r) => about(r.id, r.kind === "removed" ? r.before : r.after || r.before);
    const nameOf = (r) => (r.past ? info(r).title + ", " + r.past : info(r).title);
    const dayKey = (at) => new Date(at).toLocaleDateString("en-CA");
    const dayName = (at) => {
      const n = Math.round((new Date(dayKey(Date.now()) + "T12:00") - new Date(dayKey(at) + "T12:00")) / 864e5);
      return n === 0 ? t("Today") : n === 1 ? t("Yesterday") : new Date(at).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
    };
    const due = (d) => (d ? new Date(d.slice(0, 10) + "T12:00").toLocaleDateString(locale, { day: "numeric", month: "short" }) + (d.includes("T") ? " " + d.slice(11, 16) : "") : t("no date"));

    const LINE = {
      added: (n) => t("Added: {task}", { task: n }),
      removed: (n) => t("Removed: {task}", { task: n }),
      ticked: (n) => t("Ticked: {task}", { task: n }),
      unticked: (n) => t("Unticked: {task}", { task: n }),
      done: (n) => t("Done, moved to its next date: {task}", { task: n }),
      renamed: (n) => t("Renamed: {task}", { task: n }),
      date: (n) => t("Date changed: {task}", { task: n }),
      edited: (n) => t("Edited: {task}", { task: n }),
      score: (n) => t("Score changed: {task}", { task: n }),
    };
    const GROUP = {
      added: (n) => tn(n, "Added {n} task", "Added {n} tasks"),
      removed: (n) => tn(n, "Removed {n} task", "Removed {n} tasks"),
      ticked: (n) => tn(n, "Ticked {n} task", "Ticked {n} tasks"),
      unticked: (n) => tn(n, "Unticked {n} task", "Unticked {n} tasks"),
    };
    const groupLine = (kind, n) => (GROUP[kind] || ((x) => tn(x, "Changed {n} task", "Changed {n} tasks")))(n);
    function detail(r) {
      const a = r.before && about(r.id, r.before), b = r.after && about(r.id, r.after);
      if (r.kind === "date" && !a.due) return t("set to {b}", { b: bdi(due(b.due)) });
      if (r.kind === "date" || r.kind === "done") return t("from {a} to {b}", { a: bdi(due(a.due)), b: bdi(due(b.due)) });
      if (r.kind === "renamed") return t("it was {name}", { name: bdi(a.title) });
      return info(r).course;
    }

    // ---- Filters ----
    const wanted = () => ({ text: $("hisFind").value.trim().toLowerCase(), board: $("hisBoard").value, tag: $("hisTag").value, course: $("hisCourse").value });
    const narrowed = () => Object.values(wanted()).filter(Boolean).length;
    function matches(r, w) {
      const i = info(r), was = r.before ? about(r.id, r.before).title : "";
      return (!w.board || i.board === w.board) && (!w.tag || i.tags.some(([k]) => k === w.tag)) && (!w.course || i.course === w.course) &&
        (!w.text || [nameOf(r), was, i.course, i.note].join("\n").toLowerCase().includes(w.text));
    }
    // Every board, tag and category there is now or in the versions read so
    // far, so one that's gone since can still be picked.
    function fillFilters() {
      const seen = [...Object.entries(store.all().items).map(([id, d]) => about(id, d)), ...rows.map(info)];
      const boards = new Map(tasks.tabs().filter((b) => b.key !== "today" && b.key !== "week").map((b) => [b.key, b.name]));
      for (const i of seen) if (!boards.has(i.board)) boards.set(i.board, i.boardName);
      const tags = new Map(seen.flatMap((i) => i.tags));
      const courses = new Map(seen.filter((i) => i.course).map((i) => [i.course, i.course]));
      for (const [id, all, m] of [["hisBoard", t("All boards"), boards], ["hisTag", t("All tags"), tags], ["hisCourse", t("All categories"), courses]]) {
        const was = $(id).value, list = [...m].filter(([k]) => k);
        if (id !== "hisBoard") list.sort((a, b) => i18n.compare(a[1], b[1]));
        $(id).replaceChildren(new Option(all, ""), ...list.map(([k, n]) => new Option(n, k)));
        $(id).value = m.has(was) ? was : "";
      }
      // The count is of what the closed panel would hide; the search bar shows itself.
      const { text, ...rest } = wanted(), n = [...Object.values(rest), $("hisDay").value].filter(Boolean).length;
      $("hisFiltText").textContent = n ? t("Advanced Filter ({n})", { n }) : t("Advanced Filter");
      $("hisClear").hidden = !n && !text;
    }

    // ---- The list ----
    function rowOf(group) {
      const r = group[0], one = group.length === 1;
      const li = el("div", "li"), who = el("div", "who"), b = el("button", "act", t("Undo this"));
      const line = one ? LINE[r.kind](bdi(nameOf(r))) : groupLine(r.kind, group.length);
      const more = one ? detail(r) : i18n.join(group.slice(0, 3).map((x) => bdi(nameOf(x))).concat(group.length > 3 ? [tn(group.length - 3, "{n} more", "{n} more")] : []));
      who.append(el("div", "t", line), el("div", "m", [new Date(r.at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }), more].filter(Boolean).join(", ")));
      b.type = "button";
      b.dataset.undo = r.kind;
      b.setAttribute("aria-label", t("Undo this") + ": " + line);
      b.addEventListener("click", () => undo(group));
      li.append(who, b);
      return li;
    }
    function drawChanges() {
      fillFilters();
      const w = wanted(), list = rows.filter((r) => matches(r, w)), out = [];
      const groups = new Map();
      for (const r of list) {
        const k = r.sha + r.kind;
        groups.set(k, [...(groups.get(k) || []), r]);
      }
      let day = "";
      for (const g of groups.values()) {
        if (dayKey(g[0].at) !== day) {
          day = dayKey(g[0].at);
          const h = el("div", "xsh"), at = day;
          h.append(el("h2", "", dayName(g[0].at)));
          if (!narrowed()) {
            const b = el("button", "act", t("Go back to before this day"));
            b.type = "button";
            b.dataset.before = at;
            b.addEventListener("click", () => beforeDay(b, at));
            h.append(b);
          }
          out.push(h);
        }
        for (const x of g.length > MANY ? [g] : g.map((r) => [r])) out.push(rowOf(x));
      }
      $("hisList").replaceChildren(...out);
      $("hisMore").hidden = !more;
      $("hisMore").disabled = busy;
      if (!busy) say("hisMsg", list.length ? "" : more ? t("Nothing found back to {day}.", { day: dayName(readTo) }) : t("Nothing found."));
      return groups.size;
    }

    // Reads the next versions. Each is compared with the one before it, so
    // one more is asked for than shown, and the next page starts there.
    async function readPage(mine) {
      const day = $("hisDay").value, start = day && new Date(day + "T00:00"), end = day && new Date(new Date(start).setDate(start.getDate() + 1) - 1000);
      const list = await sync.versions({ from: next, until: end && end.toISOString(), count: PAGE + 1 });
      const inDay = list.filter((v) => !day || new Date(v.at) >= start);
      const show = inDay.slice(0, PAGE), docs = await sync.tasksAt(list.slice(0, show.length + 1).map((v) => v.sha));
      if (mine !== turn) return;
      show.forEach((v, n) => {
        const older = docs[n + 1] || { items: {}, ticks: {} };
        for (const c of compare(older, docs[n], about)) rows.push({ ...c, sha: v.sha, at: v.at });
      });
      more = inDay.length > PAGE;
      next = more ? list[PAGE].sha : null;
      if (show.length) readTo = show[show.length - 1].at;
    }
    const WHY = {
      offline: () => t("Earlier versions are kept on GitHub, so they need a connection."),
      auth: () => t("GitHub refused the token, so nothing syncs. Connect again in Settings."),
      ratelimit: () => t("GitHub asked for a pause. Try again in a few minutes."),
    };
    const failed = (e) => say("hisMsg", (WHY[e.kind] || (() => t("Couldn't read the earlier versions: {why}", { why: e.detail || e.message })))(), true);

    // One page, and with a filter on, on through older ones until there's
    // something to show.
    async function look() {
      const mine = ++turn;
      busy = true;
      $("hisMore").disabled = true;
      say("hisMsg", t("Reading earlier versions…"));
      try {
        for (let n = 0; n < TURNS; n++) {
          await readPage(mine);
          if (mine !== turn) return;
          if (!more || !narrowed() || drawChanges() >= ENOUGH) break;
        }
        busy = false;
        drawChanges();
      } catch (e) {
        if (mine !== turn) return;
        busy = false;
        drawChanges();
        failed(e);
      }
    }
    function restart() {
      rows = [];
      next = readTo = null;
      more = false;
      return look();
    }
    async function openHistory() {
      if (location.hash !== "#history") return;
      const on = !!sync.where;
      $("hisOff").hidden = on;
      $("hisOn").hidden = !on;
      if (!on) return;
      $("hisList").replaceChildren();
      $("hisMore").hidden = true; // left from last time, and nothing to add to yet
      say("hisMsg", t("Reading earlier versions…"));
      await sync.now(); // what was just changed here is a version too
      if (location.hash === "#history") restart();
    }

    // ---- Putting back ----
    const goes = (paths) => sync.expect(paths);
    // Tasks that would go are asked about first: nobody pressed Remove on them.
    const goesOk = (to) => {
      const now = store.all().items, its = Object.keys(to).filter((id) => now[id] && !to[id].item);
      if (!its.length) return true;
      return sure({
        title: tn(its.length, "This deletes {n} task", "This deletes {n} tasks"),
        text: its.slice(0, 3).map((id) => bdi(tasks.about(id, now[id]).title)).join(", ") + (its.length > 3 ? " " + t("and {n} more", { n: its.length - 3 }) : ""),
        yes: tn(its.length, "Delete {n} task", "Delete {n} tasks"), no: t("Keep"),
      });
    };
    async function undo(group) {
      const now = store.all(), to = {};
      let gone = 0;
      for (const r of group) {
        const item = now.items[r.id], tick = now.ticks[r.id];
        if (r.kind === "added") { if (item) to[r.id] = {}; }
        else if (r.kind === "removed") { if (!item) to[r.id] = { item: r.before, tick: r.tickBefore }; }
        else if (!item && !r.past) gone++;
        else if (r.part === "tick") to[r.id] = { item, tick: r.tickBefore };
        else to[r.id] = { item: back(item, r.before, r.after), tick };
      }
      for (const id of Object.keys(to)) if (same(to[id].item, now.items[id]) && same(to[id].tick, now.ticks[id])) delete to[id];
      if (Object.keys(to).length) return (await goesOk(to)) && tasks.putBack(to, t("Undone"), goes);
      tasks.toast(gone ? t("That task was removed since. Undo the removal first.") : t("It's already like that"));
    }

    // Every task as it was when the day began. The first press says how many
    // change, the second does it.
    async function beforeDay(b, day) {
      if (b.ready) { const to = b.ready; b.ready = null; b.textContent = t("Go back to before this day"); return (await goesOk(to)) && tasks.putBack(to, t("Your tasks are back to before that day"), goes); }
      b.disabled = true;
      try {
        const [v] = await sync.versions({ until: new Date(new Date(day + "T00:00") - 1000).toISOString(), count: 1 });
        if (!v) tasks.toast(t("There's no version from before that day"));
        else {
          const [then] = await sync.tasksAt([v.sha]), now = store.all(), to = {};
          for (const id of [...new Set([...both(then.items, now.items), ...both(then.ticks, now.ticks)])])
            if (!same(then.items[id], now.items[id]) || !same(then.ticks[id], now.ticks[id])) to[id] = { item: then.items[id], tick: then.ticks[id] };
          const n = Object.keys(to).length;
          if (!n) tasks.toast(t("It's already like that"));
          else {
            b.ready = to;
            b.textContent = tn(n, "Press again to change {n} task", "Press again to change {n} tasks");
            setTimeout(() => { if (b.ready === to) { b.ready = null; b.textContent = t("Go back to before this day"); } }, 6000);
          }
        }
      } catch (e) { failed(e); }
      b.disabled = false;
    }

    $("hisFilt").addEventListener("click", () => {
      const on = $("hisFilters").hidden;
      $("hisFilters").hidden = !on;
      $("hisFilt").setAttribute("aria-expanded", on);
    });
    const filtered = () => { if (drawChanges() < ENOUGH && more && narrowed() && !busy) look(); };
    let typing = 0;
    $("hisFind").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(filtered, 250); });
    for (const id of ["hisBoard", "hisTag", "hisCourse"]) $(id).addEventListener("change", filtered);
    $("hisDay").addEventListener("change", restart);
    $("hisClear").addEventListener("click", () => {
      const day = $("hisDay").value;
      for (const id of ["hisFind", "hisBoard", "hisTag", "hisCourse", "hisDay"]) $(id).value = "";
      if (day) restart(); else drawChanges();
    });
    $("hisMore").addEventListener("click", look);
    window.addEventListener("hashchange", openHistory);
    openHistory();
  }

  if (typeof window !== "undefined") {
    window.TaskCenter = window.TaskCenter || {};
    window.TaskCenter.startHistory = startHistory;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { compare, back };
})();
