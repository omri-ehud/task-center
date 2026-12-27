# Contributing to Task Center

The rules for everyone who works on Task Center, people and Claude sessions
alike. CLAUDE.md adds only what is specific to Claude.

## Getting started

```sh
node server.js          # http://localhost:5173
node test/run-all.js    # the whole test suite
```

Read ARCHITECTURE.md (the map), DROPPED.md (what was turned down) and
CHANGELOG.md before proposing anything, so nothing shipped or turned down
comes back.

## Decisions that are already made

- **No build step, no dependencies.** Plain files, served as they are.
  Anything vendored goes under `src/vendor/` with its licence beside it, and
  gets a row in Credits (Settings, About), with its author and licence.
  `package.json` is only the native builds' tools (Capacitor, Tauri); the
  app never loads anything from it.
- **One set of files everywhere.** The web app, the phone apps and the
  desktop app are the same files: `tools/build-www.js` copies sw.js's
  ASSETS into `www/` (phones) or `www-desktop/` (desktop). What differs
  by platform is decided in keel's platform.js, never sniffed elsewhere.
- **Shared files come from keel.** `src/keel/`, `server.js` and the
  `tools/` keel lists are never edited here (`test/keel.test.js` fails if
  they are).

## Rules for every change

**Security and privacy, as far as it can go.** For every change ask what
it sends, to whom, and what a page, file or other site could do with it.
Least access, nothing leaves the device unless the person turned it on,
and any trade-off is said plainly and written in ARCHITECTURE.md's
Trade-offs. The page's Content-Security-Policy stays strict
(`test/csp.test.js`): no inline script, handler or style attribute.

**Every platform.** It works in a browser, in the phone apps and in the
desktop app, at phone and desktop width. A native plugin or permission is
added in `package.json` and `tools/android-manifest.js` /
`tools/ios-project.js` / `src-tauri/`, with its reason beside it.

**English and Hebrew.** Every word the app shows goes through `t()` (or
`data-t` in index.html) in English, and its Hebrew goes in
`src/lang/he.js` in the same change (`test/i18n.test.js` fails
otherwise). Layout uses logical sides (`margin-inline-start`,
`inset-inline-end`, `text-align: start`), never left and right, so it
mirrors in Hebrew. Text people type or bring in gets `dir="auto"`. Dates
and numbers go through `i18n.date()` and `i18n.number()`.

**Design.** Colours are tokens in `src/styles.css`, every theme passes
WCAG AA (`test/contrast.test.js`), touch targets are 44 px, and every
animation has a reduced-motion answer. Moves go through keel's motion
(`TaskCenter.motion`), which turns each into a short fade under reduced
motion; a CSS transition uses its `--spring-*` variables.

**Used, not only loaded.** `test/browser.js` uses the app in a browser the
way a person does, in both languages, and fails on any button, field or
menu that no step used. A new control gets its step in the same change,
with values as long and awkward as real ones. Every change runs it in
Chromium, in WebKit (the engine iPhones use) and in Chrome on a virtual
Android phone, by touch and with the on-screen keyboard in one step. There
the app is also installed from Chrome's menu, connected with the phone's
camera, used with no internet and updated. What it can't reach (a camera in a
hand, "Add task" under the icon, an iPhone itself) is said plainly in the
pull request, and Omri checks it by hand after a big update.

**RULES.md.** The rules that stop bugs and drift (motion, components,
words, saving, state, timers, tests, nothing left behind) come from
keel and hold for every change. `test/motion.test.js`,
`test/waits.test.js` and `test/deadcode.test.js` check the ones a test
can.

**Show it, and offer three.** Whatever is made is shown to Omri in
pictures from the real app (`PICTURES=<folder> node test/browser.js`),
with made-up tasks. A design choice that isn't minor, such as a new look, a
new screen or a reworked one, starts with three different previews to
choose from, and nothing is built until one is picked.

## Keeping the notes files right

- A change a person can notice adds a note in `changes/` (see its
  README; `node tools/note.js fixed "..."` writes it). Only a release
  writes CHANGELOG.md.
- Each line of the note also goes in `src/lang/news.json`, the words of the
  app's Changelog, with its Hebrew as `he` and, where the line is long, a
  shorter `en` ("Title: one sentence"). `test/news.test.js` fails without it.
  Keep the file's order, so two branches rarely touch the same place.
- A "no" becomes an entry in DROPPED.md with the reason.
- ARCHITECTURE.md changes in the same commit as the code it describes.
- Why goes in the commit message and the PR description.

## Versions and releases

- `main` takes pull requests only, merged when the Tests check is green.
- A merge is a release only when it bumps the version:
  `node tools/cut-release.js minor` (or `patch`) picks the next free one
  and runs `tools/release.js`, which changes APP_VERSION in `src/app.js`, every
  `?v=` in `index.html` and `CACHE` in `sw.js`, and folds `changes/` into
  CHANGELOG.md. New feature: minor; fix: patch.
- The web copy is GitHub Pages from `main` (`pages.yml`, after the
  tests): every merge updates it for new visitors, and a merge with a new
  version for everyone (ARCHITECTURE.md, "A new release on the web").
- A merge with a new version publishes the release `app-v<version>`:
  the APK (`android.yml`), then the Windows app (`desktop.yml`) beside
  it. iOS (`ios.yml`) and Linux build only when run by hand.
- Every other merge to `main` builds the APK and the Windows app too:
  the **unreleased** channel. They aren't put on the Releases page; the
  Pages deploy serves them from `unreleased/` with `build.json`
  (`tools/unreleased.js`), and only an app set to Channel → Unreleased
  offers them. Hidden, not private: the repo is public. They keep the last
  release's version, so they install over it and the next release
  installs over them.
- A pull request labelled `test build` is listed in the app under Settings,
  About, Test builds, and opens there in the browser. Add it when a change is
  ready for Omri to try. It must be a branch of this repo.
- A pull request labelled `test` (or `test-android`, `test-ios`,
  `test-desktop`, `test-linux`) gets a test build on the pre-release
  `test-<branch>`; the label coming off or the PR closing removes it.
