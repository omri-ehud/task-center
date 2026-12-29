// Terms in the question being practised, on window.TaskCenter.createExplain: each one is highlighted, and its definition
// shows beside it while a mouse is on it, when the keyboard reaches it, or after a press, which keeps it open.
//
//   words(text, material)   the text as HTML, its terms as buttons that practice.js sends to press()
//   start(id, material)     what the box starts with: the question whether it's remembered, or its definition (cardpages.js)
//   cover(id)               its definition is asked for again the next time
//   acts(id, material)      what can be done to a term, as buttons that show once it was pressed, and act(b) does what one says
//   choose(select)          what a choice in its menu does
//   stay()                  puts the box beside its term again, after what's in it changed
//   press(b), shut()        shut() also before the page is drawn again, since the term goes with it
(function () {
  function createExplain({ root, motion, place, esc, el, start, cover, acts, act, choose }) {
    const M = window.TaskCenter.material;
    let from = null, box = null, held = false, material = null; // the term whose definition shows, and whether a press keeps it
    const termWords = (text, m) => {
      material = m;
      return M.termsIn(text, m, new Set()).map((x) => (x.to ? `<button type="button" class="tword" data-prep="explain" data-v="${esc(x.to)}">${esc(x.s)}</button>` : esc(x.s))).join("");
    };
    // Under the last line of a term that's broken over two.
    const rectOf = (b) => [...b.getClientRects()].pop() || b.getBoundingClientRect();
    function shut() {
      if (!box) return;
      const was = box, b = from;
      box = from = null;
      held = false;
      was.removeAttribute("id");
      was.inert = true;
      b.classList.remove("said");
      b.removeAttribute("aria-describedby");
      motion.dropOut(was, rectOf(b)).then(() => was.remove());
    }
    function showTip(b) {
      if (from === b) return;
      shut();
      if (!material.terms[b.dataset.v]) return;
      cover(b.dataset.v);
      from = b;
      box = el("div", "mdef tip");
      box.id = "termTip";
      box.setAttribute("role", "tooltip");
      box.innerHTML = start(b.dataset.v, material);
      box.addEventListener("click", (e) => { const to = e.target.closest("[data-prep]"); if (to) act(to); });
      box.addEventListener("change", (e) => choose(e.target));
      // Pressing a button there leaves the focus on the term, or the box would close before the press ends.
      box.addEventListener("mousedown", (e) => { if (e.target.closest("[data-prep]")) e.preventDefault(); });
      box.addEventListener("focusout", (e) => { if (box && !inside(e.relatedTarget)) shut(); });
      document.body.append(box);
      place.menu(box, rectOf(b));
      b.classList.add("said");
      b.setAttribute("aria-describedby", "termTip");
      motion.dropIn(box, rectOf(b));
    }
    function pressTerm(b) {
      if (from === b && held) return shut();
      showTip(b);
      held = !!box;
      if (!held) return;
      const row = el("div", "mdo");
      row.innerHTML = acts(b.dataset.v, material);
      box.append(row);
      place.menu(box, rectOf(b));
    }

    const inMenu = () => !!document.activeElement && !!document.activeElement.closest(".menu");
    const termAt = (e) => e.target.closest && e.target.closest("[data-prep=explain]");
    // The mouse can go from the term onto its definition, to read or select it.
    const inside = (x) => !!x && !!box && (from.contains(x) || box.contains(x) || (held && !!x.closest && !!x.closest(".menu"))); // its three dots open a menu over the page
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const b = root.contains(e.target) && termAt(e);
      if (b && !held) showTip(b);
      else if (box && !held && !inside(e.target)) shut();
    });
    root.addEventListener("focusin", (e) => { const b = termAt(e); if (b && b.matches(":focus-visible")) showTip(b); });
    root.addEventListener("focusout", (e) => { if (box && e.target === from && !inside(e.relatedTarget)) shut(); });
    // The box is at the end of the page, so Tab goes from the term into it.
    root.addEventListener("keydown", (e) => {
      const first = e.key === "Tab" && !e.shiftKey && box && e.target === from && box.querySelector("[data-prep]");
      if (first) { e.preventDefault(); first.focus(); }
    });
    document.addEventListener("pointerdown", (e) => { if (box && !inside(e.target)) shut(); }, true);
    document.addEventListener("keydown", (e) => {
      if (!box || e.key !== "Escape" || inMenu()) return;
      if (box.contains(document.activeElement)) from.focus();
      e.preventDefault();
      e.stopPropagation();
      shut();
    }, true);
    const stay = () => { if (box) place.menu(box, rectOf(from)); };
    window.addEventListener("resize", stay);
    document.addEventListener("scroll", (e) => { if (!box || !box.contains(e.target)) stay(); }, true);
    return { words: termWords, press: pressTerm, stay, shut };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createExplain = createExplain;
})();
