// Tasks as other apps' files, both ways, on window.TaskCenter.formats (and
// module.exports in Node). It only turns text into tasks and back; what's
// shown, asked and kept is up to the page.
//
// A task here is { id, title, due, repeat, prio, category, board, tags, note,
// url, subs: [{ title, done }], done }. All but title can be missing. `due`
// is "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM", the reader's own clock.
//
//   write.calendar(tasks, { now, zone })   .ics, one event for each task with a date
//   write.sheet(tasks, heads)              .csv for a spreadsheet; heads names COLUMNS
//   write.todoist(tasks)                   .csv for Todoist's own import
//   write.list(tasks, { md })              a checklist, Markdown or plain
//   decode(bytes)                          a file's text, whichever way it was saved
//   unzip(bytes)                           a promise of [{ name, bytes }], what's in a .zip (Google and Notion export those)
//   read(text, { now })                    { from, tasks, lost, dayFirst }, or throws Error("unknown" | "empty")
//
// A file is someone else's words: a link that isn't https goes to the note,
// and what a task can't hold is counted in `lost`, never dropped in silence.
(function () {
  const { quickAdd, repeat: { RULE, ruleOf } } = typeof module !== "undefined" && module.exports ? { quickAdd: require("./quickadd.js"), repeat: require("./repeat.js") } : window.TaskCenter;
  const { two } = quickAdd;
  const dayText = (d) => d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  const localOf = (d) => dayText(d) + "T" + two(d.getHours()) + ":" + two(d.getMinutes());
  const squash = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim(); // to tell whether two names are one
  const validDay = (y, m, d) => {
    const at = new Date(y, m - 1, d);
    return at.getMonth() === m - 1 && at.getDate() === d && y > 1900 && y < 3000 ? dayText(at) : "";
  };
  const later = (day, n) => {
    const [y, m, d] = day.split("-").map(Number);
    return dayText(new Date(y, m - 1, d + n));
  };

  // ---- Repeats, as calendars write them ----
  const DAYNAME = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  // The app's own repeat for a rule, or "" for one it doesn't have (every 3 days, Mondays and Thursdays, ten times).
  function repeatOf(rule, due) {
    const p = Object.fromEntries(rule.replace(/^RRULE:/i, "").toUpperCase().split(";").map((x) => x.split("=")));
    const every = +(p.INTERVAL || 1), [y, m, d] = due.split("T")[0].split("-").map(Number);
    if (p.COUNT || p.UNTIL || p.BYMONTH > "" && +p.BYMONTH !== m) return "";
    if (p.FREQ === "WEEKLY" && p.BYDAY && p.BYDAY !== DAYNAME[new Date(y, m - 1, d).getDay()]) return "";
    if (p.FREQ !== "WEEKLY" && p.BYDAY) return "";
    if (p.BYMONTHDAY && p.BYMONTHDAY.split(",").pop() !== String(d) && !(p.FREQ === "MONTHLY" && p.BYMONTHDAY === "-1" && d === new Date(y, m, 0).getDate())) return "";
    if (p.FREQ === "WEEKLY" && every === 2) return "2weeks";
    return every === 1 ? { DAILY: "daily", WEEKLY: "weekly", MONTHLY: "monthly", YEARLY: "yearly" }[p.FREQ] || "" : "";
  }

  // ---- Calendar files ----
  const icsText = (s) => String(s).replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[;,]/g, "\\$&");
  const icsBack = (s) => s.replace(/\\([nN\\;,])/g, (_, c) => (/n/i.test(c) ? "\n" : c));
  // A line holds 75 bytes at most, and a Hebrew letter is two, so it's cut between letters.
  function fold(line) {
    let out = "", used = 0;
    for (const ch of line) {
      const c = ch.codePointAt(0), size = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
      if (used + size > 74) { out += "\r\n "; used = 1; }
      out += ch;
      used += size;
    }
    return out;
  }
  const HALF_HOUR = 18e5;
  function calendar(tasks, { now, zone }) {
    const utc = (d) => d.toISOString().replace(/[-:]|\.\d+/g, ""), wall = (d) => (localOf(d) + ":00").replace(/[-:]/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Task Center//EN", "CALSCALE:GREGORIAN"];
    tasks.filter((t) => t.due).forEach((t, n) => {
      const [day, time] = t.due.split("T"), at = new Date(day + "T" + (time || "00:00"));
      const prop = (k, v) => { if (v) lines.push(k + ":" + icsText(v)); };
      lines.push("BEGIN:VEVENT", "UID:" + icsText(t.id || "task-" + n) + "@task-center", "DTSTAMP:" + utc(now));
      if (!time) lines.push("DTSTART;VALUE=DATE:" + day.replace(/-/g, ""), "DTEND;VALUE=DATE:" + later(day, 1).replace(/-/g, ""), "TRANSP:TRANSPARENT");
      else for (const [k, d] of [["DTSTART", at], ["DTEND", new Date(+at + HALF_HOUR)]]) lines.push(t.repeat && zone ? `${k};TZID=${zone}:${wall(d)}` : `${k}:${utc(d)}`); // a repeat keeps its hour when the clocks change
      if (t.repeat) lines.push("RRULE:" + ruleOf(t));
      prop("SUMMARY", t.title);
      prop("DESCRIPTION", [t.category, t.note, ...(t.subs || []).map((s) => "- " + s.title), t.url, t.id && "task-center taskcenter:" + t.id].filter(Boolean).join("\n"));
      if (/^https:\/\/\S+$/.test(t.url || "")) lines.push("URL:" + t.url);
      lines.push("END:VEVENT");
    });
    return lines.concat("END:VCALENDAR", "").map(fold).join("\r\n");
  }

  // The moment a clock in `zone` shows this time, or null when the zone isn't a known name.
  function inZone(y, m, d, h, mi, zone) {
    try {
      const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
      const want = Date.UTC(y, m - 1, d, h, mi);
      let at = want;
      for (let n = 0; n < 2; n++) {
        const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, +x.value]));
        at += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
      }
      return new Date(at);
    } catch (e) { return null; }
  }
  function icsWhen({ value, args }) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z?))?$/.exec(value.trim());
    if (!m) return "";
    const [y, mo, d, h, mi] = m.slice(1, 6).map(Number), day = validDay(y, mo, d);
    if (!day || !m[4]) return day;
    const at = m[6] ? new Date(Date.UTC(y, mo - 1, d, h, mi)) : args.TZID ? inZone(y, mo, d, h, mi, args.TZID.replace(/^"|"$/g, "")) : null;
    return at ? localOf(at) : day + "T" + m[4] + ":" + m[5]; // a clock with no known zone is taken as it reads
  }
  // Each event of a calendar file as { PROPERTY: { value, args } }. EXDATE and RDATE can come more than once, so they're lists.
  function icsEvents(text, lost = () => {}) {
    const events = [];
    let now = null, inside = 0;
    for (const line of text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n")) {
      const m = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^;:"]*))*):(.*)$/.exec(line);
      if (!m) continue;
      const key = m[1].toUpperCase(), value = m[3];
      if (key === "BEGIN" && /^(VEVENT|VTODO)$/i.test(value) && !now) now = {};
      else if (key === "BEGIN" && now) { inside++; if (/^VALARM$/i.test(value)) lost("reminders"); }
      else if (key === "END" && inside) inside--;
      else if (key === "END" && now) {
        events.push(now);
        now = null;
      } else if (now && !inside) {
        const one = { value, args: Object.fromEntries(m[2].split(";").slice(1).map((a) => [a.slice(0, a.indexOf("=")).toUpperCase(), a.slice(a.indexOf("=") + 1)])) };
        if (/^(EX|R)DATE$/.test(key)) now[key] = [...(now[key] || []), one];
        else if (!now[key]) now[key] = one;
      }
    }
    return events;
  }
  const icsValue = (e, k) => (e[k] ? icsBack(e[k].value).trim() : "");
  const MARK = /\n?task-center taskcenter:(\S+)$/; // on an event made from a task here
  const icsId = (e) => (MARK.exec(icsValue(e, "DESCRIPTION")) || [])[1] || icsValue(e, "UID").replace(/@task-center$/, "");
  // One task for each event. A repeat's moved and cancelled dates have no place in a repeating task.
  const eventTasks = (events, lost) => events.filter((e) => !/^CANCELLED$/i.test(icsValue(e, "STATUS")) && !e["RECURRENCE-ID"] && icsValue(e, "SUMMARY")).map((e) => {
    const v = (k) => icsValue(e, k), due = icsWhen(e.DUE || e.DTSTART || { value: "" }), rule = v("RRULE"), repeat = rule && due ? repeatOf(rule, due) : "";
    if (rule && !repeat) lost("repeats");
    return {
      id: icsId(e), title: v("SUMMARY"), due, repeat, note: [v("LOCATION"), v("DESCRIPTION").replace(MARK, "")].filter(Boolean).join("\n"),
      url: v("URL"), category: v("CATEGORIES"), prio: +v("PRIORITY") ? Math.ceil(+v("PRIORITY") / 2) : 0, done: /^COMPLETED$/i.test(v("STATUS")),
    };
  });

  // ---- Spreadsheets ----
  // What a spreadsheet would run as a formula gets a ' in front, and loses it on the way back.
  const RISKY = /^'*[=+\-@\t\r\n＝＋－＠]/;
  const cell = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const safeCell = (v) => cell(RISKY.test(v) ? "'" + v : v);
  const csv = (rows, how) => rows.map((r) => r.map(how).join(",")).join("\r\n") + "\r\n";
  const BOM = "\uFEFF"; // without it Excel shows Hebrew as gibberish
  const COLUMNS = ["title", "date", "time", "repeat", "priority", "category", "board", "tags", "subtasks", "note", "estimate", "link", "done"];
  const sheet = (tasks, heads) => BOM + csv([COLUMNS.map((c) => (heads && heads[c]) || c), ...tasks.map((t) => {
    const [date, time] = (t.due || "").split("T");
    return [t.title, date, time, t.repeat, t.prio || "", t.category, t.board, (t.tags || []).join(", "), (t.subs || []).map((s) => (s.done ? "[x] " : "[ ] ") + s.title).join("\n"), t.note, t.takes, t.url, t.done ? "x" : ""];
  })], safeCell);

  function table(text) {
    const head = text.slice(0, text.search(/[\r\n]|$/)), sep = [",", ";", "\t"].map((s) => [head.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
    const rows = [];
    let row = [], at = "", quoted = false;
    const endCell = () => { row.push(at); at = ""; };
    for (let n = 0; n < text.length; n++) {
      const c = text[n];
      if (quoted) {
        if (c !== '"') at += c;
        else if (text[n + 1] === '"') { at += '"'; n++; }
        else quoted = false;
      } else if (c === '"' && !at.trim()) { quoted = true; at = ""; }
      else if (c === sep) endCell();
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[n + 1] === "\n") n++;
        endCell();
        rows.push(row);
        row = [];
      } else at += c;
    }
    if (at || row.length) { endCell(); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim()));
  }
  // What each column may be called, by other apps and in Hebrew.
  const NAMES = {
    title: "title|task|task name|name|subject|summary|content|to do|todo|item|כותרת|משימה|שם|שם המשימה|נושא",
    date: "date|due|due date|due_date|deadline|start date|תאריך|תאריך יעד|מועד|דדליין",
    time: "time|due time|start time|שעה",
    repeat: "repeat|repeats|recurrence|חזרה|חוזרת",
    priority: "priority|עדיפות",
    category: "category|course|list|list name|project|section|קטגוריה|קורס|רשימה|פרויקט",
    board: "board|לוח",
    tags: "tags|tag|labels|label|תגיות|תגית|תוויות",
    subtasks: "subtasks|checklist|תתי משימות|תת-משימות",
    note: "note|notes|description|details|comments|הערה|הערות|תיאור|פרטים",
    link: "link|url|קישור",
    estimate: "estimate|estimated|estimation|est|est.|estimated time|time estimate|time needed|duration|effort|הערכה|הערכת זמן|זמן משוער|זמן נדרש|משך",
    done: "done|done?|completed|complete|status|✔|✓|☑|✅|בוצע|בוצעה|הושלם|סטטוס",
  };
  const FIELD = Object.fromEntries(Object.entries(NAMES).flatMap(([k, names]) => names.split("|").map((n) => [n, k])));
  const plainName = (s) => s.replace(/[\u200e\u200f\ufeff\ufe0f*]/g, "").trim().toLowerCase();
  const DONE = /^(x|v|✓|✔|yes|true|1|done|completed?|כן|בוצעה?|הושלמה?)$/i;
  const SLASH = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/;
  // A date as a cell has it. `dayFirst` reads 1/2 as 1 February.
  function cellDate(s, dayFirst, now) {
    const text = s.trim();
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text);
    if (m) return validDay(+m[1], +m[2], +m[3]);
    m = SLASH.exec(text);
    if (m) return validDay(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[dayFirst ? 2 : 1], +m[dayFirst ? 1 : 2]);
    return quickAdd.parse("x " + text, now).date;
  }
  const cellTime = (s) => {
    const m = /(?:^|[T\s])(\d{1,2}):(\d\d)(?::\d\d(?:\.\d+)?)?\s*([ap]m)?/i.exec(s);
    if (!m) return "";
    const h = m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1];
    return h < 24 && +m[2] < 60 ? two(h) + ":" + m[2] : "";
  };
  const stepsOf = (text) => text.split(/\r\n?|\n/).map((l) => /^\s*(?:[-*]\s+)?(?:\[([ xX])\]|([☐☑✓▫▪]))?\s*(.*)$/.exec(l)).filter((m) => m[3].trim()).map((m) => ({ title: m[3].trim(), done: /x/i.test(m[1] || "") || /[☑✓▪]/.test(m[2] || "") }));
  const EVERY = { "every day": "daily", "every week": "weekly", "every 2 weeks": "2weeks", "every month": "monthly", "every year": "yearly", "כל יום": "daily", "כל שבוע": "weekly", "כל שבועיים": "2weeks", "כל חודש": "monthly", "כל שנה": "yearly" };
  const LEVEL = { high: 1, urgent: 1, medium: 2, normal: 2, low: 3, "גבוהה": 1, "דחוף": 1, "בינונית": 2, "רגילה": 2, "נמוכה": 3 };
  const prioOf = (s) => LEVEL[s.toLowerCase()] || +(/[1-5]/.exec(s) || [0])[0];
  // Which row has the headings, and what each column is: a name from NAMES, "extra" (kept in the note) or "" (nothing in it).
  // `sure` is false when no heading was known, and the column with the longest run of different words is taken for the title.
  // `at` is the headings' row when the person chose it.
  function guess(rows, at) {
    const known = (r) => r.map((h) => FIELD[plainName(h)] || ""), score = (r) => (known(r).includes("title") ? new Set(known(r).filter(Boolean)).size : 0);
    let head = 0;
    rows.slice(0, 20).forEach((r, n) => { if (score(r) > score(rows[head])) head = n; });
    if (at != null) head = at;
    const sure = score(rows[head]) > 0;
    if (!sure && at == null) head = Math.max(0, rows.slice(0, 20).findIndex((r) => r.filter((x) => x.trim()).length > 1));
    const body = rows.slice(head + 1), used = new Set(), map = [];
    for (let c = 0; c < Math.max(...rows.map((r) => r.length)); c++) {
      const field = known(rows[head])[c] || "", some = body.some((r) => (r[c] || "").trim());
      map.push(field && !used.has(field) ? field : some ? "extra" : "");
      used.add(field);
    }
    if (!sure) {
      const kinds = map.map((m, c) => (m === "extra" ? new Set(body.map((r) => (r[c] || "").trim()).filter((x) => /\p{L}/u.test(x) && !DONE.test(x) && !/^false$/i.test(x))).size : 0));
      if (Math.max(...kinds) > 0) map[kinds.indexOf(Math.max(...kinds))] = "title";
    }
    return { head, map, sure };
  }
  // `how` is what guess gives, or what the person changed it to. `more(row, column)` gives a cell's link and comment, which only Excel files have.
  function readTable(rows, how, lost, now, more = () => ({})) {
    const heads = how.map, col = (k) => heads.indexOf(k), body = rows.slice(how.head + 1);
    if (col("title") < 0) throw new Error("unknown");
    // Excel writes dates back the way its country does, so the whole column decides which number is the day.
    const slashes = body.map((r) => SLASH.exec((r[col("date")] || "").trim())).filter(Boolean);
    const dayFirst = slashes.some((m) => +m[1] > 12) || !slashes.some((m) => +m[2] > 12);
    const unquoted = (x) => { const s = (x || "").trim(); return /^'+[=+\-@\t\r\n＝＋－＠]/.test(s) ? s.slice(1) : s; };
    const tasks = body.map((r, n) => {
      const v = (k) => unquoted(col(k) < 0 ? "" : r[col(k)]);
      const day = v("date") && cellDate(v("date"), dayFirst, now), time = cellTime(v("time")) || cellTime(v("date")), repeat = EVERY[v("repeat").toLowerCase()] || (RULE[v("repeat")] ? v("repeat") : "");
      if (v("repeat") && !(repeat && day)) lost("repeats");
      const unread = v("date") && !day ? v("date") : "", named = (c) => (rows[how.head][c] || "").trim();
      if (unread) lost("dates");
      const beside = heads.map((k, c) => ({ ...more(how.head + 1 + n, c), c })), links = beside.map((x) => x.link).filter(Boolean);
      const extras = heads.map((k, c) => (k === "extra" && unquoted(r[c]) ? (named(c) ? named(c) + ": " : "") + unquoted(r[c]) : "")), url = v("link") || links.shift();
      return {
        title: v("title"), due: day ? day + (time ? "T" + time : "") : "", repeat, prio: prioOf(v("priority")), category: v("category"), board: v("board"), takes: v("estimate"),
        tags: v("tags").split(/[,;\n]/), subs: stepsOf(v("subtasks")), note: [v("note"), unread, ...extras, ...beside.map((x) => x.note), ...links].filter(Boolean).join("\n"), url, done: DONE.test(v("done")),
      };
    });
    return { tasks, dayFirst: slashes.length ? dayFirst : undefined };
  }
  // A sheet whose rows are nearly all on another one, such as a filtered view of it, would add every task twice.
  function repeats(rows, others) {
    const flat = (r) => r.map((x) => x.trim()).filter(Boolean).join("\n"), there = new Set(others.map(flat)), its = rows.map(flat).filter((x) => x.includes("\n"));
    return its.length > 0 && its.filter((x) => there.has(x)).length >= its.length * 0.9;
  }

  // ---- Todoist ----
  const SAY = { daily: "every day", weekly: "every week", "2weeks": "every 2 weeks", monthly: "every month", yearly: "every year" };
  const LABEL = /(^|\s)@([^\s@]+)/g;
  function todoist(tasks) {
    const HEAD = ["TYPE", "CONTENT", "DESCRIPTION", "PRIORITY", "INDENT", "AUTHOR", "RESPONSIBLE", "DATE", "DATE_LANG", "TIMEZONE"], rows = [];
    const addRow = (type, text, note = "", prio = "", indent = "", date = "") => rows.push([type, text, note, prio, indent, "", "", date, date && "en", ""]);
    const groups = new Map();
    for (const t of tasks.filter((x) => !x.done)) groups.set(t.category || "", [...(groups.get(t.category || "") || []), t]);
    for (const name of [...groups.keys()].sort((a, b) => !!a - !!b)) { // those with no section have to come first
      if (name) addRow("section", name);
      for (const t of groups.get(name)) {
        const when = (t.due || "").replace("T", " "), labels = (t.tags || []).map((x) => " @" + x.replace(/\s+/g, "_")).join("");
        addRow("task", t.title + labels, [t.note, t.url].filter(Boolean).join("\n"), Math.min(t.prio || 4, 4), 1, t.repeat && when ? SAY[t.repeat] + (t.due.includes("T") ? " at " + t.due.slice(11) : "") + " starting " + t.due.slice(0, 10) : when);
        for (const s of (t.subs || []).filter((x) => !x.done)) addRow("task", s.title, "", 4, 2);
      }
    }
    return BOM + csv([HEAD, ...rows], cell);
  }
  function readTodoist(rows, lost, now) {
    const heads = rows[0].map((h) => plainName(h)), tasks = [], above = [];
    let section = "";
    for (const r of rows.slice(1)) {
      const v = (k) => (r[heads.indexOf(k)] || "").trim(), type = v("type").toLowerCase();
      if (type === "section") section = v("content");
      else if (type === "note") lost("comments");
      if (type !== "task" || !v("content")) continue;
      const depth = Math.max(1, +v("indent") || 1);
      const title = v("content").replace(LABEL, "").replace(/^\* /, "").trim(), tags = [...v("content").matchAll(LABEL)].map((m) => m[2].replace(/_/g, " "));
      if (depth > 1 && above[0]) { // the app has one level of subtasks
        above[0].subs.push({ title: title || v("content"), done: false });
        if (v("date")) lost("subdates");
        continue;
      }
      let said = v("date"), due = "", repeat = "";
      const m = /^every!?\s+(day|week|month|year|2 weeks|other week|(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:sun|mon|tue|wed|thu|fri|sat))\b\s*(.*)$/i.exec(said);
      if (m) {
        const what = m[1].toLowerCase(), names = { day: "daily", week: "weekly", month: "monthly", year: "yearly", "2 weeks": "2weeks", "other week": "2weeks" };
        repeat = names[what] || "weekly";
        const from = /\bstarting\s+(.*)$/i.exec(m[2]), day = (from && cellDate(from[1], true, now)) || (names[what] ? dayText(now) : cellDate(what, true, now)), time = cellTime(m[2]) || (quickAdd.parse("x " + m[2], now).time);
        due = day + (time ? "T" + time : "");
      } else if (said && !/^(every|כל)\b/i.test(said)) {
        const day = cellDate(said, true, now), time = cellTime(said) || quickAdd.parse("x " + said, now).time;
        due = day ? day + (time ? "T" + time : "") : "";
      }
      if (said && !due) lost("dates");
      const prio = +v("priority");
      const t = { title: title || v("content"), due, repeat, prio: prio < 4 ? prio : 0, category: section, tags, subs: [], note: [v("description"), said && !due ? said : ""].filter(Boolean).join("\n") };
      above[0] = t;
      tasks.push(t);
    }
    return tasks;
  }

  // ---- TickTick ----
  function readTickTick(rows, lost) {
    const at = rows.findIndex((r) => r.map(plainName).includes("list name")), heads = rows[at].map(plainName), byId = new Map(), kids = [];
    for (const r of rows.slice(at + 1)) {
      const v = (k) => (r[heads.indexOf(k)] || "").trim(), when = new Date((v("due date") || v("start date")).replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
      let due = "";
      if (!isNaN(when)) {
        // A whole day is saved as midnight where it was made, which is another day in UTC.
        due = localOf(when);
        if (v("is all day") === "true") {
          try { due = when.toLocaleDateString("en-CA", { timeZone: v("timezone") || undefined }); } catch (e) { due = due.slice(0, 10); }
        }
      }
      const rule = v("repeat"), repeat = rule && due ? repeatOf(rule, due) : "", list = v("is check list") === "Y";
      if (rule && !repeat) lost("repeats");
      if (v("reminder")) lost("reminders");
      const t = { title: v("title"), due, repeat, prio: { 5: 1, 3: 2, 1: 3 }[v("priority")] || 0, category: v("list name"), tags: v("tags").split(","), note: list ? "" : v("content"), subs: list ? stepsOf(v("content")) : [], done: +v("status") > 0 };
      byId.set(v("taskid"), t);
      kids.push([t, v("parentid")]);
    }
    return under(kids, byId);
  }
  // Tasks under a task become its subtasks, however deep they were.
  function under(kids, byId) {
    const top = [], parent = new Map(kids.map(([t, p]) => [t, byId.get(p)]));
    for (const [t] of kids) {
      let up = parent.get(t), n = 0;
      while (up && parent.get(up) && n++ < 50) up = parent.get(up);
      if (up && up !== t) up.subs.push({ title: t.title, done: !!t.done });
      else top.push(t);
    }
    return top;
  }

  // ---- Google Tasks and Trello ----
  const str = (v) => (typeof v === "string" ? v : ""), listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  function readGoogle(got) {
    const kids = [], byId = new Map();
    for (const l of listOf(got.items)) for (const i of listOf(l.items)) {
      if (i.deleted || !str(i.title).trim()) continue;
      const t = { title: i.title, due: cellDate(str(i.due).slice(0, 10), true, new Date()), note: str(i.notes), category: str(l.title), subs: [], done: i.status === "completed" };
      byId.set(i.id, t);
      kids.push([t, i.parent]);
    }
    return under(kids, byId);
  }
  function readTrello(got, lost) {
    const lists = new Map(listOf(got.lists).map((l) => [l.id, l])), checks = listOf(got.checklists);
    return listOf(got.cards).filter((c) => !c.closed && !(lists.get(c.idList) || {}).closed).map((c) => {
      const at = new Date(str(c.due));
      if (c.badges && c.badges.comments) lost("comments");
      if (c.badges && c.badges.attachments) lost("files");
      return {
        title: str(c.name), due: isNaN(at) ? "" : localOf(at), note: str(c.desc), url: str(c.url), category: str((lists.get(c.idList) || {}).name), done: !!c.dueComplete,
        tags: listOf(c.labels).map((l) => str(l.name)), subs: checks.filter((k) => k.idCard === c.id).flatMap((k) => listOf(k.checkItems)).map((k) => ({ title: str(k.name), done: k.state === "complete" })),
      };
    });
  }

  // ---- Lists ----
  function checklist(tasks, { md }) {
    const box = (done) => (md ? (done ? "- [x] " : "- [ ] ") : done ? "☑ " : "☐ "), groups = new Map();
    const flat = (s) => s.replace(/\s*[\r\n]+\s*/g, " ");
    const dayMonth = (due) => due.slice(0, 10).split("-").reverse().map(Number).join("/") + (due.includes("T") ? " " + due.slice(11) : "");
    for (const t of tasks) groups.set(t.category || "", [...(groups.get(t.category || "") || []), t]);
    return [...groups].sort((a, b) => !!a[0] - !!b[0]).map(([name, its]) => (name ? (md ? "## " + flat(name) : flat(name) + ":") + "\n" : "") +
      its.map((t) => [box(t.done) + flat(t.title) + (t.due ? " " + dayMonth(t.due) : ""), ...(t.subs || []).map((s) => (md ? "  " : "    ") + box(s.done) + flat(s.title))].join("\n")).join("\n")).join("\n\n") + "\n";
  }
  function readList(text, now) {
    const tasks = [], ITEM = /^(\s*)(?:[-*+•◦–]\s+|\d{1,3}[.)]\s+)?(?:\[([ xX])\]\s*|([☐☑✓✔✅])\s*)?(.*)$/u;
    let category = "";
    for (const line of text.split(/\r\n?|\n/)) {
      if (!line.trim()) continue;
      const m = ITEM.exec(line.replace(/[\u200e\u200f\ufeff]/g, "")), words = m[4].trim(), bare = m[0].trim() === words;
      const head = /^#{1,6}\s+(.*)$/.exec(words);
      if (head) { category = head[1].trim(); continue; }
      if (bare && /^[^:]+:$/.test(words)) { category = words.slice(0, -1); continue; }
      if (!words || /^[-=_*]{3,}$/.test(words)) continue;
      const done = /x/i.test(m[2] || "") || /[☑✓✔✅]/u.test(m[3] || "");
      if (m[1].replace(/\t/g, "  ").length >= 2 && tasks.length) { tasks[tasks.length - 1].subs.push({ title: words, done }); continue; }
      const got = quickAdd.parse(words, now);
      tasks.push({ title: got.title, due: got.date + (got.time ? "T" + got.time : ""), category, subs: [], done });
    }
    return tasks;
  }

  // ---- Reading any of them ----
  // Hebrew files from an older Excel aren't UTF-8.
  function decode(bytes) {
    const as = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "";
    if (as) return new TextDecoder(as).decode(bytes);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder("windows-1255").decode(bytes); }
  }
  // Only what could be tasks is taken out of a .zip, and it stops at MOST, so a small file can't unpack into a huge one.
  const MOST = 2e7, WORTH = /\.(csv|ics|json|md|txt)$/i;
  async function inflate(bytes, room) {
    const parts = [], from = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    let size = 0;
    for (let r = await from.read(); !r.done; r = await from.read()) {
      size += r.value.length;
      if (size > room) { from.cancel(); throw new Error("big"); }
      parts.push(r.value);
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  async function unzip(bytes, { also = () => false, most = MOST } = {}) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
    let end = bytes.length - 22, room = most;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error("unknown");
    try {
      for (let n = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true); n > 0; n--) {
        if (v.getUint32(at, true) !== 0x02014b50) throw new Error("unknown");
        const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), named = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + named));
        at += 46 + named + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
        if (!(WORTH.test(name) || also(name)) || (how !== 0 && how !== 8)) continue;
        const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), body = bytes.subarray(start, start + size);
        const got = how ? await inflate(body, room) : body;
        room -= got.length;
        if (room < 0) throw new Error("big");
        out.push({ name, bytes: got });
      }
    } catch (e) { throw e.message === "big" ? e : new Error("unknown"); }
    return out;
  }
  const clean = (s) => str(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  function tidyTask(t) {
    const out = { title: clean(t.title).replace(/\s+/g, " ") }, url = clean(t.url), https = /^https:\/\/\S+$/.test(url);
    const give = (k, v) => { if (v && v.length !== 0) out[k] = v; };
    give("id", clean(t.id));
    give("due", t.due);
    give("repeat", t.due && t.repeat);
    give("prio", t.prio >= 1 && t.prio <= 5 ? t.prio : 0);
    give("takes", clean(t.takes).slice(0, 40));
    give("category", clean(t.category));
    give("board", clean(t.board));
    give("tags", [...new Set((t.tags || []).map(clean).filter(Boolean))]);
    give("url", https && url);
    give("note", [clean(t.note), https ? "" : url].filter(Boolean).join("\n"));
    give("subs", (t.subs || []).map((s) => ({ title: clean(s.title), done: !!s.done })).filter((s) => s.title));
    give("done", !!t.done);
    return out;
  }
  function readAny(text, { now }) {
    const lost = {}, lose = (k) => { lost[k] = (lost[k] || 0) + 1; };
    let from = "list", tasks, dayFirst;
    text = text.replace(/^\ufeff/, "");
    if (/^\s*[{[]/.test(text) && !/^\s*\[[ xX]\]/.test(text)) {
      let got;
      try { got = JSON.parse(text); } catch (e) { throw new Error("unknown"); }
      if (got && Array.isArray(got.cards) && Array.isArray(got.lists)) [from, tasks] = ["trello", readTrello(got, lose)];
      else if (got && Array.isArray(got.items) && listOf(got.items).some((l) => Array.isArray(l.items) || l.kind === "tasks#tasks")) [from, tasks] = ["google", readGoogle(got)];
      else throw new Error("unknown");
    } else if (/^\s*BEGIN:VCALENDAR/i.test(text)) [from, tasks] = ["calendar", eventTasks(icsEvents(text, lose), lose)];
    else {
      const rows = table(text), first = (rows[0] || []).map(plainName);
      if (first.includes("type") && first.includes("content")) [from, tasks] = ["todoist", readTodoist(rows, lose, now)];
      else if (rows.slice(0, 12).some((r) => { const h = r.map(plainName); return h.includes("list name") && h.includes("title"); })) [from, tasks] = ["ticktick", readTickTick(rows, lose)];
      else if (first.length > 1 && first.some((h) => FIELD[h] === "title")) {
        from = "sheet";
        ({ tasks, dayFirst } = readTable(rows, { ...guess(rows), head: 0 }, lose, now));
      } else tasks = readList(first.length === 1 && FIELD[first[0]] === "title" && rows.length > 1 ? text.replace(/^.*[\r\n]+/, "") : text, now); // one column of titles, with its heading
    }
    tasks = tasks.map(tidyTask).filter((t) => t.title);
    if (!tasks.length) throw new Error("empty");
    return { from, tasks, lost, dayFirst };
  }

  // A file's rows when it's a table with columns to choose from. Todoist's and TickTick's own files are known, and a list isn't one.
  function asTable(text) {
    if (/^\s*([{]|\[\s*[{[]|BEGIN:VCALENDAR)/i.test(text)) return null;
    const rows = table(text.replace(/^\ufeff/, "")), heads = rows.slice(0, 12).map((r) => r.map(plainName)), wide = rows.filter((r) => r.filter((x) => x.trim()).length > 1).length;
    if (rows.length < 2 || heads.some((h) => (h.includes("type") && h.includes("content")) || (h.includes("list name") && h.includes("title")))) return null;
    return guess(rows).sure && wide > 1 ? rows : null;
  }
  // One sheet's tasks, with its columns as `how` says.
  function readSheet(sheet, how, { now }) {
    const lost = {}, lose = (k) => { lost[k] = (lost[k] || 0) + 1; };
    const got = readTable(sheet.rows, how, lose, now, (r, c) => ({ link: (sheet.links[sheet.numbers[r]] || {})[c], note: (sheet.notes[sheet.numbers[r]] || {})[c] }));
    return { tasks: got.tasks.map(tidyTask).filter((t) => t.title), lost, dayFirst: got.dayFirst, blank: got.tasks.filter((t) => !clean(t.title)).length };
  }

  // What timetable.js needs: the events as they're written, and the ones that aren't classes as tasks.
  const ics = {
    is: (text) => /^\ufeff?\s*BEGIN:VCALENDAR/i.test(text), events: icsEvents, value: icsValue, when: icsWhen, id: icsId, clean,
    tasks(events) {
      const lost = {}, tasks = eventTasks(events, (k) => { lost[k] = (lost[k] || 0) + 1; });
      return { tasks: tasks.map(tidyTask).filter((t) => t.title), lost };
    },
  };

  const api = { write: { calendar, sheet, todoist, list: checklist }, decode, unzip, read: readAny, table: asTable, guess, readSheet, repeats, ics, dayText, squash, COLUMNS };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.formats = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
