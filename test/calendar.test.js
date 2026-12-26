// The addresses and marks a task's calendar event goes by (src/calendar.js): `node test/calendar.test.js`.
const assert = require("assert");
const c = require("../src/calendar.js");

let failed = 0, passed = 0;
function test(name, run) {
  try { run(); passed++; console.log("  ok - " + name); }
  catch (e) { failed++; console.log("  FAIL - " + name + "\n    " + e.message.split("\n").join("\n    ")); }
}
const asked = (o) => Object.fromEntries(new URL(c.newEvent({ title: "x", tag: "taskcenter:x", ...o })).searchParams);

test("the marks are the ones the skills look for", () => {
  assert.strictEqual(c.tagOf("o-dentist", { source: "page" }), "taskcenter:o-dentist");
  assert.strictEqual(c.tagOf("q148758", { source: "moodle", module: "mod_quiz", type: "assignment" }), "moodle:mod_quiz/148758");
  assert.strictEqual(c.tagOf("a5", { source: "moodle" }), "taskcenter:a5"); // no module stored
  assert.strictEqual(c.tagOf("exam-la", {}, "ב"), "moodle:exam/exam-la-b");
  assert.strictEqual(c.signOf("taskcenter:x"), "taskcenter:x\nAdded by task-center");
  assert.strictEqual(c.signOf("moodle:mod_quiz/1"), "moodle:mod_quiz/1\nAdded by lookup-assignments");
});
test("an appointment starts at its time, a deadline ends at it, and no time is the whole day", () => {
  assert.strictEqual(asked({ due: "2027-01-06T10:30", starts: true }).dates, "20270106T103000/20270106T113000");
  assert.strictEqual(asked({ due: "2027-01-06T10:30", starts: true }).crm, "BUSY");
  assert.strictEqual(asked({ due: "2027-01-01T00:10" }).dates, "20261231T234000/20270101T001000");
  assert.strictEqual(asked({ due: "2026-12-31" }).dates, "20261231/20270101");
  assert.strictEqual(asked({ due: "2026-12-31" }).crm, "AVAILABLE");
  assert.strictEqual(asked({ due: "2027-01-06T10:30", zone: "Asia/Jerusalem" }).ctz, "Asia/Jerusalem");
  assert.strictEqual(asked({ due: "2027-01-06", zone: "Asia/Jerusalem" }).ctz, undefined);
});
test("words go through whole, a long note is cut, and the mark is always last", () => {
  const q = asked({ title: "להחזיר ספר & עט #2", due: "2027-01-06", note: "נ".repeat(4000), url: "https://a.b/c?d=1&e=2" });
  assert.strictEqual(q.text, "להחזיר ספר & עט #2");
  assert.strictEqual(q.details, "נ".repeat(500) + "\n\nhttps://a.b/c?d=1&e=2\n\ntaskcenter:x\nAdded by task-center");
});
test("a repeating task is an event that repeats, the 31st on a short month's last day", () => {
  assert.strictEqual(asked({ due: "2027-01-06", repeat: "2weeks" }).recur, "RRULE:FREQ=WEEKLY;INTERVAL=2");
  assert.strictEqual(asked({ due: "2027-01-31", repeat: "monthly" }).recur, "RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1");
  assert.strictEqual(asked({ due: "2027-01-06", repeat: "" }).recur, undefined);
});
test("an event's address is read both ways Google writes it, and gives the same one back", () => {
  const eid = Buffer.from("abc123def456 someone@example.test").toString("base64").replace(/=+$/, ""), is = { id: "abc123def456", cal: "someone@example.test" };
  assert.deepStrictEqual(c.readEvent(" https://www.google.com/calendar/event?eid=" + eid + "&ctz=Asia/Jerusalem "), is);
  assert.deepStrictEqual(c.readEvent("https://calendar.google.com/calendar/u/0/r/eventedit/" + eid), is);
  assert.deepStrictEqual(c.readEvent(c.seeEvent(is.id, is.cal)), is);
});
test("anything else isn't an event", () => {
  const eid = Buffer.from("abc123def456 a@b").toString("base64");
  for (const t of ["", "hello", "javascript:alert(1)", "https://calendar.google.com/calendar/r/day/2027/1/6", "https://calendar.google.com/calendar/event?eid=%%%", "https://calendar.google.com/calendar/event?eid=aGVsbG8",
    "https://evil.test/calendar/event?eid=" + eid, "https://calendar.google.com.evil.test/calendar/event?eid=" + eid, "http://calendar.google.com/calendar/event?eid=" + eid])
    assert.strictEqual(c.readEvent(t), null, t);
});
test("with no calendar known, the event opens the calendar itself", () => {
  assert.strictEqual(c.seeEvent("abc"), "https://calendar.google.com/calendar/");
  assert.strictEqual(c.seeDay("2027-01-06T10:30"), "https://calendar.google.com/calendar/r/day/2027/1/6");
});
console.log(passed + " passed");
if (failed) process.exitCode = 1;
