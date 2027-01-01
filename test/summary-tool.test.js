// tools/summary.js, what the Claude skill for course summaries updates a question bank's copy with, on a real clone of a made-up
// data repo: `node test/summary-tool.test.js`.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const M = require("../src/material.js");
const { main } = require("../tools/summary.js");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "summary-tool-")), AT = "banks/rivers/material.json";
const git = (at, ...args) => execFileSync("git", ["-C", at, "-c", "init.defaultBranch=main", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const SUMMARY = `2 Jan 2027 · @Dana

# Chapter 1 – Springs

A **spring** is where a river starts.

## The source

Water comes up.

# Chapter 2 – Deltas (not taught yet)

## Silt

It settles.

# Glossary

| Term | Definition | Chapter |
| --- | --- | --- |
| Spring | where water comes up | Chapter 1 |
| Silt | fine mud | Chapter 2 |
| Delta | the land at a river's mouth | Chapter 2 |
`;
let n = 0;
// A bank with that summary in it, a person's marks on its terms, and an explanation that rests on chapter 2.
function start() {
  const hub = path.join(dir, "hub" + ++n), repo = path.join(dir, "clone" + n);
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q", "--bare", hub]);
  git(dir, "clone", "-q", hub, repo);
  git(repo, "config", "user.name", "Dana");
  git(repo, "config", "user.email", "dana@example.org");
  const m = M.blank();
  M.addTo(m, "Rivers", M.fromMarkdown(SUMMARY).slice(1));
  const id = (name) => Object.keys(m.terms).find((k) => m.terms[k].w[0] === name), part = (t) => Object.keys(m.parts).find((k) => m.parts[k].t.includes(t));
  m.terms[id("Spring")].src = { is: "in", at: "Lecture 1" };
  m.terms[id("Silt")].off = "mark";
  const s = { repo, m, id, part, put(files, words) {
    for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), JSON.stringify(v, null, 1) + "\n"); }
    git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", words); git(repo, "push", "-q", "origin", "HEAD:main");
  } };
  s.put({
    "task-center.json": { format: 1 },
    "tasks/items.json": { "exam-r": { type: "exam", title: "Exams", course: "Rivers" }, "exam-h": { type: "exam", title: "Exams", course: "Hills" }, a: { title: "Read" } },
    "tasks/practice.json": { "b:rivers": { exam: "exam-r" } },
    "banks/rivers/questions.json": { info: { bank: { name: "Rivers midterms" } }, questions: { q1: { t: "Where?", o: ["a", "b"] } } },
    "banks/rivers/proposals.json": { me: {}, claude: {}, whys: { q1: { text: `See [[silt|${id("Silt")}]].`, by: "claude", from: [part("Deltas"), part("Silt")] } } },
    [AT]: m,
  }, "start");
  s.run = (what, text, ...flags) => {
    const f = path.join(dir, "summary.md");
    fs.writeFileSync(f, text || "");
    return main([what, f, "--repo", repo, "--bank", "rivers", "--doc", "d1", ...flags]);
  };
  s.now = (f = AT) => { git(repo, "fetch", "-q"); return JSON.parse(git(repo, "show", "origin/main:" + f)); };
  s.names = (map) => { const f = path.join(dir, "names.json"); fs.writeFileSync(f, JSON.stringify(map)); return ["--renamed", f]; };
  return s;
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const says = (re) => (e) => re.test(e.message);

