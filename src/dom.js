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
  const bdi = (s) => "\u2068" + s + "\u2069"; // a Hebrew title in an English line, or the other way round, keeps its place
  // Hands the person a file to keep.
  const download = (name, type, text) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  window.TaskCenter = window.TaskCenter || {};
  // Room for Settings as a window over the app. On less, a phone lying on its side too, it's pages.
  const wide = matchMedia("(min-width: 700px) and (min-height: 480px)");
  window.TaskCenter.dom = { $, say, el, bdi, download, wide };
})();
