// The Week tab, on window.TaskCenter.createWeek: seven days with load
// bars, every day's tasks listed, or a month. tasks.js gives it each day's
// rows and draws what html() returns. The layout is this device's own
// choice, since a phone and a computer suit different ones.
(function () {
  const KEY = "task-center-week", LAYOUTS = ["days", "list", "month"];

  // onDay(date) is { rows, n, titles }: the day's tasks as HTML, how many are
  // still to do, and their names; hidden is how many the filter leaves out. redraw() draws the page again.
  function createWeek({ i18n, locale, esc, iso, onDay, redraw }) {
    let layout = "days", from = null, picked = ""; // from: a day in the week or month shown; null is now
    try { const l = localStorage.getItem(KEY); if (LAYOUTS.includes(l)) layout = l; } catch (e) { /* private window: the default */ }

    const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const words = (d, o) => d.toLocaleDateString(locale, o);
    const today = () => iso(new Date());
    // The first day shown and how many. Weeks start on Sunday, as everywhere in the app.
    function span() {
      const d = from || new Date();
      if (layout !== "month") return { first: plus(d, -d.getDay()), days: 7 };
      const one = new Date(d.getFullYear(), d.getMonth(), 1), last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      return { first: plus(one, -one.getDay()), days: Math.ceil((one.getDay() + last.getDate()) / 7) * 7, one, last };
    }
    // The day whose tasks show under the strip or the month.
    function chosen() {
      const { first, days, one, last } = span(), a = iso(one || first), b = iso(last || plus(first, days - 1));
      return [picked, today()].find((d) => d >= a && d <= b) || a;
    }

    function daySection(d) {
      const day = onDay(iso(d)), now = iso(d) === today();
      return `<section class="wd${now ? " now" : ""}"><h2>${now ? i18n.t("Today") : esc(words(d, { weekday: "long" }))}<small>${esc(words(d, { day: "numeric", month: "short" }))}${day.rows ? "" : ", " + (day.hidden ? i18n.tn(day.hidden, "{n} hidden", "{n} hidden") : i18n.t("free"))}</small></h2>${day.rows}</section>`;
    }
    function dayButton(d, body, cls) {
      const s = iso(d), { n } = onDay(s);
      const label = words(d, { weekday: "long", day: "numeric", month: "long" }) + ", " + i18n.tn(n, "{n} task", "{n} tasks");
      return `<button type="button" class="${cls}${s === today() ? " now" : ""}" data-day="${s}" aria-pressed="${s === chosen()}" aria-label="${esc(label)}">${body}</button>`;
    }

    function html() {
      const { first, days, one } = span(), all = Array.from({ length: days }, (_, n) => plus(first, n));
      const names = { days: i18n.t("Days"), list: i18n.t("List"), month: i18n.t("Month") };
      const title = one ? words(one, { month: "long", year: "numeric" }) : new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).formatRange(first, all[6]);
      const go = (n, label) => `<button type="button" class="act" data-wk="${n}" aria-label="${esc(label)}"><span class="arr" aria-hidden="true">${n < 0 ? "‹" : "›"}</span></button>`;
      const head = `<div class="wnav"><div class="seg" role="group" aria-label="${esc(i18n.t("Layout"))}">${LAYOUTS.map((l) => `<button type="button" data-wl="${l}" aria-pressed="${l === layout}">${names[l]}</button>`).join("")}</div>
<div class="wstep">${go(-1, i18n.t("Previous"))}<b aria-live="polite">${esc(title)}</b>${go(1, i18n.t("Next"))}${from ? `<button type="button" class="act" data-wk="0">${i18n.t("Today")}</button>` : ""}</div></div>`;
      if (layout === "list") return head + `<div class="wl">${all.map(daySection).join("")}</div>`;
      const [y, m, d] = chosen().split("-").map(Number), under = daySection(new Date(y, m - 1, d));
      if (layout === "days")
        return head + `<div class="strip">${all.map((x) => {
          const { n } = onDay(iso(x));
          return dayButton(x, `<span>${esc(words(x, { weekday: "short" }))}</span><b>${x.getDate()}</b><i class="load"><i data-load="${n}"></i></i><small>${n || ""}</small>`, "sd");
        }).join("")}</div>` + under;
      return head + `<div class="mon">${all.slice(0, 7).map((x) => `<span class="mh">${esc(words(x, { weekday: "short" }))}</span>`).join("")}${all.map((x) => {
        const { n, titles } = onDay(iso(x));
        return dayButton(x, `<b>${x.getDate()}</b><span class="dots">${"<i></i>".repeat(Math.min(n, 4))}</span><span class="mt">${titles.slice(0, 2).map((s) => `<span dir="auto">${esc(s)}</span>`).join("")}${n > 2 ? `<span>+${n - 2}</span>` : ""}</span>`, x.getMonth() === one.getMonth() ? "mc" : "mc out");
      }).join("")}</div>` + under;
    }
    // Widths and heights can't be style attributes (the page's policy), so they're set after drawing. Five tasks fill a bar.
    function drawn(box) {
      for (const bar of box.querySelectorAll("[data-load]")) bar.style.height = Math.min(100, bar.dataset.load * 20) + "%";
    }

    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-wk], [data-wl], [data-day]");
      if (!b) return;
      const { wk, wl, day } = b.dataset;
      if (wl) {
        // A month and a week open on the day last looked at.
        if (from) from = new Date(chosen() + "T12:00");
        layout = wl;
        try { localStorage.setItem(KEY, wl); } catch (x) { /* private window: until it closes */ }
      } else if (day) {
        picked = day;
        if (day !== chosen()) from = new Date(day + "T12:00"); // a day of the month before or after
      }
      else if (wk === "0") { from = null; picked = ""; }
      else {
        const d = from || new Date(), n = Number(wk);
        from = layout === "month" ? new Date(d.getFullYear(), d.getMonth() + n, 1) : plus(d, 7 * n);
        picked = "";
      }
      if (from) {
        const s = span();
        if (today() >= iso(s.one || s.first) && today() <= iso(s.last || plus(s.first, 6))) from = null;
      }
      redraw();
      const [k, v] = wl ? ["wl", wl] : day ? ["day", day] : ["wk", wk], again = document.querySelector(`[data-${k}="${v}"]`);
      if (again) again.focus({ preventScroll: true });
    });

    return { html, drawn, chosen, columns: () => layout === "list" };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createWeek = createWeek;
})();
