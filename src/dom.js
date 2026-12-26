// The two helpers every page uses, on window.TaskCenter.dom.
(function () {
  const $ = (id) => document.getElementById(id);
  // A line of feedback in the element `id`, red when `bad`.
  const say = (id, text, bad) => {
    $(id).textContent = text;
    $(id).classList.toggle("bad", !!bad);
  };
  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.dom = { $, say };
})();
