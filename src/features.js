// The Features part of Settings, on window.TaskCenter.startFeatures: ready
// sets on top, a search, and every switch under where you meet it. Which
// features there are, their words, groups and defaults are in tasks.js.
//
// A set isn't stored: it's shown as picked while the switches match it. When
// they match none, they're the person's own, and picking a set keeps them in
// meta/prefs.featuresOwn, so "My own" brings them back.
(function () {
  const SEEN = "task-center.features-seen"; // the features this device has shown, for the New mark
  const SIMPLE = ["tpltiles", "repeat", "subtasks", "subbar"];

  function startFeatures({ i18n, motion, store, tasks }) {
    const { t } = i18n;
    const { $ } = window.TaskCenter.dom;
    const box = $("featurePrefs"), sets = $("featSets"), find = $("featFind");
    const prefsNow = () => (store.all().meta || {}).prefs || {};
    const savePrefs = (change) => store.doc("meta/prefs").set({ ...prefsNow(), ...change });

    // ---- The sets ----
    // `wants` says if a set has a feature on.
    const SETS = {
      simple: { name: t("Simple"), about: t("Tasks and boards, with repeating tasks, subtasks and templates."), wants: (f) => SIMPLE.includes(f.key) },
      studies: { name: t("Studies"), about: t("What the app comes with: Simple, with courses, exams and lectures."), wants: (f) => f.usual },
      all: { name: t("Everything"), about: t("Every feature, Ask Claude too."), wants: () => true },
      own: { name: t("My own"), about: t("The features you chose yourself.") },
    };
    // Off with its parent, a feature still counts as wanted off or on by its own switch.
    const setFits = (id, list) => list.every((f) => f.set === SETS[id].wants(f));
    const setNow = (list) => ["studies", "simple", "all"].find((id) => setFits(id, list)) || "own";
    function pickSet(id) {
      const { features = {}, featuresOwn } = prefsNow(), list = tasks.features().filter((f) => f.listed), was = setNow(list);
      if (id === was) return;
      const own = was === "own" ? features : featuresOwn;
      const next = id === "own" ? own : id === "studies" ? {} : { ...features, ...Object.fromEntries(list.map((f) => [f.key, SETS[id].wants(f)])) };
      savePrefs({ features: next, ...(own ? { featuresOwn: own } : {}) });
    }
    sets.append(...Object.keys(SETS).map((id) => {
      const b = document.createElement("button"), name = document.createElement("b"), n = document.createElement("small");
      b.type = "button";
      b.dataset.set = id;
      name.textContent = SETS[id].name;
      b.append(name, " ", n);
      b.addEventListener("click", () => pickSet(id));
      return b;
    }));

    // ---- The switches ----
    const rows = new Map(), groups = new Map();
    let seen = null;
    try { seen = JSON.parse(localStorage.getItem(SEEN)); } catch (e) { /* unreadable: nothing is new */ }
    for (const f of tasks.features()) {
      if (!groups.has(f.group)) {
        const g = document.createElement("section"), head = document.createElement("div"), name = document.createElement("h3"), n = document.createElement("small");
        head.className = "fhead";
        name.textContent = f.group;
        head.append(name, n);
        g.append(head);
        groups.set(f.group, { el: g, n });
        box.append(g);
      }
      const row = document.createElement("label"), words = document.createElement("span"), name = document.createElement("b"), note = document.createElement("small"), on = document.createElement("input");
      row.className = "swl" + (f.part ? " fpart" : "");
      name.textContent = f.name;
      words.append(name);
      if (Array.isArray(seen) && !seen.includes(f.key)) {
        const mark = document.createElement("em");
        mark.className = "pill";
        mark.textContent = t("New");
        words.append(mark);
      }
      words.append(note);
      on.type = "checkbox";
      on.className = "sw";
      on.dataset.feature = f.key;
      on.addEventListener("change", () => savePrefs({ features: { ...prefsNow().features, [f.key]: on.checked } }));
      row.append(words, on);
      groups.get(f.group).el.append(row);
      rows.set(f.key, { row, on, note, shown: false });
    }
    const none = document.createElement("p");
    none.className = "hint";
    none.textContent = t("Nothing found.");
    box.append(none);

    let drawn = false;
    function drawFeatures() {
      const all = tasks.features(), list = all.filter((f) => f.listed), at = setNow(list), q = find.value.trim().toLocaleLowerCase();
      const names = Object.fromEntries(all.map((f) => [f.key, f.name]));
      for (const b of sets.children) {
        const id = b.dataset.set, wants = SETS[id].wants;
        b.hidden = id === "own" && at !== "own" && !prefsNow().featuresOwn;
        b.setAttribute("aria-pressed", id === at);
        const own = prefsNow().featuresOwn || {};
        const count = id === at ? list.filter((f) => f.on).length : list.filter((f) => (wants ? wants(f) : f.key in own ? own[f.key] : f.usual)).length;
        b.lastChild.textContent = t("{n} on", { n: count });
      }
      $("featAbout").textContent = SETS[at].about;
      // Searching shows what's kept out of the way too: one that needs another, or that nothing here uses yet.
      const isHit = (f) => [f.name, f.note, f.group].some((s) => s.toLocaleLowerCase().includes(q));
      for (const f of all) {
        const r = rows.get(f.key), { row, on, note } = r, show = q ? isHit(f) : f.listed && !f.locked;
        on.checked = f.on;
        on.disabled = f.locked;
        note.textContent = f.locked ? t("Needs “{name}” to be on.", { name: names[f.part] }) : f.note;
        // One that needs another comes and goes with it, in sight of the switch that did it.
        if (drawn && !q && f.part && show !== r.shown) {
          if (show) row.hidden = false;
          (show ? motion.dropIn(row) : motion.dropOut(row)).then(() => { row.hidden = !r.shown; });
        } else row.hidden = !show;
        r.shown = show;
      }
      for (const [name, g] of groups) {
        const its = list.filter((f) => f.group === name);
        g.n.textContent = t("{a} of {b} on", { a: its.filter((f) => f.on).length, b: its.length });
        g.el.hidden = !all.some((f) => f.group === name && rows.get(f.key).shown);
      }
      none.hidden = [...groups.values()].some((g) => !g.el.hidden);
      drawn = true;
    }
    for (const id of ["prefs", "run"]) store.doc("meta/" + id).onSnapshot(drawFeatures);
    store.collection("items").onSnapshot(drawFeatures);
    find.addEventListener("input", drawFeatures);

    // What's typed here never hides a switch someone is sent to: by a link, a hint's guide or Settings' own search.
    const showAll = () => {
      if (!find.value) return;
      find.value = "";
      drawFeatures();
    };
    $("setFind").addEventListener("focus", showAll);
    function noteSeen() {
      showAll();
      if (location.hash !== "#settings/features") return;
      try { localStorage.setItem(SEEN, JSON.stringify([...rows.keys()])); } catch (e) { /* private window: nothing is marked new */ }
    }
    window.addEventListener("hashchange", noteSeen);
    noteSeen();
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startFeatures = startFeatures;
})();
