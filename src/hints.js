// Hints: small tips beside the part of the app they're about, on
// window.TaskCenter.startHints. Each is one entry in HINTS. app.js starts
// this last, and tasks.js calls lookNow() whenever it has drawn something.
//
// One shows at a time, and one new one a day, except the `first` ones,
// which answer what the person just made or is typing. In a list a hint comes only
// with a new view, never under a finger that is ticking tasks. Closing one
// or pressing Proceed stops it popping up on every device, and removing it
// from the list in Settings takes it off there: meta/prefs.hints holds
// { off, look: "bulb", closed: { <id>: day }, removed: { <id>: day } }. Which day each showed, and
// what the person already knows how to do, is this device's own.
(function () {
  const KEY = "task-center.hints", DAYS = 3; // one that's ignored stops after this many days
  const PATH = {
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0012 3z"/>',
    help: '<path d="M9.200 9.200a2.900 2.900 0 115 2c-1 1-2.200 1.500-2.200 3M12 17.500h.01"/>',
    close: '<path d="M7 7l10 10M17 7L7 17"/>',
  };
  const BOARDS = 5, TAGS = 5, TASKS = 15, DAY_LOAD = 4, UNSYNCED = 10, QUIET = 30, EXAM_SOON = 21, SAME = 2, DATED = 3, LINES = 3;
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

    // What each hint is. fits(f), told tasks.js's facts(), is what the hint is about, such as a task or a board, or nothing when
    // it has nothing to say: the list in Settings shows the ones that fit. when(f) is the same for showing it in the app, where
    // it isn't just that. where() is the part of the app it's about, for that list. at() is what it goes after, and known(f) is true once the person has used what it's about.
    // Proceed calls start(x), if there is one, and then guides through steps(x), see guide.js. A tip with nothing to change has
    // no steps. In the add and edit form only the `form` ones show, and there only they do.
    const named = (title) => (i) => bare(i.title) === bare(title);
    const mine = (f) => f.tasks.filter((i) => i.own);
    const inForm = (f) => f.form && f.form.isNew && f.form.title;
    const visit = (hash) => { location.hash = hash; };
    // Proceed goes to the right place by itself: a step with `press` is a button the guide presses, unless it's done already.
    const openTask = (x) => ({ press: true, at: () => (x.id ? document.querySelector(`#list [data-ed="${CSS.escape(x.id)}"]`) : null), done: () => !!$("ed-title") });
    const saveForm = () => ({ at: () => document.querySelector(".edf [type=submit]"), done: () => !document.querySelector(".edf"), text: () => t("Press the button to keep it.") });
    const toBoard = (x) => {
      if (!x.id) return; // it's the form that is open now
      visit("");
      tasks.show(x.tab);
    };
    // The board a task is on, for the table's Where.
    const onBoard = (x, f) => (f.boards.find((b) => b.tab === x.tab) || { name: "" }).name;
    // The six a courses board comes with are no reason to suggest anything.
    const manyTags = (f, names) => names.length > TAGS && names.some(f.ownTag);
    const HINTS = [
      {
        id: "boards", first: true, bar: true,
        fits: (f) => (!f.onePage && f.shown > BOARDS ? { n: f.shown } : null),
        when: (f) => !f.pageSet && f.shown > BOARDS && { n: f.shown },
        where: () => t("Boards bar"),
        title: () => t("Shorten the board bar"),
        text: (x) => t("You have {n} boards. One page of tiles keeps this bar short.", x),
        start: () => visit("#settings/features"),
        steps: () => [
          { at: () => document.querySelector("[data-feature=boardpage]").closest("label"), done: () => tasks.facts().onePage, text: () => t("Switch on “One page for all boards”. You can switch it off here any time."), after: () => { visit(""); tasks.show("boards"); } },
          { at: () => $("tabs"), text: () => t("All your boards are under Boards now.") },
        ],
      },
      {
        id: "exam", form: true, first: true, at: () => $("ed-exl"),
        fits: (f) => f.tasks.find((i) => i.canExam && !i.done && EXAM.test(i.title)),
        when: (f) => !field("exam").checked && EXAM.test(f.form.title) && { title: f.form.title },
        where: onBoard,
        title: (x) => t("Make “{t}” an exam", { t: x.title }),
        text: () => t("Is this an exam? Switch this on for sittings and a prep page."),
        start: toBoard,
        steps: (x) => [
          openTask(x),
          { at: () => $("ed-exl"), done: () => !!field("sits"), text: () => t("Switch on “This is an exam”. Its date becomes the first sitting.") },
          { at: () => field("sits"), text: () => t("Check the sitting's date. You can add more sittings later.") },
        ],
      },
      {
        id: "tags", form: true, first: true, at: () => $("ed-tagbox"),
        known: (f) => f.typesTags,
        fits: (f) => f.boards.find((b) => b.shown && manyTags(f, b.tags)),
        // Counted in the form, so ones just added there count too.
        when: (f) => manyTags(f, [...document.querySelectorAll("#ed-tagbox [data-tg]")].map((b) => b.dataset.tg)) && { back: true },
        where: () => t("Add form"),
        title: () => t("Find tags by typing"),
        text: () => t("That's a lot of tags. You can type to find one instead."),
        start: () => visit("#settings/features"),
        steps: (x) => [
          { at: () => document.querySelector("[data-feature=tagtype]").closest("label"), done: () => tasks.facts().typesTags, text: () => t("Switch on “Type to find tags”. You can switch it off here any time."), after: () => { if (x.back) visit(""); } },
          ...(x.back ? [{ at: () => $("ed-tagbox"), text: () => t("Type a few letters here, and pick the tag.") }] : []),
        ],
      },
      {
        id: "repeat", form: true, first: true, at: () => $("eh-repeat"),
        known: (f) => mine(f).some((i) => i.repeat),
        fits: (f) => f.canRepeat && mine(f).find((i) => !i.done && i.due && mine(f).some((o) => named(i.title)(o) && weekBefore(o.due, i.due.slice(0, 10)))),
        when: (f) => inForm(f) && f.form.date && field("repeat") && !field("repeat").value && mine(f).some((i) => named(f.form.title)(i) && weekBefore(i.due, f.form.date)) && { title: f.form.title },
        where: onBoard,
        title: (x) => t("Make “{t}” repeat", { t: x.title }),
        text: () => t("Every week? Set it to repeat, and ticking it moves it to the next one."),
        start: toBoard,
        steps: (x) => [openTask(x), { at: () => field("repeat").closest(".ef"), done: () => !!field("repeat").value, text: () => t("Choose how often it comes back.") }, saveForm()],
      },
      {
        id: "templates", form: true, first: true, at: () => $("eh-title"),
        known: () => !!Object.keys(prefs().templates || {}).length,
        fits: (f) => f.canTile && mine(f).find((i) => mine(f).filter(named(i.title)).length > SAME),
        when: (f) => f.canTile && inForm(f) && mine(f).filter(named(f.form.title)).length >= SAME && { title: f.form.title },
        where: () => t("Add form"),
        title: (x) => t("Save “{t}” as a template", { t: x.title }),
        text: () => t("You add this often. As a template, it's one tap."),
        start: (x) => { if (x.id) visit(""); },
        steps: (x) => [
          { press: true, at: () => $("addTask"), done: () => !!$("ed-title") },
          { press: true, at: () => document.querySelector("#ed-tpls [data-tplnew]"), done: () => !!field("icon"), after: () => { field("title").value = x.title; } },
          { at: () => field("icon").closest(".ef"), text: () => t("Pick an icon for it.") },
          { ...saveForm(), done: () => !field("icon") },
        ],
      },
      {
        id: "subtasks", form: true, first: true, at: () => $("eh-note"),
        known: (f) => f.tasks.some((i) => i.steps),
        fits: (f) => f.canSplit && f.tasks.find((i) => !i.done && lines(i.note).length >= LINES),
        when: (f) => !!field("subs") && !field("subs").children.length && lines(field("note").value).length >= LINES && { title: f.form.title },
        where: onBoard,
        title: (x) => t("Split “{t}” into subtasks", { t: x.title }),
        text: () => t("Is this a list of steps? Subtasks give each one its own tick."),
        start: toBoard,
        steps: (x) => [
          openTask(x),
          {
            before() {
              if (field("subs").children.length) return;
              for (const l of lines(field("note").value)) {
                document.querySelector(".edf [data-ea=addsub]").click();
                field("subs").lastElementChild.querySelector("input").value = l;
              }
            },
            at: () => field("subs").closest(".ef"), text: () => t("Each line of the note is a subtask now. Change any you like."),
          },
          saveForm(),
        ],
      },
      {
        id: "date", form: true, at: () => $("eh-title"),
        fits: (f) => mine(f).filter((i) => i.due).length >= DATED,
        when: (f) => f.form.isNew && !f.form.title && mine(f).filter((i) => i.due).length >= DATED,
        where: () => t("Add form"),
        title: () => t("Type the date in the title"),
        text: (x, listed) => (listed ? t("In a new task, type “Dentist Tuesday 10:30”. The app then offers to set the date.") : t("You can type “Dentist Tuesday 10:30” here. The app then offers to set the date.")),
      },
      {
        id: "prep", at: () => $("prepForm"),
        fits: (f) => f.exams.find((x) => !x.prep && x.next && x.next - Date.now() < EXAM_SOON * MS),
        when: (f) => !!f.exam && !f.exam.prep && !!f.exam.next && f.exam.next - Date.now() < EXAM_SOON * MS && f.exam,
        where: () => t("Exam page"),
        title: (x) => t("Plan how to prepare for {t}", { t: x.title }),
        text: () => t("Add prep tasks with dates, and they show on your main list too."),
        start: (x) => visit("#exam/" + encodeURIComponent(x.id)),
        steps: (x) => [
          { at: () => $("prepTitle"), field: true, text: () => t("Write something to do before the exam. Then press Next."), ok: () => !!$("prepTitle").value.trim() },
          { at: () => $("prepDate"), text: () => t("Pick a day for it, or leave it empty.") },
          { at: () => document.querySelector("#prepForm [type=submit]"), done: () => tasks.facts().exams.some((e) => e.id === x.id && e.prep), text: () => t("Press Add.") },
        ],
      },
      {
        id: "backup", at: () => $("sync"),
        known: () => mode !== "device",
        fits: (f) => f.tasks.length >= UNSYNCED,
        where: () => t("Settings"),
        title: () => t("Back up your tasks"),
        text: () => t("These tasks are only on this device. Turn on sync or save a copy in Settings."),
        steps: () => [
          { open: () => visit("#settings/sync"), at: () => $("setup"), text: () => t("Sync keeps a private copy in your own GitHub account. To set it up, press Stop and answer the question here.") },
          { open: () => visit("#settings/copy"), at: () => $("saveCopy") || document.querySelector("[data-xt=full]"), text: () => t("Or save a copy to a file now and then, with this button.") },
        ],
      },
      {
        id: "week", bar: true,
        known: (f) => f.tab === "week",
        fits: (f) => f.canWeek && f.busiest.n >= DAY_LOAD && f.busiest,
        where: () => t("Week"),
        title: () => t("See your whole week"),
        text: (x) => t("{day} has {n} tasks. See the whole week.", { day: x.day.toLocaleDateString(tasks.locale, { weekday: "long" }), n: x.n }),
        start: () => { visit(""); tasks.show("week"); },
        steps: () => [
          { at: () => $("list"), text: () => t("Here is how full each day is. Move a task by changing its date.") },
        ],
      },
      {
        id: "sort", at: () => document.querySelector("#tools .srt"),
        known: (f) => f.sorted,
        fits: (f) => f.boards.find((b) => b.open > TASKS),
        when: (f) => f.boards.find((b) => b.tab === f.tab && b.open > TASKS),
        where: (x) => x.name,
        title: (x) => t("Sort {b}", { b: x.name }),
        text: () => t("Long list? You can sort it, by priority for example."),
        start: (x) => { visit(""); tasks.show(x.tab); },
        steps: () => [
          { press: true, at: () => $("filt"), done: () => $("sortA").getClientRects().length > 0 },
          { at: () => $("sortA").closest("label"), done: () => tasks.facts().sorted, text: () => t("Choose what comes first.") },
        ],
      },
      {
        id: "quiet", at: () => document.querySelector("#list > .empty"),
        fits: (f) => f.boards.find(unused),
        when: (f) => f.boards.find((b) => b.tab === f.tab && unused(b)),
        where: () => t("Boards bar"),
        title: (x) => t("Hide {b} from the bar", { b: x.name }),
        text: () => t("Not using this board? You can hide it from the bar."),
        start: (x) => { visit(""); tasks.show(x.tab); },
        steps: () => [
          { press: true, at: () => $("boardSet"), done: () => $("boardBox").open },
          { at: () => $("bd-show").closest("label"), done: () => !$("bd-show").checked, text: () => t("Switch off “Show in the bar”. Its tasks stay.") },
          { at: () => document.querySelector("#boardBox [type=submit]"), done: () => !$("boardBox").open, text: () => t("Press the button to keep it.") },
        ],
      },
    ];
    const unused = (b) => b.shown && !b.open && !!b.last && Date.now() - b.last > QUIET * MS;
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
    const guide = window.TaskCenter.createGuide({ i18n, motion });
    let ready = false, mode = "device", now = null, about = null, view = "", drawn = "", open = false;
    // An empty line of a form's hints isn't drawn, so its field answers for it.
    const seen = (el) => !!el && (el.matches(".ehint:empty") ? el.parentElement : el).getClientRects().length > 0;
    const covered = () => !$("welcome").hidden || !$("settings").matches("[hidden], .leaving") || seen($("start")) || !!document.querySelector("dialog[open]:not(.leaving)");

    function lookNow() {
      if (!ready) return;
      const f = tasks.facts(), today = isoDay(new Date()), at = [location.hash, f.tab, !!f.form].join(), fresh = at !== view;
      view = at;
      for (const h of HINTS) if (h.known && h.known(f)) learn(h.id);
      drawList(f);
      const can = set().off || covered() || guide.on() ? [] : HINTS.filter((h) =>
        !!h.form === !!f.form && !ended(h.id, today) && (h.first || own.day !== today || own.id === h.id) && seen(h.bar ? $("tabs") : h.at()) && (h.when || h.fits)(f));
      const h = can.find((x) => x === now) || (f.form || fresh ? can[0] : null) || null;
      if (h !== now) open = false;
      now = h;
      about = h && (h.when || h.fits)(f);
      if (h) count(h, today);
      holdPlace(f.form);
      drawTip();
    }
    // A page's hint goes while the task form is open, but the page behind the form doesn't move: its room stays.
    let room = null;
    function holdPlace(form) {
      if (!form && room) room = room.remove();
      if (!form || room || !node.isConnected || node.closest("#edBox, #hintBar") || node.classList.contains("tipb")) return; // these take no room
      const note = node.querySelector(".tipn"), { margin } = getComputedStyle(note);
      room = document.createElement("div");
      Object.assign(room.style, { height: note.getBoundingClientRect().height + "px", margin });
      node.after(room);
    }

    // ---- Drawing it ----
    function drawTip() {
      const bulb = set().look === "bulb", h = now;
      if (!h) {
        node.remove();
        drawn = "";
      } else {
        const text = h.text(about), was = [h.id, bulb, open, text].join("|");
        if (was !== drawn) {
          drawn = was;
          node.dataset.hint = h.id;
          node.className = "tip" + (bulb ? " tipb" : "") + (h.form ? " ew" : "");
          node.innerHTML = (bulb ? `<button type="button" class="bulb" id="hintBulb" aria-expanded="${open}" aria-label="${t("Hint")}"><span>${hintIcon("bulb")}</span></button>` : "") +
            (bulb && !open ? "" : `<div class="tipn" role="note">${bulb ? "" : hintIcon("bulb")}<div class="tipt"><p></p></div>
<button type="button" class="tipx" id="hintHelp" aria-label="${t("About hints")}" title="${t("About hints")}">${hintIcon("help")}</button><button type="button" class="tipx" id="hintClose" aria-label="${t("Close this hint")}" title="${t("Close this hint")}">${hintIcon("close")}</button>${h.steps ? `<button type="button" class="act go" id="hintGo">${t("Proceed")}</button>` : ""}</div>`);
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
    const dismiss = async (id) => {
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
      else if (b.id === "hintClose") dismiss(h.id);
      else {
        const x = about;
        await end(h.id);
        proceed(h, x);
      }
    });
    function proceed(h, x) {
      if (h.start) h.start(x);
      guide.run(h.title(x), h.steps(x), lookNow, () => tasks.toast(t("Couldn't get there from here. Try again from the list.")));
      lookNow();
    }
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
    };
    // What fits the way the app is used now, most useful first. Tasks change it, so it's drawn again with them.
    let listed = "";
    function drawList(f) {
      if ($("hintName").closest("section").hidden) return;
      const gone = set().removed || {}, fit = HINTS.map((h) => ({ h, x: !gone[h.id] && !(own.known || {})[h.id] && h.fits(f) })).filter(({ x }) => x);
      const rows = fit.map(({ h, x }) => ({ h, x, title: h.title(x), text: h.text(x, true), where: h.where(x, f) }));
      $("hintsBack").disabled = ![gone, set().closed, own.seen, own.known].some((o) => o && Object.keys(o).length);
      const is = JSON.stringify(rows.map((r) => [r.title, r.text, r.where]));
      if (is === listed) return;
      listed = is;
      $("hintNone").hidden = !!rows.length;
      $("hintTable").hidden = !rows.length;
      $("hintList").replaceChildren(...rows.map(({ h, x, title, text, where }) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<th scope="row"><b dir="auto"></b><small dir="auto"></small></th><td class="wh" dir="auto"></td><td class="bt">${h.steps ? `<button type="button" class="act go" data-hintgo="${h.id}">${t("Proceed")}</button>` : ""}</td><td class="bt"><button type="button" class="tipx" data-hintrm="${h.id}">${hintIcon("close")}</button></td>`;
        tr.querySelector("b").textContent = title;
        tr.querySelector("small").textContent = text;
        tr.querySelector(".wh").textContent = where;
        tr.querySelector(".tipx").setAttribute("aria-label", t("Remove “{t}” from the list", { t: title }));
        tr.querySelector(".tipx").addEventListener("click", async () => {
          await saveSet({ removed: { ...set().removed, [h.id]: isoDay(new Date()) } });
          ($("hintList").querySelector("button") || $("hintsBack")).focus();
          tasks.toast(t("Removed"), async () => {
            const { [h.id]: day, ...rest } = set().removed || {};
            await saveSet({ removed: rest });
          });
        });
        if (h.steps) tr.querySelector(".act").addEventListener("click", () => {
          if (!tasks.facts().form) return proceed(h, x);
          location.hash = "";
          tasks.toast(t("Save or cancel this one first."));
        });
        return tr;
      }));
    }
    $("hintsOn").addEventListener("change", (e) => saveSet({ off: !e.target.checked }));
    $("hintLook").addEventListener("change", (e) => saveSet({ look: e.target.value }));
    $("hintsBack").addEventListener("click", async () => {
      own = {};
      keepOwn({});
      await saveSet({ closed: {}, removed: {} });
      drawSet();
      lookNow();
      tasks.toast(t("The list is reset, and closed hints can show again"));
    });
    window.addEventListener("hashchange", lookNow); // setmenu.js has opened the list, if that's where this goes

    tasks.onDraw(lookNow);
    sync.onState((s) => { mode = s.mode; });
    // After every page has drawn what the store holds, so the first look sees the finished app, before it's painted.
    store.doc("meta/prefs").onSnapshot(() => {
      ready = true;
      drawSet();
      lookNow();
    });
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startHints = startHints;
})();
