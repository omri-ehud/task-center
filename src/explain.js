// Terms in the question being practised, on window.TaskCenter.createExplain: each one is highlighted, and its definition
// shows beside it while a mouse is on it, when the keyboard reaches it, or after a press, which keeps it open.
//
//   words(text, material)   the text as HTML, its terms as buttons that practice.js sends to press()
//   press(b), shut()        shut() also before the page is drawn again, since the term goes with it
(function () {
  function createExplain({ root, motion, place, esc, el }) {
    const M = window.TaskCenter.material;
    let from = null, box = null, held = false, defs = {}; // the term whose definition shows, and whether a press keeps it
    const termWords = (text, material) => {
      defs = material.terms;
      return M.termsIn(text, material, new Set()).map((x) => (x.to ? `<button type="button" class="tword" data-prep="explain" data-v="${esc(x.to)}">${esc(x.s)}</button>` : esc(x.s))).join("");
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
      const x = defs[b.dataset.v];
      if (!x) return;
      from = b;
      box = el("div", "mdef tip");
      box.id = "termTip";
      box.setAttribute("role", "tooltip");
      const p = el("p", "");
      p.dir = "auto";
      p.append(el("b", "", x.w.join(", ") + ":"), " ", x.def);
      box.append(p);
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
    }

    const termAt = (e) => e.target.closest && e.target.closest("[data-prep=explain]");
    // The mouse can go from the term onto its definition, to read or select it.
    const inside = (x) => !!x && !!box && (from.contains(x) || box.contains(x));
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const b = root.contains(e.target) && termAt(e);
      if (b && !held) showTip(b);
      else if (box && !held && !inside(e.target)) shut();
    });
    root.addEventListener("focusin", (e) => { const b = termAt(e); if (b && b.matches(":focus-visible")) showTip(b); });
    root.addEventListener("focusout", (e) => { if (box && e.target === from) shut(); });
    document.addEventListener("pointerdown", (e) => { if (box && !inside(e.target)) shut(); }, true);
    document.addEventListener("keydown", (e) => {
      if (!box || e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      shut();
    }, true);
    const stay = () => { if (box) place.menu(box, rectOf(from)); };
    window.addEventListener("resize", stay);
    document.addEventListener("scroll", (e) => { if (!box || !box.contains(e.target)) stay(); }, true);
    return { words: termWords, press: pressTerm, shut };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createExplain = createExplain;
})();
