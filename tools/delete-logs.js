// Deletes the activity logs people posted on this repo's issues, run by
// .github/workflows/delete-logs.yml:
//
//   node tools/delete-logs.js 12    issue 12 was closed: its logs go now
//   node tools/delete-logs.js       daily: logs older than 30 days, and any
//                                   posted on an issue that's closed
//
// A log is a comment (src/activity.js, asComment), because deleting a comment
// takes its old versions with it. A log someone put in the issue's own text
// is cut out, but GitHub keeps the old text and has no command to delete it,
// so a comment asks the owner to do that by hand.
const { holdsLog, splitLog } = require("../src/activity.js");
const DAYS = 30;
const GONE = "The activity log was deleted from this issue.";
const BY_HAND = "The activity log was cut from this issue's text, but GitHub still keeps the old version. To delete it, the repo's owner opens **edited** at the top of the issue, picks the old version, and chooses **Delete revision from history**.";

async function deleteLogs({ api, issue, now = Date.now() }) {
  const all = async (path) => {
    const out = [];
    for (let page = 1; ; page++) {
      const got = await api("GET", path + (path.includes("?") ? "&" : "?") + "per_page=100&page=" + page);
      out.push(...got);
      if (got.length < 100) return out;
    }
  };
  const issues = issue ? [await api("GET", "issues/" + issue)] : (await all("issues?state=all")).filter((i) => !i.pull_request);
  const old = (at) => now - Date.parse(at) > DAYS * 86400000;
  const done = [];
  for (const i of issues) {
    const due = (at) => i.state === "closed" || old(at);
    const logs = i.comments ? (await all("issues/" + i.number + "/comments")).filter((c) => holdsLog(c.body || "") && due(c.created_at)) : [];
    for (const c of logs) await api("DELETE", "issues/comments/" + c.id);
    const body = (i.body || "").replace(/\r\n/g, "\n"), { rest, log } = splitLog(body);
    const cut = log && due(i.created_at);
    if (cut) await api("PATCH", "issues/" + i.number, { body: rest });
    if (logs.length || cut) {
      await api("POST", "issues/" + i.number + "/comments", { body: cut ? BY_HAND : GONE });
      done.push({ issue: i.number, comments: logs.length, text: !!cut });
    }
  }
  return done;
}

if (require.main === module) {
  const { GITHUB_REPOSITORY: repo, GH_TOKEN: token } = process.env;
  const api = async (method, path, body) => {
    const r = await fetch("https://api.github.com/repos/" + repo + "/" + path, {
      method, body: body && JSON.stringify(body),
      headers: { authorization: "Bearer " + token, accept: "application/vnd.github+json" },
    });
    if (!r.ok) throw new Error(method + " " + path + ": GitHub " + r.status);
    return r.status === 204 ? null : r.json();
  };
  deleteLogs({ api, issue: Number(process.argv[2]) || 0 })
    .then((done) => console.log(done.length ? done.map((d) => "Issue " + d.issue + ": " + d.comments + " comments" + (d.text ? ", and cut from its text" : "")).join("\n") : "No logs to delete."))
    .catch((e) => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { deleteLogs };
