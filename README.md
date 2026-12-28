# Task Center

Tasks, courses and exams in one list, in the browser or on a phone's Home Screen. Your tasks stay on your device, and sync between devices through a private repo in your own GitHub account.

**Open it:** https://omri-ehud.github.io/task-center/

Plain HTML, CSS and JS with **no build step and no dependencies**, served
as static files. The same files ship as the web app (GitHub Pages), the
Android and iOS apps (Capacitor) and the Windows and Linux app (Tauri).
Started from keel's template; the files `keel.lock.json` lists come from
keel (Credits, below).

## Run it

```sh
node server.js          # http://localhost:5173
node test/run-all.js    # the tests
```

## Setting up the builds

Once, when the repo is new:

1. **Pages:** Settings → Pages → Source: GitHub Actions. `pages.yml` then
   deploys `main` once the tests pass.
2. **Android key:** the APK is signed with the same key for life, or an
   update won't install over the last one. Make it once and keep a copy
   somewhere safe:

   ```sh
   keytool -genkeypair -keystore task-center.jks -alias task-center -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 task-center.jks   # → secret ANDROID_KEYSTORE_B64
   ```

   and its password as the secret `ANDROID_KEYSTORE_PASSWORD`. Without
   them the APK is signed with a throwaway key and no release is published.
3. **Desktop updates (optional):** `npx tauri signer generate`, then the
   secrets `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
   and `TAURI_UPDATER_PUBKEY`. Without them the desktop app still builds,
   and updates are a download from the release page.
4. **Labels:** `test`, `test-android`, `test-ios`, `test-desktop` and
   `test-linux`. One on a pull request puts its build on a `test-<branch>`
   pre-release.

The app id is `io.github.omriehud.taskcenter` and the repo is assumed to be
`omri-ehud/task-center`: if it's named differently, change `src-tauri/tauri.conf.json`'s
two GitHub addresses and the fallback in `tools/desktop-files.js`.

## Sync your tasks

In the app, Settings → Sync has the steps: make a private
repo, make a token that can reach only that repo, paste it in. Another
device joins by scanning a QR code there.

## Share a board

Open a board you added, press Board, then Share with someone. The first time,
the app asks for one more permission on the same token (Gists: Read and
write). After that, a board takes a press from you and a press from them.
They need a GitHub account and sync, as you do. Everyone keeps their own
token and repo, and sees only the boards they're on.

## Install it on a phone

- iPhone: open it in Safari, Share → Add to Home Screen.
- Android: open it in Chrome, menu → Add to Home screen.

## Features

- Today, Week and boards of your own, each with its name, icon and settings
- Exam pages: sittings, past exams with scores, prep tasks, lectures to go over
- Add, edit, remove and undo; priorities, search, filters and sorting
- English and Hebrew, light and dark
- Group boards, shared with other people: who a task is for, who did what
- Works offline and syncs later; two devices' changes are merged
- Save a copy of your tasks and open it again

## Credits

- **[Keel](https://github.com/danielnoam/keel)** by
  [danielnoam](https://github.com/danielnoam): the code under the app and the
  template it started from, used with permission. Our copy is
  [a fork](https://github.com/omri-ehud/keel).
- **[Waypage](https://github.com/danielnoam/waypage)** by danielnoam: the model
  for Settings and About, used with permission.

The fonts, jsQR, PDF.js and the services are in the app, under Settings, About, Credits.
