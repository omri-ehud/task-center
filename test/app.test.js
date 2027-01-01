// The app's own files: `node test/app.test.js`. What index.html loads,
// sw.js keeps for offline, and the three places the version lives agree.
const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + e.message); }
}

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const index = read("index.html"), sw = read("sw.js"), app = read("src/app.js");
const listOf = (name) => JSON.parse("[" + new RegExp("const " + name + " = \\[([\\s\\S]*?)\\];").exec(sw)[1].replace(/,\s*$/, "") + "]");
const assets = listOf("ASSETS"), later = listOf("LATER");

test("everything index.html loads is kept for offline, and is there", () => {
  const loaded = [...index.matchAll(/(?:src|href)="([^"?#:]+)(?:\?[^"]*)?"/g)].map((m) => "./" + m[1]);
  for (const f of loaded) assert.ok(assets.includes(f), f + " isn't in sw.js's ASSETS");
  for (const f of [...assets, ...later]) if (f !== "./") assert.ok(fs.existsSync(path.join(ROOT, f)), f + " is in sw.js but missing");
});

test("what reads scans outlives a release, and is as big as the app says", () => {
  const read = fs.readFileSync(path.join(ROOT, "src/scanread.js"), "utf8"), name = /const KEPT = "([^"]+)"/.exec(read)[1];
  assert.ok(sw.includes(`const SCANS = "${name}"`) && /k !== CACHE && k !== SCANS/.test(sw), "sw.js would delete it");
  const files = [...read.matchAll(/\["((?:scanread|ort)\/[^"]+)", (\d+)\]/g)];
  assert.strictEqual(files.length, 5);
  for (const [, f, size] of files) {
    assert.strictEqual(fs.statSync(path.join(ROOT, "src/vendor", f)).size, Number(size), f);
    assert.ok(later.includes("./src/vendor/" + f), f + " isn't in LATER, so the desktop and phone apps wouldn't have it");
  }
});

test("the version is the same in src/app.js and on every ?v= tag", () => {
  const v = /const APP_VERSION = "([^"]+)"/.exec(app)[1];
  const tags = [...index.matchAll(/\?v=([^"]+)"/g)].map((m) => m[1]);
  assert.ok(tags.length > 0);
  assert.deepStrictEqual([...new Set(tags)], [v]);
  assert.ok(/const CACHE = "[^"]*v\d+"/.test(sw));
});

test("every changelog note is filed under a known heading", () => {
  const dir = path.join(ROOT, "changes");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md") && x !== "README.md")) {
    const heads = [...fs.readFileSync(path.join(dir, f), "utf8").matchAll(/^### (.+)$/gm)].map((m) => m[1]);
    assert.ok(heads.length && heads.every((h) => ["Added", "Changed", "Fixed", "Removed"].includes(h)), f);
  }
});

test("everything in src/vendor is in Credits", () => {
  const credits = /data-part="credits"[\s\S]*?<\/section>/.exec(index)[0].toLowerCase();
  for (const f of [...assets, ...later].filter((a) => a.startsWith("./src/vendor/"))) {
    // jsqr/jsQR.js is "jsqr"; pdfjs/pdf.worker.js is "pdf.js"; fonts/inter-tight-latin-wght-normal.woff2 is "inter-tight".
    // What reads scans is three things, by folder and by file.
    const name = f.includes("/pdfjs/") ? "pdf.js" : f.includes("/ort/") ? "onnxruntime" : /latin\.onnx/.test(f) ? "en_pp-ocrv5_mobile_rec" : f.includes("/scanread/") ? "paddleocr-hebrew" : path.basename(f).split(/-(?:latin|hebrew)|\.js/)[0].toLowerCase();
    assert.ok(credits.includes("/" + name + '"'), f + " has no row in Credits");
  }
});

console.log(passed + " passed");
