// What quick add makes of a typed line: `node test/quickadd.test.js`.
const assert = require("assert");
const { parse } = require("../src/quickadd.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const NOW = new Date("2026-12-29T09:10"); // a Tuesday
const is = (text, title, date, time = "") => assert.deepStrictEqual(parse(text, NOW), { title, date, time }, text);

test("English days and times", () => {
  is("Dentist Tuesday 10:30", "Dentist", "2027-01-05", "10:30");
  is("dentist on Friday at 5pm", "dentist", "2027-01-01", "17:00");
  is("Call the bank tomorrow", "Call the bank", "2026-12-30");
  is("tomorrow 8am run", "run", "2026-12-30", "08:00");
  is("Pay rent in 3 days", "Pay rent", "2027-01-01");
  is("Pay rent in a week", "Pay rent", "2027-01-05");
  is("Essay by Thu, 12:00", "Essay", "2026-12-31", "12:00");
});
test("Hebrew days and times", () => {
  is("רופא שיניים ביום שלישי ב-10:30", "רופא שיניים", "2027-01-05", "10:30");
  is("כביסה מחר", "כביסה", "2026-12-30");
  is("לשלם שכירות בעוד שבועיים", "לשלם שכירות", "2027-01-12");
  is("פגישה ביום ג׳ בשעה 9", "פגישה", "2027-01-05", "09:00");
  is("קניות בשבת", "קניות", "2027-01-02");
  is("להגיש עבודה עד יום חמישי", "להגיש עבודה", "2026-12-31");
  is("יום הולדת לדנה ב-5 בינואר", "יום הולדת לדנה", "2027-01-05");
});
test("dates, with the day first and the next one that comes", () => {
  is("Rent 1/2", "Rent", "2027-02-01");
  is("Rent 31/12", "Rent", "2026-12-31");
  is("Party 5 Jan", "Party", "2027-01-05");
  is("Party March 3rd, 2028", "Party", "2028-03-03");
  is("Trip 14/08/27", "Trip", "2027-08-14");
});
test("a time alone is today, or tomorrow once it has passed", () => {
  is("Gym 18:00", "Gym", "2026-12-29", "18:00");
  is("Gym 7:00", "Gym", "2026-12-30", "07:00");
});
test("what isn't a date stays in the title", () => {
  for (const text of ["Buy sun cream", "Read chapter 3", "Watch Friday's game", "Room 31/31", "Ratio 25:70", "לסיים פרק ראשון", "Tomorrow", "שיחה עם שני", "Maybe march"]) is(text, text, "");
});

console.log(passed + " passed");
