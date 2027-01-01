// Reads and changes the tasks from a command line, for a Claude skill that
// keeps the same list as the app: the private data repo (src/sync.js) in, one
// commit out. --repo is a clone of it, a whole one; git does the talking, so
// this never sees a token, and the clone's own files and branch aren't touched.
//
//   TZ=Asia/Jerusalem node tools/tasks.js read --repo ../task-center-data
//       { head, items, awaiting, skipped, past, exams, run }: each item as the
//       app shows it (the person's edits on top) with `id`, `done`, `can`
//       (what "done" does) and, where an edit changed them, `stored`
//   ... get items/a1 --repo <clone>      one stored doc, or a whole collection
//   ... apply changes.json --repo <clone> [--dry] [--removals n]
//       { "from": "<head from read>", "ops": [...] }; "-" reads it from stdin
//
// An op is { op, path, data } with `set` (a new doc), `merge` (fields laid over
// the doc, nested ones too, { "__delete__": true } takes one away) or `delete`;
// or { op, id } with `done`, `undone` or `remove`, which do what the app's
// checkbox and Remove do. `done` can carry `at`, when it was really done, for a
// change that had to wait. All of them are written, or none.
//
// What changed in the repo after `from` is merged as the app does it
// (merge.js), and there the other side wins: a field the person changed
// meanwhile stays theirs, and a task they changed isn't removed. `kept` in the
// answer names the ops that lost.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const merge = require("../src/merge.js");
const repeat = require("../src/repeat.js");
const guard = require("../src/keel/syncguard.js");
const { isLesson } = require("../src/lessons.js");

// store.js is a browser file, which puts itself on window.
global.window = global.window || {};
require("../src/store.js");
const tidy = window.TaskCenter.tidy;

const FORMAT = 1, MARK = "task-center.json"; // as in src/sync.js
const COLLECTIONS = Object.keys(tidy({}));
const stop = (message) => { throw Object.assign(new Error(message), { plain: true }); };
const plain = merge.plain;

// ---- The data repo, through git ----
function clone(dir) {
  if (!dir || !fs.existsSync(dir)) stop("--repo has to be a clone of the data repo");
  let branch = "main";
  const git = (args, { input, env, may } = {}) => {
    const r = spawnSync("git", ["-C", dir, ...args], { input, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env } });
    if (r.error) throw r.error;
    if (r.status && !may) stop("git " + args.join(" ").slice(0, 80) + " failed: " + (r.stderr || "").trim().slice(0, 400));
    return r.status ? null : r.stdout;
  };
  const head = async () => {
    git(["fetch", "-q", "origin", branch]);
    return git(["rev-parse", "FETCH_HEAD"]).trim();
  };
  return {
    git,
    async open() {
      const at = git(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], { may: true });
      if (at) branch = at.trim().replace("refs/remotes/origin/", "");
    },
    head,
    async at(sha) {
      if (git(["cat-file", "-e", sha + "^{commit}"], { may: true }) === null) stop("there's no commit " + sha + " in " + dir + ": read again");
      const names = new Set(git(["ls-tree", "-r", "--name-only", sha]).split("\n"));
      const json = (f) => (names.has(f) ? JSON.parse(git(["show", sha + ":" + f]) || "{}") : undefined);
      guard.guardFormat((json(MARK) || {}).format, FORMAT, "tools/tasks.js");
      return tidy(Object.fromEntries(COLLECTIONS.map((c) => [c, json("tasks/" + c + ".json")])));
    },
    // One commit on exactly `parent`. The push is refused if the branch has moved.
    async commit(files, parent, message = "Update tasks (Claude)") {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tasks-")), env = { GIT_INDEX_FILE: path.join(tmp, "index") };
      try {
        git(["read-tree", parent], { env });
        for (const f of files) git(["update-index", "--add", "--cacheinfo", "100644," + git(["hash-object", "-w", "--stdin"], { input: f.text }).trim() + "," + f.path], { env });
        const who = git(["config", "user.email"], { may: true }) ? [] : ["-c", "user.name=Claude", "-c", "user.email=claude@noreply.invalid"];
        const sha = git([...who, "commit-tree", git(["write-tree"], { env }).trim(), "-p", parent, "-m", message]).trim();
        try { git(["push", "-q", "origin", sha + ":refs/heads/" + branch]); }
        catch (e) {
          const now = await head();
          if (now !== sha) throw now === parent ? e : Object.assign(e, { moved: true });
        }
        return sha;
      } finally { fs.rmSync(tmp, { recursive: true }); }
    },
  };
}

