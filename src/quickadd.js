// Quick add, on window.TaskCenter.quickAdd (and module.exports in Node):
// finds the day and the time in "Dentist Tuesday 10:30" or "רופא שיניים
// ביום שלישי ב-10:30". Both languages work whatever the app is set to.
//
// parse(text, now) gives { title, date, time }: `date` "YYYY-MM-DD" and
// `time` "HH:MM", each "" when the text has none. What it doesn't
// understand stays in the title, so nothing typed is lost. two(5) is "05".
(function () {
  const two = (n) => String(n).padStart(2, "0");
  const DAYS = [["sunday"], ["monday", "mon"], ["tuesday", "tues", "tue"], ["wednesday", "wed"], ["thursday", "thurs", "thur", "thu"], ["friday", "fri"], ["saturday"]];
  const HEDAYS = [["ראשון", "א"], ["שני", "ב"], ["שלישי", "ג"], ["רביעי", "ד"], ["חמישי", "ה"], ["שישי", "ו"], ["שבת"]];
  const MONTHS = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
  const HEMONTHS = ["ינואר", "פברואר", "מר[סץ]", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
  const any = (list) => list.flat().join("|");
  const HEDAY = `(${any(HEDAYS)})['׳]?`;
  const which = (list, word) => list.findIndex((names) => [names].flat().some((n) => new RegExp(`^(?:${n})$`, "i").test(word)));

  // Each pattern with what it means: days from today, a weekday, or a date.
  const RULES = [
    ["(?:on )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(" + any(MONTHS) + ")(?:,? (\\d{4}))?", (m) => ({ d: +m[1], m: which(MONTHS, m[2]) + 1, y: +m[3] })],
    ["(?:on )?(" + any(MONTHS) + ") (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?", (m) => ({ d: +m[2], m: which(MONTHS, m[1]) + 1, y: +m[3] })],
    ["ב?-?(\\d{1,2}) (?:ב|ל)(" + any(HEMONTHS) + ")(?: (\\d{4}))?", (m) => ({ d: +m[1], m: which(HEMONTHS, m[2]) + 1, y: +m[3] })],
    ["(?:on |ב-?)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?", (m) => ({ d: +m[1], m: +m[2], y: m[3] && m[3].length === 2 ? 2000 + +m[3] : +m[3] })],
    ["(?:today|tonight|היום|הערב)", () => ({ in: 0 })],
    ["(?:tomorrow|tmrw|מחר)", () => ({ in: 1 })],
    ["מחרתיים", () => ({ in: 2 })],
    ["in (\\d{1,3}|a) (day|week)s?", (m) => ({ in: (m[1] === "a" ? 1 : +m[1]) * (/^week/i.test(m[2]) ? 7 : 1) })],
    ["next week|(?:בעוד|עוד) שבוע", () => ({ in: 7 })],
    ["(?:בעוד|עוד) (יומיים|שבועיים)", (m) => ({ in: m[1] === "יומיים" ? 2 : 14 })],
    ["(?:בעוד|עוד) (\\d{1,3}) (ימים|שבועות)", (m) => ({ in: +m[1] * (m[2] === "ימים" ? 1 : 7) })],
    ["(?:(?:on|by|next|this) )?(" + any(DAYS) + ")", (m) => ({ day: which(DAYS, m[1]) })],
    ["(?:ב|ל|עד )?יום " + HEDAY + "(?: הבא)?", (m) => ({ day: which(HEDAYS, m[1]) })],
    ["(?:ב|עד )(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)(?: הקרובה?| הבאה?)?", (m) => ({ day: which(HEDAYS, m[1]) })],
  ];
  const TIMES = [
    ["(?:at )?(\\d{1,2})(?::(\\d\\d))? ?(am|pm)", (m) => (+m[1] >= 1 && +m[1] <= 12 ? [(+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0), +(m[2] || 0)] : null)],
    ["(?:at |בשעה |ב-?)?(\\d{1,2}):(\\d\\d)", (m) => [+m[1], +m[2]]],
    ["בשעה (\\d{1,2})", (m) => [+m[1], 0]],
  ];
  // \b doesn't know Hebrew letters, so a match has to stand between spaces, or at the end before a comma or a full stop.
  const re = (p) => new RegExp("(^|\\s)(?:" + p + ")(?=$|[\\s,.!?])", "i");
  const compiled = (rules) => rules.map(([p, read]) => [re(p), read]);
  const DATE = compiled(RULES), TIME = compiled(TIMES);

  function dayOf(found, now) {
    const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
    if (found.in !== undefined) return new Date(y, m, d + found.in);
    if (found.day !== undefined) return new Date(y, m, d + ((found.day - now.getDay() + 7) % 7 || 7)); // today's own name means a week from now
    const real = (year) => {
      const at = new Date(year, found.m - 1, found.d);
      return at.getMonth() === found.m - 1 && at.getDate() === found.d ? at : null;
    };
    if (found.y) return real(found.y);
    const at = real(y);
    return at && at >= new Date(y, m, d) ? at : real(y + 1);
  }

  function take(text, rules, use) {
    for (const [r, read] of rules) {
      const m = r.exec(text), got = m && use(read([m[0], ...m.slice(2)]));
      if (got) return { got, rest: text.slice(0, m.index) + " " + text.slice(m.index + m[0].length) };
    }
    return { got: null, rest: text };
  }

  function readLine(text, now) {
    const t = take(text, TIME, (at) => at && at[0] < 24 && at[1] < 60 && at);
    const d = take(t.rest, DATE, (found) => dayOf(found, now));
    const title = d.rest.replace(/\s+/g, " ").replace(/ (?=[,.!?])/g, "").replace(/^[\s,]+|[\s,]+$/g, "");
    if (!title || (!t.got && !d.got)) return { title: text.trim(), date: "", time: "" };
    let day = d.got;
    // A time on its own is the next time the clock shows it.
    if (!day) day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (t.got[0] * 60 + t.got[1] > now.getHours() * 60 + now.getMinutes() ? 0 : 1));
    return {
      title,
      date: day.getFullYear() + "-" + two(day.getMonth() + 1) + "-" + two(day.getDate()),
      time: t.got ? two(t.got[0]) + ":" + two(t.got[1]) : "",
    };
  }

  const api = { parse: readLine, two };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.quickAdd = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
