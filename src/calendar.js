// A task and its event in Google Calendar, on window.TaskCenter.calendar
// (and module.exports in Node). Nothing here asks Google for anything: it
// writes the address that opens Google Calendar with an event filled in,
// reads the address of an event that's there already, and writes out what
// Claude is asked to do. The person presses Save, there or in the chat.
//
// What a task holds about its event (ARCHITECTURE.md, "Calendar events"):
//   eventId, eventCal   the event, and the calendar it's in when it was attached here
//   calAsked            { by, at, due, sits }: "me" saved it in Google Calendar,
//                       "claude" is asked to make it; `sits` are an exam's sittings
//   calSeries           the event repeats by itself, so a tick doesn't leave it behind
//   calPending          the task changed and the event didn't
//
// The words in an event's description are how the Claude skills find it, so
// they never make a second one. They're agreed with the skills: don't reword.
(function () {
  const RULE = { daily: "FREQ=DAILY", weekly: "FREQ=WEEKLY", "2weeks": "FREQ=WEEKLY;INTERVAL=2", monthly: "FREQ=MONTHLY", yearly: "FREQ=YEARLY" };
  const SITTING = { א: "a", ב: "b", ג: "c", מ: "m" };

  function tagOf(id, raw, moed) {
    if (moed !== undefined) return "moodle:exam/" + id + "-" + (SITTING[moed] || moed);
    const n = String(id).replace(/\D/g, "");
    return raw.source !== "email" && /^mod_/.test(raw.module || "") && n ? "moodle:" + raw.module + "/" + n : "taskcenter:" + id;
  }
  const signOf = (tag) => tag + "\nAdded by " + (tag.startsWith("moodle:") ? "lookup-assignments" : "task-center");

  // "2027-01-06T10:30" and minutes to add, as Google writes it: 20270106T113000, or 20270106 for a whole day.
  function googleTime(due, minutes, days) {
    const [y, m, d] = due.slice(0, 10).split("-").map(Number), [h, mi] = due.length > 10 ? due.slice(11, 16).split(":").map(Number) : [0, 0];
    const at = new Date(Date.UTC(y, m - 1, d + (days || 0), h, mi + (minutes || 0))).toISOString().replace(/[-:]/g, "");
    return due.length > 10 ? at.slice(0, 15) : at.slice(0, 8);
  }
  function ruleOf(repeat, due) {
    const day = +due.slice(8, 10);
    // The 31st is the last day of a shorter month, as it is in the app.
    return "RRULE:" + RULE[repeat] + (repeat === "monthly" && day > 28 ? ";BYMONTHDAY=" + [28, 29, 30, 31].filter((d) => d <= day).join(",") + ";BYSETPOS=-1" : "");
  }
  // Google Calendar with the event filled in. `starts`: it begins at `due` and takes an hour, as an appointment
  // does. Anything else with a time is due by then, so it's half an hour that ends there and leaves the time free.
  function newEvent({ title, due, starts, note, url, repeat, tag, zone }) {
    const dates = due.length <= 10 ? [googleTime(due), googleTime(due, 0, 1)] : starts ? [googleTime(due), googleTime(due, 60)] : [googleTime(due, -30), googleTime(due)];
    const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates: dates.join("/"), details: [(note || "").slice(0, 500), url, signOf(tag)].filter(Boolean).join("\n\n"), crm: starts ? "BUSY" : "AVAILABLE" });
    if (zone && due.length > 10) q.set("ctz", zone);
    if (RULE[repeat]) q.set("recur", ruleOf(repeat, due));
    return "https://calendar.google.com/calendar/render?" + q;
  }

  const seeEvent = (id, cal) => (cal ? "https://www.google.com/calendar/event?eid=" + btoa(id + " " + cal).replace(/=+$/, "") : "https://calendar.google.com/calendar/");
  const seeDay = (due) => "https://calendar.google.com/calendar/r/day/" + due.slice(0, 10).split("-").map(Number).join("/");
  // The event an address from Google Calendar is about, { id, cal }, or null.
  function readEvent(text) {
    let u;
    try { u = new URL(text.trim()); } catch (e) { return null; }
    if (u.protocol !== "https:" || !["calendar.google.com", "www.google.com"].includes(u.hostname) || !u.pathname.startsWith("/calendar/")) return null;
    const eid = u.searchParams.get("eid") || (/\/eventedit\/([\w-]+)$/.exec(u.pathname) || [])[1];
    if (!eid) return null;
    try {
      const m = /^([\w-]{5,300}) ([\w.+%#@-]{1,200})$/.exec(atob(eid.replace(/-/g, "+").replace(/_/g, "/")));
      return m && { id: m[1], cal: m[2] };
    } catch (e) { return null; }
  }

  const calendar = { tagOf, signOf, newEvent, seeEvent, seeDay, readEvent };
  if (typeof window !== "undefined") (window.TaskCenter = window.TaskCenter || {}).calendar = calendar;
  if (typeof module !== "undefined") module.exports = calendar;
})();
