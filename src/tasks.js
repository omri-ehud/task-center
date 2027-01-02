// The task pages: the tabs and their lists, exam pages, and
// the form that adds and edits. app.js starts it with the store, and
// everything drawn comes from the store's snapshots.
//
// A task is the store's items/<id>. What the person changes on a Moodle
// task goes in item.mine (or item.mineWeek), never over Moodle's own
// fields, and eff() lays it on top.
(function () {
  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startTasks = startTasks;

  function startTasks({ i18n, motion, moves, groups, lessons, expect, banks, cards }) {
    const { $, say, esc, wide, setCover } = window.TaskCenter.dom;
    const db = groups.db; // the person's own tasks and the group boards'
    const { repeat, createWeek, quickAdd, createTemplates, createBoards, createTags, createAsk, createSkills, addLink, calendar } = window.TaskCenter;
    const LOC = i18n.lang === "he" ? "he-IL" : "en-GB";
    let UPDATED = "";
    const IC = {
      prep: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
      assignment: '<path d="M7 4h7l4 4v12H7z"/><path d="M10 12h5M10 16h5"/>',
      quiz: '<circle cx="12" cy="12" r="8.500"/><path d="M9.800 9.800a2.300 2.300 0 114 1.600c-.8.8-1.800 1.200-1.800 2.300M12 16.500h.01"/>',
      exam: '<path d="M3 9l9-4 9 4-9 4-9-4z"/><path d="M7 11v5c3 2 7 2 10 0v-5"/>',
      forum: '<path d="M4 5h16v11H10l-4 4v-4H4z"/>',
      lecture: '<path d="M4 15v-3a8 8 0 0116 0v3"/><path d="M4 14h3v6H5a1 1 0 01-1-1zM20 14h-3v6h2a1 1 0 001-1z"/>',
      recitation: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
      task: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
      errand: '<path d="M5 8h14l-1 12H6zM9 8a3 3 0 016 0"/>',
      appointment: '<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>',
      bill: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
      reading: '<path d="M12 6c-2-1.500-5-2-8-1.500V18c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V4.500C17 4 14 4.500 12 6zM12 6v13"/>',
      university: '<path d="M4 9l8-5 8 5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16"/>',
      idleon: '<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4M15 12h.01M18 14h.01"/>',
      today:
        '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>',
      fold: '<path d="M7 10l5 5 5-5"/>',
      again: '<path d="M4 12a8 8 0 0113.500-5.800L20 8.500M20 4v4.500h-4.500M20 12a8 8 0 01-13.500 5.800L4 15.500M4 20v-4.500h4.500"/>',
      clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
      week: '<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
      edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
      other: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
      ...createTemplates.ICONS,
      ...createBoards.ICONS,
      ...createAsk.ICONS,
    };
    const icon = (k) => (IC[k] ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>` : "");
    const EMO = Object.fromEntries(Object.keys(IC).map((k) => [k, icon(k)]));
    const TNAME = {
      assignment: i18n.t("Assignments"),
      quiz: i18n.t("Quizzes"),
      exam: i18n.t("Exams"),
      forum: i18n.t("Forums"),
      lecture: i18n.t("Lectures"),
      recitation: i18n.t("Recitations"),
      task: i18n.t("Tasks"),
      errand: i18n.t("Errands"),
      appointment: i18n.t("Appointments"),
      bill: i18n.t("Bills"),
      reading: i18n.t("Readings"),
      prep: i18n.t("Prep tasks"),
      university: i18n.t("University"),
      idleon: i18n.t("Idleon"),
    };
    // What can be switched off in Settings, meta/prefs.features: { <key>: false }. Off hides its tasks and screens and keeps the data.
    const FEATURES = {
      tasks: i18n.t("Tasks and boards"),
      practice: i18n.t("Exam prep"),
      courses: i18n.t("Courses"),
      exams: i18n.t("Exams"),
      lectures: i18n.t("Lectures & recitations"),
      idleon: i18n.t("Idleon"),
      repeat: i18n.t("Repeating tasks"),
      tagtype: i18n.t("Type to find tags"),
      tpltiles: i18n.t("Task templates in the add form"),
      tplbar: i18n.t("Quick add bar on Today"),
      tpltype: i18n.t("Suggest templates while typing"),
      subtasks: i18n.t("Subtasks"),
      subbar: i18n.t("Progress bar on subtasks"),
      boardpage: i18n.t("One page for all boards"),
      pencil: i18n.t("Pencil button on tasks"),
      tracker: i18n.t("Claude skills"),
      calendar: i18n.t("Calendar on each task"),
      calclaude: i18n.t("Claude makes calendar events"),
      asktop: i18n.t("Ask Claude button at the top"),
      asktask: i18n.t("Ask Claude on each task"),
      askbar: i18n.t("Ask Claude bar on Today"),
      addlink: i18n.t("Links that fill in a new task"),
    };
    const NOTES = {
      tasks: i18n.t("Off, the app is only for exam prep. Your tasks stay saved."),
      practice: i18n.t("Practise questions from past exams, and take mock exams."),
      calendar: i18n.t("Connects a task with its event in Google Calendar, from the task's form."),
      calclaude: i18n.t("A checkbox instead of the button. It needs the Claude skills, and Claude asks you first."),
      courses: i18n.t("Boards for your studies, with exams and lectures."),
      exams: i18n.t("A page for each exam, with its dates and prep tasks."),
      lectures: i18n.t("What to go over after each class."),
      idleon: i18n.t("A board for the game's daily and weekly tasks."),
      repeat: i18n.t("A task that comes back every day, week or month."),
      tagtype: i18n.t("A search box in place of the row of tags."),
      tpltiles: i18n.t("Tasks you add often, one tap away."),
      tplbar: i18n.t("Write a task in one line, with its day and time."),
      tpltype: i18n.t("Your templates show up as you write a title."),
      subtasks: i18n.t("Split a task into steps, each with its own tick."),
      subbar: i18n.t("Shows how many of the steps are done."),
      boardpage: i18n.t("One Boards button in the bar, in place of each board."),
      pencil: i18n.t("A pencil on each task. Pressing the task opens it either way."),
      tracker: i18n.t("What the skills found for you, in Settings and on Today."),
      asktop: i18n.t("Opens Claude with your tasks and a question. You see the text first."),
      asktask: i18n.t("Opens Claude with that task only."),
      askbar: i18n.t("Ready questions for Claude above your tasks."),
      addlink: i18n.t("Claude can give you a link that fills in the form. You press Add task yourself."),
    };
    // Where Settings lists each one: a part right after what it needs.
    const GROUPS = [
      [i18n.t("What the app is for"), ["tasks", "practice"]],
      [i18n.t("Adding a task"), ["tpltiles", "tpltype", "tagtype", "tplbar", "askbar"]],
      [i18n.t("Your tasks"), ["repeat", "subtasks", "subbar", "pencil", "asktask", "calendar", "calclaude"]],
      [i18n.t("Boards"), ["boardpage", "idleon"]],
      [i18n.t("Studies"), ["courses", "exams", "lectures", "tracker"]],
      [i18n.t("Claude"), ["asktop", "addlink"]],
    ];
    // Features drawn together. `one`: they do the same job in the same place, so one is picked, with "" for none of
    // them. Otherwise they only sit in the same place, and any of them can be on.
    const BOXES = [
      { one: true, name: i18n.t("Templates in the add form"), options: [["tpltiles", i18n.t("Tiles"), i18n.t("Always there, above the title.")], ["tpltype", i18n.t("As you type"), i18n.t("A list under the title.")], ["", i18n.t("Off"), i18n.t("No templates in the form.")]] },
      { one: true, name: i18n.t("Picking tags"), options: [["", i18n.t("Tap"), i18n.t("Every tag in a row.")], ["tagtype", i18n.t("Type"), i18n.t("A box that finds them.")]] },
      { name: i18n.t("Boxes on Today"), note: i18n.t("Above your tasks."), options: [["tplbar", i18n.t("Quick add")], ["askbar", i18n.t("Ask Claude")]] },
      { name: i18n.t("Buttons on each task"), note: i18n.t("Beside its title."), options: [["pencil", i18n.t("Pencil")], ["asktask", i18n.t("Ask Claude")]] },
      { one: true, name: i18n.t("Boards in the bar"), options: [["", i18n.t("Each board"), i18n.t("A button for every board.")], ["boardpage", i18n.t("One page"), i18n.t("One Boards button for all of them.")]] },
      { name: i18n.t("In your courses"), note: i18n.t("What a courses board has."), options: [["exams", i18n.t("Exams")], ["lectures", i18n.t("Lectures")]] },
    ];
    const LOOKS = ["tagtype", "boardpage", "tpltype", "tasks", "practice"]; // how something shows or what the app is for, not a feature more: not counted, and no set changes them
    const OFF = ["tplbar", "tpltype", "tagtype", "boardpage", "pencil", "asktop", "asktask", "askbar", "addlink"]; // off until they're switched on
    const PARTS = { exams: "courses", lectures: "courses", subbar: "subtasks", calclaude: "calendar" }; // off whenever this one is
    let switches = ((db.all().meta || {}).prefs || {}).features || {},
      skillRan = false; // meta/run is there: a Claude skill keeps this list
    // Without the skills, what only they fill in stays out of the way.
    const usesSkills = () => skillRan || stored.some((i) => ["moodle", "email"].includes(i.source));
    // Exam prep shows by itself once there's a question bank, and stays for as long as the app is open.
    let banksIn = false, hadBank = false;
    const usual = (k) => k === "practice" ? hadBank : !OFF.includes(k) && (!["tracker", "calclaude"].includes(k) || usesSkills());
    const isSet = (k) => (switches[k] == null ? usual(k) : switches[k]);
    // Without tasks there's only exam prep, so that's on and the rest is off.
    const isOn = (k) => k === "tasks" ? isSet(k) : !isOn("tasks") ? k === "practice" : isSet(k) && (!PARTS[k] || isOn(PARTS[k])) && !(k === "tpltype" && isSet("tpltiles"));
    // Idleon and what the skills do are listed once there's something for them, or they were switched on.
    const isListed = (k) => switches[k] === true || (["tracker", "calclaude"].includes(k) ? usesSkills() : k !== "idleon" || stored.some((i) => i.tab === "idleon"));
    // on: how it is now, set: its own switch, whatever it needs, usual: how it came. Templates count once, however they show.
    const features = () =>
      GROUPS.flatMap(([group, keys]) =>
        keys.map((k) => ({ key: k, group, name: FEATURES[k], note: NOTES[k], part: PARTS[k], needs: isOn("tasks") || k === "tasks" || k === "practice" ? PARTS[k] : "tasks", stuck: k === "practice" && !isOn("tasks"), set: isSet(k) || (k === "tpltiles" && isSet("tpltype")), on: isOn(k), look: LOOKS.includes(k), usual: usual(k), listed: isListed(k), locked: !isOn("tasks") ? k !== "tasks" && k !== "practice" : !!PARTS[k] && !isOn(PARTS[k]) })),
      );
    // How many of the features listed are on.
    const onCount = (list) => {
      const its = list.filter((f) => f.listed && !f.look);
      return { a: its.filter((f) => f.set && !f.locked).length, b: its.length };
    };
    const typeOn = (t) =>
      t === "exam" || t === "prep"
        ? isOn("exams")
        : STUDY[t]
          ? isOn("lectures")
          : t === "idleon"
            ? isOn("idleon")
            : !["assignment", "quiz", "forum", "university"].includes(t) || isOn("courses");
    const { WELCOME, isLesson } = window.TaskCenter;
    const isShown = (i) => boards.isOpen(tabOf(i)) && (!(isExam(i) || i.type === "prep" || isStudy(i)) || typeOn(i.type));
    // What the bar holds: Today, Week and the boards, or one entry for the page of boards.
    const bar = () => {
      const prepBar = isOn("practice") ? [{ key: "practice", name: FEATURES.practice, icon: "prep" }] : [];
      if (!isOn("tasks")) return prepBar;
      const all = [...prepBar, ...boards.views().filter((b) => !b.hidden), ...(isOn("boardpage") ? [] : boards.list().filter((b) => !b.hidden))];
      return isOn("boardpage") ? [...all, { key: "boards", name: i18n.t("Boards"), icon: "boards" }] : all;
    };
    const canShow = (k) => bar().some((b) => b.key === k) || (isOn("boardpage") && boards.list().some((b) => b.key === k));
    const tabOf = (i) => boards.keyOf(i.tab);
    const isGroup = groups.isGroup;
    const isCourses = (k) => isOn("courses") && !!(boards.get(k) || {}).courses;
    const hasExams = (k) => isCourses(k) && isOn("exams");
    const onHome = (i) => !boards.get(tabOf(i)).away; // in Today and Week
    const isMisc = (i) => tabOf(i) === "university" && i.category === "misc" && !STUDY[i.type]; // a lecture never shows under Misc
    const SRC = {
      page: [i18n.t("added by you"), "chat"],
      moodle: [i18n.t("Moodle"), "moodle"],
      email: [i18n.t("from email"), "email"],
      chat: [i18n.t("added by you"), "chat"],
      video: [i18n.t("from a video"), "chat"],
      save: [i18n.t("from your account"), "chat"],
    };
    const srcOf = (i) => i.source || (tabOf(i) === "university" && !isMisc(i) ? "moodle" : "chat");
    const isMoodleUrl = (u) => /^https:\/\/moodle\./.test(u || "");
    const TABKEY = "task-center-tab";
    let tab = "today";
    try {
      tab = localStorage.getItem(TABKEY) || tab;
    } catch (e) {}
    const STUDY = { lecture: i18n.t("Lecture"), recitation: i18n.t("Recitation") };
    const isStudy = (i) => !!STUDY[i.type];
    // A class from a calendar that isn't over yet. `opens` has the hour it ends; a class given another day here ends on that day.
    const isComing = (i) => isStudy(i) && !isDone(i) && !!i.opens && !!i.due && parse(i.due.slice(0, 10) + i.opens.slice(10)) > now;
    // An exam's sittings are kept by their Hebrew letters, which the skills write. English shows A, B, C.
    const MOEDS = ["א", "ב", "ג", "מ"];
    const sitName = (m) => {
      if (i18n.lang === "he" || !MOEDS.includes(m)) return i18n.t("Session {m}", { m });
      return m === "מ" ? "Special session" /* en-only: Hebrew returned above */ : i18n.t("Session {m}", { m: "ABC"[MOEDS.indexOf(m)] });
    };
    // Idleon tasks sit in sections by item.cat. A cat that isn't listed here gets a section of its own, named by its text.
    const CATS = { daily: i18n.t("Daily"), weekly: i18n.t("Weekly"), event: i18n.t("Event"), arcade: i18n.t("Arcade") },
      CATEND = { other: i18n.t("Other") };
    const catOf = (i) => (i.cat && i.cat !== "other" ? String(i.cat) : "other");
    const catN = (c) => CATS[c] || CATEND[c] || c.charAt(0).toUpperCase() + c.slice(1);
    const catKeys = () => [
      ...new Set([
        ...Object.keys(CATS),
        ...items
          .filter((i) => tabOf(i) === "idleon")
          .map(catOf)
          .filter((c) => c !== "other"),
        "other",
      ]),
    ];
    // Daily tasks: a tick counts only since the game's last daily reset (meta/run.idleonReset, "HH:MM" UTC).
    const isDaily = (i) => tabOf(i) === "idleon" && i.cat === "daily";
    let resetUTC = "13:28",
      tickAt = {};
    const lastReset = (i) => {
      const [h, m] = (i && /^\d\d:\d\d$/.test(i.resetUTC || "") ? i.resetUTC : resetUTC).split(":").map(Number),
        d = new Date();
      d.setUTCHours(h, m, 0, 0);
      if (d > new Date()) d.setUTCDate(d.getUTCDate() - 1);
      return d;
    };
    const nextReset = (i) => new Date(lastReset(i).getTime() + 864e5);
    // Weekly repeats (repeat:"weekly" plus a due date): the date moves on a week once it passes, and the tick clears with it.
    const isWeekly = (i) => tabOf(i) === "idleon" && i.repeat === "weekly" && !!i.due && !isDaily(i);
    // Every other repeating task (repeat.js): ticking it moves the date on, and a missed one stays overdue.
    const REPEATS = {
      daily: i18n.t("Every day"),
      weekly: i18n.t("Every week"),
      "2weeks": i18n.t("Every 2 weeks"),
      monthly: i18n.t("Every month"),
      yearly: i18n.t("Every year"),
    };
    const movesOn = (i) => repeat.EVERY.includes(i.repeat) && !!i.due && !isDaily(i) && !isWeekly(i) && kindOf(i._raw) === "own";
    const isRep = (i) => isDaily(i) || isWeekly(i);
    const roll = (i) => {
      if (!isWeekly(i)) return;
      const d = parse(i.due),
        n = new Date();
      if (d >= n) return;
      while (d < n) d.setDate(d.getDate() + 7);
      const p = (x) => String(x).padStart(2, "0");
      i.due =
        `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` +
        (i.due.includes("T") ? `T${p(d.getHours())}:${p(d.getMinutes())}` : "");
    };
    const repStart = (i) => {
      if (isDaily(i)) return lastReset(i);
      const d = parse(i.due);
      d.setDate(d.getDate() - 7);
      return d;
    };
    let skills = null; // the Claude skills part, made once the first drawing is done
    let afterDraw = () => {}; // hints.js looks again after each drawing
    let ed = null,
      loaded = false, // the tasks are in, so a board with none is really empty
      tickDocs = {};
    // An item as shown: Moodle's (or the weekly task's) stored fields with the person's own edits on top. _raw keeps the stored fields.
    function eff(r) {
      const x = { ...r };
      const put = (m) => {
        if (!m || typeof m !== "object") return;
        for (const k of Object.keys(m)) {
          if (k === "for" || k === "id") continue;
          if (k === "info") {
            x.info = { ...(r.info || {}), ...(m.info || {}) };
            continue;
          }
          if (m[k] === null) delete x[k];
          else x[k] = m[k];
        }
      };
      put(r.mine);
      if (r.mineWeek && r.mineWeek.for === (r.due || "")) put(r.mineWeek);
      if (r.type === "exam") x.type = "exam";
      x._raw = r;
      return x;
    }
    // Subtasks, item.subtasks: { <id>: { title, n, done } }, keyed so two devices' changes merge. n is the order and done is when it
    // was ticked, so on a task that resets itself they reset with it. A Moodle task's are in item.mine with the person's other edits.
    const opened = new Set(); // the tasks whose subtasks are unfolded
    const subsOf = (i) =>
      Object.entries(i.subtasks || {})
        .filter(([, s]) => s && s.title)
        .map(([id, s]) => ({ id, ...s }))
        .sort((a, b) => a.n - b.n || a.id.localeCompare(b.id));
    const subDone = (i, s) => !!s.done && (!isRep(i) || new Date(s.done) >= repStart(i));
    const ownFields = (raw) => kindOf(raw) === "own";
    const subsRaw = (raw) => (ownFields(raw) ? raw : raw.mine || {}).subtasks || {};
    function subsPatch(raw, subtasks) {
      const all = Object.keys(subtasks).length ? subtasks : undefined;
      if (ownFields(raw)) return { subtasks: all };
      const mine = patched(raw.mine || {}, { subtasks: all });
      return { mine: Object.keys(mine).length ? mine : undefined };
    }
    function subsHtml(i) {
      const subs = isOn("subtasks") ? subsOf(i) : [];
      if (!subs.length) return "";
      const n = subs.filter((s) => subDone(i, s)).length,
        on = opened.has(i.id);
      return `${isOn("subbar") ? `<div class="subbar"><i data-w="${Math.round((n / subs.length) * 100)}"></i></div>` : ""}<button type="button" class="subn" data-subs="${esc(i.id)}" aria-expanded="${on}">${i18n.t("{a} of {b} subtasks", { a: n, b: subs.length })}${icon("fold")}</button>${on ? `<div class="subs">${subs.map((s) => `<label><input type="checkbox" data-sub="${esc(s.id)}" data-of="${esc(i.id)}" ${subDone(i, s) ? "checked" : ""}><span dir="auto">${esc(s.title)}</span></label>`).join("")}</div>` : ""}`;
    }
    const drawBars = (root) => {
      for (const bar of root.querySelectorAll("[data-w]")) bar.style.width = bar.dataset.w + "%";
    };
    let items = [],
      stored = [], // every task, the switched-off ones too
      examIds = new Set();
    let ticked = {};
    const iso = (d) => d.toLocaleDateString("en-CA");
    const templates = createTemplates({ i18n, esc, icon });
    let tpls = {},
      tplEdit = false; // the templates' pencil is on
    const NOTAG = ["task", "exam", "prep"]; // types that aren't tags: no tag at all, and what the app itself makes
    const tagsOf = (i) => [...new Set([...(!i.type || NOTAG.includes(i.type) ? [] : [i.type]), ...(Array.isArray(i.tags) ? i.tags : [])])];
    const tagN = (t) => TLAB[t] || t;
    const COURSETAGS = ["assignment", "quiz", "forum", "reading", "lecture", "recitation"];
    const tags = createTags({
      i18n, esc, icon,
      label: (t) => tagN(t),
      boards: () => boards,
      usual: (k) => (isCourses(k) ? COURSETAGS : k === "idleon" ? ["idleon"] : ["errand", "appointment", "bill", "reading"]),
      used(k) {
        const n = { tags: {}, cats: {} },
          up = (o, x) => (o[x] = (o[x] || 0) + 1);
        for (const i of stored)
          if (tabOf(i) === k) {
            for (const t of tagsOf(i)) up(n.tags, t);
            if (i.course) up(n.cats, i.course);
          }
        return n;
      },
      fits: (t) => typeOn(t),
    });
    const boards = createBoards({
      i18n, store: db, esc, icon, motion, isOn,
      picker: templates.picker,
      names: tags.window,
      leave: tags.leave,
      tasksIn: (k) => stored.filter((i) => tabOf(i) === k),
      move: (its, to) => moveTasks(its, to),
      async remove(its) {
        expect(its.map((i) => "items/" + i.id));
        return undoAll(await each(its, (i) => takeOut(i.id)));
      },
      // A board added in Settings doesn't take the person out of there.
      open: (k) => !$("list").hidden && showTab(k),
      toast,
    });
    let tabPrefs = ((db.all().meta || {}).prefs || {}).tabs;
    const readBoards = () => boards.read(tabPrefs, new Set(stored.map((i) => boards.stored(i.tab))));
    readBoards();
    const safeUrl = (u) => (/^https:\/\//.test(u || "") ? u : "#");
    const parse = (d) => {
      const [a, b] = d.split("T");
      const [y, m, dd] = a.split("-").map(Number);
      const [h, mi] = (b || "23:59").split(":").map(Number);
      return new Date(y, m - 1, dd, h, mi);
    };
    const isDone = (i) =>
      i.type !== "exam" && !!(i.moodleDone || (ticked[i.id] && (!isRep(i) || new Date(tickAt[i.id] || 0) >= repStart(i))));
    const isExam = (i) => i.type === "exam";
    // An exam's own prep task. One whose exam is gone, or is a task now, is listed as any other task, or nothing would show it.
    const isPrep = (i) => i.type === "prep" && examIds.has(i.examId);
    // An exam added here is the person's own, so its fields are edited in place. Moodle's are named for their course.
    const isOwnExam = (r) => r.type === "exam" && r.source === "page";
    const exName = (i) => ((i._raw || i).type !== "exam" && i.title) || (i._raw && i._raw.mine && i._raw.mine.title) || (isOwnExam(i) && i.title) || i.courseFull || i.course;
    const rawC = (i) => (i._raw ? i._raw.course : i.course);
    let scores = {};
    const pastOf = (i) => (Array.isArray(i.pastExams) ? i.pastExams.filter((p) => p && p.id) : []);
    const prepOf = (x) => items.filter((i) => isPrep(i) && i.examId === x.id);
    const studyOf = (x) => items.filter((i) => isStudy(i) && rawC(i) === rawC(x));
    function exProg(x) {
      const pe = pastOf(x),
        pr = prepOf(x);
      const pd = pe.filter((p) => ticked[p.id]).length,
        rd = pr.filter(isDone).length;
      const parts = [];
      if (pe.length) parts.push(i18n.t("{a} of {b} past exams", { a: pd, b: pe.length }));
      const asked = isOn("practice") && prep.progress(x.id);
      if (asked) parts.push(i18n.t("{a} of {b} questions tried", { a: asked.tried, b: asked.all }));
      if (pr.length) parts.push(i18n.t("{a} of {b} prep tasks", { a: rd, b: pr.length }));
      return parts.join(" · ");
    }
    const sits = (i) =>
      (Array.isArray(i.sittings) ? i.sittings : [])
        .filter((s) => s && s.date)
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const sDay = (s) => parse(String(s.date).slice(0, 10));
    const nextSit = (i) => sits(i).find((s) => sDay(s) >= new Date());
    const cl = (id) => {
      try {
        return calLink(id);
      } catch (e) {
        return "https://calendar.google.com/";
      }
    };
    const exCard = (i) => `<div class="excw">${exCardA(i)}${pen(i, i18n.t("{t} exam", { t: exName(i) }))}</div>`;
    function exCardA(i) {
      const ss = sits(i),
        nx = nextSit(i),
        pg = exProg(i);
      const sum = ss.map((s) => `${sitName(s.moed)} ${fmt(sDay(s))}`).join(" · ");
      return `<a class="excard" href="#exam/${esc(i.id)}"><span class="eico" aria-hidden="true">${icon("exam")}</span><div><div class="t" dir="auto">${prTag(i)}${esc(exName(i))}${calTag(i)}</div><div class="m" dir="auto">${sum ? esc(sum) : i18n.t("No dates yet")}</div>${pg ? `<div class="prog">${esc(pg)}</div>` : ""}</div><div class="due">${nx ? `<b>${left(sDay(nx))} ›</b>${i18n.t("next:")} ${esc(sitName(nx.moed))}` : !ss.length ? "<b>›</b>" : `<b>${i18n.t("passed")} ›</b>${i18n.t("all sessions over")}`}</div></a>`;
    }
    function exSec(ex) {
      const add = hasExams(tab) && (fType === "all" || fType === "exam");
      if (!ex.length && !add) return "";
      ex.sort(cmpS);
      return `<section class="exams"><h2>${i18n.t("Exams")}<small>${ex.length ? i18n.t("open one for its prep page") : i18n.t("none yet")}</small></h2>${ex.map(exCard).join("")}${add ? `<div class="eq"><button type="button" class="act" id="addExam">+ ${i18n.t("Add exam")}</button></div>` : ""}</section>`;
    }
    const notOpen = (i) => !isStudy(i) && !isDone(i) && (!!i.waitingFor || !!(i.opens && parse(i.opens) > new Date()));
    const opensTxt = (i) => {
      if (i.waitingFor) return String(i.waitingFor);
      const o = parse(i.opens);
      return (
        i18n.t("Opens") +
        " " +
        o.toLocaleDateString(LOC, { weekday: "short", day: "numeric", month: "short" }) +
        (i.opens.includes("T") ? " " + o.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }) : "")
      );
    };
    let now = new Date(),
      sod,
      endWeek,
      endNext;
    function clock() {
      now = new Date();
      sod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      endWeek = new Date(sod);
      endWeek.setDate(sod.getDate() + (7 - sod.getDay()));
      endNext = new Date(endWeek);
      endNext.setDate(endWeek.getDate() + 7);
    }
    clock();
    let fType = "all",
      fCourse = "all",
      fWho = "all"; // on a group board: a person's GitHub name, or "" for tasks that are for nobody yet
    const SORTA = { date: i18n.t("Date"), prio: i18n.t("Priority"), course: i18n.t("Category"), type: i18n.t("Tag") },
      SORTB = {
        prio: i18n.t("Priority"),
        date: i18n.t("Date"),
        time: i18n.t("Time of day"),
        course: i18n.t("Category"),
        type: i18n.t("Tag"),
      },
      SORTKEY = "task-center-sort";
    let sA = "date",
      sB = "prio";
    try {
      const [a, b] = (localStorage.getItem(SORTKEY) || "").split(",");
      if (SORTA[a] && SORTB[b] && a !== b) {
        sA = a;
        sB = b;
      }
    } catch (e) {}
    // What the filter and the sort go by: its tags, and for an exam or its prep that too.
    const kindsOf = (i) => [...(["exam", "prep"].includes(i.type) ? [i.type] : []), ...tagsOf(i)];
    const typeN = (i) => {
      const t = kindsOf(i)[0];
      return t ? TNAME[t] || t : i18n.t("No tag");
    };
    const whenOf = (i) => (isExam(i) ? String((nextSit(i) || {}).date || "") : String(i.due || ""));
    const SK = {
      date: (i) => whenOf(i).slice(0, 10) || "9999",
      prio: (i) => String(i.prio || 9),
      time: (i) => whenOf(i).slice(11, 16) || "99",
      course: (i) => i.course || "\uffff",
      type: typeN,
    };
    const cmpS = (a, b) => {
      for (const k of [sA, sB, "date", "prio", "time"]) {
        const c = SK[k](a).localeCompare(SK[k](b));
        if (c) return c;
      }
      return String(a.title).localeCompare(String(b.title));
    };
    // What's done, last ticked first. Moodle doesn't say when a task was handed in, so those go last, by their latest date.
    const doneAt = (i) => Date.parse(tickAt[i.id]) || 0;
    const cmpDone = (a, b) => doneAt(b) - doneAt(a) || (b.due || "").localeCompare(a.due || "") || cmpS(a, b);
    const grpN = (i) =>
      sA === "prio"
        ? i.prio
          ? i18n.t("Priority {n}", { n: i.prio })
          : i18n.t("No priority")
        : sA === "course"
          ? i.course || (isCourses(tab) ? i18n.t("No course") : i18n.t("No category"))
          : typeN(i);
    const prTag = (i) =>
      i.prio ? `<bdi class="pr p${esc(i.prio)}" title="${esc(i18n.t("Priority {n}", { n: i.prio }))}">P${esc(i.prio)}</bdi>` : "";
    const calTag = (i) => (i.calPending ? `<span class="soon calp">${i18n.t("Calendar not updated yet")}</span>` : "");
    const pen = (i, t) =>
      isOn("pencil") ? `<button type="button" class="pen" data-ed="${esc(i.id)}" aria-label="${esc(i18n.t("Edit {t}", { t: t || i.title }))}">${icon("edit")}</button>` : "";
    // A press anywhere on a row with data-open opens its task. Its name is the button for the keyboard and screen readers.
    const nameBtn = (i) => `<span class="topen" role="button" tabindex="0" aria-haspopup="dialog" data-ed="${esc(i.id)}" aria-label="${esc(i18n.t("Edit {t}", { t: i.title }))}">${esc(i.title)}</span>`;
    const rowPens = (i) => (isOn("asktask") ? `<span class="pens"><button type="button" class="pen" data-askt="${esc(i.id)}" aria-label="${esc(i18n.t("Ask Claude about {t}", { t: i.title }))}">${icon("ask")}</button>${pen(i)}</span>` : pen(i));
    const myDue = (i) => {
      const o = i._raw;
      return !!(o && srcOf(o) === "moodle" && !isExam(i) && (o.due || "") !== (i.due || ""));
    };
    const offDue = (i) => {
      if (!myDue(i) || isStudy(i) || !i._raw.due) return "";
      const d = parse(i._raw.due);
      return `<div class="m${!isDone(i) && i.due && parse(i.due) > d ? " late" : ""}">${i18n.t("Moodle deadline:")} ${fmt(d)} ${esc(i._raw.due.slice(11, 16))}</div>`;
    };
    const fmt = (d) => d.toLocaleDateString(LOC, { weekday: "short", day: "numeric", month: "short" });
    const time = (i, d) => (i.due.includes("T") ? d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }) : "");
    function left(d) {
      const ms = d - now;
      if (ms < 0) return i18n.t("overdue");
      const h = ms / 36e5;
      if (h < 24) return i18n.t("in {n} h", { n: Math.max(1, Math.round(h)) });
      const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - sod) / 864e5);
      return days === 1 ? i18n.t("tomorrow") : days === 0 ? i18n.t("today") : i18n.t("in {n} days", { n: days });
    }
    // Lectures and Idleon tasks say what they are elsewhere in the row.
    const tagRow = (i) => {
      const its = tagsOf(i).filter((t) => !STUDY[t] && t !== "idleon");
      return its.length ? `<div class="tagr">${its.map((t) => `<span dir="auto">${esc(tagN(t))}</span>`).join("")}</div>` : "";
    };
    function row(i) {
      const d = i.due ? parse(i.due) : null;
      const no = notOpen(i);
      const gl = tabOf(i) === "idleon" && !isDaily(i) && !isDone(i) && d && d < now;
      return `<div class="row${isDone(i) ? " done" : ""}${no ? " notopen" : ""}${gl ? " lateg" : ""}" data-open="${esc(i.id)}">
<input type="checkbox" data-id="${esc(i.id)}" ${isDone(i) ? "checked" : ""} ${i.moodleDone ? `disabled title="${esc(i18n.t("Submitted on Moodle"))}"` : no ? `disabled title="${esc(i.waitingFor ? opensTxt(i) : i18n.t("{when}: can't be done yet", { when: opensTxt(i) }))}"` : ""} aria-label="${esc(i18n.t("Done: {t}", { t: i.title }))}">
<div><div class="t" dir="auto">${prTag(i)}${isLesson(i) ? "" : EMO[i.type] || ""} ${nameBtn(i)}${isStudy(i) ? `<span class="kind">${STUDY[i.type]}</span>` : ""}${i.flag && !isDone(i) ? `<span class="flag">${esc(i.flag)}</span>` : ""}${no ? `<span class="soon">${esc(opensTxt(i))}</span>` : ""}${calTag(i)}</div>
<div class="m">${[i.course ? `<span dir="auto">${esc(i.course)}</span>` : "", isPrep(i) ? `<a href="#exam/${esc(i.examId || "")}">${i18n.t("exam page")}</a>` : "", i.url ? `<a target="_blank" rel="noopener" href="${esc(safeUrl(i.url))}">${isMoodleUrl(i.url) ? i18n.t("Open in Moodle") : i18n.t("Open link")}</a>` : "", i.moodleDone ? i18n.t("submitted") : "", movesOn(i) ? esc(REPEATS[i.repeat]) + (i.lastDone ? ", " + i18n.t("last done {d}", { d: fmt(parse(i.lastDone)) }) : "") : "", i.takes ? `<span class="takes" title="${esc(i18n.t("Time needed"))}">${icon("clock")}<bdi>${esc(i.takes)}</bdi></span>` : ""].filter(Boolean).join(" · ")}${(() => {
        if (isGroup(tabOf(i))) return forTag(i);
        const s = usesSkills() && SRC[srcOf(i)];
        return s ? `<span class="src ${s[1]}">${s[0]}</span>` : "";
      })()}</div>${tagRow(i)}${offDue(i)}${i.note ? `<div class="note" dir="auto">${esc(i.note)}</div>` : ""}${subsHtml(i)}${lessons.button(i)}</div>
<div class="due">${isDaily(i) ? `<b>${i18n.t("every day")}</b>${isDone(i) ? i18n.t("back at") : i18n.t("resets at")} ${nextReset(i).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" })}` : d ? (isStudy(i) ? `<b>${fmt(d)}</b>${isComing(i) ? time(i, d) : myDue(i) ? i18n.t("your date") : i.est ? i18n.t("estimated date") : i18n.t("class date")}` : `<b>${left(d)}</b>${myDue(i) ? i18n.t("your target:") + " " : isWeekly(i) ? (isDone(i) ? i18n.t("every week, back") + " " : i18n.t("every week, until") + " ") : tabOf(i) === "idleon" ? i18n.t("until") + " " : ""}${fmt(d)} ${time(i, d)}`) : isLesson(i) ? "" : `<b>${i18n.t("no date")}</b>`}</div>${rowPens(i)}</div>`;
    }
    const stat = ([n, l, h]) => `<div class="stat${h ? " hot" : ""}"><b>${n}</b><span>${l}</span></div>`;
    const endTom = () => {
        const d = new Date(sod);
        d.setDate(d.getDate() + 2);
        return d;
      },
      endDay = () => {
        const d = new Date(sod);
        d.setDate(d.getDate() + 1);
        return d;
      };
    const isToday = (i) =>
      onHome(i) &&
      !isExam(i) &&
      !isStudy(i) &&
      !notOpen(i) &&
      (isDaily(i) || (!!i.due && parse(i.due) < endTom() && (!isDone(i) || parse(i.due) >= sod)));
    const dueNow = (i) => isToday(i) && !isDone(i) && (isDaily(i) || parse(i.due) < endDay());
    let find = "";
    const inWeek = (i) => onHome(i) && !isExam(i) && !isStudy(i) && !isDaily(i) && !!i.due && parse(i.due) < endWeek;
    const inTabF = (i) => (tab === "today" ? isToday(i) : tab === "week" ? inWeek(i) : tab === "boards" || tabOf(i) === tab);
    // A repeating task's later dates, before they come: shown, not ticked.
    function comesOn(i, day) {
      if (!(movesOn(i) && i.repeat !== "daily") && !isWeekly(i)) return false;
      let t = { due: i.due, day: i.repeatDay };
      while (t.due.slice(0, 10) < day) t = repeat.next({ due: t.due, repeat: i.repeat, repeatDay: t.day }, parse(t.due));
      return t.due !== i.due && t.due.slice(0, 10) === day;
    }
    const laterRow = (i) =>
      `<div class="row coming"><span class="cico">${icon("again")}</span><div><div class="t" dir="auto">${EMO[i.type] || ""} ${esc(i.title)}</div><div class="m">${REPEATS[i.repeat]}</div></div></div>`;
    let weekGray = new Set(); // the gray tasks of the days Week shows
    function onDay(day) {
      const ours = items.filter(onHome),
        all = ours.filter((i) => !isExam(i) && !isStudy(i) && !isDaily(i) && (i.due || "").slice(0, 10) === day).sort(cmpS),
        gray = all.filter(isGray),
        hides = tab === "week" && noGray.includes(tab),
        its = hides ? all.filter((i) => !gray.includes(i)) : all,
        open = its.filter((i) => !isDone(i)),
        later = ours.filter((i) => !!i.due && comesOn(i, day)),
        ex = ours.filter((i) => isExam(i) && sits(i).some((s) => String(s.date).slice(0, 10) === day));
      for (const i of gray) weekGray.add(i);
      return {
        hidden: hides ? gray.length : 0,
        rows: ex.map(exCard).join("") + open.map(row).join("") + later.map(laterRow).join("") + its.filter(isDone).sort(cmpDone).map(row).join(""),
        n: ex.length + open.length + later.length,
        titles: [...ex.map(exName), ...[...open, ...later].map((i) => i.title)],
      };
    }
    // Who a group board's task is for. Someone who left the board doesn't count.
    const whoOf = (i) => (isGroup(tabOf(i)) ? groups.about(tabOf(i)).people.filter((p) => (i.who || {})[p.login]) : []);
    const isFor = (i) => fWho === "all" || !isGroup(tab) || (fWho ? whoOf(i).some((p) => p.login === fWho) : !whoOf(i).length);
    function forTag(i) {
      const who = whoOf(i),
        them = cards.namesOf(who.filter((p) => !p.me).map((p) => p.name));
      if (!who.length) return "";
      return `<span class="src chat" dir="auto">${esc(!them ? i18n.t("for you") : who[0].me ? i18n.t("for you and {who}", { who: them }) : i18n.t("for {who}", { who: them }))}</span>`;
    }
    const passes = (i) =>
      find
        ? [i.title, i.course, i.note, ...tagsOf(i).map(tagN), ...(isOn("subtasks") ? subsOf(i).map((s) => s.title) : [])].join(" ").toLowerCase().includes(find)
        : inTabF(i) && (fType === "all" || kindsOf(i).includes(fType)) && (fCourse === "all" || i.course === fCourse) && isFor(i);
    // The rows a board draws in gray because they can't be ticked yet. What's done isn't one. Prep without a date isn't in its list.
    const isGray = (i) => notOpen(i) && !isExam(i) && !(isPrep(i) && !i.due);
    // The boards whose gray rows are hidden, on this device, like the sort.
    const GRAYKEY = "task-center-hide-gray";
    let noGray = [];
    try {
      noGray = [].concat(JSON.parse(localStorage.getItem(GRAYKEY)) || []);
    } catch (e) {}
    function miscSec(ms) {
      if (!ms.length) return "";
      return `<section class="misc"><h2>${i18n.t("Misc")}<small>${ms.length}</small></h2>${ms.map(row).join("")}</section>`;
    }
    const heldOn = (i) => fmt(parse(i.due)) + (i.due.includes("T") ? " " + time(i, parse(i.due)) : "");
    // The classes still to come are one line, which opens to all of them.
    function comingSec(its) {
      if (!its.length) return "";
      const next = its.slice().sort(cmpS)[0], wasOpen = document.querySelector("#list .coming-classes")?.open;
      return `<details class="coming-classes"${wasOpen ? " open" : ""}><summary>${i18n.tn(its.length, "{n} coming class", "{n} coming classes")}<small>${i18n.t("Next: {t}, {w}", { t: `<bdi>${esc(next.title)}</bdi>`, w: esc(heldOn(next)) })}</small></summary>${its.slice().sort(cmpS).map(row).join("")}</details>`;
    }
    function studySec(all) {
      const st = all.filter((i) => !isComing(i)), coming = comingSec(all.filter(isComing));
      if (!st.length) return coming && `<section class="study">${coming}</section>`;
      const by = {};
      for (const i of st) (by[i.course] = by[i.course] || []).push(i);
      return `<section class="study"><h2>${i18n.t("Lectures & recitations to go over")}<small>${st.length}</small></h2>${Object.keys(by)
        .map((c) => `<h3 dir="auto">${esc(c)}<small>${by[c].length}</small></h3>${by[c].map(row).join("")}`)
        .join("")}${coming}</section>`;
    }
    function catSecs(open, vis) {
      const by = {};
      for (const i of open) (by[catOf(i)] = by[catOf(i)] || []).push(i);
      const dd = vis.filter((i) => isRep(i) && isDone(i)).sort(cmpDone);
      return catKeys()
        .map((c) => {
          const o = by[c] || [],
            d = dd.filter((i) => catOf(i) === c);
          if (!o.length && !d.length) return "";
          return `<section class="gcat"><h2><span dir="auto">${esc(catN(c))}</span><small>${c === "daily" ? i18n.t("{a} of {b} done", { a: d.length, b: o.length + d.length }) : o.length + (d.length ? ", " + i18n.t("{n} done this week", { n: d.length }) : "")}</small></h2>${o.map(row).join("")}${d.map(row).join("")}</section>`;
        })
        .join("");
    }
    const secH = (cls, name, n, rows) => (rows ? `<section class="${cls}"><h2>${name}<small>${n}</small></h2>${rows}</section>` : "");
    function todaySecs(open, vis) {
      const day = open.filter((i) => !isDaily(i)),
        p = (f) => day.filter(f),
        R = (a) => a.map(row).join("");
      const o = p((i) => parse(i.due) < now),
        d = p((i) => parse(i.due) >= now && parse(i.due) < endDay()),
        m = p((i) => parse(i.due) >= endDay()),
        all = vis.filter(isDaily).sort(cmpS),
        dl = [...all.filter((i) => !isDone(i)), ...all.filter(isDone).sort(cmpDone)];
      return (
        secH("over", i18n.t("Overdue"), o.length, R(o)) +
        secH("", i18n.t("Due today"), d.length, R(d)) +
        secH("gcat", i18n.t("Idleon dailies"), i18n.t("{a} of {b} done", { a: all.filter(isDone).length, b: all.length }), R(dl)) +
        secH("", i18n.t("Tomorrow"), m.length, R(m))
      );
    }
    // Exam prep's pages (practice.js) are at #prep. `prepAt` is the one that shows, also with Settings over it, and closing
    // Settings gives it back. `beforePrep` is the tab that Back returns to.
    const OVER = /^#(settings|hints|history|report)(\/|$)/;
    let prepAt = null, beforePrep = "today", cameFrom = "", prep = { show() {}, count: () => 0, forExam: () => "", progress: () => null, drawProgress() {}, sameForm: () => "", pastLink: () => "" };
    let barAt = "",
      courseWords; // the open board says courses, not categories
    function boardCount(k) {
      const its = items.filter((i) => tabOf(i) === k && !isDone(i)),
        open = its.filter((i) => !isExam(i) && !isStudy(i));
      return { open: open.length, over: open.filter((i) => i.due && !isDaily(i) && parse(i.due) < now).length, exams: its.filter((i) => isExam(i) && nextSit(i)).length };
    }
    function keepTab(k) {
      tab = k;
      try {
        localStorage.setItem(TABKEY, tab);
      } catch (e) {}
    }
    function showTab(k) {
      if (k === "practice") {
        if (location.hash === "#prep") prep.show("#prep");
        else location.hash = "#prep";
        return;
      }
      keepTab(k);
      if (prepAt) {
        if (/^#prep/.test(location.hash)) history.pushState(null, "", location.pathname + location.search);
        prepAt = null;
        cameFrom = "";
        route();
      }
      fType = "all";
      fCourse = "all";
      fWho = "all";
      find = "";
      $("find").value = "";
      chips();
      render();
    }
    // What the list is showing. A change within it moves; another board, day or search doesn't.
    const view = () => [find, tab, tab === "week" ? week.chosen() + week.columns() : ""].join("|");
    const asMove = (draw) => moves.glide($("list"), view, draw);
    // Quick add and the question to Claude, on Today only. Settings can redraw the list from its own page, where neither shows.
    function todayBars() {
      const here = tab === "today" && !find && !$("list").hidden;
      $("askWrap").hidden = !here || !isOn("askbar");
      $("quick").hidden = !here || !isOn("tplbar");
      $("cardLine").hidden = !here || !isOn("practice") || !$("cardLine").innerHTML; // practice.js fills it
    }
    let drawn = null; // the list's HTML as last drawn
    const render = () => asMove(drawTasks);
    function drawTasks() {
      clock();
      items.forEach(roll);
      // Exam prep draws its own page and its part of the header (practice.js).
      if (prepAt) {
        $("askTop").hidden = !isOn("asktop");
        $("boardSet").hidden = true;
        document.body.dataset.tab = "practice";
        drawn = null;
        drawBar("practice");
        afterDraw();
        return;
      }
      if (loaded && !canShow(tab)) tab = "today";
      const board = !find && boards.list().find((b) => b.key === tab);
      if (skills) skills.line();
      $("askTop").hidden = !isOn("asktop");
      todayBars();
      $("boardSet").hidden = !board;
      $("boardSet").dataset.board = tab;
      document.body.dataset.tab = find ? "find" : tab;
      if (isCourses(tab) !== courseWords) {
        courseWords = isCourses(tab);
        sortUI();
      }
      weekGray = new Set();
      const days = tab === "week" && !find ? week.html() : "",
        found = items.filter(passes),
        gray = board ? found.filter(isGray) : [...weekGray],
        hides = !!board && noGray.includes(tab) && gray.length > 0,
        vis = hides ? found.filter((i) => !gray.includes(i)) : found;
      $("grayRow").hidden = board ? !items.some((i) => inTabF(i) && isGray(i)) : !days || !gray.length;
      $("hideGray").checked = noGray.includes(tab);
      $("grayN").textContent = gray.length;
      const open = vis.filter((i) => !isDone(i) && !isExam(i) && !(isPrep(i) && !i.due)).sort(cmpS);
      const g = { over: [], week: [], next: [], later: [], none: [] };
      const st = open.filter(isStudy);
      const ms = open.filter(isMisc);
      for (const i of open.filter((i) => !isStudy(i) && !isMisc(i))) {
        if (!i.due) {
          g.none.push(i);
          continue;
        }
        const d = parse(i.due);
        if (d < now) g.over.push(i);
        else if (d < endWeek) g.week.push(i);
        else if (d < endNext) g.next.push(i);
        else g.later.push(i);
      }
      const sec = (k, name) =>
        g[k].length ? `<section class="${k}"><h2>${name}<small>${g[k].length}</small></h2>${g[k].map(row).join("")}</section>` : "";
      const done = (tab === "week" || tab === "boards") && !find ? [] : vis.filter((i) => isDone(i) && !isPrep(i) && !isRep(i)).sort(cmpDone);
      const wasOpen = document.querySelector("#list details:not(.coming-classes)")?.open;
      let byG = "";
      if (sA !== "date") {
        const all = [...open.filter((i) => !isComing(i)), ...vis.filter(isExam)].sort(cmpS),
          gs = {};
        for (const i of all) (gs["g:" + grpN(i)] = gs["g:" + grpN(i)] || []).push(i);
        byG = Object.keys(gs)
          .map(
            (k) =>
              `<section><h2><span dir="auto">${esc(k.slice(2))}</span><small>${gs[k].length}</small></h2>${gs[k].map((i) => (isExam(i) ? exCard(i) : row(i))).join("")}</section>`,
          )
          .join("") + comingSec(open.filter(isComing));
      }
      const exams = board && sA === "date" ? vis.filter(isExam) : [],
        withExams = exams.length > 0 || (!!board && sA === "date" && hasExams(tab));
      const html =
        cards.invited() +
        (board && isOn("boardpage") ? `<button type="button" class="act toboards" data-tab="boards"><span aria-hidden="true" class="arr">←</span> ${i18n.t("Boards")}</button>` : "") +
        (isGroup(tab) ? cards.peopleOf(tab) : "") +
        ((find
          ? secH("", i18n.t("Search results"), vis.length, vis.map((i) => (isExam(i) ? exCard(i) : row(i))).join(""))
          : tab === "week"
            ? days
          : tab === "boards"
            ? boards.page(boardCount)
          : tab === "today"
            ? todaySecs(open, vis)
            : tab === "idleon"
              ? catSecs(open, vis)
            : tab === WELCOME
              ? lessons.html(open, row) || `<p class="empty">${i18n.t("That's all of it. You can remove this board now.")}</p><div class="eq"><button type="button" class="act go" data-lesson="end">${i18n.t("Remove board")}</button></div>`
              : sA !== "date"
                ? byG
                : sec("over", i18n.t("Overdue")) +
                  sec("week", i18n.t("This week")) +
                  sec("next", i18n.t("Next week")) +
                  sec("later", i18n.t("Later")) +
                  sec("none", i18n.t("No date")) +
                  miscSec(ms) +
                  studySec(st)) ||
          (exams.length ? "" : `<p class="empty">${hides ? i18n.t("The tasks here can’t be done yet, so they’re hidden. Untick “Hide tasks you can’t do yet” to see them.") : tab === "other" ? i18n.t("No other tasks yet. Use “Add task” to add one.") : tab === "idleon" ? i18n.t("No open Idleon tasks. Use “Add task” to add one.") : tab === "today" ? i18n.t("Nothing due today or tomorrow.") : i18n.t("Nothing open here.")}</p>`)) +
        (withExams ? exSec(exams) : "") +
        (done.length
          ? `<details${wasOpen ? " open" : ""}><summary>${i18n.t("Done")} (${done.length})</summary>${done.map(row).join("")}</details>`
          : "");
      // The same tasks again, as when a tick just drawn is saved: left alone, so what's moving goes on.
      if (html === drawn) for (const c of $("list").querySelectorAll("input[type=checkbox]")) c.checked = c.defaultChecked;
      else $("list").innerHTML = drawn = html;
      drawBars($("list"));
      drawTpls();
      week.drawn($("list"));
      const inTab = items.filter(inTabF);
      const all = inTab.filter((i) => !isDone(i) && !isStudy(i) && !isExam(i) && !(isPrep(i) && !i.due)),
        dated = all.filter((i) => i.due && !isDaily(i));
      const toGo = inTab.filter((i) => !isDone(i) && isStudy(i) && !isComing(i)).length;
      const nxt = dated
        .filter((i) => parse(i.due) >= now && !notOpen(i))
        .sort((a, b) => parse(a.due) - parse(b.due) || (tab === "idleon" ? (a.prio || 9) - (b.prio || 9) : 0))[0];
      const wk = dated.filter((i) => parse(i.due) >= now && parse(i.due) < endWeek).length;
      const ov = dated.filter((i) => parse(i.due) < now).length;
      $("stats").innerHTML =
        tab === "boards"
          ? ""
          : tab === "today"
          ? [
              [all.filter(dueNow).length, i18n.t("left today")],
              [ov, i18n.t("overdue"), ov > 0],
            ]
              .map(stat)
              .join("")
          : tab === WELCOME
          ? stat([all.length, i18n.t("to try")])
          : [
              [all.length, i18n.t("open")],
              [wk, i18n.t("due this week")],
              [ov, i18n.t("overdue"), ov > 0],
              ...(isCourses(tab) && isOn("lectures") ? [[toGo, i18n.t("to go over")]] : []),
            ]
              .map(stat)
              .join("");
      const hl = $("headline");
      hl.textContent = nxt ? i18n.t("Next up: {t}, {w}", { t: nxt.title, w: left(parse(nxt.due)) }) : i18n.t("All caught up");
      if (tab === "today") hl.textContent = now.toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" });
      if (tab === WELCOME) hl.textContent = board ? board.name : i18n.t("Welcome");
      if (tab === "boards") hl.textContent = i18n.t("Boards");
      hl.dir = "auto";
      $("sub").textContent =
        tab === "today" ? (nxt ? i18n.t("Next up: {t}, {w}", { t: nxt.title, w: left(parse(nxt.due)) }) : i18n.t("All caught up")) : "";
      drawBar(board && isOn("boardpage") ? "boards" : tab);
      afterDraw();
    }
    // The bar of boards, with the one in `at` open.
    function drawBar(at) {
      const cnt = (t) => (t === "practice" ? prep.count() : t === "today" ? items.filter(dueNow).length : t === "week" ? items.filter((i) => inWeek(i) && !isDone(i)).length : boardCount(t).open);
      $("tabs").innerHTML =
        bar()
          .map(
            ({ key: k, name: n, icon: ic }) =>
              `<button class="tab" role="tab" data-tab="${esc(k)}" aria-selected="${k === at}"><span class="ti">${icon(ic)}</span><span class="tn" dir="auto">${esc(n)}</span>${k === "boards" || (k === "practice" && !cnt(k)) ? "" : `<small>${cnt(k)}</small>`}</button>`,
          )
          .join("") + (isOn("boardpage") || !isOn("tasks") ? "" : `<button type="button" class="addb" data-board="" aria-label="${i18n.t("Add board")}"><span class="ti">${icon("plus")}</span><span class="tn">${i18n.t("Board")}</span></button>`);
      // Many boards scroll sideways, so the open one is brought into view when it changes.
      if (at !== barAt) {
        barAt = at;
        $("tabs").querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    function chips() {
      const ti = items.filter(inTabF);
      const types = ["all", ...new Set(ti.flatMap(kindsOf))],
        courses = ["all", ...new Set(ti.map((i) => i.course).filter(Boolean))];
      if (fType !== "all" && !types.includes(fType)) fType = "all";
      if (fCourse !== "all" && !courses.includes(fCourse)) fCourse = "all";
      const mk = (arr, cur, kind) =>
        arr
          .map(
            (v) =>
              `<button class="chip" data-k="${kind}" data-v="${esc(v)}" aria-pressed="${v === cur}" dir="auto">${v === "all" ? (kind === "t" ? i18n.t("All tags") : tab === "idleon" ? i18n.t("All parts of the game") : isCourses(tab) ? i18n.t("All courses") : i18n.t("All categories")) : kind === "t" ? esc(TNAME[v] || v) : esc(v)}</button>`,
          )
          .join("");
      const tH = types.length > 2 || (types.length > 1 && ti.some((i) => !kindsOf(i).length)) ? mk(types, fType, "t") : "",
        cH = courses.length > 2 ? mk(courses, fCourse, "c") : "";
      const people = isGroup(tab) ? groups.about(tab).people : [];
      if (fWho && !people.some((p) => p.login === fWho)) fWho = "all";
      $("people").innerHTML = [["all", i18n.t("Everyone")], ...people.map((p) => [p.login, p.me ? i18n.t("You") : p.name]), ["", i18n.t("Nobody yet")]]
        .filter(() => people.length > 1)
        .map(([v, name]) => `<button class="chip" data-k="w" data-v="${esc(v)}" aria-pressed="${v === fWho}" dir="auto">${esc(name)}</button>`)
        .join("");
      $("types").innerHTML = tH;
      $("courses").innerHTML = cH;
    }
    async function saveTick(id, on) {
      const ref = db.doc("ticks/" + id);
      try {
        if (on) await ref.set({ done: true, at: new Date().toISOString(), ...(scores[id] != null ? { score: scores[id] } : {}) });
        else await ref.delete();
      } catch (e) {
        toast(i18n.t("That didn't save. Try again."));
      }
    }
    document.addEventListener("click", async (e) => {
      const t = e.target.closest("button[data-tab]");
      if (t) showTab(t.dataset.tab);
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      if (b.dataset.k === "t") fType = b.dataset.v;
      else if (b.dataset.k === "w") fWho = b.dataset.v;
      else fCourse = b.dataset.v;
      chips();
      render();
    });
    document.addEventListener("change", (e) => {
      const c = e.target.closest("input[data-id]");
      if (!c) return;
      const id = c.dataset.id;
      const it = items.find((i) => i.id === id);
      if (c.checked && it && movesOn(it)) {
        moveOn(id);
        return;
      }
      if (c.checked) {
        ticked[id] = 1;
        tickAt[id] = new Date().toISOString();
      } else {
        delete ticked[id];
        delete tickAt[id];
      }
      render();
      renderExam();
      saveTick(id, c.checked);
    });
    // Redrawing replaces the control that was used, so its new copy takes the focus.
    function redrawAt(sel) {
      render();
      renderExam();
      const root = curExam ? $("exampage") : $("list");
      root.querySelector(sel)?.focus({ preventScroll: true });
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-subs]");
      if (!b) return;
      const id = b.dataset.subs;
      if (!opened.delete(id)) opened.add(id);
      redrawAt(`[data-subs="${CSS.escape(id)}"]`);
    });
    document.addEventListener("change", async (e) => {
      const c = e.target.closest("[data-sub]");
      if (!c) return;
      const { sub, of } = c.dataset,
        done = c.checked ? new Date().toISOString() : undefined;
      try {
        await writePatch(of, (raw) => {
          const all = subsRaw(raw);
          return all[sub] ? subsPatch(raw, { ...all, [sub]: patched(all[sub], { done }) }) : {};
        });
      } catch (x) {
        toast(i18n.t("That didn't save. Try again."));
      }
      redrawAt(`[data-sub="${CSS.escape(sub)}"][data-of="${CSS.escape(of)}"]`);
    });
    const foot = () => {
      $("foot").textContent = UPDATED ? i18n.t("Courses last checked on {d}", { d: UPDATED }) : "";
    };
    foot();
    $("find").addEventListener("input", (e) => {
      find = e.target.value.trim().toLowerCase();
      render();
    });
    $("hideGray").addEventListener("change", (e) => {
      noGray = noGray.filter((k) => k !== tab).concat(e.target.checked ? tab : []);
      try {
        localStorage.setItem(GRAYKEY, JSON.stringify(noGray));
      } catch (x) {}
      render();
    });
    $("filt").addEventListener("click", () => {
      asMove(() => $("filt").setAttribute("aria-expanded", document.body.classList.toggle("filters")));
    });
    const week = createWeek({ i18n, locale: LOC, esc, iso, onDay, redraw: render });
    chips();
    render();
    const paint = () => {
      chips();
      render();
      renderExam();
    };
    setInterval(render, 60000);

    let runInfo = null; // meta/run
    const calLink = (eventId, cal) => calendar.seeEvent(eventId, cal || (runInfo && runInfo.calendarEmail));
    const dshort = (d) => {
      if (!d) return i18n.t("no date");
      const x = parse(d);
      return (
        fmt(x) + (d.includes("T") ? " " + x.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }) : "") + " " + x.getFullYear()
      );
    };
    const confirming = {}; // prep tasks whose × was pressed once
    skills = createSkills({
      i18n, db, esc, icon, day: dshort, today: () => iso(new Date()), safeUrl, isMoodleUrl,
      has: (id) => stored.some((i) => i.id === id),
      isOn: () => isOn("tracker"),
      onToday: () => tab === "today" && !find && !$("list").hidden,
      toast,
    });
    let curExam = null;
    function prepNow(h) {
      const only = !isOn("tasks"), off = banksIn && !isOn("practice");
      if (off || (/^#exam\//.test(h) && !only)) {
        if (tab === "practice") keepTab(beforePrep);
        return null;
      }
      if (OVER.test(h)) return prepAt || (only ? "#prep" : null);
      let at = /^#prep(\/|$)/.test(h) ? h : null;
      if (!h && prepAt && OVER.test(cameFrom)) at = prepAt;
      else if (!h && prepAt && !only) keepTab(beforePrep);
      else if (!h && tab === "practice") at = "#prep";
      if (only && !at) at = "#prep";
      if (at && at !== h) history.replaceState(null, "", at);
      if (at && tab !== "practice") {
        beforePrep = tab;
        keepTab("practice");
      }
      return at;
    }
    function setPrep(pages) {
      prep = pages;
      route();
    }
    function route() {
      // The icon's "Add task" shortcut (manifest.json). It waits for the tasks, which the form's course list needs.
      if (location.hash === "#add") {
        history.replaceState(null, "", location.pathname + location.search);
        if (isOn("tasks")) setTimeout(() => $("addTask").click());
      }
      const link = addLink.readAdd(location.hash);
      if (link) {
        history.replaceState(null, "", location.pathname + location.search);
        setTimeout(() => fromLink(link));
      }
      const h = location.hash;
      const page = !wide.matches && OVER.test(h); // setmenu.js shows it. With room, it's a window over the list.
      prepAt = prepNow(h);
      cameFrom = location.hash;
      const m = !prepAt && h.match(/^#exam\/(.+)$/);
      const wasExam = curExam;
      curExam = m ? decodeURIComponent(m[1]) : null;
      if (curExam !== wasExam) {
        exPart = EXPARTS[0];
        closeOffers();
      }
      $("exampage").hidden = !curExam;
      for (const id of ["hdr", "tabs", "bar", "tools", "startBox", "list", "foot"]) $(id).hidden = page || !!curExam || (!!prepAt && id !== "hdr" && (id !== "tabs" || !isOn("tasks")));
      todayBars(); // before the list is drawn: a bar that shows for a moment pushes it down, and it slides back
      $("prep").hidden = page || !prepAt;
      $("hintBar").hidden = !!prepAt;
      if (page || curExam || prepAt) $("linkOff").hidden = true;
      if (skills) skills.line();
      if (curExam) window.scrollTo(0, 0);
      if (curExam) renderExam();
      if (!page && !curExam) render();
      if (!page && prepAt) prep.show(prepAt);
      afterDraw();
    }
    const exMet = (lbl, done, tot) => `<div class="xm"><span>${esc(lbl)}</span><b><bdi dir="ltr">${done} / ${tot}</bdi></b><div class="xbar"><i data-w="${Math.round((done / tot) * 100)}"></i></div></div>`;
    // The page's four parts, by the ids of what they hold. Opening an exam starts on the first.
    const EXPARTS = ["exPrepare", "exProgress", "exPast", "exAbout"];
    let exPart = EXPARTS[0];
    function showPart() {
      for (const b of $("exParts").children) {
        const on = b.dataset.xpart === exPart;
        b.setAttribute("aria-pressed", on);
        $(b.dataset.xpart).hidden = !on;
      }
      if (exPart === "exProgress") prep.drawProgress($(exPart), curExam);
    }
    $("exParts").addEventListener("click", (e) => {
      const b = e.target.closest("[data-xpart]");
      if (!b || b.dataset.xpart === exPart) return;
      const way = EXPARTS.indexOf(b.dataset.xpart) > EXPARTS.indexOf(exPart) ? 1 : -1;
      exPart = b.dataset.xpart;
      showPart();
      motion.pageIn($(exPart), true, way);
    });
    // On an exam's page while Exam prep is off, until it's closed once.
    let offerOff = false;
    const prepOffer = `<section class="card xbank xoffer"><h2>${FEATURES.practice}</h2><p>${NOTES.practice}</p><div class="eq"><button type="button" class="act" data-prepon="1">${i18n.t("Turn on Exam prep")}</button></div><button type="button" class="rmx" data-prepno="1" aria-label="${esc(i18n.t("Hide this on every exam's page"))}">×</button></section>`;
    async function hideOffer() {
      const ref = db.doc("meta/prefs"), write = async (prepOffer) => { const { prepOffer: was, ...now } = (await ref.get()).data() || {}; await ref.set(prepOffer ? now : { ...now, prepOffer }); };
      await write(false);
      toast(i18n.t("Hidden. Exam prep is in Settings, Features."), () => write(true));
    }
    // The prep tasks a question bank suggests (practice.js), closed with no motion: the page or its bank changed.
    function closeOffers() {
      $("exOffer").hidden = true;
      $("exOffer").replaceChildren();
      $("exSuggest").setAttribute("aria-expanded", "false");
    }
    async function turnOnPrep() {
      const ref = db.doc("meta/prefs"), write = async (on) => {
        const now = (await ref.get()).data() || {}, { practice, ...rest } = now.features || {};
        await ref.set({ ...now, features: on === undefined ? rest : { ...rest, practice: on } });
      };
      const was = switches.practice;
      await write(true);
      toast(i18n.t("Exam prep is on."), () => write(was));
    }
    function renderExam() {
      if (!curExam || $("exampage").hidden) return;
      clock();
      const x = items.find((i) => i.id === curExam && isExam(i));
      if (!x) {
        $("exTitle").textContent = i18n.t("Exam not found");
        $("exPen").hidden = true;
        $("exSub").textContent = items.length ? i18n.t("This exam card isn't on the page any more.") : i18n.t("Loading…");
        $("exMet").innerHTML = "";
        for (const id of ["exBank", "exProgress", "exPrep", "exStudy", "exPast", "exAbout"]) $(id).innerHTML = "";
        return;
      }
      const ss = sits(x),
        nx = nextSit(x),
        pe = pastOf(x),
        pr = prepOf(x),
        st = studyOf(x).filter((i) => !isComing(i));
      $("exTitle").textContent = exName(x) + (x.prio ? " · P" + x.prio : "");
      $("exPen").dataset.ed = x.id;
      $("exPen").hidden = false;
      const tm = (s) => (String(s.date).includes("T") ? String(s.date).slice(11, 16) : s.time || "");
      $("exSub").textContent = nx
        ? i18n.t("{m} {w}, {d}", { m: sitName(nx.moed), w: left(sDay(nx)), d: tm(nx) ? i18n.t("{d} at {t}", { d: fmt(sDay(nx)), t: tm(nx) }) : fmt(sDay(nx)) })
        : ss.length
          ? i18n.t("All sessions are over")
          : i18n.t("No dates yet");
      const sd = st.filter(isDone).length;
      const sc = pe
        .filter((p) => ticked[p.id] && scores[p.id] != null && scores[p.id] !== "")
        .map((p) => Number(scores[p.id]))
        .filter((n) => !isNaN(n));
      const asked = isOn("practice") && prep.progress(x.id);
      $("exMet").innerHTML =
        (asked ? exMet(i18n.t("Questions tried"), asked.tried, asked.all) : st.length ? exMet(i18n.t("Lectures"), sd, st.length) : "") +
        (pr.length ? exMet(i18n.t("Prep tasks"), pr.filter(isDone).length, pr.length) : "") +
        (pe.length ? exMet(i18n.t("Past exams"), pe.filter((p) => ticked[p.id]).length, pe.length) : "");
      $("exBank").innerHTML = isOn("practice") ? prep.forExam(x.id) : banksIn && !offerOff ? prepOffer : "";
      $("exSuggest").hidden = !(isOn("practice") && prep.progress(x.id, true));
      if ($("exSuggest").hidden) closeOffers();
      const inf = x.info || {};
      const infRows = [
        [i18n.t("Format"), inf.format],
        [i18n.t("Allowed material"), inf.material],
        [i18n.t("What it covers"), inf.coverage],
      ].filter((r) => r[1]);
      const prS = [...pr.filter((i) => !isDone(i)).sort(cmpS), ...pr.filter(isDone).sort(cmpDone)];
      $("exPrep").innerHTML = prS.length
        ? prS
            .map(
              (i) =>
                `<div class="row${isDone(i) ? " done" : ""}" data-open="${esc(i.id)}"><input type="checkbox" data-id="${esc(i.id)}" ${isDone(i) ? "checked" : ""} aria-label="${esc(i18n.t("Done: {t}", { t: i.title }))}"><div><div class="t" dir="auto">${prTag(i)}${nameBtn(i)}</div><div class="m">${i.due ? i18n.t("by") + " " + esc(dshort(i.due)) : i18n.t("no date")}</div>${subsHtml(i)}</div><div class="due">${confirming["rmp:" + i.id] ? `<span class="confirm"><button class="act warn" data-rmprep="${esc(i.id)}">${i18n.t("Remove")}</button><button class="act" data-cancel="rmp:${esc(i.id)}">${i18n.t("Cancel")}</button></span>` : `<button class="rmx" data-ask="rmp:${esc(i.id)}" aria-label="${esc(i18n.t("Remove {t}", { t: i.title }))}">×</button>`}</div>${pen(i)}</div>`,
            )
            .join("")
        : `<p class="empty">${i18n.t("No prep tasks yet. Add your first one below.")}</p>`;
      const byY = {};
      for (const p of pe) {
        const k = p.sample ? i18n.t("Sample exams") : p.year ? String(p.year) : i18n.t("Other");
        (byY[k] = byY[k] || []).push(p);
      }
      const yKeys = Object.keys(byY).sort((a, b) => {
        const r = (k) => (k === i18n.t("Sample exams") ? -1 : k === i18n.t("Other") ? -2 : Number(k));
        return r(b) - r(a);
      });
      const peRow = (p) =>
        `<div class="row${ticked[p.id] ? " done" : ""}"><input type="checkbox" data-pe="${esc(p.id)}" ${ticked[p.id] ? "checked" : ""} aria-label="${esc(i18n.t("Solved: {t}", { t: p.title }))}"><div><div class="t" dir="auto">${esc(p.title)}</div>${p.note ? `<div class="m" dir="auto">${esc(p.note)}</div>` : ""}</div><div class="peacts">${asked ? prep.pastLink(x.id, p.id) : ""}${p.url ? `<a class="lk" target="_blank" rel="noopener" href="${esc(safeUrl(p.url))}">${i18n.t("Exam")}</a>` : ""}${p.answers ? `<a class="lk" target="_blank" rel="noopener" href="${esc(safeUrl(p.answers))}">${i18n.t("Answers")}</a>` : ""}${p.article ? `<a class="lk" target="_blank" rel="noopener" href="${esc(safeUrl(p.article))}">${i18n.t("Article")}</a>` : ""}<input class="score" data-score="${esc(p.id)}" inputmode="decimal" placeholder="${i18n.t("score")}" aria-label="${esc(i18n.t("Score for {t}", { t: p.title }))}" value="${scores[p.id] != null ? esc(scores[p.id]) : ""}"></div></div>`;
      const stS = st.slice().sort((a, b) => isDone(a) - isDone(b) || cmpS(a, b));
      const stOpen = stS.filter((i) => !isDone(i));
      const hasPast = pe.length > 0 || usesSkills(), average = sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null;
      $("exPast").innerHTML = hasPast ? `${asked ? prep.sameForm(x.id) : ""}<div class="xsec"><div class="xsh"><h2>${i18n.t("Past exams")}</h2><small id="exAvg">${average === null ? i18n.t("tick when solved, score is optional") : i18n.t("average score {n}", { n: average })}</small></div>${pe.length ? yKeys.map((k) => `<div class="yr">${esc(k)}</div>${byY[k].map(peRow).join("")}`).join("") : `<p class="empty">${i18n.t("No past exams on Moodle for this course yet. A run adds them when they appear.")}</p>`}</div>` : "";
      $("exStudy").innerHTML = st.length || usesSkills() ? `<div class="xsec"><div class="xsh"><h2>${i18n.t("Material to go over")}</h2><small>${st.length ? i18n.t("{a} of {b} gone over", { a: sd, b: st.length }) : i18n.t("from your lecture list")}</small></div>${stOpen.length ? stOpen.map(row).join("") : `<p class="empty">${st.length ? i18n.t("All lectures and recitations gone over.") : i18n.t("No lectures tracked for this course.")}</p>`}</div>` : "";
      const links = [{ title: i18n.t("Course page"), url: x.url }, ...(Array.isArray(x.links) ? x.links : [])].filter((l) => l && l.url);
      $("exAbout").innerHTML = `<div class="xsec"><div class="xsh"><h2>${i18n.t("Sessions")}</h2></div>${
        ss
          .map((s) => {
            const d = sDay(s),
              past = d < new Date();
            return `<div class="sit${past ? " past" : ""}"><span class="moed${s === nx ? " next" : ""}" dir="auto">${esc(sitName(s.moed))}</span><span>${esc(d.toLocaleDateString(LOC, { weekday: "short", day: "numeric", month: "short", year: "numeric" }))} · ${tm(s) ? esc(tm(s)) : i18n.t("time not announced")}${s.room ? " · " + esc(s.room) : ""}${s.note ? " · " + esc(s.note) : ""}</span>${s.eventId ? `<a class="lk" target="_blank" rel="noopener" href="${esc(cl(s.eventId))}">${i18n.t("Calendar")}</a>` : usesSkills() ? `<span class="note">${i18n.t("not on calendar")}</span>` : ""}</div>`;
          })
          .join("") || `<p class="empty">${i18n.t("No dates yet.")}</p>`
      }
${infRows.length || usesSkills() ? `<div class="xinfo">${infRows.length ? `<dl>${infRows.map((r) => `<dt>${esc(r[0])}</dt><dd dir="auto">${esc(r[1])}</dd>`).join("")}</dl>` : i18n.t("Exam format, allowed material and what it covers: not announced on Moodle yet. They appear here once a run finds them.")}</div>` : ""}</div>${links.length || x.note ? `<div class="xsec"><div class="xsh"><h2>${i18n.t("Links")}</h2></div><div class="elinks">${links.map((l) => `<a target="_blank" rel="noopener" href="${esc(safeUrl(l.url))}" dir="auto">${esc(l.title)}</a>`).join("")}</div>${x.note ? `<div class="xinfo" dir="auto">${esc(x.note)}</div>` : ""}</div>` : ""}`;
      // Only the skills find past exams, so without them there's no such part.
      $("exParts").querySelector("[data-xpart=exPast]").hidden = !hasPast;
      if (!hasPast && exPart === "exPast") exPart = EXPARTS[0];
      $("exParts").querySelector("[data-xpart=exProgress]").hidden = !asked;
      if (!asked && exPart === "exProgress") exPart = EXPARTS[0];
      $("exPrepare").classList.toggle("alone", !$("exBank").innerHTML && !$("exStudy").innerHTML);
      showPart();
      drawBars($("exampage"));
    }
    // A past exam that was taken in Exam prep: ticked, and its score filled in if the box is empty. Gives back what undoes it, or
    // null when nothing changed.
    async function fillPast(id, score) {
      const had = !!ticked[id], scored = score !== null && (scores[id] == null || scores[id] === "");
      if (had && !scored) return null;
      ticked[id] = 1;
      if (scored) scores[id] = String(score);
      await saveTick(id, true);
      return { scored, back: () => { if (scored) delete scores[id]; if (!had) delete ticked[id]; return saveTick(id, had); } };
    }
    async function saveScore(id, val) {
      if (val === "") delete scores[id];
      else scores[id] = val;
      await saveTick(id, true);
    }
    document.addEventListener("change", (e) => {
      const c = e.target.closest("input[data-pe]");
      if (c) {
        const id = c.dataset.pe;
        if (c.checked) ticked[id] = 1;
        else {
          delete ticked[id];
          delete scores[id];
        }
        renderExam();
        render();
        saveTick(id, c.checked);
        return;
      }
      const s = e.target.closest("input[data-score]");
      if (s) {
        const id = s.dataset.score;
        const v = s.value.trim();
        if (v === "" && !ticked[id]) return;
        ticked[id] = 1;
        saveScore(id, v);
        renderExam();
        render();
      }
    });
    const prepDoc = (x, title, due, more) => ({
      type: "prep",
      tab: tabOf(x),
      source: "page",
      examId: x.id,
      course: rawC(x),
      courseFull: x.courseFull || x.course,
      title,
      status: "active",
      added: iso(new Date()),
      ...(due ? { due } : {}),
      ...more,
    });
    // Prep tasks that a question bank offers, for an exam (practice.js). `prac` says what each is for. Gives back what undoes it.
    async function addPrep(examId, list) {
      const x = items.find((i) => i.id === examId), at = Date.now().toString(36);
      if (!x) return null;
      const ids = list.map((o, n) => "prep-" + at + "-" + n);
      for (const [n, o] of list.entries()) await db.doc("items/" + ids[n]).set(prepDoc(x, o.title, o.due, { prac: o.prac }));
      return async () => {
        expect(ids.map((id) => "items/" + id));
        for (const id of ids) if (stored.some((i) => i.id === id)) await takeOut(id);
      };
    }
    // What the open prep tasks that a bank made are for, for one exam or for all.
    const pracOf = (examId) => stored.filter((i) => (!examId || i.examId === examId) && i.prac && !isDone(i)).map((i) => i.prac);
    // Ticks the prep tasks whose practice was done. Once each, so one that's unticked by hand stays that way.
    async function tickPrep(reached) {
      for (const i of stored.filter((x) => x.prac && !x.prac.ticked && !isDone(x) && reached(x.prac))) {
        i.prac.ticked = true;
        await writePatch(i.id, (raw) => ({ prac: { ...raw.prac, ticked: true } }));
        await saveTick(i.id, true);
        toast(i18n.t("Done: {t}", { t: i.title }), () => saveTick(i.id, false));
      }
    }
    $("prepForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const x = items.find((i) => i.id === curExam);
      const title = $("prepTitle").value.trim(),
        due = $("prepDate").value;
      if (!x || !title) return;
      await act(
        () => db.doc("items/prep-" + Date.now().toString(36)).set(prepDoc(x, title, due)),
        "prepMsg",
        due ? i18n.t("Added. It also shows on the main list.") : i18n.t("Added."),
      );
      $("prepTitle").value = "";
      $("prepDate").value = "";
    });
    document.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-rmprep]");
      if (!b) return;
      const id = b.dataset.rmprep;
      delete confirming["rmp:" + id];
      b.disabled = true;
      await act(() => removeItem(id), "prepMsg", i18n.t("Prep task removed."));
      if (ed && ed.id === id) closeEd();
      renderExam();
    });
    document.addEventListener("click", (e) => { if (e.target.closest("[data-prepon]")) act(turnOnPrep, "prepMsg", ""); else if (e.target.closest("[data-prepno]")) act(hideOffer, "prepMsg", ""); });
    window.addEventListener("hashchange", route);
    wide.addEventListener("change", route);
    async function act(fn, el, ok) {
      try {
        await fn();
        say(el, ok);
      } catch (e) {
        say(el, i18n.t("That didn't save. Try again."), true);
      }
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ask], [data-cancel]");
      if (!b) return;
      if (b.dataset.ask) confirming[b.dataset.ask] = 1;
      else delete confirming[b.dataset.cancel];
      renderExam();
    });
    // ---- Editing, adding, undo. Edits to Moodle items go in item.mine (weekly task: mine / mineWeek), never over Moodle's own fields.
    const TLAB = {
      task: i18n.t("Task"),
      errand: i18n.t("Errand"),
      appointment: i18n.t("Appointment"),
      bill: i18n.t("Bill"),
      reading: i18n.t("Reading"),
      prep: i18n.t("Prep task"),
      university: i18n.t("University"),
      idleon: i18n.t("Idleon"),
      assignment: i18n.t("Assignment"),
      quiz: i18n.t("Quiz"),
      forum: i18n.t("Forum"),
      lecture: i18n.t("Lecture"),
      recitation: i18n.t("Recitation"),
    };
    // Where a task can go: a board, or the Misc part of the courses the skills keep.
    const placeOf = (i) => (isMisc(i) ? "misc" : tabOf(i));
    const placeP = (p) => (p === "misc" ? { tab: "university", category: "misc" } : { tab: p, category: undefined });
    const placeN = (p) => (p === "misc" ? i18n.t("{b}, Misc", { b: boards.get("university").name }) : boards.get(p).name);
    const canShare = (i) => kindOf(i._raw) === "own" && i.type !== "prep"; // Moodle's tasks and exams don't go on group boards
    const places = (now, shared) =>
      Object.fromEntries([...new Set([...boards.places().filter((b) => shared || !b.group).flatMap((b) => (b.key === "university" ? [b.key, "misc"] : [b.key])), now])].map((p) => [p, placeN(p)]));
    const examBoards = () => boards.list().filter((b) => hasExams(b.key));
    const kindOf = (r) => (r.type === "exam" || (r.mine || {}).type === "exam" ? "exam" : r.weeklyFor ? "weekly" : srcOf(r) === "moodle" ? "moodle" : "own");
    const inDays = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return iso(d);
    };
    const shortDue = (d) => {
      if (!d) return i18n.t("none");
      const x = parse(d);
      return fmt(x) + (d.includes("T") ? " " + d.slice(11, 16) : "");
    };
    function vals(i, k) {
      const s = (v) => (v == null ? "" : String(v)),
        due = s(i.due),
        inf = i.info || {};
      return {
        title: s(k === "exam" ? exName(i) : i.title),
        prio: s(i.prio),
        type: s(i.type),
        tags: tagsOf(i).join("\n"),
        who: Object.keys(i.who || {}).join("\n"),
        place: placeOf(i),
        cat: tabOf(i) === "idleon" ? catOf(i) : "other",
        course: s(i.course),
        date: due.slice(0, 10),
        time: due.slice(11, 16),
        repeat: repeat.EVERY.includes(i.repeat) ? i.repeat : "",
        opens: s(i.opens).length === 10 ? i.opens + "T00:00" : s(i.opens).slice(0, 16),
        wait: s(i.waitingFor),
        url: s(i.url),
        note: s(i.note),
        takes: s(i.takes),
        cal: asksClaude(i) ? "1" : "",
        format: s(inf.format),
        material: s(inf.material),
        coverage: s(inf.coverage),
      };
    }
    const edF = (k, l, h, w) =>
      `<div class="ef${w ? " ew" : ""}"><label for="ed-${k}">${l}</label>${h}<div class="eerr" id="ee-${k}" aria-live="polite"></div><div class="ehint" id="eh-${k}"></div></div>`;
    const edI = (k, v, t, x) =>
      `<input id="ed-${k}" type="${t || "text"}" value="${esc(v)}"${t ? "" : ' dir="auto"'} aria-describedby="ee-${k} eh-${k}" ${x || ""}>`;
    const edS = (k, v, o) =>
      `<select id="ed-${k}">${Object.keys(o)
        .map((x) => `<option value="${esc(x)}"${x === v ? " selected" : ""}>${esc(o[x])}</option>`)
        .join("")}</select>`;
    const sitForm = (s, n) => {
      const m = [...new Set([...MOEDS, s.moed].filter(Boolean))],
        t = String(s.date || "").includes("T") ? String(s.date).slice(11, 16) : s.time || "";
      return `<div class="esit" data-n="${n}"><select data-s="moed" aria-label="${i18n.t("Session")}">${m.map((x) => `<option value="${esc(x)}"${x === s.moed ? " selected" : ""}>${esc(sitName(x))}</option>`).join("")}</select><input data-s="room" dir="auto" aria-label="${i18n.t("Room")}" placeholder="${i18n.t("Room")}" value="${esc(s.room || "")}"><button type="button" class="rmx" data-ea="rmsit" aria-label="${i18n.t("Remove this session")}">×</button><input data-s="date" type="date" aria-label="${i18n.t("Date")}" value="${esc(String(s.date || "").slice(0, 10))}"><input data-s="time" type="time" aria-label="${i18n.t("Time")}" value="${esc(t)}"></div>`;
    };
    const subForm = (s) =>
      `<div class="esub" data-n="${esc(s.id || "")}"><input data-sf="title" dir="auto" aria-label="${i18n.t("Subtask")}" placeholder="${i18n.t("Subtask")}" value="${esc(s.title || "")}"><button type="button" class="rmx" data-ea="rmsub" aria-label="${i18n.t("Remove this subtask")}">×</button></div>`;
    function edHtml(v, k, isNew) {
      const where =
        k !== "exam"
          ? places(v.place, (k === "own" || k === "template") && v.type !== "prep")
          : examBoards().length > 1
            ? Object.fromEntries([...new Set([v.place, ...examBoards().map((b) => b.key)])].map((p) => [p, placeN(p)]))
            : null;
      return `${isNew && k === "own" && isOn("tpltiles") ? '<div id="ed-tpls"></div>' : ""}<div class="eg">${edF("title", k === "exam" ? i18n.t("Name") : i18n.t("Title"), edI("title", v.title, "", k === "exam" ? 'list="ed-courses"' : "") + (k === "own" && isNew ? '<div id="ed-sugg"></div>' : ""), 1)}
${k === "template" ? `<div class="ef ew"><span class="elb" id="ed-il">${i18n.t("Icon")}</span><input type="hidden" id="ed-icon" value="${esc(v.icon)}">${templates.picker(v.icon, "ed-il")}</div>` : ""}
<div class="ef ew"><span class="elb" id="ed-pl">${i18n.t("Priority (1 is most important)")}</span><div class="epr" role="group" aria-labelledby="ed-pl">${["1", "2", "3", "4", "5", ""].map((p) => `<button type="button" data-p="${p}" aria-pressed="${p === v.prio}">${p || i18n.t("None")}</button>`).join("")}</div></div>
${k === "template" || k === "weekly" ? "" : `<label class="swl ew" id="ed-exl"><span><b>${i18n.t("This is an exam")}</b><small>${i18n.t("Gives it sessions and its own prep page")}</small></span><input type="checkbox" class="sw" id="ed-exam"${k === "exam" ? " checked" : ""}></label>`}
${v.type === "prep" ? "" : `<div class="ef ew"><span class="elb" id="ed-tl">${i18n.t("Tags")}</span><input type="hidden" id="ed-tags" value="${esc(v.tags)}"><div id="ed-tagbox" role="group" aria-labelledby="ed-tl"></div><div class="ehint" id="eh-tags"></div></div>`}
${k !== "own" ? "" : `<div class="ef ew" id="ed-whobox" hidden><span class="elb" id="ed-wl">${i18n.t("Who it's for")}</span><input type="hidden" id="ed-who" value="${esc(v.who)}"><div class="tagsin" role="group" aria-labelledby="ed-wl"></div><div class="ehint">${i18n.t("Pick one or more, or leave it for anyone.")}</div></div>`}
${where ? edF("place", i18n.t("Show in"), edS("place", v.place, where), k === "exam") : ""}${k === "exam" ? "" : edF("cat", i18n.t("Idleon section"), edS("cat", v.cat, Object.fromEntries(catKeys().map((c) => [c, catN(c)]))), 1)}${edF("course", i18n.t("Category"), edI("course", v.course, "", 'list="ed-courses"') + '<datalist id="ed-courses"></datalist>', k === "exam")}
${
  k === "exam"
    ? `<div class="ef ew"><span class="elb">${i18n.t("Sessions")}</span><div id="ed-sits"></div><div class="eerr" id="ee-sits" aria-live="polite"></div><div><button type="button" class="act" data-ea="addsit">+ ${i18n.t("Add session")}</button></div></div>${edF("format", i18n.t("Exam format"), edI("format", v.format), 1)}${edF("material", i18n.t("Allowed material"), edI("material", v.material), 1)}${edF("coverage", i18n.t("What it covers"), edI("coverage", v.coverage), 1)}`
    : k === "template" ? "" : `${edF("date", k === "moodle" && !STUDY[v.type] ? i18n.t("Your target date") : i18n.t("Date"), edI("date", v.date, "date"))}${edF("time", i18n.t("Time (optional)"), edI("time", v.time, "time"))}<div class="ew eq"><button type="button" class="act" data-q="1">${i18n.t("Tomorrow")}</button><button type="button" class="act" data-q="7">${i18n.t("+1 week")}</button><button type="button" class="act" data-q="x">${i18n.t("No date")}</button></div>${edF("takes", i18n.t("Time needed"), edI("takes", v.takes, "", 'maxlength="40" autocomplete="off" placeholder="1-2h"'), 1)}${k === "own" && (isOn("repeat") || v.repeat) ? edF("repeat", i18n.t("Repeats"), edS("repeat", v.repeat, { "": i18n.t("Never"), ...REPEATS }), 1) : ""}`
}
${k === "moodle" && !STUDY[v.type] ? edF("opens", i18n.t("Opens"), edI("opens", v.opens, "datetime-local"), 1) : ""}${k === "weekly" || v.wait ? edF("wait", i18n.t("Waiting for (locks the checkbox)"), edI("wait", v.wait), 1) : ""}
<div id="ed-calbox" class="ef ew" hidden></div>
${k !== "exam" && isOn("subtasks") ? `<div class="ef ew"><span class="elb">${i18n.t("Subtasks")}</span><div id="ed-subs"></div><div><button type="button" class="act" data-ea="addsub">+ ${i18n.t("Add subtask")}</button></div></div>` : ""}
${edF("url", i18n.t("Link"), edI("url", v.url, "url", 'placeholder="https://"'), 1)}${edF("note", i18n.t("Note"), `<textarea id="ed-note" rows="3" dir="auto" aria-describedby="ee-note eh-note">${esc(v.note)}</textarea>`, 1)}
${k === "weekly" ? edF("scope", i18n.t("Apply changes to"), edS("scope", "week", { week: i18n.t("This week only"), all: i18n.t("Every week") }), 1) : ""}</div>
<p class="eerr" id="ee-form" role="alert"></p><div class="eq"><button type="submit" class="act go">${k === "template" ? i18n.t("Save template") : !isNew ? i18n.t("Save") : k === "exam" ? i18n.t("Add exam") : i18n.t("Add task")}</button><button type="button" class="act" data-ea="cancel">${i18n.t("Cancel")}</button>${isNew ? "" : `<button type="button" class="act warn eend" data-ea="${k === "template" ? "rmtpl" : "remove"}">${i18n.t("Remove")}</button>`}</div>`;
    }
    const $e = (k) => ed && ed.node.querySelector("#ed-" + k);
    function edRead() {
      const o = {};
      for (const k of Object.keys(ed.start)) {
        const f = $e(k);
        o[k] = k === "prio" ? ed.node.querySelector(".epr [aria-pressed=true]").dataset.p : f ? (f.type === "checkbox" ? (f.checked ? "1" : "") : f.value.trim()) : ed.start[k];
      }
      return o;
    }
    function sitRead() {
      return [...ed.node.querySelectorAll(".esit")].map((r) => {
        const o = { n: +r.dataset.n };
        for (const i of r.querySelectorAll("[data-s]")) o[i.dataset.s] = i.value.trim();
        return o;
      });
    }
    const subRead = () => [...ed.node.querySelectorAll(".esub")].map((r) => ({ id: r.dataset.n, title: r.querySelector("input").value.trim() })).filter((s) => s.id || s.title);
    const edSig = () => JSON.stringify([edRead(), ed.kind === "exam" ? sitRead() : subRead()]);
    const edDirty = () => !!ed && edSig() !== ed.sig;
    // What follows the chosen board: its tags, its categories, and if they're called courses.
    const edBoardKey = () => {
      const p = $e("place") ? $e("place").value : ed.start.place;
      return p === "misc" ? "university" : p;
    };
    const tagList = () => $e("tags").value.split("\n").filter(Boolean);
    function drawTags(adding) {
      if (!$e("tags")) return;
      $e("tagbox").innerHTML = tags.picker(edBoardKey(), tagList(), { typing: isOn("tagtype"), adding });
      afterDraw();
    }
    const whoList = () => $e("who").value.split("\n").filter(Boolean);
    function drawWho() {
      const k = edBoardKey(),
        box = $e("whobox");
      if (!box) return;
      box.hidden = !isGroup(k);
      box.querySelector(".tagsin").innerHTML = isGroup(k)
        ? groups.about(k).people.map((p) => `<button type="button" class="tagb" data-who="${esc(p.login)}" aria-pressed="${whoList().includes(p.login)}" dir="auto">${esc(p.me ? i18n.t("You") : p.name)}</button>`).join("")
        : "";
    }
    // A task that's about to be seen by others, or to go from them, says so before it's saved.
    function placeHint(k) {
      const was = ed.start.place;
      if (isGroup(k) && (ed.isNew || k !== was)) return i18n.t("Everyone on {b} sees this task and can change it.", { b: boards.get(k).name });
      return !ed.isNew && isGroup(was) && k !== was ? i18n.t("It goes from {b} for everyone.", { b: boards.get(was).name }) : "";
    }
    function edBoard() {
      const k = edBoardKey();
      drawTags();
      drawWho();
      if ($e("place") && ed.kind === "own") ed.node.querySelector("#eh-place").textContent = placeHint(k);
      ed.node.querySelector("label[for=ed-course]").textContent = isCourses(k) ? i18n.t("Course") : i18n.t("Category");
      $e("courses").innerHTML = tags.offered(k, "cats").map((c) => `<option value="${esc(c)}">`).join("");
    }
    function setTags(list, adding) {
      $e("tags").value = [...new Set(list)].join("\n");
      drawTags(adding);
      edHints();
    }
    function addTag() {
      const f = ed.node.querySelector("#tg-text"),
        n = tags.matchName(f.value, [...tags.offered(edBoardKey(), "tags"), ...tagList()], "tags");
      setTags(n ? [...tagList(), n] : tagList(), !!n);
      (ed.node.querySelector("#tg-text") || ed.node.querySelector("[data-tgnew]")).focus();
    }
    function drawSubs() {
      const box = $e("subs");
      if (box) box.innerHTML = ed.subs.map(subForm).join("");
    }
    function addSub() {
      $e("subs").insertAdjacentHTML("beforeend", subForm({}));
      $e("subs").lastElementChild.querySelector("input").focus();
    }
    // The form's rows over what is stored now: another device's ticks and additions stay.
    function subsSaved(was, rows) {
      const next = { ...was };
      for (const s of ed.subs) if (!rows.some((r) => r.id === s.id && r.title)) delete next[s.id];
      let n = Math.max(0, ...Object.values(next).map((s) => s.n || 0));
      rows.forEach((r, k) => {
        if (!r.title) return;
        if (!r.id) next["s" + Date.now().toString(36) + k] = { title: r.title, n: ++n };
        else if (next[r.id]) next[r.id] = { ...next[r.id], title: r.title };
      });
      return next;
    }
    // ---- The window the form is in: over the page, and a sheet from the bottom edge on a phone ----
    const edBox = $("edBox"),
      edWin = $("edWin");
    let opener = null;
    const edMove = (on) => (wide.matches ? (on ? motion.dialogIn : motion.dialogOut)(edWin) : (on ? motion.rise : motion.sink)(edWin));
    function place() {
      const { kind, isNew } = ed;
      $("edName").textContent =
        kind === "template" ? (isNew ? i18n.t("New task template") : i18n.t("Edit template"))
        : kind === "exam" ? (isNew ? i18n.t("Add exam") : i18n.t("Edit exam"))
        : isNew ? i18n.t("Add task") : i18n.t("Edit task");
      $("edIn").replaceChildren(ed.node);
      $("edIn").scrollTop = 0;
      askLeave(false);
      if (!edBox.hidden && !edBox.classList.contains("leaving")) return;
      opener = document.activeElement;
      edBox.hidden = false;
      edBox.classList.remove("leaving");
      document.body.classList.add("editing");
      setCover(edBox, true);
      edWin.focus({ preventScroll: true });
      motion.dim(edBox, true);
      edMove(true);
    }
    // The phone's keyboard covers the page instead of making it lower, so the window goes in what's left above it.
    const seenPart = window.visualViewport;
    function aboveKeyboard() {
      const typing = !edBox.hidden && seenPart.scale === 1 && seenPart.height < innerHeight * 0.8;
      Object.assign(edBox.style, typing ? { top: seenPart.offsetTop + "px", bottom: "auto", height: seenPart.height + "px" } : { top: "", bottom: "", height: "" });
      if (typing && $("edIn").contains(document.activeElement)) document.activeElement.scrollIntoView({ block: "nearest" });
    }
    for (const type of ["resize", "scroll"]) seenPart.addEventListener(type, aboveKeyboard);
    // Leaving with changes that aren't saved asks first. Cancel is the one way out that doesn't.
    function askLeave(on) {
      $("edAsk").hidden = !on;
      $("edIn").inert = on;
      if (on) $("edKeep").focus();
    }
    function leaveEd() {
      if (ed.busy) return;
      if (edDirty()) askLeave(true);
      else leaveTpl();
    }
    // The exam switch shows where the chosen board has exams. One from Moodle, and an exam's prep, stay what they are.
    function edExam() {
      const f = $e("exam");
      if (!f) return;
      const raw = ed.item && ed.item._raw,
        fixed = !!raw && (isStudy(raw) || raw.type === "prep" || (raw.type === "exam" && !isOwnExam(raw)));
      f.closest("label").hidden = fixed || (ed.kind !== "exam" && !hasExams(edBoardKey()));
    }
    function edCat() {
      if (!ed || !$e("cat")) return;
      const g = $e("place").value === "idleon",
        day = g && $e("cat").value === "daily";
      $e("cat").parentNode.hidden = !g;
      for (const k of ["date", "time", "repeat"]) if ($e(k)) $e(k).parentNode.hidden = day;
      const q = ed.node.querySelector("[data-q]");
      if (q) q.parentNode.hidden = day;
      const h = ed.node.querySelector("#eh-cat");
      if (h) h.textContent = day ? i18n.t("Repeats every day. The tick clears itself at the game's daily reset.") : "";
      const r = ed.node.querySelector("#eh-repeat");
      if (r)
        r.textContent = !$e("repeat").value
          ? ""
          : g && $e("repeat").value === "weekly"
            ? i18n.t("Moves on by itself each week, done or not.")
            : i18n.t("Ticking it moves it to the next date. A missed one stays overdue.");
    }
    // ---- The form's Calendar part: a button that opens Google Calendar with the event filled in, or, for someone with
    // the Claude skills, a checkbox that asks Claude to make it (calendar.js).
    const savedByMe = (i) => !!i.calAsked && i.calAsked.by === "me",
      asksClaude = (i) => !!i.calAsked && i.calAsked.by === "claude";
    const calDay = (due) => (due ? shortDue(due) : i18n.t("no date"));
    const calTitle = (i) => (tabOf(i) === "university" && i.course ? i.course + ": " + i.title : i.title);
    // What goes on the calendar: the task, or each sitting that's still ahead.
    const calThings = (i) =>
      isExam(i)
        ? sits(i)
            .filter((s) => s.date && sDay(s) >= sod)
            .map((s) => ({ moed: s.moed, name: sitName(s.moed), title: exName(i) + ", " + i18n.t("Exam") + ", " + sitName(s.moed), due: s.date + (s.time && !s.date.includes("T") ? "T" + s.time : ""), starts: true, on: !!s.eventId || (savedByMe(i) && (i.calAsked.sits || []).includes(s.moed)), tag: calendar.tagOf(i.id, i._raw, s.moed) }))
        : i.due ? [{ title: calTitle(i), due: i.due, starts: i.type === "appointment", on: !!i.eventId || savedByMe(i), tag: calendar.tagOf(i.id, i._raw) }] : [];
    const calNew = (i, x) => calendar.newEvent({ ...x, note: i.note, url: i.url && safeUrl(i.url), repeat: movesOn(i) ? i.repeat : "", zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    // The words Claude opens with. The tag is what keeps it from making a second event.
    const calSay = (i, all) =>
      [
        i.calPending ? i18n.t("Move this task's event in my Google Calendar to the date here. Show me the change first and wait for my OK.") : i18n.t("Put this on my Google Calendar. Show me the event first and wait for my OK."),
        ...all.map((x) => [x.title, x.due.replace("T", " "), movesOn(i) ? REPEATS[i.repeat] : "", i18n.t("In the event's description, exactly as it is:") + "\n" + calendar.signOf(x.tag)].filter(Boolean).join("\n")),
        i18n.t("Look for an event with that description first, so there's only one."),
      ].join("\n\n");
    const calHead = (b, small) => `<div class="brow"><span class="bico">${icon("appointment")}</span><div><b>${b}</b><small>${small}</small></div></div>`;
    const calA = (href, words, go, more) => `<a class="act${go ? " go" : ""}" target="_blank" rel="noopener noreferrer" href="${esc(href)}"${more || ""}>${words}</a>`;
    const calB = (ea, words, go) => `<button type="button" class="act${go ? " go" : ""}" data-ea="${ea}">${words}</button>`;
    function calHtml(i) {
      const claude = isOn("calclaude"),
        open = i.eventId ? calA(calLink(i.eventId, i.eventCal), i18n.t("Open the event")) : savedByMe(i) && !isExam(i) && i.calAsked.due ? calA(calendar.seeDay(i.calAsked.due), i18n.t("Open that day")) : "",
        all = calThings(i),
        left = all.filter((x) => !x.on),
        toClaude = () => calA(createAsk.CLAUDE + encodeURIComponent(calSay(i, i.calPending ? all : left)), i18n.t("Open Claude")),
        moved = () => (i.calPending ? calHead(i18n.t("Calendar not updated yet"), claude ? i18n.t("The task changed. Claude offers to change its event when you talk about your tasks.") : i18n.t("The task changed. Change its event in Google Calendar too, then press It's done.")) : "");
      if (ed.calPaste)
        return `${calHead(i18n.t("Attach an event you already have"), i18n.t("On a computer, open the event for editing in Google Calendar and copy the page's address."))}<input type="url" id="ed-calurl" aria-label="${i18n.t("The event's address")}" aria-describedby="ee-cal" placeholder="https://calendar.google.com/"><div class="eerr" id="ee-cal" aria-live="polite"></div><div class="eq">${calB("calattach", i18n.t("Attach"), 1)}${calB("calback", i18n.t("Back"))}</div>`;
      if (ed.calWait) {
        const x = all.find((y) => y.tag === ed.calWait);
        if (x) return `${calHead(i18n.t("Did you save it in Google Calendar?"), esc((x.name ? x.name + ", " : "") + calDay(x.due)))}<div class="eq">${calB("calyes", i18n.t("Yes, saved"), 1)}${calB("calback", i18n.t("Not saved"))}</div>`;
      }
      if (i.calPending)
        return `${moved()}<div class="eq">${open}${claude ? toClaude() : ""}${calB("caldone", i18n.t("It's done"))}</div>`;
      if (!all.length) return calHead(i18n.t("Not on your calendar"), isExam(i) ? i18n.t("Add a session that's still ahead first, and save.") : i18n.t("Pick a date first, and save."));
      if (!left.length)
        return `${calHead(i18n.t("On your calendar"), esc(all.map((x) => calDay(x.due)).join(", ")))}<div class="eq">${open}${savedByMe(i) && !isExam(i) && !claude ? calB("calpaste", i18n.t("Attach an event")) : ""}${i.eventCal || savedByMe(i) || (i.eventId && !claude) ? calB("calunlink", i18n.t("Unlink")) : ""}</div>`;
      if (claude) return `${calBox(i)}<div class="eq">${toClaude()}</div><p class="ehint">${i18n.t("Opens the Claude app with this written out. You press send there.")}</p>`;
      const toGoogle = (x, words) => calA(calNew(i, x), words, !isExam(i), ` data-cal="${esc(x.tag)}"`);
      if (isExam(i))
        return `${calHead(i18n.t("Add each session to your calendar"), i18n.t("Opens Google Calendar filled in. You press Save there."))}${all.map((x) => `<div class="calsit"><span>${esc(x.name)}<small>${esc(calDay(x.due))}</small></span>${x.on ? `<small>${i18n.t("On your calendar")}</small>` : toGoogle(x, i18n.t("Add to calendar"))}</div>`).join("")}`;
      return `${calHead(i18n.t("Not on your calendar"), i18n.t("Opens Google Calendar filled in. You press Save there."))}<div class="eq">${toGoogle(all[0], i18n.t("Add to calendar"))}${calB("calpaste", i18n.t("Attach an event"))}</div>`;
    }
    const calBox = (i) => `<label class="swl"><span><b>${i18n.t("Put this on my calendar")}</b><small>${i18n.t("Claude makes the event the next time you talk about your tasks, and shows it to you first.")}</small></span><input type="checkbox" class="sw" id="ed-cal"${asksClaude(i) ? " checked" : ""}></label>`;
    // A group board's task has only the button. What's on a calendar is one person's, and the task is everyone's.
    const calGroup = (i) => {
      const [x] = calThings(i);
      return x ? `${calHead(i18n.t("Add it to your own calendar"), i18n.t("Opens Google Calendar filled in. You press Save there."))}<div class="eq">${calA(calNew(i, { ...x, tag: "" }), i18n.t("Add to calendar"), 1)}</div>` : calHead(i18n.t("Add it to your own calendar"), i18n.t("Pick a date first, and save."));
    };
    // Drawn from the task as it's stored, so a date that isn't saved yet never reaches the calendar.
    function drawCal() {
      const box = ed && ed.node.querySelector("#ed-calbox");
      if (!box) return;
      const v = edRead(),
        i = ed.isNew ? null : items.find((x) => x.id === ed.id) || ed.item,
        type = i ? i.type : v.type;
      const group = isGroup(v.place) || (!!i && isGroup(tabOf(i)));
      const never = !isOn("calendar") || ed.kind === "template" || STUDY[type] || type === "prep" || v.place === "idleon" || (ed.isNew && (group || !isOn("calclaude")));
      box.hidden = never;
      if (never) return box.replaceChildren();
      const was = $e("cal") ? $e("cal").checked : null,
        dirty = i && ["title", "date", "time", "repeat", "tags", "course"].some((k) => v[k] !== ed.start[k]) && !(isOn("calclaude") && !group && !i.calPending && !i.eventId && !savedByMe(i));
      const html = dirty ? calHead(i18n.t("Calendar"), i18n.t("Save your changes first.")) : !i ? calBox({}) : group ? calGroup(i) : calHtml(i);
      if (box.dataset.now === html) return;
      box.dataset.now = html;
      box.innerHTML = `<span class="elb">${i18n.t("Calendar")}</span><div class="calb">${html}</div>`;
      if (was !== null && $e("cal")) $e("cal").checked = was;
    }
    // These save at once, apart from the form's own fields, and can be undone.
    async function calSave(make, said) {
      const id = ed.id;
      try {
        const inv = await writePatch(id, make);
        if (ed && ed.id === id) {
          ed.calWait = ed.calPaste = null;
          drawCal();
        }
        toast(said, async () => {
          await writePatch(id, () => inv);
          drawCal();
        });
      } catch (e) {
        toast(i18n.t("That didn't save. Try again."));
      }
    }
    async function calDo(ea) {
      const i = items.find((x) => x.id === ed.id);
      if (!i) return;
      const at = new Date().toISOString(), due = i.due || "", series = (on) => (on && movesOn(i) ? true : undefined);
      if (ea === "calpaste") ed.calPaste = true;
      else if (ea === "calback") ed.calWait = ed.calPaste = null;
      else if (ea === "calyes") {
        const x = calThings(i).find((y) => y.tag === ed.calWait);
        if (x) await calSave((raw) => ({ calAsked: { by: "me", at, due, ...(x.moed ? { sits: [...new Set([...((savedByMe(raw) && raw.calAsked.sits) || []), x.moed])] } : {}) }, calSeries: series(true) }), i18n.t("On your calendar"));
      } else if (ea === "calattach") {
        const got = calendar.readEvent($e("calurl").value);
        if (!got) {
          ed.node.querySelector("#ee-cal").textContent = i18n.t("That isn't an event's address. It starts with https://calendar.google.com/ and is long.");
          return $e("calurl").focus();
        }
        await calSave(() => ({ eventId: got.id, eventCal: got.cal, calAsked: undefined, calPending: undefined, calSeries: undefined }), i18n.t("Event attached"));
      } else if (ea === "caldone") await calSave((raw) => ({ calPending: undefined, ...(savedByMe(raw) ? { calAsked: { ...raw.calAsked, due } } : {}) }), i18n.t("Marked as updated"));
      else if (ea === "calunlink") await calSave(() => ({ eventId: undefined, eventCal: undefined, calAsked: undefined, calPending: undefined, calSeries: undefined }), i18n.t("Unlinked. The event is still in your calendar."));
      drawCal();
      const f = ed && ed.node.querySelector("#ed-calurl, #ed-calbox .act");
      if (f) f.focus();
    }
    function edHints() {
      edCat();
      if (ed) edExam();
      drawCal();
      if (!ed || ed.isNew || ed.kind === "weekly" || ed.kind === "own" || isOwnExam(ed.item._raw)) return;
      const raw = ed.item._raw,
        o = vals({ ...raw, _raw: null }, ed.kind),
        v = edRead();
      const show = {
        title: o.title,
        ...(ed.kind === "exam" ? {} : { tags: o.tags.split("\n").map(tagN).join(", ") }),
        place: placeN(o.place),
        course: o.course,
        opens: o.opens ? shortDue(o.opens) : i18n.t("none"),
        url: i18n.t("original link"),
        note: o.note,
        format: o.format,
        material: o.material,
        coverage: o.coverage,
      };
      const put = (k, html) => {
        const h = ed.node.querySelector("#eh-" + k);
        if (h && h.innerHTML !== html) h.innerHTML = html;
      };
      for (const k of Object.keys(show))
        put(
          k,
          v[k] === o[k]
            ? ""
            : `${i18n.t("On Moodle:")} <bdi>${esc(show[k] || i18n.t("empty"))}</bdi> <button type="button" class="act" data-restore="${k}">${i18n.t("Restore")}</button>`,
        );
      if (ed.kind === "moodle" && !raw.userTarget) {
        const same = v.date === o.date && v.time === o.time,
          mine = v.date ? v.date + (v.time ? "T" + v.time : "") : "";
        put(
          "date",
          same
            ? ""
            : `${STUDY[raw.type] ? i18n.t("Class date") : i18n.t("Moodle deadline")}: ${esc(shortDue(raw.due))} <button type="button" class="act" data-restore="date">${i18n.t("Restore")}</button>${mine && raw.due && !STUDY[raw.type] && parse(mine) > parse(raw.due) ? `<span class="late">${i18n.t("Your date is after the Moodle deadline.")}</span>` : ""}`,
        );
      }
    }
    // The empty form for a new task, or for a new exam once its type is Exam.
    function blankEd(type, at) {
      const exam = type === "exam",
        kind = exam ? "exam" : "own",
        here = boards.places().find((b) => b.key === tab),
        to = exam ? (here && hasExams(tab) ? tab : examBoards()[0].key) : !here ? boards.home() : tab === "university" ? "misc" : tab,
        start = vals(
          {
            type,
            ...placeP(at || to),
            due: find ? undefined : tab === "today" ? iso(new Date()) : tab === "week" && !week.columns() && week.chosen() >= iso(new Date()) ? week.chosen() : undefined,
          },
          kind,
        ),
        node = formEl(start, kind, true);
      ed = { id: null, isNew: true, item: null, kind, start, node, sits: [], subs: [] };
      edBoard();
      drawTpls();
      if (exam) {
        node.querySelector("#ed-sits").innerHTML = sitForm({ moed: MOEDS[0] }, -1);
        node.querySelector("#eh-course").textContent = i18n.t("Leave empty if it's the same as the name.");
      }
      place();
      ed.sig = edSig();
      edHints();
    }
    function formEl(start, kind, isNew) {
      const node = document.createElement("form");
      node.className = "edf";
      node.noValidate = true;
      node.innerHTML = edHtml(start, kind, isNew);
      return node;
    }
    // Switching a new task to an exam, or back, keeps what was typed. The date becomes the first sitting's.
    function switchEd(type) {
      const was = ed,
        v = edRead(),
        d = was.kind === "exam" ? sitRead()[0] || {} : v,
        subs = was.kind === "exam" ? was.typed || [] : subRead(),
        at = v.place === "misc" ? "university" : v.place;
      blankEd(type, type === "exam" ? hasExams(at) && at : (was.from && (was.from === "misc" ? "university" : was.from) === at && was.from) || v.place);
      ed.from = v.place;
      ed.typed = subs; // an exam has none, so they wait here in case it's switched back
      if ($e("subs")) $e("subs").innerHTML = subs.map(subForm).join("");
      for (const k of ["title", "course", "url", "note", "tags"]) $e(k).value = v[k];
      drawTags();
      setPrio(v.prio);
      const to = ed.kind === "exam" ? (k) => ed.node.querySelector(`.esit [data-s=${k}]`) : $e;
      // A date the form came with is for a task, not for an exam.
      const own = d.date !== was.start.date;
      to("date").value = ed.kind === "exam" ? (own && d.date) || "" : d.date || ed.start.date || "";
      to("time").value = d.time || "";
    }
    function drawTpls() {
      if (!$("quick").hidden) $("quickTpls").innerHTML = templates.chips(tpls, tplEdit);
      if (ed && $e("tpls")) $e("tpls").innerHTML = templates.tiles(tpls, tplEdit);
    }
    // Puts values in the open form. One it has no choice for stays as it is.
    function fillEd(v, subs) {
      for (const k of Object.keys(v)) {
        const f = $e(k);
        if (f && (f.tagName !== "SELECT" || [...f.options].some((o) => o.value === v[k]))) f.value = v[k];
      }
      setPrio(v.prio);
      edBoard();
      if ($e("subs")) $e("subs").innerHTML = subs.map(({ title }) => subForm({ title })).join("");
      typedTitle();
      edHints();
    }
    // The add form with what a link brought (addlink.js). The person checks it and adds it, or doesn't.
    function fromLink({ values: v, bad }) {
      $("linkOff").hidden = isOn("addlink");
      if (!isOn("addlink")) return;
      if (edDirty()) return toast(i18n.t("Save or cancel the open form first, then open the link again."));
      if (ed) closeEd();
      const board = v.board && boards.places().find((b) => [b.key, b.name.toLowerCase()].includes(v.board.toLowerCase())),
        place = board ? board.key : boards.home();
      blankEd("task", place);
      fillEd({ title: v.title || "", place, date: v.date || "", time: v.time || "", course: v.category || "", note: v.note || "", url: v.link || "", prio: v.priority || "" }, []);
      if (v.tag) setTags([tags.matchName(v.tag, tags.offered(edBoardKey(), "tags"), "tags")]);
      if (v.board && !board) bad.push("board");
      const NAMES = { title: i18n.t("Title"), date: i18n.t("Date"), time: i18n.t("Time"), category: i18n.t("Category"), note: i18n.t("Note"), link: i18n.t("Link"), board: i18n.t("Board"), tag: i18n.t("Tag"), priority: i18n.t("Priority") },
        twin = v.title && items.find((i) => !isDone(i) && plainT(i.title) === plainT(v.title) && (i.due || "").slice(0, 10) === (v.date || ""));
      const says = document.createElement("p");
      says.className = "says";
      says.tabIndex = -1;
      says.textContent = [i18n.t("Filled in from a link. Check it, then press Add task."), twin && i18n.t("You already have this task."), bad.length && i18n.t("The link had something the app can't use: {l}.", { l: bad.map((k) => NAMES[k]).join(", ") })].filter(Boolean).join(" ");
      if ($e("tpls")) $e("tpls").remove(); // the link has filled it in
      ed.node.prepend(says);
      says.focus({ preventScroll: true }); // not the title, whose keyboard would cover the form
    }
    const plainT = (s) => String(s || "").trim().toLowerCase();
    $("linkClose").addEventListener("click", () => { $("linkOff").hidden = true; });

    // What Ask Claude sends about one task, or about what's on screen: a line each, the nearest first.
    const MOST = 40;
    function askAbout(id) {
      clock();
      const when = (i) => (!i.due ? i18n.t("No date") : (parse(i.due) < now && !isStudy(i) ? i18n.t("Overdue") + ", " : "") + shortDue(i.due));
      const ask = isOn("addlink") && !window.Keel.platform.bundled ? ["", i18n.t("If you suggest a new task, write it as a link I can press:"), location.origin + location.pathname + "#add?title=TITLE&date=YYYY-MM-DD&time=HH:MM"] : [];
      const i = id && items.find((x) => x.id === id);
      if (i)
        return [
          [i18n.t("Task"), i.title],
          [i18n.t("Category"), i.course],
          [i18n.t("Date"), when(i)],
          [i18n.t("Tags"), tagsOf(i).map(tagN).join(", ")],
          [i18n.t("Note"), i.note],
          [i18n.t("Subtasks"), subsOf(i).map((s) => s.title + (s.done ? " ✓" : "")).join(", ")],
        ].filter(([, v]) => v).map(([k, v]) => k + ": " + v).concat(ask).join("\n");
      const board = boards.list().find((b) => b.key === tab),
        soon = parse(inDays(8)),
        far = parse(inDays(60)),
        open = items.filter((x) => !isLesson(x) && (board ? tabOf(x) === board.key : onHome(x)) && !isDone(x) && !isExam(x) && !isDaily(x)),
        its = open.filter((x) => (board ? !isComing(x) && (!isPrep(x) || x.due) : x.due && parse(x.due) < soon && !isStudy(x))).sort((a, b) => (a.due || "9").localeCompare(b.due || "9")),
        exams = items.filter((x) => isExam(x) && (board ? tabOf(x) === board.key : onHome(x))).map((x) => [x, nextSit(x)]).filter(([, s]) => s && parse(s.date) < far);
      return [
        i18n.t("Today is {d}. My tasks:", { d: fmt(now) }),
        ...its.slice(0, MOST).map((x) => `${when(x)}: ${x.title}${x.course ? ` (${x.course})` : ""}`),
        ...(its.length > MOST ? [i18n.t("and {n} more", { n: its.length - MOST })] : []),
        ...exams.map(([x, s]) => `${i18n.t("Exam")}, ${shortDue(String(s.date))}: ${exName(x)}`),
        ...ask,
      ].join("\n");
    }
    const tplVals = (t) => {
      const { date, time, repeat: every, ...v } = vals(eff(t.task), "own"); // a template has no date, so the form's stays
      return v;
    };
    // What the title says in the add form: a date to set, and the templates it could be.
    function typedTitle() {
      if (!ed.isNew || ed.kind !== "own") return;
      const typed = $e("title").value.trim(),
        q = quickAdd.parse(typed, new Date());
      // The date the form came with gives way to one in the title, until the person sets it.
      if (ed.start.date && $e("date").value === (ed.auto || ed.start.date)) $e("date").value = ed.auto = q.date || ed.start.date;
      ed.node.querySelector("#eh-title").innerHTML = q.date
        ? `<button type="button" class="act" data-ea="usedate">${i18n.t("Set the date: {d}", { d: esc(shortDue(q.date + (q.time ? "T" + q.time : ""))) })}</button>`
        : "";
      $e("sugg").innerHTML = typed && isOn("tpltype") ? templates.suggest(tpls, typed) : "";
    }
    // A template's form takes the add form's place, starting from what's typed there, and gives it back after.
    function openTpl(id) {
      if (ed && !(ed.isNew && ed.kind === "own")) {
        if (edDirty()) return askLeave(true);
        closeEd();
      }
      const t = id && tpls[id],
        was = ed,
        back = was && { v: edRead(), subs: subRead() };
      const start = { ...(t ? tplVals(t) : back ? back.v : tplVals({ task: { type: "task", tab: boards.home() } })), icon: (t && t.icon) || "task" };
      const node = formEl(start, "template", !t);
      ed = { id: null, isNew: true, item: null, kind: "template", start, node, sits: [], subs: t ? subsOf(t.task) : [], tpl: t ? id : "", back };
      edBoard();
      if ($e("subs")) $e("subs").innerHTML = (t ? ed.subs : back ? back.subs : []).map(subForm).join("");
      place();
      ed.sig = edSig();
      edHints();
      afterDraw();
      if (!t) $e("title").focus();
    }
    function leaveTpl() {
      const { back } = ed;
      if (!back) return closeEd();
      blankEd(back.v.type);
      fillEd(back.v, back.subs);
      afterDraw();
    }
    // Changes one template, or removes it, and gives back what puts it as it was.
    async function writeTpl(id, t) {
      const ref = db.doc("meta/prefs"),
        s = await ref.get(),
        now = s.exists ? s.data() : {},
        was = (now.templates || {})[id];
      await ref.set({ ...now, templates: patched(now.templates || {}, { [id]: t }) });
      return () => writeTpl(id, was);
    }
    async function saveTpl(v, subs) {
      const was = tpls[ed.tpl],
        id = ed.tpl || "t" + Date.now().toString(36),
        raw = { source: "page" },
        task = patched(raw, buildPatch(raw, "own", { ...v, date: "" }, new Set(["title", "tags", "course", "url", "note", "place", "cat", "prio"])));
      const steps = subsSaved((was && was.task.subtasks) || {}, subs);
      if (Object.keys(steps).length) task.subtasks = steps;
      const n = was ? was.n : Math.max(0, ...templates.list(tpls).map((t) => t.n || 0)) + 1;
      try {
        const undo = await writeTpl(id, { icon: v.icon, n, task });
        leaveTpl();
        toast(i18n.t("Template saved"), undo);
      } catch (e) {
        edErr("form", i18n.t("That didn't save. Try again."));
      }
    }
    async function addNew(doc, place) {
      const id = (doc.type === "exam" ? "exam-" : place === "other" ? "o-" : place === "idleon" ? "i-" : "m-") + Date.now().toString(36);
      await db.doc("items/" + id).set({ source: "page", status: "active", added: iso(new Date()), ...doc });
      return () => toast(i18n.t("Added to {p}", { p: placeN(place) }), () => db.doc("items/" + id).delete());
    }
    // From Today's bar, so it's due today unless it says otherwise.
    async function addQuick(t, title, due) {
      const task = { type: "task", title, ...(t && t.task), tab: t ? tabOf(t.task) : boards.home() };
      try {
        (await addNew({ ...task, due: due || iso(new Date()) }, placeOf(task)))();
        return true;
      } catch (e) {
        toast(i18n.t("That didn't save. Try again."));
      }
    }
    const quickRead = () => {
      const q = quickAdd.parse($("quickText").value, new Date());
      return { ...q, due: (q.date || iso(new Date())) + (q.time ? "T" + q.time : "") };
    };
    function quickHint() {
      const q = quickRead();
      $("quickWhen").textContent = q.title ? i18n.t("Due {d}", { d: shortDue(q.due) }) : "";
    }
    $("quickText").addEventListener("input", quickHint);
    $("quickForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = quickRead();
      if (!q.title) return $("quickText").focus();
      const t = templates.list(tpls).find((x) => x.task.title.toLowerCase() === q.title.toLowerCase());
      if (!(await addQuick(t, q.title, q.due))) return;
      $("quickText").value = "";
      quickHint();
    });
    function openEd(id, type) {
      const it = id ? items.find((i) => i.id === id) : null;
      if (id && !it) return;
      if (ed) {
        if (edDirty()) return askLeave(true);
        closeEd();
      }
      if (!it) blankEd(type || (tab === "idleon" ? "idleon" : "task"));
      else {
        const kind = kindOf(it._raw),
          start = vals(it, kind);
        ed = { id, isNew: false, item: it, kind, start, node: formEl(start, kind, false), sits: kind === "exam" ? sits(it) : [], subs: subsOf(it) };
        edBoard();
        if (kind === "exam") $e("sits").innerHTML = ed.sits.map(sitForm).join("");
        else drawSubs();
        place();
        ed.sig = edSig();
        edHints();
      }
      afterDraw();
      // On a phone the title's keyboard would cover the templates.
      const tile = !wide.matches && ed.node.querySelector("[data-tpl]");
      if (!it) (tile || $e("title")).focus({ preventScroll: true });
    }
    function closeEd() {
      if (!ed) return;
      const { id } = ed;
      ed = null;
      document.body.classList.remove("editing");
      edBox.classList.add("leaving");
      setCover(edBox, false);
      // The list may have been drawn again since, so the task is looked for by its id.
      const back = [...document.querySelectorAll("[data-ed]")].find((b) => id && b.dataset.ed === id && b.offsetParent) || (opener && opener.isConnected && opener);
      if (back) back.focus({ preventScroll: true });
      motion.dim(edBox, false);
      edMove(false).then(() => {
        if (ed) return; // opened again on the way out
        edBox.hidden = true;
        edBox.classList.remove("leaving");
        $("edIn").replaceChildren();
      });
      afterDraw();
    }
    const setPrio = (p) => ed.node.querySelectorAll(".epr button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.p === p));
    // Merge a patch into a copy of the stored doc: undefined removes a field.
    const patched = (doc, p) => {
      const o = { ...doc };
      for (const k of Object.keys(p)) {
        if (p[k] === undefined) delete o[k];
        else o[k] = p[k];
      }
      return o;
    };
    const calSig = (i, k) =>
      JSON.stringify([
        k === "exam" ? exName(i) : i.title,
        i.course,
        i.type,
        i.due || "",
        k === "exam" ? sits(i).map((s) => [s.moed, s.date, s.time || "", s.room || "", s.eventId || ""]) : 0,
      ]);
    // Turning a task into an exam and back. `was` keeps what it was, and its sittings stay for the next time.
    // On a Moodle task both are the person's own edits, in item.mine, so Moodle's fields and deadline aren't touched.
    function examPatch(raw, on) {
      const mine = srcOf(raw) === "moodle",
        now = mine ? raw.mine || {} : raw,
        due = eff(raw).due,
        old = sits(now),
        p = {};
      if (on) {
        p.type = "exam";
        p.was = mine ? { type: now.type, due: now.due } : { type: raw.type, source: raw.source, course: raw.course, repeat: raw.repeat, repeatDay: raw.repeatDay };
        p.sittings = due && !old.some((s) => s.date === due) ? [{ moed: MOEDS[0], date: due, edited: true }] : old;
        if (!mine) Object.assign(p, { source: "page", course: raw.course || raw.title, repeat: undefined, repeatDay: undefined });
      } else {
        const was = now.was || {};
        p.type = was.type || (mine ? undefined : "task");
        p.was = undefined;
        if (mine) p.due = was.due;
        else Object.assign(p, { source: was.source || raw.source, repeat: was.repeat, repeatDay: was.repeatDay, course: raw.course === raw.title ? was.course : raw.course });
      }
      return mine ? { mine: patched(now, p) } : p;
    }
    function buildPatch(raw, kind, v, ch, sitRows) {
      const p = {},
        ownExam = isOwnExam(raw),
        day = v.place === "idleon" && v.cat === "daily",
        due = v.date && !day ? v.date + (v.time ? "T" + v.time : "") : undefined,
        has = (k) => ch.has(k);
      if (has("prio")) p.prio = v.prio ? +v.prio : undefined;
      if (has("wait")) p.waitingFor = v.wait || undefined;
      if (has("cal")) p.calAsked = v.cal ? { by: "claude", at: new Date().toISOString(), due: "" } : undefined; // markCal puts the date
      const f = {};
      for (const k of ["title", "course", "url", "note", "opens", "takes"]) if (has(k)) f[k] = v[k] || undefined;
      if (has("tags")) {
        // One of them is the type, which picks the icon: the one it was, or else the first the app knows.
        const its = v.tags.split("\n").filter(Boolean),
          was = eff(raw).type,
          type = its.includes(was) ? was : its.find((t) => TLAB[t] && !NOTAG.includes(t)) || "task",
          fixed = was === "exam" || was === "prep",
          rest = fixed ? its : its.filter((t) => t !== type);
        if (!fixed) f.type = type;
        f.tags = rest.length ? rest : undefined;
      }
      if (has("place")) Object.assign(f, placeP(v.place));
      if (has("who")) f.who = v.who ? Object.fromEntries(v.who.split("\n").map((p) => [p, true])) : undefined;
      if (has("date") || has("time") || (day && has("cat"))) f.due = due;
      if (kind === "own" && (has("cat") || has("place"))) f.cat = v.place === "idleon" ? v.cat || "other" : undefined;
      if (ownExam && has("course")) f.course = v.course || v.title;
      if (kind === "own" || ownExam) {
        Object.assign(p, f);
        if (has("repeat")) p.repeat = v.repeat || undefined;
        if (has("repeat") || has("date")) p.repeatDay = undefined;
        if (has("course")) {
          const m = items.find((i) => i._raw.course === p.course && i._raw.courseFull);
          p.courseFull = m ? m._raw.courseFull : undefined;
          p.courseId = (m && m._raw.courseId) || undefined;
        }
        if (!ownExam) return p;
      }
      const over = (base, cmp) => {
        const m = { ...(base || {}) };
        for (const k of Object.keys(f)) {
          const same =
            cmp &&
            (k === "tab"
              ? tabOf({ tab: f.tab }) === tabOf(raw)
              : k === "opens"
                ? String(raw.opens || "").slice(0, 16) === (f.opens || "")
                : k === "title" && kind === "exam"
                  ? exName({ ...raw, _raw: { type: raw.type } }) === f.title
                  : JSON.stringify(raw[k] || "") === JSON.stringify(f[k] || ""));
          if (same) delete m[k];
          else m[k] = f[k] === undefined ? null : f[k];
        }
        return m;
      };
      const full = (m) => (Object.keys(m).length ? m : undefined);
      if (kind === "weekly") {
        if (v.scope === "week") {
          const old = raw.mineWeek && raw.mineWeek.for === raw.due ? raw.mineWeek : {};
          p.mineWeek = { ...over(old), for: raw.due || "" };
        } else {
          if ("due" in f) {
            p.due = f.due;
            delete f.due;
          }
          const w = { ...(raw.mineWeek || {}) };
          for (const k of [...Object.keys(f), ...(p.due !== undefined || "due" in p ? ["due"] : [])]) delete w[k];
          if (raw.mineWeek) {
            const live = raw.mineWeek.for === raw.due;
            const n = Object.keys(w).filter((k) => k !== "for");
            p.mineWeek = live && n.length ? { ...w, for: ("due" in p ? p.due : raw.due) || "" } : undefined;
          }
          p.mine = full(over(raw.mine));
        }
        return p;
      }
      if (kind === "moodle" && raw.userTarget && "due" in f) {
        p.due = f.due;
        delete f.due;
      }
      const m = ownExam ? raw : over(raw.mine, true);
      if (kind === "exam") {
        const inf = { ...(m.info || {}) },
          ri = ownExam ? {} : raw.info || {};
        for (const k of ["format", "material", "coverage"])
          if (has(k)) {
            if ((ri[k] || "") === v[k]) delete inf[k];
            else inf[k] = v[k] || null;
          }
        if (ownExam) p.info = full(inf);
        else if (Object.keys(inf).length) m.info = inf;
        else delete m.info;
        if (sitRows) {
          const old = ed.sits,
            ns = sitRows
              .map((r) => {
                const o = { ...(old[r.n] || {}) },
                  t0 = String(o.date || "").includes("T") ? String(o.date).slice(11, 16) : o.time || "";
                if (o.date && o.moed === r.moed && String(o.date).slice(0, 10) === r.date && t0 === r.time && (o.room || "") === r.room)
                  return o;
                o.moed = r.moed;
                o.date = r.date + (r.time ? "T" + r.time : "");
                delete o.time;
                if (r.room) o.room = r.room;
                else delete o.room;
                o.edited = true;
                return o;
              })
              .sort((a, b) => a.date.localeCompare(b.date));
          const nx = ns.find((s) => sDay(s) >= new Date()) || ns[ns.length - 1],
            to = raw.type === "exam" ? p : m; // a Moodle task made an exam keeps its own deadline
          to.sittings = ns;
          to.due = nx ? nx.date : undefined;
          const gone = old.filter((s, n) => s.eventId && !sitRows.some((r) => r.n === n)).map((s) => s.eventId);
          if (gone.length) p.removedEvents = [...(raw.removedEvents || []), ...gone];
        }
      }
      if (!ownExam) p.mine = full(m);
      return p;
    }
    async function writePatch(id, make) {
      const ref = db.doc("items/" + id),
        s = await ref.get();
      if (!s.exists) throw { gone: true };
      const doc = { ...s.data() },
        p = make(doc),
        next = patched(doc, p),
        inv = {};
      for (const k of Object.keys(p)) inv[k] = doc[k];
      await ref.set(next);
      return inv;
    }
    // A change to a task on the calendar marks it, until its event is changed too. What Claude is asked to make follows the task.
    function markCal(id, raw, p, kind) {
      const next = eff({ id, ...patched(raw, p) }),
        asked = "calAsked" in p ? p.calAsked : raw.calAsked;
      if (asked && asked.by === "claude" && asked.due !== (next.due || "")) p.calAsked = { ...asked, due: next.due || "" };
      if (!raw.eventId && !savedByMe(raw) && !(Array.isArray(raw.sittings) && raw.sittings.some((s) => s.eventId))) return p;
      const was = calSig(eff({ id, ...raw }), kind),
        is = calSig(next, kind),
        from = raw.calPending ? raw.calPending.from : was;
      if (is !== was) p.calPending = is === from ? undefined : { from, at: new Date().toISOString() };
      return p;
    }
    async function moveOn(id) {
      try {
        const inv = await writePatch(id, (raw) => {
          const n = repeat.next(raw, new Date());
          const subs = Object.fromEntries(Object.entries(subsRaw(raw)).map(([k, s]) => [k, patched(s, { done: undefined })]));
          const p = { due: n.due, repeatDay: n.day, lastDone: iso(new Date()), ...subsPatch(raw, subs) };
          return raw.calSeries ? p : markCal(id, raw, p, "own"); // an event that repeats is on the next date already
        });
        const { due } = (await db.doc("items/" + id).get()).data();
        toast(i18n.t("Done. Next: {d}", { d: shortDue(due) }), () => writePatch(id, () => inv));
      } catch (e) {
        paint();
        toast(i18n.t("That didn't save. Try again."));
      }
    }
    let undoFn = null,
      toastT = null;
    function toast(t, undo) {
      $("toastT").textContent = t;
      $("undoBtn").hidden = !undo;
      undoFn = undo || null;
      if ($("toast").hidden) {
        $("toast").hidden = false;
        motion.edgeIn($("toast"));
      }
      clearTimeout(toastT);
      toastT = setTimeout(
        () => {
          undoFn = null;
          const at = toastT;
          motion.edgeOut($("toast")).then(() => {
            if (at === toastT) $("toast").hidden = true;
          });
        },
        undo ? 9000 : 4000,
      );
    }
    const edErr = (k, t) => {
      const e = ed && ed.node.querySelector("#ee-" + k);
      if (e) e.textContent = t;
    };
    // `exam` turns the task into an exam, or back, together with the form's other changes.
    async function saveEd(exam) {
      if (!ed || ed.busy) return;
      for (const e of ed.node.querySelectorAll(".eerr")) e.textContent = "";
      const v = edRead(),
        kind = ed.kind,
        rows = kind === "exam" ? sitRead() : null,
        subs = kind === "exam" ? [] : subRead();
      let bad = null;
      const err = (k, t) => {
        edErr(k, t);
        bad = bad || k;
      };
      const df = $e("date"),
        tf = $e("time");
      if (!v.title) err("title", kind === "exam" ? i18n.t("Enter a name.") : i18n.t("Enter a title."));
      if (df && df.validity.badInput) err("date", i18n.t("Enter a full date."));
      if (tf && (tf.validity.badInput || (v.time && !v.date)))
        err("time", v.date ? i18n.t("Enter a full time.") : i18n.t("Pick a date too."));
      if (v.repeat && !v.date && !(v.place === "idleon" && v.cat === "daily")) err("date", i18n.t("Pick the first date it's due."));
      if (v.url && v.url !== ed.start.url && !/^https:\/\/\S+$/.test(v.url)) err("url", i18n.t("Links start with https://"));
      if (rows && rows.some((r) => !r.date)) err("sits", i18n.t("Every session needs a date."));
      if (bad) {
        ($e(bad) || ed.node.querySelector(".esit input[type=date]")).focus();
        return;
      }
      if (kind === "template") return saveTpl(v, subs);
      const ch = new Set(Object.keys(v).filter((k) => v[k] !== ed.start[k]));
      const sitCh = rows && JSON.stringify(rows) !== JSON.stringify(JSON.parse(ed.sig)[1]);
      const subCh = !rows && JSON.stringify(subs) !== JSON.stringify(JSON.parse(ed.sig)[1]);
      const me = ed,
        tk = tickDocs[ed.id],
        id = ed.id,
        name = v.title;
      if (ed.isNew) {
        const raw = { source: "page", ...(kind === "exam" ? { type: "exam" } : {}) };
        const all = ["title", "tags", "course", "url", "note", "place", "who", "cat", "prio", "cal", ...(kind === "exam" ? ["format", "material", "coverage"] : ["date", "repeat", "takes"])];
        const doc = patched(raw, buildPatch(raw, kind, v, new Set(all), rows));
        if (subs.length) doc.subtasks = subsSaved({}, subs);
        if (doc.calAsked) doc.calAsked.due = doc.due || "";
        me.busy = true;
        let tell;
        try {
          tell = await addNew(doc, v.place);
        } catch (e) {
          me.busy = false;
          edErr("form", i18n.t("That didn't save. Try again."));
          return;
        }
        ed === me && closeEd();
        tell();
        return;
      }
      if (!ch.size && !sitCh && !subCh && exam === undefined) {
        closeEd();
        return;
      }
      me.busy = true;
      let inv;
      try {
        inv = await writePatch(id, (raw) => {
          const p = buildPatch(raw, kind, { ...v, scope: $e("scope") ? $e("scope").value : "" }, ch, sitCh ? rows : null);
          if (subCh) Object.assign(p, subsPatch(patched(raw, p), subsSaved(subsRaw(raw), subs)));
          if (exam !== undefined) Object.assign(p, examPatch(patched(raw, p), exam));
          return markCal(id, raw, p, kind);
        });
        // A finished task that now repeats is open again.
        if (ch.has("repeat") && v.repeat && tk) await db.doc("ticks/" + id).delete();
      } catch (e) {
        me.busy = false;
        if (ed === me)
          edErr(
            "form",
            e && e.gone ? i18n.t("This task is no longer on the page. Cancel to close.") : i18n.t("That didn't save. Try again."),
          );
        return;
      }
      if (ed === me) closeEd();
      if (exam !== undefined) {
        if (!exam && curExam === id) location.hash = "";
        openEd(id);
      }
      toast(exam === undefined ? i18n.t("Saved") : exam ? i18n.t("It's an exam now") : i18n.t("It's a task again"), async () => {
        if (ed && ed.id === id && exam !== undefined) closeEd();
        await writePatch(id, () => inv);
        if (ch.has("repeat") && tk) await db.doc("ticks/" + id).set(tk);
      });
    }
    const evIds = (doc) => (Array.isArray(doc.sittings) ? doc.sittings : []).map((s) => s.eventId).filter(Boolean);
    // What a removed task leaves in `skipped`, so a run doesn't offer it again.
    const skipOf = (doc, title) => ({
      course: doc.course || "",
      type: doc.type || "",
      title,
      url: doc.url || "",
      due: doc.due || "",
      skipped: iso(new Date()),
      reason: "removed from page",
      eventId: doc.eventId || null,
      ...(savedByMe(doc) ? { calAsked: doc.calAsked } : {}),
      ...(evIds(doc).length ? { eventIds: evIds(doc) } : {}),
    });
    // How a stored task shows, for the Earlier versions page. A board that's gone still groups its tasks.
    function about(id, doc) {
      const i = eff({ id, ...doc }),
        board = boards.stored(i.tab);
      return {
        title: isExam(i) ? exName(i) + ", " + i18n.t("Exam") : i.title || id,
        course: i.course || "",
        due: i.due || "",
        note: i.note || "",
        tags: kindsOf(i).map((t) => [t, TNAME[t] || t]),
        board,
        boardName: (boards.get(board) || { name: i18n.t("A removed board") }).name,
      };
    }
    // Puts tasks as `to` says, { id: { item, tick } }, either left out when it's not there, with an Undo. A task that goes is
    // skipped and one that comes back isn't, as when they're removed and undone by hand. goes(n) hears how many are about to
    // go, before each write, so sync doesn't ask about them.
    async function putBack(to, said, goes) {
      const { same } = window.TaskCenter.merge;
      const now = db.all(),
        was = [],
        next = [];
      const put = (list, c, id, v) => list.push([c, id, v]);
      for (const id of Object.keys(to)) {
        const old = now.items[id];
        let { item, tick } = to[id];
        if (old && item) {
          const p = {};
          for (const k of new Set([...Object.keys(old), ...Object.keys(item)])) if (k !== "calPending" && !same(old[k], item[k])) p[k] = item[k];
          item = patched(old, markCal(id, old, p, isExam(old) ? "exam" : "own"));
        }
        for (const [c, v] of [["items", item], ["ticks", tick]])
          if (!same(now[c][id], v)) {
            put(was, c, id, now[c][id]);
            put(next, c, id, v);
          }
        if (!old !== !item && !((item || old).type === "prep")) {
          put(was, "skipped", id, now.skipped[id]);
          put(next, "skipped", id, item ? undefined : skipOf(old, about(id, old).title));
        }
      }
      const write = async (list) => {
        goes(list.filter(([, , v]) => v === undefined).map(([c, id]) => c + "/" + id));
        for (const [c, id, v] of list) await (v === undefined ? db.doc(c + "/" + id).delete() : db.doc(c + "/" + id).set(v));
      };
      try {
        await write(next);
      } catch (e) {
        return toast(i18n.t("That didn't save. Try again."));
      }
      toast(said, () => write(was));
    }
    // Runs a change on each task, and gives back what undoes them all.
    async function each(its, change) {
      const undos = [];
      for (const i of its) undos.push(await change(i));
      return undos;
    }
    const undoAll = (undos) => async () => {
      for (const u of undos) await u();
    };
    const moveTasks = async (its, to) =>
      undoAll(
        await each(its, async ({ id }) => {
          const inv = await writePatch(id, (raw) => {
            const f = placeP(to);
            return kindOf(raw) === "own" || isOwnExam(raw) || raw.type === "prep" ? f : { mine: { ...raw.mine, tab: to, category: null } };
          });
          return () => writePatch(id, () => inv);
        }),
      );
    // Takes a task off the page and gives back what returns it.
    async function takeOut(id) {
      const it = stored.find((i) => i.id === id),
        raw = await db.doc("items/" + id).get();
      const doc = { ...raw.data() },
        tk = tickDocs[id],
        noSkip = it.type === "prep" || isLesson(it) || isGroup(tabOf(it)); // a run offers neither again
      const evs = evIds(doc);
      if (!noSkip) await db.doc("skipped/" + id).set(skipOf(doc, it.title || id));
      await db.doc("items/" + id).delete();
      if (tk) await db.doc("ticks/" + id).delete();
      return async () => {
        await db.doc("items/" + id).set(doc);
        if (tk) await db.doc("ticks/" + id).set(tk);
        if (!noSkip) await db.doc("skipped/" + id).delete();
      };
    }
    async function removeItem(id) {
      const it = items.find((i) => i.id === id);
      if (!it) return;
      const onCal = it.eventId || savedByMe(it) || sits(it).some((s) => s.eventId),
        undo = await takeOut(id);
      toast(onCal ? (usesSkills() ? i18n.t("Removed. Its calendar event stays until a run asks you.") : i18n.t("Removed. Its event is still in your calendar.")) : i18n.t("Removed"), undo);
    }
    document.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.id === "addTask") {
        if (ed && ed.isNew) {
          $e("title").focus();
          return;
        }
        openEd(null);
        return;
      }
      if (b.id === "addExam") {
        if (!ed || !ed.isNew) openEd(null, "exam");
        else if (ed.kind !== "exam") switchEd("exam");
        if (ed && ed.isNew) $e("title").focus();
        return;
      }
      if (b.id === "undoBtn") {
        const f = undoFn;
        if (!f) return;
        undoFn = null;
        b.hidden = true;
        try {
          await f();
          toast(i18n.t("Undone"));
        } catch (x) {
          toast(i18n.t("Couldn't undo that"));
        }
        return;
      }
      if (b.dataset.tplmode) {
        tplEdit = !tplEdit;
        const box = b.closest("#quick, #ed-tpls");
        drawTpls();
        box.querySelector("[data-tplmode]").focus();
        return;
      }
      if (b.dataset.tplnew || b.dataset.tpled) {
        openTpl(b.dataset.tpled);
        return;
      }
      if (b.dataset.tpl) {
        const t = tpls[b.dataset.tpl];
        if (b.closest("#quick")) await addQuick(t);
        else {
          fillEd(tplVals(t), subsOf(t.task));
          for (const x of ed.node.querySelectorAll(".tile[data-tpl]")) x.setAttribute("aria-pressed", x.dataset.tpl === b.dataset.tpl);
        }
        return;
      }
      if (b.dataset.ed) {
        openEd(b.dataset.ed);
        return;
      }
      if (!ed || !ed.node.contains(b)) return;
      const d = b.dataset;
      if (d.p !== undefined) setPrio(d.p);
      else if (d.ic) {
        $e("icon").value = d.ic;
        for (const x of ed.node.querySelectorAll("[data-ic]")) x.setAttribute("aria-pressed", x === b);
      } else if (d.ea === "usedate") {
        const q = quickAdd.parse($e("title").value, new Date());
        ed.auto = "set";
        fillEd({ ...edRead(), title: q.title, date: q.date, time: q.time || $e("time").value }, subRead());
        $e("title").focus();
      } else if (d.ea === "rmtpl") {
        try {
          const undo = await writeTpl(ed.tpl);
          leaveTpl();
          toast(i18n.t("Template removed"), undo);
        } catch (x) {
          edErr("form", i18n.t("That didn't work. Try again."));
        }
      }
      else if (d.q) {
        $e("date").value = d.q === "x" ? "" : inDays(+d.q);
        if (d.q === "x") $e("time").value = "";
        edErr("date", "");
        edErr("time", "");
        edHints();
      } else if (d.restore) {
        const o = vals({ ...ed.item._raw, _raw: null }, ed.kind);
        if (d.restore === "date") {
          $e("date").value = o.date;
          $e("time").value = o.time;
        } else $e(d.restore).value = o[d.restore];
        if (d.restore === "tags" || d.restore === "place") edBoard();
        edHints();
      } else if (d.ea === "cancel") leaveTpl();
      else if (d.ea === "addsit")
        ed.node
          .querySelector("#ed-sits")
          .insertAdjacentHTML("beforeend", sitForm({ moed: MOEDS.find((m) => !sitRead().some((s) => s.moed === m)) || "א" }, -1));
      else if (d.tg !== undefined) {
        const its = tagList(),
          on = its.includes(d.tg);
        setTags(on ? its.filter((t) => t !== d.tg) : [...its, d.tg]);
        (ed.node.querySelector(`button[data-tg="${CSS.escape(d.tg)}"][aria-pressed]`) || ed.node.querySelector("#tg-text")).focus();
      } else if (d.who) {
        const its = whoList();
        $e("who").value = (its.includes(d.who) ? its.filter((p) => p !== d.who) : [...its, d.who]).join("\n");
        drawWho();
        ed.node.querySelector(`[data-who="${CSS.escape(d.who)}"]`).focus();
      } else if (d.tgnew) {
        drawTags(true);
        ed.node.querySelector("#tg-text").focus();
      } else if (d.tgadd) addTag();
      else if (/^cal/.test(d.ea || "")) calDo(d.ea);
      else if (d.ea === "addsub") addSub();
      else if (d.ea === "rmsub") b.closest(".esub").remove();
      else if (d.ea === "rmsit") b.closest(".esit").remove();
      else if (d.ea === "remove") {
        const id = ed.id;
        b.disabled = true;
        try {
          await removeItem(id);
          closeEd();
          if (curExam === id) location.hash = "";
        } catch (x) {
          b.disabled = false;
          edErr("form", i18n.t("That didn't work. Try again."));
        }
      }
    });
    // Google Calendar opens beside the app, and only the person knows whether they saved the event there.
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-cal]");
      if (!a || !ed) return;
      ed.calWait = a.dataset.cal;
      setTimeout(drawCal);
    });
    let down = null;
    document.addEventListener("pointerdown", (e) => { down = e; });
    document.addEventListener("click", (e) => {
      const r = e.target.closest("[data-open]");
      // What does something of its own keeps doing it, and marking text isn't a press.
      if (!r || ed || e.target.closest("a, button, input, label, select, summary") || !getSelection().isCollapsed || (e.detail && down && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 8)) return;
      openEd(r.dataset.open);
    });
    edBox.addEventListener("click", (e) => {
      if (!ed) return;
      const { id } = e.target.closest("button") || e.target;
      if (id === "edX" || (id === "edBox" && down.target === edBox && $("edAsk").hidden)) leaveEd();
      else if (id === "edKeep") {
        askLeave(false);
        edWin.focus({ preventScroll: true });
      } else if (id === "edDrop") leaveTpl();
      else if (id === "edSave") {
        askLeave(false);
        ed.node.requestSubmit();
      }
    });
    document.addEventListener("submit", (e) => {
      if (ed && e.target === ed.node) {
        e.preventDefault();
        saveEd();
      }
    });
    document.addEventListener("input", (e) => {
      if (!ed || !ed.node.contains(e.target)) return;
      edErr(e.target.id.slice(3) || "sits", "");
      edErr("form", "");
      if (e.target.dataset.s) edErr("sits", "");
      if (e.target === $e("title")) typedTitle();
      if (e.target.id === "tg-text" && isOn("tagtype")) ed.node.querySelector("#tg-sugg").innerHTML = tags.suggest(edBoardKey(), tagList(), e.target.value);
      edHints();
    });
    document.addEventListener("change", (e) => {
      if (ed && e.target === $e("place")) edBoard();
      if (!ed || e.target !== $e("exam")) return;
      const on = e.target.checked;
      if (ed.isNew) switchEd(on ? "exam" : "task");
      else {
        saveEd(on);
        e.target.checked = !on; // until it's saved, or if it can't be
      }
      $e("exam").focus();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && ed && !e.isComposing && e.target.id === "tg-text") {
        e.preventDefault();
        addTag();
        return;
      }
      // Enter in a subtask goes to the next one, and doesn't save the form.
      if (e.key === "Enter" && ed && !e.isComposing && e.target.closest(".esub")) {
        e.preventDefault();
        if (e.target.value.trim() && e.target.closest(".esub") === $e("subs").lastElementChild) addSub();
        else e.target.closest(".esub").nextElementSibling?.querySelector("input").focus();
      }
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".topen")) {
        e.preventDefault();
        openEd(e.target.dataset.ed);
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented || !ed || edBox.inert) return;
      if ($("edAsk").hidden) leaveEd();
      else askLeave(false);
    });
    // sorting
    function sortUI() {
      const o = (m, v, skip) =>
        Object.keys(m)
          .filter((k) => k !== skip)
          .map((k) => `<option value="${k}"${k === v ? " selected" : ""}>${k === "course" && courseWords ? i18n.t("Course") : m[k]}</option>`)
          .join("");
      $("sortA").innerHTML = o(SORTA, sA);
      $("sortB").innerHTML = o(SORTB, sB, sA);
      $("sortDef").hidden = sA === "date" && sB === "prio";
    }
    const setSort = (a, b) => {
      if (a === b) b = a === "prio" ? "date" : "prio";
      sA = a;
      sB = b;
      try {
        localStorage.setItem(SORTKEY, a + "," + b);
      } catch (e) {}
      sortUI();
      render();
    };
    $("sortA").addEventListener("change", (e) => setSort(e.target.value, sB));
    $("sortB").addEventListener("change", (e) => setSort(sA, e.target.value));
    $("sortDef").addEventListener("click", () => setSort("date", "prio"));
    sortUI();
    createAsk({ i18n, motion, esc, icon, db, about: askAbout });
    route();
    // What the store holds, and again on every change, from here or from another device.
    db.collection("items").onSnapshot((snap) => {
      stored = snap.docs.map((d) => eff({ ...d.data(), id: d.id }));
      examIds = new Set(stored.filter(isExam).map((i) => i.id));
      readBoards();
      items = stored.filter(isShown);
      loaded = true;
      skills.draw(); // a suggestion that's a task now has no Add
      paint();
    });
    db.doc("meta/run").onSnapshot((sn) => {
      runInfo = sn.exists ? sn.data() : null;
      skillRan = sn.exists;
      if (runInfo && /^\d\d:\d\d$/.test(runInfo.idleonReset || "")) resetUTC = runInfo.idleonReset;
      UPDATED = (runInfo && runInfo.lastRun) || "";
      foot();
      paint();
    });
    db.doc("meta/prefs").onSnapshot((sn) => {
      tabPrefs = sn.exists && sn.data().tabs;
      tpls = (sn.exists && sn.data().templates) || {};
      offerOff = sn.exists && sn.data().prepOffer === false;
      const typing = isOn("tagtype"), pages = isOn("tasks") + "," + isOn("practice"), hadTasks = isOn("tasks");
      switches = (sn.exists && sn.data().features) || {};
      if (ed && isOn("tagtype") !== typing) drawTags();
      readBoards();
      items = stored.filter(isShown);
      // An exam's page stays where it was scrolled when Exam prep is turned on from it.
      if (isOn("tasks") + "," + isOn("practice") !== pages && (!curExam || isOn("tasks") !== hadTasks)) route();
      paint();
    });
    // The first bank that's here brings Exam prep to the bar.
    const seeBanks = () => {
      const had = hadBank;
      hadBank = hadBank || banks.list().length > 0;
      const first = !banksIn || had !== hadBank;
      banksIn = true;
      // Only Exam prep's own page depends on it. route() shows parts of the list that render() hides again, and the rows would glide.
      if (first && (prepAt || tab === "practice" || /^#prep(\/|$)/.test(location.hash))) route();
      else paint();
    };
    // What was practised shows on an exam's card and page.
    db.collection("practice").onSnapshot(() => { if (!prepAt) paint(); });
    banks.ready.then(seeBanks);
    banks.onChange(seeBanks);
    db.collection("ticks").onSnapshot((snap) => {
      ticked = {};
      tickAt = {};
      scores = {};
      tickDocs = {};
      for (const d of snap.docs) {
        const v = d.data();
        tickDocs[d.id] = v;
        if (v.done) {
          ticked[d.id] = 1;
          tickAt[d.id] = v.at || "";
        }
        if (v.score != null && v.score !== "") scores[d.id] = v.score;
      }
      paint();
    });
    // Makes a board a group board, with the tasks on it that can go. Gives its new key.
    async function shareBoard(k) {
      const its = stored.filter((i) => tabOf(i) === k),
        goes = its.filter(canShare),
        left = its.length - goes.length,
        to = await boards.toGroup(k, (b) => groups.begin(b, goes.map((i) => i.id)), left);
      showTab(to);
      if (left) toast(i18n.tn(left, "{n} task stayed on your own board. Tasks from Moodle and exams can't be shared.", "{n} tasks stayed on your own board. Tasks from Moodle and exams can't be shared."));
      return to;
    }
    // Every task that shows, as formats.js writes one. An exam is a task for each of its sittings.
    function forFiles() {
      return items.filter((i) => !isLesson(i)).flatMap((i) => {
        const subs = subsOf(i).map((s) => ({ title: s.title, done: subDone(i, s) })),
          x = { id: i.id, title: i.title || i.id, due: i.due || "", repeat: i.due && repeat.EVERY.includes(i.repeat) ? i.repeat : "", prio: +i.prio || 0, category: i.course || "", board: boards.get(tabOf(i)).name, boardKey: tabOf(i), tags: tagsOf(i).map(tagN), note: i.note || "", url: safeUrl(i.url) === "#" ? "" : i.url, done: isDone(i) };
        if (i.takes) x.takes = i.takes;
        if (subs.length) x.subs = subs;
        if (!isExam(i)) return x;
        const ss = sits(i),
          one = (s, n) => ({ ...x, id: s ? i.id + "-" + n : i.id, title: exName(i) + ", " + i18n.t("Exam") + (s && s.moed ? ", " + sitName(s.moed) : ""), due: s ? s.date.slice(0, 10) + (s.date.includes("T") || s.time ? "T" + (s.date.slice(11, 16) || s.time) : "") : "", repeat: "", note: [s && s.room, x.note].filter(Boolean).join("\n"), done: !!s && sDay(s) < sod });
        return ss.length ? ss.map(one) : one();
      });
    }
    // The other way: { items, ticks } to add, on the board each names, or else on `to`.
    function fromFiles(list, to, first = 0) {
      const out = { items: {}, ticks: {} },
        at = Date.now().toString(36),
        low = (s) => s.toLowerCase(),
        known = Object.keys(TLAB).filter((k) => !NOTAG.includes(k) && k !== "idleon");
      list.forEach((x, n) => {
        const own = x.board && boards.places().find((b) => !b.group && low(b.name) === low(x.board)),
          its = (x.tags || []).map((g) => known.find((k) => low(TLAB[k]) === low(g) || k === low(g)) || g),
          type = its.find((g) => known.includes(g)) || "task",
          rest = [...new Set(its)].filter((g) => g !== type),
          id = x.held ? x.id : "f-" + at + "-" + (first + n);
        const doc = { source: "page", status: "active", added: iso(new Date()), type, title: x.title, tab: own ? own.key : to };
        for (const [k, v] of [["due", x.due], ["repeat", x.repeat], ["prio", x.prio], ["course", x.category], ["note", x.note], ["url", x.url], ["takes", x.takes]]) if (v) doc[k] = v;
        if (rest.length) doc.tags = rest;
        if (x.subs) doc.subtasks = Object.fromEntries(x.subs.map((s, k) => ["s" + k, { title: s.title, n: k, ...(s.done ? { done: new Date().toISOString() } : {}) }]));
        out.items[id] = doc;
        if (x.held) Object.assign(doc, { heldAt: x.held }, STUDY[x.type] ? { type: x.type, opens: x.over } : {}); // a class: schedule.js
        if (x.done) out.ticks[id] = { done: true, at: new Date().toISOString() };
      });
      return out;
    }
    // What hints.js decides by.
    const examList = () => items.filter(isExam).map((i) => ({ id: i.id, title: exName(i), prep: prepOf(i).length, next: nextSit(i) && sDay(nextSit(i)), last: sits(i).map(sDay).sort((a, b) => b - a)[0] }));
    function facts() {
      const exams = examList();
      const ahead = [1, 2, 3, 4, 5, 6].map((n) => parse(inDays(n))).map((day) => ({ day, n: onDay(iso(day)).n }));
      const all = boards.places().map((b) => {
        const its = stored.filter((i) => tabOf(i) === b.key);
        // The last day anything happened there: a task added or due, or the board made (its key holds when).
        const days = [...its.flatMap((i) => [i.added, i.due]).filter(Boolean).map((d) => +parse(d)), b.made ? parseInt(b.key.slice(1), 36) : 0];
        return { tab: b.key, name: b.name, tags: tags.offered(b.key, "tags"), shown: !b.hidden && !isOn("boardpage"), open: its.filter((i) => !isDone(i) && !isExam(i) && !isStudy(i)).length, last: Math.max(...days) };
      });
      return {
        tab: find ? "find" : tab,
        boards: all,
        shown: boards.places().filter((b) => !b.hidden).length,
        onePage: isOn("boardpage"),
        pageSet: switches.boardpage != null,
        sorted: sA !== "date" || sB !== "prio",
        typesTags: isOn("tagtype"),
        ownTag: (n) => !TLAB[n],
        canRepeat: isOn("repeat"),
        canTile: isOn("tpltiles"),
        canSplit: isOn("subtasks"),
        canWeek: canShow("week"),
        busiest: ahead.reduce((a, b) => (b.n > a.n ? b : a)),
        tasks: items
          .filter((i) => !isExam(i) && !isStudy(i) && !isPrep(i) && !isLesson(i))
          .map((i) => ({ id: i.id, title: i.title || "", tab: tabOf(i), note: i.note || "", due: i.due, done: isDone(i), own: ownFields(i._raw), repeat: !!i.repeat && ownFields(i._raw) && !isRep(i), steps: subsOf(i).length, canExam: hasExams(tabOf(i)) })),
        exams,
        exam: exams.find((x) => x.id === curExam),
        form: ed && (ed.kind === "own" || ed.kind === "moodle") ? { isNew: ed.isNew && ed.kind === "own", title: $e("title").value.trim(), date: $e("date").value } : ed && {},
      };
    }
    // What the questions ask about, and the switches each answer turns on; the rest of its switches only go off with it.
    const ASKED = { repeat: ["repeat"], subtasks: ["subtasks"], templates: ["tpltiles"], quick: ["tplbar"], calendar: ["calendar"], claude: ["asktop", "askbar"] },
      ALSO = { templates: ["tpltype"], claude: ["asktask"] };
    const setupNow = () => ({ boards: boards.choices(), features: Object.fromEntries(Object.keys(ASKED).map((k) => [k, [...ASKED[k], ...(ALSO[k] || [])].some(isOn)])), tasks: isOn("tasks"), practice: isOn("practice") });
    // What answers would do to what's here: `gone` are the boards that go with their tasks. Courses is only switched off, so
    // its tasks wait in `hidden`, unless another courses board still needs the switch.
    function setChange({ boards: want, features, practice }) {
      const now = setupNow(), on = now.boards.filter((b) => !b.on && want.includes(b.key)), off = now.boards.filter((b) => b.on && !want.includes(b.key));
      const more = now.boards.some((b) => b.courses && b.key !== "university" && want.includes(b.key)), hidden = more ? [] : off.filter((b) => b.key === "university");
      const asked = on.length || off.length || practice !== now.practice;
      return { on, gone: off.filter((b) => !hidden.includes(b)), hidden, flips: Object.keys(ASKED).filter((k) => features[k] !== now.features[k]), prep: practice !== now.practice, tasks: asked ? want.length > 0 || !practice : now.tasks };
    }
    // Saves the answers, only where they differ from how things are, and gives back what undoes it. `isNew` is an app nobody has
    // used yet: it starts with the boards picked and Welcome, and nothing else.
    async function setUp(want, isNew) {
      const { WELCOME: W } = window.TaskCenter, { on, gone, hidden, flips, prep: prepToo, tasks: tasksToo } = setChange(want), ref = db.doc("meta/prefs"), now = (await ref.get()).data() || {}, had = setupNow();
      const keys = isNew ? want.boards : on.map((b) => b.key), sw = { ...now.features };
      for (const k of isNew ? Object.keys(ASKED) : flips) {
        for (const f of ASKED[k]) sw[f] = want.features[k];
        if (!want.features[k]) for (const f of ALSO[k] || []) sw[f] = false;
      }
      if (prepToo) sw.practice = want.practice;
      if (tasksToo !== had.tasks) sw.tasks = tasksToo;
      if (keys.includes("university")) sw.courses = true;
      else if (hidden.length || isNew) sw.courses = false;
      const got = (features, list) => ({ ...features, courses: list.includes("university") }), all = lessons.make({ ...got(want.features, want.boards), devices: want.devices });
      const before = isNew || keys.includes(W) ? {} : lessons.make(got(had.features, had.boards.filter((b) => b.on).map((b) => b.key)));
      const add = want.boards.includes(W) ? Object.keys(all).filter((id) => !before[id] && !stored.some((i) => i.id === id)) : [];
      const its = gone.flatMap((b) => stored.filter((i) => tabOf(i) === b.key));
      const tabs = isNew ? { ...boards.choose(keys, ["university", "idleon", ...(tasksToo ? ["other"] : [])].filter((k) => !keys.includes(k))) } : boards.choose(keys, gone.map((b) => b.key));
      if (keys.includes(W)) tabs[W] = { ...tabs[W], away: true };
      expect(its.map((i) => "items/" + i.id));
      const back = await each(its, (i) => takeOut(i.id));
      await ref.set({ ...now, tabs, features: sw });
      for (const id of add) await db.doc("items/" + id).set(all[id]);
      return async () => {
        const { tabs: t, features: f, ...rest } = (await ref.get()).data();
        await ref.set({ ...rest, ...(now.tabs ? { tabs: now.tabs } : {}), ...(now.features ? { features: now.features } : {}) });
        expect(add.map((id) => "items/" + id));
        for (const id of add) if (stored.some((i) => i.id === id)) await takeOut(id);
        await undoAll(back)();
      };
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lesson]");
      if (!b) return;
      if (b.dataset.lesson === "add") $("addTask").click();
      else if (b.dataset.lesson === "install") lessons.install();
      else boards.endWelcome();
    });
    lessons.onChange(() => paint());
    // Today, Week and the boards, for the history page: `view` marks the first two, which hold no tasks of their own.
    // A board's course names, and whether lectures and recitations have a place on it.
    const coursesOn = (k) => ({ names: tags.offered(k, "cats"), study: isCourses(k) && isOn("lectures") });
    return { isOn, exams: examList, pastExams: (examId) => pastOf(items.find((i) => i.id === examId) || {}), fillPast, addPrep, pracOf, tickPrep, setPrep, todayBars, coursesOn, study: STUDY, toast, setupNow, setChange, setUp, places: boards.places, learning: lessons.left, usesSkills, shareBoard, boardName: (k) => boards.get(k).name, tabs: () => [...boards.views(), ...boards.list()], boardRows: boards.rows, features, boxes: BOXES, onCount, about, putBack, forFiles, fromFiles, repeats: REPEATS, home: boards.home, addBoards: boards.withNew, onImportBoard: boards.onImport, facts, skills, show: showTab, onDraw: (f) => { afterDraw = f; }, locale: LOC };
  }
})();
