// The app's drop-downs, on window.TaskCenter.startMenus. Every <select> stays
// one, for its value, its label and screen readers; pressing it opens this
// menu in place of the browser's. keel's place.js puts it by the select, clear
// of the phone's bars, and it grows out of it. A select with data-picks takes
// several, in the order they were pressed: each shows its place, pressing it
// again takes it out, and the menu stays open. One is always left, unless the
// first option is hidden: that one isn't in the menu, and is what none means.
// With data-checks too it's a menu of checkboxes: any of them or none, and an
// option "*" that checks them all, or unchecks them when all are.
(function () {
  function startMenus({ motion, place }) {
    let menu = null, from = null, top = 0, since = 0, across = 0; // top: where the select was when its menu opened; since: when the screen last changed
    const aSelect = (e) => (e.target instanceof HTMLSelectElement && !e.target.disabled && !e.target.multiple ? e.target : null);

    function shutMenu(back) {
      if (!menu) return;
      const box = menu, sel = from;
      menu = from = null;
      box.inert = true;
      sel.classList.remove("opened");
      if (back) sel.focus({ preventScroll: true });
      const at = sel.getBoundingClientRect();
      motion.dropOut(box, at).then(() => box.remove());
    }
    function choose(n) {
      const sel = from, changed = sel.selectedIndex !== n;
      if (changed) sel.selectedIndex = n;
      shutMenu(true);
      if (!changed) return;
      for (const type of ["input", "change"]) sel.dispatchEvent(new Event(type, { bubbles: true }));
    }
    const isChecks = (sel) => sel.dataset.checks != null;
    const picksOf = (sel) => (sel.dataset.picks == null ? null : sel.dataset.picks.split(" ").filter(Boolean));
    function pressPick(n) {
      const sel = from, value = sel.options[n].value, was = picksOf(sel);
      if (isChecks(sel)) return pressCheck(sel, value, was);
      const now = was.includes(value) ? was.filter((x) => x !== value) : [...was, value];
      sel.dataset.picks = (now.length ? now : [sel.options[0].value]).join(" ");
      sel.value = picksOf(sel)[0] || "";
      number();
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function pressCheck(sel, value, was) {
      const all = [...sel.options].filter((o) => !o.hidden && o.value !== "*").map((o) => o.value);
      const now = value === "*" ? (was.length === all.length ? [] : all) : all.filter((x) => was.includes(x) !== (x === value));
      sel.dataset.picks = now.join(" ");
      number();
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    // Each one's place in the order, beside its name.
    function number() {
      const picks = picksOf(from);
      if (isChecks(from)) {
        const rows = [...menu.children], n = picks.length, all = rows.length - 1;
        rows.forEach((b) => {
          const on = b.value === "*" ? n === all : picks.includes(b.value);
          b.setAttribute("aria-selected", on);
          b.classList.toggle("some", b.value === "*" && n > 0 && n < all);
        });
        return;
      }
      [...menu.children].forEach((b) => {
        const at = picks.indexOf(b.value);
        b.setAttribute("aria-selected", at >= 0);
        b.lastChild.textContent = at < 0 ? "" : at + 1;
      });
    }
    function open(sel) {
      shutMenu();
      from = sel;
      menu = document.createElement("div");
      menu.className = "menu";
      menu.setAttribute("role", "listbox");
      menu.setAttribute("aria-label", sel.getAttribute("aria-label") || (sel.labels[0] ? sel.labels[0].firstElementChild || sel.labels[0] : sel).textContent.trim());
      [...sel.options].forEach((o, n) => {
        if (o.hidden) return;
        const b = document.createElement("button");
        b.type = "button";
        b.value = o.value;
        b.setAttribute("role", "option");
        b.setAttribute("aria-selected", n === sel.selectedIndex);
        b.disabled = o.disabled;
        b.dir = "auto";
        b.textContent = o.textContent;
        if (picksOf(sel)) b[isChecks(sel) ? "prepend" : "append"](document.createElement("i"));
        b.addEventListener("click", () => (picksOf(sel) ? pressPick(n) : choose(n)));
        menu.append(b);
      });
      if (picksOf(sel)) {
        menu.setAttribute("aria-multiselectable", true);
        menu.classList.add(isChecks(sel) ? "checks" : "many");
        number();
      }
      const at = sel.getBoundingClientRect();
      top = at.top;
      since = Date.now();
      across = innerWidth;
      menu.style.minWidth = at.width + "px";
      (sel.closest("dialog") || document.body).append(menu);
      place.menu(menu, at);
      sel.classList.add("opened");
      const now = [...menu.children].find((b) => b.value === sel.value) || menu.firstElementChild;
      if (now) {
        menu.scrollTop = now.offsetTop - menu.clientHeight / 2;
        now.focus({ preventScroll: true });
      }
      motion.popFrom(menu, at);
      stayBy();
    }

    // The phone's keyboard goes away as a menu opens, and that moves the select for a moment: its menu goes with it.
    function stayBy() {
      if (!menu || Date.now() - since > 1000) return;
      const at = from.getBoundingClientRect();
      if (at.top !== top) place.menu(menu, at);
      top = at.top;
      requestAnimationFrame(stayBy);
    }

    let wasOpen = null; // pressing the select again only closes its menu
    document.addEventListener("pointerdown", (e) => {
      wasOpen = from;
      if (menu && !menu.contains(e.target)) shutMenu();
    }, true);
    document.addEventListener("mousedown", (e) => { if (aSelect(e)) e.preventDefault(); });
    document.addEventListener("click", (e) => {
      const sel = aSelect(e);
      if (sel && sel !== wasOpen) open(sel);
    });
    let typed = "", typedAt = 0;
    document.addEventListener("keydown", (e) => {
      if (!menu) {
        const sel = aSelect(e);
        if (!sel || !(e.key === "Enter" || e.key === " " || (e.altKey && e.key === "ArrowDown"))) return;
        e.preventDefault();
        open(sel);
        return;
      }
      const all = [...menu.children], at = all.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to != null) (all[Math.max(0, Math.min(all.length - 1, to))]).focus();
      else if (e.key === "Escape" || e.key === "Tab") shutMenu(true);
      else if (e.key.length === 1 && e.key !== " ") {
        typed = Date.now() - typedAt < 700 ? typed + e.key : e.key;
        typedAt = Date.now();
        const hit = all.find((b) => b.textContent.trim().toLowerCase().startsWith(typed.toLowerCase()));
        if (hit) hit.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    window.addEventListener("resize", () => {
      if (innerWidth !== across) return shutMenu();
      if (!menu) return;
      const on = Date.now() - since <= 1000;
      since = Date.now();
      place.menu(menu, from.getBoundingClientRect()); // the room it has changed too
      if (!on) stayBy();
    });
    document.addEventListener("scroll", (e) => { if (menu && !menu.contains(e.target) && Date.now() - since > 1000 && Math.abs(from.getBoundingClientRect().top - top) > 4) shutMenu(); }, true);
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startMenus = startMenus;
})();
