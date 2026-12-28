// Export and Import in Settings, on window.TaskCenter.startTransfer: a tile
// for each app or kind of file, and under them what that one needs. formats.js
// reads and writes the files; this asks, shows and keeps.
//
// An import only ever adds. Its tasks are listed first, what's already on the
// list starts unticked, and nothing is written until the person presses Add.
// The last import's ids stay on this device, so it can be taken out again.
(function () {
  const LAST = "task-center.lastimport", BIG = 2e7, MOST_XML = 8e7;
  const ICONS = {
    full: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>',
    calendar: '<path d="M5 6h14v14H5zM5 10h14M9 3v5M15 3v5"/>',
    sheet: '<path d="M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14"/>',
    app: '<path d="M4 8h12M12 4l4 4-4 4M20 16H8M12 12l-4 4 4 4"/>',
    list: '<path d="M4 7l2 2 3-4M12 7h8M4 16l2 2 3-4M12 16h8"/>',
    print: '<path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z"/>',
    paste: '<path d="M7 5h10v16H7zM10 3h4v4h-4zM10 12h4M10 16h4"/>',
  };

  function startTransfer({ i18n, store, sync, tasks, sure }) {
    const { t, tn } = i18n;
    const { formats, timetable, xlsx, tidy } = window.TaskCenter;
    const { $, say, el, bdi, download } = window.TaskCenter.dom;
    const press = (id, text, go) => {
      const b = el("button", "act" + (go ? " go" : ""), text);
      b.type = "button";
      b.id = id;
      return b;
    };
    const inRow = (...kids) => { const r = el("div", "eq"); r.append(...kids); return r; };
    const labelled = (label, control) => {
      const box = el("div", "stack"), l = el("label");
      l.append(el("span", "", label), control);
      box.append(l);
      return box;
    };

    // ---- What there is ----
    const OUT = {
      full: { icon: "full", name: t("Full copy"), note: t("Everything, to open here again"), loses: t("Keeps everything: tasks, ticks, boards and settings. Only this app opens it.") },
      calendar: { icon: "calendar", name: t("Calendar"), note: t("Google, Apple or Outlook Calendar"), loses: t("Priority, tags and ticks don't fit in a calendar. It's a copy from now, so later changes here don't reach it."), after: t("For Google Calendar, on a computer: Settings, then \"Import & export\", then choose the file.") },
      sheet: { icon: "sheet", name: t("Spreadsheet"), note: t("Excel, Google Sheets or Notion"), loses: t("Each exam session is a row of its own. Past exams, scores and board settings are left out."), after: t("Excel and Google Sheets open the file. In Notion: Settings, then \"Import\", then \"CSV\".") },
      todoist: { icon: "app", name: "Todoist", note: t("Its own import file"), loses: t("Finished tasks are left out, and priority 5 becomes 4."), after: t("In Todoist, on a computer: open a project, press the three dots at the top, then \"Import & export\", then \"Import from CSV\".") },
      list: { icon: "list", name: t("Checklist"), note: t("Text for WhatsApp, Notion or Obsidian"), loses: t("Has names, dates, categories and subtasks. The rest is left out.") },
      print: { icon: "print", name: t("Print or PDF"), note: t("A page to print or save"), loses: t("Has names, dates, categories and subtasks. To get a PDF, choose \"Save as PDF\" as the printer.") },
    };
    const here = t("Press Choose the file, and pick the one you downloaded.");
    const IN = {
      todoist: { icon: "app", name: "Todoist", note: t("A CSV file"), site: "https://app.todoist.com/", steps: [["", [
        t("Open Todoist on a computer, and open the project you want."),
        t("Press the three dots at the top, then \"Import & export\", then \"Export to CSV\"."), here, t("Do the same for each project."),
      ]]], loses: t("Todoist leaves finished tasks out of its file.") },
      ticktick: { icon: "app", name: "TickTick", note: t("Its backup file"), site: "https://ticktick.com/", steps: [["", [
        t("Open TickTick in a browser and sign in."), t("Press your picture at the top, then \"Settings\", then \"Account\"."),
        t("Under \"Backup & Import\", press \"Generate Backup\"."), here,
      ]]], loses: t("If the file isn't recognized, set TickTick to English and make it again.") },
      google: { icon: "app", name: "Google Tasks", note: t("From Google Takeout"), site: "https://takeout.google.com/", steps: [["", [
        t("Open Google Takeout and sign in."), t("Press \"Deselect all\", then tick only \"Tasks\"."), t("Press \"Next step\", then \"Create export\"."),
        t("Google sends an email when it's ready. Download the file from there."), t("Press Choose the file, and pick the .zip as it is."),
      ]]], loses: t("Google gives the day of a task without its time.") },
      trello: { icon: "app", name: "Trello", note: t("A board, as JSON"), site: "https://trello.com/", steps: [["", [
        t("Open the board in a browser."), t("Open the board's menu, then \"Print, Export, and Share\", then the JSON export."),
        t("If a page full of text opens, save that page as a file."), here,
      ]]], loses: t("Each Trello list becomes a category. Comments and files stay in Trello.") },
      calendar: { icon: "calendar", name: t("Calendar"), head: t("Import a calendar"), note: t("Your classes, Moodle or any .ics file"), site: "https://calendar.google.com/", siteName: t("Google Calendar"), steps: [
        [t("From Google Calendar"), [
          t("Open Google Calendar on a computer. Its phone app can't save a calendar as a file."), t("On the left, under \"My calendars\", point at the calendar with your classes and press the three dots."),
          t("Press \"Settings and sharing\", then \"Export calendar\"."), t("Press Choose the file, and pick the file as it is, also when it's a .zip."),
        ], t("No \"Export calendar\"? Someone else owns that calendar, or your school turned it off. Ask its owner for the file.")],
        [t("From Moodle"), [t("Open the calendar in Moodle and press \"Export calendar\" at the bottom."), t("Pick which events and how far ahead, then press \"Export\"."), here]],
      ], loses: t("Weekly classes get a page of their own, where you check them. Guests and descriptions of classes aren't brought over. What has passed starts unticked.") },
      sheet: { icon: "sheet", name: t("Spreadsheet"), head: t("Import a spreadsheet"), note: t("Excel, Google Sheets or Notion"), steps: [
        [t("From Excel"), [t("Press Choose the file, and pick the .xlsx as it is.")]],
        [t("From Google Sheets"), [t("Press \"File\", then \"Download\", then \"Microsoft Excel (.xlsx)\"."), here]],
        [t("From Notion"), [t("Open the database, press the three dots at the top, then \"Export\"."), t("Pick \"Markdown & CSV\", then press \"Export\"."), t("Press Choose the file, and pick the .zip as it is.")]],
      ], loses: t("The next page shows every sheet and column, so you can check what each one is.") },
      list: { icon: "paste", name: t("Pasted list"), head: t("Import a pasted list"), note: t("Microsoft To Do, notes, WhatsApp"), steps: [["", [
        t("Copy the tasks in the other app. Microsoft To Do has no file for other apps, so copying is the way."), t("Paste them below, one on each line."), t("Press See the tasks."),
      ]]], loses: t("A day or time in a line is read, like \"Dentist Tuesday 10:30\". A line that starts with spaces is a subtask.") },
      full: { icon: "full", name: t("Full copy"), head: t("Open a full copy"), note: t("Saved from this app"), steps: [["", [
        t("On the other device, open Settings, then Export and Import."), t("Under Export, pick Full copy and press Save a copy."), t("Send the file to this device, then press Choose the file."),
      ]]], loses: t("Adds what's missing here. It never replaces a task you already have.") },
    };
    const FROM = { sheet: t("a spreadsheet"), calendar: t("a calendar"), list: t("a list"), full: t("a full copy") };
    const sheets = window.TaskCenter.createSheets({ i18n, tasks, boardsHere: () => boardsHere(), forBoard: () => board, kit: { press, inRow, labelled, head: (text) => head(text) } });
    const schedule = window.TaskCenter.createSchedule({ i18n, tasks, boardsHere: () => boardsHere(), forBoard: () => board, kit: { press, inRow, labelled, head: (text) => head(text) } });
    let way = "out", pick = { out: "full", in: "todoist" }, which = "open", found = null, board = null; // `board` is the new one the import was opened for, from the window that adds one

    // ---- The tiles, and the card under them ----
    function drawTiles() {
      const set = way === "out" ? OUT : IN;
      for (const b of $("xWay").children) b.setAttribute("aria-pressed", b.dataset.way === way);
      $("xAsk").textContent = way === "out" ? t("Where should your tasks go?") : board ? t("Where is the board now?") : t("Where are your tasks now?");
      $("xFor").hidden = !board || pick.in === "full";
      if (board) $("xFor").textContent = board.name ? t("Its tasks go to a new board, {b}.", { b: bdi(board.name) }) : t("Its tasks go to a new board. You can rename it later.");
      $("xTiles").replaceChildren(...Object.keys(set).map((k) => {
        const b = el("button", "btile"), ico = el("span", "bico");
        b.type = "button";
        b.dataset.xt = k;
        b.setAttribute("aria-pressed", k === pick[way]);
        ico.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[set[k].icon]}</svg>`;
        b.append(ico, el("b", "", set[k].name), el("small", "", set[k].note));
        return b;
      }));
      if (way === "out") drawOut();
      else drawIn();
      drawLast();
    }
    const head = (text) => { const h = el("h3", "", text); h.tabIndex = -1; return h; };
    const exporting = () => {
      const all = tasks.forFiles();
      return which === "all" ? all : all.filter((x) => !x.done && (which === "open" || x.boardKey === which));
    };
    function drawOut() {
      const k = pick.out, o = OUT[k], its = exporting(), card = [head(o.name)];
      if (k !== "full") {
        const all = tasks.forFiles(), open = all.filter((x) => !x.done), s = el("select");
        s.id = "xWhich";
        const n = (list) => " (" + i18n.number(list.length) + ")";
        s.append(new Option(t("Open tasks, all boards") + n(open), "open"), new Option(t("All tasks, finished too") + n(all), "all"),
          ...boardsHere().map((b) => new Option(t("Open tasks in {b}", { b: bdi(b.name) }) + n(open.filter((x) => x.boardKey === b.key)), b.key)));
        s.value = which;
        card.push(labelled(t("Tasks"), s));
      }
      card.push(el("p", "hint", o.loses));
      const undated = its.filter((x) => !x.due).length;
      if (k === "calendar" && undated) card.push(el("p", "hint", tn(undated, "{n} task has no date, so it's left out.", "{n} tasks have no date, so they're left out.")));
      if (k === "todoist" && its.length > 300) card.push(el("p", "hint", t("Todoist takes 300 tasks in a file. Export one board at a time.")));
      const none = k !== "full" && !its.some((x) => k !== "calendar" || x.due);
      const go = {
        full: () => [press("saveCopy", t("Save a copy"), true)],
        list: () => [press("xCopy", t("Copy text"), true), press("xSave", t("Save file"))],
        print: () => [press("xPrint", t("Print"), true)],
      }[k] || (() => [press("xSave", t("Save file"), true)]);
      const buttons = go();
      for (const b of buttons) b.disabled = none;
      card.push(inRow(...buttons));
      if (none) card.push(el("p", "hint", t("There's nothing to export here.")));
      if (o.after) card.push(el("p", "hint", o.after));
      $("xCard").replaceChildren(...card);
    }
    function drawIn() {
      const k = pick.in, o = IN[k], card = [head(o.head || t("Import from {app}", { app: bdi(o.name) }))];
      for (const [name, steps, note] of o.steps) {
        const ol = el("ol", "xsteps");
        ol.append(...steps.map((s) => el("li", "", s)));
        if (name) card.push(el("h4", "", name));
        card.push(ol);
        if (note) card.push(el("p", "hint", note));
      }
      card.push(el("p", "hint", o.loses));
      if (k === "list") {
        const box = el("textarea");
        box.id = "xText";
        box.rows = 6;
        box.dir = "auto";
        card.push(labelled(t("Your list"), box), inRow(press("xSee", t("See the tasks"), true)));
      } else {
        const l = el("label", "act go file"), f = el("input");
        f.type = "file";
        f.id = "openCopy";
        l.append(el("span", "", t("Choose the file")), f);
        const r = inRow(l);
        if (o.site) {
          const a = el("a", "act", t("Open {app}", { app: bdi(o.siteName || o.name) }));
          Object.assign(a, { href: o.site, target: "_blank", rel: "noopener" });
          r.append(a);
        }
        card.push(r);
      }
      $("xCard").replaceChildren(...card);
    }
    const boardsHere = () => tasks.places().filter((b) => !b.group);

    // ---- Out ----
    const fileName = (end) => "task-center-" + new Date().toLocaleDateString("en-CA") + "." + end;
    const heads = { title: t("Title"), date: t("Date"), time: t("Time"), repeat: t("Repeats"), priority: t("Priority"), category: t("Category"), board: t("Board"), tags: t("Tags"), subtasks: t("Subtasks"), note: t("Note"), estimate: t("Time needed"), link: t("Link"), done: t("Done") };
    const saves = {
      calendar: (its) => download(fileName("ics"), "text/calendar", formats.write.calendar(its, { now: new Date(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone })),
      sheet: (its) => download(fileName("csv"), "text/csv", formats.write.sheet(its, heads)),
      todoist: (its) => download("todoist-" + fileName("csv"), "text/csv", formats.write.todoist(its)),
      list: (its) => download(fileName("md"), "text/markdown", formats.write.list(its, { md: true })),
    };
    // Without what opens the group boards, as a copy may be given to someone. Those boards' own tasks aren't in it.
    function saveFull() {
      const { groups, ...meta } = store.all().meta;
      download(fileName("json"), "application/json", JSON.stringify({ app: "Task Center", format: 1, saved: new Date().toISOString(), tasks: { ...store.all(), meta } }, null, 1));
    }
    // The page to print is put together only then, and styles.css prints nothing else.
    function printTasks() {
      const page = $("printed"), groups = new Map();
      for (const x of exporting()) groups.set(x.category || "", [...(groups.get(x.category || "") || []), x]);
      page.replaceChildren(el("h1", "", t("Tasks, {day}", { day: new Date().toLocaleDateString(tasks.locale, { day: "numeric", month: "long", year: "numeric" }) })));
      for (const [name, its] of [...groups].sort((a, b) => !!a[0] - !!b[0])) {
        const ul = el("ul");
        for (const x of its) {
          const li = el("li", x.done ? "did" : ""), words = el("span", "", x.title);
          words.dir = "auto";
          li.append(words, ...(x.due ? [el("small", "", whenText(x.due))] : []));
          if (x.subs) { const sub = el("ul"); sub.append(...x.subs.map((s) => el("li", s.done ? "did" : "", s.title))); li.append(sub); }
          ul.append(li);
        }
        const h = el("h2", "", name);
        h.dir = "auto";
        page.append(...(name ? [h] : []), ul);
      }
      window.print();
    }
    async function copyList() {
      try {
        await navigator.clipboard.writeText(formats.write.list(exporting(), { md: false }));
        say("copyMsg", t("Copied"));
      } catch (e) { say("copyMsg", t("Couldn't copy it. Save the file instead."), true); }
    }

    // ---- In: reading a file ----
    function whenText(due) {
      const [day, time] = due.split("T");
      return new Date(day + "T12:00").toLocaleDateString(tasks.locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) + (time ? " " + time : "");
    }
    const WHY = {
      unknown: () => t("The app can't read that file, so nothing was changed. Check the steps for the app it's from."),
      empty: () => t("There are no tasks in it, so nothing was changed."),
      old: () => t("That Excel file is the older kind (.xls) or has a password. Save it as .xlsx without a password, and try again."),
      big: () => t("That file is too big to be a task list, so nothing was changed."),
    };
    const refused = (e) => say("copyMsg", (WHY[e.message] || WHY.unknown)(), true);
    const isCopy = (got) => got && got.app === "Task Center" && got.tasks;
    const parsed = (text) => { try { return JSON.parse(text); } catch (e) { return null; } };

    async function openFile(file) {
      say("copyMsg", "");
      try {
        if (file.size > BIG) throw new Error("big");
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error("old");
        const zip = bytes[0] === 0x50 && bytes[1] === 0x4b, parts = zip ? await formats.unzip(bytes, { also: xlsx.wanted, most: MOST_XML }) : [];
        if (parts.some((f) => /^xl\//i.test(f.name))) return checkSheets(file.name, xlsx.read(Object.fromEntries(parts.map((f) => [f.name, formats.decode(f.bytes)]))));
        const texts = zip ? parts.map((f) => formats.decode(f.bytes)) : [formats.decode(bytes)];
        const copy = texts.length === 1 && parsed(texts[0]);
        if (isCopy(copy)) return checkCopy(copy);
        const rows = texts.length === 1 && formats.table(texts[0]);
        if (rows) return checkSheets(file.name, [{ name: file.name.replace(/\.[^.]*$/, ""), rows, numbers: rows.map((_, n) => n + 1), links: {}, notes: {}, colored: [] }]);
        checkTexts(texts, file.name);
      } catch (e) { refused(e); }
    }
    const freshKey = (k) => "b" + (Date.now() + k).toString(36);
    // A .zip can hold several lists. What isn't tasks in it is passed over, unless it's all there is.
    function checkTexts(texts, file = "") {
      const calendars = texts.filter(formats.ics.is), week = calendars.length ? timetable.read(calendars) : { classes: [] };
      if (week.classes.length) {
        schedule.open({ name: file || t("a calendar"), ...week });
        return showCard(() => schedule.draw($("xCheck")));
      }
      const all = { from: "", list: [], lost: {}, dayFirst: undefined };
      let why = new Error("empty");
      for (const text of texts) {
        let got;
        try { got = formats.read(text, { now: new Date() }); } catch (e) { why = e; continue; }
        if (texts.length > 1 && got.from === "list") continue; // a readme, or a Notion page beside its table
        all.from = all.from || got.from;
        if (got.dayFirst !== undefined) all.dayFirst = got.dayFirst;
        all.list.push(...got.tasks);
        for (const k of Object.keys(got.lost)) all.lost[k] = (all.lost[k] || 0) + got.lost[k];
      }
      if (!all.list.length) throw why;
      // Todoist names its file after the project. The others' names say nothing.
      const name = ((board || {}).name || (all.from === "todoist" && file.replace(/\.[^.]*$/, "")) || IN[all.from].name).trim().slice(0, 24).trim();
      const toDocs = (its, to) => {
        const key = to === "new" ? freshKey(0) : to, got = tasks.fromFiles(its.map((r) => r.x), key);
        return { ...got, boards: to === "new" && Object.values(got.items).some((i) => i.tab === key) ? [{ key, name, look: (board || {}).look }] : [] };
      };
      found = { rows: checkRows(all.list, all.from), from: all.from, lost: all.lost, dayFirst: all.dayFirst, newBoard: name, toDocs };
      drawCheck();
    }
    // Each task as a row to tick, saying why it starts unticked. Two tasks with one name and day are the same only if their notes are too.
    function checkRows(list, from) {
      const { squash } = formats, sameAs = (x) => squash(x.title) + "\n" + (x.due || ""), full = (x) => sameAs(x) + "\n" + squash(x.note);
      const mine = tasks.forFiles(), have = new Map(), ids = new Set(mine.map((x) => x.id)), today = new Date().toLocaleDateString("en-CA"), seen = new Set();
      for (const x of mine) have.set(sameAs(x), [...(have.get(sameAs(x)) || []), squash(x.note)]);
      return list.map((x) => {
        const twice = seen.has(full(x)), notes = have.get(sameAs(x)) || [];
        seen.add(full(x));
        const why = notes.some((n) => !n || !x.note || n === squash(x.note)) || (x.id && ids.has(x.id)) ? t("Already on your list") : twice ? t("In the file twice") : x.done ? t("Already done") : from === "calendar" && x.due && x.due.slice(0, 10) < today && !x.repeat ? t("Has passed") : "";
        const bits = [x.due ? whenText(x.due) : t("No date"), x.repeat ? tasks.repeats[x.repeat] : "", x.takes, x.category, ...(from === "sheet" ? x.tags || [] : []), x.subs ? tn(x.subs.length, "{n} subtask", "{n} subtasks") : ""];
        return { x, on: !why, justDone: why === t("Already done"), title: x.title, line: [why, ...bits].filter(Boolean).map(bdi).join(", "), note: from === "sheet" ? x.note : "" };
      });
    }
    function checkSheets(name, list) {
      sheets.open({ name, sheets: list });
      showCard(() => sheets.draw($("xCheck")));
    }
    // The tasks of all the sheets that are on, checked together, as one may repeat another.
    function readSheets() {
      const its = sheets.chosen(), rows = checkRows(its.flatMap((s) => s.tasks), "sheet"), lost = {}, groups = [];
      let n = 0;
      for (const s of its) {
        groups.push({ at: n, name: s.name });
        for (const r of rows.slice(n, n += s.tasks.length)) r.sheet = s;
        for (const k of Object.keys(s.lost)) lost[k] = (lost[k] || 0) + s.lost[k];
        if (s.blank) lost.blank = (lost.blank || 0) + s.blank;
        if (s.colored && s.colored < s.rows) lost.colors = (lost.colors || 0) + s.colored;
      }
      if (!rows.length) return refused(new Error("empty"));
      const toDocs = (some) => {
        const out = { items: {}, ticks: {} }, boards = [], typed = freshKey(0);
        for (const [k, s] of its.entries()) {
          const mine = some.filter((r) => r.sheet === s).map((r) => r.x);
          if (!mine.length) continue;
          const news = s.to === "new" || s.to === "typed", key = s.to === "typed" ? typed : news ? freshKey(k + 1) : s.to, got = tasks.fromFiles(mine, key, Object.keys(out.items).length);
          if (news && !boards.some((b) => b.key === key) && Object.values(got.items).some((i) => i.tab === key)) boards.push({ key, name: s.board, look: (board || {}).look });
          Object.assign(out.items, got.items);
          Object.assign(out.ticks, got.ticks);
        }
        return { ...out, boards };
      };
      found = { rows, groups: its.length > 1 ? groups : [], from: "sheet", app: sheets.name, lost, dayFirst: (its.find((s) => s.dayFirst !== undefined) || {}).dayFirst, toDocs, placed: true };
      drawCheck();
    }
    // The dates of the classes that are on, and what changed since they were last brought in. A task that was ticked, or
    // given another date here, is never touched.
    function readSchedule() {
      const all = store.all(), its = schedule.chosen(), now = new Date(), at = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 16), rows = [], groups = [], news = [], past = [];
      const mine = new Set(tasks.forFiles().map((x) => x.id)), klass = (type, course, due) => [type, course.toLowerCase(), due.slice(0, 10)].join("\n");
      const have = new Set(Object.values(all.items).filter((i) => tasks.study[i.type] && i.due).map((i) => klass(i.type, i.course || "", i.due)));
      const free = (id) => all.items[id] && !(all.ticks[id] || {}).done && all.items[id].due === all.items[id].heldAt;
      for (const c of its.classes) {
        const some = [];
        for (const d of c.held) {
          const old = all.items[d.id], x = { id: d.id, title: d.title, due: d.at, category: c.course, note: d.room, held: d.at, over: d.over, type: c.type };
          if (old) {
            if (free(d.id) && old.heldAt !== d.at) news.push({ x, on: true, change: "move", title: old.title, line: t("Moved to {w}, was {old}", { w: whenText(d.at), old: whenText(old.due) }) });
            continue;
          }
          const why = all.skipped[d.id] ? t("You removed it") : have.has(klass(c.type, c.course, d.at)) ? t("Already on your list") : d.over < at ? t("Has passed") : "";
          (why === t("Has passed") ? past : some).push({ x, on: !why, aside: why === t("Has passed"), title: d.title, line: [why, whenText(d.at), d.room].filter(Boolean).map(bdi).join(", ") });
        }
        for (const id of c.gone) if (free(id) && mine.has(id)) news.push({ x: { id }, on: true, change: "remove", title: all.items[id].title, line: t("Not in the calendar any more: {w}. Its task goes.", { w: whenText(all.items[id].due) }) });
        if (some.length) groups.push([c.course, some]);
      }
      if (past.length) groups.push([t("Already held"), past.sort((a, b) => b.x.due.localeCompare(a.x.due))]);
      if (its.others.length) groups.push([t("Other events"), checkRows(its.others, "calendar")]);
      if (news.length) groups.unshift([t("Changed since the last import"), news]);
      const starts = [];
      for (const [name, some] of groups) {
        if (!starts.some((s) => s.name === name)) starts.push({ at: rows.length, name });
        rows.push(...some);
      }
      if (!rows.length) return say("copyMsg", t("Everything in that calendar is already here."));
      const toDocs = (some) => {
        const key = its.to === "new" ? freshKey(0) : its.to, got = tasks.fromFiles(some.filter((r) => !r.change).map((r) => r.x), key), moved = {};
        for (const { x } of some.filter((r) => r.change === "move")) moved[x.id] = { due: x.due, heldAt: x.held, ...(all.items[x.id].opens ? { opens: x.over } : {}) };
        return { ...got, moved, removed: some.filter((r) => r.change === "remove").map((r) => r.x.id), boards: its.to === "new" && Object.values(got.items).some((i) => i.tab === key) ? [{ key, name: its.board, look: (board || {}).look || { courses: true } }] : [] };
      };
      found = { rows, groups: starts, from: "calendar", app: schedule.name, lost: its.lost, toDocs, placed: true, aside: "past" };
      drawCheck();
    }
    // A full copy adds what's missing in every collection, and what's here wins, so opening an old one never undoes newer work.
    function checkCopy(copy) {
      const from = tidy(copy.tasks), now = store.all();
      const rows = Object.keys(from.items).filter((id) => !now.items[id]).map((id) => {
        const a = tasks.about(id, from.items[id]), done = (from.ticks[id] || {}).done;
        return { id, on: true, title: a.title, line: [done ? t("Already done") : "", a.due ? whenText(a.due) : t("No date"), a.course].filter(Boolean).map(bdi).join(", ") };
      });
      const toDocs = (its) => {
        const yes = new Set(its.map((r) => r.id)), no = new Set(rows.filter((r) => !yes.has(r.id)).map((r) => r.id)), out = {};
        for (const c of Object.keys(from)) out[c] = Object.fromEntries(Object.entries(from[c]).filter(([id]) => !((c === "items" || c === "ticks") && no.has(id))));
        return out;
      };
      const others = Object.keys(from).filter((c) => c !== "items").some((c) => Object.keys(from[c]).some((id) => !(now[c] || {})[id]));
      if (!rows.length && !others) return say("copyMsg", t("Everything in that copy is already here."));
      found = { rows, from: "full", lost: {}, toDocs };
      drawCheck();
    }

    // ---- In: the check before anything is added ----
    const LOST = {
      reminders: (n) => tn(n, "{n} reminder", "{n} reminders"),
      repeats: (n) => tn(n, "how {n} task repeats", "how {n} tasks repeat"),
      comments: (n) => tn(n, "{n} comment", "{n} comments"),
      colors: (n) => tn(n, "the color of {n} row", "the colors of {n} rows"),
      files: (n) => tn(n, "files on {n} card", "files on {n} cards"),
      subdates: (n) => tn(n, "the date of {n} subtask", "the dates of {n} subtasks"),
    };
    const isAside = (r) => r.justDone || r.aside; // starts unticked, with a button that ticks all of its kind
    const on = () => found.rows.filter((r) => r.on);
    function drawCheck() {
      const f = found, card = $("xCheck"), app = f.app || FROM[f.from] || IN[f.from].name;
      const h = head(tn(f.rows.length, "{n} task in {app}", "{n} tasks in {app}", { app: bdi(app) }));
      const list = el("div", "xlist");
      const starts = new Map((f.groups || []).map((g) => [g.at, g.name]));
      list.append(...f.rows.flatMap((r, n) => {
        const l = el("label", "swl"), words = el("span"), b = el("b", "", bdi(r.title)), box = el("input", "xk");
        words.append(b, el("small", "", r.line), ...(r.note ? [el("small", "xnote", bdi(r.note.replace(/\s+/g, " ")))] : []));
        Object.assign(box, { type: "checkbox", checked: r.on });
        box.dataset.xr = n;
        l.append(words, box);
        return starts.has(n) ? [el("h4", "", bdi(starts.get(n))), l] : [l];
      }));
      const all = press("xAll", "", false), parts = [h];
      if (f.rows.length > 1) parts.push(inRow(all, ...(f.placed && f.rows.some(isAside) ? [press("xDone", "", false)] : [])));
      parts.push(list);
      if (f.from !== "full" && !f.placed) {
        const s = el("select");
        s.id = "xBoard";
        s.append(...boardsHere().map((b) => new Option(b.name, b.key)), new Option(t("New board: {b}", { b: bdi(f.newBoard) }), "new"));
        s.value = board ? "new" : tasks.home();
        parts.push(labelled(t("Add them to"), s));
        if (f.rows.some((r) => r.x.board)) parts.push(el("p", "hint", t("A task whose board has the same name here goes to that board.")));
      }
      if (f.dayFirst !== undefined) parts.push(el("p", "hint", f.dayFirst ? t("Dates like 1/2 are read as 1 February.") : t("Dates like 1/2 are read as 2 January.")));
      const lost = Object.keys(f.lost).filter((k) => LOST[k]).map((k) => LOST[k](f.lost[k]));
      if (lost.length) parts.push(el("p", "hint", t("Not brought over: {what}.", { what: i18n.join(lost) })));
      if (f.lost.blank) parts.push(el("p", "hint", tn(f.lost.blank, "{n} row has no title, so it's left out.", "{n} rows have no title, so they're left out.")));
      if (f.placed && f.rows.some((r) => r.x.done)) parts.push(el("p", "hint", t("A spreadsheet doesn't say when a task was done, so done tasks count as done today.")));
      if (f.lost.dates) parts.push(el("p", "hint", tn(f.lost.dates, "{n} date couldn't be read, so it's in the task's note.", "{n} dates couldn't be read, so they're in the tasks' notes.")));
      parts.push(inRow(press("xAdd", "", true), press("xCancel", t("Cancel"))));
      showCard(() => { card.replaceChildren(...parts); countOn(); });
    }
    // Shows a page in place of the tiles.
    function showCard(fill) {
      fill();
      $("xPick").hidden = $("xLast").hidden = true;
      $("xCheck").hidden = false;
      say("copyMsg", "");
      $("copyMsg").closest("section").scrollIntoView({ block: "start" });
      $("xCheck").querySelector("h3").focus({ preventScroll: true });
    }
    function countOn() {
      const n = on().length, none = !n && !(found.from === "full" && !found.rows.length);
      $("xAdd").textContent = on().some((r) => r.change) ? tn(n, "Make {n} change", "Make {n} changes") : n || none ? tn(n, "Add {n} task", "Add {n} tasks") : t("Bring back the settings");
      $("xAdd").disabled = none;
      const done = found.rows.filter(isAside);
      if ($("xDone") && found.aside) $("xDone").textContent = done.every((r) => r.on) ? tn(done.length, "Untick the {n} past class", "Untick the {n} past classes") : tn(done.length, "Tick the {n} past class too", "Tick the {n} past classes too");
      else if ($("xDone")) $("xDone").textContent = done.every((r) => r.on) ? tn(done.length, "Untick the {n} done task", "Untick the {n} done tasks") : tn(done.length, "Tick the {n} done task too", "Tick the {n} done tasks too");
      if ($("xAll")) $("xAll").textContent = n === found.rows.length ? t("Untick all") : t("Tick all");
    }
    function backToTiles() {
      found = null;
      sheets.close();
      schedule.close();
      $("xCheck").hidden = true;
      $("xCheck").replaceChildren();
      $("xPick").hidden = false;
      drawTiles();
      $("xCard").querySelector("h3").focus({ preventScroll: true });
    }

    // ---- In: adding, and taking it out again. One write each, however many tasks. ----
    function addFound() {
      const now = store.all(), { boards = [], moved = {}, removed = [], ...add } = found.toDocs(on(), $("xBoard") && $("xBoard").value), next = { ...now }, ids = boards.map((b) => ["board", b.key]);
      for (const c of Object.keys(add)) {
        next[c] = { ...add[c], ...(now[c] || {}) };
        for (const id of Object.keys(add[c])) if (!(now[c] || {})[id]) ids.push([c, id]);
      }
      // What the calendar changed keeps how it was, for Undo.
      for (const id of [...Object.keys(moved), ...removed]) ids.push(["was", id, now.items[id]]);
      for (const id of Object.keys(moved)) next.items[id] = { ...now.items[id], ...moved[id] };
      for (const id of removed) delete next.items[id];
      if (boards.length) next.meta = { ...next.meta, prefs: tasks.addBoards(next.meta.prefs, boards) };
      const n = ids.filter(([c]) => c === "items").length;
      sync.expect(removed.map((id) => "items/" + id));
      try { store.replace(next); } catch (e) { return say("copyMsg", t("There's no room for that on this device, so nothing was added."), true); }
      try { localStorage.setItem(LAST, JSON.stringify(ids)); } catch (e) { /* no room to remember it: it can't be taken out in one press */ }
      sync.now();
      board = null;
      backToTiles();
      const changed = Object.keys(moved).length, said = [n && tn(n, "Added {n} task.", "Added {n} tasks."), changed && tn(changed, "Moved {n} task.", "Moved {n} tasks."), removed.length && tn(removed.length, "Took off {n} task.", "Took off {n} tasks.")].filter(Boolean);
      say("copyMsg", said.length ? said.join(" ") : t("The settings are back."));
    }
    // What's still here of the last import.
    function lastOnes() {
      const now = store.all(), ids = parsed(localStorage.getItem(LAST));
      return Array.isArray(ids) ? ids.filter((x) => Array.isArray(x) && (x[0] === "was" ? x[2] : x[0] === "board" ? (((now.meta.prefs || {}).tabs || {})[x[1]] || {}).made : now[x[0]] && now[x[0]][x[1]])) : [];
    }
    function drawLast() {
      const ids = lastOnes(), n = ids.filter(([c]) => c === "items").length;
      $("xLast").hidden = way !== "in" || !(n || ids.some(([c]) => c === "was"));
      $("xUndo").textContent = !n ? t("Undo the last import") : tn(n, "Undo the last import ({n} task)", "Undo the last import ({n} tasks)");
    }
    function without(ids) {
      const now = store.all(), next = { ...now };
      for (const [c, id] of ids.filter((x) => !["board", "was"].includes(x[0]))) { next[c] = { ...next[c] }; delete next[c][id]; }
      // A class goes back to the date it had, and one that was taken off comes back. Anything else changed since stays.
      for (const [, id, doc] of ids.filter((x) => x[0] === "was")) {
        const { due, opens, heldAt } = doc;
        next.items = { ...next.items, [id]: next.items[id] ? { ...next.items[id], due, heldAt, ...(opens ? { opens } : {}) } : doc };
      }
      // A board made for them goes too, unless something else is on it by now.
      const empty = ids.filter(([c, key]) => c === "board" && !Object.values(next.items).some((i) => i.tab === key)).map(([, key]) => key);
      if (empty.length) next.meta = { ...next.meta, prefs: { ...next.meta.prefs, tabs: Object.fromEntries(Object.entries(next.meta.prefs.tabs).filter(([key]) => !empty.includes(key))) } };
      sync.expect(ids.filter(([c]) => !["board", "was"].includes(c)).map(([c, id]) => c + "/" + id));
      store.replace(next);
      sync.now();
      return now;
    }
    async function undoLast() {
      const ids = lastOnes(), n = ids.filter(([c]) => c === "items").length;
      const ok = !n || await sure({ title: tn(n, "This deletes {n} task", "This deletes {n} tasks"), text: t("They're the ones from the last import, with any changes you made to them since."), yes: tn(n, "Delete {n} task", "Delete {n} tasks"), no: t("Keep") });
      if (!ok) return;
      // A tick given since belongs to a task that goes, so it goes too.
      const its = new Set(ids.filter(([c]) => c === "items").map(([, id]) => id)), ticks = Object.keys(store.all().ticks).filter((id) => its.has(id)).map((id) => ["ticks", id]);
      const all = [...ids.filter(([c]) => c !== "ticks"), ...ticks, ...ids.filter(([c, id]) => c === "ticks" && !its.has(id))], was = without(all);
      drawLast();
      say("copyMsg", "");
      try { localStorage.removeItem(LAST); } catch (e) { /* it stays, and undoing it again changes nothing */ }
      drawLast();
      tasks.toast(n ? tn(n, "Removed {n} task", "Removed {n} tasks") : t("The last import is undone"), () => {
        const now = store.all(), next = { ...now };
        for (const [c, id] of all) if (c === "was") {
          next.items = { ...next.items };
          if (was.items[id]) next.items[id] = was.items[id];
          else {
            sync.expect(["items/" + id]);
            delete next.items[id];
          }
        } else if (c !== "board") next[c] = { [id]: was[c][id], ...next[c] };
        const back = all.filter(([c, key]) => c === "board" && !((now.meta.prefs || {}).tabs || {})[key]).map(([, key]) => [key, was.meta.prefs.tabs[key]]);
        if (back.length) next.meta = { ...next.meta, prefs: { ...next.meta.prefs, tabs: { ...(next.meta.prefs || {}).tabs, ...Object.fromEntries(back) } } };
        store.replace(next);
        sync.now();
        try { localStorage.setItem(LAST, JSON.stringify(ids)); } catch (e) { /* as when it was added */ }
        drawLast();
      });
    }

    // ---- Presses ----
    const tick = (rows, to) => { for (const r of rows) r.on = to; for (const b of $("xCheck").querySelectorAll("[data-xr]")) b.checked = found.rows[b.dataset.xr].on; countOn(); };
    const DOES = {
      saveCopy: saveFull, xSave: () => saves[pick.out](exporting()), xCopy: copyList, xPrint: printTasks,
      xSee: () => { say("copyMsg", ""); try { checkTexts([$("xText").value]); } catch (e) { refused(e); } },
      xRead: readSheets, xClasses: readSchedule, xAdd: addFound, xCancel: backToTiles, xUndo: undoLast,
      xAll: () => tick(found.rows, on().length !== found.rows.length),
      xDone: () => { const its = found.rows.filter(isAside); tick(its, !its.every((r) => r.on)); },
    };
    const part = $("xPick").closest("section");
    part.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.xw) return sheets.control($("xCheck"), b);
      if (b.dataset.xcl) return schedule.control($("xCheck"), b);
      if (b.dataset.way || b.dataset.xt) {
        if (b.dataset.way) { way = b.dataset.way; board = null; }
        else pick[way] = b.dataset.xt;
        say("copyMsg", "");
        drawTiles();
        if (b.dataset.way) return $("xWay").querySelector(`[data-way=${way}]`).focus();
        // On a phone the card is below the tiles.
        const h = $("xCard").querySelector("h3");
        h.focus({ preventScroll: true });
        $("xCard").scrollIntoView({ block: "nearest" });
      } else if (Object.hasOwn(DOES, b.id)) DOES[b.id]();
    });
    part.addEventListener("change", (e) => {
      if (sheets.control($("xCheck"), e.target) || schedule.control($("xCheck"), e.target)) return;
      if (e.target.id === "xWhich") { which = e.target.value; drawOut(); $("xWhich").focus(); }
      else if (e.target.id === "openCopy") {
        const file = e.target.files[0];
        e.target.value = "";
        if (file) openFile(file);
      } else if (e.target.dataset.xr) { found.rows[e.target.dataset.xr].on = e.target.checked; countOn(); }
    });
    // The counts follow the tasks, but a list being typed stays.
    const redrawn = () => { if (!$("xCheck").hidden) return; if (!found && way === "out") drawOut(); else if (!found) drawLast(); };
    for (const c of ["items", "ticks", "meta"]) store.collection(c).onSnapshot(redrawn);
    window.addEventListener("hashchange", () => {
      if (board && location.hash !== "#settings/copy") { board = null; backToTiles(); }
      redrawn();
    });
    // From the window that adds a board: Import, for the board typed there.
    tasks.onImportBoard((b) => {
      board = b;
      way = "in";
      say("copyMsg", "");
      location.hash = "#settings/copy";
      backToTiles();
      $("xAsk").focus({ preventScroll: true });
    });
    drawTiles();
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startTransfer = startTransfer;
})();
