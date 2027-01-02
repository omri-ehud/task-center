# Changelog

Every release of Task Center, newest first, in words a person using it would
use. Written only by `node tools/release.js x.y.z`, from the notes in
`changes/`.

## [0.52.1] - 2027-01-02

### Changed
- Done tasks are listed by when you ticked them, the latest first.

## [0.52.0] - 2027-01-01

### Added
- New bank reads scanned exams. When a PDF is only pictures, Read the scans reads its printed Hebrew and English on your device, with nothing sent anywhere. The first time brings a 43 MB reader, and after that it works offline.
- A scan gets a few words wrong, about 3 in 100 on a clean page and 6 on a rough one. Questions with a word that was hard to read wait under Check the questions, with that word underlined beside its page.

## [0.51.0] - 2026-12-31

### Added
- Claude can write new questions for a question bank. Under More, Claude's questions, you pick the topics and how many, and a second Claude solves them without seeing the answers. Only the ones where both agree come in.
- Every question Claude wrote says Written by Claude and Not from an exam, before you answer and after. They have counts and a mock score of their own, and join normal practice, mocks or a shared bank only if you say so.
- A mistake in a question Claude wrote can be reported, and it isn't asked again until that's settled.
- Progress, a new part of an exam's page and of each question bank: what to do next and why, where you stand, what you do well, and every topic, kind of question and term with how it's going.
- Every step Progress suggests opens the right practice, and can be added to your tasks, where it ticks itself.
- Why did you miss it? Under a question you missed you can say whether you didn't know, mixed things up, misread or guessed, and Progress says what to change. It can be turned off in Settings, Exam prep.
- From now on the app keeps how each day's questions went, so Progress can compare the last 7 days with the 7 before. It's kept with your tasks, on this device and in your private repo.

## [0.50.0] - 2026-12-30

### Added
- Add exam files to a question bank you already have: new exams, answer keys and better copies, in PDF or Word. It's in Past exams and in the bank's settings.
- Before anything goes in, you see which exams are new, what's for exams you already have, and what adds nothing. What you practised, your topics and what you fixed stay as they are, and it can be undone.
- It works with Claude too: only the exams that are new go to it, and what it makes joins your bank, sorted by the topics you have.
- New bank reads old Word files (.doc) too, and the answer table the university's scanner prints. Pictures in an old file aren't read, so their questions wait in Check the questions.

### Fixed
- PDFs are read right in New bank: options in English inside a Hebrew exam, two columns, brackets, and answers marked by highlighting or in bold.
- New bank finds more of the questions in an exam: options numbered 1 to 5, one list of options for several questions, numbers with no dot, and explanations after an answer.
- Answers marked in one copy of an exam reach the clean copy even when its options stand in another order or are worded a little differently.
- A change to a question bank made at the very moment a sync ends is no longer lost.

## [0.49.0] - 2026-12-30

### Added
- Add an Anki deck of pictures to a question bank: each picture joins the term with its name, shows under the term's definition, and becomes a flashcard that asks which term it is. The unclear ones wait on a wall of the pictures, or one at a time.
- Settings, Exam prep has a switch that lets Claude match a deck's pictures to your terms. It's off until you turn it on.

## [0.48.0] - 2026-12-29

### Added
- Claude answers the unsure questions in Exam prep too, with an explanation, and says why each one is unsure. When Claude makes a bank from your exams it does this by itself, and otherwise a link on Check the questions asks it.

### Changed
- On Check the questions, one press shows what the exam file marks beside Claude's answer. Why a question is unsure now waits there too, so it can't hint at the answer.

### Fixed
- A bank's course material and proposals open again from a file after one of its questions was removed.

## [0.47.0] - 2026-12-29

