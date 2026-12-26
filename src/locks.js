// Locking what group boards keep on GitHub, on window.TaskCenter.locks:
// only the people on a board can read it. All of it is the browser's own
// WebCrypto; everything given and taken is base64 text.
//
//   newKey()               a board's key (AES-GCM, 256 bits)
//   lock(key, value)       any JSON value, locked; unlock(key, text) reads it, or throws
//   newPair()              a person's [public, private] halves (ECDH, P-256)
//   between(private, public)  the key only those two people can work out
(function () {
  const { bytesToBase64: b64, base64ToBytes: bytes } = window.Keel.github;
  const S = globalThis.crypto.subtle, CURVE = { name: "ECDH", namedCurve: "P-256" };
  const NONCE = 12;

  const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
  const aes = (key) => S.importKey("raw", bytes(key), "AES-GCM", false, ["encrypt", "decrypt"]);

  async function lock(key, value) {
    const iv = randomBytes(NONCE);
    const text = new TextEncoder().encode(JSON.stringify(value));
    return b64(iv) + "." + b64(new Uint8Array(await S.encrypt({ name: "AES-GCM", iv }, await aes(key), text)));
  }
  async function unlock(key, text) {
    const [iv, body] = String(text).split(".");
    const got = await S.decrypt({ name: "AES-GCM", iv: bytes(iv) }, await aes(key), bytes(body));
    return JSON.parse(new TextDecoder().decode(got));
  }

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
  window.TaskCenter.locks = { newKey: () => b64(randomBytes(32)), lock, open: unlock, newPair, between };
})();
