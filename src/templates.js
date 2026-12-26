// Task templates, on window.TaskCenter.createTemplates: the tasks a person
// adds often, each with an icon, drawn as tiles in the add form, chips on
// Today or suggestions under the title. tasks.js keeps them, fills the form
// from one and saves one from it.
//
// They sync in meta/prefs.templates: { <id>: { icon, n, task } }, where
// `task` holds the fields a task made from it starts with and `n` is the order.
(function () {
  const ICONS = {
    star: '<path d="M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>',
    home: '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
    laundry: '<path d="M5 3h14v18H5zM8 6h.01M11 6h.01"/><circle cx="12" cy="14" r="4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    cart: '<path d="M3 4h2.500l2.200 11h10L20 7.500H6.300"/><circle cx="9" cy="19" r="1.300"/><circle cx="16.500" cy="19" r="1.300"/>',
    food: '<path d="M7 3v18M4 3v5a3 3 0 006 0V3M17 21v-8M17 13c-2 0-3-2-3-5s1-5 3-5z"/>',
    heart: '<path d="M12 20C5 15 3.500 11.500 3.500 8.800A4.300 4.300 0 0112 7a4.300 4.300 0 018.500 1.800C20.500 11.500 19 15 12 20z"/>',
    workout: '<path d="M3 10v4M6 7v10M6 12h12M18 7v10M21 10v4"/>',
    phone: '<path d="M6 3h3l2 5-2.500 1.500a12 12 0 006 6L16 13l5 2v3a3 3 0 01-3 3C10.500 21 3 13.500 3 6a3 3 0 013-3z"/>',
    mail: '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>',
    car: '<path d="M4 16v-4l2-6h12l2 6v4zM4 12h16M6 16v3M18 16v3"/>',
    gift: '<path d="M4 9h16v4H4zM6 13v7h12v-7M12 9v11M12 9C9 9 7.500 7.500 8 6s3-1 4 3c1-4 3.500-4.500 4-3s-1 3-4 3z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  };

  function createTemplates({ i18n, esc, icon }) {
    // The icons to choose from. The ones not above are the app's own.
    const NAMES = {
      task: i18n.t("Tick"), star: i18n.t("Star"), home: i18n.t("House"), laundry: i18n.t("Washing machine"), trash: i18n.t("Bin"), cart: i18n.t("Cart"),
      food: i18n.t("Food"), heart: i18n.t("Heart"), workout: i18n.t("Dumbbell"), phone: i18n.t("Phone"), mail: i18n.t("Letter"), bill: i18n.t("Bill"),
      appointment: i18n.t("Calendar"), errand: i18n.t("Bag"), car: i18n.t("Car"), gift: i18n.t("Gift"), reading: i18n.t("Book"), idleon: i18n.t("Game"),
      exam: i18n.t("Graduation cap"), work: i18n.t("Briefcase"), music: i18n.t("Music note"), other: i18n.t("List"),
    };
    const picture = (t) => icon(NAMES[t.icon] ? t.icon : "task");
    const inOrder = (all) =>
      Object.entries(all)
        .filter(([, t]) => t && t.task && t.task.title)
        .map(([id, t]) => ({ ...t, id }))
        .sort((a, b) => a.n - b.n || a.id.localeCompare(b.id));
    // While they're being edited, a press opens the template and doesn't use it.
    const button = (t, editing, cls) =>
      `<button type="button" class="${cls}" ${editing ? "data-tpled" : "data-tpl"}="${esc(t.id)}"${editing ? ` aria-label="${esc(i18n.t("Edit {t}", { t: t.task.title }))}"` : ""}><span class="tico">${picture(t)}${editing ? icon("edit") : ""}</span><span dir="auto">${esc(t.task.title)}</span></button>`;
    const add = (cls) => `<button type="button" class="${cls} new" data-tplnew="1"><span class="tico">${icon("plus")}</span><span>${i18n.t("New template")}</span></button>`;
    const pencil = (editing) =>
      `<button type="button" class="pen" data-tplmode="1" aria-pressed="${editing}" aria-label="${i18n.t("Edit your templates")}">${icon("edit")}</button>`;

    return {
      list: inOrder,
      tiles(all, editing) {
        const ts = inOrder(all);
        return `<div class="tplh"><span class="elb">${i18n.t("Your task templates")}</span>${ts.length ? pencil(editing) : ""}</div><div class="tiles">${ts.map((t) => button(t, editing, "tile")).join("")}${add("tile")}</div>${ts.length ? "" : `<p class="hint">${i18n.t("Save the tasks you add often, and add them again with one tap.")}</p>`}`;
      },
      chips(all, editing) {
        const ts = inOrder(all);
        // The plus and the pencil come first, where a long row can't scroll them away.
        const plus = `<button type="button" class="pen" data-tplnew="1" aria-label="${i18n.t("New template")}">${icon("plus")}</button>`;
        return ts.length ? plus + pencil(editing) + ts.map((t) => button(t, editing, "qchip")).join("") : add("qchip");
      },
      suggest(all, typed) {
        const q = typed.toLowerCase(), hits = inOrder(all).filter((t) => (" " + t.task.title.toLowerCase()).includes(" " + q) && t.task.title.toLowerCase() !== q);
        return `<div class="sugg">${hits.slice(0, 4).map((t) => `<div>${button(t, false, "hit")}<button type="button" class="pen" data-tpled="${esc(t.id)}" aria-label="${esc(i18n.t("Edit {t}", { t: t.task.title }))}">${icon("edit")}</button></div>`).join("")}<div>${add("hit")}</div></div>`;
      },
      picker: (chosen, label) =>
        `<div class="icons" role="group" aria-labelledby="${label}">${Object.keys(NAMES).map((k) => `<button type="button" data-ic="${k}" aria-pressed="${k === chosen}" aria-label="${esc(NAMES[k])}" title="${esc(NAMES[k])}">${icon(k)}</button>`).join("")}</div>`,
    };
  }

  createTemplates.ICONS = ICONS;
  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createTemplates = createTemplates;
})();
