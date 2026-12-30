// Puts exams into a question bank that's there, for the app's own reading of files (making.js) and for what Claude made
// (byclaude.js): on window.TaskCenter.createAdding. bankadd.js works out what goes where. It's one save, so a bank never has half
// of it, and it can be undone while its message shows.
//
// An exam is as in bankadd.js, and each of its questions can have two promises, asked for only once it goes in: ready() with
// what's added to it, such as its pictures, and aside() with its page for Check the questions.
(function () {
  function createAdding(kit) {
    const { t, tn, raw, tasks, drawPrep } = kit, { bankAdd: A } = window.TaskCenter;
    let last = null; // what went in last, { id, rows: [{ name, said }] }, for the report until the app is closed
    const mayHere = (id) => ({ may: (k) => kit.together.mayFix(id, k) });
    const planFor = async (id, exams) => A.planAll({ questions: raw.get(id), answers: await raw.answers(id) }, exams, mayHere(id));

    // What an exam that's there gets, in words, and what stays as it was.
    const saidOf = (p) => [
      p.add.length ? tn(p.add.length, "{n} question that was missing", "{n} questions that were missing") : "",
      p.give.length ? tn(p.give.length, "{n} answer it didn't have", "{n} answers it didn't have") : "",
      p.mend.length ? tn(p.mend.length, "{n} unsure question, read well this time", "{n} unsure questions, read well this time") : "",
    ].filter(Boolean).join(", ");
    const keptOf = (p) => [
      p.clash ? tn(p.clash, "{n} answer isn't the one you have. Yours stays.", "{n} answers aren't the ones you have. Yours stay.") : "",
      p.other ? tn(p.other, "{n} question has other words in your bank. Yours stays.", "{n} questions have other words in your bank. Yours stay.") : "",
      p.unfit ? tn(p.unfit, "{n} answer fits none of the options and is left out", "{n} answers fit none of the options and are left out") : "",
      p.barred ? tn(p.barred, "{n} answer is to a question someone else added, so only they or the bank's owner can add it", "{n} answers are to questions someone else added, so only they or the bank's owner can add them") : "",
    ].filter(Boolean);

    // `how`: "files" or "claude", for a shared bank. Gives back the plans it followed.
    async function bringIn(id, exams, how = "files") {
      const { plans: first } = await planFor(id, exams);
      for (const [n, p] of first.entries()) for (const { from } of [...p.add, ...p.mend]) { const q = exams[n].qs[from]; if (q.ready) Object.assign(q, await q.ready()); }
      let got = null;
      await raw.whole(id, (parts) => {
        got = A.addExams(parts, exams, mayHere(id));
        const { it, added } = parts.shared;
        if (it.code) for (const p of got.plans) for (const { k } of p.add) added[k] = [it.me, Date.now(), how];
      });
      const { plans, leaveAgain } = got, keys = [], mended = plans.flatMap((p) => p.mend.map((x) => x.k)), pages = new Map();
      for (const k of mended) { pages.set(k, await raw.aside.get(id + "/" + k)); await raw.aside.drop(id + "/" + k); }
      for (const [n, p] of plans.entries()) for (const { k, q } of [...p.add, ...p.mend]) if ((q.doubt || []).length && q.aside) { const page = await q.aside(exams[n]); if (page) { await raw.aside.put(id + "/" + k, page); keys.push(k); } }
      const made = await raw.aside.get(id + "/.made"), lost = Object.fromEntries(plans.flatMap((p, n) => (p.isNew && p.add.length && (exams[n].missing || []).length && !exams[n].mixed ? [[p.to, exams[n].missing]] : [])));
      if (Object.keys(lost).length) await raw.aside.put(id + "/.made", { left: [], ...made, missing: { ...(made || {}).missing, ...lost } });
      const file = raw.get(id), sum = (what) => plans.reduce((n, p) => n + p[what].length, 0), rows = plans.filter((p) => p.add.length + p.give.length + p.mend.length).map((p) => ({ name: file.sittings[p.to].name, said: p.isNew ? tn(p.add.length, "A new exam, {n} question", "A new exam, {n} questions") : saidOf(p) }));
      last = { id, rows };
      const said = [sum("add") ? tn(sum("add"), "{n} question added.", "{n} questions added.") : "", sum("give") ? tn(sum("give"), "{n} answer added.", "{n} answers added.") : "", sum("mend") ? tn(sum("mend"), "{n} question put right.", "{n} questions put right.") : ""].filter(Boolean).join(" ");
      tasks.toast(said || t("There was nothing new in it."), rows.length ? async () => {
        await raw.whole(id, leaveAgain);
        for (const k of keys) await raw.aside.drop(id + "/" + k);
        for (const [k, page] of pages) if (page) await raw.aside.put(id + "/" + k, page);
        last = null;
        drawPrep();
      } : undefined);
      return plans;
    }
    const justAdded = (id) => (last && last.id === id && last.rows.length ? last.rows : null);
    return { planFor, saidOf, keptOf, bringIn, justAdded };
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.createAdding = createAdding;
})();