### Added
- Three dots beside every term, explanation and answer Claude proposed hold what can be done to it, with Report a mistake among them. Unmark it, Take out of my cards and Remove from terms moved there.
- Reported mistakes wait on a page in the bank. Claude can check them against your course material, and you accept or refuse each correction.
- Terms and explanations in Exam prep can show where the course teaches them, as a tag under the words: the lecture, "partly" when only some of it is there, or "Not taught yet" and "Not in the course". The tag comes with the question bank's own files.

## [0.46.0] - 2026-12-29

### Added
- Today has a line with how many flashcards wait for you. Settings, Exam prep hides it.
- The prep tasks a bank suggests on its exam's page include Learn the terms, which ticks itself once you started every term and know nine in ten.
- Flashcards can be saved as a file for Anki. Importing a newer file there updates the cards and keeps their progress.
- Once you know a term, every second time its flashcard shows the definition and asks for the name. Settings has a switch for it.
- A flashcard you missed five times offers to open the place that teaches it, and the questions that ask about it.

## [0.45.0] - 2026-12-29

### Added
- Exam prep: flashcards for the terms of your course material. Today's cards wait on the Flashcards page, and each comes back just before you'd forget it, by the method Anki uses.
- Flashcards by one chapter, the terms that are hardest for you, the ones in questions you missed, or any list you make on the Terms page.
- Pressing a term in a summary, an explanation, a question or the Terms page asks whether you remember it, then shows the definition and four buttons to rate yourself. Settings has a switch for two buttons, and one to show the definition straight away.
- Flashcards are timed to the bank's exam: nothing new in the last 3 days, and every card you started comes once more before it. The page says whether you'll get through all the terms in time.
- The Terms page sorts by due soonest, hardest for you, newly added and longest since reviewed, and shows only the terms that are due, known, being learned, not started or out of your cards.
- Exam prep: share a question bank. Everyone on it adds questions and fixes them, each in their own app, and your progress, scores and notes stay yours.
- A shared bank has a page called Together: who's on it, who added or changed what, with Undo, the new questions to practise, reported problems, and what's still missing.
- Every question in a shared bank says who added it, when and how: by hand, from exam files or by Claude. In Choose your questions, a table sets which of them are in your bank.
- In a shared bank, proposed answers show together with everyone's names, the same question from two people counts once, and two that look alike can be joined.
- A question bank can also be given as files to someone without GitHub. Opening the file they give back adds what's new to your bank.
- Settings, Exam prep: choose whether the top of a shared bank has one row, or the people with what's new under them.

## [0.44.0] - 2026-12-29

### Added
- Exam prep: Show in All questions has "Claude disagrees", the questions where Claude's proposal isn't the supplied answer. It's there only when there are some, and it leaves out exams saved for later.
- Exam prep: the box that opens on a marked term has Unmark it and Remove from terms, each with an Undo. The Terms page can show only the unmarked or the removed ones, to bring them back.
- Bringing in a newer version of a summary says first which terms it would remove and which words in it may be terms, and it can be undone.
- Names of two capital letters, such as CF, are marked as terms too.
- Exam prep: Topic takes several topics at once, in All questions, Check the questions and Terms. Each topic has a checkbox, and All / None at the top checks or unchecks them all.
- Check the questions can be filtered by topic and sorted like All questions: Recent, Most asked, Topic and Longest since practised. Each question there shows its topic and how many exams asked it.

### Changed
- A summary marks each term once in a chapter instead of once in every part of it.

## [0.43.0] - 2026-12-28

### Added
- In Exam prep, the Terms page has a sort button beside Show: Recent puts the terms from the newest exams first, Topic follows the chapters, and you can use both.

### Fixed
- Making a question bank: an answer key now joins its exam when its name says less than the exam does, and when the app can't read it itself, so Claude gets both as one exam.
- A bank Claude made: a question with both Hebrew and English in it is no longer called unsure only because the PDF keeps its words in another order.

## [0.42.0] - 2026-12-28

