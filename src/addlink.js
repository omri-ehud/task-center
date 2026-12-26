// Links that fill in the add form, on window.TaskCenter.addLink (and
// module.exports in Node):
//
//   https://<the app>/#add?title=Dentist&date=2027-01-05&time=10:30&category=Health
//
// Only `title` is needed. The others: note, link, board (its name or key),
// tag, priority (1 to 5). All of it sits after the #, which browsers don't
// send, and it only fills in the form: anyone can write such a link, so
// adding stays with the person. What each word holds is plain text.
//
// readAdd(hash) gives null for any other address, or { values, bad }: `bad`
// names the parts that can't be used. A word it doesn't know is ignored, so
// newer links work in an older app.
(function () {
  const LONGEST = { title: 300, note: 4000, link: 2000, category: 100, tag: 100, board: 100 };
  const OK = {
    date(v) {
      const x = /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v + "T12:00:00Z") : NaN;
      return !isNaN(x) && x.toISOString().slice(0, 10) === v; // no 31 February
    },
    time: (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
    link: (v) => /^https:\/\/\S+$/.test(v),
    priority: (v) => /^[1-5]$/.test(v),
  };

  function readAdd(hash) {
    if (!/^#add\?/.test(hash || "")) return null;
    const from = new URLSearchParams(hash.slice(5)), values = {}, bad = [];
    for (const k of ["title", "date", "time", "category", "note", "link", "board", "tag", "priority"]) {
      const v = (from.get(k) || "").trim();
      if (!v) continue;
      if ((OK[k] && !OK[k](v)) || v.length > (LONGEST[k] || 20)) bad.push(k);
      else values[k] = k === "note" ? v : v.replace(/\s+/g, " ");
    }
    if (values.time && !values.date) { delete values.time; bad.push("time"); }
    return { values, bad };
  }

  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.addLink = { readAdd }; }
  if (typeof module !== "undefined" && module.exports) module.exports = { readAdd };
})();
