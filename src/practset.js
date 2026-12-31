// The settings of practising, on window.TaskCenter.createPracticeSettings. They're one set of controls (#prepLive): in
// Settings, Exam prep, and in a window over the question while it's open, so the two can never say different things.
//
//   open(noTerms)   the window, out of the button #pracSet: a sheet on a phone. noTerms: this bank has nothing to explain
//   draw()          the controls as they're saved
(function () {
  const SHOWS = ["each", "some", "end", "never"];

  function createPracticeSettings({ motion, place, showPrefs, setShow }) {
    const { $, createDialog } = window.TaskCenter.dom;
    const live = $("prepLive"), home = $("prepHome"), box = $("pracBox"), none = $("explainNone");
    const showSel = $("prepShow"), nIn = $("prepN"), sizes = $("prepSize");
    // Which are on until they're turned off, and which the other way round.
    const SWITCHES = [["termAsk", "explain", false], ["prepTopic", "topic", true], ["prepTimer", "timer", false], ["prepWhys", "whys", true], ["prepProposed", "proposed", true], ["prepSlips", "slips", true]];

    const win = createDialog(box, motion, { place, from: () => $("pracSet") });
    async function leavePrefs() {
      if (box.inert || !box.open) return;
      await win.shut();
      none.hidden = true;
      home.append(live);
      // The page was drawn again since, so the button that opened it is another one.
      if ($("pracSet")) $("pracSet").focus({ preventScroll: true });
    }
    win.onLeave(leavePrefs);
    $("pracDone").addEventListener("click", leavePrefs);
    window.addEventListener("hashchange", leavePrefs);
    function openPrefs(noTerms) {
      if (box.open) return;
      none.hidden = !noTerms;
      $("pracIn").append(live);
      win.open();
      box.querySelector("h2").focus({ preventScroll: true });
    }

    function drawLive() {
      const p = showPrefs();
      showSel.value = p.show;
      nIn.value = p.n;
      $("prepNBox").hidden = p.show !== "some";
      for (const [id, key, on] of SWITCHES) $(id).checked = p[key] == null ? on : p[key];
      for (const b of sizes.children) b.setAttribute("aria-pressed", b.value === (p.size || "m"));
    }
    showSel.addEventListener("change", () => { if (SHOWS.includes(showSel.value)) setShow({ show: showSel.value }); });
    nIn.addEventListener("change", () => setShow({ n: Math.min(50, Math.max(2, Math.round(Number(nIn.value)) || 10)) }));
    for (const [id, key] of SWITCHES) $(id).addEventListener("change", () => setShow({ [key]: $(id).checked }));
    sizes.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setShow({ size: b.value }); });
    return { open: openPrefs, draw: drawLive };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createPracticeSettings = createPracticeSettings;
})();
