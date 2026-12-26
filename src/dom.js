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
  // onLeave(f) hears Escape and a press beside it; without it they close it.
  function createDialog(box, motion) {
    const onPhone = () => matchMedia("(max-width: 700px)").matches;
    let leave = shutBox;
    function showBox() {
      box.showModal();
      if (onPhone()) motion.rise(box);
      else motion.dialogIn(box);
    }
    async function shutBox() {
      if (box.inert || !box.open) return; // already on its way out
      box.inert = true;
      box.classList.add("leaving");
      await (onPhone() ? motion.sink(box) : motion.dialogOut(box));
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
  window.TaskCenter = window.TaskCenter || {};
  // Room for Settings as a window over the app. On less, a phone lying on its side too, it's pages.
  const wide = matchMedia("(min-width: 700px) and (min-height: 480px)");
  window.TaskCenter.dom = { $, say, el, esc, bdi, download, wide, createDialog };
})();
