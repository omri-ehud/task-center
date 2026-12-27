// Installs the app from Chrome's menu on the virtual phone and says what happens. For a look, not to merge.
const { execFileSync } = require("child_process");
const adb = (...a) => { try { return execFileSync("adb", a, { encoding: "utf8", timeout: 40000 }); } catch (e) { return "ERR " + e.stdout + e.stderr; } };
const wait = (ms) => new Promise((d) => setTimeout(d, ms));
const screen = () => { adb("shell", "uiautomator", "dump", "/sdcard/s.xml"); return [...adb("shell", "cat", "/sdcard/s.xml").matchAll(/<node [^>]*>/g)].map((m) => { const g = (k) => (new RegExp(" " + k + '="([^"]*)"').exec(m[0]) || [])[1] || ""; const b = g("bounds").match(/\d+/g) || [0, 0, 0, 0]; return { say: g("text") || g("content-desc"), id: g("resource-id"), pkg: g("package"), x: (+b[0] + +b[2]) / 2, y: (+b[1] + +b[3]) / 2 }; }).filter((n) => n.say || /menu_button|positive/.test(n.id)); };
const show = (when) => { const s = screen(); console.log("== " + when + "\n  " + (adb("shell", "dumpsys", "window").match(/mCurrentFocus=.*/) || [""])[0] + "\n  " + s.map((n) => n.say + (n.id ? " {" + n.id.split("/").pop() + "}" : "")).join(" | ").slice(0, 1800)); return s; };
const tap = async (re, tries = 8) => { for (let n = 0; n < tries; n++) { const hit = screen().find((x) => re.test(x.say) || re.test(x.id)); if (hit) { adb("shell", "input", "tap", String(hit.x), String(hit.y)); await wait(2500); return true; } await wait(1500); } console.log("no " + re); return false; };
(async () => {
  adb("shell", "pm", "clear", "com.android.chrome"); adb("shell", "pm", "grant", "com.android.chrome", "android.permission.POST_NOTIFICATIONS");
  adb("shell", "echo 'chrome --disable-fre --no-default-browser-check --no-first-run --unsafely-treat-insecure-origin-as-secure=http://localhost' > /data/local/tmp/chrome-command-line");
  adb("shell", "am", "set-debug-app", "--persistent", "com.android.chrome");
  adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", process.env.SITE, "-p", "com.android.chrome"); await wait(15000);
  show("opened"); await tap(/menu_button$/); show("menu");
  if (!(await tap(/^(Install app|Add to Home screen)/i, 2))) { adb("shell", "input", "swipe", "700", "1500", "700", "600", "300"); await wait(1500); show("menu, lower"); await tap(/^(Install app|Add to Home screen)/i, 3); }
  show("asked"); if (await tap(/^Install$/i, 3)) { show("installing"); } await tap(/^(Install|Add|Create)$/i, 2); show("after"); await tap(/^Add to home screen$/i, 2); await wait(25000);
  show("later"); console.log(adb("shell", "pm list packages | grep -i webapk"), adb("shell", "pm list packages | grep -i vending"));
  adb("shell", "input", "keyevent", "HOME"); await wait(2500); show("home"); if (await tap(/^Task Center$/, 3)) { await wait(6000); show("the installed app"); console.log(adb("shell", "dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' | head -3")); }
})();