### Added
- All questions in a bank opens with its numbers: how many questions there are, how many are different, how many of those have an answer, and whether it's official or made by Claude.
- Practice settings: a button on each question in Exam prep changes them without leaving it. Text size, a timer, the topic, explanations, proposed answers, and when an answer appears.
- Explain terms: while you practise, the terms in a question and its options can be highlighted. Point at one or press it for its definition. Off until you turn it on in Practice settings.
- Terms are highlighted in the chapters of a course summary. Press one for its definition and the questions that ask about it, and practise those. A switch in Settings, Exam prep turns the highlighting off.
- Terms: a page under Course material lists every term with its definition, from A to Z. You can search it, and filter by topic, by document, and by the terms in the bank's questions or in the ones you missed.

### Changed
- Exam prep counts the questions you tried, such as "1 of 6 tried, 1 missed", with a bar that shows right and missed apart. A missed question no longer looks like an answer that wasn't saved.
- An exam's dates are called sessions now, such as Session A. Exam prep counts past exams, such as "3 past exams".

### Fixed
- New bank reads "Session A" in an exam file, and no longer takes a year or a question's number for the session.
- In Exam prep on a phone, "Add course material" no longer overlaps the words beside it.
- Links between the chapters of a course summary work: press a chapter's name in its table, or a mention such as "chapter 3", to go there. Beside a question, only the summary moves.

## [0.41.0] - 2026-12-28

### Added
- When you make your own mock exam, check the topics to include. Buttons check all, uncheck all, swap what's checked, or pick your 3 weakest topics.
- Exam prep has a Past exams page. Each real exam has a page of its own, where you take it, print it, see what's missing in it, or save it for later.
- Every question says which exam it came from and where else it was asked, and each name opens that exam.
- The course's exam page suggests which of its past exams are in your question bank. A connected exam is ticked once you check your answers, and its score is filled in if the box is empty.
- New bank splits a file that holds several exams, and asks about a file that doesn't say which exam it is. Questions from no known exam are kept apart, and a guess waits for you to confirm it.
- All questions in a bank can be sorted by recent, most asked, topic and longest since practised, by several at once in the order you press them.

### Changed
- A mock exam is now only your own mix of questions. Real exams moved to Past exams, and the ones you already took moved with them.
- "Hide repeated questions" shows a question that came back once. Switch it off to see it in every exam it was in.
- Pressing a term in an explanation shows its definition right there, opens the summary at it, or both. Two switches in Settings, Exam prep choose.

### Fixed
- A question's page no longer names an exam you saved for later.
- Opening Earlier versions a second time no longer shows "Show older" before the list has loaded.
- Pressing Join on a shared board's invitation no longer fails if the app is checking for news at that moment.

## [0.40.0] - 2026-12-28

### Added
- Claude can make a question bank from your exam files, if you choose it in Settings, Exam prep. It works through your private repo, or in a normal chat with a free account.
- After Claude makes a bank through your repo, the app asks whether to delete the exam files. It shows their size, your repo's size and GitHub's maximum.
- New bank can make a question bank from a folder of PDF and Word exams. It reads them on your device, joins copies of the same exam, takes answers from keys and marked copies, and sorts the questions by topics you approve.
- Questions that may have been read wrong stay out of practice until you check them. Each one shows how it looks on its page and goes from the list once you're done with it.
- Any question bank can list questions that are unclear in the exam itself, such as two marked answers. Ones in a sitting saved for a mock wait until that mock is over.
- Exam prep can hold course material: a summary or any other document, from a Word file, a PDF, a web page or text. It has chapters and a search, and practising a topic offers its chapter first.
- An answer can have an explanation. Terms from your course material are links in it: press one for its definition, and open its place in the summary, on a computer beside the question.
- You can propose your own answer to a question you got wrong, or to one with no supplied answer. It never changes the supplied answer or your score. A switch in Settings, Exam prep hides proposed answers.
- Claude can propose an answer to each question that has none, with an explanation that rests on your course summary. It works through your private repo, doesn't see the supplied answers, and you can try 5 questions first.

