// A stand-in for GitHub that keeps commits in memory and refuses a stale one
// as GitHub does: one repo, me/data, with its other branches in h.branches, and the gists of a town. h.fetch answers like fetch(); set
// h.online or h.refuse to see the app without a network or with a bad token.
const crypto = require("crypto");

const shaOf = (s) => crypto.createHash("sha1").update("blob " + Buffer.byteLength(s) + "\0" + s).digest("hex");

// GitHub's people and gists, which hubs that share one `town` see alike: anyone
// can read a gist whose id they have, and only its owner changes it. In
// town.refuse are the people whose token may not touch gists.
function town(names) {
  const t = { gists: {}, refuse: new Set(), writes: 0 };
  let n = 0;
  const reply = (status, body, etag) => ({ ok: status < 300, status, headers: { get: (k) => (/etag/i.test(k) ? etag || null : null) }, json: async () => body, text: async () => JSON.stringify(body) });
  const show = (g) => ({ id: g.id, public: g.public, owner: { login: g.owner }, files: g.files });
  const user = (login) => ({ login, name: names[login] });
  t.answer = (url, method, body, me) => {
    const p = url.replace("https://api.github.com", "").split("?")[0], b = body && JSON.parse(body);
    let m;
    if (p === "/user") return reply(200, user(me));
    if ((m = /^\/users\/([\w-]+)(\/gists)?$/.exec(p))) {
      const login = Object.keys(names).find((x) => x.toLowerCase() === m[1].toLowerCase());
      if (!login) return reply(404, {});
      return m[2] ? reply(200, Object.values(t.gists).filter((g) => g.public && g.owner === login).map(show)) : reply(200, user(login));
    }
    if (!(m = /^\/gists(?:\/(\w+))?$/.exec(p))) return null;
    if (method !== "GET" && t.refuse.has(me)) return reply(403, { message: "Resource not accessible by personal access token" });
    const put = (g) => { for (const [f, x] of Object.entries(b.files)) g.files[f] = { content: x.content, truncated: false }; g.v = ++n; t.writes++; return show(g); };
    if (method === "POST") {
      const id = "gist" + ++n;
      return reply(201, put((t.gists[id] = { id, owner: me, public: b.public, files: {} })));
    }
    const g = t.gists[m[1]];
    if (!g || (method !== "GET" && g.owner !== me)) return reply(404, {});
    if (method === "DELETE") { delete t.gists[g.id]; return reply(204, null); }
    return method === "PATCH" ? reply(200, put(g)) : reply(200, show(g), "v" + g.v);
  };
  return t;
}

