// This repo is public, and tasks are not: `node test/private.test.js`
// fails on an email address, a real Moodle address, a GitHub token or a
// question bank in any file here. Made-up tasks (test/fixtures/) use example addresses.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SKIP = new Set([".git", "node_modules", "package-lock.json", "www", "www-desktop"]);
const BAD = [
  ["an email address", /[\w.+-]+@(?!example\.|users\.noreply\.github\.com|noreply)[\w-]+\.(?:com|net|org|il|ac|edu)\b/gi],
  ["a Moodle address", /\bmoodle\.(?!example\.)[\w-]+\.[a-z]{2,}/gi],
  ["a GitHub token", /\b(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]{20,}/g],
];

const found = [];
(function look(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(f.name)) continue;
    const p = path.join(dir, f.name);
    // A question bank holds real exams. The made-up one is a .js file in test/fixtures/.
    if (f.isDirectory() ? f.name === "banks" : /(^|-)(questions|answers)\.json$/.test(f.name)) found.push(path.relative(ROOT, p) + " looks like a question bank");
    if (f.isDirectory()) look(p);
    else if (!/\.(png|woff2|ico)$/.test(f.name)) {
      const text = fs.readFileSync(p, "utf8");
      for (const [what, re] of BAD) for (const m of text.matchAll(re)) found.push(path.relative(ROOT, p) + ":" + text.slice(0, m.index).split("\n").length + " has " + what);
    }
  }
})(ROOT);

if (found.length) {
  process.exitCode = 1;
  console.log("  FAIL - nothing private in a public repo\n    " + found.join("\n    "));
} else console.log("  ok - nothing private in a public repo\n1 passed");
