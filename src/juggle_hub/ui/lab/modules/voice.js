/* Модуль озвучки тренера (L1..L9 + 3-фазный протокол + общие подсказки).
 * Политика: ТОЛЬКО предгенерённые WAV Джарвиса (XTTS v2), без браузерного speechSynthesis.
 * Если индивидуальный step_lX.wav ещё не досинтезирован, используется семантический Jarvis fallback. */

export const DEFAULT_VOICE_MAP = {
  step_l1: { file: "step_l1.wav", synthesized: false, fallback: "focus.wav" },
  step_l2: { file: "step_l2.wav", synthesized: false, fallback: "elbow.wav" },
  step_l3: { file: "step_l3.wav", synthesized: false, fallback: "rhythm.wav" },
  step_l4: { file: "step_l4.wav", synthesized: false, fallback: "sym.wav" },
  step_l5: { file: "step_l5.wav", synthesized: false, fallback: "breath.wav" },
  step_l6: { file: "step_l6.wav", synthesized: false, fallback: "level1.wav" },
  step_l7: { file: "step_l7.wav", synthesized: false, fallback: "level2.wav" },
  step_l8: { file: "step_l8.wav", synthesized: false, fallback: "level2.wav" },
  step_l9: { file: "step_l9.wav", synthesized: false, fallback: "level3.wav" },
  phase_rest_pre: { file: "phase_rest_pre.wav", synthesized: false, fallback: "breath.wav" },
  phase_active: { file: "phase_active.wav", synthesized: false, fallback: "test_start.wav" },
  phase_recovery_post: { file: "phase_recovery_post.wav", synthesized: false, fallback: "session_done.wav" },
  test_start: { file: "test_start.wav", synthesized: true },
  stage2: { file: "stage2.wav", synthesized: true },
  stage3: { file: "stage3.wav", synthesized: true },
  test_done: { file: "test_done.wav", synthesized: true },
  level1: { file: "level1.wav", synthesized: true },
  level2: { file: "level2.wav", synthesized: true },
  level3: { file: "level3.wav", synthesized: true },
  drop: { file: "drop.wav", synthesized: true },
  catch: { file: "catch.wav", synthesized: true },
  rhythm: { file: "rhythm.wav", synthesized: true },
  sym: { file: "sym.wav", synthesized: true },
  elbow: { file: "elbow.wav", synthesized: true },
  focus: { file: "focus.wav", synthesized: true },
  praise: { file: "praise.wav", synthesized: true },
  breath: { file: "breath.wav", synthesized: true },
  mastered: { file: "mastered.wav", synthesized: true },
  session_done: { file: "session_done.wav", synthesized: true },
};

export function resolveVoiceFile(key, entries = DEFAULT_VOICE_MAP) {
  if (!key || typeof key !== "string") return null;
  const entry = entries[key];
  if (!entry) return null;
  if (entry.synthesized && entry.file) return `voice/${entry.file}`;
  if (entry.fallback) return `voice/${entry.fallback}`;
  return entry.file ? `voice/${entry.file}` : null;
}

export function createVoiceCoach(opts = {}) {
  const entries = { ...DEFAULT_VOICE_MAP };
  const AudioCtor = opts.AudioCtor || (typeof Audio !== "undefined" ? Audio : null);
  let activeAudio = null;

  async function loadManifest(url = "voice/voice_manifest.json") {
    if (typeof fetch !== "function") return entries;
    try {
      const resp = await fetch(url, { cache: "no-cache" });
      if (!resp.ok) return entries;
      const data = await resp.json();
      if (data && data.entries && typeof data.entries === "object") {
        Object.assign(entries, data.entries);
      }
    } catch (_) {
      /* автономный режим — используем встроенную карту */
    }
    return entries;
  }

  function stop() {
    if (activeAudio) {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      try { activeAudio.pause(); } catch (_) {}
      activeAudio = null;
    }
  }

  function playKey(key, soundEnabled = true) {
    if (!soundEnabled || !key || !AudioCtor) return null;
    const src = resolveVoiceFile(key, entries);
    if (!src) return null;
    try {
      stop();
      const a = new AudioCtor(src);
      a.volume = 0.95;
      activeAudio = a;
      const clear = () => { if (activeAudio === a) activeAudio = null; };
      a.onended = clear;
      a.onerror = clear;
      const p = a.play();
      if (p && typeof p.catch === "function") p.catch(clear);
      return src;
    } catch (_) {
      return null;
    }
  }

  return {
    entries,
    loadManifest,
    resolve: (key) => resolveVoiceFile(key, entries),
    playKey,
    stop,
  };
}
