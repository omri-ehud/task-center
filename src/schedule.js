// The page between opening a calendar with classes in it and seeing their tasks: the week as a timetable,
// where a press on a class shows what it is, which course it's of, and whether to take it.
// timetable.js finds the classes; transfer.js opens the file and shows the tasks afterwards.
(function () {
  const QUARTER = 15;

  function createSchedule({ i18n, tasks, boardsHere, forBoard, kit }) {
    const { t, tn } = i18n;
    const { formats, timetable } = window.TaskCenter;
    const { el, bdi } = window.TaskCenter.dom;
    const { press, inRow, labelled, head } = kit;
    const TYPES = { ...tasks.study, task: t("A task for each date"), repeat: t("One repeating task") };
    let week = null;

    const { dayText } = formats;
    const daysAfter = (day, n) => { const d = new Date(day + "T12:00"); d.setDate(d.getDate() + n); return dayText(d); };
    const weekEnd = (day) => daysAfter(day, 6 - new Date(day + "T12:00").getDay());
    const minutes = (time) => +time.slice(0, 2) * 60 + +time.slice(3);
    const hourText = (time) => new Date("2024-01-07T" + time).toLocaleTimeString(tasks.locale, { hour: "2-digit", minute: "2-digit" });
    const weekdayName = (n) => new Date(2024, 0, 7 + n).toLocaleDateString(tasks.locale, { weekday: "short" }); // 7 January 2024 is a Sunday

    // `file` is what timetable.read gives, with the file's name.
    function openWeek(file) {
      const others = formats.ics.tasks(file.others), here = boardsHere(), home = here.find((b) => b.key === tasks.home()), study = here.find((b) => tasks.coursesOn(b.key).study);
      const to = forBoard() ? "new" : (study || home || here[0] || { key: "new" }).key;
      week = { name: file.name, to, board: ((forBoard() || {}).name || t("Classes")).slice(0, 24), others: others.tasks, lost: others.lost, withOthers: false, open: 0, last: "" };
      week.classes = file.classes.map((c, off) => {
        // One event that repeats in a way the app knows can stay one repeating task.
        const [{ e }] = c.events, one = c.events.length === 1 && e.RRULE ? formats.ics.tasks([e]).tasks[0] : null;
        return { ...c, off, on: true, named: c.course, single: one && one.repeat ? one : null };
      });
      const today = dayText(new Date()), ends = week.classes.filter((c) => !c.endless).map((c) => c.ends).sort();
      // With no end in the file, the semester is taken to end with the other classes, or about three months from its start.
      const start = week.classes.filter((c) => c.endless).map((c) => timetable.dates(c, "").held[0]).filter(Boolean).map((d) => d.at.slice(0, 10)).sort()[0] || today;
      week.last = [ends.length ? weekEnd(ends.pop()) : "", daysAfter(start, 13 * 7)].find((d) => d > today) || daysAfter(today, 28);
      settle();
    }
    const hasStudy = () => (week.to === "new" ? !(forBoard() || {}).look || !!forBoard().look.courses : tasks.coursesOn(week.to).study);
    const courseNames = () => (week.to === "new" ? [] : tasks.coursesOn(week.to).names);
    // The board's own name for a course, also when the file adds words to it. The longest wins, so "Physics 1" isn't "Physics".
    const courseHere = (named) => {
      const { squash } = formats, low = " " + squash(named) + " ";
      return courseNames().filter((n) => n.trim() && low.includes(" " + squash(n) + " ")).sort((a, b) => b.length - a.length)[0];
    };
    // What each class is on the board that's chosen: a course already there keeps its spelling.
    function settle() {
      for (const c of week.classes) {
        if (!c.picked) c.is = hasStudy() ? c.type || "lecture" : "task";
        if (!c.renamed) c.course = courseHere(c.named) || c.named;
      }
      countDates();
    }
    function countDates() {
      for (const c of week.classes) c.got = timetable.dates(c, c.endless ? week.last : c.ends);
    }
    const taken = () => week.classes.filter((c) => c.on);
    const many = () => taken().reduce((n, c) => n + (c.is === "repeat" ? 1 : c.got.held.length), 0) + (week.withOthers ? week.others.length : 0);
    const heldWhen = (c) => t("{days} {time}", { days: c.days.map(weekdayName).join(", "), time: hourText(c.time) });
    const classLine = (c) => [heldWhen(c), tn(c.got.held.length, "{n} class", "{n} classes"), c.every === 2 ? t("every 2 weeks") : c.every > 2 ? t("every {n} weeks", { n: c.every }) : ""].filter(Boolean).join(", ");

    // Classes held at once stand side by side.
    function lanes(its) {
      const out = [];
      let group = [], until = -1;
      const endGroup = () => { const n = Math.max(0, ...group.map((x) => x.lane + 1)); for (const x of group) x.of = n; group = []; };
      for (const x of its.sort((a, b) => a.from - b.from || a.to - b.to)) {
        if (x.from >= until) endGroup();
        const busy = group.filter((g) => g.to > x.from).map((g) => g.lane);
        x.lane = 0;
        while (busy.includes(x.lane)) x.lane++;
        until = Math.max(group.length ? until : -1, x.to);
        group.push(x);
        out.push(x);
      }
      endGroup();
      return out;
    }
    function drawGrid() {
      const its = week.classes.flatMap((c) => c.days.map((day) => {
        const from = Math.floor(minutes(c.time) / QUARTER), size = Math.max(3, Math.ceil((c.long || 60) / QUARTER));
        return { c, day, from, to: Math.min(from + size, (24 * 60) / QUARTER) };
      }));
      const used = its.map((x) => x.day), days = [0, 1, 2, 3, 4, 5, 6].filter((d) => used.includes(d) || (d > 0 && d < 5));
      const first = Math.floor(Math.min(...its.map((x) => x.from)) / 4), last = Math.ceil(Math.max(...its.map((x) => x.to)) / 4);
      const grid = el("div", "wkgrid");
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-label", t("Your week"));
      grid.style.setProperty("--days", days.length);
      grid.style.setProperty("--quarters", (last - first) * 4);
      days.forEach((d, n) => {
        const h = el("span", "wkday", weekdayName(d));
        h.style.gridColumn = n + 2;
        grid.append(h);
      });
      for (let h = first; h < last; h++) {
        const line = el("span", "wkhour", i18n.number(h));
        line.style.gridRow = (h - first) * 4 + 2 + " / span 4";
        grid.append(line);
      }
      for (const d of days) for (const x of lanes(its.filter((i) => i.day === d))) {
        const { c } = x, b = el("button", "wkc" + (c.on ? "" : " off") + (c.off === week.open ? " sel" : ""));
        b.type = "button";
        b.dataset.xcl = c.off;
        b.setAttribute("aria-pressed", c.off === week.open);
        const kind = c.on ? (tasks.study[c.is] ? TYPES[c.is] : t("Task")) : t("Left out");
        b.setAttribute("aria-label", [c.course, kind, classLine(c)].join(", "));
        const name = el("b", "", c.course);
        name.dir = "auto";
        b.append(name, el("small", "", kind));
        b.style.gridColumn = days.indexOf(d) + 2;
        b.style.gridRow = x.from - first * 4 + 2 + " / span " + (x.to - x.from);
        if (x.of > 1) { b.style.width = 100 / x.of + "%"; b.style.marginInlineStart = (100 / x.of) * x.lane + "%"; }
        grid.append(b);
      }
      return grid;
    }
    function classSwitch(title, line, on, key) {
      const l = el("label", "swl"), words = el("span"), sw = el("input", "sw");
      words.append(el("b", "", title), el("small", "", line));
      Object.assign(sw, { type: "checkbox", checked: on });
      sw.dataset[key] = "";
      l.append(words, sw);
      return l;
    }
    function drawClass(c) {
      const box = el("div", "xsheet"), two = el("div", "xtwo");
      box.id = "xClass";
      box.append(classSwitch(bdi(c.title), classLine(c), c.on, "xcon"));
      if (!c.on) return box;
      const kind = el("select"), course = el("input", "xin");
      const fits = Object.keys(TYPES).filter((k) => (tasks.study[k] ? hasStudy() : k !== "repeat" || c.single));
      kind.append(...fits.map((k) => new Option(TYPES[k], k)));
      kind.value = c.is;
      kind.dataset.xcis = "";
      const list = el("datalist");
      list.id = "xCourses";
      list.append(...[...new Set([...courseNames(), ...week.classes.map((x) => x.course)])].map((n) => new Option(n, n)));
      Object.assign(course, { value: c.course, maxLength: 60, dir: "auto", autocomplete: "off" });
      course.setAttribute("list", "xCourses");
      course.dataset.xcname = "";
      two.append(labelled(t("Kind of class"), kind), labelled(hasStudy() ? t("Course") : t("Category"), course));
      box.append(two, list);
      if (week.classes.some((x) => x !== c && x.named === c.named)) box.append(el("p", "hint", t("A new name goes to its other classes too.")));
      return box;
    }
    function drawWeek(card) {
      const to = el("select"), endless = taken().some((c) => c.endless && c.is !== "repeat"), n = many(), parts = [];
      to.append(...boardsHere().map((b) => new Option(b.name, b.key)), new Option(t("New board: {b}", { b: bdi(week.board) }), "new"));
      to.value = week.to;
      to.dataset.xcto = "";
      parts.push(head(tn(week.classes.length, "{n} class in {file}", "{n} classes in {file}", { file: bdi(week.name) })), el("p", "hint", t("This is your week in the file. Press a class to change it or leave it out.")), labelled(t("Add them to"), to));
      if (endless) {
        const last = el("input", "xin");
        Object.assign(last, { type: "date", value: week.last, min: dayText(new Date()), max: daysAfter(dayText(new Date()), 366) });
        last.dataset.xclast = "";
        parts.push(labelled(t("Last day of the semester"), last), el("p", "hint", t("Some classes have no end in the calendar, so they stop on this day.")));
      }
      parts.push(drawGrid(), drawClass(week.classes[week.open]));
      if (week.others.length) {
        const box = el("div", "xsheet");
        box.append(classSwitch(t("Other events"), tn(week.others.length, "{n} event that isn't a class", "{n} events that aren't classes"), week.withOthers, "xcother"));
        parts.push(box);
      }
      const off = taken().reduce((k, c) => k + c.got.off, 0), moved = taken().reduce((k, c) => k + c.got.held.filter((d) => d.moved).length, 0);
      if (off) parts.push(el("p", "hint", tn(off, "{n} cancelled class is left out.", "{n} cancelled classes are left out.")));
      if (moved) parts.push(el("p", "hint", tn(moved, "{n} moved class is on its new date.", "{n} moved classes are on their new dates.")));
      if (taken().some((c) => tasks.study[c.is])) parts.push(el("p", "hint", t("A lecture or recitation joins your tasks once it's over. Until then it waits under \"Coming classes\".")));
      const go = press("xClasses", tn(n, "See the {n} task", "See the {n} tasks"), true);
      go.disabled = !n;
      parts.push(inRow(go, press("xCancel", t("Cancel"))));
      card.replaceChildren(...parts);
    }
    // A change in the page, or a press on a class. True when it was one of this page's controls.
    function changeWeek(card, f) {
      const d = f.dataset, c = week && week.classes[week.open];
      const DO = {
        xcl: () => { week.open = +d.xcl; },
        xcto: () => { week.to = f.value; settle(); },
        xclast: () => { if (f.value) { week.last = f.value; countDates(); } },
        xcon: () => { c.on = f.checked; },
        xcis: () => { c.is = f.value; c.picked = true; },
        xcname: () => { const name = f.value.replace(/\s+/g, " ").trim() || c.named; for (const x of week.classes) if (x.named === c.named) { x.course = name; x.renamed = true; } },
        xcother: () => { week.withOthers = f.checked; },
      };
      const key = week && Object.keys(DO).find((k) => d[k] != null);
      if (!key) return false;
      DO[key]();
      drawWeek(card);
      const again = card.querySelector(`[data-${key}${key === "xcl" ? `="${d.xcl}"` : ""}]`);
      if (again) again.focus({ preventScroll: true });
      if (key === "xcl") card.querySelector("#xClass").scrollIntoView({ block: "nearest" });
      return true;
    }
    // The classes that are on, with their dates, and the events that go with them as ordinary tasks.
    function takenClasses() {
      const its = taken();
      return {
        to: week.to, board: week.board, lost: week.withOthers ? week.lost : {}, classes: its.filter((c) => c.is !== "repeat").map((c) => ({ type: c.is, course: c.course, ...c.got })),
        others: [...its.filter((c) => c.is === "repeat").map((c) => ({ ...c.single, category: c.course })), ...(week.withOthers ? week.others : [])],
      };
    }
    return { open: openWeek, draw: drawWeek, control: changeWeek, chosen: takenClasses, close: () => { week = null; }, get name() { return week.name; } };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createSchedule = createSchedule;
})();
