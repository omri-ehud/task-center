// Brings a newer version of a course summary into a question bank from a command line, for the Claude skill that writes the
// summaries. --repo is a clone of the data repo, as for tasks.js. It writes material.json alone, in one commit; practice, answers,
// explanations and topics stay as they are.
//
//   node tools/summary.js find --repo ../task-center-data
//       { exams: [{ id, course, banks }], banks: [{ id, name, exam, docs: [{ id, name, chapters, terms }] }] }
//   ... check summary.md --repo <clone> --bank <bank> --doc <doc>     what would change, and `stop`: what has to be put right first
//   ... write summary.md (the same)                                   does it, unless there's something in `stop`
//
//   --renamed <file>   { "<part or term id>": "its name now" }, for a heading or a term that has another name in the new version.
//                      It keeps its id, so what links to it still does. A chapter brings along what's under it
//   --removals <n>     terms that may go, when the summary is meant to lose them
//
// A definition corrected in the app, whose older wording the summary still has, stays corrected, and is in `kept`.
const fs = require("fs");
const M = require("../src/material.js");
const { clone } = require("./tasks.js");

const stop = (message) => { throw Object.assign(new Error(message), { plain: true }); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isIn = (map, id) => Object.prototype.hasOwnProperty.call(map, id);

// What's in the repo at a commit.
function reader(data, sha) {
  const names = data.git(["ls-tree", "-r", "--name-only", sha]).split("\n");
  return { names, json: (f) => (names.includes(f) ? JSON.parse(data.git(["show", sha + ":" + f])) : {}) };
}
function find({ names, json }) {
  const items = json("tasks/items.json"), practice = json("tasks/practice.json");
  const banks = names.flatMap((f) => (/^banks\/([^/]+)\/questions\.json$/.exec(f) || []).slice(1)).map((id) => {
    const m = { ...M.blank(), ...json(`banks/${id}/material.json`) };
    return {
      id, name: json(`banks/${id}/questions.json`).info.bank.name, exam: (practice["b:" + id] || {}).exam || null,
      docs: Object.entries(m.docs).map(([d, x]) => ({ id: d, name: x.name, chapters: M.partsOf(m, d).filter((p) => p.h === 1).length, terms: M.allTerms(m).filter((t) => t.d === d).length })),
    };
  });
  const isExam = (x) => x.type === "exam" || (x.mine || {}).type === "exam";
  return { exams: Object.entries(items).filter(([, x]) => isExam(x)).map(([id, x]) => ({ id, course: (x.mine || {}).course || x.course || x.title, banks: banks.filter((b) => b.exam === id).map((b) => b.id) })), banks };
}

// Each definition a term has had, from the file's history.
function oldDefs(data, sha, file) {
  if (data.git(["rev-parse", "--is-shallow-repository"]).trim() === "true") data.git(["fetch", "-q", "--unshallow", "origin"]);
  const out = new Map();
  for (const c of data.git(["log", "--format=%H", sha, "--", file]).split("\n").filter(Boolean)) {
    const text = data.git(["show", c + ":" + file], { may: true });
    for (const [id, x] of Object.entries(text ? JSON.parse(text).terms : {})) out.set(id, (out.get(id) || new Set()).add(x.def));
  }
  return out;
}

// The line with the date and the writer, which a doc has above its first heading.
const isByline = (p) => !p.t && p.b.length === 1 && p.b[0][0] === "p" && /@/.test(p.b[0][1]) && p.b[0][1].length < 120;
function replaced(was, d, parts, renamed, olds) {
  const from = structuredClone(was), now = structuredClone(was), kept = [];
  for (const [id, name] of Object.entries(renamed)) {
    const at = isIn(from.parts, id) ? "parts" : isIn(from.terms, id) ? "terms" : stop("--renamed: there's no " + id);
    if (from[at][id].d !== d || typeof name !== "string" || !name.trim()) stop("--renamed: " + id + " can't be renamed");
    for (const m of [from, now]) if (at === "parts") m.parts[id].t = name; else m.terms[id].w[0] = name;
  }
  M.addTo(now, was.docs[d].name, parts, d);
  for (const [id, x] of Object.entries(renamed)) if (!isIn(now.parts, id) && !isIn(now.terms, id)) stop("--renamed: the summary has no " + x);
  for (const [id, x] of Object.entries(now.terms)) {
    const old = from.terms[id];
    if (x.d !== d || !old || old.def === x.def || !(olds.get(id) || new Set()).has(x.def)) continue;
    kept.push({ id, name: x.w[0], app: old.def, summary: x.def });
    M.setDef(now, id, old.def);
    if (old.src) now.terms[id].src = old.src;
  }
  return { now, kept };
}

function report(was, now, d, kept, { questions, proposals, removals }) {
  const ids = (k) => [...new Set([...Object.keys(was[k]), ...Object.keys(now[k])])].filter((id) => (was[k][id] || now[k][id]).d === d);
  const nameOf = (m, id) => { const p = m.parts[id], c = M.chapterOf(m, id); return { id, name: p.t, ...(c && c.id !== id ? { chapter: c.t } : {}) }; };
  const parts = { added: [], changed: [], removed: [] }, terms = { added: [], changed: [], removed: [] }, twice = [];
  for (const id of ids("parts")) {
    if (!was.parts[id]) parts.added.push(nameOf(now, id));
    else if (!now.parts[id]) parts.removed.push(nameOf(was, id));
    else if (was.parts[id].t !== now.parts[id].t || !same(was.parts[id].b, now.parts[id].b)) parts.changed.push(nameOf(now, id));
  }
  for (const id of ids("terms")) {
    const a = was.terms[id], b = now.terms[id];
    if (!a) terms.added.push({ id, name: b.w[0], def: b.def });
    else if (!b) terms.removed.push({ id, name: a.w[0] });
    else if (a.def !== b.def) terms.changed.push({ id, name: b.w[0], was: a.def, is: b.def });
  }
  // A name that a new term shares with another one. Two that were both there already are the person's business.
  const all = Object.entries(now.terms).filter(([, x]) => x.d === d && x.off !== "gone");
  for (const { id } of terms.added) {
    const x = now.terms[id], other = all.find(([k, y]) => k !== id && y.w[0].toLowerCase() === x.w[0].toLowerCase());
    if (other) twice.push({ name: x.w[0], defs: [other[1].def, x.def] });
  }
  const before = new Set(M.checkProposals(proposals, questions, was)), broken = M.checkProposals(proposals, questions, now).filter((w) => !before.has(w));
  const gone = terms.removed.filter((x) => was.terms[x.id].off !== "gone").length, stops = [...M.checkMaterial(now)];
  if (!ids("parts").some((id) => now.parts[id] && now.parts[id].h === 1 && now.parts[id].t)) stops.push("The summary has no chapters");
  if (twice.length) stops.push(twice.length + " terms are in the glossary twice (`twice`): leave one row of each in the summary");
  if (gone > removals) stops.push(gone + " terms would go (`terms.removed`): name the renamed ones in --renamed, and if the rest are meant to go, add --removals " + gone);
  if (broken.length) stops.push(broken.length + " explanations rest on a part or a term that isn't there any more (`broken`): name it in --renamed");
  return { stop: stops, kept, twice, broken, parts, terms };
}

async function main(args, { open = clone } = {}) {
  const flag = (name) => { const n = args.indexOf(name); return n < 0 ? undefined : args[n + 1]; };
  const [what, file] = args;
  if (!["find", "check", "write"].includes(what)) stop("say find, check or write");
  const data = open(flag("--repo"));
  await data.open();
  if (what === "find") return find(reader(data, await data.head()));
  const bank = flag("--bank"), d = flag("--doc"), at = `banks/${bank}/`, list = M.fromMarkdown(fs.readFileSync(file, "utf8"));
  const parts = list.length && isByline(list[0]) ? list.slice(1) : list;
  const renamed = flag("--renamed") ? JSON.parse(fs.readFileSync(flag("--renamed"), "utf8")) : {}, removals = Number(flag("--removals")) || 0;
  for (let n = 1; ; n++) {
    const head = await data.head(), { names, json } = reader(data, head);
    if (!names.includes(at + "material.json")) stop("there's no course material in " + bank);
    const was = json(at + "material.json");
    if (!isIn(was.docs, d)) stop("there's no " + d + " in " + bank);
    const proposals = { me: {}, claude: {}, whys: {}, ...json(at + "proposals.json") };
    const { now, kept } = replaced(was, d, parts, renamed, oldDefs(data, head, at + "material.json"));
    const out = report(was, now, d, kept, { questions: json(at + "questions.json"), proposals, removals });
    if (what === "check" || out.stop.length || same(was, now)) return { head, written: false, ...out };
    if (data.git(["config", "user.name"], { may: true }) === null) stop("say who commits first: git config user.name and user.email in the clone");
    try {
      const commit = await data.commit([{ path: at + "material.json", text: JSON.stringify(now, null, 1) + "\n" }], head, "Bring in the newer course summary (Claude)");
      return { head: commit, written: true, ...out };
    } catch (e) {
      if (!e.moved || n >= 5) throw e;
    }
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (out) => { process.stdout.write(JSON.stringify(out, null, 1) + "\n"); if (process.argv[2] === "write" && out.stop.length) process.exitCode = 1; },
    (e) => { console.error(e.plain || e.kind ? e.message : e.stack); process.exitCode = 1; });
}

module.exports = { main };
