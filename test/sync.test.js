// Two devices on one repo, through a stand-in for GitHub that keeps
// commits and refuses a stale one as GitHub does: `node test/sync.test.js`.
const assert = require("assert");
const crypto = require("crypto");

global.window = { addEventListener() {} };
window.TaskCenter = {};
require("../src/keel/github.js");
require("../src/keel/qr.js");
window.Keel.syncguard = require("../src/keel/syncguard.js");
window.TaskCenter.merge = require("../src/merge.js");
require("../src/store.js");
require("../src/sync.js");
const { createStore, createSync, readLink, merge } = window.TaskCenter;
const real = window.Keel.github;

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const shaOf = (s) => crypto.createHash("sha1").update("blob " + Buffer.byteLength(s) + "\0" + s).digest("hex");

function hub({ isPrivate = true, start = { "README.md": "hi" } } = {}) {
  const h = { blobs: {}, trees: {}, commits: {}, head: null, online: true, writes: 0, before: null, staleHead: null };
  let n = 0;
  const id = (p) => p + (++n);
  const commit = (files) => { const t = id("t"), c = id("c"); h.trees[t] = files; h.commits[c] = { tree: t }; return c; };
  const add = (text) => { const s = shaOf(text); h.blobs[s] = text; return s; };
  if (start) h.head = commit(Object.fromEntries(Object.entries(start).map(([p, t]) => [p, add(t)])));
  h.files = () => Object.fromEntries(Object.entries(h.trees[h.commits[h.head].tree]).map(([p, s]) => [p, h.blobs[s]]));
  h.tasks = (c) => JSON.parse(h.files()["tasks/" + c + ".json"] || "{}");
  const reply = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
  h.fetch = async (url, { method, body }) => {
    if (!h.online) throw new Error("no network");
    const p = url.replace("https://api.github.com", ""), b = body && JSON.parse(body), rest = p.replace("/repos/me/data", "");
    if (p === "/user") return reply(200, { login: "me" });
    if (p === "/repos/me/data") return reply(200, { private: isPrivate, default_branch: "main" });
    if (!p.startsWith("/repos/me/data/")) return reply(404, {});
    if (method === "GET") {
      if (rest === "/git/ref/heads/main") return h.head ? reply(200, { object: { sha: h.staleHead || h.head } }) : reply(409, { message: "Git Repository is empty." });
      let m;
      if ((m = /^\/git\/trees\/(\w+)/.exec(rest))) return reply(200, { tree: Object.entries(h.trees[h.commits[m[1]].tree]).map(([path, sha]) => ({ path, sha, type: "blob" })) });
      if ((m = /^\/git\/blobs\/(\w+)/.exec(rest))) return reply(200, { content: Buffer.from(h.blobs[m[1]]).toString("base64") });
      if ((m = /^\/git\/commits\/(\w+)/.exec(rest))) return reply(200, { tree: { sha: h.commits[m[1]].tree } });
    }
    if (method === "PUT") { const s = add(Buffer.from(b.content, "base64").toString()); h.head = commit({ [rest.replace("/contents/", "")]: s }); return reply(201, { content: { sha: s } }); }
    if (rest === "/git/trees") { const t = id("t"); h.trees[t] = { ...h.trees[b.base_tree] }; for (const f of b.tree) h.trees[t][f.path] = add(f.content); return reply(201, { sha: t }); }
    if (rest === "/git/commits") { const c = id("c"); h.commits[c] = { tree: b.tree, parent: b.parents[0] }; return reply(201, { sha: c }); }
    if (method === "PATCH") {
      if (h.before) { const f = h.before; h.before = null; await f(); }
      if (h.commits[b.sha].parent !== h.head) return reply(422, { message: "Update is not a fast forward" });
      h.head = b.sha; h.writes++;
      return reply(200, {});
    }
    return reply(404, {});
  };
  return h;
}
function device(h) {
  const storage = memory();
  const store = createStore({ key: "d", storage });
  const github = { ...real, client: (cfg) => real.client(cfg, { fetch: h.fetch }) };
  const sync = createSync({ store, storage, github });
  return { store, sync, storage, set: (p, v) => store.doc(p).set(v), del: (p) => store.doc(p).delete(), join: () => sync.connect({ token: "x", repo: "data" }) };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("a task added on one device reaches the other, and an unchanged sync writes nothing", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "לקרוא פרק 3" });
  await a.join();
  assert.strictEqual(a.sync.state.mode, "synced");
  await b.join();
  assert.deepStrictEqual(b.store.all().items, { x: { title: "לקרוא פרק 3" } });
  const n = h.writes;
  await a.sync.now(); await b.sync.now();
  assert.strictEqual(h.writes, n);
  assert.strictEqual(h.files()["README.md"], "hi");
});

test("an empty repo is started", async () => {
  const h = hub({ start: null }), a = device(h);
  await a.set("items/x", { title: "one" });
  await a.join();
  assert.strictEqual(a.sync.state.mode, "synced");
  assert.deepStrictEqual(h.tasks("items"), { x: { title: "one" } });
  assert.strictEqual(JSON.parse(h.files()["task-center.json"]).format, 1);
});

test("two devices editing different fields of one task keep both", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "one", prio: 3 });
  await a.join(); await b.join();
  await a.set("items/x", { title: "two", prio: 3 });
  await b.set("items/x", { title: "one", prio: 1, note: "n" });
  await a.sync.now(); await b.sync.now(); await a.sync.now();
  const want = { title: "two", prio: 1, note: "n" };
  assert.deepStrictEqual(a.store.all().items.x, want);
  assert.deepStrictEqual(b.store.all().items.x, want);
});