// ---- A task as the app shows it (eff, isDone and movesOn in src/tasks.js) ----
const day = (d) => d.toLocaleDateString("en-CA");
const parse = (d) => {
  const [a, b] = d.split("T"), [y, m, dd] = a.split("-").map(Number), [h, mi] = (b || "23:59").split(":").map(Number);
  return new Date(y, m - 1, dd, h, mi);
};
function shown(raw) {
  const x = { ...raw };
  const lay = (m) => {
    if (!plain(m)) return;
    for (const k of Object.keys(m)) {
      if (k === "for" || k === "id") continue;
      if (k === "info") x.info = { ...(raw.info || {}), ...(m.info || {}) };
      else if (m[k] === null) delete x[k];
      else x[k] = m[k];
    }
  };
  lay(raw.mine);
  if (raw.mineWeek && raw.mineWeek.for === (raw.due || "")) lay(raw.mineWeek);
  if (raw.type === "exam") x.type = "exam";
  return x;
}
const sourceOf = (r) => r.source || (["idleon", "other"].includes(r.tab) || /^b/.test(r.tab || "") || (r.category === "misc" && !["lecture", "recitation"].includes(r.type)) ? "chat" : "moodle");
const isOwn = (r) => r.type !== "exam" && (r.mine || {}).type !== "exam" && !r.weeklyFor && sourceOf(r) !== "moodle";
// Idleon's dailies and weeklies clear themselves: since when a tick counts.
function since(x, run, now) {
  if (x.tab !== "idleon") return null;
  if (x.cat === "daily") {
    const at = [x.resetUTC, (run || {}).idleonReset].find((t) => /^\d\d:\d\d$/.test(t || "")) || "13:28", d = new Date(now);
    d.setUTCHours(...at.split(":").map(Number), 0, 0);
    if (d > now) d.setUTCDate(d.getUTCDate() - 1);
    return d;
  }
  if (x.repeat !== "weekly" || !x.due) return null;
  const d = parse(x.due);
  while (d < now) d.setDate(d.getDate() + 7);
  d.setDate(d.getDate() - 7);
  return d;
}
function look(docs, id, now) {
  const raw = docs.items[id], x = shown(raw), tick = docs.ticks[id], from = since(x, docs.meta.run, now);
  if (from && x.repeat === "weekly" && x.cat !== "daily") {
    // The date it's due next: a passed one has moved on a week at a time.
    const to = new Date(from);
    to.setDate(to.getDate() + 7);
    x.due = day(to) + x.due.slice(10);
  }
  const exam = x.type === "exam", moves = !from && repeat.EVERY.includes(x.repeat) && !!x.due && isOwn(raw);
  const locked = !!x.waitingFor || (!!x.opens && !["lecture", "recitation"].includes(x.type) && parse(x.opens) > now);
  return {
    done: !exam && !!(raw.moodleDone || (tick && (!from || new Date(tick.at || 0) >= from))),
    can: exam ? "nothing" : raw.moodleDone ? "submitted" : locked ? "locked" : moves ? "next date" : "tick",
    x,
  };
}

