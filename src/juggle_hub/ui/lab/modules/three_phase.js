/* 3-фазный научный протокол (T-61): Покой ДО 60 с -> Жонглирование -> Восстановление 60 с. */
import { computeHrvMetrics } from "./ble_bio.js";

export const PHASE_LABELS = {
  idle: "Ожидание",
  rest_pre: "1. Покой ДО (60 с)",
  active: "2. Жонглирование",
  recovery_post: "3. Восстановление (60 с)",
  done: "Завершено",
};

function meanOrNull(arr) {
  const vals = arr.filter((v) => Number.isFinite(v));
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

export function createThreePhaseProtocol({ restSec = 60, recoverySec = 60, onPhaseChange = () => {} } = {}) {
  let enabled = false;
  let phase = "idle";
  let phaseStartedAt = 0;
  let buckets = emptyBuckets();

  function emptyBuckets() {
    return {
      rest_pre: { hr: [], rr: [], rmssd: [], sdnn: [], si: [], spo2: [] },
      active: { hr: [], rr: [], rmssd: [], sdnn: [], si: [], spo2: [] },
      recovery_post: { hr: [], rr: [], rmssd: [], sdnn: [], si: [], spo2: [] },
    };
  }

  function setPhase(next, nowMs = Date.now()) {
    phase = next;
    phaseStartedAt = nowMs;
    onPhaseChange(phase, PHASE_LABELS[phase] || phase);
  }

  function start(nowMs = Date.now()) {
    buckets = emptyBuckets();
    if (!enabled) {
      setPhase("active", nowMs);
      return phase;
    }
    setPhase("rest_pre", nowMs);
    return phase;
  }

  function advanceToActive(nowMs = Date.now()) {
    setPhase("active", nowMs);
    return phase;
  }

  function beginRecovery(nowMs = Date.now()) {
    if (!enabled) {
      setPhase("done", nowMs);
      return phase;
    }
    setPhase("recovery_post", nowMs);
    return phase;
  }

  function finish(nowMs = Date.now()) {
    setPhase("done", nowMs);
    return buildSummary();
  }

  function reset() {
    buckets = emptyBuckets();
    phase = "idle";
    phaseStartedAt = 0;
  }

  function tick(nowMs = Date.now()) {
    if (phase === "rest_pre") {
      const elapsed = (nowMs - phaseStartedAt) / 1000;
      const remaining = Math.max(0, Math.ceil(restSec - elapsed));
      if (elapsed >= restSec) {
        setPhase("active", nowMs);
        return { phase, remaining: 0, transitioned: true };
      }
      return { phase, remaining, transitioned: false };
    }
    if (phase === "recovery_post") {
      const elapsed = (nowMs - phaseStartedAt) / 1000;
      const remaining = Math.max(0, Math.ceil(recoverySec - elapsed));
      if (elapsed >= recoverySec) {
        setPhase("done", nowMs);
        return { phase, remaining: 0, transitioned: true };
      }
      return { phase, remaining, transitioned: false };
    }
    return { phase, remaining: 0, transitioned: false };
  }

  function ingestBioPacket(pkt) {
    if (!pkt || pkt.leads_off) return;
    const targetKey = buckets[phase] ? phase : (buckets[pkt.phase] ? pkt.phase : "active");
    const b = buckets[targetKey];
    if (Number.isFinite(pkt.hr_bpm) && pkt.hr_bpm > 25 && pkt.hr_bpm < 230) b.hr.push(Number(pkt.hr_bpm));
    if (Array.isArray(pkt.rr_ms)) {
      for (const rr of pkt.rr_ms) if (Number.isFinite(rr)) b.rr.push(Number(rr));
    }
    if (Number.isFinite(pkt.rmssd_ms) && pkt.rmssd_ms > 0) b.rmssd.push(Number(pkt.rmssd_ms));
    if (Number.isFinite(pkt.sdnn_ms) && pkt.sdnn_ms > 0) b.sdnn.push(Number(pkt.sdnn_ms));
    if (Number.isFinite(pkt.baevsky_si) && pkt.baevsky_si > 0) b.si.push(Number(pkt.baevsky_si));
    if (Number.isFinite(pkt.spo2_pct) && pkt.spo2_pct >= 70 && pkt.spo2_pct <= 100) b.spo2.push(Number(pkt.spo2_pct));
  }

  function buildSummary() {
    const preHrv = computeHrvMetrics(buckets.rest_pre.rr);
    const postHrv = computeHrvMetrics(buckets.recovery_post.rr);
    const hrRest = meanOrNull(buckets.rest_pre.hr);
    const hrActive = meanOrNull(buckets.active.hr);
    // Для восстановления берём последние 5 измерений (конец 60-й секунды) или все доступные
    const recTail = buckets.recovery_post.hr.slice(-5);
    const hrRec = meanOrNull(recTail);
    const hrr60 = hrActive != null && hrRec != null ? Math.round((hrActive - hrRec) * 10) / 10 : null;

    return {
      hr_rest_pre: hrRest,
      hr_active_mean: hrActive,
      hr_recovery_60s: hrRec,
      hrr_60: hrr60,
      rmssd_pre: preHrv.rmssd_ms ?? meanOrNull(buckets.rest_pre.rmssd),
      rmssd_post: postHrv.rmssd_ms ?? meanOrNull(buckets.recovery_post.rmssd),
      sdnn_pre: preHrv.sdnn_ms ?? meanOrNull(buckets.rest_pre.sdnn),
      baevsky_si_pre: preHrv.baevsky_si ?? meanOrNull(buckets.rest_pre.si),
      baevsky_si_post: postHrv.baevsky_si ?? meanOrNull(buckets.recovery_post.si),
      spo2_pre: meanOrNull(buckets.rest_pre.spo2),
      spo2_post: meanOrNull(buckets.recovery_post.spo2),
    };
  }

  return {
    isEnabled: () => enabled,
    setEnabled: (v) => { enabled = Boolean(v); },
    getPhase: () => phase,
    start,
    advanceToActive,
    beginRecovery,
    finish,
    reset,
    tick,
    ingestBioPacket,
    buildSummary,
  };
}
