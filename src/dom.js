// The helpers the pages share, on window.TaskCenter.dom.
(function () {
  const $ = (id) => document.getElementById(id);
  // A line of feedback in the element `id`, red when `bad`.
  const say = (id, text, bad) => {
    $(id).textContent = text;
    $(id).classList.toggle("bad", !!bad);
  };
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
  window.TaskCenter.dom = { $, say, download, wide };
})();
