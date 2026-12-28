// The Features part of Settings, on window.TaskCenter.startFeatures: ready
// sets on top, a search, and every switch under where you meet it. Which
// features there are, their words, groups and defaults are in tasks.js.
//
// Features that go together are drawn as one row: a strip where one is picked,
// or chips where any can be on (BOXES in tasks.js). A strip's choice is about
// looks, so it isn't counted, and no set changes it.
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
    const setFits = (id, list) => list.every((f) => f.look || f.set === SETS[id].wants(f));
    const setNow = (list) => ["studies", "simple", "all"].find((id) => setFits(id, list)) || "own";
    function pickSet(id) {
      const { features = {}, featuresOwn } = prefsNow(), list = tasks.features().filter((f) => f.listed), was = setNow(list);
      if (id === was) return;
      const own = was === "own" ? features : featuresOwn;
      // How things look stays as it is, and so do templates that are on, however they show.
      const templates = list.find((f) => f.key === "tpltiles").set;
      const kept = Object.fromEntries(Object.entries(features).filter(([k]) => ["tagtype", "boardpage", "tasks", "practice"].includes(k) || (id !== "own" && templates && k.startsWith("tplt"))));
      const wants = id === "own" ? own : id === "studies" ? {} : { ...features, ...Object.fromEntries(list.filter((f) => !f.look).map((f) => [f.key, SETS[id].wants(f)])) };
      const next = { ...wants, ...kept };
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
    const rows = [], groups = new Map();
    const flipTo = (change) => savePrefs({ features: { ...prefsNow().features, ...change } });
    function wordsOf(title) {
      const words = document.createElement("span"), name = document.createElement("b"), note = document.createElement("small");
      name.textContent = title;
      words.append(name, note);
      return { words, name, note };
    }
    function switchRow(f) {
      const row = document.createElement("label"), { words, name, note } = wordsOf(f.name), on = document.createElement("input");
      row.className = "swl";
      on.type = "checkbox";
      on.className = "sw";
      on.dataset.feature = f.key;
      on.addEventListener("change", () => flipTo({ [f.key]: on.checked }));
      row.append(words, on);
      return { row, name, note, keys: [f.key], inputs: [on] };
    }
    function boxRow(x) {
      const row = document.createElement("div"), { words, name, note } = wordsOf(x.name), all = document.createElement("div");
      const keys = x.options.map(([k]) => k).filter(Boolean), id = "box-" + keys[0];
      row.className = "swl fbox";
      row.setAttribute("role", x.one ? "radiogroup" : "group");
      row.setAttribute("aria-labelledby", id);
      name.id = id;
      all.className = x.one ? "strip1" : "chips";
      const inputs = x.options.map(([k, label]) => {
        const one = document.createElement("label"), on = document.createElement("input"), text = document.createElement("span");
        on.type = x.one ? "radio" : "checkbox";
        if (x.one) on.name = id;
        if (k) on.dataset.feature = k;
        else on.dataset.base = keys[0];
        on.addEventListener("change", () => flipTo(x.one ? Object.fromEntries(keys.map((o) => [o, o === k])) : { [k]: on.checked }));
        text.textContent = label;
        one.dataset.find = x.name + ": " + label; // what Settings' own search lists it as
        one.append(on, text);
        all.append(one);
        return on;
      });
      row.append(words, all);
      return { row, name, note, keys, inputs, x };
    }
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
      const together = tasks.boxes.find((x) => x.options.some(([k]) => k === f.key));
      if (together && f.key !== together.options.find(([k]) => k)[0]) continue; // drawn with the first of them
      const r = together ? boxRow(together) : switchRow(f);
      if (f.part) r.row.classList.add("fpart");
      if (Array.isArray(seen) && r.keys.some((k) => !seen.includes(k))) {
        const mark = document.createElement("em");
        mark.className = "pill";
        mark.textContent = t("New");
        r.name.after(mark);
      }
      groups.get(f.group).el.append(r.row);
      rows.push({ ...r, group: f.group, part: f.part, shown: false });
    }
    const none = document.createElement("p");
    none.className = "hint";
    none.textContent = t("Nothing found.");
    box.append(none);

    let drawn = false;
    function drawFeatures() {
      const all = tasks.features(), list = all.filter((f) => f.listed), at = setNow(list), q = find.value.trim().toLocaleLowerCase();
      // For exam prep alone there's nothing to pick a set of.
      for (const id of ["featSets", "featAbout", "featFind"]) $(id).hidden = !tasks.isOn("tasks");
      const by = Object.fromEntries(all.map((f) => [f.key, f]));
      for (const b of sets.children) {
        const id = b.dataset.set, wants = SETS[id].wants;
        b.hidden = id === "own" && at !== "own" && !prefsNow().featuresOwn;
        b.setAttribute("aria-pressed", id === at);
        const own = prefsNow().featuresOwn || {}, has = (k) => (k in own ? own[k] : all.find((f) => f.key === k).usual);
        const counts = (f) => !f.look && (wants ? wants(f) : has(f.key) || (f.key === "tpltiles" && has("tpltype")));
        const count = id === at ? tasks.onCount(all).a : list.filter(counts).length;
        b.lastChild.textContent = t("{n} on", { n: count });
      }
      $("featAbout").textContent = SETS[at].about;
      // Searching shows what's kept out of the way too: one that needs another, or that nothing here uses yet.
      for (const r of rows) {
        const { row, note, inputs, x } = r, its = r.keys.map((k) => by[k]), locked = its.every((f) => f.locked);
        const words = [r.name.textContent, r.group, ...its.flatMap((f) => [f.name, f.note]), ...(x ? x.options.flatMap(([, label, about]) => [label, about || ""]) : [])];
        const show = q ? words.some((s) => s.toLocaleLowerCase().includes(q)) : its.some((f) => f.listed) && !locked;
        const picked = its.find((f) => f.on);
        for (const on of inputs) {
          const k = on.dataset.feature;
          on.checked = k ? by[k].on : !picked;
          on.disabled = locked || its[0].stuck;
        }
        const about = !x ? its[0].note : x.one ? x.options.find(([k]) => k === (picked ? picked.key : ""))[2] : x.note;
        note.textContent = locked ? t("Needs “{name}” to be on.", { name: by[its[0].needs].name }) : its[0].stuck ? t("On for as long as tasks are off.") : about;
        // One that needs another comes and goes with it, in sight of the switch that did it.
        if (drawn && !q && r.part && show !== r.shown) {
          if (show) row.hidden = false;
          (show ? motion.dropIn(row) : motion.dropOut(row)).then(() => { row.hidden = !r.shown; });
        } else row.hidden = !show;
        r.shown = show;
      }
      for (const [name, g] of groups) {
        const n = tasks.onCount(all.filter((f) => f.group === name));
        g.n.textContent = n.b ? t("{a} of {b} on", n) : "";
        g.el.hidden = !rows.some((r) => r.group === name && r.shown);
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
      try { localStorage.setItem(SEEN, JSON.stringify(rows.flatMap((r) => r.keys))); } catch (e) { /* private window: nothing is marked new */ }
    }
    window.addEventListener("hashchange", noteSeen);
    noteSeen();
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startFeatures = startFeatures;
})();
