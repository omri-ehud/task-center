// The page between opening a spreadsheet and seeing its tasks: which sheets to take, which board each
// goes to, and what each column is. It guesses first (formats.guess), and the person checks.
// transfer.js opens the file and shows the tasks afterwards.
(function () {
  const PLAIN = /^(sheet|table|untitled|גיליון|גליון|лист|tabelle|hoja|feuil|foglio)?[\s_]*\d*$/i;

  function createSheets({ i18n, tasks, boardsHere, forBoard, kit }) {
    const { t, tn } = i18n;
    const { formats } = window.TaskCenter;
    const { el, bdi } = window.TaskCenter.dom;
    const { press, inRow, labelled, head } = kit;
    const FIELDS = {
      title: t("Title"), note: t("Note"), date: t("Date"), time: t("Time"), done: t("Done"), estimate: t("Time needed"), tags: t("Tags"), category: t("Category"), board: t("Board"),
      priority: t("Priority"), repeat: t("Repeats"), subtasks: t("Subtasks"), link: t("Link"), extra: t("In the note"), "": t("Leave out"),
    };
    let book = null;

    // `file` is { name, sheets } as xlsx.js gives them. forBoard() is the new board the import was opened for, if it was: { name, look }.
    function openBook(file) {
      const sheets = file.sheets.filter((s) => s.rows.length > 1).map((s) => ({ ...s, how: formats.guess(s.rows) }));
      if (!sheets.length) throw new Error("empty");
      for (const [n, s] of sheets.entries()) {
        s.twin = sheets.find((o, k) => o !== s && !o.twin && (o.rows.length > s.rows.length || (o.rows.length === s.rows.length && k < n)) && formats.repeats(s.rows.slice(s.how.head + 1), o.rows));
        s.on = !s.twin && s.how.sure;
        const want = forBoard(), own = PLAIN.test(s.name.trim()) ? "" : s.name, named = (own || (want ? file.name.replace(/\.[^.]*$/, "") : "")).trim().slice(0, 24).trim(), here = boardsHere().find((b) => b.name.toLowerCase() === named.toLowerCase());
        Object.assign(s, { board: named, to: want && want.name ? "typed" : here && !want ? here.key : named ? "new" : tasks.home(), wide: false, off: n });
        recount(s);
      }
      if (!sheets.some((s) => s.on)) sheets[0].on = true;
      sheets.find((s) => s.on).wide = true;
      book = { name: file.name, sheets };
    }
    function recount(s) {
      s.got = s.how.map.includes("title") ? formats.readSheet(s, s.how, { now: new Date() }) : null;
    }
    const columnName = (s, c) => (s.rows[s.how.head][c] || "").trim() || t("Column {c}", { c: window.TaskCenter.xlsx.letters(c) });
    function sheetLine(s) {
      if (s.twin) return t("Repeats the rows of {name}", { name: bdi(s.twin.name) });
      if (!s.got) return t("Choose which column has the titles.");
      const all = s.got.tasks.length, open = s.got.tasks.filter((x) => !x.done).length;
      return [tn(all, "{n} task", "{n} tasks"), open < all ? t("{n} open", { n: open }) : "", s.hidden ? t("hidden in the file") : ""].filter(Boolean).join(", ");
    }
    function columns(s) {
      const list = el("div", "xcols"), body = s.rows.slice(s.how.head + 1);
      s.how.map.forEach((is, c) => {
        const some = [...new Set(body.map((r) => (r[c] || "").replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 3);
        if (!some.length) return;
        const l = el("label", "xcol"), words = el("span"), pick = el("select");
        pick.append(...Object.keys(FIELDS).map((k) => new Option(FIELDS[k], k)));
        pick.value = is;
        pick.dataset.xc = s.off + "," + c;
        words.append(el("b", "", bdi(columnName(s, c))), el("small", "", some.map(bdi).join(", ")));
        l.append(words, pick);
        list.append(l);
      });
      return list;
    }
    function sheetBox(s) {
      const box = el("div", "xsheet"), l = el("label", "swl"), words = el("span"), sw = el("input", "sw");
      words.append(el("b", "", bdi(s.name || book.name)), el("small", "", sheetLine(s)));
      Object.assign(sw, { type: "checkbox", checked: s.on });
      sw.dataset.xs = s.off;
      l.append(words, sw);
      box.append(l);
      if (!s.on) return box;
      const to = el("select");
      to.append(...boardsHere().map((b) => new Option(b.name, b.key)), ...((forBoard() || {}).name ? [new Option(t("New board: {b}", { b: bdi(forBoard().name) }), "typed")] : []), ...(s.board && s.board !== (forBoard() || {}).name ? [new Option(t("New board: {b}", { b: bdi(s.board) }), "new")] : []));
      to.value = s.to;
      to.dataset.xto = s.off;
      box.append(labelled(t("Add them to"), to));
      const row = el("select");
      row.append(...s.rows.slice(0, 10).map((r, n) => new Option(t("Row {n}", { n: s.numbers[n] }) + ": " + bdi(r.filter(Boolean).join(", ").slice(0, 40)), n)));
      row.value = s.how.head;
      row.dataset.xh = s.off;
      if (s.wide) box.append(labelled(t("The headings are in"), row), columns(s));
      else {
        const b = press("", tn(s.how.map.filter(Boolean).length, "Check its {n} column", "Check its {n} columns"));
        b.removeAttribute("id");
        b.dataset.xw = s.off;
        box.append(inRow(b));
      }
      return box;
    }
    function drawBook(card) {
      const some = book.sheets.filter((s) => s.on), go = press("xRead", t("See the tasks"), true);
      go.disabled = !some.length || some.some((s) => !s.got);
      card.replaceChildren(head(tn(book.sheets.length, "{n} sheet in {file}", "{n} sheets in {file}", { file: bdi(book.name) })), el("p", "hint", t("Check what each column is. A detail with no place of its own goes in the note.")), ...book.sheets.map(sheetBox), inRow(go, press("xCancel", t("Cancel"))));
    }
    // A change in the page. True when it was one of this page's controls.
    function control(card, f) {
      const d = f.dataset, at = [["xs", (s) => { s.on = f.checked; if (s.on && s.twin) s.twin = null; }], ["xto", (s) => { s.to = f.value; }], ["xw", (s) => { s.wide = true; }],
        ["xh", (s) => { s.how = formats.guess(s.rows, +f.value); recount(s); }],
        ["xc", (s, c) => { if (f.value && f.value !== "extra") s.how.map = s.how.map.map((m) => (m === f.value ? "extra" : m)); s.how.map[c] = f.value; recount(s); }]].find(([k]) => d[k] != null);
      if (!book || !at) return false;
      const [n, c] = d[at[0]].split(","), s = book.sheets.find((x) => x.off === +n);
      at[1](s, +c);
      const where = `[data-${at[0]}="${d[at[0]]}"]`;
      if (at[0] === "xto") return true;
      drawBook(card);
      (card.querySelector(where) || card.querySelector(`[data-xh="${n}"]`)).focus({ preventScroll: true });
      return true;
    }
    // The sheets that are on, with their tasks and where they go.
    const takenSheets = () => book.sheets.filter((s) => s.on && s.got).map((s) => ({ name: s.name, to: s.to, board: s.to === "typed" ? forBoard().name : s.board, colored: s.numbers.filter((n, k) => k > s.how.head && s.colored.includes(n)).length, rows: s.rows.length - s.how.head - 1, ...s.got }));
    return { open: openBook, draw: drawBook, control, chosen: takenSheets, close: () => { book = null; }, get name() { return book.name; } };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createSheets = createSheets;
})();
