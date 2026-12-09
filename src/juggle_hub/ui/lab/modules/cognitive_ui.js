/* Контроллер когнитивных и моторных тестов (Реакция, Струп, Go/No-Go, Теппинг, Box&Block, 9-Hole Peg). */
import { tapBins } from "./cognitive_utils.js";

const RT_TRIALS = 5;
const STROOP_N = 8;
const GNG_N = 16;
const TAP_SEC = 10;
// P1_2 (стандарт лаборатории С. А. Полевой «НейроОптима»):
const ISI_MIN_MS = 800;
const ISI_MAX_MS = 1500;
const ANTICIPATION_RT_MS = 150;

function randomIsiMs() {
  return Math.round(ISI_MIN_MS + Math.random() * (ISI_MAX_MS - ISI_MIN_MS));
}

function scheduleOnPaint(fn) {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(() => fn(performance.now()));
  }
  fn(performance.now());
  return null;
}

const STROOP_COLORS = [
  { key: "red", word: "КРАСНЫЙ", hex: "#ef4444" },
  { key: "blue", word: "СИНИЙ", hex: "#3b82f6" },
  { key: "green", word: "ЗЕЛЁНЫЙ", hex: "#10b981" },
  { key: "amber", word: "ЖЁЛТЫЙ", hex: "#f59e0b" },
];

