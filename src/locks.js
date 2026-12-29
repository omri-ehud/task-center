// Locking what group boards keep on GitHub, on window.TaskCenter.locks:
// only the people on a board can read it. All of it is the browser's own
// WebCrypto; everything given and taken is base64 text.
//
//   newKey()               a board's key (AES-GCM, 256 bits)
//   lock(key, value)       any JSON value, locked; open(key, text) reads it, or throws
//   lockBytes(key, bytes)  the same for bytes, such as a picture; openBytes(key, text)
//   pack(value)            a JSON value as fewer bytes, for a big one; unpack(bytes)
//   newPair()              a person's [public, private] halves (ECDH, P-256)
//   between(private, public)  the key only those two people can work out
(function () {
  const { bytesToBase64: b64, base64ToBytes: bytes } = window.Keel.github;
  const S = globalThis.crypto.subtle, CURVE = { name: "ECDH", namedCurve: "P-256" };
  const NONCE = 12;

  const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
  const aes = (key) => S.importKey("raw", bytes(key), "AES-GCM", false, ["encrypt", "decrypt"]);

  async function lockBytes(key, data) {
    const iv = randomBytes(NONCE);
    return b64(iv) + "." + b64(new Uint8Array(await S.encrypt({ name: "AES-GCM", iv }, await aes(key), data)));
  }
  async function openBytes(key, text) {
    const [iv, body] = String(text).split(".");
    return new Uint8Array(await S.decrypt({ name: "AES-GCM", iv: bytes(iv) }, await aes(key), bytes(body)));
  }
  const lock = (key, value) => lockBytes(key, new TextEncoder().encode(JSON.stringify(value)));
  const unlock = async (key, text) => JSON.parse(new TextDecoder().decode(await openBytes(key, text)));
  const through = async (data, way) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(way)).arrayBuffer());
  const pack = (value) => through(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream("gzip"));
  const unpack = async (data) => JSON.parse(new TextDecoder().decode(await through(data, new DecompressionStream("gzip"))));

  async function newPair() {
    const pair = await S.generateKey(CURVE, true, ["deriveBits"]);
    const half = async (kind, k) => b64(new Uint8Array(await S.exportKey(kind, k)));
    return [await half("raw", pair.publicKey), await half("pkcs8", pair.privateKey)];
  }
  async function between(mine, theirs) {
    const [a, b] = await Promise.all([S.importKey("pkcs8", bytes(mine), CURVE, false, ["deriveBits"]), S.importKey("raw", bytes(theirs), CURVE, false, [])]);
    const secret = await S.importKey("raw", await S.deriveBits({ name: "ECDH", public: b }, a, 256), "HKDF", false, ["deriveBits"]);
    const how = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("task-center group board") };
    return b64(new Uint8Array(await S.deriveBits(how, secret, 256)));
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.locks = { newKey: () => b64(randomBytes(32)), lock, open: unlock, lockBytes, openBytes, pack, unpack, newPair, between };
})();
