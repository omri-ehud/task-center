// Tasks to and from other apps' files: `node test/formats.test.js`. Every
// file here is made up.
process.env.TZ = "Asia/Jerusalem";
const assert = require("assert");
const zlib = require("zlib");
const { write, read, decode, unzip } = require("../src/formats.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}
const NOW = new Date("2026-12-29T09:10"); // a Tuesday
const from = (text) => read(text, { now: NOW });
const TASKS = [
  { id: "a1", title: "להחזיר ספר, \"דחוף\"; היום", due: "2026-12-31", category: "סידורים", tags: ["errand", "ספרייה"], note: "קומה 2\nליד הכניסה", url: "https://example.com/a?b=1,2" },
  { id: "a2", title: "Pay rent", due: "2027-01-31T09:30", repeat: "monthly", prio: 1, category: "Home", subs: [{ title: "Check the amount", done: true }, { title: "לשלוח אישור", done: false }] },
  { id: "a3", title: "=HYPERLINK(\"https://example.com\")", board: "Other tasks" },
  { id: "a4", title: "-5 degrees", done: true },
];

test("a spreadsheet brings every task back as it was", () => {
  const text = write.sheet(TASKS), got = from(text);
  assert.strictEqual(text[0], "\ufeff");
  assert.strictEqual(got.from, "sheet");
  assert.deepStrictEqual(got.tasks, TASKS.map(({ id, ...t }) => t));
  assert.deepStrictEqual(got.lost, {});
});
test("no cell of a spreadsheet starts as a formula", () => {
  for (const bad of ["=1+1", "+1", "-1", "@x", "\t=1", "＝1", "'=1"]) {
    const text = write.sheet([{ title: bad, note: bad, category: bad }]);
    assert.ok(!/(^|,)"[=+\-@\t＝]/m.test(text.split("\r\n")[1]), text);
    assert.strictEqual(from(text).tasks[0].category, bad.trim());
  }
});
test("a spreadsheet saved by Excel, in Hebrew, with dates either way round", () => {
  const got = from("משימה;תאריך;שעה;הערות\r\nרופא;31/12/2026;10:30;להביא הפניה\r\nבנק;1/2/2027;;\r\n");
  assert.deepStrictEqual(got.tasks, [{ title: "רופא", due: "2026-12-31T10:30", note: "להביא הפניה" }, { title: "בנק", due: "2027-02-01" }]);
  assert.strictEqual(got.dayFirst, true);
  const us = from("Subject,Start Date,Start Time\nCall,12/31/2026,5:00 PM\nPay,1/2/2027,\n");
  assert.deepStrictEqual(us.tasks.map((t) => t.due), ["2026-12-31T17:00", "2027-01-02"]);
  const bad = from("Title,Date\nX,someday\n");
  assert.deepStrictEqual([bad.tasks, bad.lost], [[{ title: "X", note: "someday" }], { dates: 1 }]);
});
test("Hebrew saved the old way, and as UTF-16", () => {
  assert.strictEqual(decode(Uint8Array.from([0xf9, 0xec, 0xe5, 0xed])), "שלום");
  assert.strictEqual(decode(Uint8Array.from([0xff, 0xfe, 0xe9, 0x05])), "\u05e9");
  assert.strictEqual(decode(new TextEncoder().encode("שלום")), "שלום");
});

test("a calendar has one event for each dated task, in lines short enough", () => {
  const text = write.calendar(TASKS, { now: NOW, zone: "Asia/Jerusalem" });
  assert.strictEqual(text.match(/BEGIN:VEVENT/g).length, 2);
  for (const l of text.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75, l);
  assert.ok(text.includes("DTSTART;TZID=Asia/Jerusalem:20270131T093000"));
  assert.ok(text.includes("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1"));
  const got = from(text);
  assert.strictEqual(got.from, "calendar");
  assert.deepStrictEqual(got.tasks.map((t) => [t.id, t.title, t.due, t.repeat]), [["a1", TASKS[0].title, "2026-12-31", undefined], ["a2", "Pay rent", "2027-01-31T09:30", "monthly"]]);
});
test("a calendar's own zones, reminders, and events that can't be tasks", () => {
  const ev = (...l) => ["BEGIN:VEVENT", ...l, "END:VEVENT"];
  const got = from(["BEGIN:VCALENDAR",
    ...ev("SUMMARY:Lab report\\, part 2 is due", "DTSTART:20261231T215900Z", "CATEGORIES:Physics", "BEGIN:VALARM", "DESCRIPTION:no", "END:VALARM"),
    ...ev("SUMMARY:Call", "DTSTART;TZID=America/New_York:20270105T090000"),
    ...ev("SUMMARY:Odd zone", "DTSTART;TZID=Israel Standard Time:20270105T090000"),
    ...ev("SUMMARY:Gym", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=WEEKLY;BYDAY=MO,TH"),
    ...ev("SUMMARY:Off", "STATUS:CANCELLED", "DTSTART:20270105T090000Z"),
    "BEGIN:VTODO", "SUMMARY:Read", "DUE;VALUE=DATE:20270106", "STATUS:COMPLETED", "END:VTODO", "END:VCALENDAR"].join("\r\n"));
  assert.deepStrictEqual(got.tasks, [
    { title: "Lab report, part 2 is due", due: "2026-12-31T23:59", category: "Physics" }, { title: "Call", due: "2027-01-05T16:00" },
    { title: "Odd zone", due: "2027-01-05T09:00" }, { title: "Gym", due: "2027-01-04" }, { title: "Read", due: "2027-01-06", done: true }]);
  assert.deepStrictEqual(got.lost, { reminders: 1, repeats: 1 });
});

test("Todoist: there and back, without what's done", () => {
  const got = from(write.todoist(TASKS));
  assert.strictEqual(got.from, "todoist");
  const [none, rent, book] = [got.tasks.find((t) => /HYPER/.test(t.title)), got.tasks.find((t) => t.title === "Pay rent"), got.tasks.find((t) => t.category === "סידורים")];
  assert.strictEqual(got.tasks.length, 3);
  assert.strictEqual(none.title, TASKS[2].title);
  assert.deepStrictEqual(rent, { title: "Pay rent", due: "2027-01-31T09:30", repeat: "monthly", prio: 1, category: "Home", subs: [{ title: "לשלוח אישור", done: false }] });
  assert.deepStrictEqual([book.title, book.due, book.tags], [TASKS[0].title, "2026-12-31", ["errand", "ספרייה"]]);
});
test("Todoist's own dates, comments and deep subtasks", () => {
  const got = from("TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\ntask,Gym @health,,4,1,,,every monday at 18:00,en,\ntask,Trip,,2,1,,,5 Jan,en,\ntask,Pack,,4,2,,,,,\ntask,Socks,,4,3,,,tomorrow,en,\nnote,a comment,,,,,,,,\n,,,,,,,,,\ntask,Odd,,4,1,,,every 3rd friday,en,\n");
  assert.deepStrictEqual(got.tasks, [
    { title: "Gym", due: "2027-01-04T18:00", repeat: "weekly", tags: ["health"] },
    { title: "Trip", due: "2027-01-05", prio: 2, subs: [{ title: "Pack", done: false }, { title: "Socks", done: false }] },
    { title: "Odd", note: "every 3rd friday" }]);
  assert.deepStrictEqual(got.lost, { comments: 1, subdates: 1, dates: 1 });
});
test("TickTick's backup, with its lines before the table", () => {
  const H = '"Folder Name","List Name","Title","Kind","Tags","Content","Is Check list","Start Date","Due Date","Reminder","Repeat","Priority","Status","Created Time","Completed Time","Order","Timezone","Is All Day","Is Floating","Column Name","Column Order","View Mode","taskId","parentId"';
  const row = (o) => H.split(",").map((h) => '"' + (o[h.slice(1, -1)] || "") + '"').join(",");
  const got = from(['"Date: 2026-12-29+0000"', '"Version: 7.1"', '"Status: \n0 Normal\n1 Completed\n2 Archived"', H,
    row({ Title: "דוח", "List Name": "Lab", Tags: "a, b", "Due Date": "2026-12-30T22:00:00+0000", Timezone: "Asia/Jerusalem", "Is All Day": "true", Priority: "5", Status: "0", taskId: "1", Repeat: "FREQ=WEEKLY;INTERVAL=1" }),
    row({ Title: "Part", "List Name": "Lab", Status: "1", taskId: "2", parentId: "1" }),
    row({ Title: "Shop", Content: "▫Milk\n▪Eggs", "Is Check list": "Y", "Due Date": "2026-12-30T08:00:00+0000", "Is All Day": "false", Status: "0", taskId: "3" })].join("\n"));
  assert.strictEqual(got.from, "ticktick");
  assert.deepStrictEqual(got.tasks, [
    { title: "דוח", due: "2026-12-31", repeat: "weekly", prio: 1, category: "Lab", tags: ["a", "b"], subs: [{ title: "Part", done: true }] },
    { title: "Shop", due: "2026-12-30T10:00", subs: [{ title: "Milk", done: false }, { title: "Eggs", done: true }] }]);
});
test("Google Tasks and Trello", () => {
  const g = from(JSON.stringify({ kind: "tasks#taskLists", items: [{ title: "Home", items: [{ id: "1", title: "Clean", due: "2027-01-02T00:00:00.000Z", status: "needsAction", notes: "all" }, { id: "2", parent: "1", title: "Kitchen", status: "completed" }, { id: "3", title: "Gone", deleted: true }] }] }));
  assert.deepStrictEqual([g.from, g.tasks], ["google", [{ title: "Clean", due: "2027-01-02", note: "all", category: "Home", subs: [{ title: "Kitchen", done: true }] }]]);
  const t = from(JSON.stringify({ name: "B", lists: [{ id: "l", name: "Doing" }], checklists: [{ idCard: "c", checkItems: [{ name: "One", state: "complete" }] }], cards: [{ id: "c", name: "Card", desc: "d", idList: "l", due: "2027-01-02T10:00:00.000Z", url: "javascript:alert(1)", labels: [{ name: "Red" }, { name: "" }], badges: { comments: 2 } }, { name: "Old", closed: true, idList: "l" }] }));
  assert.deepStrictEqual([t.from, t.tasks, t.lost], ["trello", [{ title: "Card", due: "2027-01-02T12:00", category: "Doing", tags: ["Red"], note: "d\njavascript:alert(1)", subs: [{ title: "One", done: true }] }], { comments: 1 }]);
});

test("a checklist, Markdown or plain, there and back", () => {
  for (const md of [true, false]) {
    const got = from(write.list(TASKS, { md }));
    assert.strictEqual(got.from, "list");
    assert.deepStrictEqual(got.tasks.find((t) => t.title === "Pay rent"), { title: "Pay rent", due: "2027-01-31T09:30", category: "Home", subs: TASKS[1].subs });
    assert.strictEqual(got.tasks.find((t) => t.title === TASKS[3].title).done, true);
    assert.strictEqual(got.tasks.length, 4);
  }
});
test("a pasted list, as people type it", () => {
  const got = from("קניות:\n\n1. חלב מחר\n2) Bread, eggs\n• Dentist Tuesday 10:30\n   - bring the card\n# Work\nReport\n---\n");
  assert.deepStrictEqual(got.tasks, [{ title: "חלב", due: "2026-12-30", category: "קניות" }, { title: "Bread, eggs", category: "קניות" }, { title: "Dentist", due: "2027-01-05T10:30", category: "קניות", subs: [{ title: "bring the card", done: false }] }, { title: "Report", category: "Work" }]);
});
test("one column of titles, under its heading", () => {
  assert.deepStrictEqual(from("Title\nMilk, eggs\nBread\n").tasks, [{ title: "Milk, eggs" }, { title: "Bread" }]);
});
test("what isn't a list of tasks is refused", () => {
  for (const [text, why] of [["{\"a\":1}", "unknown"], ["{broken", "unknown"], ["", "empty"], ["BEGIN:VCALENDAR\nEND:VCALENDAR", "empty"]]) assert.throws(() => from(text), new RegExp("^Error: " + why + "$"));
  assert.throws(() => from("{\"__proto__\":{\"cards\":[],\"lists\":[]}}"), /unknown|empty/);
});

// A .zip of { name: text }, packed or stored as it is.
function zip(files, pack = true) {
  const parts = [], index = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), body = pack ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name), head = Buffer.alloc(30), dir = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(pack ? 8 : 0, 8); head.writeUInt16LE(n.length, 26);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(pack ? 8 : 0, 10); dir.writeUInt32LE(body.length, 20); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(at, 42);
    parts.push(head, n, body);
    index.push(dir, n);
    at += 30 + n.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...index, end]));
}
(async () => {
  try {
    for (const pack of [true, false]) {
      const got = await unzip(zip({ "Takeout/משימות/Tasks.json": "שלום", "photo.jpg": "no" }, pack));
      assert.deepStrictEqual(got.map((f) => [f.name, decode(f.bytes)]), [["Takeout/משימות/Tasks.json", "שלום"]]);
    }
    await assert.rejects(unzip(zip({ "a.txt": "x".repeat(3e7) })), /big/);
    await assert.rejects(unzip(new Uint8Array(100)), /unknown/);
    await assert.rejects(unzip(zip({ "a.txt": "hello" }).slice(20)), /unknown/);
    passed++;
    console.log("  ok - a .zip gives its files, and one that's broken or unpacks too big is refused");
  } catch (e) { process.exitCode = 1; console.log("  FAIL - a .zip\n    " + e.message); }
  console.log(passed + " passed");
})();
