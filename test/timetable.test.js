// The classes in a calendar file: `node test/timetable.test.js`. Every calendar here is made up.
process.env.TZ = "Asia/Jerusalem";
const assert = require("assert");
const { read, dates } = require("../src/timetable.js");
const { event, calendar, weekly, biology, studies, Z } = require("./fixtures/timetable.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const LAST = "2027-01-29";
const only = (...events) => { const { classes } = read([calendar(...events)]); assert.strictEqual(classes.length, 1); return classes[0]; };
const daysOf = (c, last = LAST) => dates(c, last).held.map((d) => d.at);

test("finds the classes, and what each one is", () => {
  const { classes, others } = read([studies()]);
  assert.deepStrictEqual(classes.map((c) => [c.course, c.type, c.days, c.time, c.long, c.every, c.endless]), [
    ["Cell Biology", "lecture", [0, 3], "10:00", 120, 1, false],
    ["Cell Biology", "recitation", [1], "12:00", 60, 1, false],
    ["Statistics", "lecture", [2], "14:00", 120, 1, true],
    ["Statistics", "recitation", [4], "09:00", 60, 2, true],
  ]);
  assert.strictEqual(others.length, 3);
});
test("gives every date a class is held on, without the cancelled ones, and a moved one where it is now", () => {
  const got = dates(only(...biology()), LAST), at = got.held.map((d) => d.at);
  assert.strictEqual(got.held.length, 24); // 26 weeks' Sundays and Wednesdays, less two
  assert.deepStrictEqual([at[0], at[at.length - 1]], ["2026-10-18T10:00", "2027-01-13T10:00"]);
  assert.ok(!at.includes("2026-12-06T10:00") && !at.includes("2026-12-30T10:00") && !at.includes("2026-12-27T10:00"));
  const moved = got.held.find((d) => d.at === "2026-12-28T14:00");
  assert.deepStrictEqual([moved.over, moved.room, moved.moved, got.off], ["2026-12-28T16:00", "Hall 5", true, 2]);
  assert.ok(!JSON.stringify(got).includes("example.test") && !JSON.stringify(got).includes("laptop"), "no guests, no description");
});
test("an hour stays when the clocks change", () => {
  const at = daysOf(only(weekly("a", "Art class", "20261018T100000", "20261018T110000", "COUNT=3"))); // Israel's clocks change on 25 October
  assert.deepStrictEqual(at, ["2026-10-18T10:00", "2026-10-25T10:00", "2026-11-01T10:00"]);
});
test("every two weeks, a number of times, and a last day for what has no end", () => {
  assert.deepStrictEqual(daysOf(only(weekly("a", "Art", "20261022T090000", "20261022T100000", "INTERVAL=2;BYDAY=TH")), "2026-12-01"), ["2026-10-22T09:00", "2026-11-05T09:00", "2026-11-19T09:00"]);
  // Two weeks from the week it starts in, whichever day a week starts on.
  assert.deepStrictEqual(daysOf(only(weekly("a", "Art", "20261020T090000", "20261020T100000", "INTERVAL=2;BYDAY=SU,TU;WKST=SU;COUNT=4"))), ["2026-10-20T09:00", "2026-11-01T09:00", "2026-11-03T09:00", "2026-11-15T09:00"]);
  assert.strictEqual(only(weekly("a", "Art", "20261020T090000", "20261020T100000", "UNTIL=20400101T000000Z")).endless, true, "an end years away is no end");
  assert.ok(daysOf(only(weekly("a", "Art", "20261020T090000", "20261020T100000", "BYDAY=TU")), "").length > 50); // about a year from now
});
test("the same class has the same id in every file, also after it's moved or its series is cut", () => {
  const was = dates(only(...biology()), LAST), now = dates(only(...biology("20261229T140000", "20270103T100000")), LAST);
  const find = (got, at) => (got.held.find((d) => d.at === at) || {}).id;
  assert.strictEqual(find(was, "2026-12-28T14:00"), find(now, "2026-12-29T14:00"));
  assert.ok(now.gone.includes(find(was, "2027-01-03T10:00")));
  assert.strictEqual(new Set(was.held.map((d) => d.id)).size, 24);
  // Changing it "from here on" in Google ends the first one and starts another.
  const whole = only(weekly("x", "Art", "20261019T100000", "20261019T110000", "COUNT=6")), cut = read([calendar(weekly("x", "Art", "20261019T100000", "20261019T110000", "UNTIL=20261108T215959Z"), weekly("x_R20261109T080000", "Art", "20261109T130000", "20261109T140000", "COUNT=3"))]).classes;
  const ids = cut.flatMap((c) => dates(c, LAST).held.map((d) => d.id));
  assert.deepStrictEqual(ids.sort(), dates(whole, LAST).held.map((d) => d.id).sort());
});
test("dates written one by one are a class too, and a few events with one name aren't", () => {
  const one = (n, day, title = "Chemistry lecture " + n) => event("DTSTART" + Z + day + "T100000", "DTEND" + Z + day + "T113000", "UID:" + title + day, "SUMMARY:" + title);
  const c = only(one(1, "20261102"), one(2, "20261109"), one(3, "20261116"));
  assert.deepStrictEqual([c.title, c.course, c.type, c.days, c.long, dates(c, LAST).held.map((d) => d.title)], ["Chemistry lecture", "Chemistry", "lecture", [1], 90, ["Chemistry lecture 1", "Chemistry lecture 2", "Chemistry lecture 3"]]);
  assert.strictEqual(read([calendar(one(1, "20261102", "Dentist"), one(2, "20261109", "Dentist"))]).classes.length, 0);
});
test("knows a type inside a name, in both languages, and leaves other words alone", () => {
  const kind = (title) => { const c = only(weekly("a", title, "20261020T090000", "20261020T100000", "COUNT=3")); return [c.type, c.course]; };
  assert.deepStrictEqual(kind("ביולוגיה - הרצאה"), ["lecture", "ביולוגיה"]);
  assert.deepStrictEqual(kind("תרגול: מבוא לפסיכולוגיה"), ["recitation", "מבוא לפסיכולוגיה"]);
  assert.deepStrictEqual(kind("Classical music"), ["", "Classical music"]);
  assert.deepStrictEqual(kind("כימיה הרצאה - פרונטלי!"), ["lecture", "כימיה"]);
  const lab = read([calendar(weekly("a", "Physics lecture", "20261020T090000", "20261020T100000", "COUNT=3"), weekly("b", "Physics - lab!", "20261021T090000", "20261021T100000", "COUNT=3"))]).classes;
  assert.deepStrictEqual(lab.map((c) => [c.title, c.course]), [["Physics lecture", "Physics"], ["Physics - lab!", "Physics"]]);
  assert.deepStrictEqual(kind("Physics [Tutorial]"), ["recitation", "Physics"]);
});
test("a task sent to the calendar from here isn't a class, and one event in two calendars counts once", () => {
  assert.strictEqual(read([calendar(weekly("a", "Water plants", "20261020T090000", "20261020T093000", "BYDAY=TU", "DESCRIPTION:task-center taskcenter:o1"))]).classes.length, 0);
  assert.strictEqual(dates(read([calendar(...biology()), calendar(...biology())]).classes[0], LAST).held.length, 24);
});
console.log(passed + " passed");
