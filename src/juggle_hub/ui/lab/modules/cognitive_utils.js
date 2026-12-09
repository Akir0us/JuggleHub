/* Чистые расчётные утилиты когнитивной батареи, экспорта CSV и статистики. */

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function avg(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

export function csvCell(v) {
  if (v == null) return "";
  const str = typeof v === "boolean" ? (v ? "1" : "0") : String(v);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function tapBins(timesMs) {
  const bins = [0, 0, 0, 0, 0];
  for (const t of timesMs) {
    const bi = clamp(Math.floor(t / 2000), 0, 4);
    bins[bi]++;
  }
  return bins;
}

export function parseRawTrials(test) {
  if (!test) return {};
  const raw = test.raw_trials ?? test.raw_trials_json;
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch (_) { return {}; }
}

export function extractCognitiveMetric(test, testType) {
  if (!test) return null;
  if (testType === "reaction") return test.mean_rt_ms != null ? Number(test.mean_rt_ms) : null;
  if (testType === "stroop" || testType === "gonogo" || testType === "tapping") {
    return test.accuracy_pct != null ? Number(test.accuracy_pct) : null;
  }
  const d = parseRawTrials(test);
  if (testType === "box_and_block") {
    const vals = [d.left_score, d.right_score].filter((v) => v != null && !Number.isNaN(Number(v))).map(Number);
    if (vals.length) return avg(vals);
    return (test.mean_rt_ms != null && Number(test.mean_rt_ms) > 0) ? (60000 / Number(test.mean_rt_ms)) : null;
  }
  if (testType === "nine_hole_peg") {
    const vals = [d.left_score, d.right_score].filter((v) => v != null && !Number.isNaN(Number(v))).map(Number);
    if (vals.length) return avg(vals);
    return (test.mean_rt_ms != null && Number(test.mean_rt_ms) > 0) ? (Number(test.mean_rt_ms) / 1000) : null;
  }
  return null;
}

export const STROOP_COLORS = [
  { name: "КРАСНЫЙ", css: "#ef4444" },
  { name: "СИНИЙ",   css: "#3b82f6" },
  { name: "ЗЕЛЁНЫЙ", css: "#10b981" },
  { name: "ЖЁЛТЫЙ",  css: "#eab308" },
];
