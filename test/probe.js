// Shows what the virtual phone's camera sees. For a look, not to merge.
const http = require("http"), fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const { _android } = require("playwright");
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8" });
(async () => {
  const server = http.createServer((q, r) => { if (q.url === "/jsQR.js") { r.writeHead(200, { "content-type": "text/javascript" }); return r.end(fs.readFileSync(path.join(__dirname, "..", "src/vendor/jsqr/jsQR.js"))); } r.writeHead(200, { "content-type": "text/html" }); r.end("<video id=v playsinline muted></video><script src=/jsQR.js></script>"); }).listen(0);
  await new Promise((d) => server.once("listening", d));
  const port = server.address().port; adb("reverse", "tcp:" + port, "tcp:" + port);
  adb("shell", "pm", "clear", "com.android.chrome"); for (const p of ["CAMERA", "POST_NOTIFICATIONS"]) adb("shell", "pm", "grant", "com.android.chrome", "android.permission." + p);
  const [phone] = await _android.devices(); const c = await phone.launchBrowser({ permissions: ["camera"] }); const page = await c.newPage();
  await page.goto("http://127.0.0.1:" + port + "/");
  try { await c.grantPermissions(["camera"], { origin: "http://127.0.0.1:" + port }); } catch (e) { console.log("grant", e.message.split("\n")[0]); }
  console.log("cameras", await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).map((d) => d.kind + ":" + d.label).join()));
  console.log("open", await page.evaluate(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } }); v.srcObject = s; await v.play(); return s.getVideoTracks()[0].label + " " + v.videoWidth + "x" + v.videoHeight; } catch (e) { return e.name + " " + e.message; } }));
  const look = async (when) => console.log("LOOK " + when + "\n" + await page.evaluate(() => { const k = document.createElement("canvas"), x = k.getContext("2d"); k.width = v.videoWidth || 1; k.height = v.videoHeight || 1; x.drawImage(v, 0, 0); const d = x.getImageData(0, 0, k.width, k.height), code = jsQR(d.data, k.width, k.height); const s = document.createElement("canvas"), y = s.getContext("2d"); s.width = 78; s.height = 30; y.drawImage(v, 0, 0, 78, 30); const z = y.getImageData(0, 0, 78, 30).data; let out = "code " + (code && code.data) + "\n"; for (let r = 0; r < 30; r++) { for (let q = 0; q < 78; q++) out += " .:-=+*#%@"[Math.min(9, Math.floor(z[(r * 78 + q) * 4 + 1] / 26))]; out += "\n"; } return out; }));
  await look("at first");
  for (const m of (process.env.MACROS || "").split(",").filter(Boolean)) { try { console.log("macro", m, adb("emu", "automation", "play-with-loop" === m ? "" : "play", m)); } catch (e) { console.log("macro failed", String(e.stdout) + e.stderr); } for (let n = 0; n < 6; n++) { await page.waitForTimeout(2500); await look(m + " " + n); } }
  await c.close(); server.close(); process.exit(0);
})().catch((e) => { console.log("PROBE FAILED", e.message); process.exit(1); });