function view(docs, head, now) {
  // The Welcome board's tasks show how the app works, so they aren't the person's.
  const items = Object.keys(docs.items).filter((id) => !isLesson(docs.items[id])).sort().map((id) => {
    const raw = docs.items[id], { x, done, can } = look(docs, id, now), stored = {};
    for (const k of new Set([...Object.keys(raw), ...Object.keys(x)])) if (k !== "info" && !merge.same(raw[k], x[k])) stored[k] = raw[k] === undefined ? null : raw[k];
    delete x.mine;
    delete x.mineWeek;
    return { id, done, can, ...x, ...(Object.keys(stored).length ? { stored } : {}) };
  });
  const { awaiting, skipped, past, exams, meta } = docs;
  return { head, items, awaiting, skipped, past, exams, run: meta.run || {} };
}

// ---- Changes ----
function lay(doc, data) {
  const out = { ...doc };
  for (const k of Object.keys(data)) {
    const v = data[k];
    if (plain(v) && v.__delete__ === true) delete out[k];
    else out[k] = plain(v) ? lay(plain(out[k]) ? out[k] : {}, v) : v;
  }
  return out;
}
const eventsOf = (doc) => (Array.isArray(doc.sittings) ? doc.sittings : []).map((s) => s.eventId).filter(Boolean);
// What the calendar holds of a task, written as tasks.js's calSig writes it.
const savedByMe = (doc) => !!doc.calAsked && doc.calAsked.by === "me";
const calendarOf = (x) => JSON.stringify([x.title, x.course, x.type, x.due || "", 0]);

function change(docs, op, now) {
  const next = { ...docs }, put = (c, id, v) => {
    next[c] = { ...next[c] };
    if (v === undefined) delete next[c][id];
    else next[c][id] = v;
  };
  const what = op.op + " " + (op.path || op.id);
  if (["done", "undone", "remove"].includes(op.op)) {
    if (op.op === "done" && op.at !== undefined) {
      const at = new Date(op.at);
      if (typeof op.at !== "string" || !(at <= now)) stop(what + ": at has to be a time that has passed");
      now = at;
    }
    const { id } = op, raw = Object.hasOwn(docs.items, id) ? docs.items[id] : stop(what + ": there's no such task");
    const { x, can } = look(docs, id, now);
    if (op.op === "remove") {
      if (!(x.type === "prep" && x.examId) && !isLesson(raw)) {
        const evs = eventsOf(raw);
        put("skipped", id, { course: raw.course || "", type: raw.type || "", title: x.title || id, url: raw.url || "", due: raw.due || "", skipped: day(now), reason: "removed from page", eventId: raw.eventId || null, ...(savedByMe(raw) ? { calAsked: raw.calAsked } : {}), ...(evs.length ? { eventIds: evs } : {}) });
      }
      put("items", id);
      put("ticks", id);
    } else if (op.op === "undone") {
      if (can === "next date") stop(what + ": it repeats, so merge the date to go back to");
      put("ticks", id);
    } else if (can === "tick") put("ticks", id, { done: true, at: now.toISOString() });
    else if (can === "next date") {
      const n = repeat.next(raw, now), to = { ...raw, due: n.due, lastDone: day(now) };
      if (n.day) to.repeatDay = n.day;
      else delete to.repeatDay;
      if (raw.subtasks) to.subtasks = Object.fromEntries(Object.entries(raw.subtasks).map(([k, s]) => [k, lay(s, { done: { __delete__: true } })]));
      // An event that repeats is on the next date already, and what Claude is asked to make follows the task.
      if (raw.calAsked && raw.calAsked.by === "claude") to.calAsked = { ...raw.calAsked, due: n.due };
      if ((raw.eventId || savedByMe(raw)) && !raw.calSeries) to.calPending = { from: raw.calPending ? raw.calPending.from : calendarOf(x), at: now.toISOString() };
      put("items", id, to);
    } else stop(what + ": it can't be ticked (" + can + ")");
    return next;
  }
  const m = /^([a-z]+)\/([^/]+)$/.exec(op.path || ""), [, c, id] = m || [];
  if (!m || !COLLECTIONS.includes(c) || id === "__proto__") stop(what + ": not a path like items/a1");
  if (c === "meta" && id !== "run") stop(what + ": only meta/run is the skills', the rest is the app's");
  const old = Object.hasOwn(docs[c], id) ? docs[c][id] : undefined;
  if (op.op === "delete") put(c, id);
  else if (!plain(op.data)) stop(what + ": data has to be an object");
  else if (op.op === "merge") put(c, id, lay(old || {}, op.data));
  else if (op.op === "set") {
    if (old && ["items", "meta"].includes(c)) stop(what + ": it's already there, so merge into it");
    put(c, id, lay({}, op.data));
  } else stop(what + ": the ops are set, merge, delete, done, undone and remove");
  if (c === "items" && next.items[id] && !next.items[id].title) stop(what + ": a task needs a title");
  return next;
}

