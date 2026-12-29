// Sharing a board, on window.TaskCenter.startSharing: the window where a
// person turns sharing on, invites, joins, and takes people off, and the
// cards about it above the tasks. groups.js does the work.
//
// What the window is for is in `want`: { board } to share one, { bank, what }
// for a question bank (sharedbanks.js), or { join } with the GitHub name a
// link gave. It's kept on this device, because the
// one-time setup sends people to GitHub, where a phone may drop the app.
(function () {
  const WANT = "task-center.sharing", TOKENS = "https://github.com/settings/personal-access-tokens",
    WEB = "https://omri-ehud.github.io/task-center/"; // where a link opens for others: an installed build has an address only it can open
  const readJoin = (hash) => (/^#join=([a-z0-9-]{1,39})$/i.exec(hash) || [])[1];

  // tasks is what startTasks gives back.
  function startSharing({ i18n, motion, groups, banks, shared, sync, tasks, cards, sure: asks }) {
    const { t } = i18n, { $, esc, createDialog } = window.TaskCenter.dom, { namesOf, person } = cards;
    const box = $("shareBox"), win = createDialog(box, motion);
    let want = null, page = "", its = null, guest = null, found = null, adding = false, went = false, sure = null, drawn = "";
    try { want = JSON.parse(localStorage.getItem(WANT)); } catch (e) { /* nothing was being shared */ }
    function setWant(next) {
      want = next;
      try {
        if (want) localStorage.setItem(WANT, JSON.stringify(want));
        else localStorage.removeItem(WANT);
      } catch (e) { /* private window: a reload starts over */ }
    }

    const shBtn = (does, text, cls = "", more = "") => `<button type="button" class="act ${cls}" data-sh="${does}"${more}>${text}</button>`;
    const submitBtn = (text) => `<button type="submit" class="act go">${text}</button>`;
    const MSG = '<p class="eerr" id="sh-msg" role="alert"></p>';
    // What the window shares: a board by its key, or a question bank by its id.
    const aBoard = (k) => ({
      about: () => groups.about(k), name: () => tasks.boardName(k),
      ask: async (login) => { if (!groups.isGroup(k)) its = aBoard(k = await tasks.shareBoard(k)); await groups.ask(k, login); },
      off: (login) => groups.takeOff(k, login), stop: async () => tasks.show(await groups.stop(k)), leave: () => groups.leave(k),
      endText: t("It goes back to being your own board, with all its tasks. The others stop seeing changes, and can keep a copy."), leaveText: t("Its tasks go from your app and stay with the others."), leaveWords: t("Leave board"),
      hint: () => t("Everyone on a group board sees and changes all its tasks. Only you add and remove people.") + (tasks.usesSkills() ? " " + t("Claude's skills and the daily brief stop seeing this board once it's shared.") : ""),
    });
    const aBank = (id, what) => {
      const bankNow = () => { const a = shared.about(id); return a && !a.out ? { ...a, name: banks.get(id).info.bank.name } : null; }, key = () => shared.about(id).key;
      return {
        about: bankNow, name: () => banks.get(id).info.bank.name,
        ask: async (login) => { if (!bankNow()) { await shared.begin(id, what); location.hash = "#prep/" + id + "/together"; } await shared.ask(key(), login); },
        off: (login) => shared.takeOff(key(), login), stop: () => shared.stop(key()), leave: () => shared.leave(key()),
        endText: t("Everyone keeps the bank as it is now, and nothing new goes between you."), leaveText: t("You keep the bank as it is now, with your progress. What you added stays with the others."), leaveWords: t("Leave bank"),
        hint: () => t("Everyone on a shared bank adds questions and fixes them. Only you add and remove people."),
      };
    };
    const WHY = {
      offline: () => t("GitHub didn't answer. Check the connection and try again."),
      auth: () => t("GitHub doesn't let the app keep gists yet. Check that Gists says Read and write, and that you pressed Update."),
      ratelimit: () => t("GitHub asked for a pause. Try again in a few minutes."),
    };
    const whyNot = (e) => (WHY[e.kind] || (() => t("That didn't work. Try again.")))();
    const inviteLink = () => (window.Keel.platform.bundled ? WEB : location.href.split("#")[0]) + "#join=" + groups.me.login;
    const allInvites = () => [...groups.invites(), ...shared.invites().map((i) => ({ ...i, bank: true }))];
    const inviteRow = (i) => `<p>${esc(i.bank ? t("The bank comes to your app, and you both add to it. Your progress and scores stay yours.") : t("You'll both see and change the tasks on {b}. Your other boards stay yours.", { b: i.name }))}</p>`;

    // ---- The pages ----
    const PAGES = {
      sync: () => ({
        title: t("First, turn on sync"),
        html: `<p>${t("What you share travels through your own GitHub account, as your tasks do between your devices. Set sync up once, and this goes on by itself.")}</p>`,
        eq: shBtn("setup", t("Set up sync"), "go") + shBtn("close", t("Not now")),
      }),
      on: () => ({
        title: t("Turn on sharing"),
        html: `<h3>${t("One change, once")}</h3><p>${t("Task Center keeps what you share locked in your own GitHub account. On GitHub, open the token you made for Task Center, press Edit, and add:")}</p>
<dl class="pick"><div><dt lang="en">Account permissions</dt><dd lang="en">Gists: Read and write</dd></div></dl>
<p>${t("Press Update on GitHub's page, then come back here.")}</p>
<div class="ef"><label for="sh-name">${t("Your name, as others see it")}</label><input type="text" id="sh-name" dir="auto" maxlength="40" autocomplete="name" aria-describedby="sh-nh"><div class="ehint" id="sh-nh">${t("Leave it empty to use your name on GitHub.")}</div></div>`,
        eq: `<a class="act${went ? "" : " go"}" id="sh-github" href="${TOKENS}" target="_blank" rel="noopener">${t("Open GitHub")}</a><button type="submit" class="act${went ? " go" : ""}">${t("Turn on sharing")}</button>` + shBtn("close", t("Not now")),
        hint: t("You won't be asked again. GitHub then lets the app use all your gists; it only touches the ones it makes."),
      }),
      who() {
        const a = its.about(), there = a ? [...a.people.map((p) => p.login), ...a.asked] : [];
        const known = groups.friends().filter((f) => !there.includes(f.login)), form = adding || !known.length;
        return {
          title: esc(t("Share {b}", { b: its.name() })),
          html: `<h3>${t("Who with?")}</h3>${known.map((f) => person(f.login, f.name, esc(t("Shares {b} with you", { b: namesOf(f.boards) })), shBtn("ask", t("Share"), "go", ` data-p="${esc(f.login)}" data-n="${esc(f.name)}" aria-label="${esc(t("Share with {who}", { who: f.name }))}"`))).join("")}${
            form ? `<div class="ef"><label for="sh-who">${t("Their GitHub name")}</label><input type="text" id="sh-who" dir="ltr" maxlength="39" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(found ? found.login : "")}"></div>${found ? `<p class="found" role="status">${esc(t("Found {who} on GitHub", { who: found.name }))}</p>` : ""}` : ""
          }`,
          eq: (form ? submitBtn(found ? t("Share and get a link") : t("Find")) : shBtn("new", "+ " + t("Someone new"))) + shBtn("close", t("Cancel")),
          hint: a ? "" : its.hint(),
        };
      },
      sent: () => ({
        title: esc(t("Send {who} this link", { who: guest.name })),
        html: `<div class="ef"><input type="text" id="sh-link" readonly dir="ltr" value="${esc(inviteLink())}" aria-label="${t("Invitation link")}"></div><p>${t("They open it, turn on sharing once, and press Join. Keep Task Center open now and then until they're in: your app sends it to them.")}</p>`,
        eq: shBtn("copy", t("Copy link"), "go") + shBtn("close", t("Done")),
        hint: t("The link only says who invited them. It opens nothing for anyone else."),
      }),
      join() {
        const [i] = allInvites().filter((x) => x.from === want.join.toLowerCase());
        if (i) return { title: esc(t("{who} shared {b} with you", { who: i.who, b: i.name })), html: inviteRow(i), eq: shBtn("join", t("Join"), "go", ` data-b="${i.key}"`) + shBtn("no", t("No thanks"), "", ` data-b="${i.key}"`) };
        return {
          title: esc(t("Waiting for {who}", { who: want.join })),
          html: `<p>${t("Sharing is on. The invitation comes the next time their app is open, and shows above your tasks.")}</p>`,
          eq: shBtn("look", t("Look again"), "go") + shBtn("close", t("Close")),
        };
      },
      people() {
        const a = its.about(), off = (login, name) => (a.mine ? shBtn("off", t("Remove"), "warn", ` data-p="${esc(login)}" data-n="${esc(name)}" aria-label="${esc(t("Remove {who}", { who: name }))}"`) : "");
        return {
          title: esc(t("People on {b}", { b: a.name })),
          html: a.people.map((p) => person(p.login, p.name, p.login === a.owner ? t("Shared it") : `<bdi>${esc(p.login)}</bdi>`, p.me ? "" : off(p.login, p.name), p.me)).join("") + a.asked.map((p) => person(p, p, t("Hasn't joined yet"), off(p, p))).join(""),
          eq: (a.mine ? shBtn("add", "+ " + t("Add people"), "go") : "") + (a.asked.length ? shBtn("link", t("Invitation link")) : "") + shBtn("close", t("Close")) + shBtn("end", a.mine ? t("Stop sharing") : its.leaveWords, "warn eend"),
        };
      },
      sure: () => ({ title: esc(sure.title), html: `<p>${esc(sure.text)}</p>`, eq: shBtn("yes", sure.yes, "warn") + shBtn("back", t("Cancel")) }),
    };
    function drawShare() {
      const p = PAGES[page]();
      const html = `<form novalidate><h2 dir="auto" tabindex="-1" autofocus>${p.title}</h2>${p.html}${MSG}<div class="eq">${p.eq}</div>${p.hint ? `<p class="hint">${p.hint}</p>` : ""}</form>`;
      if (html === drawn && box.open) return;
      box.innerHTML = drawn = html;
    }
    function showPage(to) {
      page = to;
      drawn = "";
      drawShare();
      if (!box.open) win.open();
      const field = box.querySelector("#sh-who");
      if (field) field.focus();
      else box.querySelector("h2").focus();
    }
    // The next thing on the way to what they want.
    function nextStep() {
      if (!sync.where) return showPage("sync");
      if (!groups.me.on) return showPage("on");
      if (want.board) {
        its = aBoard(want.board);
        return showPage("who");
      }
      if (want.bank) {
        its = aBank(want.bank, want.what);
        return showPage("who");
      }
      showPage("join");
      groups.listen(want.join.toLowerCase()).catch(sayWhy);
    }
    async function shutShare() {
      setWant(null);
      page = "";
      sure = found = null;
      adding = went = false;
      await win.shut();
    }
    function sayWhy(e) {
      if ($("sh-msg")) $("sh-msg").textContent = whyNot(e);
      if (!e.kind) window.Keel.errlog.note("sharing", String(e.message));
    }

    // ---- What a press does ----
    async function share(login, name, first) {
      await its.ask(login);
      guest = { login, name };
      if (first) {
        setWant(null);
        return showPage("sent");
      }
      await shutShare();
      tasks.toast(t("Shared with {who}. An invitation shows in their app.", { who: name }));
    }
    async function find() {
      const typed = $("sh-who").value.trim().replace(/^@|^https:\/\/github\.com\//, "");
      if (found && found.login === typed.toLowerCase()) return share(found.login, found.name, true);
      const a = its.about(), hit = typed && (await groups.lookUp(typed));
      const no = !hit ? t("Nobody on GitHub has that name. Check it with them.") : hit.login === groups.me.login ? t("That's you.") : a && [...a.people.map((p) => p.login), ...a.asked].includes(hit.login) ? t("They're already on it.") : "";
      if (no) {
        $("sh-msg").textContent = no;
        return $("sh-who").focus();
      }
      found = hit;
      drawShare();
      box.querySelector("[type=submit]").focus();
    }
    async function turnOnHere() {
      await groups.turnOn($("sh-name").value.trim());
      nextStep();
    }
    const DOES = {
      close: shutShare,
      setup() {
        win.shut();
        location.hash = "#settings/sync";
      },
      new() { adding = true; showPage("who"); },
      add() { adding = false; showPage("who"); },
      ask: ({ p, n }) => share(p, n),
      link() { guest = { name: namesOf(its.about().asked) }; showPage("sent"); },
      async copy() {
        try { await navigator.clipboard.writeText($("sh-link").value); } catch (e) { return $("sh-link").select(); }
        box.querySelector("[data-sh=copy]").textContent = t("Copied");
      },
      look: () => groups.now(),
      async join({ b }) {
        const isBank = shared.invites().some((i) => i.key === b), id = isBank ? await shared.join(b) : await groups.join(b);
        if (box.open) await shutShare();
        if (isBank) location.hash = "#prep/" + id + "/joined";
        else tasks.show(b);
      },
      async no({ b }) {
        await (shared.invites().some((i) => i.key === b) ? shared : groups).decline(b);
        if (box.open) await shutShare();
      },
      off({ p, n }) {
        sure = { title: t("Remove {who}?", { who: n }), text: t("They see nothing new from now on. They keep what they've already seen, and can keep a copy of it."), yes: t("Remove"), run: async () => { await its.off(p); showPage("people"); } };
        showPage("sure");
      },
      end() {
        const a = its.about();
        sure = a.mine
          ? { title: t("Stop sharing {b}?", { b: a.name }), text: its.endText, yes: t("Stop sharing"), run: async () => { await its.stop(); await shutShare(); } }
          : { title: t("Leave {b}?", { b: a.name }), text: its.leaveText, yes: its.leaveWords, run: async () => { await its.leave(); await shutShare(); } };
        showPage("sure");
      },
      yes: () => sure.run(),
      back: () => showPage("people"),
      async keep({ b }) { tasks.show(await groups.keepCopy(b)); },
      async drop({ b }) {
        const { name } = groups.about(b);
        if (await asks({ title: t("Remove {b}?", { b: name }), text: t("Its tasks go from your app for good. Keep a copy first if you want them."), yes: t("Remove board"), no: t("Keep") })) await groups.drop(b);
      },
      // From a board: its people, or the way to its first ones.
      open({ b, bank }) {
        if (bank || groups.isGroup(b)) {
          its = bank ? aBank(bank) : aBoard(b);
          return showPage("people");
        }
        setWant({ board: b });
        nextStep();
      },
      more({ b, bank }) { its = bank ? aBank(bank) : aBoard(b); adding = false; showPage("who"); },
      // A bank that's no longer shared stays, and only the line about it goes.
      fine: ({ bank }) => shared.drop(shared.about(bank).key),
    };
    async function does(button, f) {
      if (button.disabled) return;
      button.disabled = true;
      try { await f(); } catch (e) {
        if (box.open) sayWhy(e);
        else tasks.toast(whyNot(e));
      }
      button.disabled = false;
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-sh]");
      if (b) does(b, () => DOES[b.dataset.sh](b.dataset));
      else if (e.target.id === "sh-github") went = true;
    });
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      does(e.submitter || box.querySelector("[type=submit]"), page === "on" ? turnOnHere : find);
    });
    win.onLeave(shutShare);
    // Back from GitHub with the change made: it goes on by itself.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || !went || page !== "on" || !box.open) return;
      does(box.querySelector("[type=submit]"), turnOnHere);
    });
    const drawPeople = () => {
      if (!box.open || !["join", "people"].includes(page)) return;
      if (page === "people" && !its.about()) shutShare();
      else drawShare();
    };
    groups.onChange(drawPeople);
    shared.onChange(drawPeople);
    // Sync was just set up, on the way here.
    let had = !!sync.where;
    sync.onState(() => {
      const now = !!sync.where, goOn = now && !had && want;
      had = now;
      if (!goOn) return;
      location.hash = ""; // out of Settings
      nextStep();
    });

    // A link says who invited. It leaves the address, and the setup goes on from there.
    function openJoin() {
      const from = readJoin(location.hash);
      if (!from) return;
      history.replaceState(null, "", location.pathname + location.search);
      setWant({ join: from });
      nextStep();
    }
    window.addEventListener("hashchange", openJoin);
    openJoin();
    if (want && !box.open && sync.where) nextStep();
    return { shareBank(id, what) { setWant({ bank: id, what }); nextStep(); } };
  }

  // The words about people, and the cards tasks.js puts above a board's tasks.
  function createCards({ i18n, groups, shared }) {
    const { t } = i18n, { esc, bdi } = window.TaskCenter.dom, LOC = i18n.lang === "he" ? "he-IL" : "en-GB";
    const namesOf = (list) => new Intl.ListFormat(LOC).format(list);
    const avatar = (name, me) => `<span class="av${me ? " me" : ""}" aria-hidden="true">${esc([...name][0] || "?").toUpperCase()}</span>`;
    const person = (login, name, small, end, me) => `<div class="brow">${avatar(name, me)}<div><b dir="auto">${esc(me ? t("You") : name)}</b><small>${small}</small></div>${end}</div>`;
    function ago(d) {
      const min = Math.round((Date.now() - d) / 60000), r = new Intl.RelativeTimeFormat(LOC, { numeric: "auto", style: "short" });
      return min < 1 ? t("just now") : min < 60 ? r.format(-min, "minute") : min < 1440 ? r.format(-Math.round(min / 60), "hour") : r.format(-Math.round(min / 1440), "day");
    }
    const DID = {
      ticked: (w) => t("{who} ticked {t}", w),
      unticked: (w) => t("{who} unticked {t}", w),
      added: (w) => t("{who} added {t}", w),
      changed: (w) => t("{who} changed {t}", w),
      removed: (w) => t("{who} removed {t}", w),
      took: (w) => t("{who} removed {t}", w),
      joined: (w) => t("{who} joined", w),
      left: (w) => t("{who} left", w),
      set: (w) => t("{who} changed the board", w),
    };
    const TROUBLE = {
      offline: () => t("Offline, so changes are saved here and sync later"),
      auth: () => t("GitHub refused to keep it. Check that your token still has Gists: Read and write."),
      ratelimit: () => t("GitHub asked for a pause. Syncing goes on in a few minutes."),
      big: () => t("It's too big for a gist, so it stopped syncing. Remove what's old to go on."),
      tooold: () => t("Someone has a newer version. Reload the app to go on syncing."),
    };
    const cardBtn = (does, k, text, cls = "") => `<button type="button" class="act ${cls}" data-sh="${does}" data-b="${k}">${text}</button>`;
    function lastLine(a) {
      if (!a.last || !DID[a.last.did]) return "";
      const by = a.people.find((p) => p.login === a.last.by);
      return DID[a.last.did]({ who: by && by.me ? t("You") : bdi(by ? by.name : a.last.by), t: bdi(a.last.what) }) + ", " + ago(a.last.at);
    }
    const troubleOf = (a) => (a.trouble ? (TROUBLE[a.trouble] || (() => t("This didn't sync. It tries again in a minute.")))() : "");
    // Everyone on something shared, and the way to add more. `at`: { board } or { bank }.
    function peopleLine(a, at) {
      const where = at.bank ? ` data-bank="${esc(at.bank)}"` : ` data-b="${esc(at.board)}"`, who = a.people.map((p) => (p.me ? t("You") : p.name));
      return `<div class="pline"><button type="button" class="pwho" data-sh="open"${where} aria-label="${esc(a.name ? t("People on {b}", { b: a.name }) : t("People"))}">${a.people.slice(0, 4).map((p) => avatar(p.name, p.me)).join("")}<b dir="auto">${esc(who.length > 1 ? namesOf(who) : t("Only you so far"))}</b></button>${a.mine ? `<button type="button" class="act" data-sh="more"${where}>${t("Add people")}</button>` : ""}</div>`;
    }
    // Who is on a group board, and what happened there last.
    function peopleOf(k) {
      const a = groups.about(k);
      if (a.out)
        return `<div class="card pcard"><b>${t("You're no longer on this board")}</b><small>${t("Nothing new comes here. Keep its tasks as a board of your own, or take it off.")}</small><div class="eq">${cardBtn("keep", k, t("Keep a copy"), "go")}${cardBtn("drop", k, t("Remove board"), "warn")}</div></div>`;
      const line = a.trouble ? `<small class="bad">${troubleOf(a)}</small>`
        : a.loading ? `<small>${t("Getting its tasks…")}</small>`
        : a.asked.length ? `<small>${esc(t("Waiting for {who} to join", { who: namesOf(a.asked) }))}</small>` : "";
      const last = lastLine(a);
      return `<div class="card pcard">${peopleLine(a, { board: k })}${last ? `<small>${esc(last)}</small>` : ""}${line}</div>`;
    }
    const askedTo = (i, words) => `<div class="card pcard"><b dir="auto">${esc(t("{who} shared {b} with you", { who: i.who, b: i.name }))}</b><small>${words}</small><div class="eq">${cardBtn("join", i.key, t("Join"), "go")}${cardBtn("no", i.key, t("No thanks"))}</div></div>`;
    const bankInvites = () => shared.invites().map((i) => askedTo(i, t("A question bank you'll both add to."))).join("");
    const invited = () => groups.invites().map((i) => askedTo(i, t("You'll both see and change its tasks."))).join("") + bankInvites();
    return { namesOf, avatar, person, ago, troubleOf, peopleLine, peopleOf, bankInvites, invited };
  }

  window.TaskCenter = window.TaskCenter || {};
  Object.assign(window.TaskCenter, { startSharing, createCards });
})();
