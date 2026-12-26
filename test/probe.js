// Temporary: measures where Chrome on the virtual phone puts a tap.
const http = require("http"), { _android } = require("playwright"), { execFileSync } = require("child_process");
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8" });
(async () => {
  const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>body{margin:0}p{margin:0;height:20px}</style><input id=i><div id=r></div><script>for(let n=0;n<200;n++)r.insertAdjacentHTML("beforeend","<p id=p"+n+">"+n+"</p>");addEventListener("pointerdown",e=>{window.e={y:Math.round(e.clientY),id:e.target.id,top:Math.round(e.target.getBoundingClientRect().y)}},true)</script>';
  const s = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); });
  await new Promise((d) => s.listen(8099, "127.0.0.1", d));
  adb("reverse", "tcp:8099", "tcp:8099");
  const [phone] = await _android.devices();
  for (const o of [{ viewport: null }, { viewport: { width: 412, height: 700 }, isMobile: true, deviceScaleFactor: 2.625 }]) {
    adb("shell", "pm", "clear", "com.android.chrome"); adb("shell", "pm", "grant", "com.android.chrome", "android.permission.POST_NOTIFICATIONS");
    const c = await phone.launchBrowser({ ...o, hasTouch: true }), p = await c.newPage();
    console.log("== " + JSON.stringify(o));
    await p.goto("http://127.0.0.1:8099/");
    const look = async (what) => {
      await p.waitForTimeout(700);
      const v = await p.evaluate(() => { const v = visualViewport, r = (n) => Math.round(n); const el = document.elementFromPoint(100, 300); return { off: r(v.offsetTop), h: r(v.height), page: r(v.pageTop), inner: innerHeight, client: document.documentElement.clientHeight, scroll: r(scrollY), at300: el.id, itsTop: r(el.getBoundingClientRect().y) }; });
      await p.evaluate(() => { window.e = null; });
      await p.touchscreen.tap(100, 300); await p.waitForTimeout(300);
      const cdp = await p.evaluate(() => window.e);
      await p.evaluate(() => { window.e = null; });
      adb("shell", "input", "tap", "263", "1200"); await p.waitForTimeout(500);
      console.log(what + " " + JSON.stringify(v) + " tap300 " + JSON.stringify(cdp) + " finger1200px " + JSON.stringify(await p.evaluate(() => window.e)));
    };
    await look("start");
    await p.evaluate(() => scrollTo(0, 500)); await look("scrollTo");
    await p.evaluate(() => p150.scrollIntoView({ block: "center" })); await look("center150");
    await p.evaluate(() => p199.scrollIntoView({ block: "end" })); await look("end");
    await p.evaluate(() => p20.scrollIntoView({ block: "center" })); await look("center20");
    await p.evaluate(() => i.focus()); await look("focus");
    adb("shell", "input", "swipe", "500", "1500", "500", "700"); await look("swipe");
    await c.close();
  }
  await phone.close(); s.close();
})().catch((e) => { console.log("FAIL " + e.stack); process.exit(1); });
