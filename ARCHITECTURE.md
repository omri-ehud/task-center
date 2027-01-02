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
src/locks.js         locks and opens a group board's files, and the pair of keys each person has
src/together.js      merges everyone's copies of a group board, field by field
src/groups.js        group boards: their gists, who's on them, and the tasks and settings the rest of the app reads
src/sharing.js       the window that shares, invites and joins, for a board or a question bank, and the people card above a group board
src/bankjoin.js      joins several people's copies of one question bank: who added what and how, the changes, who may do what. Draws and saves nothing
src/sharedbanks.js   gets a shared bank from person to person: its gists, invitations, leaving and stopping
src/togetherpages.js the pages of a shared bank: Together, what goes along, the bank as files, choosing one's questions, "Same question?", reporting
src/repeat.js        a repeating task's next date
src/week.js          the Week view: seven days, a list of every day, or a month
src/quickadd.js      finds the day and time in a typed line, English or Hebrew
src/addlink.js       reads a link that fills in the add form (#add?title=...); its format is at the top of the file
src/calendar.js      a task's event in Google Calendar: the address that fills one in, and reading one that's there
src/askclaude.js     Ask Claude: the window with the question, message and tasks, its templates, and the bar on Today
src/templates.js     task templates: their icons, tiles, chips and suggestions
src/tags.js          tag and category names per board, sharing them, and picking tags
src/lessons.js       the Welcome board: its tasks, when each ticks itself, and what a new app leaves behind when it joins a list
src/boards.js        which boards there are, their settings window, list and tiles
src/moves.js         how the list moves when it changes: rows glide, arrive and leave
src/menu.js          the app's own menu for every <select>, which stays as it is underneath
src/skills.js        what the Claude skills found: their part of Settings, the line on Today, and answering them
src/tasks.js         the lists, exam pages, and the add and edit form
src/bank.js          what a question bank is: checking its files, repeats, sorting a list, what's missed, choosing a mock, the score, whose answers there are. Draws and saves nothing
src/bankstore.js     the banks on this device (IndexedDB) and in the person's repo
src/practice.js      Exam prep, the pages at #prep: a bank, practising, a question's page, and its tie to an exam and prep tasks
src/mock.js          its mock exams, and the pages for taking, checking and printing one
src/pastexams.js     its past exams: the list, a page for each, and the same exam on the course's exam page
src/bankpages.js     its list, statistics, answer sheet and settings, adding a question, and opening a bank from its files
src/progress.js      how far someone is: each topic and kind of question, the last 7 days, why questions were missed, the next steps. Draws and saves nothing
src/progpages.js     its page in the bank and on the exam's page, and the four reasons under a missed question
src/material.js      what a course's documents, their terms, explanations and proposed answers are: reading and checking them, and finding the terms in a text. Draws and saves nothing
src/explain.js       the box with a term's definition beside it in the question being practised
src/practset.js      the settings of practising, in Settings and in a window over the question
src/matpages.js      their pages: adding and reading a document, the list of every term, a term's definition, what stands beside an answer, and writing a proposal
src/cards.js         flashcards: when a term comes back (FSRS-6), what the exam changes, and which come today. Draws and saves nothing
src/cardpages.js     their pages, and the question and rating wherever a term's definition shows
src/apkg.js          reads an Anki deck (.apkg) on the device, and finds the term each card is about by its name
src/decks.js         what's kept of a bank's Anki decks (decks.json), which term each picture is of, and the cards they make
src/deckpages.js     adding a deck, the wall where it's checked, the pictures under terms, and asking Claude to match them
src/askprops.js      asking Claude for proposed answers through the private repo: what it's told, and the checks on what comes back
src/mistakes.js      Report a mistake in a term, an explanation or a proposal: the window, the page they wait on, and Claude checking them
src/fresh.js         new questions that Claude writes: their file (fresh.json), what Claude is told, and the checks on what comes back. Draws nothing
src/freshpages.js    their pages: practising them, asking for more, and each set that was asked for
src/handover.js      what Claude is told when it makes a bank, and the checks on what comes back
src/byclaude.js      the two ways to let Claude make a bank: through the private repo, or in an ordinary chat
src/making.js        making a bank from exam files: the exams found, the topics to approve, the report, checking the unsure questions
src/docx.js          opens a Word file: its lines, what's marked in them, and pictures. No library
src/olddoc.js        opens an older Word file (.doc, Word 97 to 2003) the same way, without its pictures. No library
src/pdfread.js       opens a PDF with pdf.js: its lines, what's highlighted or bold, and pictures of parts of its pages
src/scanread.js      reads pages that are pictures: brings the readers, cuts out the pages and shares them between workers
src/scanstep.js      New bank's part about scans: the box that offers to read them, and the page while they're read
src/scanwork.js      a worker that finds the words in a picture of a page and says what they are
src/scanlines.js     makes lines of those words, with option letters and question numbers put right by where they stand
src/bankadd.js       works out what exam files add to a bank that's there: which exam each is, what's new, what stays. Draws and saves nothing
src/adding.js        puts that into the bank in one save, with its pictures, and takes it out again on Undo
src/examread.js      finds the questions, options and answers in those lines, pairs up an exam's files, sorts by topic; knows nothing of the page
src/hints.js         the hints: when each shows and where, their look, and the list in Settings
src/guide.js         what a hint's Proceed starts: dims all but the next thing to press
src/formats.js       reads and writes other apps' files (Todoist, TickTick, Google Tasks, Trello, .ics, CSV, lists, .zip); knows nothing of the page
src/xlsx.js          opens an Excel file: its sheets as rows of text, with links, comments and colored rows. No library, runs no formula
src/sheets.js        the page that checks a spreadsheet: which sheets, which board, what each column is
src/timetable.js     finds the classes in a calendar file, and every date each is held on; knows nothing of the page
src/schedule.js      the page that checks a class schedule: the week as a timetable, and what each class is
src/transfer.js      Export and Import in Settings: the tiles, each app's steps, the check before adding, undo, full copies, printing
src/settings.js      what the parts of Settings do: sync setup a page at a time, boards, looks
src/features.js      the Features part of Settings: ready sets, a search, and the switches in groups, with strips (pick one) and chips (pick any) for BOXES in tasks.js
src/setmenu.js       getting around Settings: its menu, its search and which part is open
src/history.js       the Earlier versions page, opened from Sync: what each sync changed, and putting it back
src/activity.js      what the app did in the last three days, for that report; never a task's words
src/report.js        the Reporting and Debugging page: this device's errors in a box to copy or post
src/welcome.js       the welcome page and its questions, for a device with no tasks yet, and the same questions from Help
src/invites.js       who is told about a new feature: whoever started before it came
src/news.js          the card on Today after an update, and the Changelog in About
src/builds.js        About's test builds and the Unreleased switch: lists them, makes the copy, opens one
src/testrun.js, testrun.css  inside an open build: keeps it to the copy, and the bar with Go back
src/scan.js          reads the setup QR code with the camera, on the device
src/vendor/jsqr/     jsQR 1.4.0, the QR reader scan.js loads, with its licence
src/vendor/fzstd/    fzstd 0.1.1, which unpacks Anki decks and deckpages.js loads, with its licence
src/vendor/pdfjs/    PDF.js 6.5.438 (the legacy build, for older browsers), which pdfread.js loads, with its licence
src/vendor/ort/      ONNX Runtime Web 1.31.1, which runs the readers of scans in scanwork.js, with its licence
src/vendor/scanread/ the readers: paddleocr-hebrew and PP-OCRv5's English one, with their licence and what was changed (NOTICE.txt)
src/vendor/fonts/    Inter, Inter Tight and Rubik (Hebrew), with their licences
src/keel/github.js, syncguard.js, qr.js  the GitHub calls, the checks before a sync, the setup QR (from keel)
src/styles.css       the tokens per theme ([data-theme]), then the styles
src/lang/he.js       the Hebrew words, keyed by the English in t() (loaded only in Hebrew)
src/lang/news.json   what each changelog line says in the app: Hebrew, and shorter English
src/keel/changelog.js  reads CHANGELOG.md (from keel)
src/keel/errlog.js   the errors this device hit (from keel, loaded first)
src/keel/platform.js where it runs: browser, phone or desktop (from keel)
src/keel/i18n.js     the reader's language: t(), rtl, dates and numbers (from keel)
src/keel/releases.js the update check and test builds (from keel)
src/keel/update.js   the update bar: on Android, Update downloads the APK and opens the installer; on the desktop app Tauri's updater installs and restarts (once the release has signed files); elsewhere the browser has it (from keel)
src/keel/motion.js   springs and moves, made in app.js (from keel)
src/keel/place.js    keeps a menu clear of the edges, and lets a mouse move sideways rows (from keel)
src/keel/sw-preview.js  the service worker's half of a test build (from keel)
test/run-all.js      runs every test/*.test.js (browser.js runs on its own: it needs Playwright)
test/sync.test.js    two devices on one repo, against a stand-in for GitHub
test/groups.test.js  people sharing boards: joining, changing, leaving, offline, against a stand-in for GitHub
test/bank.test.js    reading a bank, repeats, mocks and scores; test/bankstore.test.js  two devices with the same bank
test/bankadd.test.js adding exam files to a bank: which exam they are, what goes in, what stays, undo
test/skills.test.js  what answering a skill's suggestion writes
test/tasks-tool.test.js  tools/tasks.js beside the app's own sync, on one repo
test/summary-tool.test.js  tools/summary.js on a real clone of a made-up data repo
test/browser.js      uses the whole app in a browser, in both languages, and names any control no step used (BROWSER=webkit or android runs it there)
test/private.test.js no email, Moodle address, token or real question bank in this public repo
test/fixtures/       made-up tasks, a made-up question bank, and the stand-in for GitHub
test/news.test.js    every changelog line and note has its Hebrew in news.json
test/app.test.js     index.html, sw.js's ASSETS and the version agree
test/i18n.test.js    every language's table has the words the code uses (keel's check)
test/csp.test.js     the policy and the code under it (keel's check)
test/contrast.test.js  every theme's colour pairs pass WCAG AA (keel's check)
test/keel.test.js    keel's files weren't edited here (from keel)
server.js            the local server: this computer only (from keel)
tools/               release.js, keel-sync.js, keel-checks.js, android-version.js (from keel)
tools/tasks.js       reads and changes the tasks from a command line, for the Claude skills
tools/summary.js     brings a newer version of a course summary into a question bank, for the Claude skill that writes them
tools/build-www.js   copies sw.js's ASSETS into www/ (phones) or www-desktop/ (desktop), with app-build.json
tools/android-manifest.js  what the app adds to Capacitor's AndroidManifest.xml
tools/ios-project.js the iOS project's Info.plist keys and version
tools/sign-apk.sh    signs the APK with the release key, or a throwaway one
tools/test-build.sh  a pull request's build on the test-<branch> pre-release
tools/desktop-files.js  the desktop files under fixed names, and the updater's latest.json
package.json         the native builds' tools only (Capacitor, Tauri)
capacitor.config.json  the phone apps: id, name, colours
src-tauri/           the desktop app: one window on the same files, single instance, updater
assets/logo.svg      the phone apps' icon and splash (@capacitor/assets)
.github/workflows/   tests, Pages, android, ios, desktop, test-builds, delete-logs
```

android/, ios/, www/ and www-desktop/ are made in CI, never committed.

The files listed in `keel.lock.json` come from keel and are never edited
here: fix them in keel, release it, then `node tools/keel-sync.js v<x.y.z>`.

## Where tasks live

The store holds `{ items, ticks, meta, awaiting, skipped, past, exams }`,
each `{ id: doc }`, in localStorage under `task-center.data`. Everything on
screen is drawn from its snapshots, so the app works the same with no
connection and no sync. The first change made here asks the browser to
keep that storage (`keepData` in app.js). The browser may say no, so sync
or a saved copy is still the safe one.

`exams` held exam dates typed in Settings, and nothing in the app writes or
shows it now. It stays in the store so dates typed in an older version reach
the skills, which move them onto the exam's card.

With sync on, each collection is `tasks/<collection>.json` in the person's
own private repo, and `task-center.json` there holds the format number.
sync.js reads what changed, merges it (merge.js) and writes one commit on
exactly the head it read. If another device got there first, it starts
over. It runs 2 s after an edit, when the app comes back into view, and
once a minute while it's open.

The person's own choices are in `meta/prefs`: `tabs` (the boards)
and `features` (`{ idleon: false }` is off). tasks.js keeps every stored
task in `stored` and draws only `items`, the ones whose feature is on, so
a switch hides tasks and never changes them.

A task's board is its `tab`. `university`, `idleon` and `other` are built in,
because the Claude skills write to them; one a person adds has a key that
starts with b. `meta/prefs.tabs` keeps only what differs from the built-in
ones: `name`, `icon`, `courses` (it has exams and lectures), `hidden` (not in
the bar), `away` (not in Today and Week), `made`, `removed`. A removed
built-in board comes back when a task turns up in it, and a task whose board
was removed on another device shows on Other tasks. `today` and `week` are
views, not boards, so no task has them as its `tab`.

A task's tags are its `type` and the names in `tags`, shown together. `type`
is the first of them, because the skills write it and it picks the icon;
`task`, `exam` and `prep` are types that show no tag. `tags` holds only the
others, so changing the type is a change to `type` alone. The category is
`course`, which the skills write too. A board's names are in `meta/prefs.tabs.<board>`, as `tags`
and `cats`: `{ <name>: its order, or false when taken off the list }`. Names
its tasks use are offered too, without being stored. `share` is the key of the
board whose names this one uses, so names kept in sync are stored once and
every board in sync shares one list. Taking a board out copies the names to
it first. `copied` is `{ <board>: the day its names were copied here }`, only
for the list in the board's settings. Taking a name off a list never changes
a task.

A board's gray rows are what can't be done yet (`opens` is ahead, or
`waitingFor`). The checkbox that hides them leaves what's done in the list. It
shows only on a board, or in the days Week shows, with at least one (Today never
lists them), and the boards it's ticked on are
this device's own (`task-center-hide-gray` in localStorage), like the sort.

What's done is listed last ticked first, by the tick's `at` (`cmpDone` in
tasks.js), whatever the open tasks are sorted by. Moodle doesn't say when
something was handed in, so a task only Moodle marked done has no time: those
go last, by their latest date.

A task turned into an exam has `was`, the fields to go back to. On a Moodle
task the exam's `type`, `sittings` and `was` are all in its `mine`, so
Moodle's own deadline stays. Its sittings stay when it's turned back.
On screen a sitting is a "session" ("Session A"), or an exam where Exam prep
counts past ones. The saved fields keep the older word, as people's lists and
banks have it.

A repeating task has `repeat` (daily, weekly, 2weeks, monthly, yearly)
and a `due`. Ticking it writes no tick: it moves `due` to the next date,
sets `lastDone`, and keeps the day of the month in `repeatDay` when a
short month cut it. Idleon's dailies and weeklies are the exception: they
clear themselves by the clock, ticked or not.

`takes` is how long a task needs, as the person wrote it ("1-2h", "<1h").
It's text and nothing is worked out from it.

Subtasks are `subtasks` (`{ <id>: { title, n, done } }`): an object, so two
devices' changes merge step by step. `n` is the order and `done` is when it
was ticked, so a daily or weekly task's subtasks clear with its own tick.
A Moodle task's are in its `mine`. Moving a repeating task on clears them.

A new, empty app starts with the questions in welcome.js. Nothing is written
before their last button: `setUp` in tasks.js then stores the answers as
the person's own `tabs` and `features`, so the app's defaults, and with them
everyone who already has tasks, stay as they are. The boards offered have
fixed keys (`bwork`, `bhome`, `bhobbies`, and `bwelcome` for Welcome) with
their names in `STARTERS` in boards.js. "Set up again" in Help asks the same
questions with today's state marked and writes only what differs, with an
Undo. Unmarking Courses switches the feature off, which hides its tasks;
unmarking another board deletes it with its tasks, after a warning.

Welcome's tasks have a `step` (lessons.js). They aren't the person's own:
exports, Ask Claude, the hints and `tools/tasks.js read` pass over them, and
nothing can be added to that board. A device that connects to a list with
tasks in it brings only its own tasks and their boards (`joining`), never its
Welcome board or first choices.

Whatever deletes tasks without the person pressing Remove on them asks first
through `createSure` in dom.js: undoing an import, Undo this and going back a
day in Earlier versions, removing a group board that ended, and Set up again.
Something new that does so has to ask too. An exam's preparation tasks
whose exam is gone show on their own board.

Task templates are in `meta/prefs.templates` (`{ <id>: { icon, n, task } }`).
`task` holds an item's own fields, so adding from one copies them and gives
the copy a date. Where templates show (`tpltiles`, `tplbar`, `tpltype`) are
features; the last two are off until switched on (`OFF` in tasks.js).

Hints are the entries of `HINTS` in hints.js, which decides by `facts()` from
tasks.js. What the person did with them is in `meta/prefs.hints`: `off`, `look`
(`bulb`, or the note), `closed` (they don't pop up again) and `removed` (not in
the list either), so it follows them between devices. How many days each has
shown is only this device's (`task-center.hints` in localStorage).

## Calendar events

A task's form has a Calendar part, drawn by `drawCal` in tasks.js from the
task as it's stored. The app never asks Google for anything. It opens Google
Calendar with the event filled in, the person saves it there, and the app
asks if they did. Someone with the Claude skills (`calclaude`, on when a
skill has run) gets a checkbox instead, and Claude makes the event.

`eventId` is the event, and `eventCal` the calendar it's in when it was
attached by its address. `calAsked` is `{ by, at, due, sits }`: `me` saved an
event the app can't name, `claude` is asked to make one. The skills look for
the event by the mark in its description, store `eventId` and clear
`calAsked`, so there's never a second event. The marks are in calendar.js and
the skills hold the same ones. `sits` are the sittings of an exam that are
on the calendar. `calSeries` says the event repeats by itself, so moving
the task on doesn't set `calPending`, which otherwise says that the task
changed and its event didn't. Lectures, recitations, exam prep and Idleon
tasks have no Calendar part. A removed task keeps `calAsked` in `skipped`.
On a group board it's only the button, with no mark: the task is everyone's
and the calendar is one person's, so nothing about it is stored.

## Exam prep

Off until there's a question bank, or it's switched on in Settings, on the
welcome page or on an exam's page. In the bar it's before Today. It works with
no tasks at all: `tasks` is a switch too, and with it off the app is only the
pages at `#prep`. Nothing is removed by that, and the switch brings it back.

A question bank is questions in one file and answers in another (the format
is at the top of bank.js). Reading a file refuses fields it doesn't know,
and a question that tells its own answer, so the two never mix. Banks are too big for
localStorage, so bankstore.js keeps them in IndexedDB, and in the repo as
`banks/<id>/questions.json`, `answers.json`, `material.json`,
`proposals.json`, `fresh.json` and `pictures/`. They sync right
after the tasks do and merge question by question.

What the person did (done, missed, notes, mocks) isn't in the bank. It's in
the store's `practice` and syncs with the tasks; practice.js lists its keys.

- Practising asks each question by its newest wording: questions with the same
  `g` are one unit. A missed one comes back after 2 days, then after 4.
  On screen what's stored as `done` is "right", and "tried" is right and missed
  together, so a missed question never looks like an answer that wasn't kept.
- An answer reaches the page only after the person answered, asked for it, or
  opened it in the answer sheet. `meta/prefs.prep` says when. A mock never
  reads the answers file before Check my answers.
- Only official keys and highlighted copies count in a score. With neither,
  the question is left out of it and the person marks it.
- A bank is tied to one exam (`b:<bank>.exam`), on the exam's page or in the
  bank's settings, and an exam can have several. The exam's page holds the date,
  prep tasks, past exam files and lectures; practising, mocks, statistics and
  answers stay at `#prep`. tasks.js draws that page and asks practice.js for the
  bank's part (`forExam`, `progress`). Suggested prep tasks open there and have
  `prac`, which says how much practice finishes them; `tickPrep` in tasks.js
  ticks each one once.
- `meta/prefs.prepOffer` is false once the offer to turn Exam prep on was
  closed, on every exam's page.
- Exams saved for later (`b:<bank>.saved`) stay out of practice, mocks and
  the lists until they're taken, and no other page names them on a question.
- **A past exam isn't a mock.** A mock is a person's own mix. An attempt at a
  real exam is kept beside the mocks (`m:<id>`) with `s`, its sitting, and
  mock.js shows both. One from before `s` is known by the exam's name.
- `b:<bank>.past` pairs a sitting with the same exam in the course's
  `pastExams`. The app suggests pairs by their dates and a person confirms.
  The first checked attempt then ticks it there, and fills an empty score box
  when at least 80% of the questions have something official to check against.
- A question whose exam nobody knows is in a sitting with `mixed`: practised
  and in mocks, but in no past exam. `maybe` is a guess with its reason, and
  only a person makes it certain. An app from before them refuses a bank file
  with these two fields.

- **Progress** (`#prep/<bank>/progress`, and a part of the exam's page) reads
  only results and only what practice may show, never an answer. The first step
  is the topic with the most to gain: its share of a recent exam, times what
  isn't right in it yet. In the last 10 days a whole exam comes first. Nothing
  is said about a topic or a kind of question under 5 answers, and no grade is
  predicted: this little data would make it a guess that looks exact.
- A question keeps only its last result, so each day has a record too,
  `l:<bank>:<day>`, with how each question tried that day went. It's by question
  and not a count, so two devices used on one day add up (merge.js). Trade-off:
  the private repo now also tells on which days someone practised what. It
  stays there and on the devices.
- `slip` on a missed question is why it was missed, if the person said. It goes
  once the question is right. `prefs.prep.slips` false stops asking.

### Course material and proposed answers

Two more files beside a bank, each apart from the supplied answers so neither
can be taken for one (the format is at the top of material.js):

- `material.json`: documents as chapters, parts under them, and terms with a
  definition, found in a glossary table or list. A newer version of a document
  keeps the ids of the parts and terms that are still there, so links to them
  still work. `prefs.prep.terms` is what pressing a term does: `here`,
  `summary`, or both when it's left out. `prefs.prep.explain` true highlights the
  terms of the question being practised too (explain.js). It's off at first and
  never in a mock exam, since a definition can hint at the answer.
- A document's links to its own places are kept from Markdown, HTML and Word as
  `[[words|part]]`. Where it names a chapter ("chapter 3") or has a part's title
  in quotes, that's found when it's drawn (`placesIn` in material.js), so it
  works for a PDF and for a document that was added before. The links drawn
  inside a PDF aren't read.
- A document's terms are tinted the first time each chapter says one, except where
  a chapter link is or in a glossary, unless `prefs.prep.marks` is false.
  Pressing one shows its definition there and the questions about it, which
  `#prep/<bank>/go/about-<term>` practises. Those come from what practice may
  show, so never from a sitting saved for a mock, and a question that has the
  term only in an option is left out, since that would hint at its answer
  (`termsAsked` in material.js). A term with none shows its definition alone.
- A term the person unmarked has `off: "mark"`: it isn't tinted or linked by
  itself, but is still on the page of all terms and counted in questions. A
  removed one has `off: "gone"` and shows nowhere but that page's Removed terms.
  The record stays, so a newer version of the document doesn't bring it back and
  a link written to it (`[[words|term]]`) is still valid, shown as plain words.
  An app from before `off` marks both as before.
- A term, a proposal and an explanation can say where the course teaches it
  (`src`, a lecture and the place in it). It shows as a tag under the words
  (`srcTag` in practice.js), only once they show. A newer version of a document
  keeps a term's `src` as long as its definition is the same, and a correction
  (mistakes.js) drops it with the words it was about. An app from before `src`
  syncs such a bank and keeps the field without showing it, but refuses one
  opened from a file, and drops it from the terms if a document is added again
  there.
- The page of all terms sorts by the newest exam that names a term and by
  chapter (`sortTerms` in material.js). It too reads only what practice may
  show, so a term's place never tells what's in an exam saved for a mock.
- **Flashcards** (`#prep/<bank>/cards`). A card is `practice/c:<bank>:<name>`, by
  the term's first name and not its id, which a later term can get. A renamed
  term is found by a name it kept. Only the last rating's results are kept; the
  day a card comes back is worked out from them (`dueOf` in cards.js), so moving
  the exam moves every card.
- The schedule is FSRS-6 with its default weights at 90%, the one Anki uses,
  written here because the app has no dependencies. `test/cards.test.js` holds
  numbers from ts-fsrs to compare with.
- Before an exam, a card that would come after it comes once in the last 3
  days instead, and nothing new starts then. After it, the page asks whether to
  go on or pause.
- New cards come by how many questions name the term, by the question's words
  alone and only from what practice may show, for the reason above.
- Wherever a definition shows (`testHtml` in cardpages.js) it's asked for
  first, unless `prefs.prep.ask` is false, and a rating there counts on the same
  card. Taking a mock or a past exam never shows one.
- Today's line (`#cardLine`, filled by `todayLine`) and the prep task of kind
  `cards` read the material, so they wait for the banks to open.
- The file for Anki is text, not an `.apkg`, which would need a database
  library. Each note's id comes from the bank and the term's name (`ankiFile`),
  so importing again updates the same cards. Ratings aren't in it.
- Two devices that rated one card: the later rating wins whole (merge.js).
- **Anki decks** (apkg.js, decks.js, deckpages.js) bring pictures. A card with a
  picture and a name joins the term of that name, and the picture then shows
  under the term's definition and is a flashcard of its own, `pic/<card>`. An
  unclear name waits for the person on a wall of the deck's pictures. A card
  with no term keeps its own name, and joins by itself once a term has it.
- The database in a deck is read by apkg.js itself. A library would need
  WebAssembly, which the page's policy keeps out.
- A card keeps its term's first name, not its id, and its own id is the deck's
  and the note's. So the same deck added again keeps every choice and rating.
- `decks.json` is a file of its own because everything in `material.json` goes
  out with a shared bank, and a deck may not be the person's to pass on.
- A deck's pictures are named by a hash and their size, since the names in the
  deck give the answer away. One that no card has is deleted from the repo and
  the devices at the next sync (`round` in bankstore.js). While a deck is being
  checked its pictures and `aside:<bank>/anki-deck` are only on that device.
- A third of a day's new cards are pictures while there are both (`todays` in
  cards.js), and two about one term are kept apart (`apart` in decks.js).
- With `prefs.prep.decks` "claude", a deck can go to Claude on a branch of its
  own, `deck-<bank>-<time>`: the pictures, their names and the terms, and no
  question. What it's sure of is joined, unless the name said another term, and
  the rest waits on the wall.
- `proposals.json`: `me` and `claude` hold proposed answers, `whys` explains
  supplied ones. Each maker has a collection of its own, since the merge would
  drop one of two new records with the same id.
- An app from before these files leaves them alone (`PATH` in bankstore.js).
- A proposal shows only where the supplied answer, or that there's none, shows
  already (`answerHtml` in matpages.js), never counts in a score, and hides with
  `prefs.prep.proposed` false. With nothing supplied, a question's own page
  covers it until it's asked for.
- A person can propose only after a wrong answer, or when nothing official was
  supplied.
- **Asking Claude** (askprops.js) puts the questions with no supplied answer
  and the course material on a branch of their own, `proposals-<bank>-<time>`.
  The unsure ones go too, and Claude also says what makes each unsure (`doubt`
  on its proposal). What their file marks is in `marks.json`, which it's told to
  open only once its own answers are pushed. No other supplied answer is ever in
  it, nor a question of an exam saved for later. What comes back is taken only for the questions that were asked and
  only if material.js finds nothing wrong, and then the branches are deleted.
- **A reported mistake** (mistakes.js) is `practice/r:<bank>:<key>`. It keeps a
  hash of the reported words, so it ends once they change and never moves to a
  later term with the same id. Claude checks them on a branch of its own,
  `reports-<bank>-<time>`, and what it finds waits until the person uses it. A
  report about an exam saved for later isn't shown, counted or sent. A newer
  version of a document brings its own definitions back over a correction.
- In a shared bank, a report on something everyone has goes to the others too,
  as `r/<person>/<key>` in `shared.json`. "It's fine" there ends it for all. A
  person can correct a term for everyone, but never someone else's document.
- What can be done to a term, an explanation or a proposal is behind three dots
  (`dots` in practice.js), a select that menu.js opens as any other.
- **Questions Claude wrote** are in `fresh.json`, never in `questions.json`:
  everything there feeds the counts, the repeats and the past exams, and these
  never may. `sets` is what was asked for, `qs` the questions, each with its
  answer, reasons and where the material says so. Practising and mocks reach
  both kinds through `qAt` in practice.js, and nothing else does. A mock keeps
  their score apart (`checked.own`). Whoever changes how a question is drawn
  keeps the tag on it, before the answer and after.
- They're asked for in two steps, each on a branch or in a chat of its own.
  `questions-<bank>-<time>` gets the course material and a few real questions
  with no answers. `solve-<bank>-<time>` gets the new ones with no answers, and
  only those where both agree come in. Until then they wait in `wait`, locked
  (locks.js), with the key in the store's `practice`. That keeps a Claude that
  reads the repo from coming across the answers. It isn't a secret from anyone
  who can read the repo, since the key is there too.
- A new question too close to a real one is left out. The page says how many and
  never which, since it could be one from an exam saved for later.
- A reported one (`m_<question>`) isn't asked until that's settled.
- In a shared bank they stay the person's own until `without.fresh` is false,
  which sends them as `fs/<set>` and `fq/<question>`. An app from before these
  leaves those alone.
- A document's words are drawn as text. An HTML file is parsed apart from the
  page (DOMParser), so nothing in it runs or loads.

### A bank from exam files

New bank reads a folder of PDF and Word files on the device (making.js).
Nothing is sent, and no AI is asked: examread.js goes by numbers, letters
and marks.

- A PDF has no lines, only pieces of words with places. `linesOf` puts them in the
  order they're read: from the right on a Hebrew page, with English and numbers
  from the left, and a column at a time where a gap has questions on both sides.
  pdfread.js says what's highlighted, by a note laid over the page or a box painted
  under the words. One that covers most of a page marks nothing.
- Where questions begin and how many options they have is tried in several
  ways, and the one that leaves most questions whole is kept (`splitUp`).
- An old .doc (olddoc.js) is read without its pictures. A question that had one
  gets the `picture` doubt. An older kind or a locked file is left out.
- White highlighting can't be seen, so it isn't a mark. A box hidden under
  another highlight counts, though it can't be seen either.
- A scan has no words, only pictures. scanread.js draws its pages at 200 dots an
  inch, cuts the page out of a picture of a screen, and parts two pages that stand
  side by side. Small pictures are made bigger by its own cubic code, since the
  browser's way is too blurred to read. In scanwork.js one reader finds the words
  and two say what they are, Hebrew and English. Each word has `sure`.
- The letters and numbers at the side of a scan are read worst and matter most.
  scanlines.js finds the ones that stand under each other and goes by their order.
  In tiny print only, a word no exam has that is one look-alike letter (ח and ה, ו
  and ר) from one that does is taken as that one.
- What was read from a scan stays with its file (`scanned`), also in banks.aside,
  so going on after a reload doesn't read it again. A word under 0.5 `sure` gives
  its question the `words` doubt and is underlined while it's checked. A word
  that's wrong but looks sure isn't caught, so the exam says it came from a scan.
- The offer shows only when the app reads files itself. Where Claude reads them,
  scans go to Claude as before.
- What's marked in a reconstruction is a student's answer, never official.
- Files that hold the same questions are one exam, unless they say different
  dates. A key goes with the exam whose date it names. The person can change
  both before anything is saved.
- Answers are only copied: from a key, a marked copy or a student's copy, each
  under its own `from`. One that fits no option is never moved to another. It
  waits beside the question and goes in if it fits once the options are fixed.
- A question that may have been read wrong has `doubt`. It's in the bank, but
  practice, mocks, statistics and the list leave it out until it's checked, or
  until `b:<bank>.unsure` is switched on in the list.
- `doubt` is also for a question that was read right but is unclear in the exam
  itself (`marks`, `clash`, `fit`), so any bank can have a list to check. What
  the file marks is on its card beside Claude's answer, covered, and so is why
  it's unsure, since that can hint at the answer. How a question was read wrong
  shows at once: it's what to look for on its page. Taking the whole exam keeps these.
- A sync never redraws a page with a form on it, or one where nothing changed
  (`drawAgain` in practice.js), so buttons stay under the finger and
  what's typed or being chosen there stays.
- Nothing in an exam saved for later is in the list before it was taken.
  The page only says how many wait.
- Each exam is saved as soon as it's read. Until the last one is in, the files
  themselves wait in `banks.aside`, which never syncs, so it can go on after a
  stop. The picture of an unsure question's page is there too, and goes once
  the question is checked.
- A file with several exams is cut where its numbers start again under another
  exam's date (`splitExams`). A file with no date is asked about, and one that
  holds several exams nobody can name goes to the `mixed` sitting.
- Topics come from a syllabus, a list Claude gave in a chat, or the person.
  No question is sorted before the list is approved.
- **Claude instead of the device** is a choice in Settings, Exam prep
  (`prefs.prep.by`: `device`, `repo` or `chat`). The app still reads the files
  first and shows the exams, so only what the person keeps is handed over.
  - `repo`: the originals, the app's own reading of them, a copy of bank.js and
    INSTRUCTIONS.md go in one commit with no parent on a branch of their own,
    `exams-<bank>`. sync.js reads one branch only, so nothing of it reaches the
    tasks. A Claude session may push to a branch of another name, so the app
    looks at them all for `banks/<bank>/questions.json`, and takes it in when
    `report.json` says it's done. `b:<bank>.hand` keeps where it all is, on
    every device, until the files are deleted.
  - `chat`: one exam at a time. The files wait in `banks.aside`, and
    `b:<bank>.chat` counts the exams still to come.
  - What comes back is checked like a bank file and then some (`takeBack`): only
    the exams that were given, only known fields, answers only in their own
    file. A question whose words aren't in the file's own text is unsure.
  - Claude also answers each question it marks as unsure itself, under `claude`
    in the answers file. That goes in as its proposal (`takeBack`), never among
    the supplied answers.
- **Files for a bank that's there** (`#prep/<bank>/addfiles`) are read the same
  way, then shown in three groups: new exams, what's for exams the bank has, and
  what adds nothing. Nothing goes in before it's pressed (bankadd.js, adding.js).
  - An exam is one the bank has if most of its questions are the same and the
    dates don't say otherwise, or if the dates agree and some of the questions
    do. A key alone goes by its date, and with none it waits for the person to
    say. The person can change any of it.
  - Nothing there is written over. A question or an answer goes in only where
    the bank has none, one that says otherwise is only counted, and old ids and
    topics stay, so what was practised still fits. The one thing replaced is an
    unsure question that a better copy has read well.
  - A new exam's id comes from its name and a new question's from its exam and
    words, so two people who add the same file to a shared bank get one.
    An answer to a question someone else added is left to them or the owner.
  - With Claude chosen, only the exams that are new to the bank, and files the app
    can't read, are handed over. The rest goes in on the device. In the repo they have a
    `b:<id>.hand` of their own with `into`, and what comes back joins the bank
    the same way. Claude is given the bank's topics, and none it makes up go in.
- pdf.js is 1.9 MB, so it's in sw.js's `LATER`: kept for offline the first time
  it's used, not when the app is installed.

## Group boards

A board shared with other people. It isn't in anyone's private repo: it's in
secret gists, locked on the device before they're sent. In the code it's
always a "group board", because boards that share names (`share`, above) are
another thing.

- **What the app reads.** tasks.js and boards.js use `groups.db`, not the
  store. It has the same calls and adds the group boards' tasks, ticks and
  settings to the person's own. A write goes by the task's `tab`, so moving a
  task on or off a group board is an ordinary edit. The store itself never
  holds a group board's task, and neither does a full copy.
- **Where it is.** Each person has one secret gist per board, with a file for
  each of their devices, so no two devices ever write the same file. Everyone
  reads everyone's and merges. A round runs after each sync and 2 s after an
  edit on a group board.
- **How it merges.** Every field is `[value, time]`, and the later one wins
  (together.js). A removed task leaves a `gone` mark for a while, and a change
  made after it brings the task back. What arrives is checked against `KINDS`
  there, so a new field on a group board's task needs its line in it.
- **The keys.** Each person has a pair (ECDH P-256). The public half is in a
  public gist, `task-center-hello.json`, beside a `box` of messages, each
  locked for one GitHub account: an invitation, with the board's key, or word
  of being taken off. The private half and the boards' keys are in
  `meta/groups` in the person's private repo, so their other devices have
  them. Files are locked with AES-GCM.
- **An invitation link** is `#join=<GitHub name>`: who to look for, and no
  secret. The app of whoever shares has to be open once after the other person
  turns sharing on, because only then is there a public half to lock the key for.
- **People.** The one who shared a board adds and removes people. When someone
  leaves or is removed, the board gets a new key. `who` on a task holds the
  GitHub names it's for.
- Exams, Moodle's tasks and prep tasks stay on boards of one's own, because
  the skills write them to the private repo. The skills don't see a group board
  at all, and tools/tasks.js never shows its keys.

## Themes

The names are in `THEMES` in start.js, a light half and a dark half; the
words are in settings.js and the colours in styles.css. This device keeps
one of each half (`task-center.theme.light` and `.dark`) and follows the
system between them. `task-center.theme` is set only when one theme is on
for always. They don't sync.

The page's head has its own tokens (`--head`, `--on-head`, `--soft`, and
`--hot` for the overdue count), apart from filled controls (`--g`, `--on-g`)
and highlights (`--lime`, `--on-lime`). Some themes have dark text on `--g`,
so text on a colour always uses that colour's own `--on-` token. start.js
also gives `theme-color` the head's colour, for an installed app's bar.

## The Claude skills

The skills that keep this list (Moodle deadlines, mail, "add task") use
`tools/tasks.js` from a clone of this repo, on a clone of the data repo, and never write the data repo's
files themselves. It reads the tasks as the app shows them and writes a list
of changes as one commit, merged with merge.js. It differs from a device in
one thing: when the person changed the same field meanwhile, theirs wins.
It reads `eff`, `isDone`, `movesOn` and `moveOn`'s rules over again, because
tasks.js draws the page as it goes, so a change to one of those is made in
both. It never writes `meta/prefs`.

`tools/summary.js` does what "Bring in a newer version" does in the app
(`addTo` in material.js), from a clone, so a skill that updates a course
summary can update the bank's copy too. It writes only `material.json`. It
differs from the app in what it stops for: a term listed twice, terms that
would go, and a heading that explanations rest on, which `--renamed` carries
over. A definition that was corrected in the app and not in the summary stays
corrected: it's one whose wording in the summary is an older one in the
repo's history.

What they find while nobody is there to answer waits in `awaiting`; what was
turned down or removed is in `skipped`, and deadlines that went by are in
`past`. skills.js shows the three in Settings (`#settings/claude`), with a
line on Today while something waits. Add makes a suggestion an item under
the same id, and Don't offer again puts it in `skipped`. Only a plain new
task can be answered there (`canAnswer`): a changed date, an exam date or a
calendar change goes through a chat, because turning one down would hide its
task from every later check. The app itself never makes a calendar
event (Calendar events, above).
Offer again deletes the `skipped` doc, no more. The whole part is the switch
`tracker`, on by itself only for someone who uses the skills.

## Earlier versions

Each sync that changed something is a commit in the data repo. history.js
asks for the commits under `tasks/` a page at a time, reads `items` and
`ticks` of each, and compares every one with the one before it. A file is
fetched once, by its sha. Undo this takes one change out of the tasks as
they are now: the fields it touched go back, later edits stay (`back`).
Going back to before a day puts every task and tick as it was then. Both
write through tasks.js's `putBack`, are commits themselves, and so can be
undone here too. Other collections (what was skipped, settings) aren't
listed.

## Export and Import

formats.js turns text into task records and back, and transfer.js does the
rest. `read` names the app a file came from by its shape, whichever tile was
pressed, and counts what it had to leave out (`lost`), which the page says
before anything is added. tasks.js makes the records (`forFiles`) and turns
them into tasks (`fromFiles`), so the stored shape stays in one place.

An import is one `store.replace` of new ids starting with `f-`. Except for the
classes below, it never changes a task that's here: one with the same title and day starts
unticked, unless both have notes and those differ. The last import's ids are kept on this device (`task-center.lastimport`), so
Undo works after a reload. A full copy adds what's missing and nothing else.

A spreadsheet (.xlsx, or a CSV that isn't Todoist's or TickTick's) first goes
through sheets.js. `guess` finds the headings' row and what each column is,
the person checks it, and `readSheet` makes the records. What has no place of
its own goes in the note, and what can't come over (colors, rows with no
title) is counted and said. A sheet whose rows are all in another one starts
off. A sheet can go to a new board, made in the same `store.replace`, kept in
`lastimport` as `["board", key]`, and removed by Undo while nothing else is on it.

A calendar with classes in it goes through schedule.js. timetable.js reads each
weekly event (and three or more single events of one name) as a class: its
rule, the dates taken out (EXDATE), and the ones moved or cancelled
(RECURRENCE-ID). Every date becomes a task whose id, `c-` and a hash, comes from
the event's UID and the day it was first set for. So two devices bringing in
one file don't add it twice, and a class that moved keeps its id. The task has
`heldAt`, the start as the calendar had it, and a lecture or recitation has
`opens`, when it's over. Until then the board folds it into one line
(`isComing` in tasks.js). Only the name, the time and the room are kept.

The same calendar later brings in what's new, and offers to move or take off
what changed. A task that's ticked, or whose `due` isn't its `heldAt` any more
(the person gave it another date), is never touched, and one that was removed
starts unticked. For Undo, `lastimport` keeps these as they were, as
`["was", id, task]`. A class with no end asks for the last day. An end more than
a year away counts as none, so no file can add thousands of tasks.

Any import can go to a new board. "Import Board" in the window that adds one
opens Import with what was typed there (`board` in transfer.js: `name`, and
`look` for the icon and switches). It's kept in memory only, until the tasks
are added or the page is left.

xlsx.js reads the XML with patterns, not the browser's parser, so the same
code runs in Node's tests. An .xlsx that unpacks to more than 80 MB is refused.
A date is what the cell shows: an hour its format hides is left out.

A new app needs a reader in formats.js, its steps in `IN` in transfer.js and
a made-up file in `test/formats.test.js`. The steps name the other app's own
buttons, so they go stale when that app changes.

## How the list moves

`render()` in tasks.js runs `drawTasks()` inside moves.js's `glide`, which
notes where every row is, lets the draw replace them, and starts each from
where it was. The rows are in their final places at once, so a tick never
waits for a move. Another board, day or search is a new list and doesn't
move, nor does anything before the first touch. A draw whose HTML is the
same as the last leaves the page alone: saving a tick draws again, which
would cut the move short.

Every press in Settings changes the address, and so draws the list behind its
window. What's above the list has its final place before `glide` measures
(`todayBars`), or the list slides at each press. The news card also waits for
the window to close before it goes.

A `<select>` keeps its value, label and events. menu.js only stops the
browser's own list from opening and shows its menu instead, so code that
reads or changes a select needs nothing new. A select with `data-picks`
(the sort of the question list and of the terms) takes several in order: read
the attribute, not the value, which is only the first of them. One is always
on, unless its first option is hidden, which stands for none (the terms, from
A to Z). With `data-checks` too it's a menu of checkboxes (the topics of the
questions, of the unsure ones and of the terms): any of them or none, and an
option `*` for all or none. `topicSelect` and `topicPicks` in practice.js make
and read it. While such a menu is open its page redraws only what's under it,
or the menu would lose its select. The boards window is a
`<dialog>`, above everything else, so a menu for a select in it goes inside.

## A new release on the web

sw.js serves only the files its own version was installed with. A new
release is stored beside it and waits, so a page never mixes two releases.
`watchVersion` in app.js then shows the update bar: Reload tells the waiting
version to take over and loads the page again. It does so by itself if the
app was opened under 15 seconds ago and nothing was touched, and closing the
app does it too. An open app looks for a release every five minutes while
it's on screen, and on coming back to it. A version follows `CACHE` in sw.js,
which only a release changes, so a merge without a version bump reaches new
visitors only.

Two releases can come close together, and then one is still being stored while
the one before it takes over. So a version that takes over deletes only older
versions' files, by the number in `CACHE`, and a page that's already loading
again leaves the newer version to the next page.

After the new version opens, news.js puts a card on Today with what changed
since the version whose news this device last saw (`task-center.news` in
localStorage). Opening What's new or closing the card marks it seen, so a few
updates in one day make one card. It lists nothing newer than the version
that runs.

The card also invites people to try a new feature, if they started before it
came. There are no accounts, so the app notes in `meta/prefs.knows` which
features a person needn't be told of. The first thing kept in an empty app
writes all there are; a list with no note is from before. Trying one, having
it on or closing the card adds it. The note syncs, and a device that joins a
list takes the list's (`joining` in lessons.js). It stays after What's new is
read, and the hints switch doesn't hide it. A new feature worth an invitation is an
entry in `INVITES` in news.js, in the same change that adds the feature.
Without one, nobody is invited.

## Trying a build

About opens two kinds: an open pull request of this repo with the label
`test build`, and main's newest commit when `changes/` has notes no release
took (the Unreleased switch). keel's releases.js notes the commit in a cache
and sw-preview.js serves its files from raw.githubusercontent.com, on that
device only, until Go back.

The build shares the app's address, so its storage would be the real one.
builds.js first copies the tasks and settings to keys that start with
`testing:`, without the sync token. sw.js puts testrun.js, always the
release's own, ahead of the build's scripts: there localStorage reads and
writes only the copy, a token can't be stored, and `fetch` refuses to write
to GitHub. builds.js opens nothing unless the running service worker says it
does this. Go back drops the copy. A newer commit is offered on the bar and
keeps the copy; a merged or closed pull request says it's finished.

## Shared question banks

A question bank a few people add to (up to about ten). Everyone has the whole
bank in their own app and private repo, as any other, so it works offline and
leaving takes nothing away. It travels as group boards do: secret gists, one per
person and bank, packed and locked, and invitations through the hello gist
(sharedbanks.js uses groups.js's keys, messages and rounds through `also`).

- **Beside the bank is `shared.json`** (its fields are at the top of
  bankjoin.js): whose each thing is, with a hash. Whatever no longer fits its
  hash was changed here, by the person, by another device or by Claude in the
  repo, and gets this person's mark. So nothing that changes a bank has to know
  about sharing; it only goes through `banks.whole`, `edit` or `change`.
- **`added` says who added each question, when and how**: `hand`, `files` or
  `claude`. A question keeps them when others change it.
- **Never shared:** progress, scores, notes, settings, the tied exam, which
  exams are saved for later and which questions one leaves out. Those are in
  `practice`, as before. Nothing about a saved exam shows in the changes, their
  count or the reports (`mayShow`).
- **Rights are checked when a copy is read** (`mayChange`), so they hold
  whatever another app sends. Everyone adds and fixes questions; a supplied
  answer changes, and a question goes, only by whoever added it or the owner.
  What someone else changed without the right is read again from the others.
- **What every app works out alike gets the same mark in all**: identical
  questions join by themselves, and two supplied answers that differ put a
  `clash` doubt on both, which keeps them out of scores until settled.
- **Choosing** (`#prep/<bank>/mine`) keeps `leave: { "<who>|<how>": true }`
  with what the person set for the bank. practice.js gives every page `banks`
  without those questions, and `raw` with all of them. What saves, shares or
  exports a bank uses `raw`.
- **As files:** the same record in two files, questions and answers apart.
  Opening one that belongs to a bank here joins it instead of replacing the
  bank. Someone without GitHub is `file-<random>` until they have an account.
- A new exam's or topic's id comes from its name, so two people who add the same
  one add one. A friend's documents are numbered from 500.

## Trade-offs

What the app gives up on purpose, said plainly. A change that adds one
adds a line here.

- **Reading scans runs WebAssembly**, which the page's own policy forbids. It
  runs in a worker, which has no policy of its own on GitHub Pages, so the page's
  stays strict. The worker gets pictures of pages and gives back words, and it
  loads nothing but the app's own files.
- **The readers of scans are 43 MB**, brought once when first needed, and they
  misread about 3 words in 100 on a clean page and 6 on a rough one.
- **The token is in localStorage**, readable by any page on the same
  address. That includes the owner's other GitHub Pages sites on
  omri-ehud.github.io, and not all of their code is the owner's: a copy of
  Waypage, which is danielnoam's, is there. Nothing untrusted should be
  published there, and Your privacy says so to the person. The
  setup steps ask for a token that reaches only the data repo.
- **Claude's proposals can be wrong**, and nothing here can tell. They say who
  made them and how sure it was, and stay out of scores. Asking for them sends
  the questions and the course material to Claude, through the private repo. For
  the unsure ones what the exam file marks goes along, and that Claude answers
  before looking at it is an instruction, not something the app can check.
- **Claude's new questions can be wrong or off the course** even when two
  sessions agree, since both are Claude and read the same material. So each says
  it's Claude's and not from an exam, and has a source to look up. That the
  second one hasn't seen the answers rests on a new session or chat, which the
  app can't check. The course material and some real questions go to Claude, and
  in an ordinary chat they go as a file the person attaches.
- **An Anki deck is someone else's file.** It's read as words and pictures, and
  no script or style in it is run or kept. Each picture is drawn anew before
  it's saved, so what else was in its file, such as where it was taken, is gone.
  The pictures may be under copyright, so they go only to the person's private
  repo and never into a shared bank. Removing a deck leaves it in the repo's
  history.
- **Letting Claude match a deck sends its pictures and the bank's terms to
  Claude**, through the private repo. It's off until it's switched on, and then
  each deck still waits for a press. The branch is deleted once it's done, but
  GitHub can keep deleted files for a while.
- **Course material is on the device unlocked too**, as text in IndexedDB,
  like the question banks below, and unlocked in the private repo.
- **Question banks are on the device unlocked**, and past exams may not be
  the person's to publish. As with tasks, any page on the same address could
  read them, and answers are only out of sight, not locked. The app never
  sends them anywhere but the person's private repo, and it checks that repo is
  private before connecting. Removing a bank leaves it in the repo's history.
- **Making a bank opens other people's PDF and Word files.** They're read by
  code in the page, so a file made to break it is a risk. pdf.js runs in a
  worker with the PDF's scripts, forms and WebAssembly off, the page's policy
  lets nothing in it reach another site. An old .doc is read by our own code (olddoc.js)
  in the page itself: it only takes numbers and words out of it, checks its places,
  and refuses what goes round in circles. Names and words from a file are
  always written as text. The exam files aren't kept once the bank is made.
- **Letting Claude make a bank sends the exams out.** It's off until chosen. The
  files go to the person's private repo and to Claude, and on a personal plan a
  setting in Claude decides whether chats may be used for training. The
  Claude GitHub App needs write access to that repo, which also holds the
  tasks. A file can hold words meant to steer Claude, so it's told to copy them
  and not to follow them, and the app checks what comes back. Not solving
  questions is an instruction too: the app can't prove an answer was copied.
  GitHub can keep deleted files for a while.
- **Asking Claude to check reports sends them with the course material** to the
  private repo and to Claude, after the person presses it. A reported
  explanation goes with its question's supplied answer, since it can't be
  checked without it. This is the only place one is sent for a check. Who
  reported something in a shared bank isn't sent. The branch is deleted once
  it's done, but GitHub can keep deleted files for a while.
- **Everyone on a shared bank sees who reported what** and the note with it,
  as with a reported question.
- **Let Claude suggest one sends the questions to Claude**, by the person's own
  copy and paste and never by itself. The options and the answers aren't in it.
- **A setup link holds the token.** It sits after the #, which browsers
  don't send, and leaves the address bar as soon as the app opens. The app
  names the repo and waits for Connect.
- **Scanning uses the camera**, only after Scan the code is pressed, and it
  goes off when a code is read, the page changes or the app is hidden.
  Frames are read on the device and dropped.
- **A problem report is public once it's posted.** Post on GitHub opens a
  new issue with the report in the address, so GitHub sees the text when the
  page opens, before Create is pressed. errlog.js cuts out tokens and the
  end of addresses; an error can still quote a word from a task, so the
  whole report is shown first and can be edited.
  activity.js's log says which kinds of things and fields changed, and when,
  but no task's words, so it shows when the person used the app. Post on
  GitHub asks each time before it publishes the log, and can post without
  it. It goes as a comment of its own, which delete-logs.yml deletes when the
  issue is closed or after 30 days. Emails already sent and copies people
  made can't be taken back. Sharing or downloading keeps the report private.
- **A test build is trusted code.** testrun.js stops mistakes, not an attack:
  code that means to can still reach the real storage at the same address. So
  only branches of this repo with the label are listed, never a fork's. Its
  list and files are asked of GitHub without a token, only when About's pages
  are used or a build is open.
- **Ask Claude sends tasks to Claude**, off until it's switched on. The text
  goes in the address of claude.ai/new, so it leaves the app when Open Claude
  is pressed, and claude.ai sees it then if a browser opens it instead of
  Claude's app. The whole text is shown first and can be edited. That
  claude.ai fills in the text from an address isn't documented for phones,
  so Copy is beside it.
- **Add to calendar sends the task to Google**, when it's pressed: the title,
  date, link, and the note's first 500 letters, in the address of Google
  Calendar. The Calendar part's Open Claude does the same with claude.ai, without
  the note. Google doesn't document that address, so it could stop working.
  The app holds no Google sign-in, so it can't see whether the event was
  saved or moved.
- **Anyone can write a link that fills in the add form.** Off until it's
  switched on; it's read as plain text, sits after the #, and only fills in
  the form. Adding is the person's press.
- **An exported file is plain text.** Anyone who has it can read the tasks.
  Nothing is sent anywhere: files are made and read on the device.
- **Todoist's file isn't protected from formulas.** A spreadsheet runs a cell
  that starts with =, so the spreadsheet file puts a ' before one. In
  Todoist's file that ' would end up in the task's name, so it's left as is,
  and the file is meant for Todoist, not for Excel.
- **Removed tasks stay in the data repo's history.** So does every older
  version of a task.
- **Two devices changing the same field**: the one that syncs last wins it.

- **The app installs its own updates** (keel's update.js). The Android
  app has REQUEST_INSTALL_PACKAGES and downloads the APK from the repo's
  public GitHub release over HTTPS, then hands it to Android's installer.
  Android shows its own install screen every time and only installs over
  the app if the APK is signed with the same key, so what this trusts is
  the GitHub account that publishes releases and the signing key.

- **Group boards need a wider token.** Gists: Read and write covers all of a
  person's gists, not only the app's. Whatever can read this address's
  localStorage (the first line here) can then read and change those too.
- **A secret gist is unlisted, not private.** Anyone with its address can open
  it, so everything in it is locked. GitHub still sees who reads whose, when,
  and how big it is. The hello gist is public: it shows that someone uses Task
  Center sharing, with a key and locked messages.
- **Someone taken off a group board keeps what they saw.** They can open the
  versions from their time on it, which GitHub keeps in each gist's history.
  What's written later has a new key.
- **Everyone on a group board can change all of it.** There's no view-only, and
  a person on it with their own code could write anything in its tasks. Fields
  the app doesn't know are dropped, and links are checked as any task's are.
- **A person is who GitHub says.** Keys are taken from the gist of the account
  that was typed, so a wrong name or an account that was broken into gets in.
- **On a group board the later change wins by the clock**, and a gist's file
  stops at about 1 MB: the board then says it's too big and stops syncing.
- **What's shared in a question bank can't be taken back.** Someone who leaves
  or is taken off keeps the bank as it was, answers and proposals included. A
  proposed answer shows who proposed it, and so that they may have got the
  question wrong; the box under it says so, and it can be kept to oneself.
- **A question bank given as files isn't locked.** Whoever has them reads them,
  and since they're plain text someone could write another person's name in one.
- **Everyone on a shared bank gets all its answers**, though the app shows each
  only after answering. Course material and answers belong to whoever made them,
  and it's the person sharing who has to know they may.
- **Someone on a shared bank with their own code can add or change questions**,
  within the rights above. Each change says whose it is and can be undone.

## Traps

Things that broke once and would again.

- **Settings is one place with two shapes.** Its parts are the
  `data-part` sections in index.html, and the address says which is open:
  `#settings/<part>`, or `#hints`, `#history` and `#report`. Where there's
  room (`wide` in dom.js) it's a window over the list, which stays drawn
  but `inert`; elsewhere the menu and each part are pages of their own. To
  send someone to a setting, set `location.hash`; a guide's step does it in
  `open()`. A new part needs a section, and a row and icon in setmenu.js.
  A page inside a part (the Changelog in About) needs a line in `INSIDE`
  there and a `.back` link to the part. Opening one is a step in the
  browser's history, in the window too, and its arrow undoes that step, so
  the arrow and the browser's Back never disagree.
- **`route()` in tasks.js decides between the lists, an exam and Exam prep.**
  Closing Settings empties the address, so `prepAt` remembers which `#prep`
  page was under it. The prep pages replace the list, so anything new beside
  the list has to be hidden in `route()` too.
- **Anything that finishes practice calls `settleTasks`**, or its prep task
  stays open until the app is next started. Ending a mock forgot to.
- **Whatever opens over the app goes through `setCover` in dom.js.** It makes
  everything under it `inert` and stops the page from scrolling. The task
  form is in `#edBox`, a plain element and not a `<dialog>`, because the
  hints' guide and the Undo message have to stay on top of it. The page
  behind it must not move: hints.js leaves a hint's room empty while the
  form is open. The form opens from a row's `data-open` or its name
  (`data-ed`), and leaves through `leaveEd`, which asks when something
  changed.
- **The first paint is the finished page.** The scripts are at the end of
  the body, so the browser once painted a white page with no tasks before
  they ran. start.js sets the theme and language in the head, and app.js is
  there too, with `defer blocking="render"`: it runs after every other
  script, and nothing is painted until it has drawn. So nothing between
  app.js starting and the first draw may wait on a timer, a request or a
  frame. Firefox ignores the hold and shows the empty page in the right
  colours. `node test/browser.js reload` checks all of it.
- **"New data loading…" needs a moment to show.** app.js puts it on the old
  page in `beforeunload`, and that page freezes as soon as the new one
  answers. From the cache that's instant, so sw.js holds a reload's answer
  for 60 ms. Without it, a slow computer never shows the note.
