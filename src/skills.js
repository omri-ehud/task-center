// What the Claude skills leave for the person, on
// window.TaskCenter.createSkills: the "Claude skills" part of Settings, and
// the line on Today while something waits for an answer. tasks.js makes it
// and draws it.
//
// Three collections feed it, all written by the skills: `awaiting` (found
// and offered), `skipped` (never offer again) and `past` (deadlines that
// went by). An answer here is what the skills would have written for the
// same answer in a chat, so they need no word of it. A calendar event is
// never made here: that takes a preview and a yes in a chat.
(function () {
  // A calendar change, a new date for a task that's here, an exam date and a
  // question wait in `awaiting` too. Turning one of those down would hide its
  // task from every later check, so they're answered in a chat.
  const ASKS = /^\s*(calendar:|📅|short name)/i;
  const canAnswer = (x, taken) => !!x.title && !!x.type && x.type !== "exam" && !x.oldDue && !ASKS.test(x.label || "") && !taken;

  // The task a suggestion becomes. What the app doesn't know in it stays.
  function taskFrom(x, today, isMoodleUrl) {
    const { id, label, found, oldDue, ...doc } = x;
    const moodle = ["lecture", "recitation"].includes(x.type) || (!x.source && (!!x.module || isMoodleUrl(x.url)));
    return { ...doc, status: "active", added: today, tab: x.tab || "university", source: moodle ? "moodle" : x.source || "email" };
  }
  const turnedDown = (x, today) => ({
    course: x.course || "", type: x.type || "", title: x.title || "", url: x.url || "", due: x.due || "", skipped: today, reason: "turned down in the app",
  });

  function createSkills({ i18n, db, esc, icon, day, today, safeUrl, isMoodleUrl, has, isOn, onToday, toast }) {
    const { t, tn } = i18n;
    const { $ } = window.TaskCenter.dom;
    const T = { run: null, awaiting: [], skipped: [], past: [] };
    const WHY = { "removed from page": t("removed"), "turned down in the app": t("turned down") };
    const STATUS = { submitted: t("submitted"), missed: t("missed") };

    const li = (x, title, details, tail) =>
      `<div class="li"><div class="who"><div class="t" dir="auto">${icon(x.type)} ${esc(title)}${tail.pill ? ` <span class="pill" dir="auto">${esc(tail.pill)}</span>` : ""}</div><div class="m">${[
        x.course && `<span dir="auto">${esc(x.course)}</span>`,
        x.due && esc(day(x.due)),
        ...details.map((d) => d && `<span dir="auto">${esc(d)}</span>`),
        x.url && `<a target="_blank" rel="noopener" href="${esc(safeUrl(x.url))}">${isMoodleUrl(x.url) ? t("Moodle") : t("link")}</a>`,
      ].filter(Boolean).join(" · ")}</div>${tail.under || ""}</div>${tail.beside || ""}</div>`;
    const answer = (act, id, words, title, go) => `<button type="button" class="act${go ? " go" : ""}" data-${act}="${esc(id)}" aria-label="${esc(words + ": " + title)}">${words}</button>`;
    const waitRow = (x) =>
      canAnswer(x, has(x.id))
        ? li(x, x.title, [], { under: `<div class="eq">${answer("sugyes", x.id, t("Add"), x.title, true)}${answer("sugno", x.id, t("Don't offer again"), x.title)}</div>` })
        : li(x, x.label || x.title || "", [x.note], { under: `<p class="hint">${t("Answer this one in a chat with Claude.")}</p>` });

    function onTodayLine() {
      const n = T.awaiting.length;
      $("skLine").hidden = !n || !isOn() || !onToday();
      $("skCount").textContent = tn(n, "{n} suggestion from Claude", "{n} suggestions from Claude");
    }
    function drawPart() {
      onTodayLine();
      const run = T.run || {};
      $("skRun").textContent = [
        run.lastRun ? t("Moodle was last checked on {d}.", { d: day(run.lastRun) }) : t("Moodle hasn't been checked yet."),
        !run.calendar || run.calendar === "primary" ? t("New events go to your main calendar.") : t("New events go to the calendar {c}.", { c: "\u2068" + run.calendar + "\u2069" }),
      ].join(" ");
      $("skWait").innerHTML = T.awaiting.map(waitRow).join("") || `<p class="hint">${t("Nothing is waiting.")}</p>`;
      $("skNever").innerHTML = T.skipped.map((x) => li(x, x.title || x.id, [WHY[x.reason] || x.reason], { beside: answer("again", x.id, t("Offer again"), x.title || x.id) })).join("") || `<p class="hint">${t("Nothing here.")}</p>`;
      $("skPastBox").hidden = !T.past.length;
      $("skPastName").textContent = t("Past and missed") + " (" + T.past.length + ")";
      $("skPast").innerHTML = T.past.map((x) => li(x, x.title || x.id, [], { pill: STATUS[x.status] || x.status })).join("");
    }

    // Only the Moodle check offers missing calendar events, and only for deadlines.
    const said = (task) => (task.source === "moodle" && task.due && !["lecture", "recitation"].includes(task.type) ? t("Added. The next Moodle check asks about a calendar event.") : t("Added to your tasks."));
    // Moves one of them from its list to `to` (a path, or none), and back on Undo.
    async function move(from, x, to, doc, words) {
      const { id, ...was } = x;
      try {
        if (to) await db.doc(to).set(doc);
        await db.doc(from).delete();
        toast(words, async () => {
          await db.doc(from).set(was);
          if (to) await db.doc(to).delete();
        });
      } catch (e) {
        toast(t("That didn't save. Try again."));
      }
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-sugyes], [data-sugno], [data-again]");
      if (!b) return;
      const { sugyes, sugno, again } = b.dataset, id = sugyes || sugno || again;
      const x = T[again ? "skipped" : "awaiting"].find((d) => d.id === id);
      if (!x || (!again && !canAnswer(x, has(id)))) return;
      if (sugyes) move("awaiting/" + id, x, "items/" + id, taskFrom(x, today(), isMoodleUrl), said(taskFrom(x, today(), isMoodleUrl)));
      else if (sugno) move("awaiting/" + id, x, "skipped/" + id, turnedDown(x, today()), t("It won't be offered again."));
      else move("skipped/" + id, x, "", null, t("The next check can offer it again."));
      // The row is gone with its button.
      $("skWaitName").focus({ preventScroll: true });
    });

    db.doc("meta/run").onSnapshot((sn) => { T.run = sn.exists ? sn.data() : null; drawPart(); });
    for (const c of ["awaiting", "skipped", "past"])
      db.collection(c).onSnapshot((sn) => { T[c] = sn.docs.map((d) => ({ ...d.data(), id: d.id })); drawPart(); });
    return { draw: drawPart, line: onTodayLine, waiting: () => T.awaiting.length, isOn };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { canAnswer, taskFrom, turnedDown };
  else {
    window.TaskCenter = window.TaskCenter || {};
    window.TaskCenter.createSkills = createSkills;
  }
})();
