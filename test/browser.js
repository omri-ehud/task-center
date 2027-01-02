// Uses the app the way a person does, in a real browser: `node test/browser.js`.
// It goes through every page twice, in English on a computer and in Hebrew on
// a phone, against a stand-in for GitHub, and connects a second device by
// reading the setup QR code off the screen, and a third by pointing a
// make-believe camera at it.
//
// Every button, field and menu that shows up has to be used by some step:
// the run fails with the names of the ones that weren't. So a new control
// needs a step here before the test passes, and one that does nothing gets
// noticed. The checks read what the app saved or drew, never its wording,
// so they hold in both languages.
//
// It isn't part of run-all.js because it needs Playwright, jsqr and pngjs,
// which the app doesn't: `npm i --prefix <a folder outside the repo>
// playwright jsqr pngjs`, then NODE_PATH=<that folder>/node_modules.
// PICTURES=<folder> saves a picture after each step.
//
// BROWSER=webkit uses the engine iPhones have. BROWSER=android uses Chrome on
// the Android phone or emulator that adb sees, after wiping that Chrome's
// data, so never point it at a phone in use. The other devices in the story
// stay in Chromium here.
const assert = require("assert");
const { execFileSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { isDeepStrictEqual } = require("util");
const { chromium, webkit, _android } = require("playwright");
const jsQR = require("jsqr");
const { PNG } = require("pngjs");
const { hub, town } = require("./fixtures/fake-github.js");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/json" };
// As long as a real one: a short stand-in once hid a setup link too long for its QR code.
const TOKEN = "github_" + "pat_" + "A1b2C3d4E5".repeat(8) + "xy";
const PHONE = { width: 390, height: 844 };
const BROWSER = process.env.BROWSER || "chromium";
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8" });
// Lets the Android phone open a server on this computer as its own.
const reach = (server) => adb("reverse", "tcp:" + server.address().port, "tcp:" + server.address().port);
// A Chrome with nothing kept from before. It would ask to send notifications,
// and a question in front of the page stops the page.
const cleanChrome = () => {
  adb("shell", "pm", "clear", "com.android.chrome");
  adb("shell", "pm", "grant", "com.android.chrome", "android.permission.POST_NOTIFICATIONS");
  onScreenKeyboard(false);
};
// Even with a real keyboard, the phone's keyboard app shows a bar that shifts
// the page, and taps then land beside what they're aimed at. So it's on only
// for the step about it.
const onScreenKeyboard = (on) => {
  const app = (/mCurMethodId=(\S+)/.exec(adb("shell", "dumpsys", "input_method")) || [])[1];
  if (app && app !== "null") onScreenKeyboard.app = app;
  adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", on ? "1" : "0");
  adb("shell", "ime", on ? "enable" : "disable", onScreenKeyboard.app);
  if (on) adb("shell", "ime", "set", onScreenKeyboard.app);
};
const keyboardShown = () => /mInputShown=true/.test(adb("shell", "dumpsys", "input_method"));
// A finger on the phone. Playwright's own tap misreads where things are once
// Chrome moves the page under its toolbar, so this one taps where the thing is
// on the screen, once a touch there has found it.
async function finger(thing) {
  const page = thing.page(), end = Date.now() + 15000;
  let missed = "";
  await thing.waitFor({ state: "visible" });
  for (;;) {
    const at = await thing.evaluate(async (el) => {
      const view = window.visualViewport;
      const place = () => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const inside = (p) => p.y > view.offsetTop && p.y < view.offsetTop + view.height && p.x > view.offsetLeft && p.x < view.offsetLeft + view.width;
      const mine = (x) => !!x && (el.contains(x) || (x.closest("label") || {}).control === el);
      const under = (p) => document.elementFromPoint(p.x, p.y);
      const clear = (p) => inside(p) && mine(under(p));
      const where = () => { const p = place(); return [p.x, p.y, view.offsetTop, view.height, window.scrollY].map(Math.round).join(); };
      const settle = async (ms) => { const was = where(); await new Promise((done) => setTimeout(done, ms)); return was === where(); };
      if (!clear(place())) {
        // Off the screen, or under the tabs that stay at the top.
        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        await settle(300);
      }
      const still = await settle(250);
      const p = place(), top = under(p);
      if (el.disabled || !still || !clear(p)) return { wait: el.disabled ? "it's off" : !still ? "it's moving" : !inside(p) ? "it's off the screen" : "covered by " + (top ? top.outerHTML.slice(0, 90) : "nothing") };
      window.touched = null;
      window.addEventListener("pointerdown", (e) => { window.touched = mine(e.target) ? "it" : { x: e.clientX, y: e.clientY, top: view.offsetTop, what: e.target.outerHTML.slice(0, 90) }; }, { capture: true, once: true });
      return { x: p.x - view.offsetLeft, y: p.y - view.offsetTop, screen: [view.offsetTop, view.height, view.scale, window.innerHeight, window.scrollY] };
    });
    if (!at.wait) {
      // A touch that's called off presses nothing, but makes Chrome put the page where a real one finds it.
      const touch = page.fingers || (page.fingers = await page.context().newCDPSession(page));
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
      const got = await page.waitForFunction(() => window.touched, null, { timeout: 5000 }).then((h) => h.jsonValue(), () => "nothing");
      if (got === "it") {
        // The tap counts by where its click lands: a form still settling can move the thing away, and Chrome can take a tap for the start of a scroll.
        await thing.evaluate((el) => {
          window.tapped = "";
          // A sync can draw the page again under the finger: then the tap lands on the same button, made anew.
          const same = (x) => !el.isConnected && !!x && x.outerHTML === el.outerHTML;
          window.addEventListener("click", (e) => { window.tapped = el.contains(e.target) || (e.target.closest("label") || {}).control === el || same(e.target.closest(el.tagName)) ? "it" : e.target.outerHTML.slice(0, 90); }, { capture: true, once: true });
        });
        await page.touchscreen.tap(at.x, at.y);
        // A page that never heard of the tap is a new one, which the click opened.
        const hit = await page.waitForFunction(() => (window.tapped === undefined ? "it" : window.tapped), null, { timeout: 3000 })
          .then((h) => h.jsonValue()).catch((e) => (e.name === "TimeoutError" ? "nothing" : "it"));
        if (hit === "it") return;
        missed = "a tap at " + JSON.stringify(at) + " clicked " + hit;
        console.log("    (tapping " + thing + " again: " + missed + ")");
      } else missed = "a touch at " + JSON.stringify(at) + " found " + JSON.stringify(got);
    }
    if (Date.now() > end) throw new Error("couldn't tap " + thing + ": " + at.wait + " " + missed);
    await page.waitForTimeout(100);
  }
}
const useFinger = (page) => {
  page.click = (what) => finger(page.locator(what).first());
  const things = Object.getPrototypeOf(page.locator("body")), click = things.click;
  things.click = function (...args) { return this.page() === page ? finger(this) : click.apply(this, args); };
};
// What the phone's screen shows when a step fails: a system window can cover the page.
const inFront = () => {
  if (BROWSER !== "android") return "";
  try {
    const focus = (/mCurrentFocus=.*/.exec(adb("shell", "dumpsys", "window")) || [""])[0];
    adb("shell", "uiautomator", "dump", "/sdcard/screen.xml");
    const words = [...adb("shell", "cat", "/sdcard/screen.xml").matchAll(/ text="([^"]+)"/g)].map((m) => m[1]).slice(0, 12);
    return "\n    On the screen: " + focus + " " + words.join(" | ");
  } catch (e) { return "\n    The phone didn't say what it showed: " + e.message.split("\n")[0]; }
};
const NOW = new Date("2026-12-29T07:10:00Z");
const { zip, workbook } = require("./fixtures/workbook.js");
const timetable = require("./fixtures/timetable.js");
const SAMPLE = fs.readFileSync(path.join(__dirname, "fixtures", "sample-tasks.js"), "utf8");

// What a step can use, named the same for every row it's repeated in.
// Links out of the app and the update bar (apps only) aren't used here.
function watchControls() {
  const name = (el) => {
    if (el.closest("#update")) return null;
    for (const k of ["prep", "ea", "s", "sf", "k", "restore", "q", "wk", "wl", "setup", "w", "sure", "term", "lesson", "bd", "sh", "way"]) if (el.dataset[k]) return k + "=" + el.dataset[k];
    for (const k of ["ask", "do", "cancel"]) if (el.dataset[k]) return k + "=" + el.dataset[k].split(":")[0];
    for (const k of ["ed", "p", "id", "pe", "score", "tab", "sugyes", "sugno", "again", "rmprep", "undo", "before", "found", "feature", "subs", "sub", "day", "ic", "tpl", "tpled", "tplnew", "tplmode", "board", "tg", "tgnew", "tgadd", "hintgo", "th", "hintrm", "xt", "xr", "xs", "xto", "xh", "xc", "xw", "xcl", "xcto", "xclast", "xcon", "xcis", "xcname", "xcother", "askt", "askq", "set", "who", "base", "pick", "opt", "offer", "save", "prepon", "prepno", "xpart", "xconnect", "mrole", "mmove", "mname", "mout", "mine"]) if (el.dataset[k] !== undefined) return k;
    if (el.name === "propPick") return "proposed option";
    if (el.dataset.dots !== undefined) return "three dots";
    if (el.closest(".menu") && /^[a-z]+\|/.test(el.value)) return "three dots, " + el.value.split("|")[0];
    if (el.id) return "#" + el.id;
    if (el.closest(".edf") && el.type === "submit") return "save task";
    if (el.closest("#boardBox") && el.type === "submit") return "save board";
    if (el.closest("#shareBox") && el.type === "submit") return "share on";
    if (el.closest("form")) return "submit " + el.closest("form").id;
    return el.outerHTML.slice(0, 80);
  };
  for (const on of ["click", "input", "change"])
    addEventListener(on, (e) => {
      const el = e.target.closest && e.target.closest("button, input, select, textarea");
      if (el && name(el) && (on !== "click" || el.tagName === "BUTTON")) window.usedControl(name(el));
    }, true);
  window.shownControls = () =>
    [...document.querySelectorAll("button, input, select, textarea")]
      .filter((el) => !el.disabled && !el.readOnly && el.checkVisibility())
      .map(name).filter(Boolean);
}

// A film for Chromium's make-believe camera: each picture for two seconds, on
// a grey wall, in the uncompressed y4m it takes.
function filmOf(pictures) {
  const SIZE = 480, FPS = 5, out = [Buffer.from(`YUV4MPEG2 W${SIZE} H${SIZE} F${FPS}:1 Ip A1:1 C420jpeg\n`)];
  for (const { width, height, data } of pictures) {
    const light = Buffer.alloc(SIZE * SIZE, 150), left = (SIZE - width) >> 1, top = (SIZE - height) >> 1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) light[(y + top) * SIZE + x + left] = data[(y * width + x) * 4];
    for (let n = 0; n < FPS * 2; n++) out.push(Buffer.from("FRAME\n"), light, Buffer.alloc((SIZE * SIZE) / 2, 128));
  }
  return Buffer.concat(out);
}

async function tour(browser, base, { name, viewport, lang, scheme, touch, android }) {
  const github = hub(), CLOCK = Date.now(), seen = new Set(), used = new Set(), problems = [];
  let step = "", fresh;
  github.now = () => new Date(NOW.getTime() + Date.now() - CLOCK); // the pages' day

  // The phone holds one browser, for the tour's own page. Every other device is a window here.
  let onPhone = !!android;
  async function device(size, seed, on = browser, more = true, account = github) {
    const real = onPhone;
    onPhone = false;
    const options = { viewport: real ? null : size, colorScheme: scheme, hasTouch: touch, timezoneId: "Asia/Jerusalem", locale: "en-GB", reducedMotion: "reduce", serviceWorkers: "block" };
    const context = real ? await android.launchBrowser(options) : await on.newContext(options);
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    await context.route("https://api.github.com/**", async (route) => {
      const q = route.request();
      if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      try {
        const r = await account.fetch(q.url(), { method: q.method(), body: q.postData() });
        await route.fulfill({ status: r.status, headers, contentType: "application/json", body: await r.text() });
      } catch (e) { await route.abort(); }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(real ? 20000 : 5000);
    if (real) useFinger(page);
    else if (touch) page.click = page.tap;
    await page.clock.install({ time: NOW });
    page.on("pageerror", (e) => problems.push(step + ": " + e.message));
    // The browser logs each refused or failed request; those are steps here.
    // Playwright adds a stylesheet for a picture, which WebKit logs as refused by the page's policy. Chromium catches the app's own.
    const tooling = (text) => BROWSER === "webkit" && /Refused to apply a stylesheet/.test(text);
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource/.test(m.text()) && !tooling(m.text())) problems.push(step + ": " + m.text()); });
    await page.exposeFunction("usedControl", (c) => { used.add(c); });
    await page.addInitScript(watchControls);
    // Whether a browser keeps the data is its own choice, so a stand-in says no until it's asked.
    await page.addInitScript(() => {
      // Stands in for the device's share menu, which this browser may not have.
      navigator.canShare = () => true;
      navigator.share = async ({ files: [f] }) => { window.shared = { name: f.name, text: await f.text() }; };
      // On the prototype: WebKit can drop navigator.storage and make it anew, without what was set on it.
      StorageManager.prototype.persisted = async () => !!localStorage.getItem("kept");
      StorageManager.prototype.persist = async () => { localStorage.setItem("kept", 1 + Number(localStorage.getItem("kept"))); return true; };
    });
    await page.addInitScript(([code, l, rest]) => {
      if (localStorage.getItem("seeded")) return;
      localStorage.setItem("seeded", "1");
      if (l) localStorage.setItem("task-center.lang", l);
      if (!code) return;
      (0, Function)(code)();
      const s = window.TaskSample;
      if (!rest) return localStorage.setItem("task-center.data", JSON.stringify(s));
      // What the sample doesn't have: a weekly task, calendar events, and what the Claude skills found.
      s.items.w1 = { course: "Physics", type: "assignment", title: "Weekly podcast", due: "2026-12-31T20:00", weeklyFor: "podcast", source: "moodle" };
      s.items.a3.eventId = "abc";
      s.items["exam-la"].sittings[1].eventId = "def";
      s.awaiting.q1 = { type: "quiz", title: "Offered quiz", course: "Physics", module: "quiz" };
      s.awaiting.q2 = { type: "assignment", title: "Lab report 2", course: "Physics", due: "2027-01-09T20:00", oldDue: "2027-01-07T20:00", label: "Physics Lab report 2: new date, Sat 9 Jan 20:00 (was Thu 7 Jan)" };
      s.awaiting.q3 = { type: "assignment", title: "תרגיל רשות: ניתוח מקורות והשוואה ביניהם", course: "World History", due: "2027-01-20T23:59", url: "https://moodle.example.edu/" };
      s.skipped.s1 = { type: "quiz", title: "Skipped quiz", course: "Physics" };
      s.past.z1 = { type: "quiz", title: "Old quiz", course: "Physics", status: "missed" };
      localStorage.setItem("task-center.data", JSON.stringify(s));
    }, [seed, lang, more]);
    return page;
  }
  const page = await device(viewport, SAMPLE);
  const data = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem("task-center.data") || "{}"));
  const until = async (what, ok) => {
    for (let n = 0; n < (android ? 200 : 60); n++) {
      // A step may reload the page while it's being asked.
      const yes = await Promise.resolve().then(ok).catch((e) => { if (!/context was destroyed|navigation/.test(e.message)) throw e; });
      if (yes) return;
      await page.waitForTimeout(100);
    }
    throw new Error("never happened: " + what);
  };
  const text = (sel, p = page) => p.locator(sel).first().textContent();
  const at = async (hash, p = page) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(50); };
  const tab = (k) => page.click(`.tab[data-tab=${k}]`);
  const note = async (p) => {
    for (const c of await p.evaluate(() => window.shownControls())) seen.add(c);
  };
  const item = async (id) => (await data()).items[id];
  const itemNamed = async (title) => Object.entries((await data()).items).find(([, i]) => i.title === title);
  // One choice of the three dots beside something in Exam prep.
  const dots = async (box, does, p = page) => { await p.click(box + " .tdots select"); await until("its menu", () => p.isVisible(`.menu [value^="${does}|"]`)); await note(p); await p.click(`.menu [value^="${does}|"]`); };
  // A picture once nothing moves, without the message at the bottom. Never of the whole page: in Chromium 153 that
  // leaves the page without touch, and the steps after it get a computer's app.
  const shot = async (what) => {
    if (!process.env.PICTURES) return;
    const hide = (off) => page.evaluate((off) => document.getElementById("toast").style.setProperty("visibility", off ? "hidden" : ""), off);
    await hide(true);
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(process.env.PICTURES, name + "-" + what + ".png") });
    await hide(false);
  };
  const save = () => page.click(".edf [type=submit]");
  const undo = () => page.click("#undoBtn");
  const mode = async (p = page) => p.evaluate(() => document.getElementById("syncNow").className);

  const steps = [];
  const it = (what, run) => steps.push([what, run]);
  // The file a button saves: { name, text }. The phone keeps its own, in Download.
  const download = async (press) => {
    if (!android) {
      const [file] = await Promise.all([page.waitForEvent("download"), press()]);
      return { name: file.suggestedFilename(), text: fs.readFileSync(await file.path(), "utf8") };
    }
    const files = () => adb("shell", "ls", "/sdcard/Download").split("\n").map((f) => f.trim()).filter((f) => f && !/crdownload$/.test(f));
    const before = files();
    const phoneKeeps = await page.context().newCDPSession(page);
    await phoneKeeps.send("Browser.setDownloadBehavior", { behavior: "default" });
    await press();
    let file;
    await until("the file on the phone", () => (file = files().find((f) => !before.includes(f))));
    return { name: file, text: adb("shell", "cat", "'/sdcard/Download/" + file + "'") };
  };

  it("opens in its language, with today's tasks", async () => {
    assert.strictEqual(await page.evaluate(() => document.documentElement.dir), lang === "he" ? "rtl" : "ltr");
    await until("rows", async () => (await page.locator("#list .row").count()) > 3);
  });
  it("says what's new after an update, once, and lists every version in About", async () => {
    const seen = (v) => page.evaluate((x) => (x ? localStorage.setItem("task-center.news", x) : localStorage.getItem("task-center.news")), v);
    const lineIn = async (sel) => (await text(sel)).trim();
    const hebrew = /[\u0590-\u05ff]/;
    await until("the card's line", async () => !!(await lineIn("#newsLine")));
    assert.strictEqual(hebrew.test(await lineIn("#newsLine")), lang === "he");
    await page.click(".tab[data-tab=other]");
    assert.ok(await page.isHidden("#news"), "the card is on another board");
    await tab("today");
    // The list can't load: it says so, and Try again brings it.
    await page.route("**/CHANGELOG.md*", (r) => r.abort());
    await page.reload();
    await until("the card without its list", async () => !!(await lineIn("#newsLine")));
    await page.click("#newsOpen");
    await until("that it didn't load", () => page.isVisible("#newsFail"));
    await note(page);
    await page.unroute("**/CHANGELOG.md*");
    await page.click("#newsAgain");
    await until("five versions", async () => (await page.locator("#newsList section").count()) === 5);
    assert.ok(await page.isHidden("#newsFail"));
    assert.strictEqual(hebrew.test(await lineIn("#newsList li")), lang === "he");
    await note(page);
    await page.click("#newsMore");
    await until("older versions", async () => (await page.locator("#newsList section").count()) === 10);
    // No build to try: the switch goes back off, and the list says so. builds() below opens real ones.
    await at("settings/about");
    await page.click("#unrel");
    await until("why the switch stays off", async () => !!(await text("#unrelMsg")).trim() && !(await page.isChecked("#unrel")) && (await page.isEnabled("#unrel")));
    await note(page);
    // Everything credited is a way out of the app, never away from it.
    await page.click(".setp[data-part=about] a[href='#settings/credits']");
    await until("the credits", () => page.isVisible(".setp[data-part=credits]"));
    assert.ok(await page.locator(".setp[data-part=credits] .setrow").evaluateAll((rows) => rows.length > 5 && rows.every((r) => r.target === "_blank" && r.href.startsWith("https://"))));
    await note(page);
    await at("settings/tests");
    await page.click("#testAgain");
    await until("an empty list that says so", async () => !!(await text("#testMsg")).trim() && (await page.locator("#testList li").count()) === 0);
    await note(page);
    await at("");
    // The news is read, but the list is from before Exam prep, so the invitation to it stays until it's closed.
    const invited = async () => (await page.isVisible("#newsTries [data-try=practice]")) && page.isHidden("#newsOpen");
    await until("only the invitation", invited);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-invite-alone.png") });
    await page.reload();
    await until("the invitation again", invited);
    await page.click("#newsClose");
    await until("the card gone", () => page.isHidden("#news"));
    assert.deepStrictEqual((await data()).meta.prefs.knows, { practice: true });
    await page.evaluate(() => localStorage.removeItem("kept")); // that was a change; the step that ticks a task wants to be the first
    await page.reload();
    await until("rows", async () => (await page.locator("#list .row").count()) > 3);
    assert.ok(await page.isHidden("#news"), "the card came back");
    // Two updates since: one card with both.
    await seen("0.13.0");
    await page.reload();
    await until("the card again", async () => page.isVisible("#news") && !!(await lineIn("#newsLine")));
    await page.click("#newsClose");
    await until("the card gone", () => page.isHidden("#news"));
    assert.notStrictEqual(await seen(), "0.13.0");
  });
  it("invites someone from before Exam prep to try it, in one press that Undo takes back", async () => {
    const p = await device(viewport, `window.TaskSample = ${JSON.stringify({ items: { a: { tab: "other", type: "task", source: "page", title: "Read a book", due: "2026-12-29" } }, ticks: {}, meta: { prefs: { features: { calendar: false } } }, awaiting: {}, skipped: {}, past: {}, exams: {} })}`, browser, false);
    await p.goto(base);
    const prefs = async () => (await data(p)).meta.prefs, offer = () => p.isVisible("#news [data-try=practice]");
    await until("the invitation", offer);
    assert.ok(await p.isVisible("#newsOpen"), "it's in the card with the update's news");
    assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await note(p);
    if (process.env.PICTURES) await p.screenshot({ path: path.join(process.env.PICTURES, name + "-invite.png") });
    await p.click("[data-try=practice]");
    await until("Exam prep", () => p.isVisible("#prep"));
    await until("its place in the bar", () => p.isVisible(".tab[data-tab=practice]"));
    assert.deepStrictEqual(await prefs(), { features: { calendar: false, practice: true }, knows: { practice: true } });
    if (process.env.PICTURES) await p.screenshot({ path: path.join(process.env.PICTURES, name + "-invite-tried.png") });
    await p.click("#undoBtn");
    await until("it off again", async () => !(await p.locator(".tab[data-tab=practice]").count()));
    assert.deepStrictEqual(await prefs(), { features: { calendar: false }, knows: {} });
    await p.click(".tab[data-tab=today]");
    await until("the invitation back", offer);
    // Switched on somewhere else, it's no news any more, and the update's stays.
    await at("#settings/features", p);
    await p.click("[data-feature=practice]");
    await at("", p);
    await until("no invitation", async () => (await p.isVisible("#news")) && !(await offer()));
    await p.context().close();
  });
  if (android) it("keeps the field being typed in above the on-screen keyboard", async () => {
    const seen = (sel) => page.evaluate((q) => {
      const box = document.querySelector(q).getBoundingClientRect(), v = window.visualViewport;
      return box.top >= v.offsetTop && box.bottom <= v.offsetTop + v.height + 1;
    }, sel);
    const room = () => page.evaluate(() => window.visualViewport.height < screen.height * 0.7);
    try {
      onScreenKeyboard(true);
      await page.click("#addTask");
      // The keyboard app was just switched on and may miss the first call: the field is tapped again.
      let looks = 0;
      await until("the keyboard and the page making room", async () => {
        if (await room()) return keyboardShown();
        if (++looks % 40 === 0) await page.click("#ed-title");
      });
      if (process.env.PICTURES) await android.screenshot({ path: path.join(process.env.PICTURES, name + "-keyboard.png") });
      assert.ok(await seen("#ed-title"), "the title is behind the keyboard");
      // The form is longer than what's left above the keyboard: its end is a scroll away.
      await page.evaluate(() => document.querySelector(".edf [type=submit]").scrollIntoView({ block: "end", behavior: "instant" }));
      await until("Add task above the keyboard", () => seen(".edf [type=submit]"));
    } finally {
      if (keyboardShown()) adb("shell", "input", "keyevent", "BACK");
      onScreenKeyboard(false);
    }
    await until("the keyboard gone", async () => !(await room()));
    await page.click("[data-ea=cancel]");
  });
  // The questions: picks[n] is what's pressed on the n-th page.
  const answers = async (p, picks) => {
    for (const keys of picks) {
      for (const k of keys) await p.click(`#wAsk [data-pick][data-v="${k}"]`);
      await note(p);
      await p.click("[data-w=next]");
    }
  };
  const sure = async (p, yes) => {
    await until("asked first", () => p.isVisible("#sureBox [data-sure]"));
    await note(p);
    await p.click("[data-sure=" + (yes ? "yes" : "no") + "]");
    await until("the question gone", async () => !(await p.isVisible("#sureBox")));
  };
  const pressed = (p) => p.locator("#wAsk [data-pick][aria-pressed=true]").evaluateAll((l) => l.map((b) => b.dataset.v));
  const gone = (p) => until("the questions gone", async () => !(await p.isVisible("#welcome")));
  const same = async (p, was) => {
    const now = await data(p);
    assert.deepStrictEqual([now.items, now.ticks, now.meta.prefs, now.skipped], [was.items, was.ticks, was.meta.prefs, was.skipped]);
  };
  it("asks a new person four questions, sets the app up from them and opens Welcome", async () => {
    assert.ok(!(await page.isVisible("#welcome")), "someone with tasks was welcomed");
    fresh = await device(viewport, "");
    await fresh.goto(base);
    await until("the welcome page", () => fresh.isVisible("#welcome"));
    assert.ok(await fresh.isHidden("#news"), "a new person was told of an update");
    await note(fresh);
    const pic = async (n) => { if (process.env.PICTURES) await fresh.screenshot({ path: path.join(process.env.PICTURES, name + "-first-" + n + ".png") }); };
    await pic("open");
    const dir = () => fresh.evaluate(() => document.documentElement.dir);
    for (const want of lang === "he" ? ["ltr", "rtl"] : ["rtl", "ltr"]) {
      await fresh.click("#wLang");
      await until("the other language", async () => (await dir()) === want && (await fresh.isVisible("#wLang")));
    }
    await fresh.click("#wStart");
    await pic("boards");
    assert.deepStrictEqual(await pressed(fresh), []);
    await fresh.click("[data-w=back]");
    await until("the first page again", () => fresh.isVisible("#wOpen"));
    await fresh.click("#wStart");
    await answers(fresh, [["bhome"], ["subtasks", "calendar"], ["ocean"], []]);
    await until("the summary", () => fresh.isVisible("[data-w=save]"));
    await note(fresh);
    await pic("summary");
    await fresh.click("[data-w=to][data-v=boards]");
    assert.deepStrictEqual(await pressed(fresh), ["bhome"]);
    await fresh.click("[data-w=skip]");
    assert.deepStrictEqual((await data(fresh)).items || {}, {}, "something was saved before the end");
    await fresh.click("[data-w=save]");
    await gone(fresh);
    await until("Welcome", async () => (await fresh.getAttribute(".tab[data-tab=bwelcome]", "aria-selected")) === "true" || (await fresh.evaluate(() => document.body.dataset.tab)) === "bwelcome");
    const got = await data(fresh), { tabs, features } = got.meta.prefs;
    assert.deepStrictEqual(await fresh.locator("#tabs .tab[data-tab]").evaluateAll((l) => l.map((b) => b.dataset.tab)), ["today", "week", "bwelcome", "bhome"]);
    assert.ok(tabs.bhome.made && tabs.bwelcome.made && tabs.other.removed && tabs.university.removed);
    assert.deepStrictEqual([features.courses, features.subtasks, features.repeat, features.calendar, features.tpltiles], [false, false, true, true, true]);
    assert.ok(got.items["w-repeat"] && got.items["w-calendar"] && !got.items["w-subtasks"] && !got.items["w-exam"], "Welcome teaches what was picked");
    assert.strictEqual(await fresh.evaluate(() => document.documentElement.dataset.theme), "ocean");
    await note(fresh);
    await pic("welcome");
  });
  it("ticks what was tried on Welcome, and keeps its tasks out of the person's own", async () => {
    const ticked = (id) => until(id + " ticked", async () => !!(await data(fresh)).ticks[id]);
    await fresh.click("[data-lesson=add]");
    await fresh.fill("#ed-title", "First one");
    assert.strictEqual(await fresh.locator("#ed-place option[value=bwelcome]").count(), 0, "a task can be put on Welcome");
    await fresh.click(".edf [type=submit]");
    await ticked("w-add");
    await until("the form gone", async () => !(await fresh.locator(".edf").count()));
    assert.strictEqual(Object.values((await data(fresh)).items).find((i) => i.title === "First one").tab, "bhome");
    await fresh.reload();
    await until("the tabs", () => fresh.locator("#tabs .tab").first().isVisible());
    assert.ok(!(await fresh.isVisible("#welcome")), "asked twice");
    assert.strictEqual(await fresh.locator("#list .row").filter({ hasText: "First one" }).count(), 0, "Today shows a task with no date");
    await fresh.click(".tab[data-tab=bwelcome]");
    await fresh.click("input[data-id=w-tick]");
    await ticked("w-tick");
  });
  it("asks the same questions again from Help, with everything as it is until something is changed", async () => {
    const was = await data(fresh);
    await at("#settings/help", fresh);
    await fresh.click("#setAgain");
    assert.deepStrictEqual(await pressed(fresh), ["bwelcome", "bhome"]);
    await fresh.click("[data-w=close]");
    await gone(fresh);
    await fresh.click("#setAgain");
    await fresh.keyboard.press("Escape");
    await gone(fresh);
    await fresh.click("#setAgain");
    await fresh.click("[data-w=next]");
    assert.deepStrictEqual(await pressed(fresh), ["repeat", "templates", "calendar"]);
    await answers(fresh, [[], [], []]);
    await fresh.click("[data-w=save]");
    await gone(fresh);
    await same(fresh, was);
    // Unmarking a board with a task on it warns, and going back keeps it.
    await fresh.click("#setAgain");
    await answers(fresh, [["bhome", "university"], ["subtasks"], ["dark"], []]);
    assert.ok(await fresh.isVisible(".wwarn"), "the summary doesn't say a task goes");
    await fresh.click("[data-w=save]");
    if (process.env.PICTURES) { await until("the warning", () => fresh.isVisible("#sureBox")); await fresh.screenshot({ path: path.join(process.env.PICTURES, name + "-first-warning.png") }); }
    await sure(fresh, false);
    await same(fresh, was);
    await fresh.click("[data-w=save]");
    await sure(fresh, true);
    await gone(fresh);
    const now = await data(fresh);
    assert.ok(!Object.values(now.items).some((i) => i.title === "First one") && now.items["w-tick"] && now.items["w-subtasks"] && now.items["w-exam"]);
    assert.ok(!now.meta.prefs.tabs.bhome && now.meta.prefs.features.courses && now.meta.prefs.features.subtasks);
    await fresh.click("#undoBtn");
    await until("all of it back", async () => Object.values((await data(fresh)).items).some((i) => i.title === "First one"));
    await until("the settings back", async () => isDeepStrictEqual((await data(fresh)).meta.prefs, was.meta.prefs));
    await same(fresh, was);
    assert.strictEqual(await fresh.evaluate(() => document.documentElement.dataset.theme), "ocean");
  });
  it("sets the app up for someone who only practises for exams, with no tasks at all", async () => {
    const only = await device(viewport, "");
    await only.goto(base);
    await only.click("#wStart");
    await answers(only, [["practice"], [], []]);
    await until("the summary", () => only.isVisible("[data-w=save]"));
    await only.click("[data-w=save]");
    await gone(only);
    await until("exam prep", () => only.isVisible(".pintro"));
    const got = await data(only);
    assert.deepStrictEqual([got.meta.prefs.features.tasks, got.meta.prefs.features.practice, Object.keys(got.items || {}).length], [false, true, 0]);
    assert.ok(await only.isHidden("#tabs"));
    await only.context().close();
  });
  it("hides Courses with its tasks instead of deleting them, and leaves someone's own list as it was", async () => {
    const other = await device(viewport, SAMPLE);
    await other.goto(base);
    await until("rows", async () => (await other.locator("#list .row").count()) > 3);
    const was = await data(other);
    assert.ok(!(await other.isVisible("#welcome")) && !was.items["w-tick"]);
    // Its preparation tasks outlive an exam.
    await other.evaluate(() => { location.hash = "#exam/exam-la"; });
    await other.click("#exPen");
    await other.click("[data-ea=remove]");
    await until("the exam gone", async () => !(await data(other)).items["exam-la"]);
    await at("", other);
    await other.click(".tab[data-tab=university]");
    await until("what was for it", () => other.isVisible("input[data-id=p1]"));
    await other.click("#undoBtn");
    await until("the exam back", async () => !!(await data(other)).items["exam-la"]);
    await at("#settings/help", other);
    await other.click("#setAgain");
    await answers(other, [["university"], [], [], []]);
    await other.click("[data-w=save]");
    await gone(other);
    const now = await data(other);
    assert.deepStrictEqual([now.items, now.ticks, now.meta.prefs.features.courses], [was.items, was.ticks, false]);
    // Every board can go, and a task added then still has a place.
    await other.click("#setAgain");
    await answers(other, [await pressed(other), [], [], []]);
    await other.click("[data-w=save]");
    await sure(other, true);
    await gone(other);
    await at("", other);
    await other.click("#addTask");
    await other.fill("#ed-title", "Alone");
    await other.click(".edf [type=submit]");
    await until("it's there", async () => Object.values((await data(other)).items).some((i) => i.title === "Alone" && i.tab === "other"));
    await other.context().close();
  });
  it("sets up sync one step at a time, from Welcome", async () => {
    await at("#settings/help", fresh);
    await fresh.click("#setAgain");
    await answers(fresh, [[], [], [], ["all"]]);
    await fresh.click("[data-w=save]");
    await gone(fresh);
    await until("the first question", () => fresh.isVisible("[data-page=ask]"));
    const pic = async (n) => { if (process.env.PICTURES) await fresh.screenshot({ path: path.join(process.env.PICTURES, name + "-setup-" + n + ".png") }); };
    const stepOn = (n) => until("setup page " + n, () => fresh.isVisible(`[data-page="${n}"]`));
    await note(fresh);
    await pic("ask");
    await fresh.click("[data-page=ask] [data-setup=scan]");
    await stepOn("scan");
    await note(fresh);
    await pic("scan");
    await fresh.click("#setupBack");
    await stepOn("ask");
    await fresh.click("[data-page=ask] [data-setup='1']");
    await stepOn(1);
    await note(fresh);
    await pic(1);
    await fresh.click("[data-page='1'] [data-setup=ask]");
    await stepOn("ask");
    await fresh.click("[data-page=ask] [data-setup='1']");
    await stepOn(1);
    assert.match(await fresh.getAttribute("#repoPage", "href"), /visibility=private/);
    await fresh.click("[data-page='1'] [data-setup='2']");
    await stepOn(2);
    await note(fresh);
    await pic(2);
    await fresh.click("[data-page='2'] [data-setup='1']");
    await stepOn(1);
    await fresh.click("[data-page='1'] [data-setup='2']");
    await stepOn(2);
    // A phone may drop the app while its person is on GitHub.
    await fresh.reload();
    await stepOn(2);
    await fresh.click("[data-page='2'] [data-setup='3']");
    await stepOn(3);
    assert.strictEqual(await fresh.inputValue("#ghRepo"), "task-center-data");
    await note(fresh);
    await pic(3);
    await fresh.click("#setupBack");
    await stepOn(2);
    await at("", fresh);
    // Welcome goes when they're done with it, with an Undo.
    await fresh.click(".tab[data-tab=bwelcome]");
    await fresh.click("[data-lesson=end]");
    await until("Welcome gone", async () => { const d = await data(fresh); return !d.items["w-tick"] && !(d.meta.prefs.tabs.bwelcome || {}).made; });
    assert.ok(Object.values((await data(fresh)).items).some((i) => i.title === "First one"));
    assert.deepStrictEqual(Object.keys((await data(fresh)).skipped || {}), []);
    const second = await device(viewport, "");
    await second.goto(base);
    await second.click("#wConnect");
    await until("the connect screen", () => second.isVisible("#scanBox"));
    // Back without connecting, it still offers both ways.
    await at("", second);
    await until("the welcome page again", () => second.isVisible("#wOpen"));
    await second.context().close();
    await fresh.context().close();
  });
  it("ticks a task, keeps it after a reload, and unticks it", async () => {
    const kept = () => page.evaluate(() => localStorage.getItem("kept"));
    assert.strictEqual(await kept(), null, "it asked to keep the data before anything was changed");
    await page.click("input[data-id=o1]");
    await until("the tick", async () => (await data()).ticks.o1);
    await until("the browser asked to keep the data", kept);
    await page.reload();
    await page.click("#list details summary");
    assert.ok(await page.isChecked("input[data-id=o1]"));
    await page.click("input[data-id=o1]");
    await until("no tick", async () => !(await data()).ticks.o1);
    assert.strictEqual(await kept(), "1");
  });
  it("lists what's done by when it was ticked, last first, with what Moodle marked at the end", async () => {
    const list = "#list details:not(.coming-classes)", box = (id) => `${list} input[data-id=${id}]`;
    const order = async (...ids) => until("done: " + ids.join(", "), async () =>
      JSON.stringify(await page.locator(list + " input[data-id]").evaluateAll((all) => all.map((c) => c.dataset.id))) === JSON.stringify(ids));
    await tab("university");
    await page.click(list + " summary");
    await order("l3", "a7");
    await page.click("#list input[data-id=l1]");
    await order("l1", "l3", "a7");
    await page.click("#list input[data-id=a1]");
    await order("a1", "l1", "l3", "a7");
    await page.click(box("l1"));
    await order("a1", "l3", "a7");
    await page.click("#list input[data-id=l1]");
    await order("l1", "a1", "l3", "a7");
    await page.reload();
    await page.click(list + " summary");
    await order("l1", "a1", "l3", "a7");
    await page.click(box("l1"));
    await page.click(box("a1"));
    await until("no ticks", async () => { const { ticks } = await data(); return !ticks.l1 && !ticks.a1; });
    await tab("today");
  });
  it("takes the loading note away again when a reload was stopped", async () => {
    await page.evaluate(() => dispatchEvent(new Event("beforeunload")));
    assert.ok(await page.isVisible("#loading"));
    await page.clock.runFor(16000);
    assert.ok(await page.isHidden("#loading"));
  });
  it("adds a task with every field, after saying what's wrong with it", async () => {
    await page.click("#addTask");
    await note(page);
    await save();
    assert.ok(await text("#ee-title"));
    await page.fill("#ed-title", "Renew the card");
    await page.click(".edf [data-tg=errand]");
    await page.selectOption("#ed-place", "idleon");
    await page.selectOption("#ed-cat", "event");
    await note(page);
    await page.selectOption("#ed-place", "other");
    await page.fill("#ed-course", "Home");
    await page.fill("#ed-date", ""); // it starts as today's, from Today
    await page.fill("#ed-time", "10:30");
    await save();
    assert.ok(await text("#ee-time"));
    await page.click("[data-q='7']");
    assert.strictEqual(await page.inputValue("#ed-date"), "2027-01-05");
    await page.click("[data-q=x]");
    assert.strictEqual(await page.inputValue("#ed-date"), "");
    await page.click("[data-q='1']");
    await page.fill("#ed-date", "2026-12-29");
    await page.fill("#ed-time", "20:15");
    await page.click(".epr [data-p='1']");
    await page.fill("#ed-url", "http://nope.example");
    await save();
    assert.ok(await text("#ee-url"));
    await page.fill("#ed-url", "https://example.com/card");
    await page.fill("#ed-note", "Bring a photo");
    await page.fill("#ed-takes", "1-2h");
    await save();
    await until("the task", () => itemNamed("Renew the card"));
    const [, i] = await itemNamed("Renew the card");
    assert.deepStrictEqual([i.type, i.tab, i.course, i.due, i.prio, i.url, i.note, i.takes, i.cat], ["errand", "other", "Home", "2026-12-29T20:15", 1, "https://example.com/card", "Bring a photo", "1-2h", undefined]);
  });
  it("undoes, cancels, edits and removes it", async () => {
    await undo();
    await until("undone", async () => !(await itemNamed("Renew the card")));
    await page.click("#addTask");
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await page.click("[data-ed=o1]");
    await page.fill("#ed-title", "Pay the bill");
    await save();
    await until("the edit", async () => (await item("o1")).title === "Pay the bill");
    await undo();
    await until("the edit undone", async () => (await item("o1")).title !== "Pay the bill");
    // A press anywhere on the row opens it, over the page and with nothing under it in reach. What does something else doesn't.
    const open = () => page.locator(".edf").count(), row = page.locator("#list .row:has([data-id=o1])"), shut = () => until("the form gone", async () => !(await open()));
    await row.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const before = (await row.boundingBox()).y;
    await row.locator(".due").click();
    assert.strictEqual(await page.inputValue("#ed-title"), (await item("o1")).title);
    assert.strictEqual((await row.boundingBox()).y, before, "the list moved");
    assert.ok(await page.evaluate(() => document.getElementById("list").inert && !document.getElementById("edBox").inert));
    await page.keyboard.press("Escape");
    await shut();
    assert.ok(await page.evaluate(() => document.activeElement.matches("[data-ed=o1]") && !document.getElementById("list").inert));
    await page.keyboard.press("Enter");
    // Changes aren't lost by leaving: the cross, a press beside it and Escape all ask.
    await page.fill("#ed-note", "Ask about the discount");
    await page.click("#edX");
    await note(page);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-edit-ask.png") });
    await page.click("#edKeep");
    assert.strictEqual(await page.inputValue("#ed-note"), "Ask about the discount");
    await page.mouse.click(5, 5);
    assert.ok(await page.isVisible("#edAsk"));
    await page.keyboard.press("Escape");
    assert.ok(!(await page.isVisible("#edAsk")) && (await open()));
    await page.keyboard.press("Escape");
    await page.click("#edSave");
    await until("saved", async () => (await item("o1")).note === "Ask about the discount");
    await shut();
    await row.locator(".topen").click();
    await page.fill("#ed-note", "");
    await page.keyboard.press("Escape");
    await page.click("#edDrop");
    await shut();
    assert.strictEqual((await item("o1")).note, "Ask about the discount");
    await undo();
    await until("the note undone", async () => (await item("o1")).note !== "Ask about the discount");
    // Marking its text isn't a press, from its first letter too (the browser may mark nothing there).
    await row.scrollIntoViewIfNeeded();
    const at1 = await row.locator(".topen").boundingBox();
    for (const from of [3, at1.width / 2]) {
      await page.mouse.move(at1.x + from, at1.y + at1.height / 2);
      await page.mouse.down();
      await page.mouse.move(at1.x + at1.width - 3, at1.y + at1.height / 2, { steps: 4 });
      await page.mouse.up();
      assert.ok(!(await open()), "marking text opened it");
    }
    assert.ok(await page.evaluate(() => String(getSelection())));
    await page.evaluate(() => getSelection().removeAllRanges());
    // The pencil comes back with its switch.
    assert.strictEqual(await page.locator("#list .pen").count(), 0);
    await at("#settings/features");
    await page.click("[data-feature=pencil]");
    await at("");
    await row.locator(".pen").click();
    await page.click("[data-ea=cancel]");
    await shut();
    await at("#settings/features");
    await page.click("[data-feature=pencil]");
    await at("");
    await page.click("[data-ed=o1]");
    await page.click("[data-ea=remove]");
    await until("removed", async () => !(await item("o1")) && (await data()).skipped.o1);
    await undo();
    await until("back", async () => (await item("o1")) && !(await data()).skipped.o1);
  });
  it("opens the add form from the icon's shortcut, at launch and when already open", async () => {
    const { url } = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")).shortcuts[0];
    for (const go of [() => page.goto(new URL("icon.svg", base).href).then(() => page.goto(new URL(url, base).href)), () => at("#settings").then(() => at("#add"))]) {
      await go();
      await page.waitForSelector("#ed-title");
      assert.strictEqual(await page.evaluate(() => location.hash), "");
      assert.ok(await page.locator("#ed-courses option").count());
      await page.click("[data-ea=cancel]");
      await until("the form gone", async () => !(await page.locator(".edf").count()));
    }
  });
  it("asks Claude from the top, a task and Today, and keeps question templates", async () => {
    const SWITCHES = ["asktop", "asktask", "askbar", "addlink"], open = () => page.locator("#askBox[open]").count();
    const kept = async () => Object.values(((await data()).meta.prefs || {}).asks || {});
    const sent = async () => new URL(await page.getAttribute("#askGo", "href"));
    await tab("today");
    assert.ok((await page.isHidden("#askTop")) && (await page.isHidden("#askWrap")) && !(await page.locator("[data-askt]").count()), "off until switched on");
    await at("#settings/features");
    for (const k of SWITCHES) await page.click(`[data-feature=${k}]`);
    await at("");
    await page.click("#askTop");
    assert.ok(await page.isDisabled("#askSave"), "nothing to save yet");
    // Typing opens the list, and it says so when nothing fits.
    await page.fill("#askQ", "zebra");
    assert.ok((await page.isVisible("#askList .hint")) && !(await page.locator("[data-askpick]").count()));
    assert.ok(await page.isEnabled("#askSave"));
    await page.press("#askQ", "Escape");
    assert.ok((await page.isHidden("#askList")) && (await open()), "Escape closes the list first");
    await page.fill("#askQ", "");
    await page.click("#askMore");
    const all = await page.locator("[data-askpick]").count();
    assert.strictEqual(all, 4);
    const day = await text("[data-askpick=day]");
    await page.click("[data-askpick=day]");
    assert.strictEqual(await page.inputValue("#askQ"), day);
    assert.ok((await page.inputValue("#askM")) && (await page.isDisabled("#askSave")), "an unchanged template");
    // The link holds exactly what's shown.
    const url = await sent();
    assert.strictEqual(url.origin + url.pathname, "https://claude.ai/new");
    assert.strictEqual(url.searchParams.get("q"), (await Promise.all(["#askQ", "#askM", "#askT"].map((x) => page.inputValue(x)))).join("\n\n"));
    assert.ok((await page.inputValue("#askT")).includes("Lab report 1") && (await page.inputValue("#askT")).includes("#add?title="));
    await page.fill("#askT", "Only this & that");
    assert.ok((await sent()).searchParams.get("q").endsWith("\n\nOnly this & that"));
    // A changed message updates that template; Undo, then a new question makes a new one.
    await page.fill("#askM", "Leave an hour for lunch");
    await page.click("#askSave");
    await until("updated", async () => (await kept()).length === 1 && (await kept())[0].m === "Leave an hour for lunch");
    await until("grey again", () => page.isDisabled("#askSave"));
    await page.click("#askUndo");
    await until("undone", async () => !(await kept()).length);
    await page.fill("#askQ", "מה עם <b>מחר</b>?");
    await page.click("#askSave");
    await until("a new template", async () => (await kept()).some((a) => a.q === "מה עם <b>מחר</b>?" && a.m === "Leave an hour for lunch"));
    // Picking one over a message written here can be undone.
    await page.fill("#askM", "mine");
    await page.fill("#askQ", day.slice(0, 4));
    await page.press("#askQ", "ArrowDown");
    await page.press("#askQ", "Enter");
    assert.notStrictEqual(await page.inputValue("#askM"), "mine");
    await page.click("#askUndo");
    assert.strictEqual(await page.inputValue("#askM"), "mine");
    await page.fill("#askQ", "מה עם <b>מחר</b>?");
    await page.click("#askGone");
    await until("removed", async () => !(await kept()).length);
    await page.click("#askCopy");
    await until("copied or told why not", () => text("#askMsg"));
    await page.click("#askClose");
    assert.ok(!(await open()));
    // From one task, with only that task, and its own templates.
    await page.click("[data-askt=o1]");
    const one = await page.inputValue("#askT");
    assert.ok(one.includes("electricity") && !one.includes("Lab report 1"));
    await page.click("#askMore");
    assert.strictEqual(await page.locator("[data-askpick]").count(), 3);
    await page.click("[data-askpick=split]");
    await page.click("#askClose");
    // From Today's bar: typed, and a ready one.
    await page.fill("#askText", "Is it a busy week?");
    await page.click("#askBar [type=submit]");
    assert.strictEqual(await page.inputValue("#askQ"), "Is it a busy week?");
    await page.click("#askClose");
    await page.click("[data-askq] >> nth=0");
    assert.ok((await page.inputValue("#askM")) && (await page.isDisabled("#askSave")));
    await page.click("#askClose");
  });
  it("fills the add form from a link, never adds by itself, and does nothing when that's off", async () => {
    const link = (q) => at("#add?" + q), n = async () => Object.keys((await data()).items).length, before = await n();
    await link("title=" + encodeURIComponent("Dentist <img src=x>") + "&date=2027-01-05&time=10:30&category=Health&board=other&tag=Errand&priority=2&note=" + encodeURIComponent("Bring the form") + "&link=https%3A%2F%2Fexample.com");
    await until("the form", () => page.isVisible(".edf .says"));
    for (const [k, v] of Object.entries({ title: "Dentist <img src=x>", date: "2027-01-05", time: "10:30", course: "Health", place: "other", note: "Bring the form", url: "https://example.com" })) assert.strictEqual(await page.inputValue("#ed-" + k), v, k);
    assert.strictEqual(await page.getAttribute(".epr [data-p='2']", "aria-pressed"), "true");
    assert.ok(!(await page.evaluate(() => location.hash)) && (await n()) === before, "only filled in");
    // Another link doesn't replace a form that's open.
    await link("title=Other");
    await page.waitForTimeout(100);
    assert.strictEqual(await page.inputValue("#ed-title"), "Dentist <img src=x>");
    await save();
    await until("added", async () => (await n()) === before + 1);
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await link("title=X&date=2027-02-31");
    await until("says what it left out", async () => (await text(".says")).length > 60);
    assert.strictEqual(await page.inputValue("#ed-date"), "");
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await at("#settings/features");
    for (const k of ["asktop", "asktask", "askbar", "addlink"]) await page.click(`[data-feature=${k}]`);
    await at("");
    await link("title=Dentist");
    await until("says links are off", () => page.isVisible("#linkOff"));
    assert.strictEqual(await page.locator(".edf").count(), 0);
    await page.click("#linkClose");
    assert.ok(await page.isHidden("#linkOff"));
  });
  it("repeats a task: a tick moves it on, and undo brings it back", async () => {
    await page.click("[data-ed=o1]");
    await page.click("[data-q=x]");
    await page.selectOption("#ed-repeat", "monthly");
    await save();
    assert.ok(await text("#ee-date"));
    await page.fill("#ed-date", "2026-12-30");
    await save();
    await until("the repeat", async () => (await item("o1")).repeat === "monthly");
    await page.click("input[data-id=o1]");
    await until("the next date", async () => (await item("o1")).due === "2027-01-30");
    assert.ok(!(await data()).ticks.o1);
    assert.strictEqual((await item("o1")).lastDone, "2026-12-29");
    await undo();
    await until("undone", async () => (await item("o1")).due === "2026-12-30" && !(await item("o1")).lastDone);
    await page.click("[data-ed=o1]");
    await page.selectOption("#ed-repeat", "");
    await page.fill("#ed-date", "2026-12-29");
    await save();
    await until("no repeat", async () => !(await item("o1")).repeat);
  });
  it("splits a task into subtasks, ticks them, and starts them over when it repeats", async () => {
    const subs = async (id) => { const i = await item(id); return Object.values((i.mine || i).subtasks || {}).sort((a, b) => a.n - b.n); };
    const fold = (id) => page.click(`[data-subs=${id}]`);
    const add = async (...titles) => {
      await page.click("[data-ea=addsub]");
      for (const t of titles) { await page.keyboard.type(t); await page.keyboard.press("Enter"); }
    };
    await page.click("[data-ed=o1]");
    await add("Find the bill", "שיחה עם חברת החשמל בנוגע לחיוב הכפול מהחודש שעבר", "Keep the receipt");
    await page.selectOption("#ed-repeat", "monthly");
    await save();
    await until("three subtasks", async () => (await subs("o1")).length === 3);
    assert.strictEqual(await page.locator("[data-sub]").count(), 0);
    await fold("o1");
    await page.locator("[data-sub]").nth(1).click();
    await until("one done", async () => (await subs("o1")).filter((s) => s.done).length === 1);
    assert.ok(/1.*3/.test(await text("[data-subs=o1]")));
    assert.strictEqual(await page.locator(".subbar i").evaluate((b) => b.style.width), "33%");
    assert.ok(await page.locator("[data-sub]").nth(1).evaluate((c) => c.checked && c === document.activeElement));
    await page.click("input[data-id=o1]");
    await until("a fresh start", async () => (await subs("o1")).every((s) => !s.done));
    await undo();
    await until("the tick back", async () => (await subs("o1"))[1].done);
    await page.fill("#find", "receipt");
    assert.strictEqual(await page.locator("#list .row").count(), 1);
    await page.fill("#find", "");
    await page.click("[data-ed=o1]");
    await page.locator("[data-sf=title]").first().fill("Find the paper bill");
    await page.locator("[data-ea=rmsub]").nth(2).click();
    await page.selectOption("#ed-repeat", "");
    await save();
    await until("two left", async () => (await subs("o1")).length === 2);
    assert.deepStrictEqual((await subs("o1")).map((s) => [s.title === "Find the paper bill", !!s.done]), [[true, false], [false, true]]);
    await fold("o1");
    assert.strictEqual(await page.locator("[data-sub]").count(), 0);
    // A Moodle task's go beside its other edits, and a new task's survive a look at the exam form.
    await tab("university");
    await page.click("[data-ed=a3]");
    await add("Draw the graph");
    await save();
    await until("kept in mine", async () => (await item("a3")).mine.subtasks);
    await page.click("[data-ed=a3]");
    await page.click("[data-ea=rmsub]");
    await save();
    await until("all gone", async () => !(await item("a3")).mine);
    await page.click("#addTask");
    await add("First step");
    await page.selectOption("#ed-place", "misc");
    await page.click("#ed-exam");
    assert.strictEqual(await page.locator("[data-sf]").count(), 0);
    await page.click("#ed-exam");
    assert.strictEqual(await page.inputValue("[data-sf=title]"), "First step");
    await page.fill("#ed-title", "A task with a step");
    await save();
    await until("saved with it", async () => Object.values((await data()).items).some((i) => i.title === "A task with a step" && Object.values(i.subtasks)[0].title === "First step"));
    await undo();
    await tab("today");
  });
  it("saves task templates and adds from them: tiles, suggestions, the bar on Today", async () => {
    const tpls = async () => Object.values((await data()).meta.prefs?.templates || {}).sort((a, b) => a.n - b.n);
    const titled = async (t) => Object.values((await data()).items).filter((i) => i.title === t);
    const field = (k) => page.inputValue("#ed-" + k);
    // A template starts from what's typed, and the add form comes back with it.
    await page.click("#addTask");
    await page.fill("#ed-title", "Laundry");
    await page.click("#ed-tpls [data-tplnew]");
    assert.strictEqual(await field("title"), "Laundry");
    await page.click("[data-ic=laundry]");
    await page.click(".edf [data-tg=errand]");
    await page.fill("#ed-course", "Home");
    await page.click("[data-ea=addsub]");
    await page.keyboard.type("Hang it up");
    await save();
    await until("a template", async () => (await tpls()).length === 1);
    assert.strictEqual((await tpls())[0].icon, "laundry");
    assert.strictEqual(await field("title"), "Laundry");
    await page.fill("#ed-title", "");
    await page.click("#ed-tpls [data-tplnew]");
    await page.fill("#ed-title", "לקנות אוכל לשבוע הקרוב ומתנה ליום ההולדת");
    await page.click("[data-ic=cart]");
    await save();
    await until("two templates", async () => (await tpls()).length === 2);
    // A tile fills the form and leaves the date that was picked.
    await page.fill("#ed-date", "2027-01-08");
    await page.click("#ed-tpls [data-tpl]");
    assert.deepStrictEqual([await field("title"), await field("tags"), await field("course"), await field("date"), await page.inputValue("[data-sf]")], ["Laundry", "errand", "Home", "2027-01-08", "Hang it up"]);
    await save();
    await until("added from it", async () => (await titled("Laundry")).length === 1);
    assert.strictEqual(Object.values((await titled("Laundry"))[0].subtasks)[0].title, "Hang it up");
    await undo();
    await until("and undone", async () => !(await titled("Laundry")).length);
    // The pencil: rename one, remove one, bring it back.
    await page.click("#addTask");
    await page.click("#ed-tpls [data-tplmode]");
    await page.click("#ed-tpls [data-tpled]");
    await page.fill("#ed-title", "Do the laundry");
    await save();
    await until("renamed", async () => (await tpls())[0].task.title === "Do the laundry");
    await page.locator("#ed-tpls [data-tpled]").nth(1).click();
    await page.click("[data-ea=rmtpl]");
    await until("removed", async () => (await tpls()).length === 1);
    await undo();
    await until("back", async () => (await tpls()).length === 2);
    await page.click("#ed-tpls [data-tplmode]");
    // A day in the title is offered as the date.
    await page.fill("#ed-title", "Dentist Friday 10:30");
    await page.click("[data-ea=usedate]");
    assert.deepStrictEqual([await field("title"), await field("date"), await field("time")], ["Dentist", "2027-01-01", "10:30"]);
    await page.click("[data-ea=cancel]");
    await at("#settings/features");
    await page.click("[data-base=tpltiles]");
    await until("no templates", async () => { const f = (await data()).meta.prefs.features; return f.tpltiles === false && f.tpltype === false; });
    for (const k of ["tpltype", "tplbar"]) await page.click(`[data-feature=${k}]`);
    await at("#");
    await page.click("#addTask");
    assert.strictEqual(await page.locator("#ed-tpls").count(), 0);
    await page.fill("#ed-title", "la");
    assert.strictEqual(await page.locator(".sugg [data-tpl]").count(), 1);
    await page.click(".sugg [data-tpled]");
    await page.click("[data-ea=cancel]");
    await page.click(".sugg [data-tpl]");
    assert.strictEqual(await field("title"), "Do the laundry");
    await page.click("[data-ea=cancel]");
    // The bar: a line with a day in it, a template by name, and one tap.
    const quick = async (t) => { await page.fill("#quickText", t); await page.click("#quickForm button"); };
    await quick("רופא שיניים מחר ב-10:30");
    await until("a quick task", async () => (await titled("רופא שיניים"))[0]?.due === "2026-12-30T10:30");
    assert.strictEqual(await page.inputValue("#quickText"), "");
    await undo();
    await quick("do the laundry tomorrow");
    await until("the template's own", async () => (await titled("Do the laundry"))[0]?.course === "Home");
    await undo();
    await page.click("#quickTpls [data-tpl]");
    await until("due today", async () => (await titled("Do the laundry"))[0]?.due === "2026-12-29");
    await undo();
    await page.click("#quickTpls [data-tplnew]");
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await at("#settings/features");
    for (const k of ["tpltiles", "tplbar"]) await page.click(`[data-feature=${k}]`);
    await at("#");
    assert.ok(!(await page.isVisible("#quick")));
  });
  it("keeps Moodle's own fields under an edit, and restores each", async () => {
    await tab("university");
    await page.click("[data-ed=a4]");
    await page.fill("#ed-title", "My set 6");
    await page.click(".edf [data-tg=assignment]");
    await page.click(".edf [data-tg=quiz]");
    await page.selectOption("#ed-place", "misc");
    await page.fill("#ed-course", "Algebra");
    await page.fill("#ed-opens", "2026-12-30T08:00");
    await page.fill("#ed-url", "https://example.com/x");
    await page.fill("#ed-note", "n");
    await note(page);
    for (const k of ["title", "tags", "place", "course", "opens", "url", "note", "date"]) await page.click(`[data-restore=${k}]`);
    assert.strictEqual(await page.locator("[data-restore]").count(), 0);
    await page.fill("#ed-title", "My set 6");
    await save();
    await until("the edit", async () => ((await item("a4")).mine || {}).title === "My set 6");
    const i = await item("a4");
    assert.strictEqual(i.title, "Problem set 6");
    assert.ok(!("due" in i.mine));
  });
  it("marks a task whose calendar event is now out of date", async () => {
    await page.click("[data-ed=a3]");
    await page.fill("#ed-title", "Lab report one");
    await save();
    await until("the mark", async () => (await item("a3")).calPending);
  });
  it("connects a task with its calendar event: Claude's checkbox, or the button for someone without the skills", async () => {
    const pic = async (p, n) => { if (process.env.PICTURES) { await p.locator("#ed-calbox").scrollIntoViewIfNeeded(); await p.waitForTimeout(80); await p.screenshot({ path: path.join(process.env.PICTURES, name + "-cal-" + n + ".png") }); } };
    const link = (p, sel) => p.locator("#ed-calbox " + sel).first().getAttribute("href").then((h) => new URL(h));
    // With the skills: the checkbox is saved with the task, and Claude is asked with the mark in the words.
    await tab("other");
    await page.click("[data-ed=o2]");
    await page.click("#ed-cal");
    await pic(page, "claude");
    const q = (await link(page, "a.act")).searchParams.get("q");
    assert.ok((await link(page, "a.act")).origin === "https://claude.ai" && /Dentist\n2027-01-06 10:30/.test(q) && q.includes("taskcenter:o2\nAdded by task-center"), q);
    await save();
    await until("asked", async () => (await item("o2")).calAsked?.by === "claude" && (await item("o2")).calAsked.due === "2027-01-06T10:30");
    await page.click("[data-ed=o2]");
    assert.ok(await page.isChecked("#ed-cal"));
    await page.fill("#ed-date", "2027-01-08");
    await save();
    await until("its date follows", async () => (await item("o2")).calAsked.due === "2027-01-08T10:30" && !(await item("o2")).calPending);
    await undo();
    await until("back", async () => (await item("o2")).calAsked.due === "2027-01-06T10:30");
    await page.click("[data-ed=o2]");
    await page.click("#ed-cal");
    await save();
    await until("not asked any more", async () => !(await item("o2")).calAsked);
    // An event Claude made, for the task the last step renamed.
    await tab("university");
    await page.click("[data-ed=a3]");
    await pic(page, "claude-moved");
    await page.click("[data-ea=caldone]");
    await until("done", async () => !(await item("a3")).calPending);
    await page.click(".edf [data-ea=cancel]");
    // Lectures and Idleon tasks have no such part.
    for (const [t, id] of [["university", "l1"], ["idleon", "i4"]]) {
      await tab(t);
      await page.click(`[data-ed=${id}]`);
      assert.ok(!(await page.isVisible("#ed-calbox")), id);
      await page.click(".edf [data-ea=cancel]");
    }
    await tab("university");

    // Without them: Google Calendar opens filled in, and the app asks if it was saved.
    const p = await device(viewport, `window.TaskSample = { items: { t1: { tab: "other", type: "appointment", source: "page", title: "Dentist", due: "2027-01-06T10:30" }, t2: { tab: "other", type: "bill", source: "page", title: "Rent", due: "2026-12-31", repeat: "monthly" }, x1: { tab: "university", type: "exam", source: "page", title: "Biology", course: "Biology", due: "2027-02-03", sittings: [{ moed: "א", date: "2027-02-03" }, { moed: "ב", date: "2027-03-03T09:00" }] } }, ticks: {}, meta: {}, awaiting: {}, skipped: {}, past: {}, exams: {} };`, browser, false);
    const it2 = async (id) => (await data(p)).items[id], shows = (sel) => until(sel, () => p.isVisible("#ed-calbox " + sel));
    const shut = () => p.click(".edf [data-ea=cancel]");
    await p.context().route(/calendar\.google\.com/, (r) => r.fulfill({ contentType: "text/html", body: "Google Calendar" }));
    const toGoogle = async (sel = "[data-cal]") => { const [g] = await Promise.all([p.context().waitForEvent("page"), p.locator("#ed-calbox " + sel).first().click()]); await g.close(); };
    // Not even a set of features gives them Claude's checkbox: nobody would answer it.
    await p.goto(base + "#settings/features");
    await p.click("[data-set=all]");
    await until("everything on", async () => (await data(p)).meta.prefs?.features?.asktask);
    assert.ok(!(await data(p)).meta.prefs.features.calclaude && !(await p.isVisible("[data-feature=calclaude]")));
    await p.click("[data-set=studies]");
    await p.goto(base);
    await p.click(".tab[data-tab=other]");
    await p.click("[data-ed=t1]");
    await shows("[data-cal]");
    await pic(p, "button");
    const g = (await link(p, "[data-cal]")).searchParams;
    assert.deepStrictEqual([g.get("text"), g.get("dates"), g.get("ctz")], ["Dentist", "20270106T103000/20270106T113000", "Asia/Jerusalem"]);
    await toGoogle();
    await shows("[data-ea=calyes]");
    await pic(p, "saved");
    await p.click("[data-ea=calback]");
    await toGoogle();
    await p.click("[data-ea=calyes]");
    await until("saved", async () => (await it2("t1")).calAsked?.by === "me");
    await shows("[data-ea=calunlink]");
    // Another date leaves the event behind, but only once it's saved.
    await p.fill("#ed-date", "2027-01-07");
    assert.ok(!(await p.locator("#ed-calbox .act").count()));
    await p.click(".edf [type=submit]");
    await until("the mark", async () => (await it2("t1")).calPending);
    await until("on the row", () => p.locator("#list .calp").count());
    await p.click("[data-ed=t1]");
    await pic(p, "moved");
    await p.click("[data-ea=caldone]");
    await until("updated", async () => !(await it2("t1")).calPending && (await it2("t1")).calAsked.due === "2027-01-07T10:30");
    // An event that was there already.
    await p.click("[data-ea=calpaste]");
    await p.fill("#ed-calurl", "https://example.com/calendar/event?eid=abc");
    await pic(p, "attach");
    await p.click("[data-ea=calattach]");
    assert.ok(await p.textContent("#ee-cal"));
    await p.fill("#ed-calurl", "https://calendar.google.com/calendar/u/0/r/eventedit/" + Buffer.from("abc123def456 someone@example.test").toString("base64").replace(/=+$/, ""));
    await p.click("[data-ea=calattach]");
    await until("attached", async () => (await it2("t1")).eventId === "abc123def456" && !(await it2("t1")).calAsked);
    assert.strictEqual((await link(p, "a.act")).pathname, "/calendar/event");
    await pic(p, "attached");
    await p.click("[data-ea=calunlink]");
    await until("unlinked", async () => !(await it2("t1")).eventId);
    await p.click("#undoBtn");
    await until("linked again", async () => (await it2("t1")).eventId);
    await shut();
    // A repeating task is one event that repeats, so a tick doesn't leave it behind.
    await p.click("[data-ed=t2]");
    assert.match((await link(p, "[data-cal]")).searchParams.get("recur"), /^RRULE:FREQ=MONTHLY/);
    await toGoogle();
    await p.click("[data-ea=calyes]");
    await until("saved", async () => (await it2("t2")).calSeries);
    await shut();
    await p.click("input[data-id=t2]");
    await until("moved on", async () => (await it2("t2")).due === "2027-01-31" && !(await it2("t2")).calPending);
    // An exam has a button for each sitting.
    await at("#exam/x1", p);
    await p.locator("[data-ed=x1]").first().click();
    await shows(".calsit");
    await toGoogle();
    await p.click("[data-ea=calyes]");
    await until("one of two", async () => (await it2("x1")).calAsked?.sits.join() === "א" && (await p.locator("#ed-calbox [data-cal]").count()) === 1);
    await pic(p, "exam");
    await toGoogle();
    await p.click("[data-ea=calyes]");
    await until("both", async () => (await it2("x1")).calAsked.sits.length === 2);
    await shut();
    // Removing keeps the mark, for whoever cleans the calendar.
    await at("", p);
    await p.click(".tab[data-tab=other]");
    await p.click("[data-ed=t2]");
    await p.click(".edf [data-ea=remove]");
    await until("removed", async () => (await data(p)).skipped.t2?.calAsked.by === "me");
    await at("#settings/features", p);
    assert.ok(!(await p.isChecked("[data-feature=calclaude]")));
    await p.click("[data-feature=calendar]");
    await at("", p);
    await p.click("[data-ed=t1]");
    assert.ok(!(await p.isVisible("#ed-calbox")));
    await p.context().close();
  });
  it("edits a weekly task for this week, then for every week", async () => {
    await page.click("[data-ed=w1]");
    await page.fill("#ed-wait", "The new episode");
    await page.fill("#ed-title", "Podcast, part 1");
    await save();
    await until("this week", async () => ((await item("w1")).mineWeek || {}).title === "Podcast, part 1");
    assert.strictEqual((await item("w1")).waitingFor, "The new episode");
    assert.ok(await page.isDisabled("input[data-id=w1]"));
    await page.click("[data-ed=w1]");
    await page.fill("#ed-title", "Podcast");
    await page.selectOption("#ed-scope", "all");
    await save();
    await until("every week", async () => ((await item("w1")).mine || {}).title === "Podcast");
  });
  it("searches, filters and sorts", async () => {
    await page.fill("#find", "lab");
    assert.ok((await page.locator("#list .row").count()) >= 1);
    await page.fill("#find", "nothing like this");
    assert.strictEqual(await page.locator("#list .row").count(), 0);
    await page.fill("#find", "");
    if (await page.isVisible("#filt")) await page.click("#filt");
    const all = await page.locator("#list .row").count();
    await page.click("#types .chip[data-v=quiz]");
    assert.ok((await page.locator("#list .row").count()) < all);
    await page.click("#types .chip[data-v=all]");
    await page.click("#courses .chip[data-v=Physics]");
    assert.ok((await page.locator("#list .row").count()) < all);
    await page.click("#courses .chip[data-v=all]");
    await page.selectOption("#sortA", "course");
    await page.selectOption("#sortB", "type");
    await note(page);
    await page.reload();
    if (await page.isVisible("#filt")) await page.click("#filt");
    assert.strictEqual(await page.inputValue("#sortA"), "course");
    await page.click("#sortDef");
    assert.strictEqual(await page.inputValue("#sortA"), "date");
  });
  it("hides a board's tasks that can't be done yet, when it has any, and not what's done", async () => {
    const board = async (k) => { await page.click(`.tab[data-tab=${k}]`); if ((await page.isVisible("#filt")) && (await page.getAttribute("#filt", "aria-expanded")) === "false") await page.click("#filt"); };
    const has = (...ids) => Promise.all(ids.map((id) => page.locator(`#list [data-id=${id}]`).count())), shown = () => page.isVisible("#grayRow"), n = async () => Number(await page.textContent("#grayN"));
    // A quiz that isn't open yet and a task that waits for something. One quiz is submitted on Moodle, and a lecture is done.
    await board("university");
    const waits = await page.locator("#list .notopen").count();
    assert.deepStrictEqual([await has("a6", "a7", "l3"), await n()], [[1, 1, 1], waits]);
    await page.check("#hideGray");
    assert.deepStrictEqual([await has("a6", "a7", "l3", "a4"), await page.locator("#list .notopen").count()], [[0, 1, 1, 1], 0]);
    // With another filter it counts what that one leaves, and a list that ends up empty says why.
    await page.click("#courses .chip[data-v=Physics]");
    await page.click("#types .chip[data-v=quiz]");
    assert.deepStrictEqual([await n(), await has("a6", "a7")], [1, [0, 1]]);
    assert.ok((await page.textContent("#list .empty")).includes((await page.textContent("#grayRow span")).trim()));
    await page.click("#types .chip[data-v=all]");
    await page.click("#courses .chip[data-v=all]");
    // A done task doesn't bring the checkbox, and neither does a daily that's done.
    await board("other");
    await page.click("input[data-id=o2]");
    assert.deepStrictEqual([await shown(), await has("o2")], [false, [1]]);
    await page.click("#list summary");
    await page.click("input[data-id=o2]");
    await board("idleon");
    assert.deepStrictEqual([await shown(), await has("i3")], [false, [1]]);
    // A search finds them all the same, and the choice is still there after a reload, with the filters closed.
    await page.fill("#find", "unit quiz");
    assert.deepStrictEqual([await has("a6"), await shown()], [[1], false]);
    await page.fill("#find", "");
    await note(page);
    await page.reload();
    await page.click(".tab[data-tab=university]");
    assert.deepStrictEqual([await shown(), await page.isChecked("#hideGray"), await has("a6", "a7")], [true, true, [0, 1]]);
    await page.uncheck("#hideGray");
    assert.deepStrictEqual(await has("a6"), [1]);
  });
  it("sorts Today and Week inside their sections, hides there too, and Add task starts from where you are", async () => {
    const sel = (t) => page.click(`.tab[data-tab=${t}]`), openF = async () => { if ((await page.isVisible("#filt")) && (await page.getAttribute("#filt", "aria-expanded")) === "false") await page.click("#filt"); };
    const heads = () => page.locator("#list h2").evaluateAll((all) => all.map((h) => h.firstChild.textContent)), rows = () => page.locator("#list .row").evaluateAll((all) => all.map((r) => r.dataset.open));
    const starts = async () => { await page.click("#addTask"); const v = [await page.inputValue("#ed-place"), await page.inputValue("#ed-date")]; await page.click("#edX"); return v; };
    await sel("today");
    await openF();
    const were = [await heads(), await rows()];
    await page.selectOption("#sortA", "course");
    assert.deepStrictEqual(await heads(), were[0]);
    assert.deepStrictEqual((await rows()).sort(), were[1].slice().sort());
    assert.notDeepStrictEqual(await rows(), were[1]);
    // Today never lists a task that can't be done yet.
    assert.deepStrictEqual([await page.isVisible("#grayRow"), await page.locator("#list .notopen").count()], [false, 0]);
    await page.click("#sortDef");
    assert.deepStrictEqual(await starts(), ["other", "2026-12-29"]);
    // An exam isn't today just because the form was opened there, and a task is again after turning back.
    await page.click("#addTask");
    await page.fill("#ed-title", "Biology");
    await page.selectOption("#ed-place", "university");
    await page.click("#ed-exam");
    assert.strictEqual(await page.inputValue(".esit [data-s=date]"), "");
    await page.click("#ed-exam");
    assert.strictEqual(await page.inputValue("#ed-date"), "2026-12-29");
    // A date in the title wins over today's, and one the person sets wins over both.
    const typing = async (t) => { await page.fill("#ed-title", t); return page.inputValue("#ed-date"); };
    assert.deepStrictEqual([await typing("Biology 5/1"), await typing("Biology"), await page.fill("#ed-date", "2027-01-20"), await typing("Biology 5/1")], ["2027-01-05", "2026-12-29", undefined, "2027-01-20"]);
    await page.click("[data-ea=cancel]");
    await sel("idleon");
    assert.deepStrictEqual(await starts(), ["idleon", ""]);
    // The quiz that isn't open yet is due on Sunday the 10th, alone.
    await sel("week");
    await openF();
    assert.ok(await page.isVisible("#sortA"));
    await page.click("[data-wk='1']");
    await page.click("[data-wk='1']");
    await page.click("[data-day='2027-01-10']");
    assert.deepStrictEqual([await rows(), await page.textContent("#grayN")], [["a6"], "1"]);
    await page.check("#hideGray");
    assert.deepStrictEqual(await rows(), []);
    assert.ok(/1|אחת/.test((await page.textContent(".wd h2 small")).split(",").pop()));
    await page.uncheck("#hideGray");
    await page.click("[data-wk='0']");
  });
  it("shows the week in its three layouts, and moves through it", async () => {
    const day = (d) => page.click(`[data-day="${d}"]`), under = () => page.locator(".wd .row").count();
    const has = (id) => page.locator(`.wd input[data-id=${id}]`).count();
    await tab("week");
    assert.strictEqual(await page.locator(".sd").count(), 7);
    assert.ok(await has("o1")); // today's
    await day("2026-12-31");
    assert.ok((await has("o3")) && !(await has("o1")));
    await page.click("#addTask"); // on the day being looked at
    assert.strictEqual(await page.inputValue("#ed-date"), "2026-12-31");
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await page.click("[data-wk='1']");
    await day("2027-01-06");
    assert.ok(await has("o2"));
    await day("2027-01-08"); // the weekly boss again, not to tick yet
    assert.ok((await under()) && !(await has("i4")));
    await note(page);
    await page.click("[data-wl=list]");
    assert.strictEqual(await page.locator(".wd").count(), 7);
    await page.click(".wd [data-ed=o2]");
    assert.ok((await page.locator(".edf").boundingBox()).width > 300);
    await page.click("[data-ea=cancel]");
    await page.click("[data-wl=month]");
    assert.match(await text(".wstep b"), /2027/);
    await day("2027-02-02"); // in the last row of January, and it opens February
    assert.ok(await page.locator(".wd .excard").count()); // an exam's first sitting
    await page.click("[data-wk='-1']");
    await page.click("[data-wk='1']");
    await page.click("[data-wk='0']");
    assert.match(await text(".wstep b"), /2026/);
    await page.reload();
    assert.ok(await page.locator(".mc").count());
    await page.click("[data-wl=days]");
  });
  it("shows the Idleon tab in its sections, and a daily tick", async () => {
    await tab("idleon");
    assert.ok((await page.locator("#list .gcat").count()) >= 3);
    await page.click("input[data-id=i1]");
    await until("the tick", async () => (await data()).ticks.i1);
    await tab("other");
    await tab("today");
  });
  it("edits an exam's name, details and sittings", async () => {
    await tab("university");
    await page.click(".excard[href='#exam/exam-la']");
    await page.click("#exPen");
    await page.fill("#ed-title", "Linear Algebra 1");
    await page.fill("#ed-format", "Two hours");
    await page.fill("#ed-material", "Nothing");
    await page.fill("#ed-coverage", "Weeks 1 to 9");
    for (const k of ["format", "material", "coverage"]) await page.click(`[data-restore=${k}]`);
    assert.strictEqual(await page.inputValue("#ed-material"), "One formula sheet");
    await page.fill("#ed-format", "Two hours");
    await page.click("[data-ea=addsit]");
    await save();
    assert.ok(await text("#ee-sits"));
    const last = page.locator(".esit").last();
    await last.locator("[data-s=moed]").selectOption("ג");
    await last.locator("[data-s=date]").fill("2027-04-01");
    await last.locator("[data-s=time]").fill("09:00");
    await last.locator("[data-s=room]").fill("Hall 1");
    await page.locator(".esit").nth(1).locator("[data-ea=rmsit]").click();
    await note(page);
    await save();
    await until("the exam", async () => ((await item("exam-la")).mine || {}).title === "Linear Algebra 1");
    const x = await item("exam-la");
    assert.deepStrictEqual(x.sittings.map((s) => s.moed), ["א", "ג"]);
    assert.deepStrictEqual([x.sittings[1].date, x.sittings[1].room], ["2027-04-01T09:00", "Hall 1"]);
    assert.deepStrictEqual(x.removedEvents, ["def"]);
    assert.strictEqual(await text("#exTitle"), "Linear Algebra 1");
    assert.match(await text("#exSub"), /09:00/);
    await page.click("[data-xpart=exAbout]");
    await until("both sittings", async () => (await page.locator("#exAbout .sit").count()) === 2 && (await page.isHidden("#exPrepare")));
    await page.click("[data-xpart=exPrepare]");
    await until("the first part", () => page.isVisible("#prepForm"));
  });
  it("ticks and scores past exams", async () => {
    await page.click("[data-xpart=exPast]");
    await page.click("input[data-pe=pe-1]");
    await page.locator("input[data-score=pe-1]").fill("90");
    await page.locator("input[data-score=pe-1]").blur();
    await until("the score", async () => String(((await data()).ticks["pe-1"] || {}).score) === "90");
    assert.match(await text("#exAvg"), /86/); // of 90, 88 and 81
    assert.ok(await page.isVisible("#exPast"), "a score took the page back to its first part");
    await page.click("[data-xpart=exPrepare]");
  });
  it("adds, keeps and removes a prep task", async () => {
    await page.fill("#prepTitle", "Solve one more");
    await page.fill("#prepDate", "2027-01-10");
    await page.click("#prepForm button");
    await until("the prep task", () => itemNamed("Solve one more"));
    const [id] = await itemNamed("Solve one more");
    await page.click(`[data-ask='rmp:${id}']`);
    await note(page);
    await page.click(`[data-cancel='rmp:${id}']`);
    await page.click(`[data-ask='rmp:${id}']`);
    await page.click(`[data-rmprep='${id}']`);
    await until("removed", async () => !(await item(id)));
    await page.click("#exampage .back");
    await until("the main page", () => page.isVisible("#list"));
  });
  it("adds an exam by hand, from a task being typed, and edits it in place", async () => {
    await page.click("#addTask");
    await page.fill("#ed-title", "Chemistry");
    await page.fill("#ed-date", "2027-02-01");
    await page.click("#ed-exam");
    assert.deepStrictEqual([await page.inputValue("#ed-title"), await page.inputValue(".esit [data-s=date]")], ["Chemistry", "2027-02-01"]);
    await page.click("#ed-exam");
    assert.strictEqual(await page.inputValue("#ed-date"), "2027-02-01");
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await page.click("#addExam");
    await save();
    assert.ok((await text("#ee-title")) && (await text("#ee-sits")));
    await page.fill("#ed-title", "Chemistry");
    await page.fill(".esit [data-s=date]", "2027-02-02");
    await page.fill(".esit [data-s=time]", "09:00");
    await page.fill("#ed-material", "A calculator");
    await save();
    await until("the exam", () => itemNamed("Chemistry"));
    const [id, x] = await itemNamed("Chemistry");
    assert.deepStrictEqual([x.type, x.tab, x.source, x.course, x.due, x.sittings[0].moed, x.info], ["exam", "university", "page", "Chemistry", "2027-02-02T09:00", "א", { material: "A calculator" }]);
    await page.click(`.excard[href='#exam/${id}']`);
    await until("its page", async () => (await text("#exTitle")) === "Chemistry");
    await page.click("#exPen");
    assert.strictEqual(await page.locator("#exampage [data-restore]").count(), 0);
    await page.fill("#ed-title", "Chemistry 1");
    await page.fill("#ed-material", "");
    assert.strictEqual(await page.locator("#exampage [data-restore]").count(), 0);
    await page.click(".esit [data-ea=rmsit]");
    await save();
    await until("the edit", async () => (await item(id)).title === "Chemistry 1");
    const y = await item(id);
    assert.deepStrictEqual([y.mine, y.info, y.due, y.sittings, y.course], [undefined, undefined, undefined, [], "Chemistry"]);
    assert.strictEqual(await text("#exTitle"), "Chemistry 1");
    await page.click("#exPen");
    await page.click("[data-ea=remove]");
    await until("removed", async () => !(await item(id)));
    await until("the main page", () => page.isVisible("#list"));
  });
  it("answers what the Claude skills found, from Today and in Settings", async () => {
    await at("");
    await tab("today");
    await until("the line on Today", () => page.isVisible("#skLine"));
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-skills-today.png") });
    await page.click("#skLook");
    await until("its part of Settings", () => page.isVisible("#skWait"));
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-skills.png") });
    await note(page);
    assert.strictEqual(await page.locator("#skWait [data-sugyes]").count(), 2, "a changed date is answered in a chat");
    const offer = (await data()).awaiting.q1;
    await page.click("[data-sugyes=q1]");
    await until("the task", async () => (await item("q1")) && !(await data()).awaiting.q1);
    assert.deepStrictEqual([(await item("q1")).source, (await item("q1")).status, (await item("q1")).tab], ["moodle", "active", "university"]);
    await undo();
    await until("offered again", async () => !(await item("q1")) && (await data()).awaiting.q1);
    assert.deepStrictEqual((await data()).awaiting.q1, offer);
    await page.click("[data-sugyes=q1]");
    await until("the task again", () => item("q1"));
    await page.click("[data-sugno=q3]");
    await until("turned down", async () => ((await data()).skipped.q3 || {}).reason === "turned down in the app" && !(await data()).awaiting.q3);
    await page.click("[data-again=s1]");
    await until("not skipped", async () => !(await data()).skipped.s1);
    await undo();
    await until("skipped", async () => (await data()).skipped.s1);
    await page.click("[data-again=s1]");
    await until("not skipped again", async () => !(await data()).skipped.s1);
    await page.click("#skPastName");
    await until("the past ones", () => page.isVisible("#skPast .li"));
    await at("");
    await tab("university");
    assert.ok(!(await page.isVisible("#skLine")), "only on Today");
    await page.click("[data-ed=a3]");
    assert.match(await page.getAttribute("#ed-calbox a.act", "href"), /^https:\/\/calendar\.google\.com\/calendar\/$/, "no calendar is known, so no guess at the event");
    await note(page);
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    // What the steps after this one start from.
    await page.click("[data-ed=q1]");
    await page.click("[data-ea=remove]");
    await until("no quiz", async () => !(await item("q1")));
    await page.click("[data-ed=a5]");
    await page.click("[data-ea=remove]");
    await until("removed", async () => ((await data()).skipped.a5 || {}).reason === "removed from page");
    await page.evaluate(() => { const d = JSON.parse(localStorage["task-center.data"]); d.ticks = {}; localStorage["task-center.data"] = JSON.stringify(d); });
    await page.reload();
    await until("rows", () => page.locator("#list .row").count());
  });
  it("turns a task into an exam and back, for a Moodle task and one of the person's own", async () => {
    await at("");
    await tab("university");
    const was = await item("a3");
    await page.click("[data-ed=a3]");
    await page.click("#ed-exam");
    await until("an exam", async () => ((await item("a3")).mine || {}).type === "exam" && (await page.isChecked("#ed-exam")));
    const x = await item("a3");
    assert.deepStrictEqual([x.type, x.due, x.mine.sittings[0].date], [was.type, was.due, (was.mine || {}).due || was.due]);
    assert.ok(await page.locator(".excard[href='#exam/a3']").count());
    await page.fill(".esit [data-s=room]", "Hall 2");
    await page.click("#ed-exam");
    await until("a task again", async () => !(await item("a3")).mine.type && !(await page.isChecked("#ed-exam")));
    assert.strictEqual((await item("a3")).mine.sittings[0].room, "Hall 2");
    assert.strictEqual((await item("a3")).due, was.due);
    await page.click("[data-ea=cancel]");
    await until("the form gone", async () => !(await page.locator(".edf").count()));
    await page.click("#addTask");
    await page.fill("#ed-title", "Essay on Rome");
    await page.fill("#ed-date", "2027-01-20");
    await save();
    await until("the essay", () => itemNamed("Essay on Rome"));
    const [id, essay] = await itemNamed("Essay on Rome");
    await page.click(`[data-ed=${id}]`);
    await page.click("#ed-exam");
    await until("an exam", async () => (await item(id)).type === "exam");
    assert.strictEqual((await item(id)).course, "Essay on Rome");
    await page.click("#undoBtn");
    await until("undone", async () => (await item(id)).type === "task");
    assert.deepStrictEqual(await item(id), essay);
  });
  it("adds, sets up and removes boards", async () => {
    const boards = async () => ((await data()).meta.prefs || {}).tabs || {};
    const named = async (n) => Object.entries(await boards()).find(([, b]) => b.name === n);
    const wait = (what, ok) => until(what, ok);
    await page.click(".addb");
    await page.click("#boardBox [type=submit]");
    assert.ok(await text("#bd-err"));
    await page.click("[data-bd=close]");
    await page.click(".addb");
    await page.fill("#bd-name", "Evening class");
    await page.click("#boardBox [data-ic=music]");
    await page.click("#bd-courses");
    await page.click("#boardBox [type=submit]");
    await wait("the board", () => named("Evening class"));
    const [key, made] = await named("Evening class");
    assert.deepStrictEqual([made.icon, made.courses, made.made], ["music", true, true]);
    await wait("it opens", () => page.locator(`.tab[data-tab=${key}][aria-selected=true]`).count());
    // An exam can go to either courses board, and a task added here starts here.
    await page.click("#addExam");
    assert.strictEqual(await page.inputValue("#ed-place"), key);
    await page.fill("#ed-title", "Grade 5 piano");
    await page.fill(".esit [data-s=date]", "2027-03-01");
    await save();
    await wait("the exam", () => itemNamed("Grade 5 piano"));
    await wait("the form gone", async () => !(await page.locator(".edf").count()));
    await page.click("#addTask");
    await page.fill("#ed-title", "Practise scales");
    await page.fill("#ed-date", "2026-12-29");
    await save();
    await wait("the task", () => itemNamed("Practise scales"));
    const [tid, t] = await itemNamed("Practise scales");
    assert.strictEqual(t.tab, key);
    await tab("today");
    assert.ok(await page.locator(`#list [data-id=${tid}]`).count());
    // Left out of Today and Week.
    await tab(key);
    await page.click("#boardSet");
    await page.click("#bd-in");
    await page.click("#boardBox [type=submit]");
    await wait("saved", async () => (await named("Evening class"))[1].away);
    await tab("today");
    assert.strictEqual(await page.locator(`#list [data-id=${tid}]`).count(), 0);
    // Removing it moves its tasks or deletes them, and either can be undone.
    const before = await data();
    const remove = async () => { await tab(key); await page.click("#boardSet"); await page.click("[data-bd=ask]"); };
    const undo = async () => { await page.click("#undoBtn"); await wait("undone", async () => JSON.stringify((await data()).items[tid]) === JSON.stringify(before.items[tid]) && !!(await named("Evening class"))); };
    await remove();
    await page.click("[data-bd=back]");
    await page.click("[data-bd=ask]");
    await page.selectOption("#bd-to", "other");
    await page.click("[data-bd=move]");
    await wait("moved", async () => (await item(tid)).tab === "other" && !(await named("Evening class")));
    await undo();
    await remove();
    await page.click("[data-bd=drop]");
    await wait("deleted", async () => !(await item(tid)) && (await data()).skipped[tid]);
    await undo();
    assert.deepStrictEqual((await data()).items, before.items);
    assert.deepStrictEqual((await data()).skipped, before.skipped);
  });
  // The guide is on step n of `of`, with its lit part on the screen and clear of the guide's box.
  const lit = async (p, n, of) => {
    await until(`step ${n} of ${of}`, () => p.evaluate(([a, b]) => {
      const g = document.querySelector(".guide small"), ring = document.querySelector(".gring");
      return !!ring && ring.offsetWidth > 12 && (b === 1 ? !g && !!document.querySelector(".gbox p") : !!g && (g.textContent.match(/\d+/g) || []).join() === a + "," + b);
    }, [n, of]));
    await p.waitForTimeout(80);
    const at = await p.evaluate(() => { const box = document.querySelector(".gbox").getBoundingClientRect(), ring = document.querySelector(".gring").getBoundingClientRect(); return { box: [box.left, box.top, innerWidth - box.right, innerHeight - box.bottom], ring: [ring.top, innerHeight - ring.bottom], over: ring.height < innerHeight / 2 && box.top < ring.bottom && box.bottom > ring.top }; });
    assert.ok(at.box.every((x) => x >= -1) && at.ring[1] < viewport.height && at.ring[0] < viewport.height && !at.over, `step ${n}: ${JSON.stringify(at)}`);
  };
  it("shows one page for all boards, opens a board from its tile, and renames and hides from Settings", async () => {
    await page.click(".addb");
    await page.fill("#bd-name", "Health");
    await page.click("#boardBox [type=submit]");
    await until("the board", async () => (await page.locator("#tabs .tab").count()) === 7);
    await page.click(".addb");
    await page.fill("#bd-name", "Garden");
    await page.click("#boardBox [type=submit]");
    await until("the hint", () => page.isVisible("#hintBar #hintGo"));
    await page.click("#hintGo");
    await lit(page, 1, 2);
    await page.click("[data-feature=boardpage]");
    await lit(page, 2, 2);
    await page.click("#guideNext");
    await until("the guide's end", async () => !(await page.locator(".guide").count()));
    await until("the tiles", async () => (await page.locator(".btiles:not(#xTiles) .btile").count()) === 7);
    assert.strictEqual(await page.locator("#tabs button").count(), 3);
    await page.click(".btile[data-tab=other]");
    await until("the board", () => page.isVisible("#boardSet"));
    await page.click(".toboards");
    await at("#settings/features");
    await page.click("[data-base=boardpage]");
    await at("#settings/boards");
    await page.click("#boardList [data-board=other]");
    await page.fill("#bd-name", "Home");
    await page.click("#boardBox [type=submit]");
    await until("closed", async () => !(await page.isVisible("#boardBox")));
    await page.click("#boardList [data-board=idleon]");
    await page.click("#bd-show");
    assert.ok(!(await page.isVisible("#bd-lost")));
    await page.click("#bd-in");
    assert.ok(await page.isVisible("#bd-lost"), "says that nothing shows its tasks");
    await page.click("#bd-in");
    await page.click("#boardBox [type=submit]");
    await until("the bar", async () => !(await page.locator("#tabs [data-tab=idleon]").count()) && /Home/.test(await page.locator("#tabs").textContent()));
    await page.click("#boardList [data-board=idleon]");
    await page.click("#bd-show");
    await page.click("#boardBox [type=submit]");
    await until("back", async () => page.locator("#tabs [data-tab=idleon]").count());
    await at("#settings/look");
    // Themes: one for a light device and one for a dark one, or one for always.
    const looks = () => page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      bar: document.querySelector('meta[name="theme-color"]').content,
      head: getComputedStyle(document.documentElement).getPropertyValue("--head").trim(),
      on: [...document.querySelectorAll("#themes [aria-pressed=true]")].map((b) => b.dataset.th).join(),
    }));
    const other = scheme === "dark" ? "light" : "dark", names = await page.evaluate(() => window.TaskCenter.theme.THEMES);
    for (const n of names[other]) await page.click(`#themes [data-th=${n}]`);
    assert.strictEqual((await looks()).theme, scheme, "the other half's themes don't show yet");
    for (const n of names[scheme]) {
      await page.click(`#themes [data-th=${n}]`);
      const l = await looks();
      assert.deepStrictEqual([l.theme, l.bar], [n, l.head]);
    }
    const mine = names[scheme].at(-1), theirs = names[other].at(-1);
    assert.strictEqual((await looks()).on, scheme === "dark" ? `${theirs},${mine}` : `${mine},${theirs}`);
    await page.emulateMedia({ colorScheme: other });
    await until("the other theme", async () => (await looks()).theme === theirs);
    await page.click("#themeAuto");
    await page.emulateMedia({ colorScheme: scheme });
    assert.deepStrictEqual([(await looks()).theme, (await looks()).on], [theirs, theirs], "one theme for always");
    await page.click(`#themes [data-th=${mine}]`);
    assert.deepStrictEqual([(await looks()).theme, (await looks()).on], [mine, mine]);
    await page.click("#themeAuto");
    await page.click(`#themes [data-th=${other}]`);
    await page.click(`#themes [data-th=${scheme}]`);
    assert.strictEqual((await looks()).theme, scheme);
  });
  // A few at a time: opening them all at once, a slow machine doesn't load the last in time.
  const inTurns = async (list, each) => {
    const left = [...list];
    await Promise.all([1, 2, 3].map(async () => { while (left.length) await each(left.shift()); }));
  };
  const T = (title, more) => ({ tab: "other", type: "task", source: "page", title, ...more });
  const many = (n, f) => Object.fromEntries(Array.from({ length: n }, (_, k) => ["t" + k, f(k)]));
  const hinted = async (items, prefs = {}, tabNow = "other") => {
    const p = await device(viewport, `window.TaskSample = ${JSON.stringify({ items, ticks: {}, meta: { prefs }, awaiting: {}, skipped: {}, past: {}, exams: {} })}; localStorage.setItem("task-center-tab", ${JSON.stringify(tabNow)})`, browser, false);
    await p.goto(base);
    await until("the app", () => p.locator("#tabs .tab").first().isVisible());
    return p;
  };
  const tip = (p, id) => until("the hint " + id, () => p.evaluate((x) => { const n = document.querySelector(".tip"); return !!n && n.dataset.hint === x && n.checkVisibility(); }, id));
  const quiet = async (p, why) => { await p.waitForTimeout(150); assert.strictEqual(await p.locator(".tip").count(), 0, why); };
  const addForm = async (p, title, date) => { await p.click("#addTask"); if (title) await p.fill("#ed-title", title); if (date) await p.fill("#ed-date", date); };
  const one = { a: T("Read a book") };
  const exam = { x1: { tab: "university", type: "exam", source: "page", title: "Biology", course: "Biology", sittings: [{ moed: "א", date: "2027-01-10" }] } };
  // Each hint in an app of its own, with the least that brings it up: what's stored, its settings, how to get there, what to do
  // at each step of its guide ("next" is the guide's own button), what that leaves, and the board to start on.
  const items = async (p) => Object.values((await data(p)).items);
  const keep = (p) => p.click(".edf [type=submit]"), next = "next";
  const CASES = [
    ["boards", { ...one }, { tabs: Object.fromEntries(["b1", "b2", "b3", "b4"].map((k, n) => [k, { made: true, name: "Board " + k, icon: "work", n: 4 + n }])) }, null, [(p) => p.click("[data-feature=boardpage]"), next], (p) => p.locator(".btiles:not(#xTiles) .btile").count()],
    ["exam", { ...one }, {}, async (p) => { await addForm(p, lang === "he" ? "המבחן בפיזיקה" : "Physics midterm"); }, [(p) => p.click("#ed-exl"), next], (p) => p.locator(".esit").count(), "university"],
    ["repeat", { a: T("Water the plants", { due: "2026-12-29" }) }, {}, (p) => addForm(p, "water the plants ", "2027-01-05"), [(p) => p.selectOption("#ed-repeat", "weekly"), keep], async (p) => (await items(p)).some((i) => i.repeat === "weekly")],
    ["templates", { a: T("Buy milk"), b: T("buy milk") }, {}, (p) => addForm(p, "Buy milk"), [next, keep], async (p) => Object.values((await data(p)).meta.prefs.templates || {}).some((x) => x.task.title === "Buy milk")],
    ["subtasks", { ...one }, {}, async (p) => { await addForm(p, "Move flat"); await p.fill("#ed-note", "- Boxes\n\n2. להזמין הובלה\nKeys"); }, [next, keep], async (p) => (await items(p)).some((i) => JSON.stringify(Object.values(i.subtasks || {}).map((x) => x.title)) === JSON.stringify(["Boxes", "להזמין הובלה", "Keys"]))],
    ["date", many(3, (k) => T("Dated " + k, { due: "2027-01-0" + (k + 1) })), {}, (p) => addForm(p), null],
    ["prep", exam, {}, (p) => at("#exam/x1", p), [async (p) => { assert.ok(await p.isDisabled("#guideNext")); await p.fill("#prepTitle", "Read chapter 1"); await p.click("#guideNext"); }, next, (p) => p.click("#prepForm [type=submit]")], async (p) => (await items(p)).some((i) => i.title === "Read chapter 1")],
    ["backup", many(10, (k) => T("Task " + k)), {}, null, [next, next], (p) => p.isVisible("#settings")],
    ["week", many(4, (k) => T("Busy " + k, { due: "2026-12-31" })), {}, null, [next], (p) => p.locator(".strip").count()],
    ["sort", many(16, (k) => T("Task " + k)), {}, async (p) => { await p.evaluate(() => localStorage.setItem("task-center.hints", JSON.stringify({ known: { backup: 1 } }))); await p.reload(); }, [(p) => p.selectOption("#sortA", "prio")], async (p) => (await p.inputValue("#sortA")) === "prio"],
    ["quiet", { a: T("Old one", { added: "2026-10-01", due: "2026-10-02" }), b: { tab: "university", type: "task", source: "page", title: "Now" } }, {}, async (p) => { await p.click("input[data-id=a]"); await p.click(".tab[data-tab=university]"); await p.click(".tab[data-tab=other]"); }, [(p) => p.click("#bd-show"), (p) => p.click("#boardBox [type=submit]")], async (p) => ((await data(p)).meta.prefs.tabs || {}).other?.hidden],
  ];
  const walk = async (p, id, steps) => {
    for (const [k, step] of steps.entries()) {
      await lit(p, k + 1, steps.length);
      if (process.env.PICTURES) await p.screenshot({ path: path.join(process.env.PICTURES, `${name}-guide-${id}-${k + 1}.png`) });
      if (step === next) await p.click("#guideNext");
      else await step(p);
    }
    await until("the guide's end", async () => !(await p.locator(".guide").count()));
  };
  it("shows each hint where it's about, and Proceed guides through it", async () => {
    await inTurns(CASES, async ([id, its, prefs, act, steps, done, tabNow]) => {
      const p = await hinted(its, prefs, tabNow);
      if (act) { if (id !== "sort") await quiet(p, id + " came too early"); await act(p); }
      await tip(p, id);
      await note(p);
      if (process.env.PICTURES) await p.screenshot({ path: path.join(process.env.PICTURES, `${name}-hint-${id}.png`) });
      if (steps) await p.click("#hintGo");
      else await p.click("#hintClose");
      await until(id + " ended", async () => (((await data(p)).meta.prefs.hints || {}).closed || {})[id] === "2026-12-29");
      if (steps) {
        await walk(p, id, steps);
        await until("what " + id + " offers", () => done(p));
      }
      await until(id + " gone", async () => !(await p.locator(`.tip[data-hint=${id}]`).count()));
      await p.context().close();
    });
  });
  it("lists what can be improved, removes, undoes and resets, and Proceed there opens the task it's about", async () => {
    const p = await hinted({ ...many(12, (k) => T("Task " + k)), m: T("Move flat", { note: "Boxes\nVan\nKeys" }), w1: T("Water the plants", { due: "2026-12-29" }), w2: T("Water the plants", { due: "2027-01-05" }), p1: { tab: "university", type: "task", source: "page", title: "Physics exam", due: "2027-01-20" } });
    const rows = () => p.evaluate(() => [...document.querySelectorAll("#hintList [data-hintrm]")].map((b) => b.dataset.hintrm).join());
    await tip(p, "backup");
    await p.click("#hintClose");
    await at("#hints", p);
    await until("the list", async () => (await rows()) === "exam,repeat,subtasks,date,backup");
    await note(p);
    const cells = await p.locator("#hintList tr").evaluateAll((a) => a.map((r) => [r.cells.length, r.cells[1].checkVisibility(), r.cells[1].textContent].join()));
    assert.ok(cells.every((c) => new RegExp("^4," + (viewport.width > 700) + ",.").test(c)), cells.join(" / "));
    if (process.env.PICTURES) await p.locator("#hintTable").screenshot({ path: path.join(process.env.PICTURES, name + "-hint-list.png") });
    await p.click("[data-hintrm=repeat]");
    await until("removed", async () => (await rows()) === "exam,subtasks,date,backup");
    await p.click("#toast button");
    await until("back", async () => (await rows()) === "exam,repeat,subtasks,date,backup");
    await p.click("[data-hintrm=repeat]");
    await until("removed again", async () => (await rows()) === "exam,subtasks,date,backup");
    await p.reload();
    await until("still removed", async () => (await rows()) === "exam,subtasks,date,backup");
    await p.click("#hintsBack");
    await until("reset", async () => (await rows()) === "exam,repeat,subtasks,date,backup");
    await p.click("[data-hintgo=subtasks]");
    await walk(p, "list", [next, keep]);
    await until("the subtasks", async () => Object.keys((await data(p)).items.m.subtasks || {}).length === 3);
    await at("#hints", p);
    await until("off the list", async () => (await rows()) === "exam,repeat,date,backup");
    await p.click("[data-hintgo=exam]");
    await lit(p, 1, 2);
    await p.click("#ed-exl");
    await lit(p, 2, 2);
    await p.click("#guideStop");
    await until("stopped", async () => !(await p.locator(".guide").count()));
    assert.ok(await p.locator(".edf").count(), "stopping leaves the form as it is");
    await at("#hints", p);
    await p.click("[data-hintgo=backup]");
    await until("the form is kept", async () => (await p.locator(".edf").count()) && !(await p.locator(".guide").count()));
    await p.click(".edf [data-ea=cancel]");
    await at("#hints", p);
    await p.click("[data-hintgo=backup]");
    await lit(p, 1, 2);
    await p.click("#guideNext");
    await lit(p, 2, 2);
    await p.click("#guideBack");
    await lit(p, 1, 2);
    await p.keyboard.press("Escape");
    await until("Escape stops it", async () => !(await p.locator(".guide").count()));
    await p.context().close();
  });
  it("takes the person from the list to where each change is made", async () => {
    const all = { ...many(16, (k) => T("Task " + k, k < 4 ? { due: "2026-12-31" } : {})), g1: T("Tagged", { tags: ["Red", "Green", "Blue"] }), m1: T("Buy milk"), m2: T("Buy milk"), m3: T("Buy milk"), w1: T("Water the plants", { due: "2026-12-29" }), w2: T("Water the plants", { due: "2027-01-05" }), old: { tab: "b1", type: "task", source: "page", title: "Old one", added: "2026-10-01" }, ...exam };
    const tabs = Object.fromEntries(["b1", "b2", "b3", "b4"].map((k, n) => [k, { made: true, name: "Board " + k, icon: "work", n: 4 + n }]));
    const PLACES = { boards: "[data-feature=boardpage]", repeat: "#ed-repeat", templates: ".edf [data-ic]", prep: "#prepTitle", backup: "#setup", week: ".strip", sort: "#sortA", quiet: "#bd-show", tags: "[data-feature=tagtype]" };
    await inTurns(Object.entries(PLACES), async ([id, sel]) => {
      const p = await device(viewport, `window.TaskSample = ${JSON.stringify({ items: all, ticks: { old: { done: "2026-10-02" } }, meta: { prefs: { tabs } }, awaiting: {}, skipped: {}, past: {}, exams: {} })}`, browser, false);
      await p.goto(base + "#hints");
      await p.click(`[data-hintgo=${id}]`);
      await until("the guide for " + id, () => p.evaluate((x) => {
        const el = document.querySelector(x), box = document.querySelector(".gbox p"), r = document.querySelector(".gring") && document.querySelector(".gring").getBoundingClientRect();
        if (!el || !box || !el.checkVisibility()) return false;
        const e = el.getBoundingClientRect();
        return e.top >= r.top - 1 && e.left >= r.left - 1 && e.right <= r.right + 1 && e.top < innerHeight;
      }, sel));
      if (process.env.PICTURES) await p.screenshot({ path: path.join(process.env.PICTURES, `${name}-to-${id}.png`) });
      await p.click("#guideStop");
      await p.context().close();
    });
  });
  it("explains hints from the question mark, keeps what was typed, and turns them into bulbs, off and back", async () => {
    const p = await hinted({ ...one }), hints = async () => (await data(p)).meta.prefs.hints || {};
    const typed = async () => { await tip(p, "subtasks"); };
    await addForm(p, "Move flat");
    await p.fill("#ed-note", "Boxes\nVan\nKeys");
    await typed();
    await p.click("#hintHelp");
    await until("the card", () => p.evaluate(() => { const r = document.getElementById("hintName").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }));
    await note(p);
    assert.ok(await p.isChecked("#hintsOn"));
    await p.selectOption("#hintLook", "bulb");
    await until("the look", async () => (await hints()).look === "bulb");
    await at("", p);
    assert.strictEqual(await p.inputValue("#ed-title"), "Move flat");
    await typed();
    assert.strictEqual(await p.locator("#hintClose").count(), 0, "a bulb says nothing until it's pressed");
    await p.click("#hintBulb");
    await note(p);
    await p.keyboard.press("Escape");
    assert.strictEqual(await p.locator("#hintClose").count(), 0);
    assert.ok(await p.locator(".edf").count(), "Escape closed the form too");
    await p.click("#hintBulb");
    await p.click("#ed-title");
    assert.strictEqual(await p.locator("#hintClose").count(), 0, "a press beside it closes the bubble");
    await p.click("#hintBulb");
    await p.click("#hintClose");
    await until("ended", async () => ((await hints()).closed || {}).subtasks);
    await p.fill("#ed-note", "Boxes\nVan\nKeys\nLamp");
    await quiet(p, "a closed hint came back");
    await at("#hints", p);
    await p.click("#hintsBack");
    await until("cleared", async () => !Object.keys((await hints()).closed).length);
    await p.click("#hintsOn");
    await until("off", async () => (await hints()).off);
    assert.ok(await p.isDisabled("#hintLook"));
    await at("", p);
    await quiet(p, "a hint showed with hints off");
    await at("#hints", p);
    await p.click("#hintsOn");
    await until("on", async () => !(await hints()).off);
    await at("", p);
    await typed();
    await p.context().close();
  });
  it("shows one new hint a day, and stops one that's ignored for three days", async () => {
    const p = await hinted(many(16, (k) => T("Task " + k, k < 4 ? { due: "2027-01-2" + k } : {})));
    const visit = async (day) => { await p.clock.setSystemTime(new Date(day + "T07:10:00Z")); await p.reload(); await until("the app", () => p.locator("#tabs .tab").first().isVisible()); };
    await tip(p, "backup");
    await p.click("#hintClose");
    await until("gone", async () => !(await p.locator(".tip").count()));
    await visit("2026-12-29");
    await quiet(p, "a second new one the same day");
    for (const d of ["2026-12-30", "2026-12-31", "2027-01-01"]) { await visit(d); await tip(p, "sort"); }
    await visit("2027-01-02");
    await quiet(p, "it showed on a fourth day");
    await p.context().close();
  });
  it("tags a task by tapping, by typing, and filters by a tag", async () => {
    await at("");
    await tab("other");
    await page.click("#addTask");
    await page.fill("#ed-title", "Renew the passport");
    await page.click(".edf [data-tg=errand]");
    for (const [t, press] of [["Quick", (f) => f.press("Enter")], ["At home", () => page.click("[data-tgadd]")]]) {
      if (!(await page.locator("#tg-text").count())) await page.click("[data-tgnew]");
      await page.fill("#tg-text", t);
      await press(page.locator("#tg-text"));
    }
    // One that's already there is that one, and not a second.
    await page.fill("#tg-text", "quick");
    await page.press("#tg-text", "Enter");
    const bill = (await page.textContent(".edf [data-tg=bill]")).slice(0, 2);
    // With more than five, the setting to type instead is one tap away, and the form waits.
    await tip(page, "tags");
    await page.click("#hintGo");
    await walk(page, "tags", [() => page.click("[data-feature=tagtype]"), next]);
    assert.strictEqual(await page.inputValue("#ed-title"), "Renew the passport");
    await page.click(".edf [data-tg='At home']");
    await page.fill("#tg-text", bill);
    await page.click("#tg-sugg [data-tg=bill]");
    await save();
    await until("the task", () => itemNamed("Renew the passport"));
    const [id, t] = await itemNamed("Renew the passport");
    assert.deepStrictEqual([t.type, t.tags], ["errand", ["Quick", "bill"]]);
    assert.strictEqual(await page.locator(`.row:has([data-id=${id}]) .tagr span`).count(), 3);
    if (!(await page.isVisible("#types .chip"))) await page.click("#filt");
    await page.click("#types .chip[data-v=Quick]");
    assert.strictEqual(await page.locator("#list .row").count(), 1);
    await page.click("#types .chip[data-v=all]");
    await at("#settings/features");
    await page.click("[data-base=tagtype]");
  });
  it("changes a board's tags and categories, and shares the names in sync or copied", async () => {
    await at("");
    const [health] = Object.entries((await data()).meta.prefs.tabs).find(([, b]) => b.name === "Health");
    const names = async (k) => { await tab(k); await page.click("#boardSet"); await page.click(".names summary"); };
    const add = async (w, n) => { await page.click(`[data-bd=namenew][data-w=${w}]`); await page.fill("#bn-text", n); await page.press("#bn-text", "Enter"); };
    const links = () => page.locator("[data-bd=namelink]").evaluateAll((o) => o.map((x) => x.dataset.w));
    const keep = async () => { await page.click("#boardBox [type=submit]"); await until("closed", async () => !(await page.isVisible("#boardBox"))); };
    const offers = async (k) => {
      await tab(k);
      await page.click("#addTask");
      const got = await page.locator(".edf [data-tg]").evaluateAll((o) => o.map((x) => x.dataset.tg)), cats = await page.locator("#ed-courses option").evaluateAll((o) => o.map((x) => x.value));
      await page.click("[data-ea=cancel]");
      await until("the form gone", async () => !(await page.locator(".edf").count()));
      return [...got, ...cats];
    };
    await names(health);
    await add("tags", "Medicine");
    await page.fill("#bn-text", "Checkup");
    await page.click("[data-bd=nameadd]");
    await add("cats", "Dentist visits");
    await page.click("[data-bd=nameoff][data-n=reading]");
    await keep();
    let got = await offers(health);
    assert.ok(["Medicine", "Checkup", "Dentist visits"].every((n) => got.includes(n)) && !got.includes("reading"), String(got));
    // In sync: each board has the other's, and a later change shows on both.
    await names(health);
    await page.selectOption("#bn-with", "other");
    await keep();
    got = await offers("other");
    assert.ok(got.includes("Medicine") && got.includes("Dentist visits"), String(got));
    await names("other");
    assert.deepStrictEqual(await links(), [health]);
    await add("tags", "Urgent");
    await keep();
    assert.ok((await offers(health)).includes("Urgent"));
    // Apart again: both keep the names, and the next change stays on its own board.
    await names(health);
    await page.click("[data-bd=namelink][data-w=other]");
    await page.click("[data-bd=namerm]");
    await page.click("[data-bd=nameoff][data-n=Urgent]");
    await add("tags", "Only here");
    await keep();
    got = await offers("other");
    assert.ok((await offers(health)).includes("Quick") && got.includes("Urgent") && !got.includes("Only here"));
    // Copied: the names come once.
    await names("idleon");
    await page.selectOption("#bn-with", health);
    await page.click("#bn-copy");
    await page.click("#bn-sync");
    await page.click("#bn-copy");
    await keep();
    assert.ok((await offers("idleon")).includes("Only here"));
    await names("idleon");
    assert.deepStrictEqual(await links(), [health]);
    assert.match(await text(".lkb small"), /29/);
    await add("tags", "Just Idleon");
    await keep();
    assert.ok(!(await offers(health)).includes("Just Idleon"));
    await names(health);
    await add("tags", "Later");
    await keep();
    assert.ok(!(await offers("idleon")).includes("Later"));
    await names("idleon");
    await page.click("[data-bd=namelink]");
    await note(page);
    await page.click("[data-bd=nameagain]");
    await keep();
    assert.ok((await offers("idleon")).includes("Later"));
    // A second board on the list. Three in sync share one list, and taking one out leaves the other two together.
    await names("idleon");
    await page.click("[data-bd=namelink]");
    await page.click("#bn-sync");
    await page.selectOption("#bn-with", "other");
    await note(page);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-share.png") });
    await keep();
    assert.ok((await offers("other")).includes("Just Idleon") && (await offers(health)).includes("Urgent"));
    await names("other");
    assert.deepStrictEqual((await links()).sort(), [health, "idleon"].sort());
    await page.click(`[data-bd=namelink][data-w=${health}]`);
    await page.click("[data-bd=namerm]");
    await keep();
    await names("idleon");
    assert.deepStrictEqual(await links(), ["other"]);
    await add("tags", "For two");
    await keep();
    assert.ok((await offers("other")).includes("For two") && !(await offers(health)).includes("For two"));
  });
  it("keeps the skills' parts away from someone without them", async () => {
    await at("#settings");
    assert.ok(await page.isVisible("#setMenu [data-to=claude]"));
    await at("");
    await until("Settings closed", async () => !(await page.isVisible("#settings")));
    const plain = await device(viewport, `window.TaskSample = { items: { x1: { tab: "university", type: "exam", source: "page", title: "Biology", course: "Biology", sittings: [{ moed: "א", date: "2027-02-03" }] }, t1: { tab: "other", type: "task", source: "page", title: "Buy paper", due: "2026-12-29" } }, ticks: {}, meta: {}, awaiting: {}, skipped: {}, past: {}, exams: {} };`, browser, false);
    await plain.goto(base);
    await until("the task", () => plain.locator("#list .row").count());
    assert.ok(!(await plain.isVisible("#skLine")) && !(await plain.locator("#list .src").count()));
    if (process.env.PICTURES) await plain.screenshot({ path: path.join(process.env.PICTURES, name + "-plain.png") });
    await at("#exam/x1", plain);
    await until("the exam", async () => (await text("#exTitle", plain)) === "Biology");
    assert.ok((await plain.isHidden("[data-xpart=exPast]")) && !(await plain.locator("#exStudy .xsec").count()), "what only the skills fill in shows without them");
    if (process.env.PICTURES) await plain.screenshot({ path: path.join(process.env.PICTURES, name + "-plain-exam.png") });
    await at("#settings/features", plain);
    assert.ok(!(await plain.isChecked("[data-feature=tracker]")) && !(await plain.locator("#setMenu [data-to=claude]:not([hidden])").count()));
    assert.ok((await plain.isHidden("[data-feature=tracker]")) && (await plain.isHidden("[data-feature=idleon]")), "listed only for someone who uses them");
    await plain.fill("#featFind", await plain.locator("label:has([data-feature=tracker]) b").textContent());
    await plain.click("[data-feature=tracker]");
    await at("#settings", plain);
    await until("Claude skills in Settings", () => plain.isVisible("#setMenu [data-to=claude]"));
    await plain.context().close();
  });
  it("goes around Settings: its parts, its search and its ways out", async () => {
    const wide = viewport.width >= 700, open = (id) => page.isVisible(`#settings [data-part=${id}]`);
    const state = (id) => page.locator(`#setMenu [data-to=${id}] ${wide ? ".setstate" : ".setnote"}`).textContent();
    await at("");
    await page.click("#setOpen");
    await until("Settings", () => page.isVisible("#setMenu"));
    await note(page);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-settings.png") });
    assert.strictEqual(await page.isVisible("#list"), wide, "the app stays in view only behind the window");
    assert.strictEqual(await page.evaluate(() => document.getElementById("hdr").inert), wide);
    assert.strictEqual(await open("look"), wide);
    // Every part opens from the menu, alone.
    const parts = await page.locator("#setMenu a").evaluateAll((all) => all.map((a) => a.dataset.to));
    assert.deepStrictEqual([parts.length, ...parts.slice(-2)], [10, "about", "help"]);
    for (const id of parts) {
      await page.click(`#setMenu [data-to=${id}]`);
      await until(id, () => open(id));
      assert.strictEqual(await page.locator(".setp:visible").count(), 1);
      assert.strictEqual(await page.locator("#setMenu [aria-current]").count(), 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById("setPane").scrollWidth <= document.getElementById("setPane").clientWidth), id + " is too wide");
      await note(page);
      if (wide) continue;
      await page.click(`[data-part=${id}] .back`);
      await until("the menu", () => page.isVisible("#setMenu"));
      assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.to), id, "Back lost the place");
    }
    await at("#settings/about");
    await page.click(".setp[data-part=about] .setrows:last-child .setrow");
    await until("your privacy, from About's last row", () => open("privacy"));
    // A page inside a part has an arrow to it, at the start of its top edge. The browser's Back is the same step.
    const lists = { about: ["tests", "news", "credits", "privacy"], help: ["report"], sync: ["history"] };
    for (const [up, inside] of Object.entries(lists)) {
      await at("#settings/" + up);
      await until(up, () => open(up));
      for (const id of inside) {
        const row = page.locator(`[data-part=${up}] a[href$="${id}"]`), arrow = page.locator(`[data-part=${id}] .back`);
        if (!(await row.isVisible())) continue; // earlier versions, before sync is on
        for (const way of ["arrow", "browser"]) {
          await row.scrollIntoViewIfNeeded();
          const steps = await page.evaluate(() => history.length);
          await row.click();
          await until(id, () => open(id));
          await arrow.waitFor();
          await until("the arrow in its corner", () => arrow.evaluate((a) => {
            const pane = document.getElementById("setPane").getBoundingClientRect(), box = a.getBoundingClientRect(), rtl = document.dir === "rtl";
            return box.top - Math.max(0, pane.top) < 60 && (rtl ? pane.right - box.right : box.left - pane.left) < 40;
          }));
          if (way === "arrow") await arrow.click();
          else await page.goBack();
          await until(up + " again", () => open(up));
          assert.strictEqual(await page.evaluate(() => document.activeElement.getAttribute("href")), await row.getAttribute("href"), "lost the place");
          assert.ok((await page.evaluate(() => history.length)) <= steps + 1, "the arrow left a step behind");
        }
      }
    }
    // Opened from outside Settings, the arrow still leads to About, and Back then leaves.
    await at("");
    await at("#settings/news");
    await page.click("[data-part=news] .back");
    await until("About, above the changelog", () => open("about"));
    await page.goBack();
    await until("the list", async () => (await page.isVisible("#list")) && !(await page.isVisible("#settings")));
    // The state beside a name follows the setting.
    await at("#settings/features");
    const before = await state("features");
    await page.click("[data-feature=subtasks]");
    if (wide) await until("the count", async () => (await state("features")) !== before);
    // Searching finds a switch by its name, and shows it.
    await at("#settings");
    const word = (await page.locator("label:has([data-feature=subtasks]) b").textContent()).slice(0, 6);
    await page.fill("#setFind", "zzz");
    assert.strictEqual(await page.locator("#setFound button").count(), 0);
    assert.ok(await page.isVisible("#setFound .setnone"));
    await page.fill("#setFind", word);
    await note(page);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-settings-search.png") });
    await page.press("#setFind", "Enter");
    await until("the switch", () => page.evaluate(() => { const s = document.activeElement; return s.dataset.feature === "subtasks" && !!s.closest(".setlit"); }));
    await page.click("[data-feature=subtasks]");
    await until("on again", async () => (await data()).meta.prefs.features.subtasks);
    await at("#settings");
    await page.fill("#setFind", word);
    await page.locator("#setFound button").first().click();
    await until("the features", () => open("features"));
    if (!wide) return at("");
    // The window's own ways out: the cross, a press beside it, and Escape, which empties the search first.
    const gone = () => until("closed", async () => !(await page.isVisible("#settings")) && !(await page.evaluate(() => document.getElementById("hdr").inert)));
    await page.click("#setX");
    await gone();
    await page.click("#setOpen");
    await until("the window", () => page.isVisible("#setX"));
    await page.mouse.click(5, 5);
    await gone();
    await page.click("#setOpen");
    await page.fill("#setFind", word);
    await page.keyboard.press("Escape");
    assert.ok(await page.isVisible("#setMenu"));
    await page.keyboard.press("Escape");
    await gone();
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), "setOpen");
    // Turned to a phone's size, it's a page, and back.
    await at("#settings/boards");
    await page.setViewportSize({ width: 390, height: 844 });
    await until("a page", async () => !(await page.isVisible("#list")) && !(await page.isVisible("#setMenu")) && (await open("boards")));
    await page.setViewportSize(viewport);
    await until("a window", async () => (await page.isVisible("#list")) && (await page.isVisible("#setMenu")));
    await at("");
  });
  it("switches features off and on, hiding their tasks and keeping them", async () => {
    const flip = (k) => page.click(`[data-feature=${k}]`);
    const before = (await data()).items;
    await at("#settings/features");
    await flip("idleon");
    await until("no Idleon tab", async () => !(await page.locator(".tab[data-tab=idleon]").count()));
    await flip("courses");
    await until("exams locked", () => page.isDisabled("[data-feature=exams]"));
    await flip("tracker");
    await until("no Claude skills in Settings", () => page.evaluate(() => document.querySelector("#setMenu [data-to=claude]").hidden));
    await at("");
    assert.strictEqual(await page.locator("#list .row:has([data-id=i1]), #list .row:has([data-id=a1])").count(), 0);
    await page.fill("#find", "problem set");
    assert.strictEqual(await page.locator("#list .row").count(), 0);
    await page.fill("#find", "");
    await page.click("#addTask");
    const places = await page.locator("#ed-place option").evaluateAll((o) => o.map((x) => x.value));
    assert.ok(places.includes("other") && !["university", "misc", "idleon"].some((k) => places.includes(k)), String(places));
    assert.strictEqual(await page.isVisible("#ed-exam"), false);
    await page.click("[data-ea=cancel]");
    await at("#settings/features");
    for (const k of ["idleon", "courses", "tracker"]) await flip(k);
    for (const k of ["exams", "lectures", "repeat", "subbar", "subtasks"]) { await flip(k); await flip(k); }
    await until("all back on", async () => Object.entries((await data()).meta.prefs.features).every(([k, on]) => on || ["tplbar", "tpltype", "tagtype", "boardpage", "pencil", "asktop", "asktask", "askbar", "addlink"].includes(k)));
    assert.deepStrictEqual((await data()).items, before);
  });
  it("picks a ready set of features, finds one, and goes back to the person's own", async () => {
    const on = () => page.$$eval("#featurePrefs [data-feature]:checked", (all) => all.map((x) => x.dataset.feature).sort().join());
    const picked = () => page.$eval("#featSets [aria-pressed=true]", (b) => b.dataset.set);
    const kept = (await data()).items;
    await page.evaluate(() => localStorage.setItem("task-center.features-seen", JSON.stringify(["courses"])));
    await page.reload();
    await at("#settings/features");
    assert.ok(await page.locator("#featurePrefs .pill").count(), "features added since the last visit are marked");
    await page.click("[data-set=studies]");
    await until("how it came", async () => (await picked()) === "studies");
    assert.ok(await page.isVisible("[data-feature=exams]"));
    await page.click("[data-feature=addlink]");
    await until("a choice of their own", async () => (await picked()) === "own");
    const own = await on();
    await page.click("[data-set=simple]");
    await until("the simple set", async () => (await picked()) === "simple" && (await on()) === "repeat,subbar,subtasks,tasks,tpltiles");
    await until("what needs Courses gone", () => page.isHidden("[data-feature=exams]"));
    await note(page);
    await page.click("[data-set=all]");
    await until("everything", async () => (await picked()) === "all" && !(await page.locator("#featurePrefs [type=checkbox]:not(:checked):not([data-feature=practice])").count()));
    // How something looks is no set's business: picking one leaves it, and it changes no set.
    await page.click("[data-feature=tpltype]");
    await until("templates while typing", async () => (await page.isChecked("[data-feature=tpltype]")) && !(await page.isChecked("[data-feature=tpltiles]")) && (await picked()) === "all");
    await page.click("[data-set=simple]");
    await until("still while typing", async () => (await picked()) === "simple" && (await on()) === "repeat,subbar,subtasks,tasks,tpltype");
    await page.click("[data-feature=tpltiles]");
    await until("tiles again", async () => (await on()) === "repeat,subbar,subtasks,tasks,tpltiles");
    await page.click("[data-set=all]");
    await until("everything again", async () => (await picked()) === "all");
    await page.click("[data-set=simple]");
    await until("simple again", async () => (await picked()) === "simple");
    // A search shows what's out of the way too, and says what it needs.
    await page.fill("#featFind", await page.locator("label:has([data-feature=exams]) span").textContent());
    assert.ok((await page.isVisible("[data-feature=exams]")) && (await page.isDisabled("[data-feature=exams]")) && (await page.isHidden("[data-feature=repeat]")));
    await page.fill("#featFind", "zzz");
    assert.strictEqual(await page.locator("#featurePrefs .swl:visible").count(), 0);
    assert.ok(await page.isVisible("#featurePrefs > .hint"));
    await at("#settings/boards");
    await at("#settings/features");
    assert.strictEqual(await page.inputValue("#featFind"), "");
    await page.click("[data-set=own]");
    await until("their own back", async () => (await picked()) === "own" && (await on()) === own);
    await page.click("[data-set=studies]");
    await until("how it came again", async () => (await picked()) === "studies");
    assert.deepStrictEqual((await data()).items, kept);
  });
  const BANK = require("./fixtures/sample-bank.js")[lang === "he" ? "he" : "en"], jsonFile = (n, x) => ({ name: n, mimeType: "application/json", buffer: Buffer.from(typeof x === "string" ? x : JSON.stringify(x)) });
  let bank = "", made = "";
  const practised = async () => (await data()).practice || {};
  const title = (p = page) => text("#headline", p);
  it("turns Exam prep on from an exam's page, takes it back, and puts it before Today", async () => {
    const keys = () => page.locator("#tabs .tab").evaluateAll((l) => l.map((b) => b.dataset.tab));
    await at("#exam/exam-la");
    await page.locator("[data-prepon]").scrollIntoViewIfNeeded();
    const top = await page.evaluate(() => window.scrollY);
    await page.click("[data-prepon]");
    await until("the way to a first bank", () => page.isVisible("#exBank a[href='#prep/new/exam-la']"));
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - top) < 60, "the exam's page jumped");
    assert.deepStrictEqual((await keys()).slice(0, 2), ["practice", "today"]);
    await undo();
    await until("the offer again", () => page.isVisible("[data-prepon]"));
    assert.ok(!(await keys()).includes("practice"));
    await page.click("[data-prepno]");
    await until("the offer gone", async () => !(await page.locator("[data-prepon]").count()));
    await at("#exam/exam-ph");
    assert.strictEqual(await page.locator("[data-prepon]").count(), 0, "the offer is back on another exam");
    await undo();
    await until("the offer once more", () => page.isVisible("[data-prepon]"));
    await at("");
  });
  it("opens a question bank from its files, refuses others, and practises with answers after each question", async () => {
    await at("#settings/features");
    await page.check("[data-feature=practice]");
    await at("");
    await tab("practice");
    await until("the page with no bank", () => page.isVisible(".pintro"));
    assert.ok(await page.isHidden("#list"), "the tasks show under exam prep");
    await page.click(".pintro a[href='#prep/open']");
    await until("the files", () => page.locator("#bFiles").count());
    const msg = () => until("told why not", async () => !!(await text("#bMsg")).trim());
    await page.setInputFiles("#bFiles", [jsonFile("x.json", "hello")]);
    await msg();
    await page.setInputFiles("#bFiles", [jsonFile("a.json", BANK.answers)]);
    await msg();
    const tells = structuredClone(BANK.questions);
    tells.questions["s1-1"].answer = 1;
    await page.setInputFiles("#bFiles", [jsonFile("q.json", tells)]);
    await msg();
    assert.strictEqual(await page.evaluate(() => location.hash), "#prep/open", "a bank that tells its answers was opened");
    const map = { name: "map.png", mimeType: "image/png", buffer: fs.readFileSync(path.join(ROOT, "assets", "icon-180.png")) };
    await page.setInputFiles("#bFiles", [jsonFile("q.json", BANK.questions), jsonFile("a.json", BANK.answers), map]);
    await until("the bank's page", () => page.isVisible(".go3"));
    bank = await page.evaluate(() => location.hash.split("/")[1]);
    assert.strictEqual(await title(), BANK.questions.info.bank.name);
    await note(page);
    await page.click(".go3 a[href$='/go']");
    await until("a question", () => page.isVisible(".opts"));
    assert.strictEqual(await page.locator(".given").count(), 0, "an answer shows before one is given");
    await page.click("[data-prep=pick][data-v='0']");
    await until("what was supplied", () => page.isVisible(".after"));
    await page.click("[data-prep=mark][data-v=done]");
    await until("done kept", async () => Object.values(await practised()).some((d) => d.s === "done"));
    await page.click("[data-prep=mark][data-v=missed]");
    await until("missed kept", async () => Object.values(await practised()).some((d) => d.s === "missed"));
    // Why it was missed: said, said otherwise, and taken back. The day has the question's last result.
    const slipNow = async () => (Object.values(await practised()).find((d) => d.s === "missed") || {}).slip, reason = (k) => page.click(`[data-prep=slip][data-v=${k}]`);
    for (const k of ["know", "mix", "read", "guess"]) { await reason(k); await until("the reason kept", async () => (await slipNow()) === k); }
    await until("the reason marked", () => page.isVisible("[data-prep=slip][data-v=guess][aria-pressed=true]"));
    await note(page);
    await reason("guess");
    await until("the reason taken back", async () => (await slipNow()) === undefined);
    await until("the day kept", async () => Object.entries(await practised()).some(([k, d]) => k.startsWith("l:" + bank + ":") && isDeepStrictEqual(Object.values(d), [0])));
    // One missed question counts as tried, in its topic, in the bank's numbers and under what's next.
    const asking = await page.evaluate(() => location.hash);
    await at("#prep/" + bank);
    await until("the bank's numbers", async () => isDeepStrictEqual((await page.locator("#stats b").allTextContents()).slice(0, 2), ["0", "1"]));
    const tried = page.locator("#prep .prow.tall:has(.tries i)");
    assert.strictEqual(await tried.count(), 1, "one topic was tried");
    assert.ok(/1.*\d/.test(await tried.locator("small").textContent()), "its line doesn't say one was tried");
    assert.deepStrictEqual([await tried.locator(".tries .yes").count(), await tried.locator(".tries .no").count()], [0, 1]);
    assert.ok((await tried.locator(".tries .no").boundingBox()).width >= 8, "what was missed can't be seen in the bar");
    await note(page);
    await at(asking);
    await until("the same question", () => page.isVisible(".after"));
    await page.click("[data-prep=next]");
    await until("the next question", async () => !(await page.locator(".after").count()));
  });
  it("shows answers after a number of questions, after the round, or never", async () => {
    const show = async (v) => { await at("#settings/prep"); await page.selectOption("#prepShow", v); await until("kept", async () => (await data()).meta.prefs.prep.show === v); };
    await show("some");
    await page.fill("#prepN", "2");
    await page.locator("#prepN").blur();
    await until("two", async () => (await data()).meta.prefs.prep.n === 2);
    await note(page);
    await at("#prep/" + bank + "/go/t4");
    await until("a question", () => page.isVisible(".opts"));
    await page.click("[data-prep=pick][data-v='0']");
    await until("one waiting", () => page.isVisible("[data-prep=answers]"));
    assert.strictEqual(await page.locator(".given, .opt.yes").count(), 0, "an answer shows too early");
    await page.click("[data-prep=answers]");
    await until("the answer", () => page.isVisible("[data-prep=goon]"));
    await page.click("[data-prep=goon]");
    for (let n = 0; n < 2; n++) {
      await until("a question", () => page.isVisible(".opts button"));
      await page.click("[data-prep=next]");
      await page.waitForTimeout(100);
    }
    await until("the end of the round", () => page.isVisible("[data-prep=again]"));
    await page.click("[data-prep=again]");
    await until("the first one again", () => page.isVisible(".opts button"));
    await show("never");
    await at("#prep/" + bank + "/go/t1");
    await until("a question", () => page.isVisible(".opts button"));
    await page.click("[data-prep=pick][data-v='0']");
    await until("marking it by hand", () => page.isVisible(".after"));
    assert.strictEqual(await page.locator(".given, .opt.yes, .opt.no, .verdict").count(), 0, "an answer shows with Never");
    await at("#prep/" + bank + "/q/s4-1");
    await until("the question's page", () => page.isVisible(".vers"));
    assert.strictEqual(await page.locator("[data-prep=reveal], .given").count(), 0);
    await show("each");
  });
  it("finds questions, covers an answer until it's asked for, and links to an earlier version instead of copying", async () => {
    await at("#prep/" + bank + "/list");
    await until("rows", async () => (await page.locator(".qrow").count()) === 15);
    // The counts over the list open and close, and stay as they were left. An exam saved for later is in them.
    const counts = () => page.locator("#qCounts .prow strong").allTextContents();
    assert.strictEqual(await page.isVisible("#qCounts .prow"), false, "the counts start open");
    await page.click("#qCounts summary");
    await until("the counts", () => page.isVisible("#qCounts .prow"));
    const [total, unlike, answered, ...whose] = (await counts()).map(Number);
    assert.deepStrictEqual([total, unlike, whose.reduce((a, b) => a + b, 0)], [27, 15, answered]);
    await until("kept open", () => page.evaluate(() => localStorage.getItem("task-center-bank-counts") === "1"));
    await at("#prep/" + bank + "/stats");
    await until("the statistics", () => page.isVisible(".heat"));
    await at("#prep/" + bank + "/list");
    await until("still open", () => page.isVisible("#qCounts .prow"));
    await page.click("#qCounts summary");
    await until("kept closed", () => page.evaluate(() => !localStorage.getItem("task-center-bank-counts")));
    await page.selectOption("#qSit", "s4");
    await until("one sitting", async () => (await page.locator(".qrow").count()) === 6);
    // Topics are checkboxes: any of them together, the first line for all or none, and the menu stays open.
    const row = (n) => page.locator(".menu [role=option]").nth(n), ticks = () => page.locator(".menu [role=option]").evaluateAll((a) => a.map((b) => (b.getAttribute("aria-selected") === "true" ? "x" : b.classList.contains("some") ? "~" : "-")).join("")), closed = () => page.locator("#qTopic").evaluate((x) => x.selectedOptions[0].textContent);
    await page.click("#qTopic");
    await until("all of them checked", async () => (await ticks()) === "xxxxxx" && /^(All topics|כל הנושאים)$/.test(await closed()));
    await row(2).click();
    assert.strictEqual(await ticks(), "~x-xxx", "a press takes out only that one");
    assert.ok(/5/.test(await closed()) && /4/.test(await closed()), "the closed box doesn't say how many");
    await row(2).click();
    assert.strictEqual(await ticks(), "xxxxxx");
    await row(0).click();
    assert.strictEqual(await ticks(), "------");
    await until("nothing, and why", async () => !(await page.locator(".qrow").count()) && /No topic is checked|אף נושא לא מסומן/.test(await text("#qRows .empty")));
    await note(page);
    await row(1).click();
    await until("one topic of it", async () => (await page.locator(".qrow").count()) === 1);
    assert.strictEqual(await closed(), await row(1).textContent(), "one topic goes by its name");
    await row(2).click();
    await until("two topics together", async () => (await page.locator(".qrow").count()) > 1 && (await page.locator(".qrow .kind").evaluateAll((a) => new Set(a.map((x) => x.textContent)).size)) === 2);
    for (const n of [3, 4, 5]) await row(n).click();
    assert.strictEqual(await ticks(), "xxxxxx", "every topic pressed is all of them");
    await row(5).click();
    await row(0).click();
    await until("all again", async () => (await ticks()) === "xxxxxx" && (await page.locator(".qrow").count()) === 6);
    await page.keyboard.press("Escape");
    await until("the topics closed", async () => !(await page.locator(".menu").count()));
    await page.selectOption("#qSit", "");
    await page.selectOption("#qState", "again");
    await until("repeats", async () => (await page.locator(".qrow").count()) === 8);
    await page.selectOption("#qState", "missed");
    await until("the missed", async () => (await page.locator(".qrow").count()) < 15);
    await page.selectOption("#qState", "");
    const first = () => page.locator(".qrow small", { hasText: /\d/ }).first().textContent();
    // The sort takes several: each press adds one at the end or takes it out, with its place beside it.
    const sorts = () => page.locator(".menu [role=option]").evaluateAll((a) => a.map((b) => b.lastChild.textContent || "-").join("")), press = (n) => page.locator(".menu [role=option]").nth(n).click();
    await page.click("#qSort");
    await until("recent alone", async () => (await sorts()) === "1---");
    await press(2);
    await press(1);
    assert.strictEqual(await sorts(), "132-");
    assert.ok(/Recent, Topic, Most asked|החדשות קודם, נושא, הנפוצות קודם/.test(await text("#qRows .hint")), "the list doesn't say its order");
    await press(0);
    assert.strictEqual(await sorts(), "-21-", "the rest move up");
    await press(2);
    await until("the most asked first", async () => /4/.test(await first()));
    await press(3);
    assert.strictEqual(await sorts(), "-1-2");
    assert.strictEqual(await page.locator(".qrow").count(), 15, "sorting lost a question");
    await press(3);
    await press(1);
    assert.strictEqual(await sorts(), "1---", "one is always left");
    await page.keyboard.press("Escape");
    await until("closed", async () => !(await page.locator(".menu").count()));
    await page.uncheck("#qOnce");
    await until("every time each was asked", async () => /27/.test(await text("#qRows .hint")));
    await page.check("#qOnce");
    await until("each once", async () => (await page.locator(".qrow").count()) === 15);
    await page.fill("#qFind", "sailor");
    await until("one found", async () => (await page.locator(".qrow").count()) === 1);
    await page.fill("#qFind", "");
    await at("#prep/" + bank + "/q/s4-1");
    await until("covered", () => page.isVisible(".cover"));
    assert.strictEqual(await page.locator(".given").count(), 0);
    await page.click("[data-prep=reveal]");
    await until("the answer with its source", () => page.isVisible(".given small"));
    await page.fill("#pNote", "Look at this again");
    await page.locator("#pNote").blur();
    await until("the note", async () => ((await practised())["q:" + bank + ":s4-1"] || {}).note === "Look at this again");
    await at("#prep/" + bank + "/q/s5-1");
    await until("no answer here", () => page.isVisible(".given.none"));
    assert.strictEqual(await page.locator(".given").count(), 1, "an answer was copied from another sitting");
    assert.ok(await page.locator(".qcard .hint a").count(), "no way to the version with an answer");
    await page.click("[data-prep=split]");
    await until("on its own", async () => (await page.locator(".vers li").count()) === 1);
    await undo();
    await until("together again", async () => (await page.locator(".vers li").count()) === 3);
    await at("#prep/" + bank + "/answers");
    await until("the sheet", () => page.isVisible(".sheet"));
    assert.strictEqual(await page.locator(".given").count(), 0, "answers are on the page before a sitting is opened");
    await page.click(".sheet[data-sheet=s4] summary");
    await until("its answers", async () => (await page.locator(".sheet[data-sheet=s4] .given").count()) === 6);
    await at("#prep/" + bank + "/stats");
    await until("the statistics", () => page.isVisible(".heat"));
    assert.strictEqual(await page.locator(".given, .opt").count(), 0, "statistics show an answer");
    await page.click(".heat [data-prep=lgo]");
    await until("the questions behind a count", () => page.isVisible(".qrow"));
  });
  it("adds course material, reads and searches it, brings in a newer version, and removes it with an undo", async () => {
    const SUMMARY = fs.readFileSync(path.join(__dirname, "fixtures", "sample-summary.md"), "utf8"), asFile = (n, words) => ({ name: n, mimeType: "text/plain", buffer: Buffer.from(words) });
    // Definitions straight away here; asking for them first is in the flashcards' step.
    await at("#settings/prep");
    await page.uncheck("#cardAsk");
    await until("not asked first", async () => (await data()).meta.prefs.prep.ask === false);
    await at("#prep/" + bank);
    // In English it's only tight at a phone's width.
    if (name === "computer") await page.setViewportSize(PHONE);
    const rows = await page.evaluate(() => [...document.querySelectorAll("#prep a.prow")].filter((r) => r.offsetWidth).map((r) => { const words = document.createRange(); words.selectNodeContents(r.querySelector("b")); const a = words.getBoundingClientRect(), b = r.querySelector("small").getBoundingClientRect(); return { name: r.textContent, over: !!b.width && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 }; }));
    if (name === "computer") await page.setViewportSize(viewport);
    assert.deepStrictEqual(rows.filter((r) => r.over), [], "a row's name is under its note");
    await page.click("#prep .prow[href$='/addmat']");
    await until("the form", () => page.isVisible("#matForm"));
    await page.setInputFiles("#matFile", [asFile("broken.docx", "not a Word file")]);
    await until("told why not", async () => !!(await text("#matMsg")).trim());
    await page.click("#matForm summary");
    await page.fill("#matText", SUMMARY);
    await page.click("[data-prep=matread]");
    await until("what's in it", () => page.isVisible("#matForm [type=submit]"));
    await page.fill("#matName", "Weather summary");
    await page.click("#matForm [type=submit]");
    await until("its chapters", async () => (await page.locator("#mRows .prow").count()) === 5);
    assert.strictEqual(await title(), "Weather summary");
    await note(page);
    await page.fill("#mFind", "thunder");
    await until("the term that has it", async () => (await page.locator("#mRows .mterm").count()) === 0 && (await page.locator("#mRows .qrow").count()) === 1);
    await page.fill("#mFind", "storm");
    await until("a term", () => page.isVisible("#mRows .term"));
    await page.click("#mRows .term");
    await until("the chapter, at its place", () => page.isVisible(".mread .here"));
    assert.strictEqual(await page.locator(".mback").count(), 0, "a way back to a question nobody came from");
    // Its own links: from the list of chapters to one of them, and a page's links hold after they're pressed twice.
    await page.click("#prep .pback");
    await page.fill("#mFind", "");
    await page.click("#mRows .prow >> nth=0");
    await until("the list of chapters", async () => (await page.locator(".mread .mtable .term").count()) === 3);
    await note(page);
    await page.click(".mread .mtable .term >> nth=1");
    await until("the chapter it names", async () => /^2\. /.test(await text(".mread h2")));
    await page.click(".mread p .term");
    await until("the chapter named in a line", async () => /^3\. /.test(await text(".mread h2")));
    // A term in a chapter opens its definition there, in a line and in a table, and goes to where it's taught from elsewhere.
    await page.click(".mread p .tword");
    await until("its definition under the line", () => page.isVisible(".mread p + .mdef"));
    // Barometer is only an option in the questions, which would hint at the answer, so there's the definition alone.
    assert.strictEqual(await page.locator(".mdef > button, .mdef > .mdo .lk:not([data-prep]), .mask").count(), 0, "a way to the place it's in already, or questions that only have it as an option");
    await note(page);
    await page.click(".mread p .tword");
    await until("folded again", async () => !(await page.locator(".mdef").count()));
    await page.click("#prep .eq a.act >> nth=0");
    await until("the chapter before", async () => /^2\. /.test(await text(".mread h2")));
    assert.strictEqual(await page.locator(".mread .term .tword, .mread .tword .term, .mread .tword .tword").count(), 0, "one inside another");
    await page.click(".mread .mtable .tword >> nth=0");
    await until("its definition under the table", () => page.isVisible(".mread .mtable + .mdef"));
    await page.click(".mdef > .mdo button >> nth=0");
    await until("where it's taught", () => page.isVisible(".mread .here"));
    const chapter = page.url().split("#")[1];
    // The questions about a term: from one of them or all, and back to the place in the summary.
    const word = page.locator(".mread p .tword", { hasText: "cold front" });
    await word.click();
    await until("a question about it", async () => (await page.locator(".mask button").count()) === 1);
    await note(page);
    for (const press of [".mask button", ".mdef .act"]) {
      await page.click(press);
      await until("the question itself", async () => page.url().includes("/go/about-") && (await text(".qt")).includes("cold front"));
      assert.strictEqual(await page.locator(".given, .verdict").count(), 0, "its answer showed");
      await page.click("[data-prep=next]");
      await until("the end", () => page.isVisible(".pend"));
      await page.click(".pend a.act");
      await until("the summary, with the definition still open", async () => (await page.isVisible(".mread")) && (await page.isVisible(".mdef")));
    }
    // A sitting saved for a mock keeps its questions out of here too.
    const about = async (saved) => { for (const s of ["s3", "s5"]) { await at("#prep/" + bank + "/exam/" + s); await page.locator(`[data-save="${s}"]`).setChecked(saved); await until("saved or not", async () => !!(((await practised())["b:" + bank] || {}).saved || {})[s] === saved); } await at("#" + chapter); await until("the chapter", () => word.isVisible()); await word.click(); await until("its definition", () => page.isVisible(".mread .mdef")); return page.locator(".mask button").count(); };
    assert.strictEqual(await about(true), 0);
    assert.strictEqual(await about(false), 1);
    await at("#settings/prep");
    await page.uncheck("#termMarks");
    await until("kept", async () => (await data()).meta.prefs.prep.marks === false);
    await at("#" + chapter);
    await until("the chapter with nothing marked", async () => (await page.isVisible(".mread")) && !(await page.locator(".tword").count()));
    await at("#settings/prep");
    await page.check("#termMarks");
    await until("on again", async () => (await data()).meta.prefs.prep.marks === true);
    await at("#" + chapter);
    await until("marked again", () => page.isVisible(".mread .tword"));
    const fromPage = await page.evaluate(() => {
      const M = window.TaskCenter.material, m = M.blank(), html = "<h1>Map</h1><p><a href='#a'>First</a>, <b><a href='#b%20b'>second</a></b>, <a href='#c'>third</a>, <a href='https://example.com/#a'>out</a></p><a href='#d'>Last</a><section id='a'><h1>Clouds</h1><p>Low.</p></section><a name='b b'></a><h1>Rain</h1><p>Wet.</p><h1>Wind</h1><p id='c'>Air.</p><h1><span id='d'>Snow</span></h1><p>Cold.</p>";
      M.addTo(m, "Page", M.fromHtml(new DOMParser().parseFromString(html, "text/html").body));
      return m.parts["d1-1"].b.map((b) => M.placesIn(b[1], m, "d1-1").filter((x) => x.to).map((x) => m.parts[x.to].t));
    });
    assert.deepStrictEqual(fromPage, [["Clouds", "Rain", "Wind"], ["Snow"]]);
    await page.click("#prep .pback");
    await at("#prep/" + bank);
    await page.click("#prep .prow[href$='/terms']");
    const names = () => page.locator("#tRows .tdet summary b").allTextContents();
    await until("every term, by the alphabet", async () => (await names()).join() === "Air mass,Barometer,Cold front,Cumulonimbus, storm cloud,Warm front");
    // Sorted by both, either or neither: with nothing pressed it's the alphabet again.
    const order = names, press = (n) => page.locator(".menu [role=option]").nth(n).click(), places = () => page.locator(".menu [role=option]").evaluateAll((a) => a.slice(0, 2).map((b) => b.lastChild.textContent || "-").join(""));
    const abc = (await order()).join();
    await page.click("#tSort");
    await until("neither pressed", async () => (await places()) === "--");
    await press(1);
    await until("by topic", async () => (await order()).join() === "Cumulonimbus, storm cloud,Air mass,Cold front,Warm front,Barometer");
    await press(0);
    assert.strictEqual(await places(), "21");
    assert.ok(/Topic, Recent|נושא, החדשות קודם/.test(await text("#tRows .hint")), "the terms don't say their order");
    await press(1);
    await until("recent alone, the asked ones first", async () => (await places()) === "1-" && (await order())[0] !== "Air mass" && (await order()).length === 5);
    await press(0);
    await until("by the alphabet", async () => (await places()) === "--" && (await order()).join() === abc);
    await page.keyboard.press("Escape");
    await until("the sort closed", async () => !(await page.locator(".menu").count()));
    await page.fill("#tFind", "colder air");
    await until("found by its definition", async () => (await names()).join() === "Warm front");
    await page.fill("#tFind", "");
    // Unmarked in its chapter, removed there, and both brought back from here.
    const only = async (show, want) => { await page.selectOption("#tShow", show); await until("the " + (show || "whole") + " list", async () => (await names()).join() === want); };
    const coldOff = () => page.evaluate(async (id) => Object.values(JSON.parse(JSON.stringify(await new Promise((done) => { const ask = indexedDB.open("task-center"); ask.onsuccess = () => { const get = ask.result.transaction("answers").objectStore("answers").get(id + "/material"); get.onsuccess = () => { ask.result.close(); done(get.result.a); }; }; }))).terms).find((x) => x.w[0] === "Cold front").off || "", bank);
    const inChapter = async () => { await at("#" + chapter); await until("the chapter", () => page.isVisible(".mread p .tword")); };
    await inChapter();
    for (const [does, off] of [["unmark", "mark"], ["termoff", "gone"]]) {
      await until("the term marked", () => word.isVisible());
      await word.click();
      await until("what can be done to it", () => page.isVisible(".mdef .tdots select"));
      await dots(".mdef", does);
      await until("not marked", async () => !(await word.count()) && (await coldOff()) === off);
      await undo();
      await until("marked again", async () => (await word.count()) === 1 && (await coldOff()) === "");
      await word.click();
      await dots(".mdef", does);
      await until("not marked again", async () => (await coldOff()) === off);
      await at("#prep/" + bank + "/terms");
      await until("the terms", () => page.isVisible("#tShow"));
      await only(off, "Cold front");
      await page.click("#tRows .tdet summary");
      // One that was removed has only the way back, so it isn't behind the dots.
      const back = off === "gone" ? "#tRows [data-prep=termback]" : "#tRows .tdots select";
      await until("the way back", () => page.isVisible(back));
      await note(page);
      await (off === "gone" ? page.click(back) : dots("#tRows", "termback"));
      await until("none left there", async () => !(await names()).length && (await coldOff()) === "");
      await only("", abc);
      await page.click("#tRows [open] summary");
      await until("folded", async () => !(await page.locator("#tRows [open]").count()));
      if (off === "mark") await inChapter();
    }
    const topicRow = (n) => page.locator(".menu [role=option]").nth(n).click();
    await page.click("#tTopic");
    await topicRow(0);
    await until("no topic, no terms", async () => !(await names()).length && /No topic is checked|אף נושא לא מסומן/.test(await text("#tRows .empty")));
    await topicRow(1);
    await topicRow(2);
    await until("two topics'", async () => (await names()).length === 4);
    await topicRow(1);
    await page.keyboard.press("Escape");
    await until("the topics closed", async () => !(await page.locator(".menu").count()));
    await until("one topic's", async () => (await names()).join() === "Air mass,Cold front,Warm front");
    await page.selectOption("#tShow", "asked");
    await until("only what the questions name", async () => { const n = await names(); return n.length > 0 && n.length < 3 && n.includes("Cold front"); });
    await page.selectOption("#tShow", "");
    await until("all of the topic", async () => (await names()).length === 3);
    await page.click("#tRows .tdet:has-text('Cold front') summary");
    await until("its definition", () => page.isVisible("#tRows [open] .mdef p"));
    await note(page);
    await page.click("#tRows [open] [data-prep=tplace]");
    await until("its place", () => page.isVisible(".mread .here"));
    await page.click("#prep .pback");
    await until("the list as it was left", async () => (await page.isVisible("#tRows [open] .mdef")) && (await names()).length === 3);
    await page.click("#prep .pback");
    await page.click("#prep .prow[href*='/read/']");
    await page.click("a[href*='/addmat/']");
    await until("the form again", () => page.isVisible("#matForm"));
    await page.setInputFiles("#matFile", [asFile("newer.md", SUMMARY + "\n## 4. Climate zones\n\nA zone has its own weather all year.\n")]);
    await until("read", () => page.isVisible("#matForm [type=submit]"));
    await page.click("#matForm [type=submit]");
    await until("one more chapter", async () => (await page.locator("#mRows .prow").count()) === 6);
    // One without a term says so first, and can be undone.
    await page.click("a[href*='/addmat/']");
    await until("the form once more", () => page.isVisible("#matForm"));
    await page.setInputFiles("#matFile", [asFile("less.md", SUMMARY.replace(/\| Air mass \|.*\n/, ""))]);
    await until("what it would remove", () => page.isVisible("#matLost"));
    await page.click("#matLost summary");
    assert.strictEqual(await text("#matLost p"), "Air mass");
    await page.click("#matMaybe summary");
    assert.ok((await text("#matMaybe p")).includes("Cumulus"));
    await note(page);
    await page.click("#matForm [type=submit]");
    await until("the chapters of that one", async () => (await page.locator("#mRows .prow").count()) === 5);
    await undo();
    await until("the one before it", async () => (await page.locator("#mRows .prow").count()) === 6);
    await page.click("[data-prep=matdrop]");
    await page.click("[data-sure=yes]");
    await until("gone", async () => page.isVisible(".go3").then(async (on) => on && !(await page.locator("#prep .prow[href*='/read/']").count())));
    await undo();
    await until("back", async () => (await page.locator("#prep .prow[href*='/read/']").count()) === 1);
  });
  it("explains the terms in a question and its options, without picking the option they're in", async () => {
    // Answers wait until the round is over, so nothing pressed here is marked.
    await at("#settings/prep");
    const { show } = { show: "each", ...(await data()).meta.prefs.prep };
    await page.selectOption("#prepShow", "end");
    await until("answers at the end", async () => (await data()).meta.prefs.prep.show === "end");
    const toCloud = async () => {
      await at("#prep/" + bank + "/go/t2");
      await until("a question, or the end", () => page.isVisible("#prep .qt, #prep .pend"));
      if (await page.isVisible("[data-prep=again]")) await page.click("[data-prep=again]");
      await until("a question", () => page.isVisible(".qt"));
      for (let n = 0; n < 5 && !/thunder|רעם/i.test(await text(".qt")); n++) {
        const was = await text(".qt");
        await page.click("[data-prep=next]");
        await until("the next question", async () => (await text(".qt")) !== was);
      }
    };
    await toCloud();
    assert.strictEqual(await page.locator(".ask .tword").count(), 0, "terms explained before it was turned on");
    await at("#settings/prep");
    await page.check("#termAsk");
    await until("on", async () => (await data()).meta.prefs.prep.explain === true);
    await toCloud();
    const term = ".opt .tword", tip = "#termTip";
    await until("a term in an option", () => page.isVisible(term));
    await page.click(term);
    await until("its definition", async () => /rain/.test((await page.isVisible(tip)) ? await text(tip) : ""));
    assert.strictEqual(await page.locator(".opts [aria-pressed=true]").count(), 0, "the option was picked");
    await note(page);
    await dots(tip, "unmark");
    await until("not marked, and the option still not picked", async () => !(await page.locator(term).count()) && !(await page.locator(".opts [aria-pressed=true]").count()));
    await undo();
    await until("marked once more", () => page.isVisible(term));
    await page.click(term);
    await until("its definition again", () => page.isVisible(tip));
    await page.click(term);
    await until("closed", async () => !(await page.locator(tip).count()));
    await page.click(term);
    await until("open again", () => page.isVisible(tip));
    await page.keyboard.press("Escape");
    await until("closed with Escape", async () => !(await page.locator(tip).count()));
    // Beside the term, the same option is picked as any other.
    await page.locator(".opt:has(.tword) .optb").click({ position: { x: 8, y: 8 } });
    await until("picked", async () => (await page.locator(".opt.sel .tword").count()) === 1);
    // The settings of practising, over the question. What's changed there shows behind it at once, and in Settings.
    const prep = async () => (await data()).meta.prefs.prep, openSet = async () => { await page.click("#pracSet"); await until("its window", () => page.isVisible("#pracBox #termAsk")); };
    await openSet();
    assert.strictEqual(await page.isVisible("#explainNone"), false, "said there are no terms");
    await note(page);
    await page.uncheck("#prepTopic");
    await until("no topic", async () => !(await page.locator(".qtop .kind").count()));
    await page.check("#prepTimer");
    await until("the time", async () => /^\d+:\d\d$/.test(await text("#qClock")));
    const big = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".qt")).fontSize)), was = await big();
    await page.click("#sizeL");
    await until("larger", async () => (await big()) > was);
    await page.click("#sizeS");
    await until("smaller", async () => (await big()) < was);
    await page.click("#sizeM");
    await until("as it was", async () => (await big()) === was);
    await page.uncheck("#prepWhys");
    await until("no explanations", async () => (await prep()).whys === false);
    await page.uncheck("#termAsk");
    await until("no terms", async () => !(await page.locator(".ask .tword").count()));
    await page.click("#pracDone");
    await until("closed, back on its button", () => page.evaluate(() => !document.getElementById("pracBox").open && document.activeElement.id === "pracSet"));
    await page.click("[data-prep=next]");
    await until("the time starts over on the next one, or the answers show", async () => (await page.isVisible("#qClock")) || (await page.isVisible("[data-prep=goon]")));
    await at("#settings/prep");
    await until("the same controls", async () => (await page.isVisible("#prepTopic")) && !(await page.isChecked("#prepTopic")) && (await page.isChecked("#prepTimer")));
    await page.check("#prepTopic");
    await page.uncheck("#prepTimer");
    await page.check("#prepWhys");
    await until("back on", async () => { const p = await prep(); return p.topic && !p.timer && p.whys; });
    await page.selectOption("#prepShow", show);
    await until("as it was", async () => { const p = (await data()).meta.prefs.prep; return p.explain === false && p.show === show; });
  });
  it("goes through flashcards by day, chapter, list and mix, rates them, takes one back, and stops after the exam", async () => {
    const home = "#prep/" + bank + "/cards", prep = async () => (await data()).meta.prefs.prep, cards = async () => Object.fromEntries(Object.entries(await practised()).filter(([k]) => k.startsWith("c:" + bank + ":")).map(([k, c]) => [k.split(":")[2], c]));
    const showing = () => text(".fc h2"), stats = () => page.locator("#stats b").allTextContents(), many = async () => (await stats()).join();
    const rate = async (g) => {
      assert.strictEqual(await page.locator(".fc p").count(), 0, "the definition is there before it's asked for");
      await page.click("[data-prep=cardopen]");
      await until("its definition", () => page.isVisible(".fc p"));
      await page.click(`[data-prep=cardgo][data-g="${g}"]`);
      await until("the next card, or the end", async () => (await page.isVisible(".pend")) || (await page.isVisible("[data-prep=cardopen]")));
    };
    await at("#prep/" + bank);
    await page.click("#prep .prow[href$='/cards']");
    await until("today's cards", () => page.isVisible(".fday a.act"));
    assert.strictEqual(await many(), "0,0,5");
    await page.fill("#cardN", "2");
    await page.press("#cardN", "Tab");
    await until("two a day", async () => (await practised())["b:" + bank].cards.perDay === 2);
    await until("said again", async () => /2/.test(await text(".fday b")));
    await note(page);
    await page.click(".fday a.act");
    await until("the first card", () => page.isVisible(".fc"));
    const first = await showing();
    await page.click("[data-prep=cardopen]");
    await until("four buttons", async () => (await page.locator("[data-prep=cardgo]").count()) === 4);
    await note(page);
    await page.click('[data-prep=cardgo][data-g="4"]');
    await until("the second", async () => (await showing()) !== first);
    assert.strictEqual((await cards())[first].g, 4);
    await page.click("[data-prep=cardundo]");
    await until("the first again, as if it wasn't rated", async () => (await showing()) === first && !(await cards())[first]);
    await page.keyboard.press("4");
    await until("rated from the keyboard", async () => !!(await cards())[first] && (await showing()) !== first);
    const second = await showing();
    // One that's missed comes again before the end.
    await rate(1);
    assert.strictEqual(await showing(), second);
    await rate(3);
    await until("the end", () => page.isVisible(".pend"));
    assert.deepStrictEqual([(await cards())[second].x, (await cards())[second].n], [1, 2]);
    await page.click("[data-prep=cardmore]");
    await until("more new ones", async () => /3/.test(await text(".fbar small")));
    await page.click("[data-prep=tplace]");
    await until("its place in the summary", () => page.isVisible(".mread .here"));
    await page.click("#prep .pback");
    await until("the same run", async () => /3/.test(await text(".fbar small")));
    const third = await showing();
    await page.click("[data-prep=cardskip]");
    await until("taken out", async () => ((await cards())[third] || {}).out === true && (await showing()) !== third);
    await page.click("#prep .pback");
    await until("the counts", async () => (await many()) === "1,1,2");
    // One chapter, the hardest, and what's left for today.
    await page.click("[data-prep=cardchapters]");
    await until("the chapters", () => page.evaluate(() => !!document.activeElement.closest("#cardChapters")));
    await page.click("#cardChapters .prow >> nth=0");
    await until("a chapter's cards", () => page.isVisible(".fc"));
    await page.click("#prep .pback");
    await page.click("#prep .prow[href$='/hard']");
    await until("the one that was missed", async () => (await showing()) === second);
    await at(home + "/more");
    await until("asked for by its address", () => page.isVisible(".fc"));
    // The Terms page: one put back, and a run of what's listed there.
    await at("#prep/" + bank + "/terms");
    await until("the terms", () => page.isVisible("#tShow"));
    const names = () => page.locator("#tRows .tdet summary b").allTextContents(), only = async (show, n) => { await page.selectOption("#tShow", show); await until("the " + show + " list", async () => (await names()).length === n); };
    await only("out", 1);
    await page.click("#tRows .tdet summary");
    await page.click("#tRows [data-prep=cardin]");
    await until("in the cards", async () => (await cards())[third].in === true && !(await cards())[third].out);
    for (const [show, n] of [["known", 1], ["learning", 1], ["new", 3], ["due", 0], ["", 5]]) await only(show, n);
    await page.click("#tSort");
    await page.locator(".menu [role=option]").nth(2).click();
    await until("the soonest first, then the ones with no card yet", async () => (await names())[0].startsWith(second) && (await names())[1].startsWith(first));
    await page.keyboard.press("Escape");
    await page.click("[data-prep=cardmix]");
    await until("a run of all of them", async () => (await showing()) === second && /5/.test(await text(".fbar small")));
    // Where a term is read it's asked for first, and counts on the same card.
    await at("#settings/prep");
    await page.check("#cardAsk");
    await page.uncheck("#cardFour");
    await until("asked first, with two buttons", async () => { const p = await prep(); return p.ask && p.two; });
    await at("#prep/" + bank + "/terms");
    await until("the terms", () => page.isVisible("#tShow"));
    const row = "#tRows .tdet:has-text('Barometer') ";
    await page.click(row + "summary");
    await until("asked", () => page.isVisible(row + "[data-prep=cardshow]"));
    assert.strictEqual(await page.locator(row + ".mdo").isVisible(), false, "something beside it that gives it away");
    await note(page);
    await page.click(row + "[data-prep=cardshow]");
    await until("two buttons", async () => (await page.locator(row + "[data-prep=cardrate]").count()) === 2);
    const before = (await cards()).Barometer;
    await page.click(row + "[data-prep=cardrate][data-g='3']");
    await until("rated there", async () => ((await cards()).Barometer || {}).n === ((before || {}).n || 0) + 1 && (await page.isVisible(row + ".fback")));
    await undo();
    await until("as it was", async () => JSON.stringify((await cards()).Barometer) === JSON.stringify(before));
    await until("asked for the rating again", () => page.isVisible(row + "[data-prep=cardrate]"));
    await dots(row.trim(), "cardout");
    await until("out of the cards", async () => (await cards()).Barometer.out === true && (await page.isVisible(row + "[data-prep=cardin]")) && (await page.locator(row + "option[value^='cardout|']").evaluate((o) => o.hidden)));
    await undo();
    await until("back in", async () => !((await cards()).Barometer || {}).out);
    await at("#settings/prep");
    await page.check("#cardFour");
    await until("four again", async () => (await prep()).two === false);
    // From the questions: it turns the terms there on, and a press there asks too.
    await at(home);
    await page.click("[data-prep=cardask]");
    await until("a question, with its terms on", async () => (await page.isVisible(".qt")) && (await prep()).explain === true);
    for (let n = 0; n < 15 && !(await page.locator(".ask .tword").count()); n++) {
      const was = await text(".qtop small");
      await page.click("[data-prep=next]");
      await until("the next question", async () => (await text(".qtop small")) !== was);
    }
    await page.click(".ask .tword >> nth=0");
    await until("asked there too", () => page.isVisible("#termTip [data-prep=cardshow]"));
    await page.click("#termTip [data-prep=cardshow]");
    await until("its buttons", async () => (await page.locator("#termTip [data-prep=cardrate]").count()) === 4);
    await note(page);
    const had = Object.values(await cards()).reduce((n, c) => n + (c.n || 0), 0);
    await page.click("#termTip [data-prep=cardrate][data-g='2']");
    await until("rated, with the question still there", async () => Object.values(await cards()).reduce((n, c) => n + (c.n || 0), 0) === had + 1 && (await page.isVisible("#termTip .fback")) && (await page.isVisible(".qt")));
    await page.keyboard.press("Escape");
    await at("#settings/prep");
    await page.uncheck("#termAsk");
    await page.uncheck("#cardAsk");
    await until("as it was", async () => { const p = await prep(); return p.explain === false && p.ask === false; });
    // The file for Anki has every card, and says nothing of how they went.
    await at(home);
    const file = await download(() => page.click("[data-prep=cardanki]"));
    assert.ok(/-anki\.txt$/.test(file.name) && file.text.startsWith("#separator:tab"), file.name);
    assert.strictEqual(file.text.trim().split("\n").filter((l) => !l.startsWith("#")).length, 5);
    // A known one is asked from its definition, unless that's turned off; one missed five times offers more than another try.
    const put = (name, card) => page.evaluate(([k, c]) => { const all = JSON.parse(localStorage.getItem("task-center.data")); all.practice[k] = c; localStorage.setItem("task-center.data", JSON.stringify(all)); }, ["c:" + bank + ":" + name, card]);
    const rated = { d: 6, at: "2026-12-01T08:00:00.000Z", since: "2026-12-01" };
    await put("Barometer", { ...rated, s: 9, g: 3, n: 3, x: 0 });
    await put("Cold front", { ...rated, s: 1, g: 1, n: 7, x: 5 });
    await page.reload();
    await at("#prep/" + bank + "/terms");
    await until("the terms", async () => (await names()).length > 1);
    const allNames = (await names()).map((n) => n.split(",")[0]);
    const turn = async (on) => { await at("#settings/prep"); await page.locator("#cardBoth").setChecked(on); await until("kept", async () => (await prep()).both === on); await at("#prep/" + bank + "/terms"); await until("the terms", () => page.isVisible("#tShow")); await page.selectOption("#tShow", ""); await page.fill("#tFind", "Barometer"); await until("only that one", async () => (await names()).length === 1); await page.click("[data-prep=cardmix]"); await until("its card", () => page.isVisible(".fc")); };
    await turn(false);
    assert.strictEqual(await showing(), "Barometer");
    await turn(true);
    assert.deepStrictEqual([await page.locator(".fc h2").count(), await page.locator(".fc p").count()], [0, 1], "its name is there before it's asked for");
    await note(page);
    await page.click("[data-prep=cardopen]");
    await until("its name", async () => (await showing()) === "Barometer");
    await at(home);
    await page.click("#prep .prow[href$='/hard']");
    for (let n = 0; n < 4 && (await showing()) !== "Cold front"; n++) await rate(3);
    assert.strictEqual(await page.locator(".fstuck").count(), 0, "offered before it was tried");
    await page.click("[data-prep=cardopen]");
    await until("more than another try", () => page.isVisible(".fstuck"));
    await note(page);
    await page.click("[data-prep=cardabout]");
    await until("a question about it", async () => page.url().includes("/go/about-") && (await page.isVisible(".qt")));
    // The line on Today, and off.
    await page.click(".tab[data-tab=today]");
    await until("today's cards", () => page.isVisible("#cardLine a"));
    await note(page);
    await page.click("#cardLine a");
    await until("the flashcards", async () => (await page.isVisible(".fday")) && !(await page.isVisible("#cardLine")));
    for (const on of [false, true]) {
      await at("#settings/prep");
      await page.locator("#cardToday").setChecked(on);
      await until("kept", async () => (await prep()).cardLine === on);
      await at("");
      await tab("today");
      await until("the line " + on, async () => (await page.isVisible("#cardLine a")) === on);
    }
    // A task to learn them, which ticks itself once they're known.
    const tied = async (exam) => { await at("#prep/" + bank + "/set"); await until("its settings", () => page.isVisible("#bExam")); await page.selectOption("#bExam", exam); await until("tied", async () => ((await practised())["b:" + bank].exam || "") === exam); };
    const learn = async () => Object.entries((await data()).items).find(([, i]) => i.prac && i.prac.kind === "cards");
    await tied("exam-la");
    await at("#exam/exam-la");
    await page.click("#exSuggest");
    await until("offers", () => page.isVisible("#offerForm"));
    await page.locator("[data-offer]").last().check();
    await page.click("#offerForm [type=submit]");
    await until("the task", learn);
    await until("the offers closed", () => page.isHidden("#exOffer"));
    const isDone = async () => { const [id, i] = await learn(), all = await data(); return !!(i.done || (all.ticks || {})[id]); };
    assert.strictEqual(await isDone(), false);
    for (const name of allNames) await put(name, { ...rated, s: 40, g: 3, n: 4, x: 0 });
    await page.reload();
    await until("ticked by itself", isDone);
    await tied("");
    await page.evaluate((id) => { const all = JSON.parse(localStorage.getItem("task-center.data")); delete all.items[id]; if (all.ticks) delete all.ticks[id]; localStorage.setItem("task-center.data", JSON.stringify(all)); }, (await learn())[0]);
    await page.reload();
    // After the exam: go on, or stop until they're turned on.
    const examOn = async (day) => { await at("#prep/" + bank + "/set"); await until("its settings", () => page.isVisible("#bDate")); await page.fill("#bDate", day); await page.press("#bDate", "Tab"); await until("the day kept", async () => ((await practised())["b:" + bank].date || "") === day); await at(home); };
    const plan = async () => (await practised())["b:" + bank].cards;
    await examOn("2026-12-20");
    await until("asked what to do", () => page.isVisible("[data-prep=cardkeep]"));
    await note(page);
    await page.click("[data-prep=cardpause]");
    await until("paused", async () => (await plan()).paused === true && (await page.locator(".fday a.act").count()) === 0);
    await page.click("[data-prep=cardpause]");
    await until("on again, without asking", async () => !(await plan()).paused && !(await page.locator("[data-prep=cardkeep]").count()));
    await examOn("2026-12-21");
    await until("asked about the other exam", () => page.isVisible("[data-prep=cardkeep]"));
    await page.click("[data-prep=cardkeep]");
    await until("going on", async () => (await plan()).keep === "2026-12-21" && !(await page.locator("[data-prep=cardkeep]").count()));
    await examOn("");
  });
  it("proposes an answer and explains one, with terms that open the summary, and hides proposals in Settings", async () => {
    const q = "#prep/" + bank + "/q/s5-4";
    await at(q);
    await until("nothing supplied", () => page.isVisible(".given.none"));
    await page.click("a[href$='/propose/s5-4']");
    await until("the form", () => page.isVisible("#propForm"));
    await page.click("#propForm [type=submit]");
    await until("asked for an option", async () => !!(await text("#propErr")).trim());
    await page.check("[name=propPick][value='2']");
    await page.fill("#propText", "The cold front moves, not the air mass.");
    await page.click("#propForm [type=submit]");
    await until("the proposal", () => page.isVisible(".prop[data-by=me]"));
    assert.strictEqual(await page.locator(".prop .term").count(), 2);
    await note(page);
    await page.click(".prop .term >> nth=0");
    // In place and, where there's room beside the question, in the summary too.
    await until("its definition", () => page.isVisible(".mdef"));
    const room = await page.evaluate(() => innerWidth >= 1000);
    assert.strictEqual(await page.locator("#mPane .mhit, #mPane .here").count() > 0, room);
    assert.strictEqual(await page.locator(".mdef button:not([data-prep])").count(), room ? 0 : 1);
    await note(page);
    await page.click(".prop .term >> nth=0");
    await until("folded", async () => !(await page.locator(".mdef").count()));
    if (room) {
      // A link in the summary beside the question turns the summary, not the page.
      await page.click("#mPane p .term");
      await until("the other chapter beside it", async () => /^3\. /.test(await text("#mPane h2")));
      assert.ok(page.url().endsWith(q) && (await page.isVisible(".prop[data-by=me]")), "the question went away");
      await page.click("[data-prep=paneoff]");
    }
    // One switch at a time, and turning off the last one turns the other on.
    const terms = async () => (await data()).meta.prefs.prep.terms;
    await at("#settings/prep");
    await page.uncheck("#termSummary");
    await until("only in place", async () => (await terms()) === "here" && (await page.isChecked("#termHere")));
    await page.uncheck("#termHere");
    await until("the other one", async () => (await terms()) === "summary" && (await page.isChecked("#termSummary")));
    await page.check("#termHere");
    await until("both", async () => (await terms()) === "both");
    await page.uncheck("#termSummary");
    await until("only in place again", async () => (await terms()) === "here");
    await at(q);
    if (await page.isVisible("[data-prep=reveal]")) await page.click("[data-prep=reveal]");
    await until("the proposal again", () => page.isVisible(".prop .term"));
    await page.click(".prop .term >> nth=0");
    await until("only the definition", async () => (await page.isVisible(".mdef")) && !(await page.locator("#mPane").count()));
    await page.click(".mdef > .mdo button >> nth=0");
    await until("the summary", () => page.isVisible(".mread .here"));
    if (await page.locator("#mPane").count()) {
      await note(page);
      await page.click("[data-prep=paneoff]");
      await until("closed", async () => !(await page.locator("#mPane").count()));
    } else await page.click(".mback .act");
    await until("the question as it was", () => page.isVisible(".prop[data-by=me]"));
    // Opened afresh, it's covered: a proposal is an answer too.
    await at("#prep/" + bank);
    await at(q);
    await until("covered", () => page.isVisible(".cover"));
    assert.strictEqual(await page.locator(".prop").count(), 0, "a proposal shows before it's asked for");
    await at("#settings/prep");
    await page.uncheck("#prepProposed");
    await until("kept", async () => (await data()).meta.prefs.prep.proposed === false);
    await at(q);
    await until("only that there's none", () => page.isVisible(".given.none"));
    assert.strictEqual(await page.locator(".prop, a[href*='/propose/']").count(), 0, "proposals show with the switch off");
    await at("#settings/prep");
    await page.check("#prepProposed");
    await at("#prep/" + bank + "/q/s3-3");
    await page.click("[data-prep=reveal]");
    await page.click("a[href$='/propose/s3-3/why']");
    await until("the form", () => page.isVisible("#propForm"));
    await page.fill("#propText", "At a cold front it's lifted.");
    await page.click("#propForm [type=submit]");
    await until("the explanation", () => page.isVisible(".prop .term"));
    assert.strictEqual(await page.locator(".given").count(), 1, "the supplied answer changed");
    // Its file brings both back, and a bank opened with a proposal that points at nothing is refused.
    await at("#prep/" + bank + "/set");
    const kept = await download(() => page.click("[data-prep=outm]")), wrong = JSON.parse(kept.text);
    assert.strictEqual(Object.keys(JSON.parse(kept.text).proposals.me).length, 1);
    wrong.proposals.me["s5-4"].pick = [9];
    await at("#prep/open");
    await page.setInputFiles("#bFiles", [jsonFile("q.json", BANK.questions), jsonFile("m.json", wrong)]);
    await until("told why not", async () => !!(await text("#bMsg")).trim());
    for (const k of ["s3-3/why", "s5-4"]) {
      await at("#prep/" + bank + "/propose/" + k);
      await until("the form", () => page.isVisible("[data-prep=propdrop]"));
      await page.click("[data-prep=propdrop]");
      await until("back at the question", () => page.isVisible(".vers"));
      assert.strictEqual(await page.locator(".prop").count(), 0);
    }
    // Show lists where Claude's proposal isn't the supplied answer, and doesn't tell of one in an exam saved for later.
    const says = (pick) => ({ pick: [pick], text: "The question can be read this way.", sure: "likely" }), differing = { me: {}, whys: {}, claude: { "s3-3": { ...says(2), src: { is: "in", at: "Lecture 3, 12:30" } }, "s2-2": says(2), "s5-4": says(0) } }, sourced = JSON.parse(kept.text), choices = () => page.locator("#qState option").evaluateAll((a) => a.map((o) => o.value));
    for (const x of Object.values(sourced.material.terms)) if (/Barometer|Cold front/.test(x.w.join())) x.src = /Barometer/.test(x.w.join()) ? { is: "none" } : { is: "part", at: "Lecture 4, 35:31" };
    await at("#prep/open");
    await page.setInputFiles("#bFiles", [jsonFile("q.json", { ...BANK.questions, info: { ...BANK.questions.info, bank: { ...BANK.questions.info.bank, name: "Another weather bank" } } }), jsonFile("a.json", BANK.answers), jsonFile("m.json", { ...sourced, proposals: differing })]);
    await until("the second bank", async () => /^#prep\/(?!open)/.test(await page.evaluate(() => location.hash)));
    const next = (await page.evaluate(() => location.hash)).split("/")[1];
    assert.notStrictEqual(next, bank);
    // Where the course teaches a term or an explanation shows with its words, and never before them.
    await at("#prep/" + next + "/q/s3-3");
    await until("the question", () => page.isVisible("[data-prep=reveal]"));
    assert.strictEqual(await page.locator(".srctag").count(), 0, "a source shows before the answer");
    await page.click("[data-prep=reveal]");
    await until("the explanation's lecture", async () => (await text(".prop .srctag")).trim() === "Lecture 3");
    await note(page);
    await at("#prep/" + next + "/terms");
    for (const [term, none] of [["Barometer", true], ["Cold front", false]]) {
      const its = `#tRows .tdet:has-text('${term}') `;
      await page.click(its + "summary");
      await until("the definition of " + term, async () => (await page.isVisible(its + ".srctag")) || (await page.isVisible(its + "[data-prep=cardshow]")));
      if (await page.isVisible(its + "[data-prep=cardshow]")) { assert.strictEqual(await page.locator(its + ".srctag").count(), 0); await page.click(its + "[data-prep=cardshow]"); }
      await until("where it's taught", async () => (await page.locator(its + ".srctag.no").count()) === (none ? 1 : 0) && (await page.isVisible(its + ".srctag")));
      const [tag, three] = await Promise.all([page.locator(its + ".srctag").boundingBox(), page.locator(its + ".tdots").boundingBox()]);
      assert.ok(tag.x + tag.width <= three.x || tag.x >= three.x + three.width || tag.y >= three.y + three.height - 8, "the tag is under the dots");
      await shot("source-" + (none ? "none" : "lecture"));
    }
    await note(page);
    await at("#prep/" + next + "/list");
    await page.selectOption("#qState", "differs");
    await until("the one that differs", async () => (await page.locator(".qrow").count()) === 1);
    assert.ok((await page.getAttribute(".qrow", "href")).endsWith("/q/s3-3"), "it opens another version than the one Claude disagrees on");
    await note(page);
    await at("#prep/" + next + "/exam/s3");
    await page.click(".swl:has(#xSave)");
    await until("saved for later", async () => (await practised())["b:" + next].saved.s3 === true);
    await at("#prep/" + next + "/list");
    await until("the whole list", async () => (await page.locator(".qrow").count()) > 1);
    assert.ok(!(await choices()).includes("differs"), "it tells of one in a saved exam");
    await at("#prep/" + next + "/set");
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("one bank", async () => (await page.evaluate(() => location.hash)) === "#prep/banks" && (await page.locator("#prep .prow").count()) === 1);
    await at("#prep/" + bank + "/list");
    await until("its list", () => page.locator(".qrow").count());
    assert.ok(!(await choices()).includes("differs"), "a choice with nothing behind it");
  });
  it("ties a bank to an exam, saves a sitting, and offers prep tasks that tick themselves", async () => {
    await at("#prep/" + bank + "/set");
    await until("its settings", () => page.isVisible("#bName"));
    await page.fill("#bDate", "2027-02-10");
    await page.locator("#bDate").blur();
    await until("a date", async () => (await practised())["b:" + bank].date === "2027-02-10");
    await note(page);
    await page.selectOption("#bExam", "exam-la");
    await until("the way to the exam's page", () => page.isVisible("#prep .prow[href='#exam/exam-la']"));
    const about = async () => (await practised())["b:" + bank];
    await at("#prep/" + bank + "/exam/s4");
    await until("the exam's page", () => page.isVisible("#takeForm"));
    await page.click(".swl:has(#xSave)");
    await until("saved for later", async () => (await about()).saved.s4);
    await until("its questions gone from the page", async () => !(await page.locator("#prep .qrow").count()));
    await at("#prep/" + bank + "/set");
    await until("its settings", () => page.isVisible("#bName"));
    for (const id of ["#bRecent", "#bAgain"]) for (let n = 0; n < 2; n++) { await page.click(id); await page.waitForTimeout(60); }
    await page.fill("#bName", BANK.questions.info.bank.name + " 1");
    await page.locator("#bName").blur();
    await note(page);
    const files = [await download(() => page.click("[data-prep=outq]")), await download(() => page.click("[data-prep=outa]"))];
    assert.ok(!/"given"|"pick"/.test(files[0].text) && /"given"/.test(files[1].text), "the questions file has answers in it");
    await at("#exam/exam-la");
    await until("the bank on the exam's page", () => page.isVisible("#exBank .xbar"));
    assert.ok(await page.isHidden("#prep"));
    assert.strictEqual(await page.locator("#exampage .given, #exampage .opt").count(), 0, "an answer is on the exam's page");
    // Nothing is ticked, and nothing is added without a tick.
    await page.click("#exSuggest");
    await until("offers", () => page.isVisible("#offerForm"));
    const offers = page.locator("[data-offer]"), n = await offers.count(), many = async () => Object.keys((await data()).items).length, before = await many();
    await page.click("#offerForm [type=submit]");
    await until("why not", () => text("#offerErr"));
    assert.strictEqual(await many(), before);
    await offers.nth(n - 1).check();
    await note(page);
    await page.click("#offerForm [type=submit]");
    await until("the prep task", async () => Object.values((await data()).items).filter((i) => i.prac).length === 1);
    await until("the offers closed", () => page.isHidden("#exOffer"));
    await page.click("#exSuggest");
    await until("one less to offer", async () => (await offers.count()) === n - 1);
    await page.click("#exSuggest");
    await until("closed again", () => page.isHidden("#exOffer"));
    // Its card says how much was done, and the bank leads back.
    await at("");
    await tab("university");
    await until("the card", async () => (await page.locator(".excard[href='#exam/exam-la'] .prog").textContent()).split("·").length === 3);
    // Taken off the exam, it can be connected from the exam's page.
    await at("#prep/" + bank + "/set");
    await page.selectOption("#bExam", "");
    await until("no exam", async () => !(await about()).exam);
    await at("#exam/exam-la");
    await page.click("[data-xconnect]");
    await until("connected", async () => (await about()).exam === "exam-la");
    await until("its questions", () => page.isVisible("#exBank .xbar"));
    await at("#prep/" + bank);
    await page.click("#prep .prow[href='#exam/exam-la']");
    await until("back on the exam's page", () => page.isVisible("#exampage"));
    await at("#prep/" + bank);
    await until("back in the bank", () => page.isVisible(".go3"));
  });
  it("says what to do next in Progress, on the exam's page and in the bank, and makes a task of it", async () => {
    const made = async () => Object.values((await data()).items).filter((i) => i.prac), before = (await made()).length, box = page.locator("#exProgress");
    // As after some practice, and as it was again at the end.
    const setKept = (docs) => page.evaluate((d) => { const all = JSON.parse(localStorage.getItem("task-center.data")), was = {}; for (const [k, v] of Object.entries(d)) { was[k] = all.practice[k] || null; if (v) all.practice[k] = v; else delete all.practice[k]; } localStorage.setItem("task-center.data", JSON.stringify(all)); return was; }, docs);
    const ago = (n) => new Date(Date.now() - n * 864e5).toISOString(), had = await setKept(Object.fromEntries(["s5-1", "s5-2", "s5-3", "s5-4", "s5-5", "s5-6"].map((q, n) => ["q:" + bank + ":" + q, n % 2 ? { s: "missed", at: ago(3), due: ago(1), r: 0, slip: "read" } : { s: "done", at: ago(3) }])));
    await page.reload();
    await at("#exam/exam-la");
    await page.click("[data-xpart=exProgress]");
    await until("the next step", () => box.locator(".gday .act.go").isVisible());
    assert.ok(await page.isHidden("#exPrepare"));
    assert.strictEqual(await box.locator(".given, .opt, .qt").count(), 0, "a question or an answer is in Progress");
    await note(page);
    // Each step leads somewhere, and its own button makes a task of it, once.
    const add = box.locator("[data-prep=padd]"), n = await add.count();
    assert.ok(n > 0, "no step can be added");
    await add.first().click();
    await until("the task", async () => (await made()).length === before + 1);
    await until("that it's in the tasks", async () => (await box.locator(".ghave").count()) > 0 && (await add.count()) === n - 1);
    await undo();
    await until("the task gone", async () => (await made()).length === before && (await add.count()) === n);
    await box.locator(".gall summary").click();
    await until("the full lists", () => box.locator(".gall .tries").first().isVisible());
    assert.ok(await box.locator(".gall .tries i").evaluateAll((is) => is.length > 0 && is.every((i) => i.getBoundingClientRect().width > 0)), "a bar isn't drawn");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page scrolls sideways");
    await note(page);
    await box.locator(".gday .act.go").click();
    await until("the practice it leads to", () => page.isVisible("#prep .opts, #prep .pend"));
    // The same page in the bank, with a kind of question to practise.
    await at("#prep/" + bank);
    await page.click(`#prep .prow[href='#prep/${bank}/progress']`);
    await until("it in the bank", () => page.isVisible("#prep .gday"));
    if (!(await page.locator("#prep .gall[open]").count())) await page.click("#prep .gall summary");
    await page.click("#prep .gall a[href$='/go/kind-neg']");
    await until("its questions", () => page.isVisible("#prep .opts, #prep .pend"));
    await at("#exam/exam-la");
    await page.click("[data-xpart=exPrepare]");
    await until("back on the first part", () => page.isVisible("#exBank .xbar"));
    // Without the question about why.
    await at("#settings/prep");
    await page.uncheck("#prepSlips");
    await until("kept", async () => (await data()).meta.prefs.prep.slips === false);
    await page.check("#prepSlips");
    await until("kept on", async () => (await data()).meta.prefs.prep.slips === true);
    await setKept(had);
    await page.reload();
    await at("#prep/" + bank);
    await until("back in the bank", () => page.isVisible(".go3"));
  });
  it("takes a mock and a real exam with no answers in them, checks, prints and removes one", async () => {
    await page.click(".go3 a[href$='/mock']");
    await until("its form", () => page.isVisible("#mockForm"));
    // Which topics go in: the quick buttons, none at all, and a mock of only the ones that are checked.
    const boxes = page.locator("#mockTopics input"), checked = () => page.locator("#mockTopics input:checked").count(), quick = (v) => page.click(`[data-prep=mtopics][data-v=${v}]`);
    const all = await boxes.count();
    assert.strictEqual(await checked(), all);
    await quick("none");
    assert.strictEqual(await checked(), 0);
    await page.click("#mockForm [value=start]");
    await until("asked for a topic", async () => (await text("#mockMsg")).length > 5);
    await quick("all");
    assert.strictEqual(await checked(), all);
    await quick("none");
    await page.check("#mockTopics input[value=t1]");
    await page.check("#mockTopics input[value=t3]");
    await page.fill("#mockN", "100");
    await note(page);
    await page.click("#mockForm [value=start]");
    await until("the mock of two topics", () => page.isVisible(".mbar"));
    const mix = Object.entries(await practised()).find(([k, d]) => k.startsWith("m:") && d.qs)[1];
    assert.deepStrictEqual([...new Set(mix.qs.map((q) => require("./fixtures/sample-bank.js").en.questions.questions[q].topic))].sort(), ["t1", "t3"]);
    await page.click("[data-prep=mend]");
    await sure(page, true);
    await page.click("[data-prep=mcheck]");
    await page.click("[data-prep=mdrop]");
    await until("removed", async () => !Object.values(await practised()).some((d) => d.qs));
    await until("the form again", () => page.isVisible("#mockForm"));
    // With something practised, there are weak topics to pick.
    await quick("weak");
    assert.strictEqual(await checked(), 3);
    await quick("swap");
    assert.strictEqual(await checked(), all - 3);
    await quick("all");
    await page.fill("#mockN", "5");
    await page.check("#mockKey");
    await page.fill("#mockMin", "30");
    await page.click("#mockForm [value=start]");
    await until("the mock of five", async () => (await page.locator(".qcard").count()) === 5);
    await page.click("[data-prep=mend]");
    await sure(page, true);
    await until("ended", () => page.isVisible("[data-prep=mcheck]"));
    assert.ok(!Object.values((await data()).items).some((i) => i.prac && i.prac.ticked), "a mock ticked a past exam's task");
    await at("#prep/" + bank + "/exams");
    await until("every exam, none taken", async () => (await page.locator("#prep .prow").count()) === 5 && (await page.locator("#stats .stat b").allTextContents()).join() === "5,0");
    await note(page);
    // A real exam, on its own page: the same one on the course's page, and a question before a saved one starts.
    await page.click("#prep .prow[href$='/exam/s4']");
    await until("the exam's page", () => page.isVisible("#takeForm"));
    await page.selectOption("#xPair", "pe-1");
    await until("connected", async () => (await practised())["b:" + bank].past.s4 === "pe-1");
    await until("its file", () => page.locator("#prep a[target=_blank]").first().isVisible());
    await page.fill("#takeMin", "30");
    await note(page);
    await page.click("#takeForm [value=start]");
    await sure(page, false);
    assert.ok(await page.isVisible("#takeForm"));
    await page.click("#takeForm [value=start]");
    await sure(page, true);
    await until("the mock", async () => (await page.locator(".qcard").count()) === 6);
    assert.match(await text("#mockClock"), /^\d+:\d\d$/);
    const press = (n) => page.locator(".qcard").nth(n).locator(".opt").first().click();
    for (const n of [0, 1, 2]) await press(n);
    await press(2);
    await until("two answered", async () => (await text("#mockN2")) === "2");
    assert.strictEqual(await page.locator(".given, .opt.yes, .opt.no").count(), 0, "an answer shows during a mock");
    await page.click("[data-prep=mend]");
    await sure(page, false);
    await page.click("[data-prep=mend]");
    await sure(page, true);
    await until("ended", () => page.isVisible("[data-prep=mcheck]"));
    assert.strictEqual(await page.locator(".given, .opt.yes, .opt.no").count(), 0, "an answer shows before it's checked");
    await until("the exam no longer saved", async () => !(await practised())["b:" + bank].saved.s4);
    await until("its prep task ticked", async () => { const d = await data(), [id] = Object.entries(d.items).find(([, i]) => i.prac); return !!d.ticks[id]; });
    await page.evaluate(() => { window.print = () => { window.printedMock = document.getElementById("printed").textContent; }; });
    await page.click("[data-prep=mprint]");
    await until("printed", () => page.evaluate(() => (window.printedMock || "").length > 100));
    await page.click("[data-prep=mcheck]");
    await until("the score", async () => (await page.locator(".stat").count()) === 3);
    const real = async () => Object.values(await practised()).filter((d) => d.s === "s4" && d.qs);
    assert.strictEqual((await real())[0].checked.open, 0);
    await until("ticked on the course's page, with its score", async () => { const { "pe-1": tick } = (await data()).ticks; return tick && tick.score === String(Math.round(((await real())[0].checked.right / 6) * 100)); });
    await page.click("[data-prep=mdrop]");
    await until("removed", async () => !(await real()).length);
    await undo();
    await until("back", async () => (await real()).length === 1);
    // The mocks list only mocks, and the exam's page its own attempts.
    await at("#prep/" + bank + "/mock");
    await until("one mock", async () => (await page.locator("#prep .prow").count()) === 1);
    await at("#prep/" + bank + "/exam/s4");
    await until("one attempt", async () => (await page.locator("#prep a.prow").count()) === 1);
    // The app suggests the pairs left, by their dates.
    await at("#exam/exam-la");
    await page.click("[data-xpart=exPast]");
    await until("the way to the attempt", () => page.isVisible(".peacts .mk"));
    await page.click("#sameForm [type=submit]");
    await until("one more connected", async () => (await practised())["b:" + bank].past.s5 === "pe-3" && !(await page.locator("#sameForm").count()));
    await page.click("[data-xpart=exPrepare]");
    // The newest sitting has no answers, so none of it is in the score and it's marked by hand.
    await at("#prep/" + bank + "/exam/s5");
    await until("its form", () => page.isVisible("#takeForm"));
    await page.click("#takeForm [value=print]");
    await until("the mock", async () => (await page.locator(".qcard").count()) === 7);
    await page.click("[data-prep=mend]");
    await sure(page, true);
    await page.click("[data-prep=mcheck]");
    await until("marking by hand", () => page.isVisible("[data-prep=mmark]"));
    await page.click("[data-prep=mmark][data-v=missed]");
    await until("marked", () => page.isVisible("[data-prep=mmark][aria-pressed=true]"));
  });
  it("makes a bank by hand: adds, fixes and removes a question, and removes the bank", async () => {
    // Started on an exam's page, so it's connected to that exam.
    await at("#exam/exam-ph");
    await page.click("#exBank a[href='#prep/new/exam-ph']");
    await until("the form", () => page.isVisible("#nName"));
    await page.fill("#nName", "By hand");
    await page.click("#newForm [type=submit]");
    await until("a question to add", () => page.isVisible("#aText"));
    const mine = await page.evaluate(() => location.hash.split("/")[1]);
    assert.strictEqual((await practised())["b:" + mine].exam, "exam-ph");
    const write = async (words) => {
      await page.fill("#aText", words);
      for (const n of [0, 1]) await page.locator("[data-opt]").nth(n).fill("Choice " + n);
      await page.fill("#aSit", "2024, first");
      await page.fill("#aTopic", "Clouds");
    };
    await write("What is this?");
    // Something syncs meanwhile, and what's typed stays.
    await page.evaluate(() => { window.dispatchEvent(new StorageEvent("storage", { key: "task-center.data" })); });
    await page.waitForTimeout(300);
    assert.strictEqual(await page.inputValue("#aText"), "What is this?", "a sync cleared the form");
    await page.selectOption("#aPick", "4");
    await page.click("#addForm [type=submit]");
    await until("told the answer isn't there", async () => !!(await text("#aErr")).trim());
    await page.selectOption("#aPick", "1");
    await page.selectOption("#aFrom", "student");
    await page.click("#addForm [type=submit]");
    await until("room for the next", async () => (await page.inputValue("#aText")) === "" && (await page.locator("#aSame option").count()) === 2);
    await write("What was this?");
    await page.selectOption("#aSame", { index: 1 });
    await note(page);
    await page.click("#addForm [type=submit]");
    await until("both", async () => (await page.inputValue("#aText")) === "" && (await page.locator("#aSame option").count()) === 2);
    await at("#prep/" + mine + "/list");
    await until("one question, asked twice", async () => (await page.locator(".qrow").count()) === 1);
    await page.click(".qrow");
    await until("its page", async () => (await page.locator(".vers li").count()) === 2);
    await page.click("a[href*='/add/']");
    await until("the fix", async () => !!(await page.inputValue("#aText")));
    await page.fill("#aText", "What is it?");
    await page.click("#addForm [type=submit]");
    await until("the original kept", () => page.locator("[data-prep=unfix]").count());
    await page.click(".vers ~ details summary, #prep details summary");
    await note(page);
    await page.click("[data-prep=unfix]");
    await until("the original back", async () => !(await page.locator("[data-prep=unfix]").count()));
    await page.click("a[href*='/add/']");
    await until("its form", () => page.isVisible("[data-prep=qdrop]"));
    await page.click("[data-prep=qdrop]");
    await until("the list", () => page.isVisible("#qRows"));
    await undo();
    await at("#prep/" + mine + "/set");
    await until("its settings", () => page.isVisible("[data-prep=bdrop]"));
    // One exam can have two banks.
    await page.selectOption("#bExam", "exam-la");
    await at("#exam/exam-la");
    await until("both banks", async () => (await page.locator("#exBank .xbank").count()) === 2);
    await at("#prep/" + mine + "/set");
    await until("its settings again", () => page.isVisible("[data-prep=bdrop]"));
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("one bank", async () => (await page.evaluate(() => location.hash)) === "#prep/banks" && (await page.locator("#prep .prow").count()) === 1);
    await at("#prep/" + bank + "/go");
    await until("practice", () => page.locator(".opts, .pend").first().isVisible());
  });
  it("makes a bank from exam files: finds the exams, waits for the topics to be approved, and reports", async () => {
    const F = require("./fixtures/exam-files.js"), file = (name, bytes) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });
    // A test can only give a folder's field a folder, so here it takes files like the other one.
    const give = async (files) => { await page.evaluate(() => document.getElementById("mFolder").removeAttribute("webkitdirectory")); await page.setInputFiles("#mFolder", files); };
    const FILES = [file("Weather 2024 first sitting.pdf", F.enPdf()), file("Weather 2024 first sitting key.docx", F.enKey()), file("Weather 2023 second sitting marked.pdf", F.enPdf(true)), file("Climate 2025 first sitting.docx", F.heDoc()), file("Climate 2025 first sitting marked.docx", F.heDoc(true)), file("old.doc", "x")];
    await at("#prep/new");
    await until("the form", () => page.isVisible("#nName"));
    await page.click("#newForm [type=submit]");
    await until("told it needs a name", async () => !!(await text("#nMsg")).trim());
    await page.fill("#nName", "Weather");
    await give([file("photo.png", "x")]);
    await until("told there's no exam in it", async () => /PDF/.test(await text("#nMsg")));
    await page.setInputFiles("#mFiles", [FILES[5]]);
    await until("no questions", () => page.isVisible("#prep .empty"));
    await page.click("[data-prep=mother]");
    await until("the form again", () => page.isVisible("#nName"));
    await page.fill("#nName", "Weather");
    await give(FILES);
    await until("three exams and the file left out", async () => (await page.locator(".mexam").count()) === 4);
    const exams = page.locator(".mexam"), open = async (n) => { if (!(await exams.nth(n).evaluate((d) => d.open))) await exams.nth(n).locator("summary").click(); };
    // A file goes to another exam and back, its kind changes, and an exam gets a name and is left out for a moment.
    await open(0);
    await note(page);
    await exams.nth(0).locator("[data-mmove]").nth(1).selectOption("new");
    await until("an exam of its own", async () => (await page.locator(".mexam").count()) === 5);
    await page.locator(".mexam[open] [data-mmove]").selectOption("0");
    await until("back in its exam", async () => (await page.locator(".mexam").count()) === 4 && (await exams.nth(0).locator("[data-mrole]").count()) === 2);
    await exams.nth(0).locator("[data-mrole]").nth(1).selectOption("student");
    await until("a student's", async () => (await exams.nth(0).locator("[data-mrole]").nth(1).inputValue()) === "student");
    await exams.nth(0).locator("[data-mrole]").nth(1).selectOption("marked");
    await page.locator("[data-mname='0']").fill("Climate 2025");
    await page.locator("[data-mname='0']").blur();
    await until("its name", async () => /Climate 2025/.test(await exams.nth(0).locator("summary b").textContent()));
    await page.check("[data-mout='0']");
    await until("left out", async () => (await page.locator("#stats .stat b").first().textContent()) === "2");
    await page.uncheck("[data-mout='0']");
    await until("in again", async () => (await page.locator("#stats .stat b").first().textContent()) === "3");
    // The device is full at the second exam: what's in stays, and it goes on from there after a reload.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, k) { if (v && v.q && Object.keys(v.q.sittings).length > 1) { window.refused = true; throw new DOMException("full", "QuotaExceededError"); } return put.call(this, v, k); };
    });
    await page.fill("#mName", "Weather exams");
    await page.click("#makeForm [type=submit]");
    await until("the second refused", () => page.evaluate(() => window.refused));
    await until("the exams again", () => page.isVisible("#makeForm"));
    problems.splice(0, problems.length, ...problems.filter((x) => !/QuotaExceeded|full/.test(x)));
    await page.reload();
    await until("the offer to go on", () => page.isVisible("[data-prep=mgoon]"));
    await note(page);
    const waiting = (rec) => page.evaluate(async (rec) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), s = db.transaction("meta", "readwrite").objectStore("meta"), had = await new Promise((r) => { const a = rec ? s.put(rec, "aside:making") : s.get("aside:making"); a.onsuccess = () => r(a.result); }); db.close(); return rec ? null : had && { name: had.name, id: had.id, exams: [], done: had.done, files: [] }; }, rec);
    const half = await waiting();
    await page.click("[data-prep=mgoon]");
    await until("the topics", async () => /topics$/.test(await page.evaluate(() => location.hash)) && (await page.isVisible("[data-prep=task]")));
    made = await page.evaluate(() => location.hash.split("/")[1]);
    // Nothing is sorted before the list is approved. Claude's list, the person's own and a syllabus all wait for that.
    await page.click("[data-prep=task]");
    await page.click("[data-prep=tuse]");
    await until("told to paste it", async () => !!(await text("#tMsg")).trim());
    await page.evaluate(() => { navigator.clipboard.writeText = async (s) => { window.copied = s; }; });
    await page.click("[data-prep=tcopy]");
    const asked = await page.evaluate(() => window.copied);
    assert.ok(asked.includes("What measures wind speed?") && !asked.includes("Anemometer"), "Claude gets the questions without their options");
    await page.fill("#tPaste", "1. Wind: speed, storm\n2. Clouds: thunder");
    await note(page);
    await page.click("[data-prep=tuse]");
    await until("Claude's list", async () => (await page.locator("[data-prep=tedit]").count()) === 2);
    await page.setInputFiles("#tFile", [file("syllabus.docx", F.syllabus())]);
    await until("the syllabus's", async () => (await page.locator("[data-prep=tedit]").count()) === 3);
    await page.click("[data-prep=tadd]");
    await page.fill("#tName", "Storms");
    await page.click("#topicForm [type=submit]");
    await until("one more", async () => (await page.locator("[data-prep=tedit]").count()) === 4);
    await page.locator("[data-prep=tedit]").nth(3).click();
    await until("its form", () => page.isVisible("[data-prep=tdrop]"));
    await note(page);
    await page.click("[data-prep=tdrop]");
    await until("three", async () => (await page.locator("[data-prep=tedit]").count()) === 3);
    assert.strictEqual(await page.evaluate(async (id) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), rec = await new Promise((r) => { const a = db.transaction("banks").objectStore("banks").get(id); a.onsuccess = () => r(a.result); }); db.close(); return Object.keys(rec.q.topics).length; }, made), 0, "a list nobody approved is in the bank");
    await page.click("[data-prep=tok]");
    await until("the report", async () => /made$/.test(await page.evaluate(() => location.hash)) && (await page.locator("#stats .stat").count()) === 3);
    assert.deepStrictEqual(await page.locator("#stats .stat b").allTextContents(), ["14", "3", "4"]);
    assert.ok((await page.locator("#prep").textContent()).includes("old.doc"));
    assert.ok(!(await page.locator("#prep").textContent()).includes("Anemometer"), "the report shows an answer");
    // One that was stopped can also be left as it is.
    assert.ok(!(await waiting()), "a finished bank still waits to go on");
    await waiting(half);
    await at("#prep/new");
    await page.reload();
    await until("the offer", () => page.isVisible("[data-prep=mstop]"));
    await page.click("[data-prep=mstop]");
    await until("no offer", async () => (await page.isVisible("#nName")) && !(await page.locator("[data-prep=mstop]").count()));
    assert.ok(!(await waiting()));
  });
  it("reads answers painted under the words or in bold, a page in two columns, and an old Word file, in the app's own reader", async () => {
    const F = require("./fixtures/exam-files.js"), read = (bytes) => page.evaluate(async (list) => {
      const { pdfRead, examRead } = window.TaskCenter, doc = await pdfRead.open(new Uint8Array(list)), got = examRead.readFile({ name: "x.pdf", lines: doc.lines, thin: doc.thin });
      const { bytes, type } = await doc.picture(got.qs[2].lines, doc.lines);
      doc.close();
      return { kind: got.kind, qs: got.qs.map((q) => [q.n, q.o.map((o) => o.text), q.lit]), type, size: bytes.length };
    }, [...bytes]);
    const right = F.EN.slice(0, 4).map(([, o, r], i) => [i + 1, o, [r]]);
    for (const [what, bytes] of [["laid over", F.enColumns("lit")], ["painted", F.enColumns("box")], ["bold", F.enColumns("bold")], ["painted, with the whole page highlighted over it", F.enColumns("box", true)]]) {
      const { qs, type, size } = await read(bytes);
      assert.deepStrictEqual(qs, right, what);
      assert.ok(type === "jpg" && size > 2000, "no picture of a question in the second column");
    }
    assert.ok((await read(F.enColumns("lit", true))).qs.every(([, , lit]) => !lit || !lit.length), "a page that's all highlighted marks no answer");
    await at("#prep/new");
    await until("the form", () => page.isVisible("#nName"));
    await page.fill("#nName", "Climate");
    await page.setInputFiles("#mFiles", { name: "Climate 2025 first sitting.doc", mimeType: "application/msword", buffer: fs.readFileSync(path.join(__dirname, "fixtures/old-word.doc")) });
    await until("its exam", () => page.isVisible("#makeForm"));
    assert.strictEqual(await page.locator("#stats .stat b").nth(0).textContent(), "1");
    assert.ok(/4 /.test(await page.locator(".mexam summary").textContent()));
    await note(page);
    await page.click("[data-prep=mother]");
    await until("the form again", () => page.isVisible("#nName"));
  });
  it("reads a scan on the device: it can be left out, stopped and read again, and a reload doesn't read it twice", async () => {
    const F = require("./fixtures/exam-files.js"), slowly = async (what, ok) => { for (let n = 0; n < 4; n++) try { return await until(what, ok); } catch (e) { if (n === 3) throw e; } };
    await at("#prep/new");
    await until("the form", () => page.isVisible("#nName"));
    await page.fill("#nName", "Scanned");
    const scan = Buffer.from(await F.scanPdf(page));
    await page.setInputFiles("#mFiles", { name: "Climate 2023 second sitting.pdf", mimeType: "application/pdf", buffer: scan });
    await until("the offer", () => page.isVisible(".scans"));
    assert.ok(!(await page.locator("#makeForm [type=submit].go").count()), "a bank can be made of a scan nobody read");
    await note(page);
    await page.click("[data-prep=sleave]");
    await until("left out", async () => !(await page.locator(".scans").count()) && (await page.isVisible("[data-prep=sread]")));
    await page.click("[data-prep=sread]");
    await until("the reading", () => page.isVisible("[data-prep=sstop]"));
    await note(page);
    await page.click("[data-prep=sstop]");
    await until("the offer again", () => page.isVisible(".scans"));
    assert.ok(!(await page.locator(".scans .msg").count()), "stopping is told as a failure");
    // Which words are hard differs from one computer's letters to another's, so one is made hard.
    await page.evaluate(() => { const S = window.TaskCenter.scanLines, { linesOf } = S; S.linesOf = (pages, known) => { pages[0].words.find((w) => /^[א-ת]{4,}$/.test(w.text)).sure = 0.2; return linesOf(pages, known); }; });
    await page.click("[data-prep=sread]");
    await slowly("its questions", () => page.isVisible("#makeForm [type=submit].go"));
    assert.deepStrictEqual(await page.locator("#stats .stat b").allTextContents(), ["1", "3"]);
    // The device refuses to keep the exam, and the app is closed. Going on uses what was read.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, k) { if (v && v.q && Object.keys(v.q.questions).length && v.q.info.bank.name === "Scanned") { window.refused = true; throw new DOMException("full", "QuotaExceededError"); } return put.call(this, v, k); };
    });
    await page.click("#makeForm [type=submit]");
    await until("refused", () => page.evaluate(() => window.refused));
    await until("the exam again", () => page.isVisible("#makeForm"));
    await page.reload();
    await until("the offer to go on", () => page.isVisible("[data-prep=mgoon]"));
    await page.click("[data-prep=mgoon]");
    await until("its topics", async () => /topics$/.test(await page.evaluate(() => location.hash)));
    const mine = await page.evaluate(() => location.hash.split("/")[1]), kept = () => page.evaluate(async (id) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), rec = await new Promise((r) => { const a = db.transaction("banks").objectStore("banks").get(id); a.onsuccess = () => r(a.result); }); db.close(); return rec && rec.q ? Object.values(rec.q.questions) : null; }, mine), qs = await kept();
    assert.deepStrictEqual(qs.map((q) => [q.n, q.o.length]), [[1, 4], [2, 4], [3, 4]]);
    assert.strictEqual(qs[0].t, F.HE[0][0]);
    assert.ok(qs.some((q) => (q.doubt || []).includes("words")), "a word that was hard to read isn't doubted");
    await at("#prep/" + mine + "/check");
    await until("the hard words underlined, by the page they're from", async () => (await page.locator("[data-check] .faint").count()) > 0 && (await page.locator("[data-check] img.mshot").count()) > 0);
    await note(page);
    await at("#prep/" + mine + "/set");
    await until("its settings", () => page.isVisible("[data-prep=bdrop]"));
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("gone", async () => !(await page.evaluate(() => location.hash)).includes("/" + mine));
  });
  it("leaves unsure questions out until they're checked, and each goes from the page once it's done with", async () => {
    const left = () => page.locator("[data-check]").count(), rows = () => page.locator(".qrow").count();
    await at("#prep/" + made + "/list");
    await until("the list", () => page.isVisible("#qUnsure"));
    const sureOnes = await rows();
    await note(page);
    await page.check("#qUnsure");
    await until("the unsure ones too", async () => (await rows()) > sureOnes);
    await page.uncheck("#qUnsure");
    await until("without them", async () => (await rows()) === sureOnes);
    await at("#prep/" + made + "/check");
    await until("four of them", async () => (await left()) === 4);
    await note(page);
    // The marked copy's own page would show its answer, so it's covered.
    assert.ok(await page.locator(".msource details:not([open]) img").count());
    await page.locator(".msource details summary").first().click();
    await page.click("[data-prep=ckeep]");
    await until("the picture kept", async () => (await left()) === 3);
    const next = await page.locator("[data-check]").last().getAttribute("data-check");
    await page.locator("[data-check]").last().locator("a[href*='/add/']").click();
    await until("the fix", async () => !!(await page.inputValue("#aText")));
    const had = await page.locator("[data-opt]").evaluateAll((l) => l.map((x) => x.value));
    if (had[2] === "Dew D. Drizzle") { await page.locator("[data-opt]").nth(2).fill("Dew"); await page.locator("[data-opt]").nth(3).fill("Drizzle"); }
    await page.click("#addForm [type=submit]");
    await until("two left", async () => (await left()) === 2 && !(await page.locator(`[data-check="${next}"]`).count()));
    await page.locator("[data-prep=cout]").first().click();
    await until("one left", async () => (await left()) === 1);
    await undo();
    await until("two again", async () => (await left()) === 2);
    for (const n of [1, 0]) {
      await page.locator("[data-prep=cok]").first().click();
      await until(n + " left", async () => (await left()) === n);
    }
    assert.strictEqual(await page.locator("#stats .stat b").last().textContent(), "0");
    await at("#prep/" + made + "/list");
    await until("all of them, and no switch", async () => (await rows()) > sureOnes && !(await page.locator("#qUnsure").count()));
    await at("#prep/" + made + "/set");
    await until("its settings", () => page.isVisible("[data-prep=bdrop]"));
    assert.ok(await page.isVisible("#prep a[href$='/made']"));
    // Nothing of the making stays once it's all checked but the report.
    const kept = () => page.evaluate(async () => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), keys = await new Promise((r) => { const a = db.transaction("meta").objectStore("meta").getAllKeys(); a.onsuccess = () => r(a.result); }); db.close(); return keys.filter((k) => k.startsWith("aside:")); });
    // What's of a removed bank waits for the next sync.
    assert.deepStrictEqual((await kept()).filter((k) => !k.startsWith("aside:scanned")), ["aside:" + made + "/.made"]);
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("one bank", async () => (await page.evaluate(() => location.hash)) === "#prep/banks" && (await page.locator("#prep .prow").count()) === 1);
    await at("#prep/" + bank + "/go");
    await until("practice", () => page.locator(".opts, .pend").first().isVisible());
  });
  // A copy of the bank, and files for it in its own language: an exam it has, another copy of one, keys and a new exam.
  const F2 = require("./fixtures/exam-files.js"), words2 = lang === "he" ? { first: "מועד א", key: "מפתח תשובות", exam: "מזג אוויר" } : { first: "first session", key: "answer key", exam: "Weather" };
  const NEW2 = lang === "he" ? [["איזה מכשיר מראה כמה האוויר לח?", ["מד לחות", "ברומטר", "מצפן", "מד גובה"], 0], ["איך נקראת תקופה ארוכה מאוד בלי גשם?", ["שיטפון", "בצורת", "מונסון", "הפשרה"], 1], ["איך נקרא גשם קפוא שיורד בכדורים?", ["טל", "ערפל", "ברד", "אובך"], 2]] : [["Which tool shows how damp the air is?", ["Hygrometer", "Barometer", "Compass", "Altimeter"], 0], ["What is a very long time with no rain called?", ["Flood", "Drought", "Monsoon", "Thaw"], 1], ["What do we call frozen rain that falls in balls?", ["Dew", "Fog", "Hail", "Mist"], 2]];
  const examFile = (name, bytes) => ({ name: name + ".docx", mimeType: "application/octet-stream", buffer: Buffer.from(bytes) }), titled = (year, more = "") => [words2.exam, year, words2.first, more].filter(Boolean).join(" ");
  const examOfBank = (s) => Object.values(BANK.questions.questions).filter((q) => q.s === s).sort((a, b) => a.n - b.n).map((q) => [q.t, q.o, 0]);
  const newExam = () => examFile(titled(2026), F2.examDoc(titled(2026), NEW2)), keyFor = (year, n) => examFile(titled(year, words2.key), F2.keyDoc(titled(year, words2.key), Array(n).fill(0)));
  const kept2 = async (id) => JSON.parse(await page.evaluate(async (id) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), get = (s, k) => new Promise((r) => { const a = db.transaction(s).objectStore(s).get(k); a.onsuccess = () => r(a.result); }), q = (await get("banks", id)).q, a = (await get("answers", id)).a; db.close(); return JSON.stringify({ q, a: a.answers || a }); }, id));
  const copyBank = async (more) => {
    const file = structuredClone(BANK.questions);
    file.info.bank.name += more;
    await at("#prep/open");
    await until("the files", () => page.locator("#bFiles").count());
    await page.setInputFiles("#bFiles", [jsonFile("q.json", file), jsonFile("a.json", BANK.answers)]);
    await until("the bank", async () => (await page.isVisible(".go3")) && (await title()) === file.info.bank.name);
    return page.evaluate(() => location.hash.split("/")[1]);
  };
  const dropBank = async (id) => {
    await at("#prep/" + id + "/set");
    await until("its settings", () => page.isVisible(`[data-prep=bdrop][data-v="${id}"]`));
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("it's gone", async () => (await page.evaluate(() => location.hash)) === "#prep/banks");
  };
  const statsNow = () => page.locator("#stats .stat b").allTextContents();
  it("adds exam files to a bank that's there: shows what's new first, keeps what was there, and can be undone", async () => {
    const mine = await copyBank(" 4"), was = await kept2(mine), done = JSON.stringify(await practised()), rows = page.locator(".mexam");
    await at("#prep/" + mine + "/set");
    await until("its settings", () => page.isVisible("#prep a[href$='/addfiles']"));
    await at("#prep/" + mine + "/exams");
    await until("the exams", () => page.isVisible("#prep a[href$='/addfiles']"));
    await page.click("#prep a[href$='/addfiles']");
    await until("the files", () => page.locator("#mFiles").count());
    await note(page);
    await page.setInputFiles("#mFiles", [examFile("photo", "x")]);
    await until("nothing to add", async () => (await page.isVisible("#addFilesForm")) && !(await page.locator("#addFilesForm [type=submit]").count()));
    await page.click("[data-prep=mother]");
    await until("the files again", () => page.locator("#mFiles").count());
    const all = [newExam(), keyFor(2026, 3), keyFor(2025, 7), examFile(titled(2023), F2.examDoc(titled(2023), [...examOfBank("s2"), NEW2[0]])), examFile(titled(2024), F2.examDoc(titled(2024), examOfBank("s3"))), examFile(words2.key, F2.keyDoc(words2.key, Array(5).fill(0)))];
    await page.setInputFiles("#mFiles", all);
    await until("three groups", async () => (await page.isVisible("#addFilesForm")) && (await page.locator("#prep section").count()) === 3);
    assert.deepStrictEqual(await statsNow(), ["1", "4", "7"]);
    assert.strictEqual(await rows.count(), 5);
    assert.deepStrictEqual(await kept2(mine), was, "something went in before it was pressed");
    await note(page);
    // The key that names no exam is for the one the person says, and an exam can be taken off and be told to be another.
    const loose = page.locator('.mexam:has(select[data-mto] > option[value=""])');
    await loose.locator("summary").click();
    await loose.locator("[data-mto]").selectOption("s3");
    await until("nothing new in the key", async () => (await page.locator('.mexam:has(select[data-mto] > option[value=""])').count()) === 0);
    // A menu shows what was picked before the page is drawn again. Once it is, its option is marked and only its exam is open.
    const drawnAs = async (v) => (await page.locator(".mexam[open]").count()) === 1 && (await page.locator(`.mexam[open] [data-mto] option[value="${v}"][selected]`).count()) === 1;
    await rows.first().locator("summary").click();
    await rows.first().locator("[data-mto]").selectOption("mixed");
    await until("of no known exam", () => drawnAs("mixed"));
    await page.locator(".mexam[open] [data-mto]").selectOption("new");
    await until("a new exam again", () => drawnAs("new"));
    await page.locator(".mexam[open] [data-mout]").check();
    await until("left out", async () => (await statsNow())[0] === "0");
    await page.locator(".mexam[open] [data-mout]").uncheck();
    await until("in again", async () => (await statsNow())[0] === "1");
    const add = async () => { await page.click("#addFilesForm [type=submit]"); await until("the report", async () => (await page.evaluate(() => location.hash)) === "#prep/" + mine + "/made" && (await page.locator("#stats .stat").count()) === 3); };
    await add();
    await note(page);
    const now = await kept2(mine), old = Object.keys(was.q.questions), plain = ({ has, g, ...q }) => q;
    assert.strictEqual(Object.keys(now.q.questions).length, old.length + 4);
    for (const k of old) assert.deepStrictEqual(plain(now.q.questions[k]), plain(was.q.questions[k]));
    for (const [k, a] of Object.entries(was.a)) assert.deepStrictEqual(now.a[k], a);
    assert.strictEqual(Object.keys(now.a).length, Object.keys(was.a).length + 7 + 3);
    assert.deepStrictEqual(now.q.topics, was.q.topics);
    assert.strictEqual(JSON.stringify(await practised()), done, "what was practised changed");
    await undo();
    await until("as it was", async () => isDeepStrictEqual(await kept2(mine), was));
    // The same files again add the same, and once more nothing.
    for (const again of [false, true]) {
      await at("#prep/" + mine + "/addfiles");
      await until("the files once more", () => page.locator("#mFiles").count());
      await page.setInputFiles("#mFiles", all.slice(0, 5));
      await until("what's in them", () => page.isVisible("#addFilesForm"));
      if (!again) await add();
      else assert.deepStrictEqual([await statsNow(), await page.locator("#addFilesForm [type=submit]").count()], [["0", "0", "0"], 0]);
    }
    assert.deepStrictEqual(await kept2(mine), now);
    await dropBank(mine);
    await at("#prep/" + bank + "/go");
    await until("practice", () => page.locator(".opts, .pend").first().isVisible());
  });
  it("lists what's unclear in a bank that was there already, and a saved sitting's only after its mock", async () => {
    const file = structuredClone(BANK.questions), answers = structuredClone(BANK.answers), left = () => page.locator("[data-check]").count(), about = async () => (await practised())["b:" + mine];
    for (const [k, why] of [["s3-1", "marks"], ["s2-1", "clash"], ["s1-2", "fit"], ["s4-2", "marks"]]) file.questions[k].doubt = [why];
    answers.answers["s3-1"].given[0].pick = [0, 1];
    file.info.bank.name += " 2";
    const claudes = { "s3-1": { pick: [1], text: "Most of the air is nitrogen.", sure: "sure", doubt: "Oxygen is marked too, and it's only a fifth." }, "s1-2": { text: "None of them, as it's written.", doubt: "It doesn't say when." } };
    await at("#prep/open");
    await until("the files", () => page.locator("#bFiles").count());
    await page.setInputFiles("#bFiles", [jsonFile("q.json", file), jsonFile("a.json", answers), jsonFile("m.json", { material: { docs: {}, parts: {}, terms: {} }, proposals: { me: {}, claude: claudes, whys: {} } })]);
    await until("the bank", async () => (await page.isVisible(".go3")) && (await title()) === file.info.bank.name);
    const mine = await page.evaluate(() => location.hash.split("/")[1]), here = () => page.evaluate(() => location.hash);
    await at("#prep/" + mine + "/set");
    await at("#prep/" + mine + "/exam/s4");
    await until("the exam's page", () => page.isVisible("#takeForm"));
    await page.click(".swl:has(#xSave)");
    await until("saved for a mock", async () => (await about()).saved.s4);
    await at("#prep/" + mine + "/check");
    await until("all but the saved one", async () => (await left()) === 3);
    await note(page);
    const card = (k) => page.locator(`[data-check="${k}"]`);
    // The same topics and sort as the list of questions, for only the topics that have something to check.
    const order = () => page.locator("[data-check]").evaluateAll((a) => a.map((x) => x.dataset.check).join()), row = (n) => page.locator(".menu [role=option]").nth(n), shut = async () => { await page.keyboard.press("Escape"); await until("the menu closed", async () => !(await page.locator(".menu").count())); };
    assert.strictEqual(await order(), "s3-1,s2-1,s1-2");
    await page.click("#cTopic");
    assert.strictEqual(await page.locator(".menu [role=option]").count(), 3);
    await row(0).click();
    await until("none, and why", async () => !(await left()) && /No topic is checked|אף נושא לא מסומן/.test(await text("#cRows .empty")));
    await row(1).click();
    await until("one topic's", async () => (await order()) === "s3-1,s2-1");
    await row(2).click();
    await until("both topics'", async () => (await left()) === 3);
    await shut();
    await page.click("#cSort");
    await row(1).click();
    await row(0).click();
    await until("the most asked first", async () => (await order()) === "s3-1,s1-2,s2-1" && /Most asked|הנפוצות קודם/.test(await text("#cCount")));
    await note(page);
    await row(2).click();
    await row(1).click();
    await until("by topic", async () => (await order()) === "s3-1,s2-1,s1-2");
    await row(0).click();
    await row(2).click();
    await until("recent again", async () => !/·/.test(await text("#cCount")));
    await shut();
    // Once a topic has nothing left to check, the others show.
    await page.click("#cTopic");
    await row(1).click();
    await until("the other topic's", async () => (await order()) === "s1-2");
    await shut();
    await card("s1-2").locator("[data-prep=cok]").click();
    await until("the rest", async () => (await order()) === "s3-1,s2-1");
    await undo();
    await until("three again", async () => (await left()) === 3);
    assert.strictEqual(await card("s4-2").count(), 0, "a question of the saved sitting shows");
    assert.ok(await card("s3-1").locator("details:not([open])").count(), "the marks aren't covered");
    assert.ok(!(await card("s3-1").locator(".given").first().isVisible()));
    await card("s3-1").locator("summary").click();
    await until("the marks beside Claude's answer", async () => (await card("s3-1").locator(".given:visible").count()) === 2 && (await card("s3-1").locator(".unsure").innerText()).includes("only a fifth"));
    await note(page);
    assert.ok(!/two different answers|שתי תשובות/.test(await card("s2-1").innerText()), "why it's unsure shows before the answers do");
    await card("s3-1").locator("[data-prep=cok]").click();
    await until("two left", async () => (await left()) === 2 && !(await card("s3-1").count()));
    // Fixing its words keeps its answer and how it was written.
    await card("s2-1").locator("a[href*='/add/']").click();
    await until("the form", async () => !!(await page.inputValue("#aText")));
    assert.strictEqual(await page.locator("[data-opt]").count(), file.questions["s2-1"].o.length);
    await page.fill("#aText", file.questions["s2-1"].t + " 2");
    await page.click("#addForm [type=submit]");
    await until("one left", async () => /check$/.test(await here()) && (await left()) === 1);
    await at("#prep/" + mine + "/q/s2-1");
    await until("its answer", () => page.locator("#prep details").count());
    // The exam has all of its questions, and then its unclear one is asked about.
    await at("#prep/" + mine + "/exam/s4");
    await until("its form", () => page.isVisible("#takeForm"));
    await page.click("#takeForm [value=start]");
    await sure(page, true);
    await until("every question", async () => (await page.locator(".qcard").count()) === Object.values(file.questions).filter((q) => q.s === "s4").length);
    await page.click("[data-prep=mend]");
    await sure(page, true);
    await until("the sitting no longer saved", async () => !(await about()).saved.s4);
    await at("#prep/" + mine + "/check");
    await until("its unclear one", async () => (await card("s4-2").count()) === 1 && (await left()) === 2);
    await at("#prep/" + mine + "/set");
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("the bank gone", async () => !(await about()) || !(await here()).includes(mine));
  });
  it("keeps questions from no known exam apart, guesses only where another exam asked the same, and leaves the rest to the person", async () => {
    const F = require("./fixtures/exam-files.js"), EN = F.EN.slice(0, 4), lines = (list) => list.flatMap(([t, o], i) => [`${i + 1}. ${t}`, ...o.map((x, n) => "ABCD"[n] + ". " + x)]), file = (name, all) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(F.docx(all)) });
    const own = (words) => [0, 1, 2].map((n) => [words + " " + n + "?", ["One", "Two", "Three", "Four"]]);
    await at("#prep/new");
    await until("the form", () => page.isVisible("#nName"));
    await page.fill("#nName", "Loose ones");
    await page.setInputFiles("#mFiles", [file("all.docx", ["Weather 2023, first sitting", ...lines(own("Rain")), "Weather 2024, first sitting", ...lines(EN)]), file("practice.docx", lines([EN[0], ...own("Fog")])), file("extra.docx", lines(own("Snow")))]);
    await until("the exams, and two files to ask about", async () => (await page.locator("[data-mfrom]").count()) === 2 && (await page.locator(".mexam").count()) === 4);
    await page.locator("label:has(> span:has-text('practice')) [data-mfrom]").selectOption("mixed");
    await until("chosen", async () => (await page.locator("label:has(> span:has-text('practice')) [data-mfrom]").inputValue()) === "mixed");
    const to = await page.locator("label:has(> span:has-text('extra')) [data-mfrom] option").evaluateAll((all) => all.find((o) => o.textContent.includes("2023")).value);
    await page.locator("label:has(> span:has-text('extra')) [data-mfrom]").selectOption(to);
    await until("two exams", async () => (await page.locator("#stats .stat b").first().textContent()) === "2");
    await note(page);
    await page.click("#makeForm [type=submit]");
    await until("its topics", async () => /topics$/.test(await page.evaluate(() => location.hash)));
    const mine = await page.evaluate(() => location.hash.split("/")[1]), bankFile = () => page.evaluate(async (id) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), rec = await new Promise((r) => { const a = db.transaction("banks").objectStore("banks").get(id); a.onsuccess = () => r(a.result); }); db.close(); return rec.q; }, mine);
    const loose = async () => Object.entries((await bankFile()).questions).filter(([, q]) => q.s === "s0"), [[k, first]] = (await loose()).filter(([, q]) => q.maybe);
    assert.deepStrictEqual([(await loose()).length, first.t, first.maybe.why], [4, EN[0][0], "same"]);
    await at("#prep/" + mine + "/exams");
    await until("two exams and the note", async () => (await page.locator("#prep .prow").count()) === 2 && (await page.isVisible("#prep a[href$='/check']")));
    await page.click("#prep a[href$='/check']");
    await until("the guess", () => page.isVisible("[data-placed]"));
    await note(page);
    await page.click("[data-prep=cloose]");
    await until("left unknown", async () => !(await loose()).some(([, q]) => q.maybe));
    await undo();
    await until("asked again", () => page.isVisible("[data-placed]"));
    for (const n of [0, 1]) { const s = page.locator("[data-placed]"), v = await s.inputValue(); await s.selectOption(n ? first.maybe.s : (await s.locator("option").evaluateAll((all, was) => all.map((o) => o.value).find((x) => x !== was), v))); }
    await page.click("[data-prep=cplace]");
    await until("one copy", async () => (await loose()).length === 3 && !(await bankFile()).questions[k]);
    // The person can also say it on the question's own form.
    const [[other]] = await loose();
    await at("#prep/" + mine + "/add/" + other);
    await until("its form", () => page.isVisible("#aExam"));
    await page.selectOption("#aExam", { index: 1 });
    await page.click("#addForm [type=submit]");
    await until("in that exam", async () => (await loose()).length === 2);
    await at("#prep/" + mine + "/set");
    await until("its settings", () => page.isVisible("[data-prep=bdrop]"));
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("the bank gone", async () => !(await practised())["b:" + mine]);
  });
  it("turns tasks off so only exam prep is left, keeps the tasks, and gives Settings' place back", async () => {
    const was = (await data()).items;
    await at("#prep/" + bank + "/stats");
    await until("the statistics", () => page.isVisible(".heat"));
    await at("#settings/features");
    await page.uncheck("[data-feature=tasks]");
    await until("kept", async () => (await data()).meta.prefs.features.tasks === false);
    assert.ok(await page.isDisabled("[data-feature=practice]"));
    await at("");
    await until("where it was", async () => (await page.evaluate(() => location.hash)) === "#prep/" + bank + "/stats");
    assert.ok((await page.isHidden("#tabs")) && (await page.isHidden("#list")) && (await page.isHidden("#tools")));
    await page.reload();
    await until("still there", () => page.isVisible(".heat"));
    await at("");
    await until("the bank, not the tasks", () => page.isVisible(".go3"));
    await at("#settings/features");
    await page.check("[data-feature=tasks]");
    await at("");
    await until("the bar", () => page.isVisible("#tabs"));
    assert.deepStrictEqual((await data()).items, was);
    await tab("today");
    await until("the tasks", () => page.isVisible("#list"));
    assert.ok(await page.isHidden("#prep"));
  });
  it("says why it can't connect: no token, a refused one, no network, a wrong or public repo", async () => {
    await at("#settings/sync");
    const tryIt = async (what, token, repo) => {
      await page.fill("#ghToken", token);
      await page.fill("#ghRepo", repo);
      const was = await text("#ghMsg");
      await page.click("#ghGo");
      await until(what, async () => !(await page.isDisabled("#ghGo")) && (await text("#ghMsg")) && (await text("#ghMsg")) !== was);
      assert.ok(await page.isVisible("#syncOff"), what);
    };
    for (const n of [1, 2, 3]) await page.click(`[data-page]:not([hidden]) [data-setup="${n}"]`);
    await until("the form", () => page.isVisible("#ghRepo"));
    await tryIt("no token", "", "data");
    github.refuse = true;
    await tryIt("refused", TOKEN, "data");
    github.refuse = false;
    github.online = false;
    await tryIt("no network", TOKEN, "data");
    github.online = true;
    await tryIt("wrong repo", TOKEN, "other");
    github.isPrivate = false;
    await tryIt("public repo", TOKEN, "data");
    github.isPrivate = true;
  });
  it("connects and sends every task", async () => {
    await page.fill("#ghToken", TOKEN);
    await page.fill("#ghRepo", "me/data");
    await page.click("#ghGo");
    await until("synced", async () => / ok/.test(await mode()));
    assert.strictEqual(await page.inputValue("#ghToken"), "");
    assert.deepStrictEqual(github.tasks("items"), (await data()).items);
  });
  let phone, third, camera;
  it("connects a second device from the QR code on the screen", async () => {
    await page.click("#ghShare");
    const png = PNG.sync.read(await page.locator("#shareQr").screenshot());
    const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    assert.ok(code, "no QR code could be read off the screen");
    assert.strictEqual(code.data, await page.inputValue("#shareLink"));
    // Only Chromium lets a test read the clipboard.
    if (BROWSER === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.click("#shareCopy");
    await until("copied", () => text("#shareMsg"));
    if (BROWSER === "chromium") assert.strictEqual(await page.evaluate(() => navigator.clipboard.readText()), code.data);
    phone = await device(PHONE, "");
    await phone.goto(code.data);
    await until("the link read", async () => (await phone.inputValue("#ghToken")) === TOKEN);
    assert.ok(!(await phone.evaluate(() => location.href)).includes("github_"), "the token is still in the address");
    assert.ok(await phone.isVisible("#syncOff"), "it connected without being asked");
    await phone.click("#ghGo");
    await until("synced", async () => / ok/.test(await mode(phone)));
    assert.deepStrictEqual((await data(phone)).items, (await data()).items);
  });
  // No step for the phone: this device is a browser here, with a made-up camera.
  if (!android) it("connects a third device with Scan the code, past a refusal and a wrong code", async () => {
    await page.evaluate(() => { document.getElementById("shareQr").innerHTML = window.Keel.qr.svg("https://example.com/", { size: 220 }); });
    const shots = [await page.locator("#shareQr").screenshot()];
    await page.click("#ghShare");
    await page.click("#ghShare");
    shots.push(await page.locator("#shareQr").screenshot());
    const film = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "task-center-")), "camera.y4m");
    fs.writeFileSync(film, filmOf(shots.map((x) => PNG.sync.read(x))));
    // The full browser: the headless-only build has no camera support.
    camera = await chromium.launch({ channel: "chromium", args: ["--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + film] });
    third = await device({ width: 390, height: 844 }, "", camera);
    await third.goto(base + "#settings/sync");
    await third.click("[data-page=ask] [data-setup=scan]");
    await third.click("#scanGo");
    await until("told the camera is refused", () => third.locator("#scanMsg.bad").count());
    assert.ok(await third.isVisible("#scanGo"));
    await third.context().grantPermissions(["camera"]);
    await third.click("#scanGo");
    await until("the camera's picture", () => third.evaluate(() => document.getElementById("scanVideo").videoWidth > 0));
    await note(third);
    await third.click("#scanStop");
    assert.ok(await third.evaluate(() => !document.getElementById("scanVideo").srcObject), "the camera is still on");
    await third.click("#scanGo");
    await until("told it's the wrong code", () => third.locator("#scanMsg.bad").count());
    await until("the right code", async () => (await third.inputValue("#ghToken")) === TOKEN);
    assert.ok(await third.evaluate(() => !document.getElementById("scanVideo").srcObject), "the camera is still on");
    assert.ok(await third.isVisible("#syncOff"), "it connected without being asked");
    if (process.env.PICTURES) await third.screenshot({ path: path.join(process.env.PICTURES, name + "-scanned.png") });
    await third.click("#ghGo");
    await until("synced", async () => / ok/.test(await mode(third)));
    assert.deepStrictEqual((await data(third)).items, (await data()).items);
  });
  it("brings a tick from one device to the other", async () => {
    await at("", phone);
    // Today has the sorting too, folded away on a phone.
    await phone.click("#filt");
    assert.ok(await phone.isVisible("#sortA"));
    await phone.click("#filt");
    assert.strictEqual(await phone.isVisible("#sortA"), false);
    await phone.click("input[data-id=o1]");
    await until("the tick on GitHub", () => github.tasks("ticks").o1);
    await page.click("#ghNow");
    await until("the tick here", async () => (await data()).ticks.o1);
  });
  it("brings a question bank to the other device, with its answers and picture in files apart", async () => {
    const dir = "banks/" + bank + "/", read = (f) => github.files()[dir + f];
    await until("the bank on GitHub", () => read("questions.json"));
    assert.ok(!/"given"/.test(read("questions.json")) && /"given"/.test(read("answers.json")) && read("pictures/map.png") !== undefined);
    await phone.click("#ghNow").catch(() => {});
    await at("#prep/" + bank, phone);
    await until("the bank there", () => phone.isVisible(".go3"));
    await at("", phone);
    await phone.click(".tab[data-tab=today]");
  });
  // What a Claude session would push for the invented exams, in the shape INSTRUCTIONS.md asks for.
  const EXAM = require("./fixtures/exam-files.js"), asFile = (name, bytes) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });
  const claudeBank = (sits, more = {}) => ({
    questions: { info: { bank: { name: "x", format: 1 } }, sittings: Object.fromEntries(sits.map((s) => [s, { name: "x" }])), topics: {}, questions: Object.fromEntries(sits.flatMap((s) => EXAM.EN.slice(0, 3).map(([t, o], i) => [s + "-" + (i + 1), { s, n: i + 1, t, o }]))), ...more },
    answers: { answers: Object.fromEntries(sits.map((s) => [s + "-1", { given: [{ from: "official", pick: [EXAM.EN[0][2]] }] }])) },
  });
  const chooseExams = async (name) => {
    await at("#prep/new");
    await until("the form", () => page.isVisible("#nName"));
    await page.fill("#nName", name);
    await page.setInputFiles("#mFiles", [asFile("Weather 2024 first sitting.pdf", EXAM.enPdf()), asFile("Weather 2024 first sitting key.docx", EXAM.enKey()), asFile("notes 2022.txt", "A page of words.")]);
    await until("the exams", () => page.isVisible("#makeForm"));
  };
  const hashNow = () => page.evaluate(() => location.hash), sentBranch = () => Object.keys(github.branches).find((b) => b.startsWith("exams-"));
  it("gives exam files to Claude through the private repo, takes its bank in, and asks before deleting them", async () => {
    await at("#settings/prep");
    await page.click("#byRepo");
    await chooseExams("Repo exams");
    // It can still be made here.
    await note(page);
    await page.click("[data-prep=mhere]");
    await until("the button for this device", async () => !(await page.locator("#mSyll").count()) && (await page.isVisible("#makeForm [type=submit]")));
    await page.click("[data-prep=mother]");
    await chooseExams("Repo exams");
    // What the app found no questions in stays out until it's put on, and then Claude gets it.
    const other = page.locator(".mexam").nth(1);
    await other.locator("summary").click();
    await other.locator("[data-mout]").uncheck();
    await until("two exams", async () => (await page.locator("#stats .stat b").first().textContent()) === "2");
    await page.setInputFiles("#mSyll", [asFile("syllabus.docx", EXAM.syllabus())]);
    await until("its name", async () => /syllabus\.docx/.test(await text("#makeForm")));
    await note(page);
    await page.click("#makeForm [type=submit]");
    await until("the wait", async () => /\/wait$/.test(await hashNow()));
    const id = (await hashNow()).split("/")[1], branch = sentBranch(), sent = github.on(branch);
    assert.deepStrictEqual(Object.keys(sent).sort(), ["INSTRUCTIONS.md", "bank.js", "check.js", "files/01.pdf", "files/02.docx", "files/03.txt", "read/01.txt", "read/02.txt", "read/03.txt", "syllabus.docx"]);
    assert.ok(/What measures wind speed/.test(sent["read/01.txt"]) && Buffer.compare(Buffer.from(sent["files/01.pdf"]), Buffer.from(EXAM.enPdf())) === 0);
    assert.ok(!Object.keys(github.files()).some((f) => /INSTRUCTIONS|files\//.test(f)), "the branch that syncs has none of it");
    const link = new URL(await page.getAttribute("#cGo", "href"));
    assert.deepStrictEqual([link.origin + link.pathname, link.searchParams.get("repo"), link.searchParams.get("branch")], ["https://claude.ai/code/new", "me/data", branch]);
    await page.click("[data-prep=clook]");
    await until("nothing yet", async () => !!(await text("#cMsg")).trim());
    // A bank that tells an answer is refused, on whatever branch it is.
    const dir = "banks/" + id + "/", push = (b, more = {}) => github.pushTo(branch, "claude/some-name", { [dir + "questions.json"]: JSON.stringify(b.questions), [dir + "answers.json"]: JSON.stringify(b.answers), ...more });
    const bad = claudeBank(["s1"]);
    bad.questions.questions["s1-1"].answer = 1;
    push(bad, { [dir + "report.json"]: '{"done":true}' });
    await page.click("[data-prep=clook]");
    await until("told why", () => page.isVisible("[data-prep=cbad]"));
    await page.evaluate(() => { navigator.clipboard.writeText = async (s) => { window.copied = s; }; });
    await page.click("[data-prep=cbad]");
    assert.match(await page.evaluate(() => window.copied), /s1-1 has answer/);
    // Half of it is in, and the person takes that.
    const half = claudeBank(["s1"]);
    half.questions.questions["s1-2"].t = "Which cloud brings lightning?";
    push(half, { "pages/s1-2.jpg": "x" });
    await page.click("[data-prep=clook]");
    await until("one of two", () => page.isVisible("[data-prep=ctake]"));
    await note(page);
    await page.click("[data-prep=cstop]");
    await sure(page, false);
    assert.ok(github.branches[branch]);
    await page.click("[data-prep=ctake]");
    await until("the report", async () => /\/made$/.test(await hashNow()) && (await page.isVisible("[data-prep=cdel]")));
    const got = JSON.parse(await page.evaluate(async (id) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), rec = await new Promise((r) => { const a = db.transaction("banks").objectStore("banks").get(id); a.onsuccess = () => r(a.result); }); return JSON.stringify(rec.q); }, id));
    assert.deepStrictEqual(Object.values(got.questions).map((q) => [q.doubt, q.has]), [[undefined, ["official"]], [["words"], undefined], [undefined, undefined]]);
    assert.strictEqual(got.info.bank.name, "Repo exams");
    // Files, repo and maximum: three sizes, and nothing goes before it's said so.
    await until("the sizes", async () => /38/.test(await text("#prep")) && /10 GB/.test(await text("#prep")));
    await note(page);
    await page.click("[data-prep=ckept]");
    await until("the bank", async () => (await hashNow()) === "#prep/" + id);
    assert.ok(github.branches[branch]);
    await at("#prep/" + id + "/set");
    await page.click("#prep a[href$='/files']");
    await page.click("[data-prep=cdel]");
    await until("both branches gone", () => !Object.keys(github.branches).length);
    await until("the bank again", async () => (await hashNow()) === "#prep/" + id);
    assert.ok(!(await page.locator("#prep a[href$='/files']").count()));
    // Another one, finished while the app is on another page.
    await chooseExams("Second");
    await page.click("#makeForm [type=submit]");
    await until("the wait again", async () => /\/wait$/.test(await hashNow()));
    const next = (await hashNow()).split("/")[1], b = claudeBank(["s1"], { topics: { t1: { name: "Wind", n: 1 } } });
    await at("#prep/banks");
    await until("it's on the list", () => page.isVisible(`#prep a[href="#prep/${next}/wait"]`));
    github.pushTo(sentBranch(), sentBranch(), { ["banks/" + next + "/questions.json"]: JSON.stringify(b.questions), ["banks/" + next + "/answers.json"]: JSON.stringify(b.answers), ["banks/" + next + "/report.json"]: JSON.stringify({ done: true, agreed: { topics: [3, 3], repeats: [0, 0] } }) });
    await page.click(`#prep a[href="#prep/${next}/wait"]`);
    await page.click("[data-prep=clook]");
    await until("its report", async () => /\/made$/.test(await hashNow()) && (await page.isVisible("[data-prep=cdel]")));
    await page.click("[data-prep=cdel]");
    await until("nothing left", async () => !Object.keys(github.branches).length && (await hashNow()) === "#prep/" + next);
    for (const k of [id, next]) {
      await at("#prep/" + k + "/set");
      await until("its settings", () => page.isVisible(`[data-prep=bdrop][data-v="${k}"]`));
      await page.click("[data-prep=bdrop]");
      await sure(page, true);
      await until("the list", async () => (await hashNow()) === "#prep/banks");
    }
  });
  // What Claude pushes for the new exam: its questions, a key, and topics by the names it was given and one of its own.
  const claudeAdds = (topicName) => ({
    questions: { info: { bank: { name: "x", format: 1 } }, sittings: { s1: { name: "x" } }, topics: { t1: { name: topicName, n: 1 }, t2: { name: "Tools", n: 2 } }, questions: Object.fromEntries(NEW2.map(([t, o], i) => ["s1-" + (i + 1), { s: "s1", n: i + 1, t, o, topic: i ? "t1" : "t2" }])) },
    answers: { answers: { "s1-1": { given: [{ from: "official", pick: [0] }] } } },
  });
  const askToAdd = async (mine) => {
    await at("#prep/" + mine + "/addfiles");
    await until("the files", () => page.locator("#mFiles").count());
    await page.setInputFiles("#mFiles", [newExam(), keyFor(2025, 7)]);
    await until("what's in them", () => page.isVisible("#addFilesForm"));
  };
  it("gives only the new exams to Claude for a bank that's there, and what it makes joins the bank", async () => {
    const mine = await copyBank(" 5"), was = await kept2(mine), first = Object.values(was.q.topics)[0].name;
    await askToAdd(mine);
    await note(page);
    await page.click("#addFilesForm [type=submit]");
    await until("the wait", async () => /\/wait$/.test(await hashNow()));
    const id = (await hashNow()).split("/")[1], branch = sentBranch(), sent = github.on(branch);
    assert.notStrictEqual(id, mine);
    assert.deepStrictEqual(Object.keys(sent).filter((f) => f.startsWith("files/")), ["files/01.docx"], "a file that has nothing for Claude went out");
    assert.ok(sent["INSTRUCTIONS.md"].includes(first), "it isn't told the topics");
    // The key was for an exam that's there, so its answers are in at once.
    const mid = await kept2(mine);
    assert.strictEqual(Object.keys(mid.a).length, Object.keys(was.a).length + 7);
    await at("#prep/" + mine);
    await until("on their way", () => page.isVisible(`#prep a[href="#prep/${id}/wait"]`));
    await note(page);
    await page.click(`#prep a[href="#prep/${id}/wait"]`);
    const b = claudeAdds(first), dir = "banks/" + id + "/";
    github.pushTo(branch, "claude/some-name", { [dir + "questions.json"]: JSON.stringify(b.questions), [dir + "answers.json"]: JSON.stringify(b.answers), [dir + "report.json"]: '{"done":true}' });
    await page.click("[data-prep=clook]");
    await until("the report", async () => (await hashNow()) === "#prep/" + mine + "/made");
    await note(page);
    const now = await kept2(mine), added = Object.entries(now.q.questions).filter(([k]) => !was.q.questions[k]);
    assert.strictEqual(added.length, 3);
    for (const k of Object.keys(was.q.questions)) assert.strictEqual(now.q.questions[k].t, was.q.questions[k].t);
    // It goes by the bank's own topics, and one Claude made up isn't added.
    assert.deepStrictEqual(now.q.topics, was.q.topics);
    assert.ok(added.filter(([, q]) => q.topic && now.q.topics[q.topic].name === first).length >= 2, "its topics were lost");
    assert.strictEqual(now.q.info.bank.name, was.q.info.bank.name);
    await at("#prep/" + mine);
    await page.click(`#prep a[href="#prep/${id}/files"]`);
    await page.click("[data-prep=cdel]");
    await until("the branches gone", () => !Object.keys(github.branches).length);
    // Sent and then stopped, the bank stays as it is.
    await at("#prep/" + mine + "/addfiles");
    await until("the files", () => page.locator("#mFiles").count());
    await page.setInputFiles("#mFiles", [examFile(titled(2021), F2.examDoc(titled(2021), NEW2))]);
    await until("what's in it", () => page.isVisible("#addFilesForm"));
    const before = await kept2(mine);
    await page.click("#addFilesForm [type=submit]");
    await until("the wait again", async () => /\/wait$/.test(await hashNow()));
    await page.click("[data-prep=cstop]");
    await sure(page, true);
    await until("back at the bank", async () => (await hashNow()) === "#prep/" + mine);
    assert.deepStrictEqual(await kept2(mine), before);
    assert.ok(!(await page.locator("#prep a[href$='/wait']").count()));
    await dropBank(mine);
  });
  it("asks Claude for proposed answers through the private repo, without the supplied ones, and takes them in", async () => {
    const page1 = "#prep/" + bank + "/claude", askBranch = () => Object.keys(github.branches).find((b) => b.startsWith("proposals-")), props = async () => JSON.parse(await page.evaluate(async (k) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }); return JSON.stringify(await new Promise((r) => { const a = db.transaction("answers").objectStore("answers").get(k); a.onsuccess = () => r((a.result || { a: { claude: {} } }).a.claude); })); }, bank + "/proposals"));
    await at("#prep/" + bank);
    await page.click("#prep .prow[href$='/claude']");
    await until("the page", () => page.isVisible("[data-prep=apfew]"));
    await note(page);
    await page.click("[data-prep=apfew]");
    await until("the wait", () => page.isVisible("#propsGo"));
    const branch = askBranch(), sent = github.on(branch), asked = Object.keys(JSON.parse(sent["questions.json"]).questions);
    assert.strictEqual(asked.length, 5);
    assert.ok(asked.every((k) => !(BANK.questions.questions[k].has || []).length), "a question with a supplied answer went out");
    assert.ok(!/"(given|has|from)"/.test(sent["questions.json"]) && !sent["answers.json"], "a supplied answer went out");
    assert.ok(Object.keys(sent).includes("check.js") && JSON.parse(sent["material.json"]).docs.d1);
    assert.strictEqual(new URL(await page.getAttribute("#propsGo", "href")).searchParams.get("branch"), branch);
    await page.click("[data-prep=aplook]");
    await until("nothing yet", async () => !!(await text("#propsMsg")).trim());
    const push = (claude, done) => github.pushTo(branch, "claude/some-name", { "proposals.json": JSON.stringify({ done, claude }) }), one = { text: "A cold front.", sure: "likely" };
    push({ [asked[0]]: { ...one, pick: [9] } }, true);
    await page.click("[data-prep=aplook]");
    await until("told why not", async () => /proposes nothing/.test(await text("#propsMsg")));
    assert.deepStrictEqual(await props(), {});
    // Two of five are in, and the person takes those.
    push({ [asked[0]]: { ...one, pick: [0] }, [asked[1]]: { ...one, pick: [0] }, "s3-3": { ...one, pick: [0] } }, false);
    await page.click("[data-prep=aplook]");
    await until("two of five", () => page.isVisible("[data-prep=aptake]"));
    await note(page);
    await page.click("[data-prep=aptake]");
    await until("the branches gone", () => !Object.keys(github.branches).length);
    assert.deepStrictEqual(Object.keys(await props()).sort(), asked.slice(0, 2).sort(), "something nobody asked for came in");
    await at("#prep/" + bank + "/q/" + asked[0]);
    await until("covered", () => page.isVisible("[data-prep=reveal]"));
    await page.click("[data-prep=reveal]");
    await until("the proposal", () => page.isVisible(".prop[data-by=claude]"));
    await at(page1);
    await page.click("[data-prep=apall]");
    await until("the wait again", () => page.isVisible("[data-prep=apstop]"));
    await page.click("[data-prep=apstop]");
    await sure(page, true);
    await until("stopped", async () => !askBranch() && (await page.isVisible("[data-prep=apdrop]")));
    await page.click("[data-prep=apdrop]");
    await until("none left", async () => !Object.keys(await props()).length);
    // An unsure question is asked about although it has an answer. What its file marks goes in a file of its own.
    const file = structuredClone(BANK.questions);
    file.questions["s3-3"].doubt = ["marks"];
    file.info.bank.name += " 3";
    await at("#prep/open");
    await until("the files", () => page.locator("#bFiles").count());
    await page.setInputFiles("#bFiles", [jsonFile("q.json", file), jsonFile("a.json", BANK.answers)]);
    await until("the bank", async () => (await page.isVisible(".go3")) && (await title()) === file.info.bank.name);
    const third = await page.evaluate(() => location.hash.split("/")[1]);
    await at("#prep/" + third + "/check");
    await page.click("#prep .prow[href$='/claude']");
    await until("only the unsure", () => page.isVisible("[data-prep=apunsure]"));
    await note(page);
    await page.click("[data-prep=apunsure]");
    await until("the wait", () => page.isVisible("#propsGo"));
    const own = askBranch(), went = github.on(own);
    assert.deepStrictEqual([Object.keys(JSON.parse(went["questions.json"]).questions), Object.keys(JSON.parse(went["marks.json"]))], [["s3-3"], ["s3-3"]]);
    assert.ok(!/"(given|has|from)"/.test(went["questions.json"]));
    github.pushTo(own, "claude/another-name", { "proposals.json": JSON.stringify({ done: true, claude: { "s3-3": { pick: [1], text: "It lifts it.", sure: "likely", doubt: "Two of them are marked." } } }) });
    await page.click("[data-prep=aplook]");
    await until("it's in", () => !Object.keys(github.branches).length);
    await at("#prep/" + third + "/check");
    await until("its card", () => page.locator("[data-check] summary").isVisible());
    assert.ok(!(await page.locator(".unsure").isVisible()) && !(await page.locator("#prep .prow[href$='/claude']").count()));
    await page.click("[data-check] summary");
    await until("why", async () => (await page.locator(".unsure").innerText()).includes("Two of them"));
    await at("#prep/" + third + "/set");
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("the bank gone", async () => (await page.evaluate(() => location.hash)) === "#prep/banks");
  });
  it("reports mistakes in a term, an explanation and a proposal, has Claude check them, and uses, refuses and undoes", async () => {
    const reports = "#prep/" + bank + "/reports", kept = async () => Object.fromEntries(Object.entries((await data()).practice).filter(([k]) => k.startsWith("r:" + bank + ":")).map(([k, v]) => [k.slice(bank.length + 3), v]));
    const side = async (what) => JSON.parse(await page.evaluate(async (k) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }); return JSON.stringify(await new Promise((r) => { const a = db.transaction("answers").objectStore("answers").get(k); a.onsuccess = () => { db.close(); r((a.result || {}).a || {}); }; })); }, bank + "/" + what));
    const send = async (why, words) => { await until("the window", () => page.isVisible("#mistakeForm")); await page.check(`#mistakeForm [value=${why}]`); if (words) await page.fill("#mistakeText", words); await note(page); await page.click("#mistakeForm [type=submit]"); await until("it's closed", async () => !(await page.isVisible("#mistakeBox"))); };
    // What Claude explained and proposed comes from the repo, as another device or a session would leave it.
    const file = "banks/" + bank + "/proposals.json", had = JSON.parse(github.files()[file] || '{"me":{},"claude":{},"whys":{}}');
    github.push(file, JSON.stringify({ ...had, claude: { ...had.claude, "s5-3": { pick: [0], text: "It's the first.", sure: "likely" } }, whys: { ...had.whys, "s3-1": { text: "A barometer shows it.", by: "claude" } } }));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await until("what Claude wrote", async () => !!((await side("proposals")).whys || {})["s3-1"]);
    await at(reports);
    await until("nothing yet", () => page.isVisible("#prep .empty"));
    // A term, on the Terms page. Cancelled first, then taken back.
    await at("#prep/" + bank + "/terms");
    await until("the terms", () => page.isVisible("#tRows .tdet"));
    const row = "#tRows .tdet:has-text('Barometer')", inTerm = async () => { if (!(await page.isVisible(row + " .mdef"))) await page.click(row + " summary"); if (await page.isVisible(row + " [data-prep=cardshow]")) await page.click(row + " [data-prep=cardshow]"); await until("its dots", () => page.isVisible(row + " .tdots")); };
    await inTerm();
    await page.click(row + " .tdots select");
    await until("its menu", () => page.isVisible(".menu [value^='mistake|']"));
    assert.ok(await page.evaluate(() => { const box = [...document.querySelectorAll("#tRows .tdet[open] .mdef")][0], words = document.createRange(), d = box.querySelector(".tdots").getBoundingClientRect(); words.selectNodeContents(box.querySelector(".ftest > p")); return [...words.getClientRects()].every((w) => w.right <= d.left + 10 || w.left >= d.right - 10 || w.top >= d.bottom - 10); }), "the dots cover the definition");
    await shot("reports-menu");
    await page.click(".menu [value^='mistake|']");
    await until("the window", () => page.isVisible("#mistakeForm"));
    await shot("reports-window");
    await page.click("[data-prep=mistakeshut]");
    await until("it's closed", async () => !(await page.isVisible("#mistakeBox")));
    assert.deepStrictEqual(await kept(), {});
    await dots(row, "mistake");
    await send("course", "It isn't <b>how</b> we learned it, ולא ככה");
    await until("kept", async () => Object.keys(await kept()).length === 1);
    await undo();
    await until("not kept", async () => !Object.keys(await kept()).length);
    await inTerm();
    await dots(row, "mistake");
    await send("wrong", "Look at chapter 3");
    await until("it says so", () => page.isVisible(row + " a[href$='/reports']"));
    // An explanation, whose menu has Edit too, and a proposal.
    const reveal = async (k) => { await at("#prep/" + bank + "/q/" + k); await until("the question", () => page.isVisible(`#pNote[data-qn="${k}"]`)); if (await page.isVisible("[data-prep=reveal]")) await page.click("[data-prep=reveal]"); await until("its dots", () => page.isVisible(".prop .tdots")); };
    await reveal("s3-1");
    await dots(".prop", "propedit");
    await until("the form", () => page.isVisible("#propForm"));
    await page.click("#prep .pback");
    await reveal("s3-1");
    await dots(".prop", "mistake");
    await send("unclear");
    await reveal("s5-3");
    await dots(".prop[data-by=claude]", "mistake");
    await send("wrong");
    await until("three", async () => Object.keys(await kept()).length === 3);
    await at("#prep/" + bank);
    await page.click(`#prep .prow[href='${reports}']`);
    await until("the list", async () => (await page.locator("#prep .chg").count()) === 3);
    await note(page);
    await shot("reports-list");
    // One in an exam that's saved for later isn't shown, or sent.
    const saveFor = async (on) => { await at("#prep/" + bank + "/exam/s5"); await page.locator("[data-save=s5]").setChecked(on); await until("saved or not", async () => !!((await data()).practice["b:" + bank].saved || {}).s5 === on); await at(reports); };
    await saveFor(true);
    await until("only two", async () => (await page.locator("#prep .chg").count()) === 2);
    await saveFor(false);
    await until("three again", async () => (await page.locator("#prep .chg").count()) === 3);
    await page.click("#prep .chg:has-text('Barometer') [data-prep=mistakeback]");
    await until("taken back", async () => (await page.locator("#prep .chg").count()) === 2);
    await undo();
    await until("there again", async () => (await page.locator("#prep .chg").count()) === 3);
    // To Claude and back. Stopped once first.
    const branchNow = () => Object.keys(github.branches).find((b) => b.startsWith("reports-"));
    await page.click("[data-prep=mistakeask]");
    await until("the wait", () => page.isVisible("#mistakeGo"));
    await page.click("[data-prep=mistakestop]");
    await sure(page, true);
    await until("stopped", async () => !branchNow() && (await page.isVisible("[data-prep=mistakeask]")));
    await page.click("[data-prep=mistakeask]");
    await until("the wait again", () => page.isVisible("#mistakeGo"));
    await note(page);
    const branch = branchNow(), sent = github.on(branch), asked = JSON.parse(sent["reports.json"]).reports, [term] = Object.keys(asked).filter((k) => k.startsWith("t_"));
    assert.deepStrictEqual(Object.keys(asked).sort(), ["p_s5-3", term, "y_s3-1"]);
    assert.deepStrictEqual(asked[term].said, [{ why: "wrong", text: "Look at chapter 3" }]);
    assert.ok(asked["y_s3-1"].answer && !asked["p_s5-3"].answer && !sent["answers.json"], "the supplied answers that went out aren't the explained ones");
    // The check that Claude runs there works on what was sent.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reports-"));
    const checked = { [term]: { say: "It's the pressure of the air.", def: "It measures how hard the air presses.", from: Object.keys(JSON.parse(sent["material.json"]).parts).slice(0, 1) }, "y_s3-1": { say: "It fits chapter 3." }, "p_s5-3": { say: "It's the second.", pick: [1], text: "It's the second one." }, "t_d1-t999": { say: "Nobody asked." } };
    for (const [f, words] of Object.entries({ ...sent, "checked.json": JSON.stringify({ done: true, checked }) })) if (!f.includes("/")) fs.writeFileSync(path.join(dir, f), words);
    assert.match(execFileSync(process.execPath, ["check.js"], { cwd: dir, encoding: "utf8" }), /3 checked, 0 left\nNothing wrong found/);
    fs.rmSync(dir, { recursive: true });
    await page.click("[data-prep=mistakelook]");
    await until("nothing yet", async () => !!(await text("#mistakeMsg")).trim());
    const push = (its) => github.pushTo(branch, "claude/other-name", { "checked.json": JSON.stringify({ done: true, checked: its }) });
    push({ [term]: { def: "No reason." } });
    await page.click("[data-prep=mistakelook]");
    await until("told why not", async () => /doesn't say/.test(await text("#mistakeMsg")));
    push(checked);
    await page.click("[data-prep=mistakelook]");
    await until("all in, and the branches gone", async () => !Object.keys(github.branches).length && (await page.locator("[data-mistake]").count()) === 3);
    assert.ok(!(await page.locator("[data-mistake='p_s5-3'] .rfix").isVisible()), "an answer shows before it's asked for");
    await page.click("[data-mistake='p_s5-3'] summary");
    await note(page);
    await shot("reports-checked");
    // The term's correction, undone and used again. It's in the glossary too.
    const defNow = async () => (await side("material")).terms[term.slice(2)].def, first = await defNow();
    await page.click(`[data-mistake='${term}'] [data-prep=mistakeuse]`);
    await until("corrected", async () => (await defNow()) === checked[term].def && !(await kept())[term]);
    assert.ok(JSON.stringify((await side("material")).parts).includes(checked[term].def), "the glossary still has the old one");
    await undo();
    await until("as it was", async () => (await defNow()) === first && !!(await kept())[term].fix);
    await until("its buttons again", () => page.isVisible(`[data-mistake='${term}'] [data-prep=mistakeuse]`));
    await page.click(`[data-mistake='${term}'] [data-prep=mistakefine]`);
    await until("refused", async () => (await defNow()) === first && !(await kept())[term]);
    await page.click("[data-mistake='p_s5-3'] [data-prep=mistakeuse]");
    await until("another option", async () => (await side("proposals")).claude["s5-3"].pick[0] === 1);
    // No mistake was found, but it still looks wrong: it waits again, with what Claude said.
    await page.click("[data-mistake='y_s3-1'] [data-prep=mistake]");
    await send("wrong", "It's chapter 2");
    await until("waiting again", async () => { const r = (await kept())["y_s3-1"]; return r && !r.fix && r.said === "It fits chapter 3."; });
    await page.click("[data-prep=mistakeback]");
    await until("nothing left", async () => !Object.keys(await kept()).length && (await page.isVisible("#prep .empty")));
    // On a flashcard, once its other side shows.
    await at("#prep/" + bank + "/cards");
    await page.click("#prep a[href*='/cards/ch-'] >> nth=0");
    await until("a card", () => page.isVisible(".fc"));
    if (await page.isVisible("[data-prep=cardopen]")) await page.click("[data-prep=cardopen]");
    await until("its dots", () => page.isVisible(".fc .tdots"));
    await dots(".fc", "mistake");
    await send("unclear");
    await until("it says so", () => page.isVisible(".flinks a[href$='/reports']"));
    await undo();
    await until("not kept", async () => !Object.keys(await kept()).length);
    github.push(file, JSON.stringify(had));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await until("as before", async () => !((await side("proposals")).whys || {})["s3-1"]);
  });
  it("has Claude write new questions, keeps the ones a second Claude agrees on, and never counts them as real", async () => {
    const home = "#prep/" + bank + "/fresh", he = lang === "he", side = async () => JSON.parse(await page.evaluate(async (k) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }); return JSON.stringify(await new Promise((r) => { const a = db.transaction("answers").objectStore("answers").get(k); a.onsuccess = () => r((a.result || { a: { sets: {}, qs: {}, wait: {} } }).a); })); }, bank + "/fresh"));
    const about = async () => ((await data()).practice["b:" + bank] || {}).fresh || {}, branchNow = (start) => Object.keys(github.branches).find((b) => b.startsWith(start)), marksOf = async () => Object.keys((await data()).practice).filter((k) => k.startsWith("q:" + bank + ":new-"));
    const T = he ? { q: ["הטמפרטורה יורדת מהר והרוח משתנה. מה כנראה עבר?", "מטפס מתקשה לנשום בפסגה. למה?", "בלילה בהיר נהיה קר. מה חסר בשמיים?"], o: [["חזית חמה", "חזית קרה", "בריזה מהים", "סופת אבק"], ["האוויר דליל", "האוויר לח", "האוויר חם", "האוויר יבש"], ["עננים", "כוכבים", "ירח", "ציפורים"]] } : { q: ["A thermometer falls six degrees within an hour and the wind turns. What passed?", "A climber is short of breath near the top. Why?", "A clear night turns cold. What was missing overhead?"], o: [["A warm front", "A cold front", "A sea breeze", "A dust storm"], ["The air is thin", "The air is damp", "The air is warm", "The air is dry"], ["Clouds", "Stars", "A moon", "Birds"]] };
    const made = (n, topic, pick, part) => ({ topic, t: T.q[n], o: T.o[n], pick, text: he ? "כך כתוב בחומר." : "The material says so.", wrong: T.o[n].map((_, i) => (i === pick ? "" : he ? "זה לא קורה כך." : "That isn't how it goes.")), from: [part] });
    await at("#prep/" + bank);
    await page.click("#prep .prow[href$='/fresh']");
    await until("nothing yet", () => page.isVisible("#prep a[href$='/fresh/ask']"));
    await page.click("#prep a[href$='/fresh/ask']");
    await until("the form", () => page.isVisible("#freshForm"));
    await note(page);
    await shot("fresh-ask");
    // The three quick buttons, and what can't be sent.
    await page.click("[data-prep=frtopics][data-v=none]");
    await page.click("#freshForm [type=submit]");
    await until("told why not", async () => !!(await text("#freshErr")).trim());
    await page.click("[data-prep=frtopics][data-v=few]");
    assert.strictEqual(await page.locator("#freshForm [name=topic]:checked").count(), 2);
    if (await page.isVisible("[data-prep=frtopics][data-v=missed]")) await page.click("[data-prep=frtopics][data-v=missed]");
    for (const x of ["t1", "t3"]) await page.locator(`#freshForm [value=${x}]`).evaluate((b) => { b.checked = true; });
    await page.fill("#freshN", "99");
    await page.click("#freshForm [value=repo]");
    await until("told how many", async () => /99|40/.test(await text("#freshErr")));
    await page.fill("#freshN", "10");
    await page.selectOption("#freshWant", "know");
    await page.selectOption("#freshWant", "think");
    await page.click("#freshForm [value=repo]");
    await until("step 1", () => page.isVisible("#freshGo"));
    await note(page);
    await shot("fresh-step1");
    const first = branchNow("questions-"), sent = github.on(first), part = Object.keys(JSON.parse(sent["material.json"]).parts)[0], examples = Object.values(JSON.parse(sent["examples.json"])), saved = (((await data()).practice["b:" + bank] || {}).saved) || {};
    assert.ok(examples.length && !/"(given|has|pick|id|s|g)"/.test(sent["examples.json"]) && !sent["answers.json"], "an answer went out");
    assert.ok(!examples.some((e) => Object.values(BANK.questions.questions).some((q) => saved[q.s] && q.t === e.t)), "a question of a saved exam went out");
    assert.strictEqual(new URL(await page.getAttribute("#freshGo", "href")).searchParams.get("branch"), first);
    await page.click("[data-prep=frlook]");
    await until("nothing yet", async () => !!(await text("#freshMsg")).trim());
    // One that's too close to a real one, one that can't be used, and three that can.
    const real = BANK.questions.questions["s3-1"], claude = { n1: made(0, "t3", 1, part), n2: made(1, "t1", 0, part), n3: { ...made(0, "t3", 1, part), t: real.t, o: real.o }, n4: { ...made(0, "t3", 1, part), pick: 7 }, n5: made(2, "t1", 0, part) };
    github.pushTo(first, "claude/some-name", { "new.json": JSON.stringify({ done: true, claude }) });
    await page.click("[data-prep=frlook]");
    await until("told what's wrong, and offered the rest", () => page.isVisible("[data-prep=fruse]"));
    assert.ok(/n4/.test(await text("#freshMsg")) && !/n3/.test(await text("#freshMsg")), await text("#freshMsg"));
    await page.click("[data-prep=fruse]");
    await until("step 2", async () => (await about()).ask?.step === 2 && !!branchNow("solve-"));
    await until("the way to the second", async () => new URL(await page.getAttribute("#freshGo", "href")).searchParams.get("branch") === branchNow("solve-"));
    await shot("fresh-step2");
    // The second gets no answer, and what's kept until then can't be read in the repo.
    const second = branchNow("solve-"), asked = JSON.parse(github.on(second)["questions.json"]).questions;
    assert.ok(!branchNow("questions-") && Object.values(asked).every((q) => Object.keys(q).join() === "t,o"));
    assert.ok(!JSON.stringify(await side()).includes(T.q[0]) && (await side()).wait.now.text);
    const solve = (wrongAbout) => Object.fromEntries(Object.entries(asked).map(([k, q]) => { const x = Object.values(claude).find((y) => y.t === q.t); return [k, { pick: (q.o.indexOf(x.o[x.pick]) + (q.t === wrongAbout ? 1 : 0)) % 4 }]; }));
    github.pushTo(second, "claude/other-name", { "solved.json": JSON.stringify({ claude: solve(T.q[2]) }) });
    await page.click("[data-prep=frlook]");
    await until("two are in", async () => Object.keys((await side()).qs).length === 2 && !Object.keys(github.branches).length);
    const kept = await side(), set = Object.keys(kept.sets)[0], ids = Object.keys(kept.qs);
    assert.deepStrictEqual([kept.sets[set].left, kept.wait, (await about()).ask], [{ form: 1, close: 1, again: 0, held: 1 }, {}, null]);
    await until("the set", async () => (await page.locator("#prep details.sheet").count()) === 2);
    await note(page);
    await shot("fresh-set");
    // The answer is folded in the set too.
    assert.ok(!(await page.locator("#prep .given").first().isVisible()));
    // Its page, and practising: the tag before and after, and nothing of it among the real ones.
    const before = await page.evaluate(() => location.hash);
    await at(home);
    await until("by topic", async () => (await page.locator("#prep .prow.tall").count()) === 2);
    await note(page);
    await shot("fresh");
    await page.click("#prep a[href$='/go/claude~']");
    await until("one of them", async () => T.q.includes((await text(".qt")).trim()));
    assert.ok(await page.isVisible(".qfoot .srctag"), "it doesn't say it's Claude's");
    assert.ok(!(await page.locator("#prep .given").count()));
    await shot("fresh-question");
    const pressRight = async () => { const q = Object.values(kept.qs), words = (await text(".qt")).trim(); await page.click(`[data-prep=pick][data-v="${q.find((x) => x.t === words).pick}"]`); await until("right", () => page.isVisible(".verdict.yes")); };
    const tried = (await text(".qt")).trim();
    await pressRight();
    assert.ok((await page.isVisible(".qfoot .srctag")) && (await page.locator("#prep .prop").isVisible()));
    await note(page);
    await shot("fresh-answer");
    assert.strictEqual((await marksOf()).length, 1);
    await at("#prep/" + bank + "/list");
    await until("the list", () => page.isVisible("#qFind"));
    await page.fill("#qFind", T.q[0].slice(0, 12));
    await until("not among the real ones", async () => !(await page.locator("#prep .qrow, #prep .prow").filter({ hasText: T.q[0].slice(0, 12) }).count()));
    // In normal practice only once that's ticked.
    await at(home);
    await until("the switch", () => page.isVisible("[data-fresh=on]"));
    await page.check("[data-fresh=on]");
    await until("on", async () => (await about()).on === true);
    await page.uncheck("[data-fresh=on]");
    await until("off", async () => (await about()).on === false);
    // A mock takes them only when that's ticked, and scores them apart.
    await at("#prep/" + bank + "/mock");
    await until("the form", () => page.isVisible("#mockFresh"));
    const count = await text("#mockHave");
    await page.check("#mockFresh");
    await until("more to pick from", async () => (await text("#mockHave")) !== count);
    await page.fill("#mockN", "100");
    await shot("fresh-mock");
    await page.click("#mockForm [value=start]");
    await until("both in it", async () => (await page.locator(".qcard .srctag").count()) === 2);
    await page.locator("[data-prep=mend]").first().click();
    await sure(page, true);
    await page.click("[data-prep=mcheck]");
    await until("two scores", async () => (await page.locator(".pend .big").count()) === 2);
    await shot("fresh-scores");
    const run = Object.values((await data()).practice).find((m) => m.checked?.own);
    assert.deepStrictEqual(run.checked.own, { right: 0, wrong: 2 });
    // Progress goes by the real ones only: these are in no day's record, and aren't asked why they were missed.
    const days = Object.entries((await data()).practice).filter(([k]) => k.startsWith("l:" + bank + ":")).flatMap(([, d]) => Object.keys(d));
    assert.ok(days.length && !days.some((q) => q.startsWith("new-")), "a question of Claude's is in Progress");
    const asksWhy = (of) => page.locator(".qcard").filter(of).locator("[data-prep=slip]").count();
    assert.ok((await asksWhy({ hasNot: page.locator(".srctag") })) && !(await asksWhy({ has: page.locator(".srctag") })), "asked why one of Claude's was missed");
    await page.click("[data-prep=mdrop]");
    // Reported, it leaves the round that was going on, and comes back when that's taken back.
    await at(before);
    await until("the set again", async () => (await page.locator("#prep details.sheet").count()) === 2);
    const other = page.locator("#prep details.sheet").filter({ hasNot: page.locator("summary b", { hasText: tried }) });
    await other.locator("> summary").click();
    await other.locator(".tdots select").click();
    await page.click(".menu [value^='mistake|']");
    await until("the window", () => page.isVisible("#mistakeForm"));
    await page.click("#mistakeForm [type=submit]");
    await until("reported", async () => (await page.locator("#prep details.sheet > summary small").count()) === 1);
    await at("#prep/" + bank + "/go/claude~");
    await until("one left", async () => /1\D+1$/.test((await text(".qset small")).trim()));
    await at("#prep/" + bank + "/reports");
    await until("it waits", () => page.isVisible("[data-prep=mistakeback]"));
    await page.click("[data-prep=mistakeback]");
    await until("nothing waits", () => page.isVisible("#prep .empty"));
    // In an ordinary chat: a file out, and its answer pasted or opened. Stopped before anything is in.
    await at(home + "/ask");
    await until("the form", () => page.isVisible("#freshForm"));
    await page.click("#freshForm [value=chat]");
    await until("step 1 in a chat", () => page.isVisible("[data-prep=frget]"));
    await note(page);
    await shot("fresh-chat");
    const file = await download(() => page.click("[data-prep=frget]"));
    assert.ok(/## material\.json/.test(file.text) && !/"given"/.test(file.text) && !file.text.includes("check.js"));
    await page.click(".csteps summary");
    await page.fill("#freshPaste", "Here you are:\n```json\n" + JSON.stringify({ done: true, claude: { n1: { ...made(2, "t1", 0, part), topic: JSON.parse(/## order\.json\s+```json\n(.*)\n/.exec(file.text)[1]).topics[0].id } } }) + "\n```");
    await page.click("[data-prep=frpaste]");
    await until("step 2 in a chat", async () => (await about()).ask?.step === 2 && !(await page.locator("#freshPaste").inputValue()));
    const again = await download(() => page.click("[data-prep=frget]"));
    assert.ok(!/"(pick|text|wrong|from)":\s*(\d|"The|\[")/.test(again.text.split("## material.json")[0].split("## questions.json")[1]), "an answer went to the second");
    await page.setInputFiles("#freshBack", [jsonFile("other.json", { claude: { zz: { pick: 0 } } })]);
    await until("not these", async () => !!(await text("#freshMsg")).trim());
    await page.click("[data-prep=frstop]");
    await sure(page, true);
    await until("the form again", () => page.isVisible("#freshForm"));
    assert.ok(!(await side()).wait.now);
    // One removed and put back, and then the whole set.
    await at(before);
    await until("the set again", async () => (await page.locator("#prep details.sheet").count()) === 2);
    await page.locator("#prep details.sheet > summary").first().click();
    await page.locator("#prep details.sheet .tdots select").first().click();
    await page.click(".menu [value^='frdrop|']");
    await until("one left", async () => Object.keys((await side()).qs).length === 1);
    await undo();
    await until("back", async () => Object.keys((await side()).qs).length === 2);
    assert.deepStrictEqual(Object.keys((await side()).qs).sort(), ids.sort());
    await page.click("[data-prep=frsetdrop]");
    await until("none", async () => !Object.keys((await side()).qs).length && !Object.keys((await side()).sets).length);
  });
  it("adds an Anki deck of pictures, checks which term each is of, has Claude match them, studies them, and takes it out again", async () => {
    const home = "#prep/" + bank, deckFile = (kind) => path.join(__dirname, "fixtures", `anki-${kind}.apkg`), state = async () => (await page.evaluate(async (b) => { const db = await new Promise((r) => { const a = indexedDB.open("task-center"); a.onsuccess = () => r(a.result); }), get = (store, k) => new Promise((r) => { const a = db.transaction(store).objectStore(store).get(k); a.onsuccess = () => r(a.result); }); const out = { draft: await get("meta", "aside:" + b + "/anki-deck"), ...((await get("answers", b + "/decks")) || { a: {} }).a, pics: await new Promise((r) => { const a = db.transaction("pictures").objectStore("pictures").getAllKeys(); a.onsuccess = () => r(a.result.filter((x) => x.includes("/deck-"))); }) }; db.close(); return out; }, bank));
    const cardNamed = (its, name) => Object.values(its || {}).find((c) => c.name.startsWith(name)) || {}, repoPics = () => Object.keys(github.files()).filter((f) => f.startsWith("banks/" + bank + "/pictures/deck-"));
    const drawn = (sel) => page.locator(sel).evaluateAll((all) => all.length > 0 && all.every((i) => i.naturalWidth > 0));
    // Something that isn't a deck first.
    await at(home + "/terms");
    await page.click("#prep a[href$='/deck']");
    await until("where a deck is chosen", () => page.locator("#dkFile").count());
    await page.setInputFiles("#dkFile", [{ name: "deck.apkg", mimeType: "application/zip", buffer: Buffer.from("no deck") }]);
    await until("told so", async () => (await page.locator("#dkMsg.bad").count()) === 1);
    await page.setInputFiles("#dkFile", deckFile("new"));
    await until("its pictures", async () => (await page.locator(".dcard.look").count()) === 3 && (await drawn(".dcard img")));
    assert.deepStrictEqual([(await state()).pics.length, repoPics(), Object.keys((await state()).cards || {})], [3, [], []], "something of it was kept before it's added");
    assert.ok(!(await page.locator("[data-prep=dkask]").count()), "Claude is offered though it's off");
    await note(page);
    await shot("deck-wall");
    // One at a time: skipped, joined by its name, undone, joined with a term that's searched for, and one that keeps its name.
    await page.click("#prep a[href$='/deck/check']");
    await until("the first", () => page.isVisible(".dbig"));
    assert.ok(!/ans|front/.test(await page.locator(".dbig img").getAttribute("data-pic")), "the picture's name gives it away");
    await shot("deck-one");
    const inDraft = async (name) => cardNamed(((await state()).draft || {}).cards, name);
    await page.click(".dbig [data-prep=dkto]");
    await until("joined", async () => (await inDraft("cold front")).to === "Cold front");
    await undo();
    await until("not joined, and asked again", async () => !(await inDraft("cold front")).to && (await page.isVisible(".dbig [data-prep=dkto]")));
    await page.click("[data-prep=dkskip]");
    await until("the second", () => page.isVisible(".dbig .act.go[data-prep=dkown]"));
    await page.click("[data-prep=dkpick]");
    await page.fill("#dkFind", "cumulon");
    await until("the term", () => page.isVisible("#dkFound [data-prep=dkto]"));
    await note(page);
    await shot("deck-another");
    await page.click("#dkFound [data-prep=dkto]");
    await until("joined with that one", async () => (await inDraft("Cumulus")).to === "Cumulonimbus");
    await until("the third", async () => /\u05e1/.test(await text(".dbig small")));
    await page.fill("#dkDef", "A flat grey cloud");
    await page.click(".dbig [data-prep=dkown]");
    await until("its own name, with what was written", async () => { const c = await inDraft("\u05e1"); return c.own && c.def === "A flat grey cloud"; });
    await until("the end of them", () => page.isVisible(".pend [data-prep=dkadd]"));
    await page.click("#prep .pback");
    await until("the skipped one still waits", async () => (await page.locator(".dcard.look").count()) === 1);
    // Put away, and nothing of it stays.
    await page.click("[data-prep=dkstop]");
    await sure(page, true);
    await until("gone from here", async () => { const s = await state(); return !s.draft && !s.pics.length && /\/terms$/.test(await hashNow()); });
    // With Claude, which has to be turned on.
    await at("#settings/prep");
    await page.check("#deckClaude");
    await until("on", async () => (await data()).meta.prefs.prep.decks === "claude");
    await at(home + "/deck");
    await page.setInputFiles("#dkFile", deckFile("new"));
    await until("Claude is offered", () => page.isVisible("[data-prep=dkask]"));
    const branchNow = () => Object.keys(github.branches).find((b) => b.startsWith("deck-"));
    await page.click("[data-prep=dkask]");
    await until("the wait", () => page.isVisible("#dkGo"));
    await page.click("[data-prep=dkunask]");
    await until("stopped", async () => !branchNow() && (await page.isVisible("[data-prep=dkask]")));
    await page.click("[data-prep=dkask]");
    await until("the wait again", () => page.isVisible("#dkGo"));
    await note(page);
    await shot("deck-claude");
    const branch = branchNow(), sent = github.on(branch), given = JSON.parse(sent["cards.json"]).cards, idOf = (name) => Object.keys(given).find((k) => given[k].name.startsWith(name));
    assert.deepStrictEqual([Object.keys(given).length, given[idOf("cold front")].maybe, Object.keys(sent).filter((f) => f.startsWith("pictures/")).length], [3, ["Cold front"], 3]);
    assert.ok(!Object.keys(sent).some((f) => /question|answer/.test(f)), "questions went along");
    const claude = { [idOf("cold front")]: { to: "Cold front", sure: "sure", why: "The blue line is the front." }, [idOf("Cumulus")]: { to: "Cumulonimbus", sure: "unsure", why: "It may be the tall one." }, [idOf("\u05e1")]: { to: null, sure: "sure", why: "No term is a flat cloud." } }, dir = fs.mkdtempSync(path.join(os.tmpdir(), "deck-"));
    for (const [f, words] of Object.entries({ ...sent, "matches.json": JSON.stringify({ done: true, claude }) })) if (!f.includes("/")) fs.writeFileSync(path.join(dir, f), words);
    assert.match(execFileSync(process.execPath, ["check.js"], { cwd: dir, encoding: "utf8" }), /^0 left\nNothing wrong found/);
    fs.rmSync(dir, { recursive: true });
    await page.click("[data-prep=dklook]");
    await until("nothing yet", async () => !!(await text("#dkMsg")).trim());
    const push = (its) => github.pushTo(branch, "claude/a-name", { "matches.json": JSON.stringify({ done: true, claude: its }) });
    push({ [idOf("Cumulus")]: { to: "Fog", sure: "sure", why: "x" } });
    await page.click("[data-prep=dklook]");
    await until("told why not", async () => /Fog/.test(await text("#dkMsg")));
    push(claude);
    await page.click("[data-prep=dklook]");
    await until("one joined, two to look at, and the branches gone", async () => !Object.keys(github.branches).length && (await page.locator(".dcard.look").count()) === 2 && (await inDraft("cold front")).by === "claude");
    // Added with one unchecked, undone, and added again.
    await page.click(".dcard:has-text('Cumulus')");
    await until("what Claude says", () => page.isVisible(".dbig .hint"));
    await page.click("[data-prep=dkout]");
    await until("left out, and the wall again", async () => (await inDraft("Cumulus")).out && (await page.isVisible(".dcard.off")));
    await page.click(".mback [data-prep=dkadd]");
    await until("in", async () => { const s = await state(); return !s.draft && Object.keys(s.cards || {}).length === 3 && /\/decks\//.test(await hashNow()); });
    await until("in the repo", () => repoPics().length === 3);
    await undo();
    await until("out again", async () => { const s = await state(); return !Object.keys(s.decks).length && !s.pics.length; });
    await until("and out of the repo", () => !repoPics().length);
    await at(home + "/deck");
    await until("the page for a file", () => page.locator("#dkFile").count());
    await page.setInputFiles("#dkFile", deckFile("new"));
    await until("the wall", () => page.isVisible(".mback [data-prep=dkadd]"));
    await page.click(".mback [data-prep=dkadd]");
    await until("in", async () => Object.keys((await state()).cards).length === 3 && /\/decks\//.test(await hashNow()));
    // What's in can still be changed.
    const saved = async (name) => cardNamed((await state()).cards, name), deck = (await hashNow()).split("/").pop();
    await page.click(".dcard:has-text('cold front')");
    await page.click(".dbig .act.go[data-prep=dkto]");
    await until("joined", async () => (await saved("cold front")).to === "Cold front");
    await page.click(".dcard:has-text('Cumulus')");
    await page.click("[data-prep=dkout]");
    await until("left out", async () => (await saved("Cumulus")).out === true);
    await page.click(".dcard:has-text('Cumulus')");
    await page.click("[data-prep=dkin]");
    await until("back", async () => !(await saved("Cumulus")).out && (await page.isVisible(".dwall")));
    // The same deck again, from an older Anki: what was chosen stays.
    await page.click("#prep a[href$='/deck']");
    await until("the page for a file", () => page.locator("#dkFile").count());
    await page.setInputFiles("#dkFile", deckFile("old"));
    await until("the wall", () => page.isVisible(".mback [data-prep=dkadd]"));
    await page.click(".mback [data-prep=dkadd]");
    await until("still one deck, and the choice", async () => { const s = await state(); return !s.draft && Object.keys(s.decks).join() === deck && Object.keys(s.cards).length === 3 && cardNamed(s.cards, "cold front").mine === true; });
    // Its cards: the picture asks, and the answer has the term's own definition.
    await until("the deck's page", () => page.isVisible("#prep a[href*='/cards/deck-']"));
    await page.click("#prep a[href*='/cards/deck-']");
    await until("a picture that asks", async () => (await page.isVisible(".fpic")) && (await drawn(".fpic img")));
    assert.strictEqual(await page.locator(".fpic h2").count(), 0);
    assert.strictEqual(await page.locator(".flinks a").count(), 0, "a way to the answer shows before it's asked for");
    await note(page);
    await shot("deck-question");
    await page.click(".fpic [data-prep=picbig]");
    await until("the picture, big", async () => (await page.isVisible("#picBox")) && (await drawn("#picBig")));
    await page.click("#picCloser");
    await until("closer", () => page.locator(".picpane.close").count());
    await note(page);
    await page.click("#picBig");
    await until("all of it", async () => !(await page.locator(".picpane.close").count()));
    await page.click("#picDone");
    await until("closed", async () => !(await page.isVisible("#picBox")));
    await page.click("[data-prep=cardopen]");
    await until("the answer", () => page.isVisible(".fpic h2"));
    await shot("deck-answer");
    assert.match(await text(".fpic h2") + (await text(".fpic p")), /Cold front.*pushes under/);
    await page.click('[data-prep=cardgo][data-g="3"]');
    await until("a record of its own", async () => Object.entries(await practised()).some(([k, c]) => k.startsWith("c:" + bank + ":pic/" + deck + "-") && c.n === 1));
    // Where the term's definition shows.
    await at(home + "/terms");
    await page.selectOption("#tShow", "pics");
    const row = "#tRows .tdet:has-text('Cold front')";
    await until("only those with a picture", async () => (await page.locator("#tRows .tdet").count()) === 3);
    if (!(await page.isVisible(row + " .mdef"))) await page.click(row + " summary");
    if (await page.isVisible(row + " [data-prep=cardshow]")) await page.click(row + " [data-prep=cardshow]");
    await until("its picture", () => drawn(row + " .tpics img"));
    await note(page);
    await shot("deck-term");
    await page.click("#tRows [data-prep=cardmix]");
    await until("only pictures are asked", async () => (await page.isVisible(".fpic")) && /3/.test(await text(".fbar small")));
    // And out.
    await at(home + "/decks");
    await page.click("#prep .prow");
    await until("the deck", () => page.isVisible("[data-prep=dkdrop]"));
    await page.click("[data-prep=dkdrop]");
    await sure(page, true);
    await until("out", async () => { const s = await state(); return !Object.keys(s.cards).length && !s.pics.length && (await page.isVisible("#prep .empty")); });
    await undo();
    await until("back, pictures too", async () => { const s = await state(); return Object.keys(s.cards).length === 3 && s.pics.length === 3; });
    await page.click("#prep .prow");
    await page.click("[data-prep=dkdrop]");
    await sure(page, true);
    await until("out for good", async () => !Object.keys((await state()).cards).length && !repoPics().length);
    await at("#settings/prep");
    await page.uncheck("#deckClaude");
    await until("off", async () => (await data()).meta.prefs.prep.decks === "name");
  });
  it("prepares exams for an ordinary chat with Claude, and takes back one at a time", async () => {
    await at("#settings/prep");
    await page.click("#byChat");
    await chooseExams("Chat exams");
    const other = page.locator(".mexam").nth(1);
    await other.locator("summary").click();
    await other.locator("[data-mout]").uncheck();
    await until("two exams", async () => (await page.locator("#stats .stat b").first().textContent()) === "2");
    await page.click("#makeForm [type=submit]");
    await until("the chat's page", async () => /\/chat$/.test(await hashNow()) && (await page.locator("[data-chat]").count()) === 2);
    const id = (await hashNow()).split("/")[1], s1 = page.locator("[data-chat=s1]"), files = [];
    if (touch) {
      await page.click("[data-prep=cget][data-v=s1]");
      files.push(await until("shared", () => page.evaluate(() => window.shared)) || (await page.evaluate(() => window.shared)));
    } else {
      page.on("download", async (d) => files.push({ name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), "utf8") }));
      await page.click("[data-prep=cget][data-v=s1]");
      await until("two files", () => files.length === 2);
    }
    const start = files.find((f) => /\.txt$/.test(f.name)).text;
    assert.ok(/Never solve a question/.test(start) && /What measures wind speed/.test(start) && /s1-questions\.json/.test(start));
    const b = claudeBank(["s1"]), json = (name, v) => asFile(name, JSON.stringify(v));
    await s1.locator("[data-cback]").setInputFiles([json("q.json", b.questions)]);
    await until("the answers are missing", async () => !!(await text("#cMsg")).trim());
    assert.strictEqual(await page.locator("[data-chat]").count(), 2);
    await s1.locator("[data-cback]").setInputFiles([json("q.json", b.questions), json("a.json", b.answers)]);
    await until("one exam left", async () => (await page.locator("[data-chat]").count()) === 1);
    await at("#prep/" + id);
    await page.click("#prep a[href$='/chat']");
    await until("the other", () => page.isVisible("[data-chat=s2]"));
    await page.locator("[data-chat=s2] details summary").click();
    await note(page);
    await page.click("[data-prep=cget][data-v=s2]");
    const c = claudeBank(["s2"]);
    await page.locator("[data-cback=s2]").setInputFiles([json("a.json", c.answers)]);
    await until("only answers came", async () => !!(await text("#cMsg")).trim());
    // A sync leaves what's open as it is.
    await page.evaluate(() => { window.dispatchEvent(new StorageEvent("storage", { key: "task-center.data" })); });
    await page.waitForTimeout(300);
    await page.fill("[data-cpaste=s2]", "Here you are.\n```json\n" + JSON.stringify(c.questions) + "\n```\n```json\n" + JSON.stringify(c.answers) + "\n```");
    await page.click("[data-prep=cuse]");
    await until("the topics", async () => /\/topics$/.test(await hashNow()));
    await at("#prep/" + id + "/list");
    await until("three questions, each in two exams", async () => (await page.locator("#prep .qrow").count()) === 3);
    await at("#prep/" + id + "/set");
    await until("its settings", () => page.isVisible(`[data-prep=bdrop][data-v="${id}"]`));
    await page.click("[data-prep=bdrop]");
    await sure(page, true);
    await until("the list", async () => (await hashNow()) === "#prep/banks");
    // For a bank that's there, what comes back joins it, and the exam's page says it's waiting until then.
    const mine = await copyBank(" 6"), was = await kept2(mine);
    await askToAdd(mine);
    await page.click("#addFilesForm [type=submit]");
    await until("its chat", async () => (await hashNow()) === "#prep/" + mine + "/chat" && (await page.locator("[data-chat]").count()) === 1);
    const turn = await page.locator("[data-chat]").getAttribute("data-chat"), d = claudeAdds("x"), own = (v) => JSON.stringify(v).replace(/"s1(?=["-])/g, '"' + turn);
    d.questions.topics = {};
    for (const q of Object.values(d.questions.questions)) delete q.topic;
    await page.locator("[data-cback]").setInputFiles([asFile("q.json", own(d.questions)), asFile("a.json", own(d.answers))]);
    await until("what was added", async () => (await hashNow()) === "#prep/" + mine + "/made");
    const now = await kept2(mine);
    assert.deepStrictEqual([Object.keys(now.q.questions).length - Object.keys(was.q.questions).length, Object.keys(now.a).length - Object.keys(was.a).length], [3, 8]);
    assert.ok(Object.values(was.q.sittings).every((x) => Object.values(now.q.sittings).some((y) => y.name === x.name)));
    await dropBank(mine);
    await at("#settings/prep");
    await note(page);
    await page.click("#byDevice");
    await at("");
    await tab("today");
  });
  it("keeps a change made offline and sends it later", async () => {
    github.online = false;
    await at("");
    await page.click("#addTask");
    await page.fill("#ed-title", "Written offline");
    await save();
    await until("offline shown", async () => / warn/.test(await mode()));
    github.online = true;
    await at("#settings/sync");
    await page.click("#ghNow");
    await until("sent", () => Object.values(github.tasks("items")).some((i) => i.title === "Written offline"));
  });
  it("asks before many missing tasks are removed everywhere", async () => {
    const lose = () => page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem("task-center.data"));
      d.items = Object.fromEntries(Object.entries(d.items).slice(0, 3));
      localStorage.setItem("task-center.data", JSON.stringify(d));
    });
    const before = Object.keys(github.tasks("items")).length;
    await at("#settings/sync");
    await lose();
    await page.reload();
    await until("asked", () => page.isVisible("#syncMissing"));
    assert.strictEqual(Object.keys(github.tasks("items")).length, before);
    await page.click("#missKeep");
    await until("back", async () => Object.keys((await data()).items).length === before && / ok/.test(await mode()));
    await lose();
    await page.reload();
    await until("asked again", () => page.isVisible("#syncMissing"));
    await note(page);
    await page.click("#missRemove");
    await until("removed everywhere", () => Object.keys(github.tasks("items")).length === 3);
  });
  it("exports to every kind of file, and prints", async () => {
    await at("#settings/copy");
    const saved = (press) => download(() => page.click(press));
    const dated = Object.values((await data()).items).filter((i) => i.due).length;
    await page.click("[data-way=out]");
    await page.click("[data-xt=calendar]");
    await page.selectOption("#xWhich", "all");
    const cal = await saved("#xSave");
    assert.ok(cal.name.endsWith(".ics") && cal.text.match(/BEGIN:VEVENT/g).length >= dated - 2);
    await page.click("[data-xt=sheet]");
    const sheet = await saved("#xSave");
    assert.ok(sheet.name.endsWith(".csv") && sheet.text.startsWith("\ufeff") && sheet.text.split("\r\n").length > 3);
    await page.click("[data-xt=todoist]");
    assert.ok((await saved("#xSave")).text.includes('"TYPE","CONTENT"'));
    await page.click("[data-xt=list]");
    assert.ok((await saved("#xSave")).text.includes("- [ ] "));
    await page.evaluate(() => { window.wasCopy = navigator.clipboard.writeText; navigator.clipboard.writeText = async (x) => { window.copied = x; }; window.print = () => { window.printed = document.getElementById("printed").innerText || document.getElementById("printed").textContent; }; });
    await page.click("#xCopy");
    await until("copied", () => page.evaluate(() => /☐ /.test(window.copied)));
    await page.click("[data-xt=print]");
    await page.click("#xPrint");
    await until("printed", () => page.evaluate(() => (window.printed || "").length > 40));
    await page.evaluate(() => { navigator.clipboard.writeText = window.wasCopy; });
    await page.selectOption("#xWhich", "open");
    await page.click("[data-xt=full]");
  });
  it("saves a full copy and opens it again, and refuses another file", async () => {
    await at("#settings/copy");
    const copy = JSON.parse((await download(() => page.click("#saveCopy"))).text);
    copy.tasks.items.old = { title: "From the copy", tab: "other", type: "task" };
    await page.click("[data-way=in]");
    await page.click("[data-xt=full]");
    const open = (body) => page.setInputFiles("#openCopy", { name: "copy.json", mimeType: "application/json", buffer: Buffer.from(body) });
    await open("{}");
    await until("refused", () => page.locator("#copyMsg.bad").count());
    await open(JSON.stringify(copy));
    await until("asked", () => page.isVisible("#xAdd"));
    assert.ok(!(await item("old")), "nothing is added before it's asked");
    assert.strictEqual(await page.locator("[data-xr]").count(), 1);
    await page.click("#xAdd");
    await until("brought back", async () => (await item("old")) && !(await page.locator("#copyMsg.bad").count()));
  });
  it("imports from another app after asking, leaves out what's there, and takes it out again", async () => {
    await at("#settings/copy");
    const before = Object.keys((await data()).items).length;
    await page.click("[data-way=in]");
    for (const k of ["todoist", "ticktick", "google", "trello", "calendar", "sheet"]) {
      await page.click(`[data-xt=${k}]`);
      assert.ok((await page.locator("#xCard ol li").count()) >= 3, k + " has its steps");
    }
    const csv = "TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\ntask,<img src=x onerror=alert(1)> @errand,,1,1,,,2027-01-05 10:30,en,\ntask,לשלם ארנונה,,4,1,,,every month starting 2027-01-01,en,\ntask,Call,,4,2,,,,,\ntask,From the copy,,4,1,,,,,\nnote,hi,,,,,,,,\n";
    await page.setInputFiles("#openCopy", { name: "Home.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await until("asked", () => page.isVisible("#xAdd"));
    assert.deepStrictEqual(await page.locator("[data-xr]").evaluateAll((l) => l.map((b) => b.checked)), [true, true, false]);
    await page.click("#xAll");
    await page.click("#xAll");
    assert.strictEqual(await page.isDisabled("#xAdd"), true);
    await page.click("[data-xr='0']");
    await page.click("[data-xr='1']");
    await page.selectOption("#xBoard", "other");
    await note(page);
    await page.click("#xAdd");
    await until("added", async () => Object.keys((await data()).items).length === before + 2);
    const [[, rent]] = [await itemNamed("לשלם ארנונה")];
    assert.deepStrictEqual([rent.due, rent.repeat, rent.tab, Object.values(rent.subtasks).map((x) => x.title)], ["2027-01-01", "monthly", "other", ["Call"]]);
    assert.strictEqual((await itemNamed("<img src=x onerror=alert(1)>"))[1].type, "errand");
    await page.click("#xUndo");
    await sure(page, true);
    await until("taken out", async () => Object.keys((await data()).items).length === before);
    // A pasted list, looked at and left.
    await page.click("[data-xt=list]");
    await page.fill("#xText", "חלב מחר\n- [ ] Bread");
    await page.click("#xSee");
    await until("asked again", () => page.isVisible("#xCancel"));
    await page.click("#xCancel");
    await page.click("[data-way=out]");
    assert.strictEqual(Object.keys((await data()).items).length, before);
  });
  it("imports an Excel file sheet by sheet, onto a new board, and takes both out again", async () => {
    await at("#settings/copy");
    const before = Object.keys((await data()).items).length;
    const open = async () => {
      await page.click("[data-way=in]");
      await page.click("[data-xt=sheet]");
      await page.setInputFiles("#openCopy", { name: "Study.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(zip(workbook())) });
      await until("the sheets", () => page.isVisible("#xRead"));
    };
    const made = async () => Object.entries(((await data()).meta.prefs || {}).tabs || {}).filter(([, b]) => ["Thesis", "Plan"].includes(b.name));
    await open();
    assert.deepStrictEqual(await page.locator("[data-xs]").evaluateAll((l) => l.map((b) => b.checked)), [true, true, false], "the sheet that repeats another starts off");
    assert.strictEqual(await page.locator("[data-xc='0,3']").inputValue(), "estimate");
    await page.selectOption("[data-xh='0']", "0");
    await page.selectOption("[data-xh='0']", "1");
    await page.selectOption("[data-xc='0,1']", "");
    assert.strictEqual(await page.isDisabled("#xRead"), true, "a sheet needs its titles");
    await page.selectOption("[data-xc='0,1']", "title");
    await page.click("[data-xw='1']");
    await page.selectOption("[data-xto='0']", "other");
    await note(page);
    await page.click("#xRead");
    await until("the tasks", () => page.isVisible("#xAdd"));
    assert.strictEqual(await page.locator("[data-xr]").count(), 8);
    assert.strictEqual(await page.locator("[data-xr]:checked").count(), 4);
    await page.click("#xDone");
    assert.strictEqual(await page.locator("[data-xr]:checked").count(), 8);
    await note(page);
    await page.click("#xAdd");
    await until("added", async () => Object.keys((await data()).items).length === before + 8);
    const [[key, board]] = await made(), [, read] = await itemNamed("לקרוא מאמר"), [id] = await itemNamed("Wörter üben");
    assert.deepStrictEqual([(await made()).length, board.name], [1, "Plan"]);
    assert.deepStrictEqual([read.tab, read.due, read.takes, read.note, read.url], [key, "2027-01-04", "1-2h", "עמודים 1-10\nלסכם", "https://example.com/paper?a=1&b=2"]);
    assert.ok((await data()).ticks[id].done);
    assert.strictEqual((await itemNamed("Pick a topic"))[1].tab, "other");
    await open();
    await page.click("[data-xs='0']");
    await page.click("#xRead");
    await until("the tasks again", () => page.isVisible("#xAdd"));
    assert.strictEqual(await page.locator("[data-xr]:checked").count(), 0, "what's on the list already starts unticked");
    await page.click("#xCancel");
    await page.click("#xUndo");
    await sure(page, true);
    await until("taken out", async () => Object.keys((await data()).items).length === before && !(await made()).length);
    await page.click("[data-way=out]");
  });
  it("imports a class schedule, keeps the coming classes in one line, and brings in what changed later", async () => {
    await at("#settings/copy");
    const all = async () => (await data()).items, before = Object.keys(await all()).length;
    const mine = async () => Object.entries(await all()).filter(([, i]) => i.heldAt);
    const open = async (text) => {
      await page.click("[data-way=in]");
      await page.click("[data-xt=calendar]");
      await page.setInputFiles("#openCopy", { name: "Studies.ics", mimeType: "text/calendar", buffer: Buffer.from(text) });
      await until("the week", () => page.isVisible("#xClasses"));
    };
    await open(timetable.studies());
    assert.strictEqual(await page.locator("[data-xcl]").count(), 5, "four classes, one of them twice a week");
    // Statistics' recitation stays out, and the others get the course's own name.
    await page.click("[data-xcl='3']");
    await page.click("[data-xcon]");
    assert.strictEqual(await page.locator("[data-xcis]").count(), 0);
    await page.click("[data-xcl='2']");
    await page.selectOption("[data-xcis]", "task");
    await page.selectOption("[data-xcis]", "lecture");
    await page.fill("[data-xcname]", "Statistics 1");
    await page.press("[data-xcname]", "Tab");
    await page.fill("[data-xclast]", "2027-01-20");
    await page.press("[data-xclast]", "Tab");
    await page.selectOption("[data-xcto]", "university");
    await page.click("[data-xcother]");
    await page.click("[data-xcother]");
    await note(page);
    await page.click("#xClasses");
    await until("the dates", () => page.isVisible("#xAdd"));
    const some = await page.locator("[data-xr]:checked").count(), every = await page.locator("[data-xr]").count();
    assert.ok(some > 3 && some < every, "what has passed starts unticked");
    await note(page);
    await page.click("#xDone");
    await page.click("#xAdd");
    await until("added", async () => (await mine()).length === every);
    const lecture = (await mine()).find(([, i]) => i.due === "2027-01-10T10:00")[1], stat = (await mine()).find(([, i]) => i.due === "2027-01-19T14:00")[1];
    assert.deepStrictEqual([lecture.type, lecture.course, lecture.tab, lecture.opens, lecture.note], ["lecture", "Cell Biology", "university", "2027-01-10T12:00", "Hall 3"]);
    assert.strictEqual(stat.course, "Statistics 1");
    assert.ok(!(await mine()).some(([, i]) => i.due > "2027-01-20" || i.due.startsWith("2026-12-30T10")));
    // On the board, what's to come is one line.
    await at("");
    await page.click("[data-tab=university]");
    await until("the line", () => page.isVisible(".coming-classes summary"));
    const shows = () => page.locator(".coming-classes .row").first().isVisible();
    assert.strictEqual(await shows(), false);
    await page.click(".coming-classes summary");
    await until("open", shows);
    await page.click(".coming-classes summary");
    // The same file again has nothing new. A later one has a class that moved and one that's gone.
    await at("#settings/copy");
    await open(timetable.calendar(...timetable.biology("20270102T140000", "20270103T100000"), ...timetable.others));
    await page.click("[data-xcl='3']");
    await page.click("[data-xcon]");
    await page.fill("[data-xclast]", "2027-01-20");
    await page.press("[data-xclast]", "Tab");
    await page.click("#xClasses");
    await until("the changes", () => page.isVisible("#xAdd"));
    assert.strictEqual(await page.locator("[data-xr]").count(), 2, "only what changed");
    await note(page);
    await page.click("#xAdd");
    await until("changed", async () => (await mine()).length === every - 1);
    const dues = async () => (await mine()).map(([, i]) => i.due);
    assert.ok((await dues()).includes("2027-01-02T14:00") && !(await dues()).includes("2027-01-03T10:00"));
    await page.click("#xUndo");
    await until("as it was", async () => (await dues()).includes("2027-01-03T10:00") && (await dues()).includes("2026-12-28T14:00"));
    // A class that's ticked, given another date here, or removed is left alone.
    const idOf = async (due) => (await mine()).find(([, i]) => i.heldAt === due)[0];
    const [held, mineNow, gone] = [await idOf("2026-12-28T14:00"), await idOf("2027-01-03T10:00"), await idOf("2027-01-06T10:00")];
    await at("");
    await page.click(`#list [data-id="${held}"]`);
    await until("ticked", async () => ((await data()).ticks[held] || {}).done);
    await page.click(".coming-classes summary");
    await page.click(`#list .topen[data-ed="${mineNow}"]`);
    await page.fill("#ed-date", "2027-01-04");
    await save();
    await until("another date", async () => (await item(mineNow)).due.startsWith("2027-01-04"));
    await page.click(`#list .topen[data-ed="${gone}"]`);
    await page.click(".edf [data-ea=remove]");
    await until("removed", async () => !(await item(gone)));
    await at("#settings/copy");
    await open(timetable.calendar(...timetable.biology("20270102T140000", "20270103T100000"), ...timetable.others));
    await page.click("[data-xcl='3']");
    await page.click("[data-xcon]");
    await page.fill("[data-xclast]", "2027-01-20");
    await page.press("[data-xclast]", "Tab");
    await page.click("#xClasses");
    await until("the one that was removed", () => page.isVisible("#xAdd"));
    assert.deepStrictEqual([await page.locator("[data-xr]").count(), await page.locator("[data-xr]:checked").count()], [1, 0]);
    await page.click("#xCancel");
    // Taken out for the steps after this one.
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("task-center.data")); localStorage.setItem("task-center.lastimport", JSON.stringify(Object.keys(d.items).filter((id) => d.items[id].heldAt).map((id) => ["items", id]))); });
    await page.click("[data-way=out]");
    await page.click("[data-way=in]");
    await page.click("#xUndo");
    await sure(page, true);
    await until("taken out", async () => Object.keys(await all()).length === before);
    await page.click("[data-way=out]");
  });
  it("imports a board from the window that adds one, with the name and settings typed there", async () => {
    const before = Object.keys((await data()).items).length, made = async (n) => Object.entries(((await data()).meta.prefs || {}).tabs || {}).filter(([, b]) => b.name === n);
    const start = async (name) => {
      await at("");
      await page.click(".addb");
      if (name) await page.fill("#bd-name", name);
      await page.click("#boardBox [data-ic=music]");
      await page.click("#bd-in");
      await note(page);
      await page.click("[data-bd=import]");
      await until("Import", async () => (await page.isVisible("#xFor")) && !(await page.isVisible("#boardBox")));
    };
    const bring = async (name, type, body) => {
      await page.setInputFiles("#openCopy", { name, mimeType: type, buffer: Buffer.from(body) });
      await until("the page after it", async () => (await page.isVisible("#xRead")) || page.isVisible("#xAdd"));
    };
    const undone = async () => {
      await page.click("#xUndo");
    await sure(page, true);
      await until("taken out", async () => Object.keys((await data()).items).length === before);
    };
    await start("Evening club");
    assert.match(await text("#xFor"), /Evening club/);
    await page.click("[data-xt=todoist]");
    await bring("Home.csv", "text/csv", "TYPE,CONTENT,PRIORITY,INDENT,DATE\ntask,Bring snacks,4,1,\n");
    assert.strictEqual(await page.inputValue("#xBoard"), "new");
    await page.click("#xAdd");
    await until("added", async () => (await made("Evening club")).length);
    const [[key, club]] = await made("Evening club");
    assert.deepStrictEqual([club.icon, club.away, (await itemNamed("Bring snacks"))[1].tab], ["music", true, key]);
    await undone();
    assert.strictEqual((await made("Evening club")).length, 0);
    // All of a file's sheets go to the board that was named.
    await start("Evening club");
    await page.click("[data-xt=sheet]");
    await bring("Study.xlsx", "application/zip", zip(workbook()));
    await page.click("#xRead");
    await until("the tasks", () => page.isVisible("#xAdd"));
    await page.click("#xAdd");
    await until("added", async () => (await made("Evening club")).length);
    assert.deepStrictEqual([(await made("Evening club")).length, (await made("Plan")).length], [1, 0]);
    assert.strictEqual((await itemNamed("Pick a topic"))[1].tab, (await itemNamed("לקרוא מאמר"))[1].tab);
    await undone();
    // With no name it takes the file's, and leaving the page forgets it.
    await start("");
    await page.click("[data-xt=todoist]");
    await bring("Home.csv", "text/csv", "TYPE,CONTENT,PRIORITY,INDENT,DATE\ntask,Bring snacks,4,1,\n");
    assert.match(await page.locator("#xBoard option:checked").textContent(), /Home/);
    await at("");
    await at("#settings/copy");
    assert.strictEqual(await page.isVisible("#xFor"), false);
    await page.click("[data-way=out]");
  });
  it("shows what each version changed, and undoes one change without the later ones", async () => {
    const sent = async (what, ok) => { await page.evaluate(() => { location.hash = "#settings/sync"; }); await page.click("#ghNow"); await until(what, ok); };
    const add = async (title, course) => {
      await at("");
      await page.click("#addTask");
      await page.fill("#ed-title", title);
      await page.fill("#ed-course", course);
      await page.selectOption("#ed-place", "other");
      await save();
      await until("the task", () => itemNamed(title));
      await sent("sent", () => Object.values(github.tasks("items")).some((i) => i.title === title));
      return (await itemNamed(title))[0];
    };
    const id = await add("ללמוד לבוחן", "Physics");
    await at("");
    await tab("other");
    await page.click(`[data-ed='${id}']`);
    await page.fill("#ed-date", "2027-01-09");
    await save();
    await sent("the date sent", () => github.tasks("items")[id].due === "2027-01-09");
    await at("");
    await page.click(`[data-ed='${id}']`);
    await page.fill("#ed-note", "Chapter 4");
    await save();
    await sent("the note sent", () => github.tasks("items")[id].note === "Chapter 4");
    await at("#settings/sync");
    await page.click("a[href='#history']");
    const rows = page.locator("#hisList .li"), undoOf = (kind) => page.locator(`#hisList [data-undo=${kind}]`).first();
    await until("the changes", async () => (await rows.count()) > 3);
    assert.match(await rows.first().textContent(), /ללמוד לבוחן/);
    await note(page);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-history.png") });
    await undoOf("date").click();
    await until("the date gone", async () => !(await item(id)).due);
    assert.strictEqual((await item(id)).note, "Chapter 4");
    await undo();
    await until("the date back", async () => (await item(id)).due === "2027-01-09");
    await undoOf("added").click();
    await sure(page, false);
    assert.ok(await item(id), "keeping it removed it");
    await undoOf("added").click();
    await sure(page, true);
    await until("the task gone", async () => !(await item(id)) && (await data()).skipped[id]);
    await undoOf("edited").click();
    assert.ok(await text("#toastT"));
    assert.ok(!(await item(id)), "undoing an edit brought a removed task back");
    await at("#settings/sync");
    await page.click("a[href='#history']");
    await until("the removal listed", () => page.locator("#hisList [data-undo=removed]").count());
    await undoOf("removed").click();
    await until("the task back", async () => (await item(id)) && !(await data()).skipped[id]);
  });
  it("finds a change by text, board, type, course and day", async () => {
    const rows = page.locator("#hisList .li"), every = await rows.count();
    const fewer = (what) => until(what, async () => (await rows.count()) > 0 && (await rows.count()) < every);
    assert.ok(await page.isVisible("#hisFind"), "the search bar is always there");
    assert.ok(!(await page.isVisible("#hisBoard")), "the other filters wait behind Advanced Filter");
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-history-closed.png") });
    await page.fill("#hisFind", "לבוחן");
    await fewer("found by its text");
    await page.click("#hisFilt");
    await page.selectOption("#hisBoard", "other");
    await page.selectOption("#hisCourse", "Physics");
    await fewer("found by all of them");
    await note(page);
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-history-filter.png") });
    await page.selectOption("#hisBoard", "university");
    await until("nothing there", async () => !(await rows.count()) && (await text("#hisMsg")));
    await page.click("#hisClear");
    await until("all again", async () => (await rows.count()) >= every);
    await page.selectOption("#hisTag", "assignment");
    await fewer("found by a tag");
    await page.click("#hisClear");
    await page.fill("#hisDay", "2026-12-28");
    await until("nothing that day", async () => !(await rows.count()) && (await text("#hisMsg")));
    await page.fill("#hisDay", "2026-12-29");
    await until("that day's", async () => (await rows.count()) > 0);
    await page.click("#hisClear");
    await page.click("#hisFilt");
  });
  it("goes back to before a day on the second press, and says so when offline", async () => {
    const was = (await data()).items;
    // Every version so far is from one day, so there's nothing before it.
    await page.locator("#hisList [data-before]").first().click();
    await until("told there's none", () => page.isVisible("#toast"));
    assert.deepStrictEqual((await data()).items, was);
    // A day later there is, once everything from today is sent.
    await at("#settings/sync");
    await page.click("#ghNow");
    await until("sent", async () => JSON.stringify(Object.keys(github.tasks("items")).sort()) === JSON.stringify(Object.keys(was).sort()) && / ok/.test(await mode()));
    const now = github.now;
    github.now = () => new Date(now().getTime() + 864e5);
    await at("");
    await page.click("#addTask");
    await page.fill("#ed-title", "Tomorrow's task");
    await save();
    await at("#settings/sync");
    await page.click("#ghNow");
    await until("sent", () => Object.values(github.tasks("items")).some((i) => i.title === "Tomorrow's task"));
    await at("#settings/sync");
    await page.click("a[href='#history']");
    const go = page.locator("#hisList [data-before='2026-12-30']");
    await go.click();
    await until("asked again", async () => /1/.test(await go.textContent()) || /אחת/.test(await go.textContent()));
    assert.ok(await itemNamed("Tomorrow's task"));
    await go.click();
    await sure(page, true);
    await until("back", async () => !(await itemNamed("Tomorrow's task")));
    assert.deepStrictEqual((await data()).items, was);
    github.now = now;
  });
  it("reads older versions a page at a time, and further back for a search", async () => {
    const id = Object.keys(github.tasks("items"))[0], items = github.tasks("items");
    for (let n = 0; n < 24; n++) github.push("tasks/items.json", JSON.stringify({ ...items, [id]: { ...items[id], note: "note " + n } }));
    github.push("tasks/items.json", JSON.stringify(items));
    await at("#settings/sync");
    await page.click("a[href='#history']");
    const rows = page.locator("#hisList .li");
    await until("the first page", async () => (await page.isVisible("#hisMore")) && page.isEnabled("#hisMore")); // it's off while a page is being read
    // Opened again, last time's button isn't there to press while the list is still empty.
    await at("#settings");
    const early = await page.evaluate(() => new Promise((done) => {
      window.addEventListener("hashchange", () => requestAnimationFrame(() => done([document.getElementById("hisMore").checkVisibility(), document.querySelectorAll("#hisList .li").length].join())), { once: true });
      location.hash = "#history";
    }));
    assert.notEqual(early, "true,0", "Show older was there before the list");
    await until("the first page once more", async () => (await page.isVisible("#hisMore")) && page.isEnabled("#hisMore"));
    const first = await rows.count();
    await note(page);
    await page.click("#hisMore");
    await until("more", async () => (await rows.count()) > first);
    await at("#settings");
    await at("#history");
    await until("the first page again", () => page.isVisible("#hisMore"));
    await page.click("#hisFilt");
    await page.fill("#hisFind", "לבוחן");
    await until("found further back", async () => (await rows.count()) > 1);
    await page.click("#hisClear");
    await page.click("#hisFilt");
  });
  it("says so when it can't reach the earlier versions", async () => {
    github.online = false;
    await at("#settings");
    await at("#history");
    await until("told it's offline", () => page.locator("#hisMsg.bad").count());
    github.online = true;
    await at("#settings/sync");
    await page.click("#ghNow");
    await until("synced", async () => / ok/.test(await mode()));
  });
  it("writes a problem report that can be edited, shared, downloaded and posted, with no token in it", async () => {
    await page.evaluate((k) => window.Keel.errlog.note("test", "It broke with " + k), TOKEN);
    await at("#settings/help");
    await page.click("a[href='#report']");
    const box = () => page.inputValue("#repText");
    await until("the report", async () => /It broke with github_pat_…/.test(await box()));
    assert.ok(!(await box()).includes(TOKEN));
    assert.match(await box(), /Sync: synced/);
    assert.match(await box(), /Activity, newest first[\s\S]* synced: sent [\s\S]* opened the app, /);
    const names = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("task-center.data")).items).map((i) => i.title));
    const log = (await box()).split("Activity, newest first")[1];
    assert.ok(names.length && !names.some((n) => log.includes(n)), "a task's name is in the log");
    await page.locator("#repText").fill((await box()).replace("What happened: ", "What happened: הכפתור לא עובד"));
    await at("#settings");
    await at("#report");
    assert.match(await box(), /הכפתור/, "what was typed is gone");
    await page.uncheck("#repLog");
    assert.ok(!/Activity|opened the app/.test(await box()) && /הכפתור/.test(await box()) && /It broke/.test(await box()));
    await page.check("#repLog");
    assert.match(await box(), /הכפתור[\s\S]*It broke[\s\S]*opened the app/);
    await page.click("#repShare");
    await until("shared", () => page.evaluate(() => window.shared));
    const shared = await page.evaluate(() => window.shared);
    assert.match(shared.name, /^task-center-report-.*\.txt$/);
    assert.strictEqual(shared.text, await box());
    const file = await download(() => page.click("#repSave"));
    assert.match(file.name, /^task-center-report-\d{4}-\d\d-\d\d\.txt$/);
    assert.strictEqual(file.text, await box());
    await page.evaluate(() => { window.open = (url) => { window.opened = url; }; });
    await page.click("#repPost");
    assert.ok(await page.isVisible("#repWarn") && !(await page.evaluate(() => window.opened)), "the log was posted without asking");
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-report-warning.png"), fullPage: true });
    await page.click("#repCancel");
    assert.ok(await page.isHidden("#repWarn") && !(await page.evaluate(() => window.opened)));
    await page.click("#repPost");
    await page.click("#repWith");
    await until("told to paste it", () => text("#repMsg"));
    if (BROWSER === "chromium") assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^<!-- task-center-log -->\n```\nActivity, newest first[\s\S]*opened the app[\s\S]*```$/);
    assert.ok(!/opened the app/.test(new URL(await page.evaluate(() => window.opened)).searchParams.get("body")), "the log is in the issue's own text");
    await page.click("#repPost");
    await page.click("#repWithout");
    const url = new URL(await page.evaluate(() => window.opened));
    assert.strictEqual(url.origin + url.pathname, "https://github.com/omri-ehud/task-center/issues/new");
    assert.strictEqual(url.searchParams.get("title"), "הכפתור לא עובד");
    assert.match(url.searchParams.get("body"), /```\nTask Center [\s\S]*It broke/);
    assert.ok(!/Activity|opened the app/.test(url.searchParams.get("body")), "the log went to a public page");
    await page.uncheck("#repLog");
    await page.evaluate(() => { window.opened = ""; });
    await page.click("#repPost");
    assert.ok(await page.isHidden("#repWarn") && (await page.evaluate(() => window.opened)), "asked about a log that isn't there");
    await page.check("#repLog");
    await page.fill("#repText", "");
    await at("#settings");
    await at("#report");
    await until("an emptied report written again", async () => /What happened: \n[\s\S]*It broke/.test(await box()));
    await page.click("#report .back");
    await until("Help again", () => page.isVisible("a[href='#report']"));
  });
  it("shares a board with another person: turning it on, inviting, joining, and who a task is for", async () => {
    const place = town({ "Dana-L": "Dana", noa: "Noa" }), hubs = ["Dana-L", "noa"].map((me) => hub({ me, town: place }));
    const seed = (items, tabs, more = "") => `window.TaskSample = ${JSON.stringify({ items, ticks: {}, meta: { prefs: { tabs, hints: { off: true } } }, awaiting: {}, skipped: {}, past: {}, exams: {} })};${more}`;
    const flat = { bflat: { made: true, name: "Our flat", icon: "home", n: 4 }, btrip: { made: true, name: "Trip", icon: "star", n: 5 } };
    const dana = await device(viewport, seed({ f1: { ...T("Buy dish soap", { due: "2026-12-29" }), tab: "bflat" }, f2: { ...T("Pay the electricity bill", { due: "2026-12-31" }), tab: "bflat" }, f3: { ...T("Read chapter 3", { source: "moodle" }), tab: "bflat" }, t1: { ...T("Book the train"), tab: "btrip" }, p1: T("Private thing") }, flat), browser, false, hubs[0]);
    const synced = `localStorage.setItem("task-center.sync", ${JSON.stringify(JSON.stringify({ token: TOKEN, owner: "me", repo: "data", branch: "main" }))});`;
    const noa = await device(viewport, seed({ n1: T("Noa's own") }, {}, synced), browser, false, hubs[1]);
    const does = (p, what) => p.click(`#shareBox [data-sh=${what}]`), send = (p) => p.click("#shareBox [type=submit]");
    const sees = (p, sel) => until(sel, () => p.locator(sel).first().isVisible());
    const gone = (p) => until("the window gone", () => p.evaluate(() => !document.getElementById("shareBox").open));
    const msg = (p) => until("why not", async () => !!(await text("#sh-msg", p)));
    const pic = async (p, what) => { await note(p); if (!process.env.PICTURES) return; await p.waitForFunction(() => !document.getAnimations().length); await p.screenshot({ path: path.join(process.env.PICTURES, `${name}-group-${what}.png`) }); };
    const open = (p, k) => p.click(`.tab[data-tab=${k}]`);
    const board = (p, n) => p.evaluate((x) => { const b = [...document.querySelectorAll("#tabs .tab")].find((e) => e.textContent.includes(x)); return b && b.dataset.tab; }, n);
    // Both apps look for news, as they do whenever they're opened.
    const until2 = async (what, ok) => until(what, async () => {
      if (await ok()) return true;
      for (const p of [dana, noa]) await p.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.waitForTimeout(150);
      return ok();
    });
    const share = async (k) => { await open(dana, k); await dana.click("#boardSet"); await pic(dana, "board"); await dana.click("#boardBox [data-sh=open]"); };
    await dana.goto(base);
    await until("the app", () => dana.isVisible("#tabs .tab"));
    // Sync first, and it goes on to sharing by itself.
    await share("bflat");
    await sees(dana, "#shareBox [data-sh=setup]");
    await pic(dana, "sync");
    await does(dana, "setup");
    await until("the way to sync", () => dana.isVisible("#settings"));
    for (const n of [1, 2, 3]) await dana.click(`[data-page]:not([hidden]) [data-setup="${n}"]`);
    await dana.fill("#ghToken", TOKEN);
    await dana.fill("#ghRepo", "me/data");
    await dana.click("#ghGo");
    await sees(dana, "#sh-name");
    await pic(dana, "on");
    place.refuse.add("Dana-L");
    await send(dana);
    await msg(dana);
    await pic(dana, "refused");
    place.refuse.clear();
    await dana.fill("#sh-name", "Dana");
    await send(dana);
    await dana.fill("#sh-who", "nobody-here");
    await send(dana);
    await msg(dana);
    await dana.fill("#sh-who", "@noa");
    await send(dana);
    await sees(dana, "#shareBox .found");
    await pic(dana, "found");
    await send(dana);
    await sees(dana, "#sh-link");
    await pic(dana, "link");
    const link = await dana.inputValue("#sh-link");
    assert.strictEqual(new URL(link).hash.toLowerCase(), "#join=dana-l");
    await does(dana, "copy");
    await does(dana, "close");
    await gone(dana);
    // What came from Moodle stays on the old board.
    const k = await dana.evaluate(() => document.querySelector(".tab[aria-selected=true]").dataset.tab);
    assert.notStrictEqual(k, "bflat");
    assert.deepStrictEqual([await dana.locator("#list [data-id=f1]").count() > 0, (await data(dana)).items.f1, (await data(dana)).items.f3.tab], [true, undefined, "bflat"]);
    await pic(dana, "waiting");

    // Noa opens the link.
    await noa.goto(link);
    await sees(noa, "#sh-name");
    await send(noa);
    await sees(noa, "#shareBox [data-sh=look]");
    await pic(noa, "invited");
    await does(noa, "look");
    await until2("the invitation", () => noa.isVisible("#shareBox [data-sh=join]"));
    await pic(noa, "join");
    await does(noa, "join");
    await until2("Dana's tasks", () => noa.isVisible(`#list [data-id=f1]`));
    assert.ok(!(await data(noa)).items.f1, "a group board's task is among Noa's own");
    assert.ok(!JSON.stringify(place.gists).includes("dish soap"), "a gist holds readable tasks");
    await gone(noa);

    // A task for Noa, and the filter by person.
    await until2("Noa on the board", async () => (await dana.locator(".pwho .av").count()) === 2);
    await dana.click("#list [data-ed=f1]");
    // Claude doesn't see this board, so it's the button, even for someone with the skills, and the event has no mark.
    const cal = new URL(await dana.getAttribute("#ed-calbox a.act", "href"));
    assert.deepStrictEqual([cal.hostname, cal.searchParams.get("text"), cal.searchParams.get("details"), await dana.locator("#ed-cal").count()], ["calendar.google.com", "Buy dish soap", "", 0]);
    await dana.locator("#ed-calbox").scrollIntoViewIfNeeded();
    await pic(dana, "calendar");
    await dana.click("[data-who=noa]");
    await dana.click("[data-who='dana-l']");
    await dana.click("[data-who='dana-l']");
    await pic(dana, "form");
    await dana.click(".edf [type=submit]");
    await until2("whose it is", async () => (await noa.locator("#list .src").count()) === 1);
    if (viewport.width < 700) await dana.click("#filt");
    await dana.click("#people [data-v=noa]");
    await until("only Noa's", async () => (await dana.locator("#list .row").count()) === 1);
    await pic(dana, "filter");
    await dana.click("#people [data-v='']");
    await until("nobody's", async () => (await dana.locator("#list [data-id=f1]").count()) === 0 && (await dana.locator("#list [data-id=f2]").count()) > 0);
    await dana.click("#people [data-v=all]");
    await noa.click("#list input[data-id=f2]");
    await until2("Noa's tick", async () => (await dana.locator("#list input[data-id=f2]:checked").count()) === 1 || (await dana.locator(".done input[data-id=f2]").count()) === 1 || /Noa/.test(await text(".pcard small", dana)));
    await pic(dana, "ticked");
    // It's done, so there's still nothing to hide that can't be done yet.
    assert.strictEqual(await dana.isVisible("#grayRow"), false);
    await pic(noa, "theirs");
    await open(noa, "today");
    await pic(noa, "today");
    await open(noa, k);

    // The second board takes two presses, and can be turned down.
    await share("btrip");
    await sees(dana, "#shareBox [data-sh=ask]");
    await dana.click("#shareBox [data-sh=new]");
    await sees(dana, "#sh-who");
    await pic(dana, "again");
    await does(dana, "ask");
    await gone(dana);
    await until2("the second invitation", () => noa.isVisible(".pcard [data-sh=no]"));
    await pic(noa, "card");
    await noa.click(".pcard [data-sh=no]");
    await until("turned down", async () => !(await noa.locator(".pcard [data-sh=no]").count()));

    // The people on it: the link again, adding, and taking someone off.
    await dana.click(".pwho");
    await sees(dana, "#shareBox [data-sh=end]");
    await pic(dana, "people");
    if (await dana.locator("#shareBox [data-sh=link]").count()) { await does(dana, "link"); await does(dana, "close"); await gone(dana); await dana.click(".pwho"); }
    await does(dana, "add");
    await does(dana, "close");
    await gone(dana);
    await dana.click(".pcard [data-sh=more]");
    await sees(dana, "#sh-who");
    await does(dana, "close");
    await gone(dana);
    await open(dana, k);
    await dana.click(".pwho");
    await does(dana, "off");
    await pic(dana, "sure");
    await does(dana, "back");
    await does(dana, "off");
    await does(dana, "yes");
    await until("only Dana", async () => (await dana.locator("#shareBox .av").count()) === 1);
    await does(dana, "close");
    await until2("Noa told", () => noa.isVisible(".pcard [data-sh=keep]"));
    await pic(noa, "removed");
    await noa.click(".pcard [data-sh=keep]");
    await until("a copy of Noa's own", async () => Object.values((await data(noa)).items).some((i) => i.title === "Buy dish soap"));

    // Stopping gives the board back as it was; a board someone left can be taken off.
    await gone(dana);
    await dana.click(".pcard [data-sh=more]");
    await dana.fill("#sh-who", "noa");
    await send(dana);
    await sees(dana, "#shareBox .found");
    await send(dana);
    await does(dana, "close");
    await gone(dana);
    await until2("Noa asked back", () => noa.isVisible(".pcard [data-sh=join]"));
    await noa.click(".pcard [data-sh=join]");
    await until2("both on it again", async () => (await dana.locator(".pwho .av").count()) === 2);
    await dana.click(".pwho");
    await does(dana, "end");
    await does(dana, "yes");
    await until("Dana's own again", async () => Object.values((await data(dana)).items).some((i) => i.title === "Buy dish soap"));
    await gone(dana);
    assert.ok(await board(dana, "Our flat"));
    await until2("Noa told it ended", () => noa.isVisible(".pcard [data-sh=drop]"));
    await noa.click(".pcard [data-sh=drop]");
    await sure(noa, true);
    await until("the board gone, the copy kept", async () => !(await noa.locator(`.tab[data-tab=${k}]`).count()) && !!(await board(noa, "Our flat")));
    for (const p of [dana, noa]) await p.context().close();
  });
  it("shares a question bank: asking, joining, who added what, undoing, reports, one question or two, choosing, and as files", async () => {
    const place = town({ "Dana-L": "Dana", noa: "Noa" }), hubs = ["Dana-L", "noa"].map((me) => hub({ me, town: place }));
    const seed = `window.TaskSample = ${JSON.stringify({ items: { p1: T("Something else") }, ticks: {}, meta: { prefs: { hints: { off: true }, features: { practice: true } } }, awaiting: {}, skipped: {}, past: {}, exams: {} })};localStorage.setItem("task-center.sync", ${JSON.stringify(JSON.stringify({ token: TOKEN, owner: "me", repo: "data", branch: "main" }))});`;
    const [dana, noa] = [await device(viewport, seed, browser, false, hubs[0]), await device(viewport, seed, browser, false, hubs[1])], dor = await device(viewport, seed.split("localStorage")[0], browser, false);
    const { questions, answers } = BANK, proposals = { me: {}, claude: { "s2-4": { pick: [0], text: "Warm water gives off vapour, which feeds it.", at: "2026-12-20T08:00:00.000Z" } }, whys: {} }, M = require("../src/material.js"), material = M.blank();
    M.addTo(material, "Weather summary", M.fromMarkdown(fs.readFileSync(path.join(__dirname, "fixtures", "sample-summary.md"), "utf8")));
    const does = (p, what) => p.click(`#shareBox [data-sh=${what}]`), send = (p) => p.click("#shareBox [type=submit]");
    const sees = (p, sel) => until(sel, () => p.locator(sel).first().isVisible());
    const pic = async (p, what) => { await note(p); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) problems.push(`shared bank, ${what}: ${over} px too wide`); if (!process.env.PICTURES) return; await p.waitForFunction(() => !document.getAnimations().length); await p.screenshot({ path: path.join(process.env.PICTURES, `${name}-bank-${what}.png`), fullPage: true }); };
    const until2 = async (what, ok) => until(what, async () => {
      if (await ok()) return true;
      for (const p of [dana, noa]) await p.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.waitForTimeout(150);
      return ok();
    });
    const go = async (p, to) => { await p.evaluate((h) => { location.hash = h; }, to); };
    const write = async (p, id, words, more = async () => {}) => {
      await go(p, `#prep/${id}/add`);
      await sees(p, "#aText");
      await p.fill("#aText", words);
      for (const [n, x] of ["Snow", "Fog", "Hail"].entries()) await p.locator("[data-opt]").nth(n).fill(x);
      await p.fill("#aSit", "2025, second session");
      await p.fill("#aTopic", "Clouds and rain");
      await more();
      await p.click("#addForm [type=submit]");
      await until("it's in", async () => (await p.inputValue("#aText")) === "");
    };

    // Dana's bank, and what goes along.
    await dana.goto(base + "#prep/open");
    await sees(dana, "#bFiles");
    await dana.setInputFiles("#bFiles", [jsonFile("q.json", questions), jsonFile("a.json", answers), jsonFile("m.json", { material, proposals }), { name: "map.png", mimeType: "image/png", buffer: fs.readFileSync(path.join(ROOT, "assets", "icon-180.png")) }]);
    await sees(dana, ".go3");
    const id = (await dana.evaluate(() => location.hash)).split("/")[1], home = "#prep/" + id;
    await dana.click(`a[href='${home}/share']`);
    await sees(dana, "#bankShare");
    await pic(dana, "share");
    await dana.click("#bankShare [value=people]");
    await sees(dana, "#sh-name");
    await dana.fill("#sh-name", "Dana");
    await send(dana);
    await sees(dana, "#sh-who");
    await dana.fill("#sh-who", "noa");
    await send(dana);
    await sees(dana, "#shareBox .found");
    await send(dana);
    await sees(dana, "#sh-link");
    await pic(dana, "link");
    const link = await dana.inputValue("#sh-link");
    await does(dana, "close");
    await sees(dana, "#prep .brow");
    await go(dana, home);
    await sees(dana, ".tg");

    // Noa joins from the link, and is asked about an exam to save.
    await noa.goto(link);
    await sees(noa, "#sh-name");
    await noa.fill("#sh-name", "Noa");
    await send(noa);
    await does(noa, "look");
    await until2("the invitation", () => noa.isVisible("#shareBox [data-sh=join]"));
    await pic(noa, "join");
    await does(noa, "join");
    await until2("whether to save an exam", () => noa.isVisible("[data-save]"));
    await pic(noa, "joined");
    assert.ok(!JSON.stringify(place.gists).includes("air pressure"), "a gist holds readable questions");
    const theirs = (await noa.evaluate(() => location.hash)).split("/")[1], hers = "#prep/" + theirs;
    await noa.click("[data-save]");
    await noa.click(`#prep .act.go`);
    await sees(noa, ".tg");
    await noa.click(".tg");
    await until("Together", () => noa.isVisible(".chg, .brow"));
    await pic(noa, "together-friend");

    // Noa adds two, one of them close to Dana's, fixes a wording and reports a question.
    await write(noa, theirs, "What falls as balls of ice?");
    await write(noa, theirs, "What gives a tropical storm its energy now?", async () => { for (const [n, x] of questions.questions["s2-4"].o.entries()) await noa.locator("[data-opt]").nth(n).fill(x); });
    await write(noa, theirs, "Which zone is the driest one?", async () => { for (const [n, x] of questions.questions["s4-4"].o.entries()) await noa.locator("[data-opt]").nth(n).fill(x); });
    await go(noa, `${hers}/add/s3-2`);
    await sees(noa, "#aText");
    assert.strictEqual(await noa.locator("[data-prep=qdrop]").count(), 0, "a friend can remove a question that isn't theirs");
    await noa.fill("#aText", "Which of the clouds brings thunder?");
    await noa.click("#addForm [type=submit]");
    await sees(noa, "a[href$='/report/s3-2']");
    await go(noa, `${hers}/q/s4-4`);
    await sees(noa, "a[href$='/report/s4-4']");
    await noa.click(`a[href*='/report/']`);
    await sees(noa, "#reportForm");
    await noa.click("#reportForm [value=words]");
    await noa.fill("#rText", "The last option is cut off");
    await pic(noa, "report");
    await noa.click("#reportForm [type=submit]");

    // Dana sees who did what, and takes the wording back.
    await go(dana, home);
    await until2("what's new", () => dana.isVisible(".tg .nw"));
    await pic(dana, "row");
    await at("#settings/prep", dana);
    await sees(dana, "#prepTogether");
    await dana.selectOption("#prepTogether", "people");
    await go(dana, home);
    await sees(dana, ".pcard .pwho");
    await pic(dana, "people");
    await dana.click(".pcard .pwho");
    await sees(dana, "#shareBox .brow");
    await pic(dana, "manage");
    await does(dana, "close");
    await dana.click(`.pcard a[href='${home}/together']`);
    await until2("the report", () => dana.isVisible("a[href$='/check']"));
    await pic(dana, "together");
    await dana.click("[data-prep=tundo]");
    await until("Dana's words back", async () => /Which cloud brings thunder/.test(await dana.locator("#prep").textContent()));
    await go(dana, home + "/check");
    await sees(dana, "[data-prep=rfine]");
    await pic(dana, "check");
    await dana.click("[data-prep=rfine]");
    await until("nothing reported", async () => !(await dana.locator("[data-prep=rfine]").count()));

    // Noa reports a term that everyone has. Dana sees who did, and says it's fine, which ends it for both.
    await go(noa, hers + "/terms");
    await sees(noa, "#tRows .tdet");
    await noa.click("#tRows .tdet summary >> nth=0");
    await noa.click("#tRows [data-prep=cardshow]");
    await dots("#tRows [open]", "mistake", noa);
    await sees(noa, "#mistakeForm");
    await noa.fill("#mistakeText", "Not in the lecture");
    await noa.click("#mistakeForm [type=submit]");
    await until2("Dana has it", async () => { await go(dana, home + "/reports"); return (await dana.locator("#prep .chg", { hasText: "Not in the lecture" }).count()) === 1; });
    assert.ok(/Noa/.test(await text("#prep .chg", dana)), "it doesn't say whose report it is");
    await pic(dana, "mistakes");
    await dana.click("[data-prep=mistakefine]");
    await until("gone", async () => !(await dana.locator("#prep .chg").count()));
    await until2("gone for Noa too", async () => { await go(noa, hers + "/reports"); return (await noa.isVisible("#prep .empty")) && !(await noa.locator("#prep .chg").count()); });

    // Two that look alike.
    await go(dana, home + "/same");
    await sees(dana, "[data-prep=tjoin]");
    await pic(dana, "same");
    const firstPair = await dana.getAttribute("[data-prep=tjoin]", "data-v");
    await dana.click("[data-prep=tkeep]");
    await until("the other pair", async () => (await dana.locator("[data-prep=tjoin]").count()) && firstPair !== (await dana.getAttribute("[data-prep=tjoin]", "data-v")));
    await dana.click("[data-prep=tjoin]");
    await until("nothing left to compare", async () => !(await dana.locator("[data-prep=tkeep]").count()));

    // The new ones, and then without what Noa added.
    await go(dana, home + "/go/new");
    await sees(dana, ".opts");
    await pic(dana, "new");
    await go(dana, home + "/mine");
    await sees(dana, "[data-mine='noa|hand']");
    await dana.click("[data-mine='noa|hand']");
    await until("it's off", async () => !(await dana.isChecked("[data-mine='noa|hand']")));
    await pic(dana, "mine");
    await go(dana, home + "/list");
    await sees(dana, "#qRows .qrow");
    assert.ok(!(await dana.locator("#qRows").textContent()).includes("balls of ice"), "a question that's left out is in the list");

    // What was proposed, with names.
    const propose = async (p, at, n, why, wait) => {
      await go(p, at + "/list");
      const row = p.locator("#qRows .qrow", { hasText: "balls of ice" });
      await until2("the question in the list", () => row.count());
      await row.click();
      // Someone else's is covered until it's asked for.
      if (wait) { await until2("the other proposal", () => p.isVisible("[data-prep=reveal]")); await p.click("[data-prep=reveal]"); await sees(p, ".votes"); }
      await sees(p, "a[href*='/propose/']");
      await p.click("a[href*='/propose/']");
      await sees(p, "#propForm");
      // Before it's filled in: a picture of the whole page changes the window's size, which draws the page again.
      await pic(p, "propose");
      await p.check(`[name=propPick][value='${n}']`);
      await p.fill("#propText", why);
      assert.ok(await p.isChecked("#propShare"), "sharing a proposal isn't on by itself");
      await p.uncheck("#propShare");
      await p.check("#propShare");
      await p.click("#propForm [type=submit]");
      await sees(p, ".prop");
    };
    await propose(noa, hers, 2, "Hail is ice, and it's round.");
    await go(dana, home + "/mine");
    await sees(dana, "[data-mine='noa|hand']");
    await dana.click("[data-mine='noa|hand']");
    await until("it's on again", () => dana.isChecked("[data-mine='noa|hand']"));
    await propose(dana, home, 0, "Snow can come in balls.", true);
    await until("both, with names", async () => (await dana.locator(".votes > div").count()) === 2);
    await dana.click(".prop summary");
    await pic(dana, "proposals");

    // The summary came along. A term pressed in a question is asked for first, and what Noa knew of it is only Noa's.
    await at("#settings/prep", noa);
    await sees(noa, "#termAsk");
    await noa.check("#termAsk");
    await go(noa, hers + "/go/t2");
    await sees(noa, "#prep .qt");
    const word = noa.locator(".ask .tword").first();
    for (let n = 0; n < 6 && !(await word.count()); n++) { const was = await text(".qt", noa); await noa.click("[data-prep=next]"); await until("the next question", async () => (await text(".qt", noa)) !== was); }
    await noa.click(".ask .tword >> nth=0");
    await sees(noa, "#termTip [data-prep=cardshow]");
    await pic(noa, "term");
    await noa.click("#termTip [data-prep=cardshow]");
    await sees(noa, "#termTip [data-prep=cardrate]");
    await noa.click("#termTip [data-prep=cardrate][data-g='3']");
    const reviews = async (p) => Object.keys((await data(p)).practice || {}).filter((x) => x.startsWith("c:"));
    await until("the card kept", async () => (await reviews(noa)).length === 1);
    await write(noa, theirs, "What leaves frost on a window?");
    await go(dana, home + "/list");
    await until2("something newer from Noa", async () => /frost/.test(await dana.locator("#prep").textContent()));
    assert.deepStrictEqual(await reviews(dana), [], "a friend's flashcards came along");

    // The first files again would take everyone's additions away, so they're refused.
    await go(dana, "#prep/open");
    await sees(dana, "#bFiles");
    await dana.setInputFiles("#bFiles", [jsonFile("q.json", questions)]);
    await until("refused", async () => !!(await text("#bMsg", dana)).trim());

    // As files, for someone without GitHub, and what's in them once.
    await go(dana, home + "/file");
    const save = async (p, part) => { const [d] = await Promise.all([p.waitForEvent("download"), p.click(`#fileForm [value=${part}]`)]); return { name: d.suggestedFilename(), mimeType: "application/json", buffer: fs.readFileSync(await d.path()) }; };
    await sees(dana, "#fileForm");
    await pic(dana, "file");
    const files = [await save(dana, "questions"), await save(dana, "answers")];
    assert.ok(!Object.keys(JSON.parse(files[0].buffer).recs).some((k) => k.startsWith("a/")), "the questions file has answers");
    assert.ok(!files.some((f) => /"(?:practice|c:[^"]*)"/.test(f.buffer.toString())), "a file has someone's flashcards or progress");
    await dor.goto(base + "#prep/open");
    await sees(dor, "#bFiles");
    await dor.setInputFiles("#bFiles", files);
    await sees(dor, "[data-save]");
    const his = (await dor.evaluate(() => location.hash)).split("/")[1];
    await write(dor, his, "What makes a rainbow?");
    await go(dor, `#prep/${his}/file`);
    await sees(dor, "#fName");
    await dor.fill("#fName", "Dor");
    await pic(dor, "file-name");
    const back = await save(dor, "questions");
    await go(dana, "#prep/open");
    await sees(dana, "#bFiles");
    await dana.setInputFiles("#bFiles", [back]);
    await until("Dor's question", async () => /Dor/.test(await dana.locator("#prep").textContent()) && /rainbow/.test(await dana.locator("#prep").textContent()));
    await pic(dana, "from-file");

    // Noa leaves: the bank stays, and Dana sees it.
    await go(noa, hers + "/together");
    await sees(noa, "#prep [data-sh=open]");
    await noa.click("#prep [data-sh=open]");
    await does(noa, "end");
    await pic(noa, "leave");
    await does(noa, "yes");
    await until("it's Noa's own", async () => !(await noa.locator("#prep [data-sh=open]").count()));
    await go(noa, hers);
    await sees(noa, ".go3");
    await until2("Dana told", async () => (await dana.locator("#prep .brow").count()) === 1);
    await dana.click("#prep [data-sh=more]");
    await sees(dana, "#shareBox");
    for (const p of [dana, noa, dor]) await p.context().close();
  });
  it("disconnects on the second press, forgets the token and keeps the tasks", async () => {
    await at("#settings/sync");
    await page.click("#ghOff");
    assert.ok(await page.isVisible("#syncOn"));
    await page.click("#ghOff");
    await until("disconnected", () => page.isVisible("#syncOff"));
    assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(TOKEN));
    assert.ok(await item("old"));
  });
  it("changes language", async () => {
    await at("#settings/look");
    await page.selectOption("#setLang", lang === "he" ? "en" : "he");
    await page.waitForFunction((d) => document.documentElement.dir === d && window.shownControls, lang === "he" ? "ltr" : "rtl");
  });

  let failed = 0;
  await page.goto(base);
  for (const [n, [what, run]] of steps.entries()) {
    step = what;
    try {
      await run();
      for (const p of [page, phone, third].filter(Boolean)) {
        await note(p);
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 0) problems.push(what + ": the page is " + over + " px too wide");
      }
      console.log("  ok - " + name + ": " + what);
    } catch (e) {
      failed++;
      console.log("  FAIL - " + name + ": " + what + "\n    " + String(e.message).split("\n").slice(0, BROWSER === "android" ? 16 : 4).join("\n    ") + inFront());
    }
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, name + "-" + String(n + 1).padStart(2, "0") + ".png") });
  }
  if (camera) await camera.close();
  const unused = [...seen].filter((c) => !used.has(c)).sort();
  if (unused.length && !android) problems.push("shown but never used by a step: " + unused.join(", "));
  for (const p of problems) console.log("  FAIL - " + name + ": " + p);
  return failed + problems.length;
}

// The app from a server whose version a step can move on, as a release does.
// It says to keep files for ten minutes, as GitHub Pages does, and turns the
// service worker on, which the app does only over https. site.hold keeps a new sw.js back until it's done,
// and site.down is no internet.
async function releases() {
  const site = { version: "1.0.0", hold: null, down: false };
  site.server = http.createServer(async (q, r) => {
    if (site.down) return q.socket.destroy();
    if (site.hold && q.url.startsWith("/sw.js")) await site.hold;
    const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    fs.readFile(f, (e, body) => {
      r.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] || "text/plain", "cache-control": "max-age=600" });
      if (/index\.html$/.test(f)) body = String(body).replace(/\?v=[\d.]+/g, "?v=" + site.version);
      if (/src\/app\.js$/.test(f)) body = String(body).replace(/APP_VERSION = "[^"]+"/, `APP_VERSION = "${site.version}"`).replace('location.protocol === "https:"', "true");
      if (/sw\.js$/.test(f)) body = String(body).replace(/CACHE = "[^"]+"/, `CACHE = "task-center-v${site.version.split(".")[1]}"`);
      r.end(body);
    });
  });
  await new Promise((done) => site.server.listen(0, "127.0.0.1", done));
  return site;
}

// A release lands while the app is in use.
async function newRelease(browser, android) {
  const site = await releases(), server = site.server;
  let bad = 0, release = null;
  if (android) reach(server);
  const context = android ? await android.launchBrowser({ reducedMotion: "reduce", hasTouch: true }) : await browser.newContext({ viewport: PHONE, reducedMotion: "reduce" });
  const page = await context.newPage();
  if (android) useFinger(page);
  page.setDefaultTimeout(android ? 20000 : 10000);
  // Which version the page runs, and how far the next one got.
  const state = () => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration(), of = (w) => (w ? w.state : "none");
    return "Runs " + document.getElementById("version").textContent + ", bar " + (document.getElementById("update").hidden ? "hidden" : "shown") + ", " + location.hash
      + ", installing " + of(reg.installing) + ", waiting " + of(reg.waiting) + ", active " + of(reg.active) + ", stored " + (await caches.keys()).join(" ");
  }).catch((e) => e.message.split("\n")[0]);
  // A page stuck on its way to the next one never answers.
  const stateOr = () => Promise.race([state(), new Promise((done) => setTimeout(done, 5000, "The page doesn't answer"))]);
  const check = async (what, run) => {
    try { await run(); console.log("  ok - release: " + what); }
    catch (e) { bad++; console.log("  FAIL - release: " + what + "\n    " + String(e.message).split("\n").slice(0, BROWSER === "android" ? 16 : 4).join("\n    ") + "\n    " + await stateOr() + inFront()); }
  };
  const shown = (v) => page.waitForFunction((x) => { const el = document.getElementById("version"); return el && el.textContent.includes(x); }, v);
  // By itself, except on the slow virtual phone: Chrome can put the new version
  // off there, and then the bar has to bring it.
  const arrives = async (v) => {
    if (!android) return shown(v);
    for (const end = Date.now() + 60000; ;) {
      const now = await page.evaluate(() => ({ v: document.getElementById("version").textContent, bar: !document.getElementById("update").hidden })).catch(() => ({ v: "" }));
      if (now.v.includes(v)) return;
      if (Date.now() > end) throw new Error("still " + now.v);
      if (now.bar) await page.click("#updateBtn").catch(() => { /* it was loading already */ });
      await page.waitForTimeout(500);
    }
  };
  // The app's own clock, moved on so its timers fire.
  const later = (minutes) => page.clock.fastForward(minutes * 60000);
  const url = "http://127.0.0.1:" + server.address().port + "/";
  await page.clock.install();
  await check("the first visit says nothing about a new version", async () => {
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await shown("1.0.0");
    assert.ok(await page.isHidden("#update"));
    await page.click("#wStart");
    await page.click("[data-w=skip]");
    await page.click("[data-w=save]");
    await page.waitForSelector("#welcome", { state: "hidden" });
  });
  await check("a release that comes while the app stays open is offered, and Reload brings it", async () => {
    site.version = "1.1.0";
    await later(6);
    await page.waitForSelector("#update:not([hidden])");
    await shown("1.0.0");
    if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, "release.png") });
    await page.click("#addTask");
    assert.ok(await page.isHidden("#update"), "the bar covers the form");
    await page.click("[data-ea=cancel]");
    await page.click("#updateBtn");
    await shown("1.1.0");
    assert.ok(await page.isHidden("#update"));
    await page.click(".tab[data-tab=today]"); // a new app opens on Welcome
    assert.ok((await page.textContent("#newsName")).includes("1.1.0") && (await page.isVisible("#news")), "nothing says it was updated");
  });
  // Only Chromium can be slowed down.
  if (BROWSER !== "webkit") await check("a reload from the cache says it's loading, on a slow computer too", async () => {
    await page.addInitScript(() => requestAnimationFrame(function look() {
      const note = document.getElementById("loading");
      if (note && !note.hidden) sessionStorage.setItem("noted", "1");
      requestAnimationFrame(look);
    }));
    await page.reload();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    for (let n = 0; n < 4; n++) {
      await page.evaluate(() => sessionStorage.removeItem("noted"));
      await page.reload();
      await shown("1.1.0");
      assert.ok(await page.evaluate(() => sessionStorage.getItem("noted")), "reload " + n + " said nothing");
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  });
  await check("coming back to the app finds a release, and Not now closes the bar", async () => {
    site.version = "1.2.0";
    await page.click("#addTask");
    await page.click("[data-ea=cancel]");
    await page.evaluate(() => { const now = Date.now() + 2 * 60000; Date.now = () => now; window.dispatchEvent(new Event("focus")); });
    await page.click("#updateClose");
    assert.ok(await page.isHidden("#update"));
    await shown("1.1.0");
    // Until it's asked for, whatever the page still loads is the old version's.
    const app = await page.evaluate(async () => (await fetch("src/app.js?v=1.1.0", { cache: "reload" })).text());
    assert.ok(app.includes('"1.1.0"'), "the old page got the new version's files");
  });
  await check("opening the app after a release brings it by itself when nothing was touched", async () => {
    site.version = "1.3.0";
    await page.reload();
    await arrives("1.3.0");
    assert.ok(await page.isHidden("#update"));
  });
  await check("a page in use isn't loaded again by itself", async () => {
    site.version = "1.4.0";
    site.hold = new Promise((go) => { release = go; });
    await page.reload();
    await shown("1.3.0");
    await page.click("#addTask");
    await page.fill("#ed-title", "Half written");
    release();
    await page.waitForFunction(() => !document.getElementById("update").hidden);
    assert.strictEqual(await page.inputValue("#ed-title"), "Half written");
    await shown("1.3.0");
    site.hold = null;
  });
  await check("the add form opened from the icon's shortcut stays open", async () => {
    await page.reload();
    await arrives("1.4.0");
    site.version = "1.5.0";
    site.hold = new Promise((go) => { release = go; });
    await page.goto("about:blank");
    await page.goto(url + "#add");
    await page.waitForSelector(".edf");
    release();
    await page.waitForFunction(() => !document.getElementById("update").hidden);
    assert.ok(await page.isVisible(".edf"));
    await shown("1.4.0");
  });
  // Another page of the site, which looks for the next release the moment one takes over, as the browser may at any time.
  // The app's page can't: it's leaving just then, and the iPhone's engine loses a search whose page is gone.
  const nextDuring = async (v) => {
    const other = await context.newPage();
    await other.goto(url + "CHANGELOG.md");
    await other.evaluate(() => navigator.serviceWorker.addEventListener("controllerchange", () => navigator.serviceWorker.getRegistration().then((reg) => reg.update())));
    await page.bringToFront();
    site.version = v;
    return other;
  };
  // The version taking over once deleted the files of the one still being stored: the app then needed the internet to open.
  await check("a release found while another takes over is stored whole, and opens with no internet", async () => {
    site.hold = null;
    await page.goto("about:blank");
    await page.goto(url);
    await arrives("1.5.0");
    site.version = "1.6.0";
    await later(6);
    await page.waitForSelector("#update:not([hidden])");
    const other = await nextDuring("1.7.0");
    await page.click("#updateBtn");
    await arrives("1.7.0");
    await other.close();
    site.down = true;
    try { await page.reload(); await shown("1.7.0"); } finally { site.down = false; }
  });
  // A page on its way to one release once let the next one in too, and never loaded again.
  await check("two releases in a row bring themselves when nothing was touched", async () => {
    site.version = "1.8.0";
    await later(6);
    await page.waitForSelector("#update:not([hidden])");
    const other = await nextDuring("1.9.0");
    await page.reload();
    await arrives("1.9.0");
    await other.close();
  });
  await context.close();
  server.close();
  return bad;
}

// The app installed on the virtual phone from Chrome's own menu, and what only
// an installed app does. Its camera looks at a made-up room, where the setup
// code from a computer's screen hangs on the wall. Chrome makes a shortcut
// here: the full package, with "Add task" under the icon, needs a Google account.
async function installed(browser, android) {
  const site = await releases(), github = hub(), url = "http://127.0.0.1:" + site.server.address().port + "/";
  const wait = (ms) => new Promise((go) => setTimeout(go, ms));
  // A page in the background can be frozen, and never answers.
  const soon = (promise) => Promise.race([promise, wait(5000).then(() => null)]);
  const until = async (what, ok, seconds = 40) => {
    for (const end = Date.now() + seconds * 1000; ;) {
      const yes = await Promise.resolve().then(ok).catch(() => false);
      if (yes) return yes;
      if (Date.now() > end) throw new Error("never happened: " + what);
      await wait(400);
    }
  };
  const answer = (context) => context.route("https://api.github.com/**", async (route) => {
    const q = route.request(), headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    try {
      const a = await github.fetch(q.url(), { method: q.method(), body: q.postData() });
      await route.fulfill({ status: a.status, headers, contentType: "application/json", body: await a.text() });
    } catch (e) { await route.abort(); }
  });
  const tasks = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("task-center.data") || "{}"));
  const synced = (p) => p.evaluate(() => / ok/.test(document.getElementById("syncNow").className));
  // The phone's own screen, outside the page: menus, questions, the home screen.
  const shows = () => {
    try { adb("shell", "uiautomator", "dump", "/sdcard/screen.xml"); } catch (e) { return []; }
    return [...adb("shell", "cat", "/sdcard/screen.xml").matchAll(/<node [^>]*>/g)].map(([node]) => {
      const of = (k) => (new RegExp(" " + k + '="([^"]*)"').exec(node) || [])[1] || "", [l, t, r, b] = of("bounds").match(/\d+/g).map(Number);
      return { says: of("text") || of("content-desc"), id: of("resource-id"), kind: of("class"), x: (l + r) / 2, y: (t + b) / 2, left: l, top: t };
    });
  };
  const press = (what, seconds = 30) => until("the phone showing " + what, () => {
    const hit = shows().find((n) => what.test(n.says) || what.test(n.id));
    if (hit) adb("shell", "input", "tap", String(Math.round(hit.x)), String(Math.round(hit.y)));
    return hit;
  }, seconds);
  // The home screen, on the page with the app's icon: that can be its second one.
  const home = async () => {
    adb("shell", "input", "keyevent", "HOME");
    await wait(1500);
    if (!shows().some((n) => n.says === "Task Center")) adb("shell", "input", "swipe", "900", "1200", "150", "1200", "200");
  };
  const inApp = () => /mCurrentFocus=.*WebappActivity/.test(adb("shell", "dumpsys", "window"));

  reach(site.server);
  adb("shell", "cmd", "connectivity", "airplane-mode", "disable");
  const desk = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 3, reducedMotion: "reduce", serviceWorkers: "block" });
  const context = await android.launchBrowser({ reducedMotion: "reduce", hasTouch: true });
  for (const c of [desk, context]) await answer(c);
  const computer = await desk.newPage(), tab = await context.newPage();
  let app = null, bad = 0, asked = "";
  const openApp = async () => {
    await home();
    await press(/^Task Center$/);
    await until("the installed app in front", inApp);
    app = await until("its page", async () => {
      for (const p of context.pages()) if (await soon(p.evaluate(() => matchMedia("(display-mode: standalone)").matches && document.visibilityState === "visible").catch(() => false))) return p;
      return null;
    });
    app.setDefaultTimeout(20000);
    // Android is still growing the window as it opens, and a tap would miss.
    let was = "", same = 0;
    await until("the app's window still", async () => {
      const now = await app.evaluate(() => [innerWidth, innerHeight, visualViewport.height, document.documentElement.scrollHeight].map(Math.round).join());
      same = now === was && +now.split(",")[2] <= +now.split(",")[1] + 1 ? same + 1 : 0;
      was = now;
      return same >= 3;
    });
    app.click = (what) => finger(app.locator(what).first());
  };
  const step = async (what, run) => {
    try { await run(); console.log("  ok - installed: " + what); }
    catch (e) {
      bad++;
      console.log("  FAIL - installed: " + what + "\n    " + String(e.message).split("\n").slice(0, 12).join("\n    ") + inFront());
      console.log("    Shown: " + shows().map((n) => n.says).filter(Boolean).join(" | ").slice(0, 900));
      console.log("    Pages: " + (await Promise.all(context.pages().map((p) => soon(p.evaluate(() => location.href + " " + document.visibilityState + " standalone " + matchMedia("(display-mode: standalone)").matches + " " + document.getElementById("version").textContent + " bar " + !document.getElementById("update").hidden + " online " + navigator.onLine).catch((x) => x.message.split("\n")[0]))))).join(" / ") + asked);
    }
  };
  await step("installs from Chrome's menu, and opens from its icon with no address bar", async () => {
    await tab.goto(url);
    await tab.waitForFunction(() => navigator.serviceWorker.controller);
    // Chrome looks for a while whether the app can be installed, and a menu that opened before that never gets the line.
    await until("Chrome's menu with Install in it", async () => {
      await press(/menu_button$/);
      try { return await press(/^(Install app|Add to home screen)$/i, 5); } catch (e) { adb("shell", "input", "keyevent", "BACK"); await wait(1000); return false; }
    }, 90);
    await press(/^(Install|Add)$/);
    await press(/^Add to home screen$/i);
    await wait(2000);
    await openApp();
    assert.ok(!shows().some((n) => /url_bar/.test(n.id)), "there's an address bar");
    await tab.close();
  });
  await step("connects with its camera, from the code on a computer's screen", async () => {
    await computer.addInitScript((code) => { if (localStorage.getItem("task-center.data")) return; (0, Function)(code)(); localStorage.setItem("task-center.data", JSON.stringify(window.TaskSample)); }, SAMPLE);
    await computer.goto(url + "#settings/sync");
    for (const n of [1, 2, 3]) await computer.click(`[data-page]:not([hidden]) [data-setup="${n}"]`);
    await computer.fill("#ghToken", TOKEN);
    await computer.fill("#ghRepo", "me/data");
    await computer.click("#ghGo");
    await until("the computer connected", () => synced(computer));
    await computer.click("#ghShare");
    const code = path.join(os.tmpdir(), "task-center-code.png");
    await computer.locator("#shareQr").screenshot({ path: code });
    console.log("    " + adb("emu", "virtualscene-image", "wall", code).trim());
    adb("emu", "automation", "play", path.join(process.env.ANDROID_HOME, "emulator/resources/macros/Reset_position"));
    await app.click("#wConnect");
    await app.click("#scanGo");
    // The site asks, then Android asks for Chrome, on a slow phone long after: each is answered whenever it comes.
    await until("the camera's picture", async () => {
      if (await soon(app.evaluate(() => document.getElementById("scanVideo").videoWidth > 0))) return true;
      await press(/^(Allow|Allow while visiting the site|While using the app)$/i, 0).catch(() => {});
      return false;
    }, 70);
    adb("emu", "automation", "play", path.join(process.env.ANDROID_HOME, "emulator/resources/macros/Walk_to_image_room"));
    await until("the code read", () => app.evaluate((t) => document.getElementById("ghToken").value === t, TOKEN), 60);
    assert.ok(await app.evaluate(() => !document.getElementById("scanVideo").srcObject), "the camera is still on");
    await app.click("#ghGo");
    await until("the phone connected", () => synced(app));
    assert.deepStrictEqual((await tasks(app)).items, (await tasks(computer)).items);
  });
  await step("opens with no internet, keeps a new task, and sends it later", async () => {
    github.online = false;
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable");
    adb("reverse", "--remove", "tcp:" + site.server.address().port);
    await until("offline", () => app.evaluate(() => !navigator.onLine));
    await app.close();
    await openApp();
    await app.waitForSelector("#addTask");
    await app.click("#addTask");
    await app.fill("#ed-title", "Written on a plane");
    await app.click(".edf [type=submit]");
    const mine = (all) => Object.values(all || {}).some((i) => i.title === "Written on a plane");
    await until("the task kept", async () => mine((await tasks(app)).items));
    assert.ok(!mine(github.tasks("items")));
    github.online = true;
    reach(site.server);
    adb("shell", "cmd", "connectivity", "airplane-mode", "disable");
    await until("the task sent", () => mine(github.tasks("items")), 90);
  });
  // Playwright keeps a page thinking it's in front, so it lets go here, and each
  // look at the page is a short one of its own. No route answers for GitHub any
  // more, so there's no internet either. The app starts from nothing with its own
  // server gone too.
  const askAt = async (line, what) => {
    try {
      return await soon(new Promise((done, fail) => {
        line.onerror = () => fail(new Error("the page's line broke"));
        line.onopen = () => line.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: what, returnByValue: true } }));
        line.onmessage = (m) => { const a = JSON.parse(m.data); if (a.id === 1) done((a.result.result || {}).value); };
      }));
    } finally { line.close(); }
  };
  // Chrome can still list the page from before, so it asks the one in front.
  const ask = async (what) => {
    asked = "";
    for (const name of new Set(adb("shell", "cat", "/proc/net/unix").match(/(?<=@)\S*devtools_remote\S*/g))) {
      const port = adb("forward", "tcp:0", "localabstract:" + name).trim(), at = "127.0.0.1:" + port;
      try {
        for (const p of await (await fetch("http://" + at + "/json", { signal: AbortSignal.timeout(5000) })).json()) {
          asked += " " + name + " " + p.type + " " + p.url;
          if (p.type !== "page" || !p.url.startsWith(url)) continue;
          const to = () => new WebSocket("ws://" + at + "/devtools/page/" + p.id), front = await askAt(to(), "document.visibilityState");
          asked += " " + front;
          if (front === "visible") return await askAt(to(), what);
        }
      } catch (e) { asked += " " + name + ": " + e.message; } finally { adb("forward", "--remove", "tcp:" + port); }
    }
    return null;
  };
  await context.close();
  adb("shell", "cmd", "connectivity", "airplane-mode", "enable");
  adb("reverse", "--remove-all");
  await step("comes back from the background to a new version, and Reload brings it", async () => {
    const openIt = async () => {
      await home();
      await press(/^Task Center$/);
      await until("the installed app in front", inApp);
      await until("its page drawn", () => ask('!!document.querySelector("#addTask")'), 60);
    };
    await openIt();
    await home();
    reach(site.server);
    site.version = "1.1.0";
    // It looks again after a minute away.
    await wait(65000);
    await openIt();
    const bar = await until("the bar", () => ask(`(() => {
      const bar = document.getElementById("update"), b = document.getElementById("updateBtn").getBoundingClientRect();
      return !bar.hidden && b.width && [b.x + b.width / 2, b.y + b.height / 2, devicePixelRatio];
    })()`), 60);
    await wait(1000);
    const page = shows().find((n) => n.says === "Web View" || n.kind === "android.webkit.WebView");
    adb("shell", "input", "tap", String(Math.round(page.left + bar[0] * bar[2])), String(Math.round(page.top + bar[1] * bar[2])));
    await until("the new version", () => ask('document.getElementById("version").textContent.includes("1.1.0") && document.getElementById("update").hidden'), 60);
    assert.ok(inApp());
  });
  adb("shell", "cmd", "connectivity", "airplane-mode", "disable");
  await desk.close();
  site.server.close();
  return bad;
}

// A reload never shows a page that isn't finished: no white in the dark theme,
// no missing tasks, no English before the Hebrew. It films the reload, with
// a script held back long enough for a half-made page to be painted. Every
// frame has to look like the page before the reload, and to hold the same
// tasks and words: on a dark page, missing tasks are too few pixels to see.
async function reload(browser, base) {
  let bad = 0;
  for (const c of [
    { what: "dark, as the computer is", scheme: "dark", wait: { "app.js": 500 } },
    { what: "dark picked on a light computer", scheme: "light", theme: "dark", wait: { "app.js": 500 } },
    { what: "a theme of the dark half", scheme: "dark", dark: "arcade", wait: { "app.js": 500 } },
    { what: "light", scheme: "light", wait: { "tasks.js": 500 } },
    { what: "Hebrew, its words last", scheme: "dark", lang: "he", wait: { "he.js": 900 } },
  ]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: c.scheme, locale: "en-GB", serviceWorkers: "block" });
    try {
      let slow = false, held = 0, noted = false;
      await context.route(base, async (route) => {
        // The new page waits until the old one has drawn its note: a busy computer can take longer than any set time.
        // With no note at all it goes on after 5 seconds, and the check below fails.
        for (let n = 0; slow && n < 25 && (!n || !noted); n++) await new Promise((done) => setTimeout(done, 200));
        await route.continue();
      });
      await context.route("**/*.js?*", async (route) => {
        const ms = slow && c.wait[new URL(route.request().url()).pathname.split("/").pop()];
        if (ms) { held++; await new Promise((done) => setTimeout(done, ms)); }
        await route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await page.exposeFunction("noteDrawn", () => { noted = true; });
      await page.addInitScript(([code, theme, lang, dark]) => {
        if (localStorage.getItem("task-center.data")) return;
        if (theme) localStorage.setItem("task-center.theme", theme);
        if (dark) localStorage.setItem("task-center.theme.dark", dark);
        if (lang) localStorage.setItem("task-center.lang", lang);
        (0, Function)(code)();
        localStorage.setItem("task-center.data", JSON.stringify(window.TaskSample));
      }, [SAMPLE, c.theme, c.lang, c.dark]);
      // What each frame is about to show. The browser runs this only for frames it paints.
      await page.addInitScript(() => {
        const text = (id) => (document.getElementById(id) || {}).textContent;
        window.painted = [];
        requestAnimationFrame(function look() {
          const { theme } = document.documentElement.dataset;
          const note = document.getElementById("loading");
          if (note && !note.hidden) {
            sessionStorage.setItem("noted", note.textContent);
            return void window.noteDrawn();
          }
          window.painted.push(JSON.stringify([theme, document.dir, text("headline"), text("tabs"), document.querySelectorAll("#list .row").length]));
          requestAnimationFrame(look);
        });
      });
      await page.goto(base);
      await page.waitForSelector("#list .row");
      await page.evaluate(() => document.fonts.ready);
      // On a busy computer the tasks can be there before the first frame is.
      await page.waitForFunction(() => window.painted.length);
      const shown = () => page.evaluate(() => [...new Set(window.painted)]);
      const full = (await shown()).pop();
      const film = [], cdp = await context.newCDPSession(page);
      cdp.on("Page.screencastFrame", (f) => {
        film.push({ at: f.metadata.timestamp * 1000, png: f.data });
        cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => { /* the film ended */ });
      });
      await cdp.send("Page.startScreencast", { format: "png" });
      // A busy computer can take a while to film the first frame.
      for (let n = 0; n < 100 && !film.length; n++) await page.waitForTimeout(100);
      await page.waitForTimeout(300);
      const before = PNG.sync.read(Buffer.from(film[film.length - 1].png, "base64"));
      slow = true;
      const start = Date.now();
      await page.reload();
      await page.waitForSelector("#list .row");
      // A busy computer can film the first frame a while after the tasks are there.
      const filmed = () => film.filter((f) => f.at > start);
      for (let n = 0; n < 100 && !filmed().length; n++) await page.waitForTimeout(100);
      await page.waitForTimeout(300);
      await cdp.send("Page.stopScreencast");
      const after = filmed();
      assert.ok(held && after.length, "nothing was held back or filmed");
      assert.deepStrictEqual(await shown(), [full], "a frame showed an unfinished page");
      const note = await page.evaluate(() => sessionStorage.getItem("noted"));
      assert.ok(note && /[֐-׿]/.test(note) === (c.lang === "he"), "the old page didn't say it's loading: " + note);
      assert.ok(await page.isHidden("#loading"), "the new page still says it's loading");
      after.forEach((f, n) => {
        if (process.env.PICTURES) fs.writeFileSync(path.join(process.env.PICTURES, `reload-${c.scheme}${c.theme || c.dark || ""}${c.lang || ""}-${n}.png`), Buffer.from(f.png, "base64"));
        const now = PNG.sync.read(Buffer.from(f.png, "base64"));
        let off = 0;
        for (let i = 0; i < now.data.length; i += 4) if (Math.abs(now.data[i] - before.data[i]) > 40) off++;
        // A font arriving a moment later (nothing is cached here) changes about 2%; a missing list or theme, 14% or more.
        const share = off / (now.data.length / 4);
        assert.ok(share < 0.05, `${Math.round(f.at - start)} ms after the reload, ${(share * 100).toFixed(1)}% of the page looked different`);
      });
      console.log("  ok - reload: " + c.what);
    } catch (e) {
      bad++;
      console.log("  FAIL - reload: " + c.what + "\n    " + String(e.message).split("\n").slice(0, 6).join("\n    "));
    }
    await context.close();
  }
  return bad;
}

// Test builds and the unreleased one, with the real service worker and
// stand-ins for GitHub's two addresses. The build's own code goes for the
// real tasks the way any code of the app would, and never reaches them.
async function builds(browser) {
  const REPO = "omri-ehud/task-center", A = "a".repeat(40), B = "b".repeat(40), M = "c".repeat(40), M2 = "d".repeat(40);
  const read = (r, url) => {
    const f = path.join(ROOT, decodeURIComponent(url.split("?")[0]).replace(/\/$/, "/index.html"));
    fs.readFile(f, (e, body) => {
      r.writeHead(body ? 200 : 404, { "content-type": TYPES[path.extname(f)] || "text/plain" });
      if (body && /src\/app\.js$/.test(f)) body = String(body).replace('location.protocol === "https:"', "true");
      r.end(body);
    });
  };
  const server = http.createServer((q, r) => read(r, q.url));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Jerusalem", locale: "en-GB", reducedMotion: "reduce" });
  const pull = (number, title, sha, labels, from = REPO) => ({ number, title, state: "open", updated_at: new Date(Date.now() - 7200000).toISOString(), labels: labels.map((name) => ({ name })), head: { sha, ref: "feature/" + number, repo: { full_name: from } }, base: { repo: { full_name: REPO } } });
  let pulls = [pull(1, "Ten more themes", A, ["test build"]), pull(2, "Not for testing", B, []), pull(3, "Someone else's code", B, ["test build"], "stranger/task-center")];
  let notes = [], main = M, down = false;
  const written = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await context.route("https://api.github.com/**", async (route) => {
    const q = route.request(), at = new URL(q.url()).pathname.replace("/repos/" + REPO + "/", "");
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "*" } });
    if (q.method() !== "GET") { written.push(q.method() + " " + at); return route.fulfill({ status: 200, headers: cors, json: {} }); }
    if (down) return route.fulfill({ status: 403, headers: cors, json: {} });
    const answer = at === "pulls" ? pulls : at === "contents/changes" ? [{ name: "README.md" }, ...notes] : at === "commits/main" ? { sha: main } : pulls.find((p) => at === "pulls/" + p.number);
    return route.fulfill({ status: answer ? 200 : 404, headers: cors, json: answer || {} });
  });
  await context.route("https://raw.githubusercontent.com/**", async (route) => {
    const [, sha, f] = /task-center\/(\w{40})\/([^?]*)/.exec(route.request().url());
    const from = path.join(ROOT, f);
    if (f === "changes/waiting.md") return route.fulfill({ status: 200, headers: cors, body: "### Added\n- Week: starts on Sunday.\n\n### Added\n- Boards: drag them into order.\n" });
    if (!fs.existsSync(from)) return route.fulfill({ status: 404, headers: cors, body: "" });
    let body = fs.readFileSync(from);
    if (f === "index.html") body = String(body).replace("<html", '<html data-build="' + sha + '"');
    if (f === "src/app.js") body = String(body).replace('location.protocol === "https:"', "true");
    return route.fulfill({ status: 200, headers: cors, contentType: "text/plain", body });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let bad = 0;
  const check = async (what, run) => {
    try { await run(); console.log("  ok - builds: " + what); }
    catch (e) { bad++; console.log("  FAIL - builds: " + what + "\n    " + String(e.message).split("\n").slice(0, 6).join("\n    ")); }
  };
  const picture = async (n) => { if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, "builds-" + n + ".png") }); };
  const running = (sha) => page.waitForFunction((x) => (document.documentElement.dataset.build || "") === x && document.querySelector("#list .row"), sha);
  // The real storage, whatever page is open: read in a frame of its own, which no build's code runs in.
  const real = async () => {
    const other = await context.newPage();
    await other.route("**/plain", (r) => r.fulfill({ contentType: "text/html", body: "<p>plain</p>" }));
    const cdp = await context.newCDPSession(other);
    await cdp.send("Network.enable");
    await cdp.send("Network.setBypassServiceWorker", { bypass: true });
    await other.goto(url + "plain");
    const all = await other.evaluate(() => ({ ...localStorage }));
    await other.close();
    return all;
  };
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const about = async (part) => { await page.evaluate((h) => { location.hash = h; }, "#settings/" + part); };
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate((code) => {
    (0, Function)(code)();
    localStorage.setItem("task-center.data", JSON.stringify(window.TaskSample));
    localStorage.setItem("task-center.news", "99.0.0");
    localStorage.setItem("task-center.base", JSON.stringify({ head: null, seen: [], shas: {}, docs: {} }));
  }, SAMPLE);
  await page.reload();
  await running("");
  const TOKEN_KEY = JSON.stringify({ token: "not-a-real-one", owner: "someone", repo: "data", branch: "main" });
  let before;

  await check("lists only this repo's pull requests with the label, and says when GitHub is busy", async () => {
    down = true;
    await about("tests");
    await page.waitForFunction(() => document.getElementById("testMsg").classList.contains("bad"));
    down = false;
    await page.click("#testAgain");
    await page.waitForSelector("[data-build]:is(button)");
    assert.deepStrictEqual(await page.locator("#testList b").allTextContents(), ["Ten more themes"]);
    await picture("list");
  });
  await check("opens a build on a copy, and its changes, its sync and its token never reach the real ones", async () => {
    await page.evaluate((c) => localStorage.setItem("task-center.sync", c), TOKEN_KEY);
    before = await real();
    await page.click("button[data-build='1']");
    await running(A);
    await page.waitForSelector(".testrun");
    await picture("open");
    assert.strictEqual(await page.evaluate(() => localStorage.getItem("task-center.sync")), null, "the build can read the token");
    await page.locator("#list input[type=checkbox][data-id]").first().click();
    await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("task-center.data")).ticks).length);
    const tried = await page.evaluate(async () => {
      let kept = true, wrote = true;
      try { localStorage.setItem("task-center.sync", "x"); } catch (e) { kept = false; }
      try { await fetch("https://api.github.com/repos/someone/data/git/commits", { method: "POST", body: "{}" }); } catch (e) { wrote = false; }
      return [kept, wrote];
    });
    assert.deepStrictEqual(tried, [false, false]);
    assert.deepStrictEqual(written, []);
    const now = await real();
    for (const k of Object.keys(before)) if (k !== "task-center.log" && k !== "task-center.activity") assert.strictEqual(now[k], before[k], "the build changed the real " + k);
  });
  await check("a build open already is still there after a reload, and can't open another", async () => {
    await page.reload();
    await running(A);
    await about("tests");
    await page.waitForFunction(() => document.getElementById("testMsg").textContent);
    assert.strictEqual(await page.locator("#testList li").count(), 0);
    assert.ok(await page.isDisabled("#unrel"));
    await about("about");
    await page.evaluate(() => { location.hash = ""; });
  });
  await check("offers a newer commit of the build and keeps what was tried, then says when it's finished", async () => {
    const ticks = () => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("task-center.data")).ticks));
    const had = await ticks();
    pulls[0].head.sha = B;
    await page.reload();
    await page.waitForSelector("#testNewer");
    await picture("newer");
    await page.click("#testNewer");
    await running(B);
    assert.strictEqual(await ticks(), had);
    await page.waitForLoadState("networkidle");
    assert.ok(!(await page.locator("#testNewer").count()), "the newest build says there's a newer one");
    pulls[0].state = "closed";
    const said = await page.textContent(".testrun span");
    await page.reload();
    await page.waitForFunction((x) => { const el = document.querySelector(".testrun span"); return el && el.textContent !== x; }, said);
  });
  await check("goes back to the real tasks and leaves nothing behind", async () => {
    await page.click("#testBack");
    await running("");
    assert.ok(!(await page.locator(".testrun").count()));
    const now = await real();
    assert.deepStrictEqual(Object.keys(now).filter((k) => k.startsWith("testing")), []);
    assert.strictEqual(now["task-center.data"], before["task-center.data"]);
    assert.strictEqual(now["task-center.sync"], TOKEN_KEY);
    assert.deepStrictEqual(await page.evaluate(async () => (await caches.keys()).filter((k) => k.includes("-preview-"))), []);
  });
  await check("the unreleased switch says when nothing waits, opens main when something does, and closes it", async () => {
    await about("about");
    await page.click("#unrel");
    await page.waitForFunction(() => !document.getElementById("unrel").checked && !document.getElementById("unrel").disabled);
    assert.ok(await page.textContent("#unrelMsg"));
    await picture("nothing");
    notes = [{ name: "waiting.md" }];
    await page.clock.install();
    await page.clock.fastForward(120000);
    await page.click("#unrel");
    await running(M);
    main = M2;
    await page.reload();
    await page.waitForSelector("#testNewer");
    await page.click("#testNewer");
    await running(M2);
    await about("about");
    assert.ok(await page.isChecked("#unrel"));
    // Go back is in reach with a window open over the app, too.
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.click("#testBack", { trial: true });
    await page.waitForTimeout(600);
    await picture("computer");
    await page.setViewportSize({ width: 390, height: 844 });
    await picture("unreleased");
    // Its changelog starts with what isn't released yet.
    await about("news");
    await page.waitForFunction(() => document.querySelectorAll("#newsList section").length === 5);
    assert.ok(!/\d\.\d/.test(await page.textContent("#newsList h3")));
    await page.waitForTimeout(400);
    await picture("waiting");
    await about("about");
    await page.click("#unrel");
    await running("");
    assert.strictEqual((await real())["task-center.data"], before["task-center.data"]);
  });
  await check("nothing went wrong on the way", async () => assert.deepStrictEqual(errors, []));
  await context.close();
  server.close();
  return bad;
}

// Motion and the app's own menus, with motion on: the tours above run with it reduced.
async function moving(browser, base, { name, viewport, lang, touch, android }) {
  const context = android ? await android.launchBrowser({ hasTouch: true }) : await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, locale: "en-GB", serviceWorkers: "block" });
  let step = "";
  try {
    const page = await context.newPage();
    if (android) useFinger(page);
    page.setDefaultTimeout(android ? 20000 : 5000);
    const problems = [];
    page.on("pageerror", (e) => problems.push(e.message));
    await page.addInitScript(([code, l]) => {
      if (l) localStorage.setItem("task-center.lang", l);
      (0, Function)(code)();
      const boards = Object.fromEntries(["Work", "Family", "Garden", "Music", "Trips"].map((n, i) => ["b" + i, { made: true, name: n, icon: "star", n: 10 + i }]));
      window.TaskSample.meta.prefs = { tabs: boards, hints: { off: true } };
      localStorage.setItem("task-center.data", JSON.stringify(window.TaskSample));
    }, [SAMPLE, lang]);
    const press = (sel) => (android ? page.click(sel) : touch ? page.locator(sel).first().tap() : page.locator(sel).first().click());
    const still = () => page.waitForFunction(() => !document.getAnimations().length);
    const picture = async (what) => { if (process.env.PICTURES) await page.screenshot({ path: path.join(process.env.PICTURES, `motion-${name}-${what}.png`) }); };
    const ticks = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("task-center.data")).ticks).length);
    // Presses a select: the app's menu opens, inside the screen, and the browser's own doesn't.
    const menuOf = async (sel) => {
      await page.locator(sel).first().scrollIntoViewIfNeeded();
      await still();
      await press(sel);
      await page.waitForSelector(".menu:not([inert])");
      await still();
      const m = await page.evaluate(() => { const r = document.querySelector(".menu").getBoundingClientRect(); return { in: r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, own: CSS.supports("selector(select:open)") && !!document.querySelector("select:open"), top: document.querySelector(".menu").contains(document.elementFromPoint(r.left + r.width / 2, r.top + 24)) }; });
      assert.deepStrictEqual(m, { in: true, own: false, top: true }, "the menu of " + sel);
    };
    const gone = () => page.waitForSelector(".menu", { state: "detached" });

    step = "nothing moves while the page fills";
    await page.goto(base);
    await page.waitForSelector("#list .row");
    assert.strictEqual(await page.evaluate(() => document.getAnimations().length), 0);

    step = "the list stays still behind Settings, whatever is pressed there";
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      window.listMoves = [];
      Element.prototype.animate = function (...how) {
        if (this.closest("#list, .ghost")) window.listMoves.push(location.hash + " moved " + this.textContent.trim().slice(0, 40));
        return animate.apply(this, how);
      };
    });
    for (const tab of ["today", "university"]) {
      await press(`.tab[data-tab=${tab}]`);
      await still();
      // Another board may move as it opens. Only what Settings does counts.
      await page.evaluate(() => { window.listMoves = []; });
      const where = () => page.evaluate(() => [scrollY, document.getElementById("list").getBoundingClientRect().top]);
      await press("#setOpen");
      await page.waitForSelector("#setMenu a");
      await still();
      const inWindow = await page.evaluate(() => document.getElementById("settings").classList.contains("over")), at = await where();
      const go = async (sel, part) => {
        await press(sel);
        await page.waitForSelector(`[data-part="${part}"]:not([hidden])`);
        await still();
        if (inWindow) assert.deepStrictEqual(await where(), at, part + " moved the page behind");
      };
      for (const part of await page.$$eval("#setMenu a:not([hidden])", (all) => all.map((a) => a.dataset.to))) {
        await go(`#setMenu [data-to=${part}]`, part);
        for (const to of await page.$$eval(`[data-part=${part}] a.setrow[href^="#"]`, (all) => all.map((a) => a.getAttribute("href")))) {
          await go(`[data-part=${part}] a.setrow[href="${to}"]`, to.split("/").pop().replace("#", ""));
          await go(".setp:not([hidden]) .back", part);
        }
        if (!inWindow) {
          await press(".setp:not([hidden]) .back");
          await page.waitForSelector("#setNav:not([hidden])");
          await still();
        }
      }
      if (inWindow && tab === "today") assert.ok(await page.isVisible("#newsOpen"), "the news card went while Settings was over it");
      await press(inWindow ? "#setX" : "#setNav .back");
      await page.waitForFunction(() => document.getElementById("settings").hidden);
      await still();
      assert.ok(await page.isHidden("#newsOpen"), "the news stayed after it was read"); // the invitation to a new feature stays in the card
      assert.deepStrictEqual(await page.evaluate(() => window.listMoves), [], "the list moved on " + tab);
    }
    await press(".tab[data-tab=today]");
    await still();

    step = "a tick is saved before its move ends, and leaves nothing behind";
    const before = await ticks();
    // Looked at in the page, at the first moment a row moves: a phone's tap arrives later than the press.
    await page.evaluate(() => {
      window.firstMove = null;
      const look = () => {
        const moving = document.getAnimations().some((a) => a.effect.target.matches(".ghost, #list .row"));
        if (moving) window.firstMove = Object.keys(JSON.parse(localStorage.getItem("task-center.data")).ticks).length;
        else requestAnimationFrame(look);
      };
      look();
    });
    await press("#list .row:not(.done) input[data-id]:enabled");
    await page.waitForFunction(() => window.firstMove !== null);
    assert.strictEqual(await page.evaluate(() => window.firstMove), before + 1);
    await still();
    await page.waitForSelector(".ghost", { state: "detached" });

    step = "sorting with the app's menu";
    await press("[data-tab=university]");
    if (!(await page.locator("#sortA").isVisible())) await press("#filt");
    await menuOf("#sortA");
    await picture("sort");
    await press(".menu [role=option]:nth-child(3)");
    await gone();
    assert.strictEqual(await page.inputValue("#sortA"), "course");
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), "sortA");

    step = "Escape closes the menu and not the form";
    await press("#addTask");
    await menuOf("#ed-place");
    await picture("form");
    await page.keyboard.press("Escape");
    await gone();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".menu:not([inert])");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await gone();
    assert.strictEqual(await page.evaluate(() => document.getElementById("ed-place").selectedIndex === document.getElementById("ed-place").length - 1), true);
    await press(".edf [data-ea=cancel]");
    await page.waitForSelector(".edf", { state: "detached" });

    step = "a menu in the boards window, which closes with a move";
    await press("[data-tab=other]");
    await press("#boardSet");
    await press("#boardBox [data-bd=ask]");
    await menuOf("#bd-to");
    await picture("board");
    await page.keyboard.press("Escape");
    await gone();
    assert.ok(await page.evaluate(() => document.getElementById("boardBox").open), "Escape closed the window too");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("boardBox").open);

    step = "a menu in Settings";
    await page.evaluate(() => { location.hash = "#settings/look"; });
    await menuOf("#setLang");
    await picture("settings");
    await page.keyboard.press("Escape");
    await gone();
    assert.ok(await page.isVisible("#setLang"), "Escape closed Settings too");
    await page.evaluate(() => { location.hash = ""; });

    if (!android) {
      step = "a menu goes with its select when the screen's height changes, as when a phone's keyboard goes away";
      await page.waitForFunction(() => document.getElementById("settings").hidden);
      await press("#addTask");
      await menuOf("#ed-place");
      const full = page.viewportSize();
      await page.setViewportSize({ ...full, height: full.height - 80 });
      // By its select, or as low as fits when there's no room for it there.
      await page.waitForFunction((high) => {
        const m = document.querySelector(".menu:not([inert])"), s = document.getElementById("ed-place").getBoundingClientRect(), r = m && m.getBoundingClientRect();
        return m && innerHeight === high && ([r.top - s.bottom, s.top - r.bottom].some((x) => Math.abs(x - 4) < 1) || Math.abs(high - 8 - r.bottom) < 1) && r.top >= 0 && r.bottom <= high;
      }, full.height - 80);
      await page.keyboard.press("Escape");
      await gone();
      await page.setViewportSize(full);
      await press(".edf [data-ea=cancel]");
      await page.waitForSelector(".edf", { state: "detached" });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    if (!touch) {
      step = "the wheel and a drag move the board bar";
      await page.setViewportSize({ width: 800, height: 860 });
      await page.waitForFunction(() => document.getElementById("settings").hidden);
      const box = await page.locator("#tabs").boundingBox(), left = () => page.evaluate(() => Math.abs(document.getElementById("tabs").scrollLeft));
      await page.evaluate(() => { document.getElementById("tabs").scrollLeft = 0; });
      const open = await page.getAttribute(".tab[aria-selected=true]", "data-tab");
      await page.mouse.move(box.x + 400, box.y + 30);
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(() => document.getElementById("tabs").scrollLeft);
      const at = await left();
      await page.mouse.down();
      await page.mouse.move(box.x + 300, box.y + 30, { steps: 5 });
      await page.mouse.up();
      assert.ok((await left()) > at, "the drag didn't move it");
      assert.strictEqual(await page.getAttribute(".tab[aria-selected=true]", "data-tab"), open, "the drag opened a board");
    }
    assert.deepStrictEqual(problems, []);
    console.log("  ok - motion and menus: " + name);
    return 0;
  } catch (e) {
    console.log("  FAIL - motion and menus: " + name + ", " + step + "\n    " + String(e.message).split("\n").slice(0, 8).join("\n    ") + inFront());
    return 1;
  } finally { await context.close(); }
}

(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    fs.readFile(f, (e, body) => { r.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] || "text/plain" }); r.end(body); });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await (BROWSER === "webkit" ? webkit : chromium).launch();
  // `node test/browser.js phone release` runs only those.
  const only = process.argv.slice(2), wanted = (name) => !only.length || only.includes(name);
  let bad;
  if (BROWSER === "android") {
    // One phone, so one after the other.
    const [android] = await _android.devices();
    reach(server);
    bad = [];
    for (const how of [{ name: "phone", lang: "he", scheme: "light" }, { name: "phone-english", lang: "", scheme: "dark" }]) {
      if (!wanted(how.name)) continue;
      cleanChrome();
      bad.push(await tour(browser, base, { ...how, viewport: PHONE, touch: true, android }));
    }
    cleanChrome();
    if (wanted("release")) bad.push(await newRelease(browser, android));
    cleanChrome();
    if (wanted("installed")) bad.push(await installed(browser, android));
    cleanChrome();
    reach(server);
    if (wanted("motion")) bad.push(await moving(browser, base, { name: "android", lang: "he", touch: true, android }));
    await android.close();
  } else {
    bad = await Promise.all([
      wanted("computer") && tour(browser, base, { name: "computer", viewport: { width: 1280, height: 860 }, lang: "", scheme: "dark" }),
      wanted("phone") && tour(browser, base, { name: "phone", viewport: PHONE, lang: "he", scheme: "light", touch: true }),
      wanted("release") && newRelease(browser),
      // It films the page the way only Chromium can.
      BROWSER !== "webkit" && wanted("reload") && reload(browser, base),
      // Its stand-in for GitHub's files answers a service worker, which only Chromium lets a test do.
      BROWSER !== "webkit" && wanted("builds") && builds(browser),
      wanted("motion") && moving(browser, base, { name: "phone", viewport: PHONE, lang: "he", touch: true }),
      wanted("motion") && moving(browser, base, { name: "computer", viewport: { width: 1280, height: 860 } }),
    ]);
  }
  await browser.close();
  server.close();
  if (bad.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "\nFAILED" : "\nAll steps passed.");
})();