function hub({ isPrivate = true, start = { "README.md": "hi" }, me = "me", town: at = town({ me: "Me" }) } = {}) {
  const gists = (url, method, body) => at.answer(url, method, body, me);
  const h = { blobs: {}, trees: {}, commits: {}, head: null, online: true, writes: 0, refuse: false, isPrivate, before: null, staleHead: null, size: 38000, branches: {}, now: () => new Date() };
  let n = 0;
  const id = (p) => p + (++n);
  const commit = (files) => { const t = id("t"), c = id("c"); h.trees[t] = files; h.commits[c] = { tree: t, at: h.now() }; return c; };
  const add = (text) => { const s = shaOf(text); h.blobs[s] = text; return s; };
  if (start) h.head = commit(Object.fromEntries(Object.entries(start).map(([p, t]) => [p, add(t)])));
  h.files = () => Object.fromEntries(Object.entries(h.trees[h.commits[h.head].tree]).map(([p, s]) => [p, h.blobs[s]]));
  h.tasks = (c) => JSON.parse(h.files()["tasks/" + c + ".json"] || "{}");
  // Another device's commit of one file.
  h.push = (path, text) => {
    const c = commit({ ...h.trees[h.commits[h.head].tree], [path]: add(text) });
    h.commits[c].parent = h.head;
    h.head = c;
  };
  // What a Claude session does: a commit of `files` on top of the branch `from`, pushed as `to`.
  h.pushTo = (from, to, files) => {
    const c = commit({ ...h.trees[h.commits[h.branches[from]].tree], ...Object.fromEntries(Object.entries(files).map(([p, t]) => [p, add(t)])) });
    h.branches[to] = c;
  };
  h.on = (branch) => Object.fromEntries(Object.entries(h.trees[h.commits[h.branches[branch]].tree]).map(([p, s]) => [p, h.blobs[s]]));
  const reply = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
  h.fetch = async (url, { method, body }) => {
    if (!h.online) throw new Error("no network");
    const g = gists(url, method, body);
    if (g && !h.refuse) return g;
    const p = url.replace("https://api.github.com", ""), b = body && JSON.parse(body), rest = p.replace("/repos/me/data", "");
    if (h.refuse) return reply(401, { message: "Bad credentials" });
    if (p === "/repos/me/data") return reply(200, { private: h.isPrivate, default_branch: "main", size: h.size });
    if (!p.startsWith("/repos/me/data/")) return reply(404, {});
    if (method === "GET") {
      if (rest === "/git/ref/heads/main") return h.head ? reply(200, { object: { sha: h.staleHead || h.head } }) : reply(409, { message: "Git Repository is empty." });
      if (rest === "/git/matching-refs/heads/") return reply(200, Object.entries({ main: h.head, ...h.branches }).map(([b, sha]) => ({ ref: "refs/heads/" + b, object: { sha } })));
      if (rest.startsWith("/commits?")) {
        const q = new URLSearchParams(rest.split("?")[1]), out = [];
        const held = (c) => JSON.stringify(Object.entries(c ? h.trees[h.commits[c].tree] : {}).filter(([f]) => f.startsWith(q.get("path") + "/")).sort());
        for (let c = q.get("sha") === "main" ? h.head : q.get("sha"); c && out.length < Number(q.get("per_page")); c = h.commits[c].parent)
          if (held(c) !== held(h.commits[c].parent) && (!q.get("until") || h.commits[c].at <= new Date(q.get("until")))) out.push({ sha: c, commit: { author: { date: h.commits[c].at.toISOString() } } });
        return reply(200, out);
      }
      let m;
      if ((m = /^\/git\/trees\/(\w+)/.exec(rest))) return reply(200, { tree: Object.entries(h.trees[h.commits[m[1]].tree]).map(([path, sha]) => ({ path, sha, type: "blob" })) });
      if ((m = /^\/git\/blobs\/(\w+)/.exec(rest))) return reply(200, { content: Buffer.from(h.blobs[m[1]]).toString("base64") });
      if ((m = /^\/git\/commits\/(\w+)/.exec(rest))) return reply(200, { tree: { sha: h.commits[m[1]].tree } });
    }
    if (method === "DELETE" && rest.startsWith("/git/refs/heads/")) { const b = decodeURIComponent(rest.slice(16)); if (!h.branches[b]) return reply(422, { message: "Reference does not exist" }); delete h.branches[b]; return reply(204, null); }
    if (rest === "/git/refs") { h.branches[b.ref.slice(11)] = b.sha; return reply(201, {}); }
    if (method === "PUT") { const s = add(Buffer.from(b.content, "base64").toString()); h.head = commit({ [rest.replace("/contents/", "")]: s }); return reply(201, { content: { sha: s } }); }
    if (rest === "/git/blobs") return reply(201, { sha: add(b.encoding === "base64" ? Buffer.from(b.content, "base64") : b.content) });
    if (rest === "/git/trees") { const t = id("t"); h.trees[t] = { ...h.trees[b.base_tree] }; for (const f of b.tree) { if (f.content != null) h.trees[t][f.path] = add(f.content); else if (f.sha) h.trees[t][f.path] = f.sha; else delete h.trees[t][f.path]; } return reply(201, { sha: t }); }
    if (rest === "/git/commits") { const c = id("c"); h.commits[c] = { tree: b.tree, parent: b.parents[0], at: h.now() }; return reply(201, { sha: c }); }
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

module.exports = { hub, town };
