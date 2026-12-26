# Task Center architecture

The map of the code. A file added, removed or renamed, or a flow changed,
is updated here in the same change.

## Files

```
index.html           the page: its Content-Security-Policy first, then the scripts in load order
manifest.json        the web app manifest
icon.svg             the app icon
sw.js                the web copy's service worker: offline, test builds (keel's sw-preview.js)
src/start.js         in the head, before the first paint: the theme, the language and its words
src/app.js           starts everything; APP_VERSION, updates, asking the browser to keep the data
src/dom.js           the helpers the pages share
src/merge.js         three-way merge of two devices' tasks
src/store.js         the tasks on this device (localStorage)
src/sync.js          this device and the private repo kept the same
src/repeat.js        a repeating task's next date
src/week.js          the Week view: seven days, a list of every day, or a month
src/quickadd.js      finds the day and time in a typed line, English or Hebrew
src/addlink.js       reads a link that fills in the add form (#add?title=...); its format is at the top of the file
src/askclaude.js     Ask Claude: the window with the question, message and tasks, its templates, and the bar on Today
