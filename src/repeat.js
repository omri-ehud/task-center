// Repeating tasks' dates, on window.TaskCenter.repeat (and module.exports
// in Node). A task repeats when it has `repeat`, one of EVERY, and `due`,
// "YYYY-MM-DD" with or without "THH:MM". Ticking it moves `due` on.
(function () {
  const EVERY = ["daily", "weekly", "2weeks", "monthly", "yearly"];
  const pad = (n) => String(n).padStart(2, "0");

  // One step on. `day` is the day of the month meant, when a short month
  // cut it: the 31st goes to 28 February and then back to 31 March.
  function step(at, every, day) {
    const [y, m, d] = at;
    if (every === "monthly" || every === "yearly") {
      const ny = every === "yearly" ? y + 1 : m === 12 ? y + 1 : y, nm = every === "yearly" ? m : (m % 12) + 1;
      return [ny, nm, Math.min(day, new Date(ny, nm, 0).getDate())];
    }
    const n = new Date(y, m - 1, d + { daily: 1, weekly: 7, "2weeks": 14 }[every]);
    return [n.getFullYear(), n.getMonth() + 1, n.getDate()];
  }

  // The first date after both `due` and `now`: { due, day }, `day` only
  // when a short month cut the date. A date with no time lasts all day.
  function next({ due, repeat, repeatDay }, now) {
    const [date, time] = due.split("T"), [h, mi] = (time || "23:59").split(":").map(Number);
    let at = date.split("-").map(Number);
    const last = at[2] === new Date(at[0], at[1], 0).getDate();
    const day = last && repeatDay > at[2] ? repeatDay : at[2];
    do at = step(at, repeat, day);
    while (new Date(at[0], at[1] - 1, at[2], h, mi) <= now);
    return { due: at[0] + "-" + pad(at[1]) + "-" + pad(at[2]) + (time ? "T" + time : ""), day: at[2] < day ? day : undefined };
  }

  // A repeat as calendars write it (an iCalendar RRULE).
  const RULE = { daily: "FREQ=DAILY", weekly: "FREQ=WEEKLY", "2weeks": "FREQ=WEEKLY;INTERVAL=2", monthly: "FREQ=MONTHLY", yearly: "FREQ=YEARLY" };
  function ruleOf({ due, repeat }) {
    const day = +due.slice(8, 10);
    // The 31st is the last day of a shorter month, as it is in the app.
    return RULE[repeat] + (repeat === "monthly" && day > 28 ? ";BYMONTHDAY=" + [28, 29, 30, 31].filter((d) => d <= day).join(",") + ";BYSETPOS=-1" : "");
  }

  const api = { EVERY, next, RULE, ruleOf };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.repeat = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
