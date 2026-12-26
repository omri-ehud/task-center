// What a new person sees: the welcome page over an empty app, then the Get
// started card on the Today tab, whose steps tick themselves off. Both are
// this device's own, in localStorage under task-center.start, so someone
// who already has tasks never meets them unless they ask in Settings.
(function () {
  const KEY = "task-center.start";
  const TICK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';

  function startWelcome({ i18n, motion, store, sync, settings }) {
    const { t } = i18n;
    const { $ } = window.TaskCenter.dom;
    const { device, bundled } = window.Keel.platform;
    const page = $("welcome"), card = $("start");
    // { on: the card shows, installed: it was put on the home screen, sync: "yes" or "no" once asked },
    // or null before the welcome page was answered.
    let was = null;
    try { was = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* unreadable: as if new */ }
    function remember(change) {
      was = { ...was, ...change };
      try { localStorage.setItem(KEY, JSON.stringify(was)); } catch (e) { /* private window: asked again next time */ }
      draw();
    }
    const empty = () => !Object.keys(store.all().items || {}).length;
    const installed = () => bundled || window.matchMedia("(display-mode: standalone)").matches || !!navigator.standalone || !!(was && was.installed);

    // ---- The welcome page ----
    function cover(on) {
      for (const el of document.body.children) if (el !== page) el.inert = on;
      if (on) page.hidden = false;
      else motion.sink(page).then(() => { page.hidden = true; });
    }
    function answered() {
      remember({ on: true });
      cover(false);
    }
    $("wStart").addEventListener("click", answered);
    $("wConnect").addEventListener("click", () => {
      answered();
      remember({ sync: "yes" });
      settings.scanPage();
      location.hash = "#settings/sync";
    });
    const other = i18n.list().find((l) => l.code !== i18n.lang);
    $("wLang").textContent = other.name;
    $("wLang").lang = other.code;
    $("wLang").addEventListener("click", () => { if (i18n.set(other.code)) location.reload(); });

    // ---- The Get started card ----
    let mode = "device", offer = null;
    const HOW = {
      ios: () => t("On iPhone, do this before adding tasks: the home screen app keeps its own list. In Safari, press Share, then Add to Home Screen."),
      android: () => t("It opens like an app and works offline. In the browser's menu, press Add to home screen."),
    };
    function steps() {
      const all = [
        { id: "add", name: t("Add your first task"), how: t("With a date or without one."), done: !empty(), go: t("Add task") },
        was.sync === "yes" || mode !== "device"
          ? { id: "sync", name: t("See your tasks on every device"), how: t("Free, in a private repo in your own GitHub account."), done: mode !== "device", go: t("Set up sync") }
          : { id: "yes", name: t("Do you want your tasks on your other devices too?"), how: t("It's free and takes a few minutes. You can also turn it on later in Settings."), go: t("Yes, set it up"), no: t("No, only here") },
        {
          id: "install",
          name: device === "ios" || device === "android" ? t("Put it on your home screen") : t("Install it on this computer"),
          how: offer ? t("It opens like an app and works offline.") : (HOW[device] || (() => t("It opens like an app and works offline. Look for Install in the browser's address bar or menu.")))(),
          done: installed(),
          go: offer && t("Install"),
        },
      ];
      return (device === "ios" ? [all[2], all[0], all[1]] : all).filter((s) => s.id !== "yes" || was.sync !== "no");
    }
    function draw() {
      card.hidden = !(was && was.on);
      if (card.hidden) return;
      const all = steps(), next = all.find((s) => !s.done && s.go);
      $("startName").textContent = all.some((s) => !s.done) ? t("Get started") : t("You're all set");
      $("startSteps").replaceChildren(...all.map((s, n) => {
        const li = document.createElement("li"), mark = document.createElement("span"), body = document.createElement("div"), name = document.createElement("b");
        li.className = "step" + (s.done ? " done" : "");
        mark.className = "mark";
        if (s.done) mark.innerHTML = TICK;
        else mark.textContent = i18n.number(n + 1);
        name.textContent = s.name;
        body.append(name);
        if (s.done) {
          const said = document.createElement("span");
          said.className = "vh";
          said.textContent = t("Done");
          body.append(" ", said);
        } else {
          const how = document.createElement("p");
          how.textContent = s.how;
          body.append(how);
        }
        if (s === next) {
          const row = document.createElement("div");
          row.className = "eq";
          const offerButton = (id, text, look) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = look;
            b.id = "start-" + id;
            b.textContent = text;
            row.append(b);
          };
          offerButton(s.id, s.go, "act go");
          if (s.no) offerButton("no", s.no, "act");
          body.append(row);
        }
        li.append(mark, body);
        return li;
      }));
    }
    const GO = {
      "start-add": () => $("addTask").click(),
      "start-yes": () => { remember({ sync: "yes" }); location.hash = "#settings/sync"; },
      "start-no": () => remember({ sync: "no" }),
      "start-sync": () => { location.hash = "#settings/sync"; },
      "start-install": async () => {
        const o = offer;
        offer = null;
        await o.prompt();
        draw();
      },
    };
    $("startSteps").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) GO[b.id]();
    });
    $("startHide").addEventListener("click", () => motion.dialogOut(card).then(() => remember({ on: false })));
    $("startShow").addEventListener("click", () => {
      remember({ on: true, sync: null });
      location.hash = "";
      document.querySelector(".tab[data-tab=today]").click();
      scrollTo(0, 0);
    });
    // Chromium offers its own install window, once per page load.
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; draw(); });
    window.addEventListener("appinstalled", () => remember({ installed: true }));
    store.collection("items").onSnapshot(draw);
    sync.onState((s) => { mode = s.mode; draw(); });

    // A link to a page of the app, such as a setup link, goes straight there.
    if (!was && empty() && mode === "device" && !location.hash) cover(true);
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.startWelcome = startWelcome;
})();
