/* Звуковой движок «Джагл-Сити» v2.3.4: «Танец феи Драже», FX зданий, громкость и Bouncing-Yaris грув Барона */
(function () {
  const LS_SOUND = "juggle_city_sound";
  const LS_MUSIC_VOL = "juggle_city_music_gain";
  const LS_SFX_VOL = "juggle_city_sfx_gain";
  const LS_SFX_ON = "juggle_sfx_on";
  const NIGHT_NOTES = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
  const WINTER_MP3_LEVEL = 0.76;
  const AMBIENT_LEVEL = 0.28;
  const AMBIENT_DUCKED = 0.04;
  const BARON_LEVEL = 0.84;
  const FX_BASE_GAIN = 0.42;

  function readClampedVol(key, defVal) {
    const item = localStorage.getItem(key);
    if (item === null || item === "") return defVal;
    const raw = Number(item);
    return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : defVal;
  }

  function midiHz(m) {
    return 440.0 * Math.pow(2, (m - 69) / 12);
  }

  // Секвенсор «Танца феи Драже» (ми минор, 2/4) для fallback без MP3: [celestaMidi, pizzMidi, waitMs]
  const SUGAR_PLUM_SEQ = [
    [null, 52, 360], [null, 59, 360], [null, 55, 360], [null, 59, 360],
    [null, 52, 360], [null, 59, 360], [null, 54, 360], [null, 59, 360],
    [79, 52, 180], [76, null, 180], [79, 59, 360], [78, 55, 360],
    [75, 54, 360], [76, 52, 360], [74, null, 180], [74, null, 180], [73, 57, 180], [73, null, 180],
    [72, 54, 360], [71, 59, 540], [null, 52, 180], [null, 55, 180], [null, 59, 180], [null, 64, 360],
    [79, 52, 180], [76, null, 180], [79, 59, 360], [84, 60, 360],
    [83, 55, 360], [79, 52, 360], [83, 59, 360], [81, 57, 360],
    [78, 54, 360], [73, 49, 540], [null, 54, 180], [null, 57, 180], [null, 61, 360],
    [88, 52, 150], [87, null, 150], [86, null, 150], [85, null, 150], [84, 57, 150], [83, null, 150],
    [81, null, 150], [79, 55, 150], [78, null, 150], [76, null, 150], [75, 54, 150], [73, null, 150],
    [72, null, 150], [71, 59, 520], [76, 52, 720],
  ];

  let ctx = null;
  let masterGain = null;
  let ambGain = null;
  let winterBgmGain = null;
  let padGain = null;
  let fxGain = null;
  let baronGain = null;
  let delayIn = null;
  let padOscA = null;
  let padOscB = null;

  let enabled = localStorage.getItem(LS_SOUND) !== "0";
  let winterMode = localStorage.getItem("juggle_city_winter") !== "0";
  let musicVolume = readClampedVol(LS_MUSIC_VOL, 0.7);
  let sfxVolume = readClampedVol(LS_SFX_VOL, 0.7);
  let sfxEnabled = localStorage.getItem(LS_SFX_ON) !== "0";
  let winterSeqStep = 0;
  let cityVisible = true;
  let unlocked = false;
  let baronHover = false;
  let ambTimer = null;
  let lastHoverFxAt = 0;
  let winterBuf = null;
  let winterLoading = false;
  let winterUnavailable = false;
  let winterSrc = null;
  let winterStopTimer = null;
  let baronBuf = null;
  let baronLoading = false;
  let baronSrc = null;
  let baronStopTimer = null;
  let baronSynthTimer = null;
  let baronStep = 0;
  let stateListeners = [];

  function notify() {
    const snap = { enabled, unlocked, cityVisible, baronHover, musicVolume, sfxVolume, sfxEnabled };
    stateListeners.forEach((fn) => { try { fn(snap); } catch (_) {} });
  }

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = 1.0;
    masterGain.connect(ctx.destination);

    ambGain = ctx.createGain();
    ambGain.gain.value = 0.0001;
    ambGain.connect(masterGain);

    winterBgmGain = ctx.createGain();
    winterBgmGain.gain.value = 0.0001;
    winterBgmGain.connect(masterGain);

    fxGain = ctx.createGain();
    fxGain.gain.value = sfxEnabled ? Math.max(0.0001, FX_BASE_GAIN * sfxVolume) : 0.0001;
    fxGain.connect(masterGain);

    baronGain = ctx.createGain();
    baronGain.gain.value = 0.0001;
    baronGain.connect(masterGain);

    // Деликатное хрустальное эхо для зимних колокольчиков
    delayIn = ctx.createGain();
    delayIn.gain.value = 0.34;
    const d1 = ctx.createDelay(1.0);
    const d2 = ctx.createDelay(1.0);
    d1.delayTime.value = 0.37;
    d2.delayTime.value = 0.59;
    const fb1 = ctx.createGain();
    const fb2 = ctx.createGain();
    fb1.gain.value = 0.30;
    fb2.gain.value = 0.24;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3400;
    delayIn.connect(lp);
    lp.connect(d1);
    lp.connect(d2);
    d1.connect(fb1);
    fb1.connect(d2);
    d2.connect(fb2);
    fb2.connect(d1);
    d1.connect(ambGain);
    d2.connect(ambGain);

    // Сверхтихая бархатная ночная подложка
    padGain = ctx.createGain();
    padGain.gain.value = 0.085;
    const padLp = ctx.createBiquadFilter();
    padLp.type = "lowpass";
    padLp.frequency.value = 420;
    padOscA = ctx.createOscillator();
    padOscB = ctx.createOscillator();
    padOscA.type = "sine";
    padOscB.type = "triangle";
    padOscA.frequency.value = 196.0; // G3
    padOscB.frequency.value = 293.66; // D4
    padOscA.connect(padLp);
    padOscB.connect(padLp);
    padLp.connect(padGain);
    padGain.connect(ambGain);
    padOscA.start();
    padOscB.start();
    return ctx;
  }

  function rampGain(node, target, sec) {
    if (!ctx || !node) return;
    const now = ctx.currentTime;
    const g = node.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.exponentialRampToValueAtTime(Math.max(0.0001, target), now + Math.max(0.03, sec));
  }

  function playCrystalBell(freq, dur, vol, shimmer) {
    if (!ctx || !ambGain) return;
    const now = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const o1 = ctx.createOscillator();
    o1.type = "sine";
    o1.frequency.setValueAtTime(freq, now);
    o1.connect(g);

    // Колокольные обертоны (celesta / glockenspiel 2.76x & 4x)
    const o2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    o2.type = "sine";
    o2.frequency.setValueAtTime(freq * (shimmer ? 2.76 : 2.0), now);
    g2.gain.setValueAtTime(vol * 0.24, now);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.42);
    o2.connect(g2);
    g2.connect(g);

    g.connect(ambGain);
    if (delayIn) g.connect(delayIn);
    o1.start(now);
    o2.start(now);
    o1.stop(now + dur + 0.05);
    o2.stop(now + dur * 0.5 + 0.05);
  }

  function playPizzNote(freq, dur, vol) {
    if (!ctx || !ambGain) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(freq, now);
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(freq * 3.2, now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.1), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(lp);
    lp.connect(g);
    g.connect(ambGain);
    o.start(now);
    o.stop(now + dur + 0.03);
  }

  function scheduleNextBell() {
    clearTimeout(ambTimer);
    if (!enabled || !cityVisible || !unlocked) return;
    if (winterMode) {
      const step = SUGAR_PLUM_SEQ[winterSeqStep % SUGAR_PLUM_SEQ.length];
      winterSeqStep = (winterSeqStep + 1) % SUGAR_PLUM_SEQ.length;
      if (step[0]) playCrystalBell(midiHz(step[0]), 1.65, 0.23, true);
      if (step[1]) playPizzNote(midiHz(step[1]), 0.36, 0.14);
      ambTimer = setTimeout(scheduleNextBell, step[2]);
      return;
    }
    const idx = Math.floor(Math.random() * NIGHT_NOTES.length);
    playCrystalBell(NIGHT_NOTES[idx], 2.8, 0.18, false);
    ambTimer = setTimeout(scheduleNextBell, 2100 + Math.random() * 2100);
  }

  function tone(freq, startOff, dur, vol, type, dest) {
    if (!ctx) return;
    const t0 = ctx.currentTime + startOff;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest || fxGain);
    o.start(t0);
    o.stop(t0 + dur + 0.04);
  }

  function playBuildingFx(id, kind) {
    if (!enabled || !sfxEnabled || !cityVisible || !unlocked || !ensureCtx()) return;
    if (id === "baron_monument" && kind !== "click") return;
    const nowMs = performance.now();
    if (kind !== "click" && nowMs - lastHoverFxAt < 260) return;
    if (kind !== "click") lastHoverFxAt = nowMs;
    const k = kind === "click" ? 1.25 : 0.78;

    if (id === "club_tower") {
      // Тёплый неоновый аккорд Башни-Булавы
      [523.25, 659.25, 783.99, 987.77].forEach((f, i) => tone(f, i * 0.04, 0.55, 0.16 * k, "triangle"));
    } else if (id === "news_tower") {
      // Ретро-позывной телебашни NEWS
      tone(783.99, 0, 0.14, 0.22 * k, "sine");
      tone(1046.5, 0.10, 0.24, 0.22 * k, "sine");
    } else if (id === "store_tower") {
      // Хрустальный перезвон контактных шаров
      tone(1318.5, 0, 0.42, 0.18 * k, "sine");
      tone(1975.5, 0.05, 0.36, 0.14 * k, "sine");
      tone(2637.0, 0.09, 0.26, 0.08 * k, "sine");
    } else if (id === "dna_lab") {
      // Мягкое био-арпеджио ДНК
      [440.0, 554.37, 659.25, 880.0].forEach((f, i) => tone(f, i * 0.055, 0.24, 0.17 * k, "sine"));
    } else if (id === "school_tower") {
      // Нежные праздничные бубенцы / колокольчик Школы
      [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => tone(f, i * 0.05, 0.42, 0.15 * k, "sine"));
    } else if (kind === "click") {
      tone(659.25, 0, 0.20, 0.20, "triangle");
    }
  }

  function loadWinterBuffer() {
    if (winterBuf || winterLoading || winterUnavailable || !ctx) return Promise.resolve(winterBuf);
    winterLoading = true;
    return fetch("/api/hub/city/winter-audio?v=240")
      .then((r) => {
        if (!r.ok) {
          winterUnavailable = true;
          return null;
        }
        return r.arrayBuffer();
      })
      .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        winterBuf = decoded || null;
        if (!winterBuf) winterUnavailable = true;
        winterLoading = false;
        syncAudioState();
        return winterBuf;
      })
      .catch(() => {
        winterUnavailable = true;
        winterLoading = false;
        syncAudioState();
        return null;
      });
  }

  function startWinterBgm(targetLevel) {
    clearTimeout(winterStopTimer);
    if (!ctx || !winterBgmGain || !winterBuf) return;
    if (!winterSrc) {
      const src = ctx.createBufferSource();
      src.buffer = winterBuf;
      src.loop = true;
      src.connect(winterBgmGain);
      src.start(0);
      winterSrc = src;
    }
    rampGain(winterBgmGain, targetLevel, 0.35);
  }

  function stopWinterBgm(fadeSec) {
    clearTimeout(winterStopTimer);
    if (ctx && winterBgmGain) rampGain(winterBgmGain, 0.0001, fadeSec || 0.30);
    winterStopTimer = setTimeout(() => {
      if (winterSrc) {
        try { winterSrc.stop(); } catch (_) {}
        try { winterSrc.disconnect(); } catch (_) {}
        winterSrc = null;
      }
    }, Math.round((fadeSec || 0.30) * 1000) + 40);
  }

  function loadBaronBuffer() {
    if (baronBuf || baronLoading || !ctx) return Promise.resolve(baronBuf);
    baronLoading = true;
    return fetch("/api/hub/city/baron-audio")
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        baronBuf = decoded || null;
        baronLoading = false;
        if (baronBuf && baronHover && enabled && cityVisible && unlocked && !baronSrc) {
          stopBaronSynthFallback();
          startBaronSource();
        }
        return baronBuf;
      })
      .catch(() => {
        baronLoading = false;
        return null;
      });
  }

  function startBaronSynthFallback() {
    if (baronSynthTimer || !ctx || !baronGain) return;
    const bassFreqs = [87.31, 0, 0, 87.31, 0, 0, 103.83, 0, 130.81, 0, 0, 116.54, 0, 0, 103.83, 0];
    baronStep = 0;
    baronSynthTimer = setInterval(() => {
      if (!ctx || !baronHover || !enabled || !cityVisible) return;
      const st = baronStep % 16;
      const f = bassFreqs[st];
      if (f) tone(f, 0, 0.16, 0.72, "triangle", baronGain);
      if (st === 0 || st === 6 || st === 8 || st === 10) tone(62, 0, 0.12, 0.65, "sine", baronGain);
      baronStep += 1;
    }, 107.5);
  }

  function stopBaronSynthFallback() {
    if (baronSynthTimer) {
      clearInterval(baronSynthTimer);
      baronSynthTimer = null;
    }
  }

  function startBaronSource() {
    clearTimeout(baronStopTimer);
    if (!ctx || !baronGain) return;
    if (baronBuf) {
      if (!baronSrc) {
        const src = ctx.createBufferSource();
        src.buffer = baronBuf;
        src.loop = true;
        src.connect(baronGain);
        src.start(0);
        baronSrc = src;
      }
    } else {
      startBaronSynthFallback();
      loadBaronBuffer();
    }
    rampGain(baronGain, BARON_LEVEL * musicVolume, 0.22);
  }

  function stopBaronSource(fadeSec) {
    clearTimeout(baronStopTimer);
    if (ctx && baronGain) rampGain(baronGain, 0.0001, fadeSec || 0.30);
    baronStopTimer = setTimeout(() => {
      if (baronSrc) {
        try { baronSrc.stop(); } catch (_) {}
        try { baronSrc.disconnect(); } catch (_) {}
        baronSrc = null;
      }
      stopBaronSynthFallback();
    }, Math.round((fadeSec || 0.30) * 1000) + 40);
  }

  function syncAudioState() {
    const shouldPlay = enabled && cityVisible && unlocked;
    if (!shouldPlay) {
      clearTimeout(ambTimer);
      ambTimer = null;
      if (ctx && ambGain) rampGain(ambGain, 0.0001, 0.28);
      stopWinterBgm(0.28);
      stopBaronSource(0.26);
      notify();
      return;
    }
    ensureCtx();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (winterMode && !winterBuf && !winterUnavailable) {
      loadWinterBuffer();
    }
    const useWinterMp3 = Boolean(winterMode && winterBuf);
    const targetMp3 = (baronHover ? AMBIENT_DUCKED : WINTER_MP3_LEVEL) * musicVolume;
    const targetAmb = (baronHover ? AMBIENT_DUCKED : AMBIENT_LEVEL) * musicVolume;
    if (ctx && fxGain) {
      rampGain(fxGain, sfxEnabled ? FX_BASE_GAIN * sfxVolume : 0.0001, 0.06);
    }
    if (baronHover) {
      startBaronSource();
    } else {
      stopBaronSource(0.30);
    }
    if (useWinterMp3) {
      clearTimeout(ambTimer);
      ambTimer = null;
      rampGain(ambGain, 0.0001, 0.25);
      startWinterBgm(targetMp3);
    } else {
      stopWinterBgm(0.30);
      rampGain(ambGain, targetAmb, baronHover ? 0.25 : 0.45);
      if (!ambTimer) scheduleNextBell();
    }
    notify();
  }

  function unlockFromGesture() {
    const c = ensureCtx();
    if (!c) return;
    if (c.state === "suspended") {
      c.resume().then(() => {
        unlocked = true;
        loadBaronBuffer();
        if (winterMode) loadWinterBuffer();
        syncAudioState();
      }).catch(() => {});
    } else {
      unlocked = true;
      loadBaronBuffer();
      if (winterMode) loadWinterBuffer();
      syncAudioState();
    }
  }

  ["pointerdown", "keydown", "click"].forEach((ev) => {
    window.addEventListener(ev, () => { if (!unlocked) unlockFromGesture(); }, { passive: true });
  });

  window.JuggleCityAudio = {
    isEnabled: () => enabled,
    isUnlocked: () => unlocked,
    setEnabled(flag) {
      enabled = Boolean(flag);
      localStorage.setItem(LS_SOUND, enabled ? "1" : "0");
      if (enabled && !unlocked) unlockFromGesture();
      else syncAudioState();
    },
    toggle() {
      this.setEnabled(!enabled);
      return enabled;
    },
    setWinterMode(flag) {
      const next = Boolean(flag);
      if (next === winterMode) return;
      winterMode = next;
      if (winterMode) winterSeqStep = 0;
      syncAudioState();
    },
    getMusicVolume: () => musicVolume,
    setMusicVolume(v) {
      const num = Number(v);
      if (!Number.isFinite(num)) return musicVolume;
      musicVolume = Math.max(0, Math.min(1, num));
      localStorage.setItem(LS_MUSIC_VOL, String(musicVolume));
      syncAudioState();
      return musicVolume;
    },
    getSfxVolume: () => sfxVolume,
    setSfxVolume(v) {
      const num = Number(v);
      if (!Number.isFinite(num)) return sfxVolume;
      sfxVolume = Math.max(0, Math.min(1, num));
      localStorage.setItem(LS_SFX_VOL, String(sfxVolume));
      if (ctx && fxGain) rampGain(fxGain, sfxEnabled ? FX_BASE_GAIN * sfxVolume : 0.0001, 0.05);
      notify();
      return sfxVolume;
    },
    isSfxEnabled: () => sfxEnabled,
    setSfxEnabled(flag) {
      sfxEnabled = Boolean(flag);
      localStorage.setItem(LS_SFX_ON, sfxEnabled ? "1" : "0");
      if (ctx && fxGain) rampGain(fxGain, sfxEnabled ? FX_BASE_GAIN * sfxVolume : 0.0001, 0.05);
      notify();
      return sfxEnabled;
    },
    setCityVisible(flag) {
      cityVisible = Boolean(flag);
      if (!cityVisible) baronHover = false;
      syncAudioState();
    },
    setBaronHover(flag) {
      const next = Boolean(flag);
      if (next === baronHover) return;
      baronHover = next;
      syncAudioState();
    },
    playBuildingFx,
    onChange(fn) {
      stateListeners.push(fn);
      fn({ enabled, unlocked, cityVisible, baronHover, musicVolume, sfxVolume, sfxEnabled });
    },
  };
})();
