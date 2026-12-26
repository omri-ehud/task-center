// The "Reporting and Debugging" page (#report, opened from Settings), on
// window.TaskCenter.startReport. It writes what the app knows about a
// problem into one box: the version, the device, the errors keel's
// errlog.js kept and, unless its box is unticked, activity.js's log. Nothing leaves the device until the person shares,
// downloads or posts it, and they can change every word of it first.
(function () {
  const ISSUES = "https://github.com/omri-ehud/task-center/issues/new";
  const MAX = 6000; // GitHub refuses an address much longer than this
  const START = "Task Center "; // the line the app's own part starts with

  // Where Post on GitHub goes: the person's words first, then the app's part
  // as it is. What doesn't fit is left out from the end, the oldest activity first (`cut`).
  function issueUrl(text) {
    const lines = text.trim().split("\n");
    const at = lines.findIndex((l) => l.startsWith(START));
    const said = (at < 0 ? lines : lines.slice(0, at)).join("\n").replace(/^What happened:\s*/, "").trim();
    const rest = at < 0 ? [] : lines.slice(at);
    const title = (said.split("\n")[0] || "Problem report").slice(0, 80);
    const url = (words, part) => ISSUES + "?title=" + encodeURIComponent(title) + "&body=" +
      encodeURIComponent(words + (part.length ? "\n\n```\n" + part.join("\n") + "\n```" : ""));
    let words = said, cut = false;
    while (url(words, rest).length > MAX) {
      cut = true;
      if (rest.length) rest.pop();
      else words = [...words].slice(0, -100).join("");
    }
    return { url: url(words, rest), cut };
  }

  function startReport({ i18n, store, sync, activity, version }) {
    const { t } = i18n;
    const { $, say, download } = window.TaskCenter.dom, { withActivity } = window.TaskCenter;
    const { errlog, platform } = window.Keel;
    let touched = false;
    const logged = (text) => withActivity(text, $("repLog").checked ? activity.asText() : "");

    // en-only: whoever fixes the app reads it, whatever language it runs in
    async function compose() {
      let kept = "unknown";
      try { kept = (await navigator.storage.persisted()) ? "yes" : "no"; } catch (e) { /* an older browser */ }
      const s = sync.state, all = errlog.list().reverse();
      const installed = platform.bundled || matchMedia("(display-mode: standalone)").matches;
      return logged([
        "What happened: ", "",
        START + version + (installed ? ", installed" : ", in a browser tab"),
        navigator.userAgent,
        "Screen " + innerWidth + "x" + innerHeight + ", language " + i18n.lang + ", theme " + document.documentElement.dataset.theme,
        "Sync: " + s.mode + (s.detail ? ", " + errlog.clean(s.detail, 200) : "") + ", tasks: " + Object.keys(store.all().items).length + ", storage protected: " + kept,
        "",
        all.length ? "Errors, newest first (UTC):\n\n" + errlog.asText(all) : "No errors noted on this device.",
      ].join("\n"));
    }
    async function openReport() {
      if (location.hash !== "#report") return;
      say("repMsg", "");
      $("repWarn").hidden = true;
      if (touched) return;
      const text = await compose();
      if (!touched) $("repText").value = text;
    }
    // What was typed stays until the app is opened again, or the box is emptied.
    $("repText").addEventListener("input", () => { touched = !!$("repText").value.trim(); });
    $("repLog").addEventListener("change", () => { $("repWarn").hidden = true; $("repText").value = logged($("repText").value); });
    const asFile = () => ({ name: "task-center-report-" + new Date().toLocaleDateString("en-CA") + ".txt", type: "text/plain", text: $("repText").value });
    const asShare = ({ name, type, text }) => ({ files: [new File([text], name, { type })] });
    // The device's own share menu, where there is one that takes a file.
    try { $("repShare").hidden = !navigator.canShare(asShare(asFile())); } catch (e) { /* no share menu here: Download does it */ }
    $("repShare").addEventListener("click", async () => {
      say("repMsg", "");
      try { await navigator.share(asShare(asFile())); }
      catch (e) { if (e.name !== "AbortError") say("repMsg", t("Sharing didn't work here. Download the report and send the file."), true); }
    });
    $("repSave").addEventListener("click", () => {
      const { name, type, text } = asFile();
      download(name, type, text);
      say("repMsg", t("Report downloaded"));
    });
    // A post is public, so the log goes with it only once the person has
    // been told what that means and agreed, every time.
    const warn = (on) => { $("repWarn").hidden = !on; };
    const hasLog = () => withActivity($("repText").value, "") !== $("repText").value;
    function post(text) {
      warn(false);
      const { url, cut } = issueUrl(text);
      window.open(url, "_blank", "noopener");
      say("repMsg", cut ? t("The report is too long for GitHub's page, so its end was left out.") : "");
    }
    $("repPost").addEventListener("click", () => {
      if (!hasLog()) return post($("repText").value);
      say("repMsg", "");
      warn(true);
      $("repCancel").focus();
    });
    $("repWith").addEventListener("click", () => post($("repText").value));
    $("repWithout").addEventListener("click", () => post(withActivity($("repText").value, "")));
    $("repCancel").addEventListener("click", () => { warn(false); $("repPost").focus(); });
    window.addEventListener("hashchange", openReport);
    openReport();
  }

  if (typeof window !== "undefined") {
    window.TaskCenter = window.TaskCenter || {};
    window.TaskCenter.startReport = startReport;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { issueUrl };
})();
