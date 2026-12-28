// Who is told about a new feature, on window.TaskCenter.createInvites (and
// module.exports in Node). Someone who started before it came is invited to
// try it, in the What's new card (news.js). Whoever started later isn't: to
// them it was always there.
//
// `meta/prefs.knows` is { <feature>: true }: what the person needn't be told
// of. The first thing kept in an empty app writes every feature there is, so
// anything missing later came after the person started. Someone from before
// this has none, and hears of them all. Trying a feature, using it or
// closing the card adds it. It syncs, so another device doesn't ask again,
// and a new device that joins a list goes by that list's (lessons.js).
(function () {
  // features: [{ id, used() }], and used() is true once the person has it without being told.
  function createInvites({ store, sync, features }) {
    const settings = () => (store.all().meta || {}).prefs || {};
    const knows = () => settings().knows || {};
    const docsHeld = () => Object.values(store.all()).reduce((n, docs) => n + Object.keys(docs).length, 0);
    // With `more`, other settings are saved in the same write.
    const know = (ids, more) => store.doc("meta/prefs").set({ ...settings(), ...more, knows: { ...knows(), ...Object.fromEntries(ids.map((id) => [id, true])) } });

    // An app that's connected but hasn't read its list yet is only empty so far.
    store.onEdit(({ was }) => {
      if (was === undefined && docsHeld() === 1 && (sync.state.mode === "device" || sync.head)) know(features.map((f) => f.id));
    });

    // The ones to invite to, once it's known what the person has: none in an app nobody has used.
    function unknown() {
      if (!docsHeld()) return [];
      const news = features.filter((f) => !knows()[f.id]), used = news.filter((f) => f.used());
      if (used.length) know(used.map((f) => f.id)).catch(() => { /* storage is full: next time */ });
      return news.filter((f) => !used.includes(f));
    }
    // Takes back what trying one changed: { features } as they were, and it's offered again.
    function unknow(id, more) {
      const { [id]: yes, ...rest } = knows();
      return store.doc("meta/prefs").set({ ...settings(), ...more, knows: rest });
    }
    return { unknown, know, unknow };
  }

  const api = { createInvites };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; Object.assign(window.TaskCenter, api); }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