export function createCognitiveController(deps) {
  const {
    $, $$, state, avg, clamp, fmtMs, toast,
    saveCognitive, emitLslMarker, onPhaseUpdated,
  } = deps;

  const rt = { stage: "idle", times: [], trials: [], falseStarts: 0, anticipations: 0, goAt: 0, curIsiMs: 0, timer: null, rafId: null };
  const st = { i: 0, correct: 0, times: [], trials: [], shownAt: 0, wordKey: null, ink: null, active: false };
  const gng = {
    active: false, idx: 0, seq: [], stage: "idle", shownAt: 0, curIsiMs: 0, rafId: null,
    timer: null, goRts: [], hits: 0, commErr: 0, omisErr: 0, corrRej: 0, anticipations: 0, trials: [],
  };
  const tap = { stage: "idle", startedAt: 0, timer: null, leftTs: [], rightTs: [] };

  function setPhase(ph) {
    state.phase = ph;
    $$(".phase-btn").forEach((b) => b.classList.toggle("active", b.dataset.phase === ph));
    resetReaction();
    resetStroop();
    resetGoNoGo();
    resetTapping();
    syncManualMotorUI();
    if (typeof onPhaseUpdated === "function") onPhaseUpdated(ph);
  }
  $$(".phase-btn").forEach((b) => b.addEventListener("click", () => setPhase(b.dataset.phase)));

  // ---------- Тест 1: простая зрительно-моторная реакция (5 попыток + строгий учёт фальстартов) ----------
  function setPad(cls, label, sub) {
    const pad = $("reactionPad");
    if (!pad) return;
    pad.className = "reaction-pad " + cls;
    const lbl = pad.querySelector(".reaction-label");
    const subEl = pad.querySelector(".reaction-sub");
    if (lbl) lbl.textContent = label;
    if (subEl) subEl.textContent = sub;
  }

  function resetReaction() {
    clearTimeout(rt.timer);
    if (rt.rafId != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rt.rafId);
    rt.rafId = null;
    rt.stage = "idle";
    rt.times = [];
    rt.trials = [];
    rt.falseStarts = 0;
    rt.anticipations = 0;
    setPad("state-idle", "Нажмите, чтобы начать тест", "Замер с точностью до 1 мс (ISI 800–1500 мс)");
    if ($("rtProgress")) $("rtProgress").textContent = `0 / ${RT_TRIALS} попыток`;
    if ($("rtMeanDisplay")) $("rtMeanDisplay").textContent = "—";
  }

  function armReaction() {
    rt.stage = "wait";
    rt.curIsiMs = randomIsiMs();
    setPad("state-wait", "Ждите зелёный…", "Не нажимайте раньше времени");
    rt.timer = setTimeout(() => {
      if (rt.stage !== "wait") return;
      setPad("state-go", "ЖМИТЕ!", "");
      rt.rafId = scheduleOnPaint((tsNow) => {
        rt.rafId = null;
        if (rt.stage !== "wait") return;
        rt.stage = "go";
        rt.goAt = tsNow;
      });
    }, rt.curIsiMs);
  }

  function onReactionPress() {
    if (rt.stage === "idle" || rt.stage === "result") {
      if (rt.stage === "result" && rt.times.length >= RT_TRIALS) {
        rt.times = []; rt.trials = []; rt.falseStarts = 0; rt.anticipations = 0;
      }
      armReaction();
    } else if (rt.stage === "wait") {
      clearTimeout(rt.timer);
      if (rt.rafId != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rt.rafId);
      rt.rafId = null;
      rt.falseStarts++;
      rt.stage = "result";
      setPad("state-result", "Слишком рано (фальстарт)", `Фальстартов: ${rt.falseStarts}. Нажмите для повтора попытки`);
    } else if (rt.stage === "go") {
      const t = performance.now() - rt.goAt;
      const anticipation = t < ANTICIPATION_RT_MS;
      if (anticipation) rt.anticipations++;
      rt.times.push(t);
      rt.trials.push({
        idx: rt.times.length,
        isi_ms: rt.curIsiMs,
        rt_ms: Math.round(t),
        anticipation,
        ok: !anticipation,
      });
      rt.stage = "result";
      if ($("rtProgress")) $("rtProgress").textContent = `${rt.times.length} / ${RT_TRIALS} попыток`;
      if (rt.times.length >= RT_TRIALS) {
        const cleanRts = rt.times.filter((v) => v >= ANTICIPATION_RT_MS);
        const m = avg(cleanRts.length ? cleanRts : rt.times);
        const acc = (RT_TRIALS / (RT_TRIALS + rt.falseStarts)) * 100;
        const extra = [
          rt.falseStarts ? `фальст. ${rt.falseStarts}` : "",
          rt.anticipations ? `антицип. ${rt.anticipations}` : "",
        ].filter(Boolean).join(", ");
        if ($("rtMeanDisplay")) $("rtMeanDisplay").textContent = fmtMs(m) + (extra ? ` (${extra})` : "");
        setPad("state-result", `Готово: ${fmtMs(m)}`, `Точность: ${Math.round(acc)}% • Результат сохранён`);
        saveCognitive("reaction", m, acc, {
          reaction_times_ms: rt.times.map(Math.round),
          false_starts: rt.falseStarts,
          anticipations: rt.anticipations,
          isi_range_ms: [ISI_MIN_MS, ISI_MAX_MS],
          timing_mode: "performance_now_raf",
          trials: rt.trials,
        });
      } else {
        setPad("state-result", fmtMs(t) + (anticipation ? " (антиципация <150 мс)" : ""), "Нажмите для следующей попытки");
      }
    }
  }
  if ($("reactionPad")) {
    $("reactionPad").addEventListener("pointerdown", onReactionPress);
    $("reactionPad").addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onReactionPress(); } });
  }
  if ($("btnResetRt")) $("btnResetRt").addEventListener("click", resetReaction);

  // ---------- Тест 2: Струп (8 карточек + конгруэнтность по каждой попытке) ----------
  function resetStroop() {
    Object.assign(st, { i: 0, correct: 0, times: [], trials: [], wordKey: null, ink: null, active: false });
    if ($("stroopWord")) { $("stroopWord").textContent = "Готовы?"; $("stroopWord").style.color = ""; }
    if ($("btnStartStroop")) $("btnStartStroop").classList.remove("hidden");
    if ($("stroopChoices")) $("stroopChoices").classList.add("hidden");
    if ($("stroopProgress")) $("stroopProgress").textContent = `0 / ${STROOP_N} карточек`;
    if ($("stroopAccDisplay")) $("stroopAccDisplay").textContent = "—";
    if ($("stroopRtDisplay")) $("stroopRtDisplay").textContent = "—";
  }

  function nextStroop() {
    const word = STROOP_COLORS[Math.floor(Math.random() * 4)];
    let ink = STROOP_COLORS[Math.floor(Math.random() * 4)];
    if (Math.random() < 0.75) while (ink.key === word.key) ink = STROOP_COLORS[Math.floor(Math.random() * 4)];
    st.wordKey = word.key;
    st.ink = ink.key;
    if ($("stroopWord")) {
      $("stroopWord").textContent = word.word;
      $("stroopWord").style.color = ink.hex;
    }
    st.shownAt = performance.now();
  }

  if ($("btnStartStroop")) {
    $("btnStartStroop").addEventListener("click", () => {
      resetStroop();
      st.active = true;
      $("btnStartStroop").classList.add("hidden");
      if ($("stroopChoices")) $("stroopChoices").classList.remove("hidden");
      nextStroop();
    });
  }

  $$(".stroop-btn").forEach((b) => b.addEventListener("click", () => {
    if (!st.active) return;
    const rtMs = performance.now() - st.shownAt;
    const ok = b.dataset.color === st.ink;
    st.times.push(rtMs);
    if (ok) st.correct++;
    st.trials.push({
      word: st.wordKey,
      ink: st.ink,
      chosen: b.dataset.color,
      congruent: st.wordKey === st.ink,
      ok,
      rt_ms: Math.round(rtMs),
    });
    st.i++;
    if ($("stroopProgress")) $("stroopProgress").textContent = `${st.i} / ${STROOP_N} карточек`;
    if (st.i >= STROOP_N) {
      st.active = false;
      const acc = (st.correct / STROOP_N) * 100;
      const m = avg(st.times);
      const congRts = st.trials.filter((t) => t.congruent && t.ok).map((t) => t.rt_ms);
      const incongRts = st.trials.filter((t) => !t.congruent && t.ok).map((t) => t.rt_ms);
      if ($("stroopAccDisplay")) $("stroopAccDisplay").textContent = Math.round(acc) + "%";
      if ($("stroopRtDisplay")) $("stroopRtDisplay").textContent = fmtMs(m);
      if ($("stroopWord")) { $("stroopWord").textContent = "Готово! ✔"; $("stroopWord").style.color = ""; }
      if ($("stroopChoices")) $("stroopChoices").classList.add("hidden");
      if ($("btnStartStroop")) {
        $("btnStartStroop").classList.remove("hidden");
        $("btnStartStroop").textContent = "Пройти ещё раз";
      }
      saveCognitive("stroop", m, acc, {
        mean_congruent_rt_ms: congRts.length ? Math.round(avg(congRts)) : null,
        mean_incongruent_rt_ms: incongRts.length ? Math.round(avg(incongRts)) : null,
        trials: st.trials,
      });
    } else nextStroop();
  }));
  if ($("btnResetStroop")) $("btnResetStroop").addEventListener("click", resetStroop);

  // ---------- Тест 3 (Фаза B): Go / No-Go — 16 стимулов (12 Go, 4 No-Go) ----------
  function resetGoNoGo() {
    clearTimeout(gng.timer);
    if (gng.rafId != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(gng.rafId);
    Object.assign(gng, {
      active: false, idx: 0, seq: [], stage: "idle", shownAt: 0, curIsiMs: 0, rafId: null,
      goRts: [], hits: 0, commErr: 0, omisErr: 0, corrRej: 0, anticipations: 0, trials: [],
    });
    if (!$("gngPad")) return;
    $("gngPad").className = "gng-pad state-idle";
    $("gngSymbol").textContent = "▶";
    $("gngSub").textContent = `Нажмите поле или Пробел для старта (${GNG_N} стимулов)`;
    $("gngProgress").textContent = `0 / ${GNG_N} стимулов`;
    $("gngRtDisplay").textContent = "—";
    $("gngAccDisplay").textContent = "—";
    $("gngCommDisplay").textContent = "0";
  }

  function nextGoNoGo() {
    if (!gng.active) return;
    if (gng.idx >= gng.seq.length) {
      gng.active = false;
      gng.stage = "done";
      const total = gng.seq.length;
      const acc = ((gng.hits + gng.corrRej) / total) * 100;
      const cleanGoRts = gng.goRts.filter((v) => v >= ANTICIPATION_RT_MS);
      const meanRt = cleanGoRts.length ? avg(cleanGoRts) : (gng.goRts.length ? avg(gng.goRts) : 0);
      if ($("gngPad")) $("gngPad").className = "gng-pad state-idle";
      if ($("gngSymbol")) $("gngSymbol").textContent = "✔";
      if ($("gngSub")) $("gngSub").textContent = `Готово! Go RT: ${fmtMs(meanRt)} • Точность: ${Math.round(acc)}% • Ошибок No-Go: ${gng.commErr}`;
      if ($("gngRtDisplay")) $("gngRtDisplay").textContent = fmtMs(meanRt);
      if ($("gngAccDisplay")) $("gngAccDisplay").textContent = Math.round(acc) + "%";
      if ($("gngCommDisplay")) $("gngCommDisplay").textContent = String(gng.commErr);
      saveCognitive("gonogo", meanRt, acc, {
        mean_go_rt_ms: Math.round(meanRt),
        hits: gng.hits,
        correct_rejections: gng.corrRej,
        commission_errors: gng.commErr,
        omission_errors: gng.omisErr,
        anticipations: gng.anticipations,
        isi_range_ms: [ISI_MIN_MS, ISI_MAX_MS],
        timing_mode: "performance_now_raf",
        trials: gng.trials,
      });
      return;
    }
    gng.stage = "isi";
    gng.curIsiMs = randomIsiMs();
    if ($("gngPad")) $("gngPad").className = "gng-pad state-idle";
    if ($("gngSymbol")) $("gngSymbol").textContent = "…";
    if ($("gngSub")) $("gngSub").textContent = "Приготовьтесь…";
    gng.timer = setTimeout(() => {
      if (!gng.active) return;
      const kind = gng.seq[gng.idx];
      if (kind === "go") {
        if ($("gngPad")) $("gngPad").className = "gng-pad state-go";
        if ($("gngSymbol")) $("gngSymbol").textContent = "●";
        if ($("gngSub")) $("gngSub").textContent = "ЖМИТЕ! (Go)";
      } else {
        if ($("gngPad")) $("gngPad").className = "gng-pad state-nogo";
        if ($("gngSymbol")) $("gngSymbol").textContent = "✕";
        if ($("gngSub")) $("gngSub").textContent = "СТОП! Не нажимайте (No-Go)";
      }
      gng.rafId = scheduleOnPaint((tsNow) => {
        gng.rafId = null;
        if (!gng.active) return;
        gng.stage = kind;
        gng.shownAt = tsNow;
        emitLslMarker("go_nogo_stim", { kind, idx: gng.idx, phase: state.phase, isi_ms: gng.curIsiMs });
        gng.timer = setTimeout(() => {
          if (!gng.active) return;
          if (gng.stage === "go") {
            gng.omisErr++;
            gng.trials.push({ kind: "go", ok: false, rt_ms: null, isi_ms: gng.curIsiMs, anticipation: false });
          } else if (gng.stage === "nogo") {
            gng.corrRej++;
            gng.trials.push({ kind: "nogo", ok: true, rt_ms: null, isi_ms: gng.curIsiMs, anticipation: false });
          }
          gng.idx++;
          if ($("gngProgress")) $("gngProgress").textContent = `${gng.idx} / ${GNG_N} стимулов`;
          if ($("gngCommDisplay")) $("gngCommDisplay").textContent = String(gng.commErr);
          nextGoNoGo();
        }, 1150);
      });
    }, gng.curIsiMs);
  }

  function onGoNoGoPress() {
    if (!gng.active) {
      resetGoNoGo();
      const seq = Array(12).fill("go").concat(Array(4).fill("nogo"));
      for (let i = seq.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [seq[i], seq[j]] = [seq[j], seq[i]];
      }
      gng.seq = seq;
      gng.active = true;
      nextGoNoGo();
      return;
    }
    if (gng.stage === "go") {
      clearTimeout(gng.timer);
      const t = performance.now() - gng.shownAt;
      const anticipation = t < ANTICIPATION_RT_MS;
      if (anticipation) gng.anticipations++;
      gng.hits++;
      gng.goRts.push(t);
      emitLslMarker("go_nogo_resp", { kind: "go", ok: !anticipation, anticipation, rt_ms: Math.round(t), phase: state.phase });
      gng.trials.push({ kind: "go", ok: !anticipation, anticipation, isi_ms: gng.curIsiMs, rt_ms: Math.round(t) });
      gng.idx++;
      if ($("gngProgress")) $("gngProgress").textContent = `${gng.idx} / ${GNG_N} стимулов`;
      if ($("gngRtDisplay")) $("gngRtDisplay").textContent = fmtMs(avg(gng.goRts));
      nextGoNoGo();
    } else if (gng.stage === "nogo") {
      clearTimeout(gng.timer);
      const t = performance.now() - gng.shownAt;
      const anticipation = t < ANTICIPATION_RT_MS;
      if (anticipation) gng.anticipations++;
      gng.commErr++;
      emitLslMarker("go_nogo_resp", { kind: "nogo", ok: false, anticipation, rt_ms: Math.round(t), phase: state.phase });
      gng.trials.push({ kind: "nogo", ok: false, anticipation, isi_ms: gng.curIsiMs, rt_ms: Math.round(t) });
      gng.idx++;
      if ($("gngPad")) $("gngPad").className = "gng-pad state-err";
      if ($("gngSymbol")) $("gngSymbol").textContent = "!";
      if ($("gngSub")) $("gngSub").textContent = "Импульсивное нажатие на No-Go";
      if ($("gngProgress")) $("gngProgress").textContent = `${gng.idx} / ${GNG_N} стимулов`;
      if ($("gngCommDisplay")) $("gngCommDisplay").textContent = String(gng.commErr);
      gng.stage = "isi";
      gng.timer = setTimeout(nextGoNoGo, 500);
    }
  }
  if ($("gngPad")) {
    $("gngPad").addEventListener("pointerdown", onGoNoGoPress);
    $("gngPad").addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onGoNoGoPress(); } });
  }
  if ($("btnResetGng")) $("btnResetGng").addEventListener("click", resetGoNoGo);

  // ---------- Тест 4 (Фаза B): Билатеральный теппинг-тест (10с левая F -> 10с правая J) ----------
  function resetTapping() {
    clearInterval(tap.timer);
    Object.assign(tap, { stage: "idle", startedAt: 0, leftTs: [], rightTs: [] });
    if (!$("tapPad")) return;
    $("tapPad").className = "tap-pad state-idle";
    $("tapMainLabel").textContent = `Нажмите для старта — Левая рука (${TAP_SEC} с)`;
    $("tapSubLabel").textContent = "Замер частоты (Гц) и межполушарной асимметрии L/R (клавиши F / J)";
    $("tapProgress").textContent = `Левая ${TAP_SEC}с → Правая ${TAP_SEC}с`;
    $("tapLRDisplay").textContent = "—";
    $("tapAsymDisplay").textContent = "—";
  }

  function startTapHand(hand) {
    tap.stage = hand;
    tap.startedAt = performance.now();
    if (hand === "left") tap.leftTs = []; else tap.rightTs = [];
    emitLslMarker("tapping", { action: "start_hand", hand, phase: state.phase });
    if ($("tapPad")) $("tapPad").className = "tap-pad tap-active";
    const label = hand === "left" ? "ЛЕВАЯ рука (F / клик)" : "ПРАВАЯ рука (J / клик)";
    if ($("tapMainLabel")) $("tapMainLabel").textContent = `${label}: 0 нажатий`;
    if ($("tapSubLabel")) $("tapSubLabel").textContent = `Осталось ${TAP_SEC.toFixed(1)} с`;
    clearInterval(tap.timer);
    tap.timer = setInterval(() => {
      const elapsed = (performance.now() - tap.startedAt) / 1000;
      const left = Math.max(0, TAP_SEC - elapsed);
      const arr = hand === "left" ? tap.leftTs : tap.rightTs;
      if ($("tapMainLabel")) $("tapMainLabel").textContent = `${label}: ${arr.length} нажатий`;
      if ($("tapSubLabel")) $("tapSubLabel").textContent = `Осталось ${left.toFixed(1)} с`;
      if (left <= 0) {
        clearInterval(tap.timer);
        if (hand === "left") {
          tap.stage = "ready_right";
          if ($("tapPad")) $("tapPad").className = "tap-pad state-idle";
          if ($("tapMainLabel")) $("tapMainLabel").textContent = `Левая: ${tap.leftTs.length} (${(tap.leftTs.length / TAP_SEC).toFixed(1)} Гц). Нажмите для ПРАВОЙ руки`;
          if ($("tapSubLabel")) $("tapSubLabel").textContent = "Клик или клавиша J для старта 10 секунд правой рукой";
          if ($("tapProgress")) $("tapProgress").textContent = `Левая готова (${tap.leftTs.length}) → Правая`;
        } else {
          tap.stage = "done";
          const lN = tap.leftTs.length, rN = tap.rightTs.length;
          const maxN = Math.max(lN, rN, 1);
          const asym = (Math.abs(lN - rN) / maxN) * 100;
          const symPct = clamp(100 - asym, 0, 100);
          const meanIti = (lN + rN) > 0 ? (2 * TAP_SEC * 1000) / (lN + rN) : 0;
          if ($("tapPad")) $("tapPad").className = "tap-pad state-idle";
          if ($("tapMainLabel")) $("tapMainLabel").textContent = `Готово! L: ${lN} (${(lN / TAP_SEC).toFixed(1)} Гц) • R: ${rN} (${(rN / TAP_SEC).toFixed(1)} Гц)`;
          if ($("tapSubLabel")) $("tapSubLabel").textContent = `Асимметрия: ${asym.toFixed(1)}% • Результат сохранён`;
          if ($("tapProgress")) $("tapProgress").textContent = "Обе руки измерены ✔";
          if ($("tapLRDisplay")) $("tapLRDisplay").textContent = `${lN} / ${rN}`;
          if ($("tapAsymDisplay")) $("tapAsymDisplay").textContent = `${asym.toFixed(1)}%`;
          saveCognitive("tapping", meanIti, symPct, {
            taps_left: lN,
            taps_right: rN,
            freq_left_hz: Math.round((lN / TAP_SEC) * 100) / 100,
            freq_right_hz: Math.round((rN / TAP_SEC) * 100) / 100,
            asymmetry_pct: Math.round(asym * 10) / 10,
            bins_left_2s: tapBins(tap.leftTs),
            bins_right_2s: tapBins(tap.rightTs),
          });
        }
      }
    }, 100);
  }

  function onTapInput(sourceKey) {
    if (tap.stage === "idle" || tap.stage === "done") {
      startTapHand("left");
      return;
    }
    if (tap.stage === "ready_right") {
      startTapHand("right");
      return;
    }
    if (tap.stage === "left" && (!sourceKey || sourceKey === "f")) {
      tap.leftTs.push(performance.now() - tap.startedAt);
      if ($("tapMainLabel")) $("tapMainLabel").textContent = `ЛЕВАЯ рука (F / клик): ${tap.leftTs.length} нажатий`;
    } else if (tap.stage === "right" && (!sourceKey || sourceKey === "j")) {
      tap.rightTs.push(performance.now() - tap.startedAt);
      if ($("tapMainLabel")) $("tapMainLabel").textContent = `ПРАВАЯ рука (J / клик): ${tap.rightTs.length} нажатий`;
    }
  }

  if ($("tapPad")) $("tapPad").addEventListener("pointerdown", () => onTapInput(null));
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", (e) => {
      const activeTab = document.querySelector(".nav-btn.active")?.dataset.tab;
      if (activeTab !== "cognitive" || e.repeat) return;
      const k = e.key.toLowerCase();
      if ((k === "f" || k === "а") && (tap.stage === "left" || tap.stage === "idle")) {
        e.preventDefault(); onTapInput("f");
      } else if ((k === "j" || k === "о") && (tap.stage === "right" || tap.stage === "ready_right")) {
        e.preventDefault(); onTapInput("j");
      }
    });
  }
  if ($("btnResetTap")) $("btnResetTap").addEventListener("click", resetTapping);

  // ---------- Моторные пробы (T-50, Фаза B): ручной ввод Box & Block и 9-Hole Peg ----------
  function syncManualMotorUI() {
    const pill = $("manualMotorPhasePill");
    if (pill) pill.textContent = state.phase === "post" ? "Этап: ПОСЛЕ тренировки" : "Этап: ДО тренировки";
    const curPhase = state.current ? (state.current.results[state.phase] || {}) : {};
    const bnb = curPhase.box_and_block?.raw_trials || null;
    if ($("bnbLeft")) $("bnbLeft").value = bnb && bnb.left_score != null ? String(bnb.left_score) : "";
    if ($("bnbRight")) $("bnbRight").value = bnb && bnb.right_score != null ? String(bnb.right_score) : "";
    const bnbSt = $("bnbStatus");
    if (bnbSt) {
      if (bnb && (bnb.left_score != null || bnb.right_score != null)) {
        bnbSt.textContent = `Сохранено (${state.phase === "post" ? "ПОСЛЕ" : "ДО"}): L ${bnb.left_score ?? "—"} / R ${bnb.right_score ?? "—"} куб.`;
        bnbSt.classList.add("saved");
      } else {
        bnbSt.textContent = "Не сохранено";
        bnbSt.classList.remove("saved");
      }
    }
    const nhpt = curPhase.nine_hole_peg?.raw_trials || null;
    if ($("nhptLeft")) $("nhptLeft").value = nhpt && nhpt.left_score != null ? String(nhpt.left_score) : "";
    if ($("nhptRight")) $("nhptRight").value = nhpt && nhpt.right_score != null ? String(nhpt.right_score) : "";
    const nhptSt = $("nhptStatus");
    if (nhptSt) {
      if (nhpt && (nhpt.left_score != null || nhpt.right_score != null)) {
        nhptSt.textContent = `Сохранено (${state.phase === "post" ? "ПОСЛЕ" : "ДО"}): L ${nhpt.left_score ?? "—"} / R ${nhpt.right_score ?? "—"} с`;
        nhptSt.classList.add("saved");
      } else {
        nhptSt.textContent = "Не сохранено";
        nhptSt.classList.remove("saved");
      }
    }
  }

  if ($("btnSaveBnb")) {
    $("btnSaveBnb").addEventListener("click", async () => {
      const rawL = ($("bnbLeft")?.value || "").trim();
      const rawR = ($("bnbRight")?.value || "").trim();
      const leftScore = rawL !== "" ? parseInt(rawL, 10) : null;
      const rightScore = rawR !== "" ? parseInt(rawR, 10) : null;
      if ((leftScore != null && (isNaN(leftScore) || leftScore < 0)) ||
          (rightScore != null && (isNaN(rightScore) || rightScore < 0))) {
        toast("Box & Block: введите корректное неотрицательное число кубиков.");
        return;
      }
      const vals = [leftScore, rightScore].filter((v) => v != null);
      if (!vals.length) {
        toast("Box & Block: укажите результат хотя бы для одной руки.");
        return;
      }
      const meanBlocks = avg(vals);
      const meanRtMs = meanBlocks > 0 ? Math.round(60000 / meanBlocks) : 0;
      await saveCognitive("box_and_block", meanRtMs, 100, {
        left_score: leftScore,
        right_score: rightScore,
        duration_sec: 60,
      });
      toast(`Box & Block (${state.phase === "post" ? "ПОСЛЕ" : "ДО"}): L ${leftScore ?? "—"} / R ${rightScore ?? "—"} куб. сохранено.`);
    });
  }

  if ($("btnSaveNhpt")) {
    $("btnSaveNhpt").addEventListener("click", async () => {
      const rawL = ($("nhptLeft")?.value || "").trim().replace(",", ".");
      const rawR = ($("nhptRight")?.value || "").trim().replace(",", ".");
      const leftScore = rawL !== "" ? Math.round(parseFloat(rawL) * 10) / 10 : null;
      const rightScore = rawR !== "" ? Math.round(parseFloat(rawR) * 10) / 10 : null;
      if ((leftScore != null && (isNaN(leftScore) || leftScore <= 0)) ||
          (rightScore != null && (isNaN(rightScore) || rightScore <= 0))) {
        toast("9-Hole Peg: введите положительное время в секундах.");
        return;
      }
      const vals = [leftScore, rightScore].filter((v) => v != null);
      if (!vals.length) {
        toast("9-Hole Peg: укажите время хотя бы для одной руки.");
        return;
      }
      const meanSec = avg(vals);
      const meanRtMs = Math.round(meanSec * 1000);
      await saveCognitive("nine_hole_peg", meanRtMs, 100, {
        left_score: leftScore,
        right_score: rightScore,
      });
      toast(`9-Hole Peg (${state.phase === "post" ? "ПОСЛЕ" : "ДО"}): L ${leftScore ?? "—"} / R ${rightScore ?? "—"} с сохранено.`);
    });
  }

  function renderDelta() {
    const r = state.current ? state.current.results : { pre: {}, post: {} };
    const pre = r.pre.reaction, post = r.post.reaction;
    if ($("deltaRtPre")) $("deltaRtPre").textContent = pre ? fmtMs(pre.mean_rt_ms) : "—";
    if ($("deltaRtPost")) $("deltaRtPost").textContent = post ? fmtMs(post.mean_rt_ms) : "—";
    if ($("deltaRtDiff")) {
      if (pre && post) {
        const d = pre.mean_rt_ms - post.mean_rt_ms;
        const pct = (d / pre.mean_rt_ms) * 100;
        $("deltaRtDiff").textContent = `${d >= 0 ? "быстрее на " : "медленнее на "}${Math.abs(Math.round(d))} мс (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`;
      } else $("deltaRtDiff").textContent = "Пройдите оба этапа";
    }
    const parts = [];
    const sp = r.pre.stroop, so = r.post.stroop;
    if (sp && so) parts.push(`Струп ${Math.round(sp.accuracy_pct)}→${Math.round(so.accuracy_pct)}%`);
    const gp = r.pre.gonogo, go = r.post.gonogo;
    if (gp && go) parts.push(`Go/No-Go ${Math.round(gp.accuracy_pct)}→${Math.round(go.accuracy_pct)}%`);
    else if (gp || go) parts.push(`Go/No-Go ${Math.round((go || gp).accuracy_pct)}%`);
    const tp = r.pre.tapping, to = r.post.tapping;
    if (tp || to) parts.push(`Теппинг симм. ${Math.round((to || tp).accuracy_pct)}%`);
    const bp = r.pre.box_and_block?.raw_trials, bo = r.post.box_and_block?.raw_trials;
    if (bp || bo) {
      const bCur = bo || bp;
      parts.push(`B&B ${bCur.left_score ?? "—"}/${bCur.right_score ?? "—"} куб.`);
    }
    const pp = r.pre.nine_hole_peg?.raw_trials, po = r.post.nine_hole_peg?.raw_trials;
    if (pp || po) {
      const pCur = po || pp;
      parts.push(`9HPT ${pCur.left_score ?? "—"}/${pCur.right_score ?? "—"} с`);
    }
    if ($("deltaStroopDiff")) $("deltaStroopDiff").textContent = parts.length ? parts.join(" • ") : "—";
  }

  return {
    setPhase, resetReaction, resetStroop, resetGoNoGo, resetTapping,
    syncManualMotorUI, renderDelta, state: { rt, st, gng, tap },
  };
}
