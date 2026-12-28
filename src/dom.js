// The helpers the pages share, on window.TaskCenter.dom.
(function () {
  const $ = (id) => document.getElementById(id);
  // A line of feedback in the element `id`, red when `bad`.
  const say = (id, text, bad) => {
    $(id).textContent = text;
    $(id).classList.toggle("bad", !!bad);
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const bdi = (s) => "\u2068" + s + "\u2069"; // a Hebrew title in an English line, or the other way round, keeps its place
  // Hands the person a file to keep.
  const download = (name, type, text) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  // A <dialog> that comes and goes as every window here does: over the page, and a sheet from the bottom edge on a phone.
  // onLeave(f) hears Escape and a press beside it; without it they close it. `by`: { place (keel's), from() } for one that opens
  // beside a button instead, on a wider screen.
  const onPhone = () => matchMedia("(max-width: 700px)").matches;
  function createDialog(box, motion, by) {
    let leave = shutBox;
    function showBox() {
      box.showModal();
      Object.assign(box.style, { top: "", left: "", right: "", bottom: "", maxHeight: "", overflowY: "" });
      if (onPhone()) return motion.rise(box);
      if (!by) return motion.dialogIn(box);
      const at = by.from().getBoundingClientRect();
      // At its side, as far as there's room, so what the button is about stays in view.
      by.place.menu(box, { left: at.right + 8, right: at.left - 8, top: at.top, bottom: at.top }, { gap: 0 });
      motion.dropIn(box, at);
    }
    async function shutBox() {
      if (box.inert || !box.open) return; // already on its way out
      box.inert = true;
      box.classList.add("leaving");
      await (onPhone() ? motion.sink(box) : by ? motion.dropOut(box, by.from() && by.from().getBoundingClientRect()) : motion.dialogOut(box));
      box.inert = false;
      box.classList.remove("leaving");
      box.close();
    }
    box.addEventListener("cancel", (e) => {
      e.preventDefault();
      leave();
    });
    box.addEventListener("click", (e) => { if (e.target === box) leave(); });
    return { open: showBox, shut: shutBox, onLeave(f) { leave = f; } };
  }
  // Asks before something that can't be taken lightly, above whatever is open: true when they go on. The safe answer has the focus.
  function createSure(motion) {
    const box = $("sureBox"), win = createDialog(box, motion);
    let settle = null;
    const answerSure = (yes) => {
      win.shut();
      settle(yes);
    };
    win.onLeave(() => answerSure(false));
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-sure]");
      if (b) answerSure(b.dataset.sure === "yes");
    });
    return ({ title, text, yes, no }) => new Promise((done) => {
      settle = done;
      box.replaceChildren(el("h2", "", title), el("p", "", text));
      const row = el("div", "eq");
      for (const [does, words, cls] of [["no", no, "act go"], ["yes", yes, "act warn"]]) {
        const b = el("button", cls, words);
        b.type = "button";
        b.dataset.sure = does;
        row.append(b);
      }
      box.append(row);
      for (const x of box.querySelectorAll("h2, p")) x.dir = "auto";
      win.open();
      row.firstChild.focus();
    });
  }
  window.TaskCenter = window.TaskCenter || {};
  // Room for Settings as a window over the app. On less, a phone lying on its side too, it's pages.
  const wide = matchMedia("(min-width: 700px) and (min-height: 480px)");
  // What's open over the app: only the last one opened can be reached, and the app under it doesn't scroll. One opened with
  // `page` takes the app's place instead, so it covers nothing, and what was open under it waits.
  const FREE = ["toast", "update", "loading", "welcome"], covers = [];
  function setCover(el, on, page) {
    const i = covers.findIndex((c) => c.el === el);
    if (i >= 0) covers.splice(i, 1);
    if (on) covers.push({ el, page });
    const top = covers[covers.length - 1], over = !!top && !top.page;
    for (const x of document.body.children) if (x.tagName !== "DIALOG" && !FREE.includes(x.id) && !x.classList.contains("guide")) x.inert = over && x !== top.el;
    const html = document.documentElement;
    // A scrollbar that takes room leaves its room behind, so the app doesn't move sideways.
    html.style.scrollbarGutter = over && innerWidth > html.clientWidth ? "stable" : "";
    html.classList.toggle("held", over);
  }
  window.TaskCenter.dom = { $, say, el, esc, bdi, download, wide, setCover, createDialog, createSure };
})();