### Fixed
- A bank's settings no longer show an empty box under What to practise.
- What you type in a form in Exam prep is no longer cleared when something syncs.

## [0.39.0] - 2026-12-28

### Added
- Exam prep: practise past exam questions from a question bank you open from a file or write yourself. Switch it on in Settings, Features, or on an exam's page.
- Exam prep brings back the questions you missed, takes a question that repeats once, and shows an answer only after you answer. Settings can change when.
- Mock exams: a mix or a whole sitting saved for one, timed if you like, on the screen or printed. They're scored only when you ask, and only against official keys and highlighted copies.
- A question bank can be tied to an exam, and offers prep tasks that tick themselves once you've practised.
- Tasks and boards can be switched off in Settings, Features, to use the app only for exam prep. Your tasks are kept.
- A new feature worth trying gets an invitation in the What's new card, for people who started before it came. Try it switches it on and takes you there. Exam prep is the first.

### Changed
- An exam's page has three parts: Prepare, Past exams, and About the exam. Its question bank and prep tasks come first.
- An exam's page connects a question bank to the exam, and suggests prep tasks from it.
- An exam's card shows how many questions you've done, and its question bank links back to the exam's page.

### Fixed
- Pressing About or anything else in the Settings window no longer makes the list behind it jump and slide back.

## [0.38.0] - 2026-12-27

### Added
- Import a class schedule from a calendar file: see your week as a timetable, pick what each class is and which course it's of, and every date becomes a task. Export and Import explains how to get the file from Google Calendar.
- Classes from a calendar join the lectures to go over once they're held. Until then they wait in one line, "coming classes".
- Import the same calendar again to bring in what's new, moved or cancelled. A task you ticked or gave another date stays as it is.

### Fixed
- A calendar's class that repeats twice a week, ends on a date, or was moved or cancelled is now read right.
- Undoing an import no longer stops the sync to ask about the tasks you just removed.
- "Time needed" now shows for everyone on a group board.

## [0.37.0] - 2026-12-26

### Added
- A new app asks four questions, sets itself up from the answers and shows what you got. You can change all of it later in Settings.
- A new app starts with a Welcome board, whose tasks show how to use what you picked. It replaces the Get started card.
- "Set up again" in Settings, under Help, asks the same questions with your current choices marked. Nothing changes until you save.

### Changed
- Anything that would delete tasks without you pressing Remove on them warns you first: undoing an import, going back in Earlier versions, and removing a shared board that ended.

### Fixed
- Removing an exam, or turning it into a task, no longer hides the tasks you made to prepare for it.
- The app no longer stops working when every board is removed.

## [0.36.0] - 2026-12-26

### Added
- Today and Week have the filter row too: sorting orders the tasks inside each section or day, and Week can hide the ones you can't do yet.

### Changed
- Add task on Today starts with today's date.

## [0.35.0] - 2026-12-26

### Added
- Adding a board has an Import Board button, which opens Import for a new board. The name, icon and settings you chose go along.
- Importing from any app can put the tasks on a new board, not only from a spreadsheet.

## [0.34.0] - 2026-12-26

### Changed
- In the Settings window, a page inside a part, such as the Changelog, Credits or Your privacy, has an arrow at the top that goes back to where you opened it. The browser's Back does the same.

## [0.33.2] - 2026-12-26

### Fixed
- The checkbox that hides grayed out tasks hides only the ones that can't be done yet: not open, or waiting for something. Completed tasks stay, and it's now called "Hide tasks you can't do yet".

## [0.33.1] - 2026-12-26

### Changed
- Credits says that Keel and Waypage are danielnoam's work, used with permission.

### Fixed
- Your privacy says that some pages on the app's address, such as Waypage, are other people's code.

### Removed
- Debate is no longer a ready-made tag. Anyone who wants it can add it as a tag of their own.

## [0.33.0] - 2026-12-26

