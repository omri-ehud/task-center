// A stand-in for GitHub that keeps commits in memory and refuses a stale one
// as GitHub does: one repo, me/data. h.fetch answers like fetch(); set
// h.online or h.refuse to see the app without a network or with a bad token.
const crypto = require("crypto");

const shaOf = (s) => crypto.createHash("sha1").update("blob " + Buffer.byteLength(s) + "\0" + s).digest("hex");

function hub({ isPrivate = true, start = { "README.md": "hi" } } = {}) {
  const h = { blobs: {}, trees: {}, commits: {}, head: null, online: true, writes: 0, refuse: false, isPrivate, before: null, staleHead: null };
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
    if (h.refuse) return reply(401, { message: "Bad credentials" });
    if (p === "/user") return reply(200, { login: "me" });
    if (p === "/repos/me/data") return reply(200, { private: h.isPrivate, default_branch: "main" });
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

module.exports = { hub };