// The ops whose result isn't what's written, because the repo had moved on.
const lost = (mine, out, ops) => ops.filter((op) => {
  const [c, id] = op.path ? op.path.split("/") : ["items", op.id];
  return !merge.same(mine[c][id], out[c][id]) && (mine[c][id] === undefined || Object.keys(mine[c][id]).some((k) => !merge.same(mine[c][id][k], (out[c][id] || {})[k])));
}).map((op) => op.op + " " + (op.path || op.id));

function fileText(docs) {
  return JSON.stringify(Object.fromEntries(Object.keys(docs).sort().map((id) => [id, docs[id]])), null, 1) + "\n";
}

async function apply(data, { from, ops }, { dry, removals = 0, now }) {
  if (!Array.isArray(ops) || !ops.length) stop("no ops to apply");
  const first = from || (await data.head()), base = await data.at(first);
  const mine = ops.reduce((docs, op) => change(docs, op, now), base);
  const gone = Object.keys(base.items).filter((id) => !mine.items[id]);
  if (guard.tooMany(gone.length, Object.keys(base.items).length) && gone.length > removals)
    stop(gone.length + " tasks would be removed. If the person asked for that, add --removals " + gone.length);
  for (let n = 1; ; n++) {
    const head = await data.head(), there = head === first ? base : await data.at(head);
    const out = tidy(head === first ? mine : merge.all(base, there, mine));
    const changed = COLLECTIONS.filter((c) => !merge.same(out[c], there[c]));
    const diff = changed.flatMap((c) => [...new Set([...Object.keys(there[c]), ...Object.keys(out[c])])].filter((id) => !merge.same(there[c][id], out[c][id]))
      .map((id) => ({ path: c + "/" + id, was: there[c][id] || null, is: out[c][id] || null })));
    const answer = { changed: diff, kept: lost(mine, out, ops) };
    if (dry || !changed.length) return { head, written: false, ...answer };
    try {
      const commit = await data.commit(changed.map((c) => ({ path: "tasks/" + c + ".json", text: fileText(out[c]) })), head);
      return { head: commit, written: true, ...answer };
    } catch (e) {
      if (!e.moved || n >= 5) throw e;
    }
  }
}

async function main(args, { open = clone, now = new Date() } = {}) {
  const flag = (name) => { const n = args.indexOf(name); return n < 0 ? undefined : args[n + 1]; };
  const [what, arg] = args, data = open(flag("--repo"));
  if (!["read", "get", "apply"].includes(what)) stop("say read, get or apply");
  await data.open();
  if (what === "apply") {
    const given = JSON.parse(fs.readFileSync(arg === "-" ? 0 : arg, "utf8"));
    return apply(data, given, { dry: args.includes("--dry"), removals: Number(flag("--removals")) || 0, now });
  }
  const head = await data.head(), docs = await data.at(head);
  if (what === "read") return view(docs, head, now);
  const [c, id] = (arg || "").split("/");
  if (!COLLECTIONS.includes(c)) stop("get needs a collection or a path like items/a1");
  if (c === "meta") delete docs.meta.groups; // the keys to the person's group boards, never for a chat
  return id ? docs[c][id] || null : docs[c];
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (out) => process.stdout.write(JSON.stringify(out, null, 1) + "\n"),
    (e) => { console.error(e.plain || e.kind ? e.message : e.stack); process.exitCode = 1; });
}

module.exports = { main, clone };
