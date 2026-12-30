// Opens an Anki deck (.apkg) on the device and finds which of a bank's terms its cards are about, on window.TaskCenter.apkg
// (and module.exports in Node). Draws and saves nothing, and nothing in a deck is run: a card's HTML is read as words and
// the names of pictures.
//
//   read(bytes, fzstd)      a promise of { name, cards, left: { covered, cloze, empty }, picture(name): bytes or null }. fzstd: the
//                           vendored library, since browsers can't all unpack what Anki packs. `left` counts what isn't read
//     a card  { id: Anki's own, name, def, pics: [names], tags }. The name is on whichever side has it: a card with
//             only a picture in front has it on its back
//   match(cards, terms)     [{ card, is: "joined", "check" or "new", to: [ids of terms, the likeliest first], view }]
//     view    what a name has in brackets that isn't a name of the term, such as "side" in "Cumulus (side)"
//
// The file is a .zip of an SQLite database, a list of the media and the media by number. From Anki 2.1.50 on the three are
// packed with zstd and the list is a protobuf. The database is read here, since a library would need WebAssembly, which the
// page's security policy keeps out: https://www.sqlite.org/fileformat.html
(function () {
  const { unzip } = typeof module !== "undefined" && module.exports ? require("./formats.js") : window.TaskCenter.formats;
  const MOST = 3e8, PIC = /\.(png|jpe?g|webp|gif)$/i, NAME_MOST = 120;
  const broken = () => new Error("unknown");

  // ---- Unpacking ----
  function unzstd(bytes, fzstd, room = MOST) {
    const parts = [];
    let size = 0;
    const from = new fzstd.Decompress((part) => { size += part.length; if (size > room) throw new Error("big"); parts.push(part); });
    from.push(bytes, true);
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  // A protobuf's number, as [it, where the next thing starts].
  function shortInt(b, at) {
    let n = 0, by = 1;
    for (;;) { if (at >= b.length) throw broken(); const c = b[at++]; n += (c & 127) * by; by *= 128; if (c < 128) return [n, at]; }
  }
  // Each field of a protobuf message that holds bytes: [its number, them].
  function* protoFields(b) {
    let at = 0;
    while (at < b.length) {
      let tag, n;
      [tag, at] = shortInt(b, at);
      [n, at] = shortInt(b, at);
      if ((tag & 7) === 2) { if (at + n > b.length) throw broken(); yield [tag >> 3, b.subarray(at, at + n)]; at += n; } else if (tag & 7) throw broken();
    }
  }
  const mediaList = (b) => [...protoFields(b)].map(([, entry]) => { for (const [k, v] of protoFields(entry)) if (k === 1) return new TextDecoder().decode(v); return ""; });

  // ---- The database ----
  // Gives a function of a table's name: its rows, each a list of its columns.
  function database(b) {
    if (b.length < 512 || new TextDecoder().decode(b.subarray(0, 15)) !== "SQLite format 3") throw broken();
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), page = v.getUint16(16) === 1 ? 65536 : v.getUint16(16), used = page - b[20], words = new TextDecoder();
    // SQLite's number has its high part first, and a ninth byte is whole.
    const longInt = (d, at) => { let n = 0; for (let i = 0; i < 8; i++) { const c = d[at++]; n = n * 128 + (c & 127); if (c < 128) return [n, at]; } return [n * 256 + d[at], at + 1]; };
    function rowCells(d) {
      const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), out = [];
      let [head, at] = longInt(d, 0), body = head;
      while (at < head) {
        let kind;
        [kind, at] = longInt(d, at);
        if (kind === 0) out.push(null);
        else if (kind < 7) { let n = d[body] & 128 ? -1n : 0n; for (let i = [0, 1, 2, 3, 4, 6, 8][kind]; i > 0; i--) n = (n << 8n) | BigInt(d[body++]); out.push(Number(n)); }
        else if (kind === 7) { out.push(dv.getFloat64(body)); body += 8; }
        else if (kind < 10) out.push(kind - 8);
        else { const n = (kind - (kind % 2 ? 13 : 12)) / 2, s = d.subarray(body, body + n); out.push(kind % 2 ? words.decode(s) : s); body += n; }
      }
      return out;
    }
    // A long row goes on in pages of its own.
    function wholeRow(at, n, isTable) {
      const least = Math.floor(((used - 12) * 32) / 255) - 23, most = isTable ? used - 35 : Math.floor(((used - 12) * 64) / 255) - 23;
      if (n <= most) return b.subarray(at, at + n);
      if (n > b.length) throw broken();
      const fit = least + ((n - least) % (used - 4)), here = fit > most ? least : fit, out = new Uint8Array(n);
      out.set(b.subarray(at, at + here));
      for (let next = v.getUint32(at + here), have = here; have < n; ) {
        if (!next) throw broken();
        const from = (next - 1) * page, more = Math.min(used - 4, n - have);
        out.set(b.subarray(from + 4, from + 4 + more), have);
        have += more;
        next = v.getUint32(from);
      }
      return out;
    }
    function* rowsAt(root, seen = new Set()) {
      if (seen.has(root)) throw broken();
      seen.add(root);
      const from = (root - 1) * page, head = from + (root === 1 ? 100 : 0), kind = b[head], count = v.getUint16(head + 3), isInner = kind === 2 || kind === 5;
      if (![2, 5, 10, 13].includes(kind)) throw broken();
      for (let i = 0; i < count; i++) {
        let at = from + v.getUint16(head + (isInner ? 12 : 8) + 2 * i), n;
        if (isInner) { yield* rowsAt(v.getUint32(at), seen); at += 4; if (kind === 5) continue; }
        [n, at] = longInt(b, at);
        let id = null;
        if (kind === 13) [id, at] = longInt(b, at);
        const row = rowCells(wholeRow(at, n, kind === 13));
        // A table's own number isn't in the row.
        if (id != null && row[0] === null) row[0] = id;
        yield row;
      }
      if (isInner) yield* rowsAt(v.getUint32(head + 8), seen);
    }
    const roots = new Map([...rowsAt(1)].filter((r) => r[0] === "table").map((r) => [r[1], r[3]]));
    return (name) => (roots.has(name) ? [...rowsAt(roots.get(name))] : []);
  }

  // ---- A card's words ----
  const SIGNS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  const plainOf = (s) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, d, x, w) => { const n = d ? Number(d) : x ? parseInt(x, 16) : 0; return n && n < 0x110000 ? String.fromCodePoint(n) : SIGNS[(w || "").toLowerCase()] || all; });
  const cardWords = (html) => plainOf(html.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, "").replace(/\[sound:[^\]]*\]/g, "").replace(/<(?:br|\/?(?:div|p|li|tr|h\d))\b[^>]*>/gi, "\n").replace(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>/gi, "")).replace(/[^\S\n]+/g, " ").replace(/ ?\n[\n ]*/g, "\n").trim();
  function picsOf(html) {
    return [...html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map((m) => { const s = plainOf(m[1] || m[2] || m[3] || ""); try { return decodeURIComponent(s); } catch (e) { return s; } }).filter((s) => PIC.test(s));
  }
  function cardOf([, id, , , , tags, flds]) {
    if (/\{\{c\d+::image-occlusion:/.test(flds)) return "covered";
    if (/\{\{c\d+::/.test(flds)) return "cloze";
    const sides = flds.split("\x1f").map((s) => ({ words: cardWords(s), pics: picsOf(s) })), said = sides.filter((s) => s.words);
    if (!said.length) return "empty";
    const [name, ...lines] = said[0].words.split("\n"), def = [...lines, ...said.slice(1).map((s) => s.words)].join("\n");
    if (name.length > NAME_MOST) return "empty";
    return { id, name, def, pics: [...new Set(sides.flatMap((s) => s.pics))], tags: tags.trim().split(/\s+/).filter(Boolean) };
  }

  async function readDeck(bytes, fzstd) {
    const files = new Map((await unzip(bytes, { also: () => true, most: MOST })).map((f) => [f.name, f.bytes])), isNew = files.has("collection.anki21b"), base = files.get("collection.anki21b") || files.get("collection.anki21") || files.get("collection.anki2");
    if (!base || !files.has("media")) throw broken();
    let table, numbers;
    try {
      table = database(isNew ? unzstd(base, fzstd) : base);
      const list = files.get("media");
      numbers = new Map(isNew ? mediaList(unzstd(list, fzstd)).map((name, i) => [name, String(i)]) : Object.entries(JSON.parse(new TextDecoder().decode(list))).map(([n, name]) => [name, n]));
    } catch (e) { throw e.message === "big" ? e : broken(); }
    const left = { covered: 0, cloze: 0, empty: 0 }, cards = [];
    for (const note of table("notes")) { const c = cardOf(note); if (typeof c === "string") left[c]++; else cards.push({ ...c, pics: c.pics.filter((p) => numbers.has(p)) }); }
    // The deck most of its cards are in. Decks inside others are named with a sign between them.
    const names = new Map(isNew ? table("decks").map((r) => [r[0], r[1]]) : Object.values(JSON.parse(table("col")[0][10])).map((d) => [d.id, d.name])), counts = new Map();
    for (const c of table("cards")) counts.set(c[2], (counts.get(c[2]) || 0) + 1);
    const [most] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
    return { name: String(names.get(most) || "").split(/\x1f|::/).pop(), cards, left, picture: (name) => { const b = files.get(numbers.get(name)); return !b ? null : isNew ? unzstd(b, fzstd) : b; } };
  }

  // ---- Which term a card is about ----
  // A name without what people write differently: capitals, vowel marks, dashes, quotation marks, "the" and a plural's s.
  const nameKey = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\u0591-\u05c7"'״׳’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map((w) => (/^ה[א-ת]{3}/.test(w) ? w.slice(1) : w)).join(" ").replace(/^the /, "").replace(/([a-z]{3})s$/, "$1");
  // Whether one letter was added, left out or changed.
  function isNear(a, b) {
    if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 7) return false;
    let i = 0, j = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return Math.max(a.length, b.length) - i - j <= 1;
  }
  function matchCards(cards, terms) {
    const by = new Map(), plainTerms = new Set(terms.filter((x) => x.off === "mark").map((x) => x.id));
    for (const x of terms) if (x.off !== "gone") for (const k of new Set(x.w.map(nameKey))) if (k) by.set(k, [...(by.get(k) || []), x.id]);
    const found = (s) => by.get(nameKey(s)) || [];
    return cards.map((card) => {
      const whole = found(card.name);
      if (whole.length) return { card, is: whole.length === 1 ? "joined" : "check", to: whole, view: "" };
      const [, base, inside] = /^(.+?)\s*[([]([^()[\]]+)[)\]]\s*$/.exec(card.name) || [], parts = (base ? [base, inside] : card.name.split(/\s*[/,;]\s*/)).filter(Boolean), hits = parts.map(found);
      // A general word in brackets, such as "lateral", says which view it is, even where it's a term too.
      if (base && hits[0].length && hits[1].every((id) => plainTerms.has(id))) hits[1] = [];
      const to = [...new Set(hits.flat())];
      if (to.length) return { card, is: to.length === 1 && hits.every((h) => h.length) ? "joined" : "check", to, view: base && hits[0].length && !hits[1].length ? inside.trim() : "" };
      const key = nameKey(card.name), isAsked = /\?\s*$/.test(card.name) || key.split(" ").length > 5;
      // A question names its term inside it: the longest one there is the likeliest.
      const near = [...by].filter(([k]) => isNear(k, key) || (isAsked && k.length > 3 && (" " + key + " ").includes(" " + k + " "))).sort((a, b) => b[0].length - a[0].length);
      return { card, is: near.length ? "check" : "new", to: [...new Set(near.flatMap(([, ids]) => ids))], view: "" };
    });
  }

  const api = { read: readDeck, match: matchCards };
  if (typeof window !== "undefined") { window.TaskCenter = window.TaskCenter || {}; window.TaskCenter.apkg = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
