// The scans among the files New bank was given: the box that offers to read them, and the page while they're read, on
// window.TaskCenter.createScanStep. making.js has the files, and scanread.js reads the pages.
//
//   scansOf(files)        the PDFs whose pages are pictures and gave no questions, and weren't read yet
//   offerHtml(job)        the box, or nothing when there's none to offer. job.hasReader: whether the reader is on the device already
//   goingHtml(job)        the page while job.scan says how far it is: { getting, at, of, share, name }
//   readScans(job, take)  reads them, with take(file) after each, which looks for its questions. job.scanSaid says why it ended early
//
// What was read stays with its file as `scanned`: { lines, tiny }, so going on after a reload doesn't read it again.
(function () {
  const PAGE_SECONDS = 15; // on a computer with four readers at work it's 7 to 17

  function createScanStep({ t, tn, esc, $, banks, raw, doButton, barLine }) {
    const TC = window.TaskCenter, S = TC.scanRead, MB = Math.round(S.SIZE / 1e6);
    const scansOf = (files) => files.filter((f) => !f.scanned && f.view && f.view.bare && f.view.bare.length && ["scan", "none"].includes(f.got.kind));
    const pagesIn = (files) => files.reduce((n, f) => n + f.view.bare.length, 0);

    function offerHtml(job) {
      const files = scansOf(job.files);
      if (!files.length || job.noScans) return "";
      const p = pagesIn(files), mins = Math.ceil((p * PAGE_SECONDS) / 60);
      const size = job.hasReader ? t("The reader is on this device already, so it works offline.") : t("The reader is a {n} MB download, once. After that it works offline.", { n: MB });
      const time = p === 1 ? t("This page takes under a minute on a computer, and longer on a phone.") : tn(mins, "These {p} pages take about a minute on a computer, and longer on a phone.", "These {p} pages take about {n} minutes on a computer, and longer on a phone.", { p });
      return `<section class="card stack scans"><h2>${tn(files.length, "{n} of these files is a scan", "{n} of these files are scans")}</h2><p>${t("The app can read printed Hebrew and English from the pictures, on this device, with nothing sent anywhere.")}</p><p class="hint">${size} ${time}</p>${job.scanSaid ? `<p class="msg bad" role="status">${job.scanSaid}</p>` : ""}<div class="eq">${doButton("sread", t("Read the scans"), { cls: "act go" })}${doButton("sleave", t("Leave them out"))}</div></section>`;
    }

    const scanHead = ({ getting, at, of, share }) => (getting ? t("Getting the reader, {a} of {b} MB", { a: Math.round(share * MB), b: MB }) : t("Reading page {a} of {b}", { a: Math.min(of, at + 1), b: of }));
    const goingHtml = ({ scan }) => `<section class="pend" role="status"><p class="big" id="sHead">${scanHead(scan)}</p><p class="hint" id="sName" dir="auto">${esc(scan.name)}</p><div id="sBar">${barLine(scan.share, 1)}</div><p class="hint">${t("Nothing leaves this device. You can use other pages of the app meanwhile, but keep it open.")}</p><div class="eq">${doButton("sstop", t("Stop reading"))}</div></section>`;
    // Only what changed, so the button keeps its focus and the bar moves on.
    function showStep(job, change) {
      Object.assign(job.scan, change);
      if (!$("sHead")) return;
      const words = scanHead(job.scan);
      if ($("sHead").textContent !== words) $("sHead").textContent = words;
      $("sName").textContent = job.scan.name;
      $("sBar").querySelector("i").style.width = Math.round(job.scan.share * 100) + "%";
    }

    // The Hebrew words of the person's banks. In tiny print they tell letters that look alike apart.
    const knownWords = () => new Set(banks.list().flatMap(({ id }) => Object.values(raw.get(id).questions).flatMap((q) => [q.t, q.lead || "", ...q.o].join(" ").match(/[א-ת]+/g) || [])));

    async function readScans(job, take) {
      const files = scansOf(job.files), of = pagesIn(files), known = knownWords();
      // A phone that locks itself stops the reading.
      const awake = navigator.wakeLock ? navigator.wakeLock.request("screen").catch(() => null) : null;
      let before = 0;
      job.scanSaid = "";
      showStep(job, { getting: !job.hasReader, at: 0, of, share: 0, name: "" });
      try {
        await S.ready((share) => { if (!job.hasReader) showStep(job, { share }); });
        job.hasReader = true;
        for (const f of files) {
          const { bare } = f.view, step = (share) => showStep(job, { getting: false, at: before + Math.floor(share * bare.length), share: (before + share * bare.length) / of, name: f.name.split("/").pop() });
          step(0);
          const { lines, tiny } = await S.read(f.view, { pages: bare, known, onStep: step });
          // A page with words of its own keeps them.
          f.scanned = { lines: [...f.view.lines.filter((l) => !bare.includes(l.page)), ...lines].sort((a, b) => a.page - b.page), tiny };
          take(f);
          before += bare.length;
        }
      } catch (e) {
        if (e.name !== "AbortError") {
          window.Keel.errlog.note("scan", String(e && e.message).slice(0, 80)); // never the file's name or words
          job.scanSaid = job.hasReader ? t("The scans can't be read in this browser. Try another one, or a computer.") : t("The reader didn't come down. Check the connection and try again.");
        }
      } finally {
        S.stop();
        if (awake) awake.then((lock) => lock && lock.release()).catch(() => { /* it let go by itself */ });
      }
    }
    return { scansOf, offerHtml, goingHtml, readScans, isReaderHere: () => S.isHere().catch(() => false) };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createScanStep = createScanStep;
})();