test("a write landing in the middle of a sync is merged, not written over", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.join(); await b.join();
  await a.set("items/a", { title: "a" });
  await b.set("items/b", { title: "b" });
  h.before = () => b.sync.now();
  await a.sync.now();
  assert.deepStrictEqual(Object.keys(h.tasks("items")), ["a", "b"]);
  assert.deepStrictEqual(Object.keys(a.store.all().items).sort(), ["a", "b"]);
});

test("a removal reaches the other device, and a tick can be taken back", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "x" }); await a.set("items/y", { title: "y" }); await a.set("ticks/x", { done: true });
  await a.join(); await b.join();
  await b.del("items/y"); await b.del("ticks/x");
  await b.sync.now(); await a.sync.now();
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x" } });
  assert.deepStrictEqual(a.store.all().ticks, {});
});

test("a task removed on one device and edited on the other stays", async () => {
  const h = hub(), a = device(h), b = device(h);
  await a.set("items/x", { title: "x" });
  await a.join(); await b.join();
  await a.del("items/x"); await b.set("items/x", { title: "x2" });
  await a.sync.now(); await b.sync.now(); await a.sync.now();
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x2" } });
});

test("a change made while a sync runs isn't lost", async () => {
  const h = hub(), a = device(h);
  await a.join();
  await a.set("items/x", { title: "x" });
  h.before = () => a.set("items/late", { title: "late" });
  await a.sync.now();
  await a.sync.now();
  assert.deepStrictEqual(Object.keys(h.tasks("items")), ["late", "x"]);
  assert.deepStrictEqual(Object.keys(a.store.all().items).sort(), ["late", "x"]);
});

test("GitHub answering with the commit before our last write undoes nothing", async () => {
  const h = hub(), a = device(h);
  await a.join();
  const old = h.head;
  await a.set("items/x", { title: "x" });
  await a.sync.now();
  h.staleHead = old;
  await a.sync.now();
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x" } });
});

test("offline, changes wait and go up later", async () => {
  const h = hub(), a = device(h);
  await a.join();
  h.online = false;
  await a.set("items/x", { title: "x" });
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "offline");
  h.online = true;
  await a.sync.now();
  assert.deepStrictEqual(h.tasks("items"), { x: { title: "x" } });
});

test("a public repo is refused before anything is sent", async () => {
  const h = hub({ isPrivate: false }), a = device(h);
  await a.set("items/x", { title: "secret" });
  await assert.rejects(a.join(), { kind: "public" });
  assert.strictEqual(h.writes, 0);
  assert.strictEqual(a.sync.state.mode, "device");
});

test("a device that lost its tasks stops and asks, and can bring them back or remove them", async () => {
  const h = hub(), a = device(h);
  for (let i = 0; i < 20; i++) await a.set("items/t" + i, { title: "t" + i });
  await a.join();
  a.store.replace({});
  await a.sync.now();
  assert.strictEqual(a.sync.state.mode, "missing");
  assert.strictEqual(Object.keys(h.tasks("items")).length, 20);
  await a.sync.settleMissing(false);
  assert.strictEqual(Object.keys(a.store.all().items).length, 20);
  a.store.replace({});
  await a.sync.now();
  await a.sync.settleMissing(true);
  assert.strictEqual(a.sync.state.mode, "synced");
  assert.deepStrictEqual(h.tasks("items"), {});
});

test("data from a newer version is left alone", async () => {
  const h = hub({ start: { "task-center.json": '{"format":2}' } }), a = device(h);
  await a.set("items/x", { title: "x" });
  await a.join();
  assert.strictEqual(a.sync.state.mode, "tooold");
  assert.strictEqual(h.writes, 0);
});

test("a setup link carries the connection, and a broken one is nothing", async () => {
  const a = device(hub());
  await a.join();
  assert.deepStrictEqual(readLink(a.sync.link("https://x.example/app/#settings")), { token: "x", owner: "me", repo: "data" });
  assert.strictEqual(readLink("#connect=zzz"), null);
  const old = Buffer.from(JSON.stringify({ t: "x", o: "me", r: "data" })).toString("base64url");
  assert.deepStrictEqual(readLink("#connect=" + old), { token: "x", owner: "me", repo: "data" });
});

test("a real token's setup link fits a QR code, with the longest account name", async () => {
  const a = device(hub());
  const token = "github_pat_" + "a".repeat(82), owner = "o".repeat(39);
  a.storage.setItem("task-center.sync", JSON.stringify({ token, owner, repo: "task-center-data" }));
  const link = createSync({ store: a.store, storage: a.storage, github: real }).link("https://omri-ehud.github.io/task-center/");
  assert.ok(window.Keel.qr.fits(link), link.length + " characters");
  assert.deepStrictEqual(readLink(link), { token, owner, repo: "task-center-data" });
});

test("disconnecting forgets the token and keeps the tasks", async () => {
  const a = device(hub());
  await a.set("items/x", { title: "x" });
  await a.join();
  a.sync.disconnect();
  assert.strictEqual(a.storage.getItem("task-center.sync"), null);
  assert.deepStrictEqual(a.store.all().items, { x: { title: "x" } });
});

test("with no base, the repo wins a task both have", () => {
  assert.deepStrictEqual(merge.all({}, { items: { x: { a: 1 }, y: { b: 1 } } }, { items: { x: { a: 2 } } }), { items: { x: { a: 2 }, y: { b: 1 } } });
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + (e.stack || e.message)); }
  }
  console.log(passed + " passed");
  process.exit();
})();
