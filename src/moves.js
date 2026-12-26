// How the list moves when it changes, on window.TaskCenter.createMoves. A
// draw replaces the rows, so each is known by its task: one that's still
// there glides from where it was, a new one arrives, and one that went
// leaves as a copy while the rest close up. The rows are in their final
// places from the start and only look like they're moving, so nothing waits
// for a move and a tap lands on what's under the finger.
(function () {
  const MANY = 3; // more than this coming or going at once, as when filtering, is only a short fade

  function createMoves({ motion, feel }) {
    let inside = false, last;
    const PARTS = ".row, .excw, .edf, h2, h3, summary, .empty, .toboards";
    const seen = (r) => (r.width || r.height) && r.bottom > 0 && r.top < innerHeight;
    // Everything in the list that can move, by a name that outlives a redraw.
    function parts(root) {
      const all = new Map(), times = {};
      for (const el of root.querySelectorAll(PARTS)) {
        if (el.checkVisibility && !el.checkVisibility()) continue;
        if (el.parentElement.closest(".edf")) continue;
        const pen = el.querySelector("[data-ed]");
        const name = pen ? "task " + pen.dataset.ed : el.matches(".edf") ? "form" : el.tagName + " " + (el.firstChild ? el.firstChild.textContent : "").replace(/\d+/g, "");
        times[name] = (times[name] || 0) + 1;
        all.set(name + " " + times[name], { el, r: el.getBoundingClientRect() });
      }
      return all;
    }
    const move = (el, frames, kind, delay) => {
      const a = el.animate(frames, { ...motion.timing(kind), delay, fill: "backwards" });
      return a.finished.catch(() => { /* cancelled by the next draw */ });
    };
    function arrive(el, many) {
      // On a phone the add form is still going down over the list.
      const delay = document.querySelector("#edTop .edf") ? 260 : 0;
      const fade = { duration: 140, easing: "linear", delay, fill: "backwards" };
      if (many || feel.arrive === "fade") return el.animate([{ opacity: 0 }, { opacity: 1 }], fade);
      el.animate([{ opacity: 0 }, { opacity: 1 }], fade);
      return move(el, feel.arrive === "pop" ? [{ scale: 0.7 }, { scale: 1 }] : [{ scale: 0.94, translate: "0 -10px" }, { scale: 1, translate: "0 0" }], "sheet", delay);
    }
    function leave({ el, r }) {
      const box = el.querySelector("input[data-id]");
      if (box && box.checked) el.classList.add("done");
      el.classList.add("ghost");
      if (feel.leave === "fly") return motion.ghostOut(el, r, "end");
      const ghost = el.cloneNode(true);
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      for (const k of ["left", "top", "width", "height"]) ghost.style[k] = r[k] + "px";
      document.body.append(ghost);
      const to = feel.leave === "slide" ? { opacity: 0, translate: motion.x(36) + "px 0" } : { opacity: 0 };
      return ghost.animate([{ opacity: 1, translate: "0 0" }, to], { duration: feel.leave === "slide" ? 200 : 140, easing: "linear", fill: "forwards" }).finished.finally(() => ghost.remove());
    }

    // Runs draw(), which changes what's in root, and shows the change as a
    // move. view() names what's on screen: another board, day or search is a
    // new list, so nothing glides between them. Nor before the first touch,
    // while the page is still filling.
    function glide(root, view, draw) {
      const used = !navigator.userActivation || navigator.userActivation.hasBeenActive;
      if (inside || motion.reduced() || !used || root.hidden) {
        draw();
        if (!inside) last = view();
        return;
      }
      const was = parts(root), at = last;
      inside = true;
      try { draw(); } finally { inside = false; }
      last = view();
      if (at !== last || !was.size) return;
      const now = parts(root), stay = new Map(), come = [], go = [];
      for (const [k, { el, r }] of now) {
        if (was.has(k)) stay.set(el, was.get(k).r);
        else if (seen(r)) come.push(el);
      }
      for (const [k, p] of was) if (!now.has(k) && seen(p.r) && p.el.matches(".row, .excw")) go.push(p);
      motion.flip(stay);
      come.forEach((el) => arrive(el, come.length > MANY));
      if (go.length <= MANY) go.forEach(leave);
    }
    return { glide };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createMoves = createMoves;
})();
