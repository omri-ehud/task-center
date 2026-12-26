// Ask Claude, on window.TaskCenter.createAsk: a window where the person
// writes a question, sees every word that goes with it, and opens Claude
// with it filled in. Nothing leaves the app before Open Claude or Copy.
//
// A template is a question with the message that goes with it. The app comes
// with a few, and the person's own sync in meta/prefs.asks: { <id>: { q, m,
// one, n } }, where `one` marks those about a single task. One of the app's
// own that was changed is kept under its id, and { gone: true } hides it. The
// tasks are never part of a template.
(function () {
  const CLAUDE = "https://claude.ai/new?q=";
  // Tests by others found that phones take links up to about this long. Past it the text is copied too.
  const SAFE = 2000;

  function createAsk({ i18n, motion, esc, icon, db, about }) {
    const { $, say } = window.TaskCenter.dom;
    const { t } = i18n;
    const box = $("askBox");
    const OURS = {
      day: { q: t("Plan my day"), m: t("Put my tasks in a good order for today, with a time for each one.") },
      first: { q: t("What should I do first?"), m: t("Pick one task to start with now, and say why.") },
      wait: { q: t("What can wait?"), m: t("Tell me which tasks can move to another day, and to which day.") },
      week: { q: t("Plan my week"), m: t("Spread my tasks over the next seven days, so that no day is too full.") },
      split: { q: t("Split this into small steps"), m: t("Give me steps of up to 30 minutes each, in order."), one: true },
      start: { q: t("How do I start?"), m: t("Give me the first small thing to do, and what I need for it."), one: true },
      long: { q: t("How long will this take?"), m: t("Estimate the time, and say what could make it longer."), one: true },
    };
    let saved = {},
      now = null; // the open window: { id, filled }, where `filled` is the message a template last put in
    const plainQ = (s) => s.trim().toLowerCase();
    const asks = (one) =>
      Object.entries({ ...Object.fromEntries(Object.entries(OURS).map(([k, v], n) => [k, { ...v, n: n - 100 }])), ...saved })
        .filter(([, a]) => a && a.q && !a.gone && !!a.one === !!one)
        .map(([id, a]) => ({ ...a, m: a.m || "", id }))
        .sort((a, b) => a.n - b.n || a.id.localeCompare(b.id));
    const matching = (typed) => { const q = plainQ(typed); return asks(now.id).filter((a) => (" " + plainQ(a.q)).includes(" " + q)); };
    const fitted = () => asks(now.id).find((a) => plainQ(a.q) === plainQ($("askQ").value));

    // ---- The window ----
    const askHtml = () => `<form novalidate><h2 tabindex="-1">${now.id ? t("Ask Claude about this task") : t("Ask Claude")}</h2>
<div class="ef"><label for="askQ">${t("Your question")}</label><div class="askq"><input type="text" id="askQ" dir="auto" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="askList" aria-autocomplete="list" /><button type="button" id="askMore" aria-expanded="false" aria-controls="askList" aria-label="${t("Templates")}" title="${t("Templates")}">${icon("more")}</button><div id="askList" role="listbox" aria-label="${t("Templates")}" hidden></div></div></div>
<div class="ef"><label for="askM">${t("Message")}</label><textarea id="askM" rows="3" dir="auto"></textarea></div>
<div class="ef"><label for="askT">${t("Tasks sent with it. Always current, never saved.")}</label><textarea id="askT" rows="6" dir="auto"></textarea></div>
<p class="ehint" id="askHint"></p>
<p class="msg" role="status"><span id="askMsg"></span> <button type="button" class="act" id="askUndo" hidden>${t("Undo")}</button></p>
<button type="button" class="act warn" id="askGone" hidden>${t("Remove this template")}</button>
<div class="eq"><a class="act go" id="askGo" target="_blank" rel="noopener noreferrer">${t("Open Claude")}</a><button type="button" class="act" id="askCopy">${t("Copy")}</button><button type="button" class="act" id="askClose">${t("Cancel")}</button><button type="button" class="act eend" id="askSave" aria-label="${t("Save as a template")}" title="${t("Save as a template")}">${t("Save")}</button></div></form>`;
    const whole = () => ["askQ", "askM", "askT"].map((id) => $(id).value.trim()).filter(Boolean).join("\n\n");
    function drawAsk() {
      const q = $("askQ"), a = fitted(), link = CLAUDE + encodeURIComponent(whole()), long = link.length > SAFE;
      $("askSave").disabled = !q.value.trim() || (!!a && a.m === $("askM").value.trim());
      $("askGone").hidden = !a;
      $("askGo").href = link;
      $("askHint").textContent = t("Open Claude puts this in a new chat, and you press send there.") + (long ? " " + t("It's long, so it's copied too, in case you need to paste it.") : "");
      now.long = long;
    }

    // ---- The list under the question ----
    const shows = () => !$("askList").hidden;
    function showList(on) {
      const q = $("askQ").value, fits = matching(fitted() ? "" : q);
      $("askList").innerHTML = fits.length
        ? fits.map((a, n) => `<div role="option" id="askO${n}" data-askpick="${esc(a.id)}" aria-selected="false" dir="auto">${esc(a.q)}</div>`).join("")
        : `<p class="hint" role="status">${q.trim() ? t("No template fits. Save makes a new one from this question.") : t("No templates yet. Save makes one from your question.")}</p>`;
      $("askList").hidden = !on;
      for (const id of ["askQ", "askMore"]) $(id).setAttribute("aria-expanded", on);
      $("askQ").removeAttribute("aria-activedescendant");
    }
    function moveTo(by) {
      const all = [...$("askList").querySelectorAll("[role=option]")];
      if (!all.length) return;
      const was = all.findIndex((o) => o.ariaSelected === "true"), at = was < 0 ? (by > 0 ? 0 : all.length - 1) : (was + by + all.length) % all.length;
      all.forEach((o, n) => { o.ariaSelected = String(n === at); });
      all[at].scrollIntoView({ block: "nearest" });
      $("askQ").setAttribute("aria-activedescendant", all[at].id);
    }
    // A message written here gives way to the template's, and Undo brings it back.
    function pick(id) {
      const a = asks(now.id).find((x) => x.id === id), was = { q: $("askQ").value, m: $("askM").value, filled: now.filled };
      $("askQ").value = a.q;
      $("askM").value = now.filled = a.m;
      showList(false);
      told("");
      if (was.m.trim() && was.m !== was.filled && was.m !== a.m)
        told(t("The template's message replaced yours."), () => {
          $("askQ").value = was.q;
          $("askM").value = was.m;
          now.filled = was.filled;
        });
      drawAsk();
      $("askM").focus();
    }
    // A line about what just happened, with Undo when it can be.
    function told(text, undo, bad) {
      say("askMsg", text, bad);
      $("askUndo").hidden = !undo;
      $("askUndo").onclick = undo && (async () => {
        try { await undo(); told(t("Undone")); }
        catch (e) { told(t("Couldn't undo that"), null, true); }
        drawAsk();
      });
    }
    // `id` is the task it's about, or nothing for the list on screen.
    function openAsk(id, q = "") {
      now = { id, filled: "" };
      box.innerHTML = askHtml();
      $("askT").value = about(id);
      $("askQ").value = q;
      typed();
      box.showModal();
      if (matchMedia("(max-width: 700px)").matches) motion.rise(box);
      if (!q) $("askQ").focus();
      else box.querySelector("h2").focus();
    }
    function typed() {
      const a = fitted();
      // The template's message comes with its question, unless one was written here.
      if (a && $("askM").value === now.filled) $("askM").value = now.filled = a.m;
      drawAsk();
    }

    // ---- Templates ----
    async function writeAsk(id, a) {
      const ref = db.doc("meta/prefs"), s = await ref.get(), all = s.exists ? s.data() : {}, was = (all.asks || {})[id], asks = { ...all.asks };
      if (a) asks[id] = a;
      else delete asks[id];
      saved = asks;
      await ref.set({ ...all, asks });
      return () => writeAsk(id, was);
    }
    async function changeAsk(id, a, done) {
      try {
        const undo = await writeAsk(id, a);
        drawAsk();
        told(done, undo);
      } catch (e) { told(t("That didn't save. Try again."), null, true); }
    }
    function saveAsk() {
      const was = fitted(), a = { q: $("askQ").value.trim(), m: $("askM").value.trim(), n: was ? was.n : Math.max(0, ...Object.values(saved).map((x) => (x && x.n) || 0)) + 1 };
      if (now.id) a.one = true;
      now.filled = $("askM").value;
      return changeAsk(was ? was.id : "a" + Date.now().toString(36), a, was ? t("Template updated") : t("Template saved"));
    }
    const removeAsk = () => { const { id } = fitted(); return changeAsk(id, OURS[id] && { gone: true }, t("Template removed")); };

    async function copyAsk() {
      try { await navigator.clipboard.writeText(whole()); told(t("Copied")); }
      catch (e) { told(t("Couldn't copy it. Select the text and copy it."), null, true); }
    }
    box.addEventListener("submit", (e) => e.preventDefault());
    box.addEventListener("input", (e) => {
      if (e.target.id !== "askQ") return drawAsk();
      typed();
      showList(!!e.target.value.trim());
    });
    box.addEventListener("keydown", (e) => {
      if (e.target.id !== "askQ" || e.isComposing) return;
      const on = box.querySelector("[role=option][aria-selected=true]");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!shows()) showList(true);
        moveTo(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Enter" && shows() && on) pick(on.dataset.askpick);
      else if (e.key === "Escape" && shows()) showList(false); // the list first, then the window
      else return;
      e.preventDefault();
    });
    box.addEventListener("click", (e) => {
      if (e.target === box) return box.close(); // beside the window
      const o = e.target.closest("[data-askpick]"), b = e.target.closest("button, a");
      if (o) return pick(o.dataset.askpick);
      if (shows() && !e.target.closest(".askq")) showList(false);
      if (!b) return;
      if (b.id === "askMore") {
        showList(!shows());
        $("askQ").focus();
      }
      else if (b.id === "askCopy") copyAsk();
      else if (b.id === "askGo") { if (now.long) copyAsk(); }
      else if (b.id === "askSave") saveAsk();
      else if (b.id === "askGone") removeAsk();
      else if (b.id === "askClose") box.close();
    });

    // ---- The bar on Today ----
    const askChips = () => asks().map((a) => `<button type="button" class="qchip" data-askq="${esc(a.q)}"><span dir="auto">${esc(a.q)}</span></button>`).join("");
    $("askBar").addEventListener("submit", (e) => {
      e.preventDefault();
      openAsk(null, $("askText").value.trim());
      $("askText").value = "";
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("#askTop, [data-askt], [data-askq]");
      if (b) openAsk(b.dataset.askt, b.dataset.askq);
    });
    db.doc("meta/prefs").onSnapshot((sn) => {
      saved = (sn.exists && sn.data().asks) || {};
      $("askChips").innerHTML = askChips();
    });
  }

  createAsk.CLAUDE = CLAUDE;
  createAsk.ICONS = {
    ask: '<path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-5 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/>',
    more: '<path d="M6 9l6 6 6-6"/>',
  };
  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createAsk = createAsk;
})();