test("find says which courses have an exam page, and which of them have course material", async () => {
  const got = await start().run("find");
  assert.deepStrictEqual(got.exams, [{ id: "exam-r", course: "Rivers", banks: ["rivers"] }, { id: "exam-h", course: "Hills", banks: [] }]);
  assert.deepStrictEqual(got.banks, [{ id: "rivers", name: "Rivers midterms", exam: "exam-r", docs: [{ id: "d1", name: "Rivers", chapters: 3, terms: 3 }] }]);
});
test("the same summary changes nothing, and its date line isn't a chapter", async () => {
  const s = start(), got = await s.run("write", SUMMARY);
  assert.deepStrictEqual([got.written, got.stop, got.parts.added, got.parts.changed], [false, [], [], []]);
});
test("new words and terms go in, and ids, marks and sources stay", async () => {
  const s = start(), before = s.now("banks/rivers/proposals.json"), text = SUMMARY.replace("Water comes up.", "Water comes up from rock.").replace("| Delta |", "| Meander | a bend | Chapter 1 |\n| Delta |");
  const look = await s.run("check", text);
  assert.strictEqual(look.written, false);
  assert.ok(!Object.values(s.now().terms).some((x) => x.w[0] === "Meander"), "check writes nothing");
  const got = await s.run("write", text), m = s.now();
  assert.deepStrictEqual([got.written, got.terms.added.map((x) => x.name), got.parts.changed.map((x) => x.name)], [true, ["Meander"], ["The source", "Glossary"]]);
  assert.deepStrictEqual([m.terms[s.id("Spring")].src, m.terms[s.id("Silt")].off], [{ is: "in", at: "Lecture 1" }, "mark"]);
  assert.deepStrictEqual(s.now("banks/rivers/proposals.json"), before);
  assert.strictEqual(git(s.repo, "log", "-1", "--format=%an", "origin/main").trim(), "Dana");
  assert.strictEqual((await s.run("write", text)).written, false, "a second time there's nothing to do");
});
test("a correction made in the app stays, and a new wording in the summary goes in", async () => {
  const s = start(), id = s.id("Spring");
  M.setDef(s.m, id, "where groundwater comes up");
  s.m.terms[id].src = { is: "in", at: "Lecture 2" };
  s.put({ [AT]: s.m }, "corrected");
  const got = await s.run("write", SUMMARY.replace("fine mud", "very fine mud")), m = s.now();
  assert.deepStrictEqual(got.kept, [{ id, name: "Spring", app: "where groundwater comes up", summary: "where water comes up" }]);
  assert.deepStrictEqual([m.terms[id].def, m.terms[id].src.at, m.terms[s.id("Silt")].def], ["where groundwater comes up", "Lecture 2", "very fine mud"]);
  assert.ok(JSON.stringify(m.parts).includes("where groundwater comes up"), "in its glossary too");
});
test("a term that's in the glossary twice stops it", async () => {
  const s = start(), got = await s.run("write", SUMMARY + "| Silt | mud that settles | Chapter 2 |\n");
  assert.deepStrictEqual([got.written, got.twice], [false, [{ name: "Silt", defs: ["fine mud", "mud that settles"] }]]);
  assert.match(got.stop.join(), /twice/);
});
test("terms go only when that was meant", async () => {
  const s = start(), text = SUMMARY.replace(/\| Delta .*\n/, ""), got = await s.run("write", text);
  assert.deepStrictEqual([got.written, got.terms.removed.map((x) => x.name)], [false, ["Delta"]]);
  assert.strictEqual((await s.run("write", text, "--removals", "1")).written, true);
});
test("a chapter that was renamed keeps what rests on it once its new name is given", async () => {
  const s = start(), id = s.part("Deltas"), text = SUMMARY.replace("Chapter 2 – Deltas (not taught yet)", "Chapter 2 – River mouths"), got = await s.run("write", text);
  assert.strictEqual(got.written, false);
  assert.strictEqual(got.broken.length, 1);
  const fixed = await s.run("write", text, ...s.names({ [id]: "Chapter 2 – River mouths" })), m = s.now();
  assert.deepStrictEqual([fixed.written, fixed.broken, fixed.parts.added, fixed.parts.removed], [true, [], [], []]);
  assert.strictEqual(m.parts[id].t, "Chapter 2 – River mouths");
  assert.strictEqual(m.parts[s.part("Silt")].t, "Silt");
  await assert.rejects(s.run("check", text, ...s.names({ [id]: "No such chapter" })), says(/the summary has no/));
});
test("an empty file, and a bank without course material, are refused", async () => {
  const s = start();
  assert.match((await s.run("write", "", "--removals", "9")).stop.join(), /no chapters/);
  await assert.rejects(main(["write", path.join(dir, "summary.md"), "--repo", s.repo, "--bank", "hills", "--doc", "d1"]), says(/no course material/));
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); console.log("ok   " + name); } catch (e) { console.log("FAIL " + name + "\n" + e.stack); process.exitCode = 1; }
  }
  fs.rmSync(dir, { recursive: true, force: true });
})();
