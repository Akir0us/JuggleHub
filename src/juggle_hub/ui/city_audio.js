/* Звуковой движок «Джагл-Сити» v2.5.0: 5-трековое радио, быстрый свитч, Abbey Road эхо и бит-анализатор */
(function () {
  const LS_SOUND = "juggle_city_sound";
  const LS_MUSIC_VOL = "juggle_city_music_gain";
  const LS_SFX_VOL = "juggle_city_sfx_gain";
  const LS_SFX_ON = "juggle_sfx_on";
  const LS_BGM_MODE = "juggle_bgm_mode";
  const LS_BGM_LAST_IDX = "juggle_bgm_last_idx";
  const PLAYLIST = ["cyberpunk", "nutcracker_1", "nutcracker_2", "harry_potter", "cyber_chill"];
  const DEFAULT_CATALOG = [
    { id: "cyberpunk", title: "Киберпанк · Щелкунчик", available: true },
    { id: "nutcracker_1", title: "Щелкунчик 1 · Фея Драже", available: true },
    { id: "nutcracker_2", title: "Щелкунчик 2 · Вальс снежинок", available: true },
    { id: "harry_potter", title: "Гарри Поттер · Зимняя тема", available: true },
    { id: "cyber_chill", title: "Щелкунчик · Cyber Chill", available: true },
  ];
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
  let fogDryGain = null;
  let fogWetGain = null;
  let fogWetHp = null;
  let fogWetLp = null;
  let fogConvolver = null;
  let bgmFogFilter = null;
  let fxFogSend = null;
  let beatAnalyser = null;
  let beatBins = null;
  let beatAvgEnergy = 0.16;
  let beatFlip = 1;
  let beatLastFlipAt = 0;
  let beatLastFrameAt = 0;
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
  let fogHover = false;
  let ambTimer = null;
  let lastHoverFxAt = 0;
  let catalog = DEFAULT_CATALOG.map((t) => ({ ...t }));
  let catalogLoaded = false;
  let bgmMode = readInitialMode();
  let currentIdx = pickBootTrackIndex(bgmMode);
  let trackBuffers = new Map();
  let trackLoads = new Map();
  let unavailableTracks = new Set();
  let winterSrc = null;
  let winterSrcTrackId = null;
  let winterStopTimer = null;
  let winterFadeEndAt = 0;
  let winterFadeTarget = 0;
  let hasPlayedOnce = false;
  let manualSwitch = false;
  let unlocking = false;
  let baronBuf = null;
  let baronLoading = false;
  let baronSrc = null;
  let baronStopTimer = null;
  let baronSynthTimer = null;
  let baronStep = 0;
  let stateListeners = [];

  function readInitialMode() {
    const raw = localStorage.getItem(LS_BGM_MODE);
    if (!raw || raw === "auto") return "auto";
    return PLAYLIST.includes(raw) ? raw : "auto";
  }

  function pickBootTrackIndex(mode) {
    if (mode !== "auto") {
      const idx = PLAYLIST.indexOf(mode);
      return idx >= 0 ? idx : 0;
    }
    const last = localStorage.getItem(LS_BGM_LAST_IDX);
    let idx = 0;
    if (last !== null && last !== "") {
      const n = Number(last);
      if (Number.isFinite(n) && n >= 0) idx = (Math.floor(n) + 1) % PLAYLIST.length;
    }
    localStorage.setItem(LS_BGM_LAST_IDX, String(idx));
    return idx;
  }

  function getCurrentTrack() {
    const id = PLAYLIST[currentIdx] || PLAYLIST[0];
    const entry = catalog.find((t) => t.id === id) || DEFAULT_CATALOG[0];
    return {
      id,
      title: entry.title,
      index: currentIdx,
      total: PLAYLIST.length,
      mode: bgmMode,
      available: !unavailableTracks.has(id) && entry.available !== false,
    };
  }

  function snapshot() {
    return {
      enabled,
      unlocked,
      cityVisible,
      baronHover,
      fogHover,
      musicVolume,
      sfxVolume,
      sfxEnabled,
      bgmMode,
      currentTrack: getCurrentTrack(),
      catalog: catalog.map((t) => ({ ...t })),
    };
  }

  function notify() {
    const snap = snapshot();
    stateListeners.forEach((fn) => { try { fn(snap); } catch (_) {} });
  }

  function createFogImpulse(c) {
    const dur = 1.9;
    const sr = c.sampleRate;
    const len = Math.max(1, Math.floor(sr * dur));
    const buf = c.createBuffer(2, len, sr);
    const echoes = [
      [0.042, 0.32, 0.18],
      [0.089, 0.19, 0.29],
      [0.146, 0.24, 0.15],
      [0.214, 0.14, 0.22],
      [0.295, 0.16, 0.12],
    ];
    const hpAlpha = Math.exp((-2 * Math.PI * 380) / sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      let prevIn = 0;
      let hp = 0;
      const damp = ch === 0 ? 0.18 : 0.16;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 2.15) * (1 - Math.exp(-t * 28));
        const white = (Math.random() * 2 - 1) * env;
        lp += (white - lp) * damp;
        hp = hpAlpha * (hp + lp - prevIn);
        prevIn = lp;
        data[i] = hp * 0.55;
      }
      echoes.forEach(([et, ampL, ampR]) => {
        const idx = Math.floor((et + ch * 0.009) * sr);
        const amp = ch === 0 ? ampL : ampR;
        for (let k = -18; k <= 36; k++) {
          const p = idx + k;
          if (p >= 0 && p < len) data[p] += Math.exp(-(k * k) / 96) * amp * 0.24;
        }
      });
    }
    return buf;
  }

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = 1.0;
    masterGain.connect(ctx.destination);

    bgmFogFilter = ctx.createBiquadFilter();
    bgmFogFilter.type = "lowpass";
    bgmFogFilter.frequency.value = 19500;
    bgmFogFilter.Q.value = 0.7;

    fogDryGain = ctx.createGain();
    fogDryGain.gain.value = 1.0;
    bgmFogFilter.connect(fogDryGain);
    fogDryGain.connect(masterGain);

    fogConvolver = ctx.createConvolver();
    fogConvolver.buffer = createFogImpulse(ctx);
    fogWetHp = ctx.createBiquadFilter();
    fogWetHp.type = "highpass";
    fogWetHp.frequency.value = 380;
    fogWetHp.Q.value = 0.707;
    fogWetLp = ctx.createBiquadFilter();
    fogWetLp.type = "lowpass";
    fogWetLp.frequency.value = 3800;
    fogWetLp.Q.value = 0.6;
    fogWetGain = ctx.createGain();
    fogWetGain.gain.value = 0.02;
    fogConvolver.connect(fogWetHp);
    fogWetHp.connect(fogWetLp);
    fogWetLp.connect(fogWetGain);
    fogWetGain.connect(masterGain);

    ambGain = ctx.createGain();
    ambGain.gain.value = 0.0001;
    ambGain.connect(bgmFogFilter);
    ambGain.connect(fogConvolver);

    winterBgmGain = ctx.createGain();
    winterBgmGain.gain.value = 0.0001;
    winterBgmGain.connect(bgmFogFilter);
    winterBgmGain.connect(fogConvolver);

    fxGain = ctx.createGain();
    fxGain.gain.value = sfxEnabled ? Math.max(0.0001, FX_BASE_GAIN * sfxVolume) : 0.0001;
    fxGain.connect(masterGain);
    fxFogSend = ctx.createGain();
    fxFogSend.gain.value = 0.55;
    fxGain.connect(fxFogSend);
    fxFogSend.connect(fogConvolver);

    baronGain = ctx.createGain();
    baronGain.gain.value = 0.0001;
    baronGain.connect(masterGain);

    beatAnalyser = ctx.createAnalyser();
    beatAnalyser.fftSize = 1024;
    beatAnalyser.smoothingTimeConstant = 0.45;
    beatBins = new Uint8Array(beatAnalyser.frequencyBinCount);
    winterBgmGain.connect(beatAnalyser);
    baronGain.connect(beatAnalyser);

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

  function rampParam(param, target, sec) {
    if (!ctx || !param) return;
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(20, param.value), now);
    param.exponentialRampToValueAtTime(Math.max(20, target), now + Math.max(0.03, sec));
  }

  function syncFogEffect() {
    if (!ctx || !bgmFogFilter || !fogDryGain || !fogWetGain) return;
    const activeFog = fogHover && !baronHover && enabled && cityVisible;
    if (activeFog) {
      rampParam(bgmFogFilter.frequency, 3800, 0.35);
      rampGain(fogDryGain, 0.82, 0.35);
      rampGain(fogWetGain, 0.24, 0.35);
    } else {
      rampParam(bgmFogFilter.frequency, 19500, 0.45);
      rampGain(fogDryGain, 1.0, 0.45);
      rampGain(fogWetGain, 0.02, 0.45);
    }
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

  function fetchCatalog() {
    if (catalogLoaded || typeof fetch !== "function") return;
    catalogLoaded = true;
    fetch("/api/hub/city/tracks")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.tracks) || !data.tracks.length) return;
        const next = [];
        PLAYLIST.forEach((id) => {
          const found = data.tracks.find((t) => t && t.id === id);
          const def = DEFAULT_CATALOG.find((t) => t.id === id);
          const avail = found ? Boolean(found.available) : true;
          if (!avail) unavailableTracks.add(id);
          next.push({ id, title: (found && found.title) || (def && def.title) || id, available: avail });
        });
        catalog = next;
        notify();
      })
      .catch(() => {});
  }

  function loadTrackBuffer(trackId) {
    if (!ctx || !trackId) return Promise.resolve(null);
    if (trackBuffers.has(trackId)) return Promise.resolve(trackBuffers.get(trackId));
    if (unavailableTracks.has(trackId)) return Promise.resolve(null);
    if (trackLoads.has(trackId)) return trackLoads.get(trackId);
    const p = fetch(`/api/hub/city/track?id=${encodeURIComponent(trackId)}&v=250`)
      .then((r) => {
        if (r.ok) return r.arrayBuffer();
        if (trackId === "cyberpunk") {
          return fetch("/api/hub/city/winter-audio?v=250").then((r2) => (r2.ok ? r2.arrayBuffer() : null));
        }
        return null;
      })
      .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        trackLoads.delete(trackId);
        if (decoded) {
          trackBuffers.set(trackId, decoded);
        } else {
          unavailableTracks.add(trackId);
          if (bgmMode === "auto" && PLAYLIST[currentIdx] === trackId && unavailableTracks.size < PLAYLIST.length) {
            const step = [1, 2, 3, 4].find((off) => !unavailableTracks.has(PLAYLIST[(currentIdx + off) % PLAYLIST.length]));
            if (step !== undefined) {
              currentIdx = (currentIdx + step) % PLAYLIST.length;
              localStorage.setItem(LS_BGM_LAST_IDX, String(currentIdx));
            }
          }
        }
        syncAudioState();
        return decoded || null;
      })
      .catch(() => {
        trackLoads.delete(trackId);
        unavailableTracks.add(trackId);
        syncAudioState();
        return null;
      });
    trackLoads.set(trackId, p);
    return p;
  }

  function applySoftFadeIn(targetLevel) {
    if (!ctx || !winterBgmGain) return;
    const g = winterBgmGain.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    winterFadeTarget = targetLevel;
    if (targetLevel <= 0.0003) {
      g.setValueAtTime(0.0001, now);
      winterFadeEndAt = now;
      return;
    }
    g.setValueAtTime(0.0003, now);
    g.linearRampToValueAtTime(Math.max(0.0005, targetLevel * 0.16), now + 0.9);
    g.linearRampToValueAtTime(targetLevel, now + 3.2);
    winterFadeEndAt = now + 3.2;
  }

  function applyQuickFadeIn(targetLevel) {
    if (!ctx || !winterBgmGain) return;
    const g = winterBgmGain.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    winterFadeTarget = targetLevel;
    if (targetLevel <= 0.0003) {
      g.setValueAtTime(0.0001, now);
      winterFadeEndAt = now;
      return;
    }
    g.setValueAtTime(Math.max(0.0003, targetLevel * 0.45), now);
    g.linearRampToValueAtTime(targetLevel, now + 0.35);
    winterFadeEndAt = now + 0.35;
  }

  function applyRemainingFade(targetLevel) {
    if (!ctx || !winterBgmGain) return;
    const g = winterBgmGain.gain;
    const now = ctx.currentTime;
    const rem = Math.max(0.15, winterFadeEndAt - now);
    const curVal = Math.max(0.0003, g.value);
    g.cancelScheduledValues(now);
    g.setValueAtTime(curVal, now);
    winterFadeTarget = targetLevel;
    if (targetLevel <= 0.0003) {
      g.linearRampToValueAtTime(0.0001, now + 0.15);
      winterFadeEndAt = now;
      return;
    }
    g.linearRampToValueAtTime(targetLevel, now + rem);
  }

  function stopTrackImmediate() {
    clearTimeout(winterStopTimer);
    winterStopTimer = null;
    winterFadeEndAt = 0;
    if (winterSrc) {
      const old = winterSrc;
      winterSrc = null;
      winterSrcTrackId = null;
      old.onended = null;
      try { old.stop(); } catch (_) {}
      try { old.disconnect(); } catch (_) {}
    }
  }

  function startTrackBgm(trackId, targetLevel) {
    const wasStopping = Boolean(winterStopTimer);
    clearTimeout(winterStopTimer);
    winterStopTimer = null;
    const buf = trackBuffers.get(trackId);
    if (!ctx || !winterBgmGain || !buf) return;
    const shouldLoop = bgmMode !== "auto";
    if (winterSrc && winterSrcTrackId !== trackId) stopTrackImmediate();
    if (!winterSrc) {
      const isManual = manualSwitch;
      const isFirstBoot = !hasPlayedOnce && !isManual;
      const offset = isManual ? Math.min(1.8, Math.max(0, (buf.duration || 0) - 1)) : 0;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = shouldLoop;
      src.onended = () => {
        if (winterSrc !== src) return;
        winterSrc = null;
        winterSrcTrackId = null;
        if (bgmMode === "auto" && enabled && cityVisible && unlocked) advanceTrack(1, false);
      };
      src.connect(winterBgmGain);
      src.start(0, offset);
      winterSrc = src;
      winterSrcTrackId = trackId;
      hasPlayedOnce = true;
      manualSwitch = false;
      if (isFirstBoot) applySoftFadeIn(targetLevel);
      else applyQuickFadeIn(targetLevel);
      return;
    }
    winterSrc.loop = shouldLoop;
    if (wasStopping) {
      manualSwitch = false;
      applyQuickFadeIn(targetLevel);
      return;
    }
    if (ctx.currentTime < winterFadeEndAt) {
      if (Math.abs(targetLevel - winterFadeTarget) > 0.002) applyRemainingFade(targetLevel);
      return;
    }
    rampGain(winterBgmGain, targetLevel, 0.35);
  }

  function stopWinterBgm(fadeSec) {
    clearTimeout(winterStopTimer);
    winterFadeEndAt = 0;
    if (ctx && winterBgmGain) rampGain(winterBgmGain, 0.0001, fadeSec || 0.30);
    winterStopTimer = setTimeout(() => { stopTrackImmediate(); }, Math.round((fadeSec || 0.30) * 1000) + 40);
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

  function advanceTrack(delta, isManual) {
    const manual = isManual !== false;
    if (manual) {
      if (!enabled) {
        enabled = true;
        localStorage.setItem(LS_SOUND, "1");
      }
      manualSwitch = true;
    }
    const step = Number.isFinite(delta) ? delta : 1;
    currentIdx = ((currentIdx + step) % PLAYLIST.length + PLAYLIST.length) % PLAYLIST.length;
    for (let n = 1; n < PLAYLIST.length && unavailableTracks.has(PLAYLIST[currentIdx]); n++) {
      currentIdx = (currentIdx + Math.sign(step || 1) + PLAYLIST.length) % PLAYLIST.length;
    }
    const nextId = PLAYLIST[currentIdx];
    if (bgmMode === "auto") {
      localStorage.setItem(LS_BGM_LAST_IDX, String(currentIdx));
    } else {
      bgmMode = nextId;
      localStorage.setItem(LS_BGM_MODE, bgmMode);
    }
    stopTrackImmediate();
    if (!unlocked) {
      syncAudioState();
      if (manual) unlockFromGesture();
      return getCurrentTrack();
    }
    if (enabled && cityVisible) loadTrackBuffer(nextId);
    syncAudioState();
    return getCurrentTrack();
  }

  function setMode(modeOrId) {
    const val = String(modeOrId || "auto").trim();
    if (!enabled) {
      enabled = true;
      localStorage.setItem(LS_SOUND, "1");
    }
    manualSwitch = true;
    if (val === "auto") {
      bgmMode = "auto";
      localStorage.setItem(LS_BGM_MODE, "auto");
      localStorage.setItem(LS_BGM_LAST_IDX, String(currentIdx));
      if (winterSrc) winterSrc.loop = false;
      if (!unlocked) {
        syncAudioState();
        unlockFromGesture();
        return bgmMode;
      }
      if (enabled && cityVisible) loadTrackBuffer(PLAYLIST[currentIdx] || PLAYLIST[0]);
      syncAudioState();
      return bgmMode;
    }
    const idx = PLAYLIST.indexOf(val);
    if (idx < 0) return bgmMode;
    bgmMode = val;
    localStorage.setItem(LS_BGM_MODE, bgmMode);
    if (currentIdx !== idx || !winterSrc || winterSrcTrackId !== val) {
      currentIdx = idx;
      stopTrackImmediate();
    } else if (winterSrc) {
      winterSrc.loop = true;
    }
    if (!unlocked) {
      syncAudioState();
      unlockFromGesture();
      return bgmMode;
    }
    if (enabled && cityVisible) loadTrackBuffer(val);
    syncAudioState();
    return bgmMode;
  }

  function syncAudioState() {
    const shouldPlay = enabled && cityVisible && unlocked;
    if (!shouldPlay) {
      clearTimeout(ambTimer);
      ambTimer = null;
      if (ctx && ambGain) rampGain(ambGain, 0.0001, 0.28);
      stopWinterBgm(0.28);
      stopBaronSource(0.26);
      syncFogEffect();
      notify();
      return;
    }
    ensureCtx();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    const trackId = PLAYLIST[currentIdx] || PLAYLIST[0];
    if (!trackBuffers.has(trackId) && !unavailableTracks.has(trackId)) loadTrackBuffer(trackId);
    const useTrackMp3 = Boolean(trackBuffers.has(trackId));
    const targetMp3 = (baronHover ? AMBIENT_DUCKED : WINTER_MP3_LEVEL) * musicVolume;
    const targetAmb = (baronHover ? AMBIENT_DUCKED : AMBIENT_LEVEL) * musicVolume;
    if (ctx && fxGain) rampGain(fxGain, sfxEnabled ? FX_BASE_GAIN * sfxVolume : 0.0001, 0.06);
    syncFogEffect();
    if (baronHover) startBaronSource();
    else stopBaronSource(0.30);
    if (useTrackMp3) {
      clearTimeout(ambTimer);
      ambTimer = null;
      rampGain(ambGain, 0.0001, 0.25);
      startTrackBgm(trackId, targetMp3);
    } else {
      stopWinterBgm(0.30);
      if (unavailableTracks.has(trackId) || unavailableTracks.size >= PLAYLIST.length) {
        rampGain(ambGain, targetAmb, baronHover ? 0.25 : 0.45);
        if (!ambTimer) scheduleNextBell();
      } else {
        rampGain(ambGain, 0.0001, 0.20);
      }
    }
    notify();
  }

  function getBeatEnergy() {
    const nowMs = performance.now();
    if (!unlocked || !enabled || !ctx || !beatAnalyser || !beatBins || ctx.state !== "running" || musicVolume <= 0.005 || (!winterSrc && !baronSrc && !baronSynthTimer)) {
      return { pulse: 0, beatFlip };
    }
    beatAnalyser.getByteFrequencyData(beatBins);
    let sum = 0;
    const lo = Math.ceil(85 * beatAnalyser.fftSize / ctx.sampleRate);
    const hi = Math.floor(500 * beatAnalyser.fftSize / ctx.sampleRate);
    for (let i = lo; i <= hi; i++) sum += beatBins[i];
    const e = Math.max(0, Math.min(1, sum / ((hi - lo + 1) * 255)));
    const dt = beatLastFrameAt ? Math.min(0.1, Math.max(0.004, (nowMs - beatLastFrameAt) * 0.001)) : 0.016;
    beatLastFrameAt = nowMs;
    const rise = e - beatAvgEnergy;
    beatAvgEnergy += rise * (1 - Math.exp(-dt * 9));
    if (rise > 0.06 && e > 0.12 && nowMs - beatLastFlipAt > 155) {
      beatFlip = -beatFlip;
      beatLastFlipAt = nowMs;
    }
    const pulse = beatLastFlipAt ? Math.exp(-(nowMs - beatLastFlipAt) / 110) : 0;
    return { pulse, beatFlip };
  }

  function unlockFromGesture() {
    if (unlocked) return;
    const c = ensureCtx();
    if (!c) return;
    const finishUnlock = () => {
      unlocking = false;
      unlocked = true;
      fetchCatalog();
      loadBaronBuffer();
      loadTrackBuffer(PLAYLIST[currentIdx] || PLAYLIST[0]);
      syncAudioState();
    };
    if (c.state === "suspended") {
      if (unlocking) return;
      unlocking = true;
      c.resume().then(finishUnlock).catch(() => { unlocking = false; });
    } else {
      finishUnlock();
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
      if (!cityVisible) {
        baronHover = false;
        fogHover = false;
      }
      syncAudioState();
    },
    setBaronHover(flag) {
      const next = Boolean(flag);
      if (next === baronHover) return;
      baronHover = next;
      syncAudioState();
    },
    setBuildingFogHover(flag) {
      const next = Boolean(flag);
      if (next === fogHover) return;
      fogHover = next;
      syncFogEffect();
    },
    getMode: () => bgmMode,
    setMode,
    getCurrentTrack,
    nextTrack: () => advanceTrack(1, true),
    getCatalog: () => catalog.map((t) => ({ ...t })),
    getBeatEnergy,
    playBuildingFx,
    onChange(fn) {
      stateListeners.push(fn);
      fn(snapshot());
    },
  };

  fetchCatalog();
})();
