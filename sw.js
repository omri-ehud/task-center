// The service worker for Task Center's web copy: installable and usable
// offline. Stale-while-revalidate for the app's own files: a launch paints
// from cache while a fresh copy is fetched for the next one, and the
// ?v=x.y.z on every tag in index.html makes a release's files new URLs.
// Other sites' requests are never touched.
//
// CACHE goes up with every release (tools/release.js). A file added to or
// removed from the app goes in or out of ASSETS (test/app.test.js checks).
const CACHE = "task-center-v20";
const ASSETS = [
  "./", "./index.html", "./manifest.json", "./icon.svg",
  "./src/styles.css", "./src/start.js", "./src/dom.js", "./src/merge.js", "./src/store.js", "./src/sync.js", "./src/repeat.js", "./src/week.js", "./src/quickadd.js", "./src/templates.js", "./src/tags.js", "./src/boards.js", "./src/tasks.js", "./src/scan.js", "./src/settings.js", "./src/setmenu.js", "./src/history.js", "./src/activity.js", "./src/report.js", "./src/welcome.js", "./src/guide.js", "./src/hints.js", "./src/news.js", "./src/builds.js", "./src/testrun.js", "./src/testrun.css", "./src/app.js",
  "./src/vendor/fonts/inter-latin-wght-normal.woff2", "./src/vendor/fonts/inter-tight-latin-wght-normal.woff2", "./src/vendor/fonts/rubik-hebrew-wght-normal.woff2",
  "./src/vendor/jsqr/jsQR.js",
  "./assets/icon-180.png", "./assets/icon-192.png", "./assets/icon-512.png",
  "./src/lang/he.js", "./src/lang/news.json", "./CHANGELOG.md",
  "./src/keel/errlog.js", "./src/keel/platform.js", "./src/keel/i18n.js", "./src/keel/releases.js", "./src/keel/update.js", "./src/keel/changelog.js", "./src/keel/motion.js", "./src/keel/github.js", "./src/keel/syncguard.js", "./src/keel/qr.js", "./src/keel/sw-preview.js",
];

// "reload" goes past the browser's own cache, which GitHub Pages lets keep a
// file for ten minutes: without it a new release could be stored with the
// old release's page.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && !k.startsWith(PREVIEW)).map((k) => caches.delete(k))))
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

self.addEventListener("message", (e) => { if (e.data === "guards builds?") e.ports[0].postMessage(true); });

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

function fromRelease(e) {
  return caches.open(CACHE).then((cache) =>
    cache.match(e.request).then((cached) => {
      const fetching = fetch(e.request)
        .then((res) => { if (res && res.ok) cache.put(e.request, res.clone()); return res; })
        .catch(() => null);
      return cached || fetching.then((res) =>
        res || caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("./index.html")));
    })
  );
}
