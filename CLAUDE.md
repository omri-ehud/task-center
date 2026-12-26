# Task Center

Tasks, courses and exams in one list, synced through a private GitHub repo. Plain HTML, CSS and JS with **no build step
and no dependencies**, started from keel's template.

## Before anything

- `git pull --ff-only` first.
- Read **CONTRIBUTING.md** (the rules for every change, the notes files,
  versions and releases) and **RULES.md** (keel's rules that stop bugs
  and drift). Below is only what's specific to Claude sessions.

## Shipping

- `main` takes pull requests only. Open the PR, merge it once Tests is
  green, then check the runs.
- Lines for the changelog go in `changes/<branch>.md`, never CHANGELOG.md.
- Task Center is a web app for now. The Android, iOS and desktop workflows
  run only by hand.
- This repo is public. Real tasks, course names, Moodle links and email
  addresses never go in it, in a file, a commit message or a screenshot
  (`test/private.test.js` catches the addresses). Made-up tasks are in
  `test/fixtures/sample-tasks.js`.
- Shared files come from keel (the fork omri-ehud/keel): change them there, then
  sync with `node tools/keel-sync.js v<x.y.z>` in its own PR.

## Branch names

- Don't use the claude/... branch the session was handed. Before the
  first commit, make a branch named for the change: fix/<what>,
  feature/<what> or docs/<what>. Push only to that branch.

## Working with Omri

- Be direct. Push back when an idea or plan is weak, and say what was
  checked and what is a guess.
- Any security or privacy trade-off: say it plainly and write it in the
  PR description.
