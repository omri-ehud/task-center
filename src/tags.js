// Tags and categories, on window.TaskCenter.createTags: the names each board
// offers, the tag picker in the task form, and the part of a board's window
// where its names are changed and shared.
//
// A task's own tags are its `type` (the ones the app and the skills know,
// with an icon) and `tags`, any others, by name. Its category is `course`.
// A board offers its usual ones, the ones its tasks have, and what
// meta/prefs.tabs.<board> adds: `tags` and `cats`, { <name>: order }, or
// false for one taken off the list. `share` is another board's key: both then
// use that board's lists, so a change shows on both, and boards that share
// with the same one all share together. `copied` is { <board>: the day its
// names were copied here }, only to show it: the names are the board's own.
(function () {

  // boards() is createBoards' own; usual(board) its usual tags; used(board)
  // { tags, cats }, each { <name>: how many tasks }; fits(tag) if it's not switched off.
  function createTags({ i18n, esc, label, boards, usual, used, fits, icon }) {
    // ---- Which names a board offers. `set` is meta/prefs.tabs, saved or about to be. ----
    function owner(k, set) {
      const to = (set[k] || {}).share, b = to && to !== k && boards().get(to);
      return b && !b.view ? to : k;
    }
    function group(k, set) {
      const o = owner(k, set);
      return [...new Set([o, k, ...boards().list().map((b) => b.key).filter((x) => owner(x, set) === o)])];
    }
    function offered(k, what, set = boards().raw()) {
      const kept = (set[owner(k, set)] || {})[what] || {}, all = new Set();
      for (const g of group(k, set)) for (const n of [...(what === "tags" ? usual(g) : []), ...Object.keys(used(g)[what])]) all.add(n);
      for (const n of Object.keys(kept).filter((x) => kept[x]).sort((a, b) => kept[a] - kept[b])) all.add(n);
      return [...all].filter((n) => kept[n] !== false && (what === "cats" || fits(n)));
    }
    // What was typed, as the name that's already there if there is one.
    function matchName(typed, known, what) {
      const t = typed.replace(/\s+/g, " ").trim().slice(0, 30), low = t.toLowerCase();
      return known.find((n) => (what === "cats" ? n : label(n)).toLowerCase() === low) || t;
    }

    // ---- Changing and sharing them. Each works on `next`, a copy of the settings that's about to be saved. ----
    function setName(next, k, what, name, v) {
      const o = owner(k, next), to = (next[o] = next[o] || {});
      to[what] = { ...to[what], [name]: v && 1 + Math.max(0, ...Object.values(to[what] || {})) };
    }
    // The names a board has now, kept as its own.
    function ownNames(next, k) {
      const own = {};
      for (const what of ["tags", "cats"]) {
        const kept = (next[owner(k, next)] || {})[what] || {};
        own[what] = { ...Object.fromEntries(Object.keys(kept).filter((n) => kept[n] === false).map((n) => [n, false])), ...Object.fromEntries(offered(k, what, next).map((n, i) => [n, i + 1])) };
      }
      return own;
    }
    // Both sides go on with the names they shared.
    function leave(next, k) {
      const o = owner(k, next), rest = group(k, next).filter((x) => x !== k);
      if (!rest.length) return;
      const head = o === k ? rest[0] : o, own = ownNames(next, k);
      for (const x of [k, head]) {
        next[x] = { ...next[x], ...structuredClone(own) };
        delete next[x].share;
      }
      for (const x of rest) if (x !== head) next[x] = { ...next[x], share: head };
    }
    // `to` and the boards it shares with go on with k's names, which take theirs in.
    function join(next, k, to) {
      const head = owner(k, next), more = group(to, next);
      for (const what of ["tags", "cats"]) {
        const has = offered(k, what, next), kept = (next[owner(to, next)] || {})[what] || {};
        for (const n of Object.keys(kept)) if (kept[n] === false && !has.includes(n)) setName(next, k, what, n, false);
      }
      copy(next, k, to);
      for (const x of more) {
        next[x] = { ...next[x], share: head };
        delete next[x].tags;
        delete next[x].cats;
      }
    }
    function copy(next, to, from) {
      for (const what of ["tags", "cats"]) {
        const has = offered(to, what, next);
        for (const n of offered(from, what, next)) if (!has.includes(n)) setName(next, to, what, n, true);
      }
    }

    // ---- In a board's window ----
    let st = {};
    const catWord = (courses) => (courses ? i18n.t("Courses") : i18n.t("Categories"));
    const textIn = (id, what) => `<input type="text" id="${id}" dir="auto" maxlength="30" autocomplete="off" aria-label="${what === "cats" ? (st.courses ? i18n.t("New course") : i18n.t("New category")) : i18n.t("New tag")}">`;
    function start(k, courses) {
      // The boards it shares with. `day` is when their names were copied, and `at` the one that's open.
      const links = k ? group(k, boards().raw()).filter((x) => x !== k).map((key) => ({ key, how: "sync" })) : [];
      for (const [key, day] of Object.entries((boards().raw()[k] || {}).copied || {})) if (boards().get(key) && !links.some((l) => l.key === key)) links.push({ key, how: "copy", day });
      st = { k, courses, off: { tags: [], cats: [] }, add: { tags: [], cats: [] }, links, at: "" };
    }
    // A board that's kept in sync brings the ones it's in sync with.
    function linkTo(key) {
      for (const x of group(key, boards().raw())) if (x !== st.k && !st.links.some((l) => l.key === x)) st.links.push({ key: x, how: "sync" });
      st.at = key;
    }
    function linkRow({ key, how, day }) {
      const b = boards().get(key), open = st.at === key;
      const choice = (v, title, hint) => `<label><input type="radio" name="bn-how" id="bn-${v}" value="${v}"${how === v ? " checked" : ""}><b>${title}</b><small>${hint}</small></label>`;
      const state = how === "sync" ? i18n.t("In sync") : day ? i18n.t("Copied on {d}", { d: new Date(day + "T12:00").toLocaleDateString(i18n.lang === "he" ? "he" : "en-GB", { day: "numeric", month: "short" }) }) : i18n.t("Copied once you save");
      return `<li><button type="button" class="lkb" data-bd="namelink" data-w="${esc(key)}" aria-expanded="${open}"><span class="bico">${icon(b.icon)}</span><b dir="auto">${esc(b.name)}</b><small>${state}</small>${icon("fold")}</button>${
        open
          ? `<div class="taghow">${choice("sync", i18n.t("Keep in sync"), i18n.t("A change shows on both boards"))}${choice("copy", i18n.t("Copy once"), i18n.t("Adds that board's names here, then each is separate"))}</div>
<div class="eq">${how === "copy" && day ? `<button type="button" class="act" data-bd="nameagain">${i18n.t("Copy again")}</button>` : ""}<button type="button" class="act warn eend" data-bd="namerm" data-w="${esc(key)}">${i18n.t("Remove from the list")}</button></div><p class="hint">${i18n.t("After removing it, both boards keep the names they have.")}</p>`
          : ""
      }</li>`;
    }
    const shownNames = (what) => [...new Set([...offered(st.k, what).filter((n) => !st.off[what].includes(n)), ...st.add[what]])];
    function drawNames(box) {
      const names = (what, title, add) =>
        `<div class="ef"><span class="elb">${title}</span><div class="tagsin">${shownNames(what).map((n) => { const t = what === "tags" ? label(n) : n; return `<button type="button" class="tagb" data-bd="nameoff" data-w="${what}" data-n="${esc(n)}" aria-label="${esc(i18n.t("Take {n} off the list", { n: t }))}"><span dir="auto">${esc(t)}</span><span aria-hidden="true">×</span></button>`; }).join("")}${st.adding === what ? `<span class="tagnew">${textIn("bn-text", what)}<button type="button" class="act" data-bd="nameadd" data-w="${what}">${i18n.t("Add")}</button></span>` : `<button type="button" class="tagb new" data-bd="namenew" data-w="${what}">+ ${add}</button>`}</div></div>`;
      const others = boards().list().filter((b) => b.key !== st.k && !st.links.some((l) => l.key === b.key));
      box.innerHTML =
        names("tags", i18n.t("Tags"), i18n.t("New tag")) +
        names("cats", catWord(st.courses), st.courses ? i18n.t("New course") : i18n.t("New category")) +
        `<p class="hint">${i18n.t("Tasks keep a name that's taken off the list.")}</p>` +
        (others.length || st.links.length
          ? `<div class="ef"><label for="bn-with">${i18n.t("Share these names with")}</label>${others.length ? `<select id="bn-with"><option value="">${i18n.t("Add a board")}</option>${others.map((b) => `<option value="${esc(b.key)}">${esc(b.name)}</option>`).join("")}</select>` : ""}${st.links.length ? `<ul class="links">${st.links.map(linkRow).join("")}</ul>` : ""}<p class="hint">${st.links.filter((l) => l.how === "sync").length > 1 ? i18n.t("Boards in sync all share one list.") + " " : ""}${i18n.t("Only the names are shared, never the tasks.")}</p></div>`
          : "");
    }
    function addName(box) {
      const f = box.querySelector("#bn-text"), what = st.adding, n = matchName(f.value, [...shownNames(what), ...st.off[what]], what);
      if (n) {
        st.off[what] = st.off[what].filter((x) => x !== n);
        if (!shownNames(what).includes(n)) st.add[what].push(n);
      }
      st.adding = n ? what : "";
      drawNames(box);
      (box.querySelector("#bn-text") || box.querySelector(`[data-bd=namenew][data-w=${what}]`)).focus();
    }
    function pressed(box, { bd, w, n }) {
      if (bd === "nameadd") return addName(box);
      if (bd === "namelink" || bd === "namerm" || bd === "nameagain") {
        if (bd === "nameagain") delete st.links.find((l) => l.key === st.at).day;
        else {
          if (bd === "namerm") st.links = st.links.filter((l) => l.key !== w);
          st.at = bd === "namerm" || st.at === w ? "" : w;
        }
        drawNames(box);
        (box.querySelector(`[data-bd=namelink][data-w="${CSS.escape(st.at || w)}"]`) || box.querySelector("#bn-with")).focus();
        return;
      }
      if (bd === "nameoff") {
        if (!st.add[w].includes(n)) st.off[w].push(n);
        st.add[w] = st.add[w].filter((x) => x !== n);
      } else st.adding = w;
      drawNames(box);
      (bd === "namenew" ? box.querySelector("#bn-text") : box.querySelector(`[data-bd=namenew][data-w=${w}]`) || box.querySelector("#bn-text")).focus();
    }
    function fieldChanged(box, f) {
      if (f.id === "bn-with") linkTo(f.value);
      else if (f.name === "bn-how") st.links.find((l) => l.key === st.at).how = f.value;
      else return;
      drawNames(box);
      (f.name === "bn-how" ? box.querySelector("#" + f.id) : box.querySelector(`[data-bd=namelink][data-w="${CSS.escape(st.at)}"]`)).focus();
    }
    function apply(next, k) {
      const sync = st.links.filter((l) => l.how === "sync").map((l) => l.key), was = group(k, next).filter((x) => x !== k), gone = was.filter((x) => !sync.includes(x));
      // First, so what's changed here stays off the boards it was shared with. The others go on sharing with each other.
      if (gone.length === was.length) leave(next, k);
      else for (const x of gone) leave(next, x);
      for (const what of ["tags", "cats"]) {
        for (const n of st.off[what]) setName(next, k, what, n, false);
        for (const n of st.add[what]) setName(next, k, what, n, true);
      }
      for (const x of sync) if (!group(k, next).includes(x)) join(next, k, x);
      const copied = {};
      for (const l of st.links.filter((x) => x.how === "copy")) {
        if (!l.day) copy(next, k, l.key);
        copied[l.key] = l.day || new Date().toLocaleDateString("en-CA");
      }
      next[k] = { ...next[k], copied };
      if (!Object.keys(copied).length) delete next[k].copied;
    }

    // ---- In the task form. `on` is the task's tags; `typing` finds them by typing, for boards with many. ----
    function suggest(k, on, typed) {
      const q = typed.trim().toLowerCase();
      if (!q) return "";
      const all = offered(k, "tags"), many = {};
      for (const g of group(k, boards().raw())) for (const [n, c] of Object.entries(used(g).tags)) many[n] = (many[n] || 0) + c;
      const hits = all.filter((n) => !on.includes(n) && label(n).toLowerCase().includes(q)).sort((a, b) => (many[b] || 0) - (many[a] || 0));
      const known = [...all, ...on].some((n) => label(n).toLowerCase() === q);
      const hitRow = (n, text, small) => `<div><button type="button" class="hit" data-tg="${esc(n)}"><span dir="auto">${text}</span>${small ? `<small>${small}</small>` : ""}</button></div>`;
      return hits.length || !known
        ? `<div class="sugg">${hits.slice(0, 5).map((n) => hitRow(n, esc(label(n)), many[n] ? i18n.tn(many[n], "{n} task", "{n} tasks") : "")).join("")}${known ? "" : hitRow(matchName(typed, [], "tags"), "+ " + esc(i18n.t("New tag “{t}”", { t: typed.trim() })))}</div>`
        : "";
    }
    function picker(k, on, { typing, adding }) {
      const all = [...new Set([...offered(k, "tags"), ...on])];
      if (typing)
        return `<div class="tagsin line">${on.map((n) => `<button type="button" class="tagb on" data-tg="${esc(n)}" aria-label="${esc(i18n.t("Remove the tag {t}", { t: label(n) }))}"><span dir="auto">${esc(label(n))}</span><span aria-hidden="true">×</span></button>`).join("")}<input type="text" id="tg-text" dir="auto" maxlength="30" autocomplete="off" aria-label="${i18n.t("Find or add a tag")}" placeholder="${i18n.t("Find or add a tag")}"></div><div id="tg-sugg"></div>`;
      return `<div class="tagsin">${all.map((n) => `<button type="button" class="tagb" data-tg="${esc(n)}" aria-pressed="${on.includes(n)}" dir="auto">${esc(label(n))}</button>`).join("")}${adding ? `<span class="tagnew">${textIn("tg-text", "tags")}<button type="button" class="act" data-tgadd="1">${i18n.t("Add")}</button></span>` : `<button type="button" class="tagb new" data-tgnew="1">+ ${i18n.t("New tag")}</button>`}</div>`;
    }

    return { offered, matchName, leave, suggest, picker, catWord, window: { start, draw: drawNames, pressed, changed: fieldChanged, apply, addName } };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createTags = createTags;
})();
