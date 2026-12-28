// Getting around Settings, on window.TaskCenter.startSetMenu: its menu, its
// search, and which part is open. The parts themselves are in index.html and
// filled in by settings.js, hints.js, history.js and report.js.
//
// The address says what's open: #settings is the menu, #settings/<id> a part,
// and #hints, #history and #report are parts with an address of their own.
// Where there's room (dom.js `wide`) Settings is a window over the app, with
// the menu beside the open part. Elsewhere the menu and each part are pages.
(function () {
  const OWN = ["hints", "history", "report"];
  // Pages inside a part, and which: Back goes there, and the menu marks it.
  const INSIDE = { history: "sync", report: "help", tests: "about", news: "about", credits: "about", privacy: "about" };
  const LIT = 2000; // ms a found row stays marked
  const ICONS = {
    look: '<path d="M12 4a8 8 0 1 0 0 16c1.500 0 1.500-1.500 1-2.500s0-2 1.500-2H17a3 3 0 0 0 3-3C20 8 16.500 4 12 4zM8 12v.01M10 8.500v.01M14.500 8.500v.01"/>',
    boards: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    features: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="16" cy="12" r="2.500"/>',
    prep: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    hints: '<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0l-1 2H9z"/>',
    sync: '<path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5"/>',
    claude: '<path d="M12 4l1.800 5.200L19 11l-5.200 1.800L12 18l-1.800-5.200L5 11l5.200-1.800z"/>',
    copy: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>',
    help: '<circle cx="12" cy="12" r="8"/><path d="M10 10a2 2 0 1 1 2 2.500v1M12 16.500v.01"/>',
    about: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.01"/>',
  };

  function startSetMenu({ i18n, motion, store, sync, tasks, version }) {
    const { t } = i18n;
    const { $, wide, setCover } = window.TaskCenter.dom;
    const root = $("settings"), win = $("setWin"), menu = $("setMenu"), pane = $("setPane"), find = $("setFind"), found = $("setFound");
    const part = (id) => pane.querySelector(`[data-part="${id}"]`);
    const titleOf = (id) => part(id).querySelector("h2").textContent;
    const link = (id) => (OWN.includes(id) ? "#" + id : "#settings/" + id);
    const savedPrefs = () => (store.all().meta || {}).prefs || {};
    let mode = "device";

    // ---- The menu ----
    // Each part's line on a phone (note) and what stands beside its name in the window (state).
    const SYNC = { device: () => t("Off"), syncing: () => t("Syncing…"), synced: () => t("Synced"), offline: () => t("Offline") };
    const boards = () => tasks.tabs().filter((b) => b.key !== "today" && b.key !== "week").length;
    const hints = () => ((savedPrefs().hints || {}).off ? t("Off") : t("On"));
    const waits = () => tasks.skills.waiting();
    const noTasks = () => !tasks.isOn("tasks");
    const GROUPS = [
      {
        look: { note: () => t("Theme and language"), state: () => ($("themeAuto").checked ? t("Auto") : $("themes").querySelector("[aria-pressed=true]").textContent) },
        boards: { note: () => i18n.tn(boards(), "{n} board", "{n} boards"), state: () => String(boards()), off: noTasks },
        features: { note: () => t("Switch off what you don't use"), state: () => t("{a} of {b}", tasks.onCount(tasks.features())) },
        prep: { note: () => t("When answers appear"), off: () => !tasks.isOn("practice") },
        hints: { note: () => t("Tips where they help"), state: hints, off: noTasks },
      },
      {
        sync: { note: () => $("syncNow").textContent, state: () => (SYNC[mode] || (() => t("Needs you")))() },
        claude: { note: () => (waits() ? i18n.tn(waits(), "{n} suggestion for you", "{n} suggestions for you") : t("What they found for you")), state: () => (waits() ? t("{n} waiting", { n: waits() }) : ""), off: () => !tasks.skills.isOn() },
        copy: { note: () => t("Move tasks in or out") },
      },
      {
        about: { note: () => t("Version {v}", { v: version }), state: () => version },
        help: { note: () => t("Report a problem") },
      },
    ];
    const ROWS = Object.assign({}, ...GROUPS), ORDER = Object.keys(ROWS);
    const small = (cls, text) => {
      const el = document.createElement("small");
      el.className = cls;
      el.textContent = text;
      return el;
    };
    menu.append(...GROUPS.map((g) => {
      const box = document.createElement("div");
      box.className = "setg";
      box.append(...Object.keys(g).map((id) => {
        const row = document.createElement("a");
        row.href = link(id);
        row.dataset.to = id;
        row.innerHTML = `<span class="bico"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg></span><b></b><small class="setnote"></small><small class="setstate"></small><svg class="ic arr setgo" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>`;
        row.querySelector("b").textContent = titleOf(id);
        return row;
      }));
      return box;
    }));
    function drawStates() {
      for (const row of menu.querySelectorAll("a")) {
        const r = ROWS[row.dataset.to];
        row.hidden = !!r.off && r.off();
        row.querySelector(".setnote").textContent = r.note();
        row.querySelector(".setstate").textContent = r.state ? r.state() : "";
      }
    }

    // ---- What's open ----
    // null: Settings is closed. "": its menu, which the window shows with the first part.
    function partAt(hash = location.hash) {
      const h = hash.slice(1);
      if (OWN.includes(h)) return h;
      const [page, id = ""] = h.split("/");
      return page !== "settings" ? null : (ORDER.includes(id) || INSIDE[id]) && !OWN.includes(id) ? id : "";
    }
    const depth = (id) => (INSIDE[id] ? 2 : id ? 1 : 0);
    const above = (id) => INSIDE[id] || (id ? "" : null);
    const spot = {}; // how far down each page was, for coming back to it
    let was = null, wasWide = wide.matches, opener = null;

    // In the window, the menu's parts replace each other, so the browser's Back closes it. A page inside a part
    // is a step, and is marked as one: its arrow and the browser's Back are then the same step.
    function stepTo(hash) {
      const from = partAt(), to = partAt(hash);
      if (from !== null) spot[from] = wide.matches ? pane.scrollTop : scrollY;
      if (to !== null && wide.matches && !INSIDE[to]) return location.replace(hash);
      if (hash === location.hash) return;
      location.hash = hash;
      if (from !== null && above(to) === from) history.replaceState({ inSettings: true }, "");
    }
    // Opened from elsewhere, as the news card does, a page has no step to undo: the one above it takes its place.
    function goUp(hash) {
      if (history.state && history.state.inSettings) history.back();
      else location.replace(hash);
    }

    function openPart() {
      const at = partAt(), over = wide.matches, id = over && at === "" ? ORDER[0] : at;
      const from = was, same = over === wasWide;
      was = at;
      wasWide = over;
      if (at === null) {
        if (from !== null) close();
        return;
      }
      if (from === null) opener = document.activeElement;
      const first = from === null || root.hidden || !same;
      root.hidden = false;
      root.classList.toggle("over", over);
      root.classList.remove("leaving");
      $("setNav").hidden = !over && !!id;
      pane.hidden = !id;
      for (const el of pane.children) el.hidden = el.dataset.part !== id;
      for (const row of menu.querySelectorAll("a")) {
        if (row.dataset.to === (INSIDE[id] || id)) row.setAttribute("aria-current", "true");
        else row.removeAttribute("aria-current");
      }
      setModal(over);
      setCover(root, true, !over);
      if (first || from !== at) clear();
      drawStates();
      const back = !first && above(from) === at, top = back ? spot[at] || 0 : 0;
      const row = back && (at ? part(at).querySelector(`a[href="${link(from)}"]`) : menu.querySelector(`[data-to="${from}"]`));
      if (over) {
        pane.scrollTop = top;
        if (first) {
          win.focus({ preventScroll: true });
          motion.dim(root, true);
          motion.dialogIn(win);
        } else if (at && (INSIDE[from] === at || INSIDE[at] === from)) {
          motion.pageIn(part(id), true, back ? -1 : 1);
          (row || part(id).querySelector("h2")).focus({ preventScroll: true });
        }
      } else {
        window.scrollTo(0, top);
        const page = at ? part(at) : $("setNav");
        if (!first && from !== at) motion.pageIn(page, true, depth(at) > depth(from) ? 1 : -1);
        if (at || !first) (row || (at ? page.querySelector("h2") : $("setName"))).focus({ preventScroll: true });
      }
      if (over && at === "hints" && location.hash === "#hints") part(at).querySelector("h2").focus({ preventScroll: true });
    }
    // The window keeps the app in view, but out of reach.
    function setModal(on) {
      root.setAttribute("role", on ? "dialog" : "region");
      if (on) root.setAttribute("aria-modal", "true");
      else root.removeAttribute("aria-modal");
    }
    async function close() {
      const over = root.classList.contains("over");
      setModal(false);
      setCover(root, false);
      if (over) {
        root.classList.add("leaving");
        const back = opener && opener.isConnected && opener !== document.body && opener.getClientRects().length ? opener : $("setOpen");
        back.focus({ preventScroll: true });
        motion.dim(root, false);
        await motion.dialogOut(win);
        if (was !== null) return; // opened again on the way out
      }
      root.hidden = true;
      root.classList.remove("leaving");
    }
    window.addEventListener("hashchange", openPart);
    wide.addEventListener("change", openPart);

    root.addEventListener("click", (e) => {
      const a = e.target.closest("a[href^='#']");
      if (!a || a.hash === "" || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      if (a.matches(".back")) goUp(a.hash);
      else stepTo(a.hash);
    });
    let down = null;
    root.addEventListener("pointerdown", (e) => { down = e.target; });
    root.addEventListener("click", (e) => { if (e.target === root && down === root && wide.matches) location.hash = ""; });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || was === null || !wide.matches || root.inert || document.querySelector("dialog[open]:not(.leaving)")) return;
      if (find.value) return clear();
      location.hash = "";
    });

    // ---- Search ----
    // Everything with a name in the parts: headings, switches, fields and buttons.
    function rowsOf(id) {
      const box = part(id), out = [];
      for (const el of box.querySelectorAll("h3, label, button, a.act, a.setrow, .brow b, summary")) {
        const up = el.closest("[hidden]");
        if (up && up !== box && !up.contains(box)) continue;
        const own = el.matches("label, .setrow") ? el.querySelector("b > span") || el.querySelector("b, span") : el.querySelector("b") || el;
        const text = (el.dataset.find || (own && own.textContent) || "").trim();
        if (text && !out.some((o) => o.text === text)) out.push({ id, text, el });
      }
      return out;
    }
    function clear() {
      find.value = "";
      search();
    }
    function search() {
      const q = find.value.trim().toLocaleLowerCase();
      menu.hidden = !!q;
      found.hidden = !q;
      if (!q) return;
      const has = (s) => s.toLocaleLowerCase().includes(q);
      const hits = ORDER.filter((id) => !ROWS[id].off || !ROWS[id].off()).flatMap((id) => [
        ...(has(titleOf(id)) || has(ROWS[id].note()) ? [{ id, text: "" }] : []),
        ...rowsOf(id).filter((x) => has(x.text)),
      ]);
      found.replaceChildren(...hits.map((x) => {
        const b = document.createElement("button"), name = document.createElement("b");
        b.type = "button";
        b.dataset.found = x.id;
        name.dir = "auto";
        name.textContent = x.text || titleOf(x.id);
        b.append(name, ...(x.text ? [small("", titleOf(x.id))] : []));
        b.addEventListener("click", () => openFound(x));
        return b;
      }));
      if (!hits.length) found.append(small("setnone", t("Nothing found.")));
    }
    function openFound({ id, el }) {
      const to = link(id);
      const mark = () => {
        if (!el || !el.isConnected) return;
        el.scrollIntoView({ block: "center" });
        el.classList.add("setlit");
        setTimeout(() => el.classList.remove("setlit"), LIT);
        const press = el.matches("label") ? el.querySelector("input, select, textarea") : el.matches("button, a") ? el : null;
        if (press) press.focus({ preventScroll: true });
      };
      if (location.hash === to) { clear(); return mark(); }
      window.addEventListener("hashchange", mark, { once: true }); // after openPart()'s own
      stepTo(to);
    }
    find.addEventListener("input", search);
    find.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !found.querySelector("button")) return;
      e.preventDefault();
      found.querySelector("button").click();
    });

    const redraw = () => { if (!root.hidden) drawStates(); };
    sync.onState((s) => { mode = s.mode; redraw(); });
    store.doc("meta/prefs").onSnapshot(redraw);
    store.doc("meta/run").onSnapshot(redraw);
    for (const c of ["items", "awaiting"]) store.collection(c).onSnapshot(redraw);
    for (const what of ["click", "change"]) $("themes").addEventListener(what, redraw);
    $("setX").addEventListener("click", () => { location.hash = ""; });
    openPart();
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startSetMenu = startSetMenu;
})();