### Added
- Import an Excel file (.xlsx) as it is: pick the sheets, the board for each one, or a new board, and check what every column is before you see the tasks. It opens on your device, without a server.
- A task can say how long it needs, such as 1-2h. It shows with a small clock, and is a column of its own when you export a spreadsheet.

### Changed
- Importing a spreadsheet shows its columns first, so you can correct what each one is.

## [0.32.0] - 2026-12-26

### Added
- A checkbox among a board's filters hides grayed out tasks: done, submitted, or not open yet. It shows when the board has at least one, and each board remembers its own choice.

## [0.31.0] - 2026-12-26

### Added
- A task connects with its event in Google Calendar: add it, attach one you already have, open it, and see when the task changed and the event didn't.
- With the Claude skills, a checkbox asks Claude to make the event, and Open Claude starts it right away.

## [0.30.0] - 2026-12-26

### Added
- A board's window says so when its tasks would show only in a search, because it's out of the bar and out of Today and Week.

### Changed
- In Settings, Features: choices that do the same job are one strip where you pick one, such as templates as tiles, as you type, or off. Ones that go together, such as the boxes on Today, are chips with tick boxes, where you can pick several.

## [0.29.0] - 2026-12-26

### Added
- Group boards: share a board you added with someone else. You both see and change its tasks, and your other boards stay yours. Open the board, press Board, then Share with someone.
- On a group board, a task can say who it's for, and a row of names filters by person. A card at the top shows who's on the board and what happened last.

## [0.28.0] - 2026-12-26

### Added
- Press a task to edit it, in a window over the page. The pencil button is a switch in Settings, off at first
- A board lists the boards it shares names with, and each can be changed or removed

## [0.27.0] - 2026-12-26

### Changed
- Earlier versions moved into Sync, in Settings, under "Recovery". "Sync between devices" is now just "Sync".

## [0.26.0] - 2026-12-26

### Added
- Credits, in Settings under About: the code, fonts and services the app is built with.

### Changed
- In Settings, Your privacy is inside About now, and About comes before Help.

## [0.24.1] - 2026-12-26

### Fixed
- On a phone, a drop-down in the task form could close by itself right after it opened.

## [0.24.0] - 2026-12-26

### Added
- Settings, Claude skills: answer what the skills found, with Add or Don't offer again. Today shows a line while something waits.
- A task that's on your calendar has a link to its event in its edit form.

### Changed
- Claude skills in Settings takes the place of the Tracker data page. It keeps what won't be offered again and past deadlines; the rest was already on the boards. Untick all is gone.

## [0.23.0] - 2026-12-26

### Changed
- The Features page in Settings. Three ready sets on top (Simple, Studies and Everything), a search, and every switch in a group with a line on what it does. Picking a set keeps your own choice, and "My own" brings it back.
- A feature that needs another one sits under it, and shows while that one is on. Idleon and Tracker data are listed once you have tasks for them.

### Removed
- The "Exam dates" card in Settings. Add an exam with "Add exam" at the bottom of a courses board instead. Dates already typed there are kept for the next run of the skills.

## [0.22.0] - 2026-12-26

### Added
- Export your tasks as a calendar, a spreadsheet, a Todoist file, a checklist or a page to print, in Settings.
- Import tasks from Todoist, TickTick, Google Tasks, Trello, a calendar or Moodle, a spreadsheet, or a list you paste, with the steps for each.
- An import shows its tasks and asks before it adds them, leaves out ones already on your list, and can be undone.

### Changed
- Copy of your tasks in Settings is now Export and Import. Full copies work as before.

## [0.20.0] - 2026-12-26

### Added
- Changelog, in Settings under About: every version and what it changed, in English and Hebrew. After an update, a card on Today says what's new.
- Test builds and unreleased builds, in the same place: try a change before it's released, on a copy of your tasks with sync off.

## [0.19.0] - 2026-12-26

### Added
- Tasks glide to their new place when you add, tick, sort or filter, new ones grow in, and ticked ones slide away. Ticking never waits for it.
- Drop-downs open the app's own menu, which grows from its button and stays clear of the screen's edges and the phone's bars.
- Buttons sink a little when pressed.
- With a mouse, scroll or drag the board bar and the templates row sideways.

