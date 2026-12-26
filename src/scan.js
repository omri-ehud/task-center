// Reads a setup QR code with this device's camera, for Settings. Frames are
// read here by the vendored jsQR, which loads on the first scan; no picture
// is kept or sent anywhere.
//
//   const stop = TaskCenter.scan({ video, onCode, onFail });
//
// onCode(text) gets each code seen and returns true when it's the one, which
// turns the camera off. onFail(why) gets "refused", "none" (no camera, or
// this browser gives no page one), "busy" or "error". stop() turns it off.
(function () {
  const SIDE = 640, EVERY = 150;
  const WHY = { NotAllowedError: "refused", SecurityError: "refused", NotFoundError: "none", NotSupportedError: "none", OverconstrainedError: "none", NotReadableError: "busy", AbortError: "busy" };

  let reader = null;
  function loadReader() {
    if (!reader) {
      reader = new Promise((done, fail) => {
        const s = document.createElement("script");
        s.src = "src/vendor/jsqr/jsQR.js";
        s.onload = () => done(window.jsQR);
        s.onerror = () => { reader = null; s.remove(); fail(new Error("jsQR didn't load")); };
        document.head.append(s);
      });
    }
    return reader;
  }

  function scan({ video, onCode, onFail }) {
    let stream = null, timer = 0, over = false;
    function stop() {
      over = true;
      clearTimeout(timer);
      if (stream) for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    }
    (async () => {
      const media = navigator.mediaDevices;
      if (!media || !media.getUserMedia) throw Object.assign(new Error("no camera here"), { name: "NotFoundError" });
      const loading = loadReader();
      loading.catch(() => { /* reported by the await below */ });
      const got = await media.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
      stream = got;
      if (over) return stop();
      video.srcObject = stream;
      await video.play();
      const read = await loading;
      const canvas = document.createElement("canvas"), cx = canvas.getContext("2d", { willReadFrequently: true });
      (function look() {
        if (over) return;
        const w = video.videoWidth, h = video.videoHeight;
        if (w && h) {
          const by = Math.min(1, SIDE / Math.min(w, h));
          canvas.width = Math.round(w * by);
          canvas.height = Math.round(h * by);
          cx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const { data, width, height } = cx.getImageData(0, 0, canvas.width, canvas.height);
          const code = read(data, width, height, { inversionAttempts: "dontInvert" });
          if (code && code.data && onCode(code.data)) return stop();
        }
        timer = setTimeout(look, EVERY);
      })();
    })().catch((e) => {
      if (over) return;
      stop();
      onFail(WHY[e.name] || "error");
    });
    return stop;
  }

  window.TaskCenter = window.TaskCenter || {};
  window.TaskCenter.scan = scan;
})();
