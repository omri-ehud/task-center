// Where a repeating task's date goes next: `node test/repeat.test.js`.
const assert = require("assert");
const { next } = require("../src/repeat.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const at = (due, repeat, now, repeatDay) => next({ due, repeat, repeatDay }, new Date(now));

test("each kind takes one step", () => {
  const now = "2026-12-29T09:00";
  assert.strictEqual(at("2026-12-29", "daily", now).due, "2026-12-30");
  assert.strictEqual(at("2026-12-29", "weekly", now).due, "2027-01-05");
  assert.strictEqual(at("2026-12-29", "2weeks", now).due, "2027-01-12");
  assert.strictEqual(at("2026-12-29", "monthly", now).due, "2027-01-29");
  assert.strictEqual(at("2026-12-29", "yearly", now).due, "2027-12-29");
});
test("ticked early, it still moves one step, and keeps its time", () => {
  assert.strictEqual(at("2027-01-10T08:30", "weekly", "2026-12-29T09:00").due, "2027-01-17T08:30");
});
test("ticked late, it skips the dates that have passed", () => {
  assert.strictEqual(at("2026-10-05", "monthly", "2026-12-29T09:00").due, "2027-01-05");
  assert.strictEqual(at("2026-12-28", "daily", "2026-12-29T09:00").due, "2026-12-29");
  assert.strictEqual(at("2026-12-28T08:00", "daily", "2026-12-29T09:00").due, "2026-12-30T08:00");
});
test("the 31st comes back after a short month", () => {
  const feb = at("2027-01-31", "monthly", "2027-01-31T09:00");
  assert.deepStrictEqual(feb, { due: "2027-02-28", day: 31 });
  assert.deepStrictEqual(at(feb.due, "monthly", "2027-02-28T09:00", feb.day), { due: "2027-03-31", day: undefined });
});
test("29 February comes back in a leap year", () => {
  let t = { due: "2028-02-29", day: undefined };
  for (const y of [2028, 2029, 2030, 2031]) t = at(t.due, "yearly", y + "-03-01T09:00", t.day);
  assert.strictEqual(t.due, "2032-02-29");
});
test("a date the person picked isn't pulled to an old day of the month", () => {
  assert.strictEqual(at("2027-03-10", "monthly", "2027-03-10T09:00", 31).due, "2027-04-10");
});

console.log(passed + " passed");
