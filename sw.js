// The service worker for Task Center's web copy: installable and usable
// offline. Each version serves only the files it was installed with, so a
// page never runs one release's index.html with another's scripts. A new
// version is stored beside the old one and waits: it takes over when the
// page asks (Reload on the update bar) or once the app has been closed.
// Other sites' requests are never touched.
//
// CACHE goes up with every release (tools/release.js). A file added to or
// removed from the app goes in or out of ASSETS (test/app.test.js checks).
// LATER is what only some people need and is big: kept the first time it's used.
const CACHE = "task-center-v59";
const ASSETS = [
  "./", "./index.html", "./manifest.json", "./icon.svg",
  "./src/styles.css", "./src/start.js", "./src/dom.js", "./src/merge.js", "./src/store.js", "./src/sync.js", "./src/bank.js", "./src/bankstore.js", "./src/mock.js", "./src/pastexams.js", "./src/bankpages.js", "./src/explain.js", "./src/practset.js", "./src/matpages.js", "./src/cards.js", "./src/cardpages.js", "./src/decks.js", "./src/deckpages.js", "./src/askprops.js", "./src/progress.js", "./src/progpages.js", "./src/mistakes.js", "./src/material.js", "./src/handover.js", "./src/byclaude.js", "./src/making.js", "./src/docx.js", "./src/olddoc.js", "./src/pdfread.js", "./src/scanlines.js", "./src/scanread.js", "./src/scanstep.js", "./src/examread.js", "./src/bankjoin.js", "./src/fresh.js", "./src/freshpages.js", "./src/bankadd.js", "./src/adding.js", "./src/sharedbanks.js", "./src/togetherpages.js", "./src/practice.js", "./src/locks.js", "./src/together.js", "./src/groups.js", "./src/sharing.js", "./src/repeat.js", "./src/week.js", "./src/quickadd.js", "./src/addlink.js", "./src/calendar.js", "./src/askclaude.js", "./src/templates.js", "./src/tags.js", "./src/lessons.js", "./src/boards.js", "./src/moves.js", "./src/menu.js", "./src/skills.js", "./src/tasks.js", "./src/scan.js", "./src/formats.js", "./src/apkg.js", "./src/xlsx.js", "./src/sheets.js", "./src/timetable.js", "./src/schedule.js", "./src/transfer.js", "./src/settings.js", "./src/features.js", "./src/setmenu.js", "./src/history.js", "./src/activity.js", "./src/report.js", "./src/welcome.js", "./src/guide.js", "./src/hints.js", "./src/invites.js", "./src/news.js", "./src/builds.js", "./src/testrun.js", "./src/testrun.css", "./src/app.js",
  "./src/vendor/fonts/inter-latin-wght-normal.woff2", "./src/vendor/fonts/inter-tight-latin-wght-normal.woff2", "./src/vendor/fonts/rubik-hebrew-wght-normal.woff2",
  "./src/vendor/jsqr/jsQR.js", "./src/vendor/fzstd/fzstd.js",
  "./assets/icon-180.png", "./assets/icon-192.png", "./assets/icon-512.png",
  "./src/lang/he.js", "./src/lang/news.json", "./CHANGELOG.md",
  "./src/keel/errlog.js", "./src/keel/platform.js", "./src/keel/i18n.js", "./src/keel/releases.js", "./src/keel/update.js", "./src/keel/changelog.js", "./src/keel/motion.js", "./src/keel/place.js", "./src/keel/github.js", "./src/keel/syncguard.js", "./src/keel/qr.js", "./src/keel/sw-preview.js",
];

const LATER = [
  "./src/vendor/pdfjs/pdf.js", "./src/vendor/pdfjs/pdf.worker.js", "./src/scanwork.js", "./src/vendor/ort/ort.js", "./src/vendor/ort/glue.js", "./src/vendor/scanread/letters.js",
  "./src/vendor/ort/ort.wasm", "./src/vendor/scanread/find.onnx", "./src/vendor/scanread/hebrew-look.onnx", "./src/vendor/scanread/hebrew-step.onnx", "./src/vendor/scanread/latin.onnx",
];
// The last row of LATER is what reads scans: 43 MB that's the same in version after version, so scanread.js keeps it in a cache
// of its own that a new release leaves alone. The name goes up, here and there, when one of those files changes.
const SCANS = "task-center-scan-reader-1";

// "reload" goes past the browser's own cache, which GitHub Pages lets keep a
// file for ten minutes: without it a new release could be stored with the
// old release's page.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("message", (e) => { if (e.data === "take over") e.waitUntil(self.skipWaiting()); });
self.addEventListener("message", (e) => { if (e.data === "guards builds?") e.ports[0].postMessage(true); });

// A newer version can be storing its files just as this one takes over. Those
// stay: deleting them would leave that version with nothing to open offline.
const number = (name) => Number((/^task-center-v(\d+)$/.exec(name) || [])[1] || 0);
const newer = (name) => number(name) > number(CACHE);

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SCANS && !newer(k) && !k.startsWith(PREVIEW)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// A test build in the browser: keel's sw-preview.js serves the picked
// commit's files while one is open, with a Back to the release bar.
importScripts("src/keel/sw-preview.js");
// The name keel's releases.js opens a test build into: its `name`, lower case.
const PREVIEW = "TaskCenter".toLowerCase() + "-preview";
const preview = self.KeelPreview.create(PREVIEW);

const NOTE_MS = 60;
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // testrun.js keeps a test build to its copy of the tasks, so the build never brings its own.
  const page = /\/src\/testrun\.(js|css)$/.test(url.pathname) ? fromRelease(e)
    : preview.respond(e, fromRelease).then((res) => (e.request.mode === "navigate" ? guarded(res) : res));
  // The answer comes from the cache so fast that a slow computer never got
  // to show "New data loading…" (app.js) before the old page froze.
  const noted = e.request.isReloadNavigation ? new Promise((done) => setTimeout(done, NOTE_MS)) : null;
  e.respondWith(noted ? noted.then(() => page) : page);
});

// A test build's page with testrun.js first in it: before any script of the
// build, and again where the body starts, for its bar.
async function guarded(res) {
  if (!res.ok || res.redirected || !/text\/html/.test(res.headers.get("Content-Type") || "")) return res;
  const html = await res.clone().text();
  if (!html.includes("keel-preview-bar")) return res;
  const run = '<script src="src/testrun.js"></script>';
  const page = html.replace(/<head[^>]*>/i, (m) => m + '<meta charset="utf-8" /><link rel="stylesheet" href="src/testrun.css" />' + run).replace(/<body[^>]*>/i, (m) => m + run);
  return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

const isLater = (url) => !/\.(?:onnx|wasm)$/.test(new URL(url).pathname) && LATER.some((f) => new URL(f, self.location).pathname === new URL(url).pathname);
// The ?v=x.y.z on index.html's tags isn't part of the stored names.
function fromRelease(e) {
  return caches.open(CACHE)
    .then((cache) => cache.match(e.request, { ignoreSearch: true })
      .then((stored) => stored || fetch(e.request).then((res) => { if (res.ok && isLater(e.request.url)) e.waitUntil(cache.put(e.request, res.clone())); return res; }).catch(() => cache.match("./index.html"))));
}
