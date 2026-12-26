// What answering a suggestion of the Claude skills writes:
// `node test/skills.test.js`. The skills read it, so the shapes are fixed.
const assert = require("assert");
const { canAnswer, taskFrom, turnedDown } = require("../src/skills.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message.replace(/\n/g, "\n    ")); }
}
const isMoodleUrl = (u) => /^https:\/\/moodle\./.test(u || "");
const quiz = { id: "q7", type: "quiz", title: "Unit quiz 5", course: "Physics", due: "2027-01-15T20:00", url: "https://moodle.example.edu/7", label: "Physics Unit quiz 5" };

test("only a new task can be answered here", () => {
  assert.ok(canAnswer(quiz, false));
  assert.ok(!canAnswer(quiz, true), "a task with that id is here already");
  for (const x of [{ title: "" }, { type: "" }, { type: "exam" }, { oldDue: "2027-01-12" }, { label: "Calendar: Unit quiz 5" }, { label: "📅 calendar: Unit quiz 5" }, { label: "Short name for Physics?" }])
    assert.ok(!canAnswer({ ...quiz, ...x }, false), JSON.stringify(x));
});
test("Add keeps every field but the offer's own", () => {
  const x = { ...quiz, found: "2026-12-28", module: "quiz", courseId: "12", opens: "2027-01-10", later: { any: 1 } };
  assert.deepStrictEqual(taskFrom(x, "2026-12-29", isMoodleUrl), {
    type: "quiz", title: "Unit quiz 5", course: "Physics", due: "2027-01-15T20:00", url: "https://moodle.example.edu/7", module: "quiz", courseId: "12", opens: "2027-01-10", later: { any: 1 },
    status: "active", added: "2026-12-29", tab: "university", source: "moodle",
  });
});
test("a task from mail stays one, and a lecture is always Moodle's", () => {
  const mail = taskFrom({ id: "m", type: "bill", title: "Pay", tab: "other", source: "email", url: "https://moodle.example.edu/" }, "2026-12-29", isMoodleUrl);
  assert.deepStrictEqual([mail.source, mail.tab], ["email", "other"]);
  assert.strictEqual(taskFrom({ id: "b", type: "task", title: "Call" }, "2026-12-29", isMoodleUrl).source, "email");
  assert.strictEqual(taskFrom({ id: "l", type: "lecture", title: "Lecture 3", url: "https://video.example.edu/3" }, "2026-12-29", isMoodleUrl).source, "moodle");
});
test("turning one down isn't taken for removing a task", () => {
  assert.deepStrictEqual(turnedDown(quiz, "2026-12-29"), { course: "Physics", type: "quiz", title: "Unit quiz 5", url: "https://moodle.example.edu/7", due: "2027-01-15T20:00", skipped: "2026-12-29", reason: "turned down in the app" });
});
console.log(passed + " passed");
