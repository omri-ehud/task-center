// The guide behind a hint's Proceed, on window.TaskCenter.createGuide: it
// dims the app except for the next thing to press, and says what to do
// there. The person makes each change; the guide moves on when it's made.
//
// A step is { at, text, done, open, before, after, ok, field }. open() goes to
// the page it's on, when that isn't the last step's. at() is the part to
// leave lit and text() what to do with it. With done() the step ends by
// itself once that's true, and after() runs. Without it there's a Next
// button, which waits for ok(). before() runs as the step begins, and
// `field` puts the cursor in it. A step with `press` isn't shown: the guide
// presses at() itself, to take the person to the next one.
(function () {
  const PAD = 6, GAP = 14, EDGE = 12, WAIT = 3000; // ms for a page or a form to open

  function createGuide({ i18n, motion }) {
    const { t } = i18n;
    const root = document.createElement("div"), dim = document.createElement("div"), ring = document.createElement("div"), box = document.createElement("div");
    root.className = "guide";
    root.setAttribute("role", "dialog");
    dim.className = "gdim";
    ring.className = "gring";
    box.className = "gbox";
    box.tabIndex = -1;
    root.append(dim, ring, box);
    let steps = [], n = 0, on = false, lit = null, was = "", ended = null, lost = null, since = 0;

    function quit() {
      if (!on) return;
      on = false;
      motion.dialogOut(root).then(() => { if (!on) root.remove(); });
      ended();
    }
    function toStep(k) {
      n = k;
      lit = null;
      was = "";
      since = Date.now();
      if (n >= steps.length) quit();
      else if (steps[n].open) steps[n].open();
    }
    function explain(step) {
      const last = n === steps.length - 1, back = n > 0 && !steps[n - 1].done, shown = steps.filter((s) => !s.press);
      box.innerHTML = `${shown.length > 1 ? `<small>${t("Step {n} of {of}", { n: shown.indexOf(step) + 1, of: shown.length })}</small>` : ""}<p></p><div class="eq"><button type="button" class="act" id="guideStop">${t("Stop")}</button>${back ? `<button type="button" class="act" id="guideBack">${t("Back")}</button>` : ""}${step.done ? "" : `<button type="button" class="act go" id="guideNext">${last ? t("Finish") : t("Next")}</button>`}</div>`;
      box.querySelector("p").textContent = step.text();
    }
    const toView = (el) => el.scrollIntoView({ block: el.offsetHeight > innerHeight / 2 ? "start" : "center" });
    // `dim` stops presses and has a hole where the lit part is. The dark itself is the ring's shadow, so its corners are round.
    function aim(el) {
      const w = innerWidth, h = innerHeight, r = el.getBoundingClientRect();
      const x1 = Math.max(0, r.left - PAD), y1 = Math.max(0, r.top - PAD), x2 = Math.min(w, r.right + PAD), y2 = Math.min(h, r.bottom + PAD);
      const now = [x1, y1, x2, y2, w, h, box.offsetHeight].join();
      if (now === was) return;
      was = now;
      dim.style.clipPath = `polygon(evenodd, 0 0, ${w}px 0, ${w}px ${h}px, 0 ${h}px, 0 0, ${x1}px ${y1}px, ${x2}px ${y1}px, ${x2}px ${y2}px, ${x1}px ${y2}px, ${x1}px ${y1}px)`;
      Object.assign(ring.style, { left: x1 + "px", top: y1 + "px", width: x2 - x1 + "px", height: y2 - y1 + "px" });
      const bw = box.offsetWidth, bh = box.offsetHeight;
      const top = y2 + GAP + bh <= h ? y2 + GAP : y1 - GAP - bh >= 0 ? y1 - GAP - bh : h - bh - EDGE;
      const mid = Math.min(w - bw - EDGE, Math.max(EDGE, (x1 + x2 - bw) / 2));
      Object.assign(box.style, { left: mid + "px", top: top + "px" });
    }
    function frame() {
      if (!on) return;
      requestAnimationFrame(frame);
      const step = steps[n];
      if (step.done && step.done()) {
        if (step.after) step.after();
        toStep(n + 1);
        return;
      }
      const el = step.at();
      if (!el || !el.getClientRects().length) {
        // It's on its way, or it isn't there: something was changed or closed on the way.
        if (Date.now() - since > WAIT) {
          quit();
          lost();
        }
        return;
      }
      if (step.press) {
        if (!lit) el.click();
        lit = el;
        return;
      }
      since = Date.now();
      if (el !== lit) {
        const first = !lit;
        lit = el;
        // A window of the browser's own is above everything else, so the guide goes inside it.
        const home = el.closest("dialog") || document.body;
        if (root.parentNode !== home) home.append(root);
        if (first) {
          if (step.before) step.before();
          explain(step);
        }
        toView(el);
        if (first) (step.field ? el : box).focus({ preventScroll: true });
      }
      if (!step.done) box.querySelector("#guideNext").disabled = !!step.ok && !step.ok();
      // A page that opens scrolls to its own top a moment later, so the part is brought back.
      const r = el.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= innerHeight) toView(el);
      aim(el);
    }
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      e.stopPropagation(); // not a press of the page under it
      if (b.id === "guideStop") quit();
      else toStep(n + (b.id === "guideBack" ? -1 : 1));
    });
    dim.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("keydown", (e) => {
      if (!on || e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      quit();
    }, true);

    return {
      on: () => on,
      // Goes through `list`, and calls end() when it's over, finished or stopped.
      // It calls missing() too when a step's part never came.
      run(title, list, end, missing) {
        steps = list;
        ended = end;
        lost = missing;
        on = true;
        root.setAttribute("aria-label", title);
        box.replaceChildren();
        dim.style.clipPath = "";
        toStep(0);
        frame();
      },
    };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createGuide = createGuide;
})();
