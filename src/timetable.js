// The classes in a calendar file, on window.TaskCenter.timetable (and
// module.exports in Node). formats.js reads the events; this finds which of
// them are a class held week after week, and every date each one is held on.
//
//   read(texts)             { classes, others }: the classes, and the events that aren't one
//   dates(one, last)        { held, gone, off }: a class's dates up to the day `last`, the ids of the ones that aren't held, and how many were called off
//
// A class is { title, course, type, days, time, long, every, endless, ends, events },
// `days` counted from Sunday and `long` in minutes.
// A date is { id, title, at, over, room, moved }: when it starts and when it's
// over, on the reader's own clock.
//
// A date's id comes from its event and the day it was first set for, so the
// same file gives the same ids on every device and every time, and a class
// that moved keeps its id.
(function () {
  const node = typeof module !== "undefined" && module.exports;
  const { ics, squash } = node ? require("./formats.js") : window.TaskCenter.formats, { two } = node ? require("./quickadd.js") : window.TaskCenter.quickAdd;
  const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"], DAY = 864e5, LONG = 370, FEW = 3;

  // A time as its own event writes it, counted as if its clock were UTC, so no clock change gets between two weeks.
  const wall = (value) => {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d))?/.exec(value.trim());
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : NaN;
  };
  const written = (at, like) => {
    const d = new Date(at), day = d.getUTCFullYear() + two(d.getUTCMonth() + 1) + two(d.getUTCDate());
    return { value: like.value.includes("T") ? day + "T" + two(d.getUTCHours()) + two(d.getUTCMinutes()) + "00" + (/Z$/.test(like.value.trim()) ? "Z" : "") : day, args: like.args };
  };
  const wallDay = (at) => new Date(at).toISOString().slice(0, 10);
  const laterBy = (local, minutes) => {
    const d = new Date(new Date(local + ":00Z").getTime() + minutes * 6e4);
    return d.toISOString().slice(0, 16);
  };
  function minutesOf(e) {
    const from = ics.when(e.DTSTART), to = e.DTEND ? ics.when(e.DTEND) : "";
    if (to.includes("T") && from.includes("T")) return Math.max(0, (new Date(to + "Z") - new Date(from + "Z")) / 6e4);
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(ics.value(e, "DURATION"));
    return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }
  // A short, steady id from any text (FNV-1a, run twice).
  function hash(text) {
    const mixed = (h) => { for (let n = 0; n < text.length; n++) h = Math.imul(h ^ text.charCodeAt(n), 16777619) >>> 0; return h.toString(36); };
    return mixed(2166136261) + mixed(3735928559);
  }
  // Google gives a class changed "from here on" a new name that starts with the old one's.
  const uidOf = (e) => ics.value(e, "UID").replace(/_R\d{8}(T\d{6}Z?)?(?=@|$)/, "") || [eventTitle(e), e.DTSTART.value].join("\n");

  const icsRule = (e) => Object.fromEntries(ics.value(e, "RRULE").toUpperCase().split(";").filter(Boolean).map((x) => x.split("=")));
  const isWeeklyEvent = (e) => {
    const r = icsRule(e);
    return !!ics.when(e.DTSTART || { value: "" }).includes("T") && (r.FREQ === "WEEKLY" || (r.FREQ === "DAILY" && !!r.BYDAY)) && !r.BYMONTH && !r.BYSETPOS;
  };
  // The days a rule gives up to `last` (counted like wall()), each as wall() counts it. `past` goes on after the rule's own end.
  function* onDays(e, last, past) {
    const r = icsRule(e), start = wall(e.DTSTART.value), every = Math.max(1, +r.INTERVAL || 1), first = new Date(start).getUTCDay();
    const on = (r.BYDAY || DAYS[first]).split(",").map((d) => DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0);
    const until = r.UNTIL ? ics.when({ value: r.UNTIL, args: {} }) : "", from = r.WKST ? DAYS.indexOf(r.WKST) : 1;
    const week = start - ((first - from + 7) % 7) * DAY;
    let left = +r.COUNT || Infinity;
    for (let at = start; at <= last && at - start < 20 * 366 * DAY; at += DAY) {
      const n = Math.floor((at - week) / (7 * DAY));
      if (!on.includes(new Date(at).getUTCDay()) || (r.FREQ === "WEEKLY" ? n : Math.round((at - start) / DAY)) % every) continue;
      if (!past) {
        const local = ics.when(written(at, e.DTSTART));
        if (left-- <= 0 || (until && (until.includes("T") ? local > until : local.slice(0, 10) > until))) return;
      }
      yield at;
    }
  }

  // ---- What each class is ----
  const TYPE = {
    recitation: "recitation|recit|tutorial|section|exercise|exercises|practice session|תרגול|תירגול|תרגיל",
    lecture: "lecture|lectures|class|lesson|הרצאה|הרצאות|שיעור",
  };
  const WORD = Object.fromEntries(Object.entries(TYPE).map(([k, words]) => [k, new RegExp("(^|[^\\p{L}])(?:" + words + ")(?=$|[^\\p{L}])", "iu")]));
  // How a class is held says nothing about its course.
  const HOW = /(^|[^\p{L}])(?:פרונטלי|פרונטלית|מקוון|מקוונת|היברידי|בזום|זום|zoom|online|in person|frontal|hybrid)(?=$|[^\p{L}])/giu;
  const EDGE = /^[\s\-–—:,|/.!()[\]]+|[\s\-–—:,|/.!([]+$/g, EMPTY = /\(\s*\)|\[\s*\]/g;
  function courseOf(title) {
    const type = Object.keys(WORD).find((k) => WORD[k].test(title)) || "";
    const course = (type ? title.replace(WORD[type], "$1") : title).replace(HOW, "$1").replace(EMPTY, " ").replace(/\s+/g, " ").replace(EDGE, "").trim();
    return { type, course: course || title };
  }
  // "Biology lecture 3" and "Biology lecture 4" are one class, when they aren't a repeat.
  const noNumber = (s) => s.replace(/\s*(?:#|no\.?|מס'?)?\s*\d+$/i, "").trim() || s;

  const eventTitle = (e) => ics.clean(ics.value(e, "SUMMARY")).replace(/\s+/g, " ");
  const live = (e) => !/^CANCELLED$/i.test(ics.value(e, "STATUS"));

  function readClasses(texts) {
    // One event can be in two calendars of a .zip.
    const seen = new Set(), all = texts.flatMap((x) => ics.events(x)).filter((e) => {
      const key = [ics.value(e, "UID"), (e["RECURRENCE-ID"] || {}).value, (e.DTSTART || {}).value].join("\n");
      return !ics.value(e, "UID") || (!seen.has(key) && seen.add(key));
    });
    const made = (e) => /task-center taskcenter:\S+$/.test(ics.value(e, "DESCRIPTION")); // from a task that's here
    const changes = new Map(), groups = new Map(), singles = new Map(), others = [];
    const addTo = (map, k, v) => map.set(k, [...(map.get(k) || []), v]);
    for (const e of all.filter((x) => x["RECURRENCE-ID"])) addTo(changes, ics.value(e, "UID"), e);
    const main = all.filter((e) => !e["RECURRENCE-ID"] && eventTitle(e));
    for (const e of main) {
      if (!made(e) && isWeeklyEvent(e)) addTo(groups, squash(eventTitle(e)) + "\n" + ics.when(e.DTSTART).slice(11), { e, changes: changes.get(ics.value(e, "UID")) || [] });
      else if (!made(e) && !e.RRULE && e.DTSTART && ics.when(e.DTSTART).includes("T")) addTo(singles, squash(noNumber(eventTitle(e))), e);
      else others.push(e);
    }
    // Some timetables write every date as an event of its own. A single one beside a class of its name is an extra date of it.
    for (const [name, its] of singles) {
      const same = [...groups.keys()].filter((k) => k.split("\n")[0] === name), days = new Set(its.map((e) => ics.when(e.DTSTART).slice(0, 10)));
      if (!same.length && days.size < FEW) { others.push(...its); continue; }
      for (const e of its) {
        const time = ics.when(e.DTSTART).slice(11), key = !same.length ? name + "\n" + time : same.find((k) => k.endsWith("\n" + time)) || same[0];
        addTo(groups, key, { e, changes: [] });
      }
    }
    const classes = [...groups.values()].map(classOf).filter((c) => c.endless || c.ends);
    // "Physics lab" beside "Physics" is of the same course.
    for (const c of classes.filter((x) => !x.type)) c.course = (classes.find((x) => x.type && squash(c.course).startsWith(squash(x.course) + " ")) || c).course;
    classes.sort((a, b) => a.course.localeCompare(b.course) || a.days[0] - b.days[0] || a.time.localeCompare(b.time));
    return { classes, others: others.filter(live) };
  }
  function classOf(events) {
    const first = events.find(({ e }) => e.RRULE) || events[0], title = first.e.RRULE ? eventTitle(first.e) : noNumber(eventTitle(first.e));
    const one = { title, ...courseOf(title), events, endless: false, ends: "" };
    const now = Date.now();
    // An end more than a year away says no more than none.
    one.endless = events.some(({ e }) => {
      if (!e.RRULE || !live(e)) return false;
      const r = icsRule(e), start = wall(e.DTSTART.value);
      if (!r.COUNT && !r.UNTIL) return true;
      let last = start;
      for (const at of onDays(e, Math.max(start, now) + (LONG + 100) * DAY, false)) last = at;
      return last > Math.max(start, now) + LONG * DAY;
    });
    const { held } = dates(one, "");
    one.ends = held.length ? held[held.length - 1].at.slice(0, 10) : "";
    const start = held.length ? held : [{ at: ics.when(first.e.DTSTART) }];
    // The days and the hour it's mostly held at. One date that moved doesn't make it a class of two days.
    const tally = (list) => { const n = {}; for (const x of list) n[x] = (n[x] || 0) + 1; return n; };
    const byDay = tally(start.map((d) => new Date(d.at + "Z").getUTCDay())), most = Math.max(...Object.values(byDay));
    one.days = Object.keys(byDay).map(Number).filter((d) => byDay[d] * 3 >= most);
    const byTime = tally(start.map((d) => d.at.slice(11)));
    one.time = Object.keys(byTime).sort((a, b) => byTime[b] - byTime[a])[0];
    const rules = events.filter(({ e }) => e.RRULE).map(({ e }) => (icsRule(e).FREQ === "WEEKLY" ? +icsRule(e).INTERVAL || 1 : 1));
    one.long = minutesOf((events.find(({ e }) => ics.when(e.DTSTART).endsWith(one.time)) || first).e);
    one.every = rules.length ? Math.min(...rules) : 1;
    return one;
  }

  // Without `last`, a class with no end gives a year.
  function dates(one, last) {
    let off = 0;
    const held = new Map(), gone = new Set(), end = last ? wall(last.replace(/-/g, "")) + DAY - 1 : 0, sure = (local) => !last || local.slice(0, 10) <= last;
    for (const { e, changes } of one.events) {
      const uid = uidOf(e), title = one.events.length && !e.RRULE ? eventTitle(e) : one.title, room = (x) => ics.clean(ics.value(x, "LOCATION")), long = minutesOf(e);
      const putDate = (id, x, at, minutes, moved = false) => { if (sure(at)) { held.set(id, { id, title, at, over: laterBy(at, minutes), room: room(x) || room(e), moved }); gone.delete(id); } };
      if (!e.RRULE) {
        const id = "c-" + hash(uid);
        if (live(e)) putDate(id, e, ics.when(e.DTSTART), long);
        else if (!held.has(id)) gone.add(id);
        continue;
      }
      const start = wall(e.DTSTART.value), stop = end || Math.max(start, Date.now()) + LONG * DAY, idOn = (at) => "c-" + hash(uid + "\n" + wallDay(at));
      const out = new Set((e.EXDATE || []).flatMap((x) => x.value.split(",").map((v) => ics.when({ value: v, args: x.args }))));
      const moved = new Map(changes.map((c) => [ics.when(c["RECURRENCE-ID"]), c]));
      const days = new Set(live(e) ? onDays(e, stop, false) : []);
      for (const x of e.RDATE || []) for (const v of x.value.split(",")) if (live(e) && wall(v) <= stop) days.add(wall(v));
      for (const at of days) {
        const local = ics.when(written(at, e.DTSTART)), id = idOn(at), c = moved.get(local) || moved.get(local.slice(0, 10));
        if (out.has(local) || out.has(local.slice(0, 10)) || (c && !live(c))) { off++; if (!held.has(id)) gone.add(id); }
        else if (c && c.DTSTART) putDate(id, c, ics.when(c.DTSTART), minutesOf(c) || long, ics.when(c.DTSTART) !== local);
        else putDate(id, e, local, long);
      }
      // What the rule gave before it was cut short: those dates may be on the list from an earlier file.
      for (const at of onDays(e, stop, true)) if (!days.has(at) && !held.has(idOn(at))) gone.add(idOn(at));
    }
    return { held: [...held.values()].sort((a, b) => a.at.localeCompare(b.at)), gone: [...gone].filter((id) => !held.has(id)), off };
  }

  const api = { read: readClasses, dates };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.timetable = api; }
  if (node) module.exports = api;
})();
