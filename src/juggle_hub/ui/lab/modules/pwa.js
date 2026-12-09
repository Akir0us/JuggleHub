/* Модуль PWA, мобильной адаптации, камеры смартфона и Screen Wake Lock. */

export function isMobileViewport(win = typeof window !== "undefined" ? window : null) {
  if (!win) return false;
  const narrow = typeof win.innerWidth === "number" && win.innerWidth <= 820;
  const coarse = typeof win.matchMedia === "function" && win.matchMedia("(pointer: coarse)").matches;
  return Boolean(narrow || coarse);
}

export function buildMobileCameraConstraints({
  deviceId = "",
  facingMode = "user",
  mobile = isMobileViewport(),
} = {}) {
  const video = mobile
    ? {
        width: { ideal: 640, max: 960 },
        height: { ideal: 360, max: 540 },
        frameRate: { ideal: 30, max: 60 },
      }
    : {
        width: { ideal: 640, max: 1280 },
        height: { ideal: 360, max: 720 },
        frameRate: { ideal: 30, max: 60 },
      };
  if (deviceId) {
    video.deviceId = { exact: deviceId };
  } else {
    video.facingMode = { ideal: facingMode === "environment" ? "environment" : "user" };
  }
  return { video, audio: false };
}

export function createPwaController({ installBtn = null, toast = () => {} } = {}) {
  let deferredPrompt = null;
  let wakeLock = null;
  let wantWakeLock = false;
  let swRegistration = null;

  function updateInstallUi() {
    if (!installBtn) return;
    installBtn.classList.toggle("hidden", !deferredPrompt);
  }

  async function registerServiceWorker() {
    return null;
  }

  function bindInstallEvents() {
    if (typeof window === "undefined") return;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      updateInstallUi();
    });
    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      updateInstallUi();
      toast("НЕЙРОКУ установлен как приложение (PWA)");
    });
    if (installBtn) {
      installBtn.addEventListener("click", async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        try { await deferredPrompt.userChoice; } catch (_) {}
        deferredPrompt = null;
        updateInstallUi();
      });
    }
  }

  async function acquireWakeLock() {
    wantWakeLock = true;
    if (typeof navigator === "undefined" || !navigator.wakeLock) return false;
    try {
      if (wakeLock) return true;
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function releaseWakeLock() {
    wantWakeLock = false;
    if (!wakeLock) return;
    try { await wakeLock.release(); } catch (_) {}
    wakeLock = null;
  }

  function init() {
    bindInstallEvents();
    registerServiceWorker();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
          if (wakeLock) {
            try { wakeLock.release(); } catch (_) {}
            wakeLock = null;
          }
        } else if (document.visibilityState === "visible" && wantWakeLock) {
          acquireWakeLock();
        }
      });
    }
  }

  return {
    init,
    registerServiceWorker,
    acquireWakeLock,
    releaseWakeLock,
    isMobileViewport,
    buildMobileCameraConstraints,
    getRegistration: () => swRegistration,
  };
}