### Fixed
- The boards window closes with a move, as it opens, instead of vanishing.

## [0.18.1] - 2026-12-26

### Changed
- Things you can improve, in Settings under Hints, is a table now: the suggestion and why, where in the app it is, Proceed and remove.

## [0.18.0] - 2026-12-26

### Added
- Ask Claude, off until you switch it on in Settings: a button at the top, one on each task, or a bar on Today. You see and can change the text, then Claude opens with it filled in.
- Templates for your questions to Claude: a list opens as you type, and Save keeps the question and its message.
- Links that fill in a new task, off until you switch them on. You check the task and press Add task yourself.

## [0.17.1] - 2026-12-26

### Fixed
- Right after an update, the app could load a mix of the old and new versions. Now the new one waits for Reload, or loads by itself when the app was just opened.

## [0.17.0] - 2026-12-26

### Added
- Search settings: type a word, and press a result to go straight to that switch or button.
- Each part of Settings shows how it's set, such as how many features are on or whether sync works, before you open it.

### Changed
- Settings is split into parts. On a computer it opens as a window over your tasks, with the parts on the side. On a phone it's a short list, and each part opens on its own screen.
- Features are on and off switches.
- Earlier versions and Reporting and Debugging open inside Settings. Show Get started moved to Help.

## [0.16.0] - 2026-12-26

### Added
- Ten more themes: Paper, Ocean, Blossom, Lavender, Lemon and High contrast, and for the dark Black, Midnight, Arcade and Coffee. In Settings, pick one for when your device is light and one for when it's dark, or one for always.

### Changed
- In English, an exam's sittings are called Sitting A, B and C instead of the Hebrew letters.
- The welcome page speaks of your own boards, not only courses and exams.

## [0.15.0] - 2026-12-26

### Added
- Reporting and Debugging: the report also says what the app did in the last three days, such as syncing or going offline. It never holds a task's name, and a checkbox leaves it out.
- The share icon next to Download report sends the report as a file through your device's share menu.

### Changed
- Post on GitHub warns you before it publishes the activity log, and can post without it. The log goes in a comment that's deleted when the issue is closed, or after 30 days.
- Download report saves the report as a text file, in place of Copy report. Start over is gone: empty the box and open the page again for a fresh report.

## [0.14.0] - 2026-12-26

### Added
- Hints: small tips that show up right where they help, such as when there are more than 5 boards or when the same task was added a few times. One shows at a time, and closing one stops it on all your devices.
- Hints have their own part in Settings: switch them off, or turn them into a small bulb you tap. The question mark on every hint goes there.
- Things you can improve, in the same place: a list of the hints that fit how you use the app now. Remove any of them, or reset the list.
- Proceed, on a hint and in the list, takes you to the right place, dims the rest and shows what to press.

### Changed
- The suggestions to use one page for all boards and to type to find tags are hints now, and come at more than 5 boards or tags.

## [0.13.0] - 2026-12-26

### Added
- A task can have several tags. Tap them in the form, or add a new one there.
- Tags and categories in a board's settings: add names, take them off the list, and share them with another board, kept in sync or copied once. Only the names are shared, never the tasks.
- "Type to find tags" in Settings, for boards with many tags. It's off by default, and the form offers it from six tags.

### Changed
- Types are now called tags, and courses are called categories, except on a courses board.

## [0.12.1] - 2026-12-26

### Fixed
- A new version is found while the app stays open, not only after a reload. Opening the app after a release brings the new version by itself, unless you've already started using the page.

## [0.12.0] - 2026-12-26

### Added
- Boards: tabs are now boards. Add one from the plus on the bar or in Settings, with its own name and icon, and choose if it has exams, if it's in the bar and if its tasks show in Today and Week. Removing one moves its tasks to another board or deletes them, and you can undo it. With five or more you can switch to one page of tiles. Turn a task on a courses board into an exam, and back, with a switch in its form.

