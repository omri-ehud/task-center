// What's new, on window.TaskCenter.startNews: the card on Today after an
// update and the page in Settings that lists every version. Both read
// CHANGELOG.md (keel's changelog.js), up to the version that's running.
//
// The changelog is English and says everything, so src/lang/news.json has
// what each of its lines says here: `he`, and `en` where a shorter line
// reads better. "Title: the rest" puts the title in bold. A line that isn't
// in it shows as the changelog has it (test/news.test.js wants them all in).
//
// `task-center.news` in localStorage is the last version whose news this
// device's person has seen, so updates that come close together make one card.
//
// The card also invites people who started before a feature came to try it
// (invites.js). A new feature worth one is an entry in INVITES. The
// invitation stays after the news is read, until it's closed or tried.
(function () {
  const KEY = "task-center.news", PAGE = "#settings/news", STEP = 5;

  function startNews({ i18n, motion, store, sync, tasks, banks, builds, locale, version }) {
    const { t, tn } = i18n;
    const { $, wide } = window.TaskCenter.dom;
    const { load, parse, between, newer } = window.Keel.changelog;
    const HEADS = { Added: () => t("New"), Changed: () => t("Better"), Fixed: () => t("Fixed"), Removed: () => t("Taken out") };

    let seen = null;
    try { seen = localStorage.getItem(KEY); } catch (e) { seen = version; /* private window: no card */ }
    function markSeen() {
      if (seen && !newer(version, seen)) return;
      seen = version;
      try { localStorage.setItem(KEY, version); } catch (e) { /* private window */ }
    }
    // Someone new hasn't seen an update. Someone with tasks and no note here had a version from before this page.
    const items = store.all().items || {};
    if (!seen && !Object.keys(items).length) markSeen();

    const wording = () => fetch("src/lang/news.json?v=" + version).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    let got = null;
    const news = () => (got = got || Promise.all([load("CHANGELOG.md?v=" + version), wording(), builds ? builds.notes() : []]).then(([entries, say, notes]) => {
      if (!entries) { got = null; return null; }
      return [...waiting(notes), ...between(entries, "0.0.0", version)].map((e) => ({
        ...e,
        sections: e.sections.map((s) => ({ ...s, items: s.items.map((line) => split((say[line] || {})[i18n.lang] || line)) })),
      }));
    }));
    // What a test build has that no release does, each heading once.
    function waiting(notes) {
      const [entry] = parse("## [Unreleased]\n" + notes.join("\n"));
      if (!entry) return [];
      const heads = [...new Set(entry.sections.map((s) => s.title))];
      return [{ ...entry, sections: heads.map((title) => ({ title, items: entry.sections.filter((s) => s.title === title).flatMap((s) => s.items) })) }];
    }
    function split(line) {
      const at = line.indexOf(": ");
      return at > 0 && at <= 40 ? { title: line.slice(0, at), text: line[at + 2].toLocaleUpperCase() + line.slice(at + 3) } : { title: "", text: line };
    }

    // ---- The card ----
    const card = $("news"), tries = $("newsTries");
    let updated = !seen || newer(version, seen);
    if (updated) {
      news().then((all) => {
        const lines = (all || []).filter((e) => e.version !== "Unreleased").filter((e, n) => (seen ? newer(e.version, seen) : n === 0)).flatMap((e) => e.sections.flatMap((s) => s.items));
        const first = lines.find((l) => l.title);
        if (!first) $("newsLine").textContent = t("See what changed");
        else $("newsLine").textContent = lines.length > 1 ? tn(lines.length - 1, "{first}, and {n} more change", "{first}, and {n} more changes", { first: first.title }) : first.title;
      });
    }

    // ---- What's new to someone who started before it ----
    const INVITES = [
      {
        id: "practice", name: t("Exam prep"), about: t("Practise questions from past exams, and take mock exams."),
        icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
        used: () => tasks.isOn("practice") || Object.keys(store.all().practice || {}).length > 0,
        turnsOn: "practice", opens: "#prep", said: t("Exam prep is on. You can switch it off in Settings, Features."),
      },
    ];
    const invites = window.TaskCenter.createInvites({ store, sync, features: INVITES });
    // Until the first sync is over, another device may have used it already.
    let settled = false, offered = [];
    async function tryIt(f) {
      const { features = {} } = (store.all().meta || {}).prefs || {}, { [f.turnsOn]: had, ...others } = features;
      try { await invites.know([f.id], { features: { ...features, [f.turnsOn]: true } }); } catch (e) {
        window.Keel.errlog.note("invite", String(e));
        return tasks.toast(t("That didn't save. Try again."));
      }
      location.hash = f.opens;
      tasks.toast(f.said, () => invites.unknow(f.id, { features: had === undefined ? others : { ...others, [f.turnsOn]: had } }));
    }
    function tryRow(f) {
      const li = document.createElement("li");
      li.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${f.icon}</svg><div><b></b><p></p></div><button type="button" class="act go">${t("Try it")}</button>`;
      li.querySelector("b").textContent = f.name;
      li.querySelector("p").textContent = f.about;
      const go = li.querySelector("button");
      go.dataset.try = f.id;
      go.setAttribute("aria-label", t("Try {what}", { what: f.name }));
      go.addEventListener("click", () => tryIt(f));
      return li;
    }

    let leaving = false;
    async function drawCard() {
      const now = settled ? invites.unknown() : [], show = updated || now.length > 0;
      if (!show) {
        if (card.hidden || leaving) return;
        leaving = true;
        await motion.dialogOut(card);
        if (leaving) card.hidden = true;
        leaving = false;
        return;
      }
      leaving = false;
      if (now.map((f) => f.id).join() !== offered.map((f) => f.id).join() || !now.length) tries.replaceChildren(...now.map(tryRow));
      offered = now;
      tries.hidden = !now.length;
      $("newsName").textContent = updated ? t("Updated to {v}", { v: version }) : t("New since you started");
      $("newsLine").hidden = $("newsOpen").hidden = !updated;
      $("newsOpen").classList.toggle("go", !now.length); // one main button in the card
      card.hidden = false;
    }
    const readIt = () => {
      markSeen();
      updated = false;
      drawCard();
    };
    $("newsClose").addEventListener("click", async () => {
      if (offered.length) await invites.know(offered.map((f) => f.id));
      readIt();
    });
    sync.onState((s) => {
      if (settled || s.mode === "syncing") return;
      settled = true;
      drawCard();
    });
    store.doc("meta/prefs").onSnapshot(drawCard);
    store.collection("practice").onSnapshot(drawCard);
    store.collection("items").onSnapshot(drawCard);
    banks.onChange(drawCard);

    // ---- The page ----
    let shown = STEP;
    const addText = (to, tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      to.append(el);
      return el;
    };
    async function drawPage() {
      const all = await news();
      $("newsFail").hidden = !!all;
      $("newsMore").hidden = !all || all.length <= shown;
      $("newsList").replaceChildren(...(all || []).slice(0, shown).map((e) => {
        const box = document.createElement("section");
        const fresh = e.version === "Unreleased";
        const head = addText(box, "h3", fresh ? t("Not released yet") : t("Version {v}", { v: e.version }));
        const day = fresh ? "" : new Date(e.date + "T12:00").toLocaleDateString(locale, { day: "numeric", month: "short" });
        head.append(" ");
        addText(head, "small", fresh ? t("In the build you opened") : e.version === version ? t("{day}, the one you have", { day }) : day);
        for (const s of e.sections) {
          addText(box, "h4", (HEADS[s.title] || (() => s.title))());
          const ul = addText(box, "ul", "");
          for (const i of s.items) {
            const li = addText(ul, "li", "");
            li.dir = "auto";
            if (i.title) addText(li, "b", i.title);
            addText(li, "span", i.text);
          }
        }
        return box;
      }));
    }
    // In the window the list stays in view behind it, so the card goes, and the list closes up, once Settings is closed.
    let leaves = false;
    function opened() {
      if (location.hash === PAGE) {
        markSeen();
        leaves = wide.matches;
        if (!leaves) readIt();
        drawPage();
      } else if (leaves && $("settings").matches("[hidden], .leaving")) {
        leaves = false;
        readIt();
      }
    }
    $("newsMore").addEventListener("click", async () => {
      const at = shown;
      shown += STEP;
      await drawPage();
      const next = $("newsList").children[at].querySelector("h3");
      next.tabIndex = -1;
      next.focus({ preventScroll: true });
    });
    $("newsAgain").addEventListener("click", drawPage);
    window.addEventListener("hashchange", opened);
    opened();
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startNews = startNews;
})();
