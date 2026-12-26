// Hints: small tips beside the part of the app they're about, on
// window.TaskCenter.startHints. Each is one entry in HINTS. app.js starts
// this last, and tasks.js calls lookNow() whenever it has drawn something.
//
// One shows at a time, and one new one a day, except the `first` ones,
// which answer what the person just made or is typing. In a list a hint comes only
// with a new view, never under a finger that is ticking tasks. Closing one
// or pressing its button ends it on every device: meta/prefs.hints holds
// { off, look: "bulb", closed: { <id>: day } }. Which day each showed, and
// what the person already knows how to do, is this device's own.
(function () {
  const KEY = "task-center.hints", DAYS = 3; // one that's ignored stops after this many days
  const PATH = {
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0012 3z"/>',
    help: '<path d="M9.200 9.200a2.900 2.900 0 115 2c-1 1-2.200 1.500-2.200 3M12 17.500h.01"/>',
    close: '<path d="M7 7l10 10M17 7L7 17"/>',
  };
  const BOARDS = 5, TASKS = 15, DAY_LOAD = 4, UNSYNCED = 10, QUIET = 30, EXAM_SOON = 21, SAME = 2, DATED = 3, LINES = 3;
  const MS = 86400000;

  const bare = (s) => String(s || "").trim().toLowerCase();
  const isoDay = (d) => d.toLocaleDateString("en-CA");
  // The lines of a note, without the marks of a list.
  const lines = (note) => note.split("\n").map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, "").trim()).filter(Boolean);
  // Hebrew letters are no word characters to \b, and its prefixes stick to the word.
  const EXAM = /\b(?:exam|midterm)\b|(?:^|\s)[הב]?(?:מבחן|בוחן)(?=$|[\s,.:!?])/i;

  function startHints({ i18n, motion, store, sync, tasks }) {
    const { t } = i18n;
    const { $ } = window.TaskCenter.dom;
    const field = (k) => $("ed-" + k);
    const hintIcon = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${PATH[k]}</svg>`;

    // when(f) is told tasks.js's facts(). at() is what the hint goes after. known(f) is true once the person has used what it's
    // about. go is its button, if it has one. In the add and edit form only the `form` ones show, and there only they do.
    const HINTS = [
      {
        id: "boards", first: true, bar: true,
        when: (f) => !f.pageSet && f.boards > BOARDS,
        text: (f) => t("You have {n} boards. One page of tiles keeps this bar short.", { n: f.boards }),
        go: [() => t("Use one page"), async () => {
          const p = prefs();
          await store.doc("meta/prefs").set({ ...p, features: { ...p.features, boardpage: true } });
          tasks.show("boards");
        }],
      },
      {
        id: "exam", form: true, first: true, at: () => $("ed-exl"),
        when: (f) => !field("exam").checked && EXAM.test(f.form.title),
        text: () => t("Is this an exam? Switch this on for sittings and a prep page."),
        go: [() => t("Make it an exam"), () => field("exam").click()],
      },
      {
        id: "repeat", form: true, first: true, at: () => $("eh-repeat"),
        known: (f) => f.stored.some((i) => i.repeat && i.source === "page"),
        when: (f) => f.form.isNew && f.form.date && !field("repeat").value && f.stored.some((i) => bare(i.title) === bare(f.form.title) && weekBefore(i.due, f.form.date)),
        text: () => t("Every week? Set it to repeat, and ticking it moves it to the next one."),
        go: [() => t("Repeat every week"), () => {
          field("repeat").value = "weekly";
          field("repeat").dispatchEvent(new Event("input", { bubbles: true }));
        }],
      },
      {
        id: "templates", form: true, first: true, at: () => $("eh-title"),
        known: () => !!Object.keys(prefs().templates || {}).length,
        when: (f) => f.form.isNew && !!$("ed-tpls") && !!f.form.title && f.stored.filter((i) => bare(i.title) === bare(f.form.title)).length >= SAME,
        text: () => t("You add this often. Save it as a template?"),
        go: [() => t("Save as template"), () => $("ed-tpls").querySelector("[data-tplnew]").click()],
      },
      {
        id: "subtasks", form: true, first: true, at: () => $("eh-note"),
        known: (f) => f.stored.some((i) => (i.subtasks || (i.mine || {}).subtasks)),
        when: () => !!field("subs") && !field("subs").children.length && lines(field("note").value).length >= LINES,
        text: () => t("Is this a list of steps? Subtasks give each one its own tick."),
        go: [() => t("Make them subtasks"), () => {
          for (const l of lines(field("note").value)) {
            document.querySelector(".edf [data-ea=addsub]").click();
            field("subs").lastElementChild.querySelector("input").value = l;
          }
        }],
      },
      {
        id: "date", form: true, at: () => $("eh-title"),
        when: (f) => f.form.isNew && !f.form.title && f.stored.filter((i) => i.source === "page" && i.due && i.type !== "exam").length >= DATED,
        text: () => t("You can type “Dentist Tuesday 10:30” here. The app then offers to set the date."),
      },
      {
        id: "prep", at: () => $("prepForm"),
        when: (f) => !!f.exam && !f.exam.prep && !!f.exam.next && f.exam.next - Date.now() < EXAM_SOON * MS,
        text: () => t("Add prep tasks with dates, and they show on your main list too."),
      },
      {
        id: "backup", at: () => $("sync"),
        known: () => mode !== "device",
        when: (f) => f.stored.length >= UNSYNCED,
        text: () => t("These tasks are only on this device. Turn on sync or save a copy in Settings."),
        go: [() => t("Open Settings"), () => { location.hash = "#settings"; }],
      },
      {
        id: "week", bar: true,
        known: (f) => f.tab === "week",
        when: (f) => !!document.querySelector(".tab[data-tab=week]") && f.busiest.n >= DAY_LOAD,
        text: (f) => t("{day} has {n} tasks. See the whole week.", { day: f.busiest.day.toLocaleDateString(tasks.locale, { weekday: "long" }), n: f.busiest.n }),
        go: [() => t("Open Week"), () => tasks.show("week")],
      },
      {
        id: "sort", at: () => document.querySelector("#tools .srt"),
        known: (f) => f.sorted,
        when: (f) => !!f.board && f.board.open > TASKS,
        text: () => t("Long list? Sort it by priority or course."),
        go: [() => t("Choose the order"), () => {
          if ($("filt").getClientRects().length && !document.body.classList.contains("filters")) $("filt").click();
          $("sortA").focus();
        }],
      },
      {
        id: "quiet", at: () => document.querySelector("#list > .empty"),
        when: (f) => !!f.board && !f.board.open && !!f.board.last && Date.now() - f.board.last > QUIET * MS,
        text: () => t("Not using this board? You can hide it from the bar."),
        go: [() => t("Board settings"), () => $("boardSet").click()],
      },
    ];
    function weekBefore(due, date) {
      const [y, m, d] = date.split("-").map(Number);
      return !!due && due.slice(0, 10) === isoDay(new Date(y, m - 1, d - 7));
    }

    // ---- What's kept ----
    const prefs = () => (store.all().meta || {}).prefs || {};
    const set = () => prefs().hints || {};
    const saveSet = (change) => store.doc("meta/prefs").set({ ...prefs(), hints: { ...set(), ...change } });
    // { seen: { <id>: { n: days, day } }, known: { <id>: 1 }, day, id: the new one of that day }
    let own = {};
    try { own = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* unreadable: as if none showed */ }
    function keepOwn(change) {
      own = { ...own, ...change };
      try { localStorage.setItem(KEY, JSON.stringify(own)); } catch (e) { /* private window: until it closes */ }
    }
    const learn = (id) => { if (!(own.known || {})[id]) keepOwn({ known: { ...own.known, [id]: 1 } }); };
    function ended(id, today) {
      const s = (own.seen || {})[id];
      return !!(set().closed || {})[id] || !!(own.known || {})[id] || (!!s && s.n >= DAYS && s.day !== today);
    }
    const end = (id) => saveSet({ closed: { ...set().closed, [id]: isoDay(new Date()) } });
    function count(h, today) {
      const s = (own.seen || {})[h.id] || { n: 0 };
      if (s.day !== today) keepOwn({ seen: { ...own.seen, [h.id]: { n: s.n + 1, day: today } } });
      if (!h.first && own.day !== today) keepOwn({ day: today, id: h.id });
    }

    // ---- Which one shows ----
    const node = document.createElement("div");
    let ready = false, mode = "device", now = null, view = "", drawn = "", open = false;
    // An empty line of a form's hints isn't drawn, so its field answers for it.
    const seen = (el) => !!el && (el.matches(".ehint:empty") ? el.parentElement : el).getClientRects().length > 0;
    const covered = () => !$("welcome").hidden || seen($("start")) || !!document.querySelector("dialog[open]");

    function lookNow() {
      if (!ready) return;
      const f = tasks.facts(), today = isoDay(new Date()), at = [location.hash, f.tab, !!f.form].join(), fresh = at !== view;
      view = at;
      for (const h of HINTS) if (h.known && h.known(f)) learn(h.id);
      const can = set().off || covered() ? [] : HINTS.filter((h) =>
        !!h.form === !!f.form && !ended(h.id, today) && (h.first || own.day !== today || own.id === h.id) && seen(h.bar ? $("tabs") : h.at()) && h.when(f));
      const h = can.find((x) => x === now) || (f.form || fresh ? can[0] : null) || null;
      if (h !== now) open = false;
      now = h;
      if (h) count(h, today);
      drawTip(f);
    }

    // ---- Drawing it ----
    function drawTip(f) {
      const bulb = set().look === "bulb", h = now;
      if (!h) {
        node.remove();
        drawn = "";
      } else {
        const text = h.text(f), was = [h.id, bulb, open, text].join("|");
        if (was !== drawn) {
          drawn = was;
          node.dataset.hint = h.id;
          node.className = "tip" + (bulb ? " tipb" : "") + (h.form ? " ew" : "");
          node.innerHTML = (bulb ? `<button type="button" class="bulb" id="hintBulb" aria-expanded="${open}" aria-label="${t("Hint")}"><span>${hintIcon("bulb")}</span></button>` : "") +
            (bulb && !open ? "" : `<div class="tipn" role="note">${bulb ? "" : hintIcon("bulb")}<div class="tipt"><p></p>${h.go ? ` <button type="button" class="tipgo" id="hintGo">${h.go[0]()}</button>` : ""}</div>
<button type="button" class="tipx" id="hintHelp" aria-label="${t("About hints")}" title="${t("About hints")}">${hintIcon("help")}</button><button type="button" class="tipx" id="hintClose" aria-label="${t("Close this hint")}" title="${t("Close this hint")}">${hintIcon("close")}</button></div>`);
          if (node.querySelector("p")) node.querySelector("p").textContent = text;
        }
        // A redraw of the list takes the hint away with the rows, so it goes back in.
        if (h.bar) { if (node.parentNode !== $("hintBar")) $("hintBar").append(node); }
        else if (h.at().nextSibling !== node) h.at().after(node);
      }
      // On a phone the Add button moves up, clear of a note on the bar.
      const lift = h && h.bar && !bulb ? node.offsetHeight + 8 : 0;
      document.documentElement.style.setProperty("--tip-lift", lift + "px");
    }

    // ---- Using it ----
    const leave = async (id) => {
      await motion.dialogOut(node);
      await end(id);
    };
    function openTip(on) {
      open = on;
      lookNow();
      if ($("hintBulb")) $("hintBulb").focus({ preventScroll: true });
    }
    node.addEventListener("click", async (e) => {
      const b = e.target.closest("button"), h = now;
      if (!b || !h) return;
      e.stopPropagation(); // the form's own listener and the one below don't need to hear it
      if (b.id === "hintBulb") openTip(!open);
      else if (b.id === "hintHelp") location.hash = "#hints";
      else if (b.id === "hintClose") leave(h.id);
      else {
        await end(h.id);
        h.go[1]();
      }
    });
    node.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !open) return;
      e.stopPropagation();
      openTip(false);
    });
    document.addEventListener("click", (e) => {
      if (open && !node.contains(e.target)) {
        open = false;
        lookNow();
      }
      const b = e.target.closest("[data-ea=usedate], #saveCopy");
      if (b) learn(b.id === "saveCopy" ? "backup" : "date");
    });
    document.addEventListener("input", (e) => { if (e.target.closest(".edf")) lookNow(); });
    window.addEventListener("resize", lookNow);

    // ---- Its part of Settings ----
    const drawSet = () => {
      $("hintsOn").checked = !set().off;
      $("hintLook").value = set().look || "";
      $("hintLook").disabled = !!set().off;
      $("hintsBack").disabled = !Object.keys(set().closed || {}).length && !Object.keys(own.seen || {}).length;
    };
    $("hintsOn").addEventListener("change", (e) => saveSet({ off: !e.target.checked }));
    $("hintLook").addEventListener("change", (e) => saveSet({ look: e.target.value }));
    $("hintsBack").addEventListener("click", async () => {
      own = {};
      keepOwn({});
      await saveSet({ closed: {} });
      drawSet();
      tasks.toast(t("Hints can show again"));
    });
    // #hints is Settings, opened at its hints. route() in tasks.js has shown the page by the time this runs.
    const toCard = () => {
      if (location.hash !== "#hints") return;
      drawSet();
      $("hintCard").scrollIntoView({ block: "start" });
      $("hintName").focus({ preventScroll: true });
    };
    window.addEventListener("hashchange", toCard);

    tasks.onDraw(lookNow);
    sync.onState((s) => { mode = s.mode; });
    // After every page has drawn what the store holds, so the first look sees the finished app, before it's painted.
    store.doc("meta/prefs").onSnapshot(() => {
      ready = true;
      drawSet();
      lookNow();
      toCard();
    });
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startHints = startHints;
})();