## [0.11.0] - 2026-12-26

### Added
- Earlier versions, in Settings: every change to your tasks, newest first, each with Undo. Search them, or open Advanced Filter for a board, type, course or day, or go back to before a whole day. It needs sync.
- Reporting and Debugging, in Settings: see the errors the app noted on this device, then copy them or post them on GitHub. Nothing is sent by itself.

## [0.10.0] - 2026-12-26

### Added
- Settings says where your tasks and token are kept, and who could see them.

### Changed
- Setting up sync first asks if you already use Task Center on another device, then shows one step at a time and remembers the step while you're on GitHub.
- The Get started card asks if you want your tasks on your other devices before it shows how to set that up.

## [0.9.0] - 2026-12-26

### Added
- While the app reloads, a small "New data loading…" shows on the side of the screen.

## [0.8.0] - 2026-12-26

### Added
- Task templates: save the tasks you add often, each with an icon, and add them again from tiles in the add form. The plus makes a new one, and the pencil edits them. In Settings, under Features, you can also show them on a quick add bar on Today and as suggestions while you type.
- Quick add: type "Dentist Tuesday 10:30", in English or Hebrew, and the day and time are read for you.

## [0.7.1] - 2026-12-26

### Fixed
- Reloading no longer flashes a white, empty page: the tasks and the dark theme are there from the first moment.

## [0.7.0] - 2026-12-26

### Added
- Subtasks: split a task into steps with their own ticks. The task shows how many are done, a tap opens the list, and a progress bar shows how far along it is. The bar, or subtasks altogether, can be switched off in Settings under Features.
- A Week tab: seven days with a bar for how full each is, every day's tasks listed, or a month. It opens on the seven days.

## [0.6.0] - 2026-12-26

### Added
- A welcome page the first time the app is opened with no tasks.
- A Get started card on the Today tab: add a task, turn on sync, put the app on the home screen. Each step ticks itself off, and Settings can show the card again.

### Changed
- Without the Claude skills, the parts only they fill in stay hidden: Tracker data, the "added by you" labels, and the past exams and lectures of an exam that has none. Settings can still turn Tracker data on.

### Fixed
- Turning Tracker data off in Settings now hides its button too.

## [0.5.0] - 2026-12-26

### Added
- The app tells you when a new version is ready, with a button to reload.

### Changed
- The app asks your browser to keep your tasks when space runs short. The browser can still say no, so sync or a saved copy is the safest.

## [0.4.0] - 2026-12-26

### Added
- Add an exam yourself: press Add exam on the Courses tab, or pick Exam as the type of a new task. It gets its own page, with sittings and prep tasks.

### Fixed
- An exam with no dates says so, instead of saying that every sitting is over.

## [0.3.0] - 2026-12-26

### Added
- Android and desktop: press and hold the app's icon (or right-click it) for an Add task shortcut.
- Any task of yours can repeat: every day, week, 2 weeks, month or year. Ticking it moves it to the next date, and a missed one stays overdue.
- Settings has switches to turn features off: courses, exams, lectures, Idleon and the tracker. Their tasks are hidden, not deleted.

## [0.2.0] - 2026-12-26

### Added
- Scan the code, in Settings: connect a phone by pointing its camera at the code on your computer. The camera's picture never leaves the phone.

## [0.1.1] - 2026-12-26

### Added
- Task Center as a web app: Today, Courses, Idleon and Other tasks, exam pages, search, sorting and editing.
- Sync between devices through a private repo in your own GitHub account, with offline use.
- English and Hebrew, light and dark.
- Tabs you can rename or hide, and copies of your tasks to save and open.

### Fixed
- "Add another device" shows its QR code. The setup link was too long for one, so it is shorter now.

## [0.1.0] - 2026-12-26

### Added
- The first version: an empty app that works offline in the browser.
