/* Модуль рендеринга графиков кабинета исследователя (Волна 5). */

export function drawChartGrid(g, w, h, maxVal, unit) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#0f172a";
  g.fillRect(0, 0, w, h);
  const padL = 44, padR = 14, padT = 46, padB = 28;
  g.font = "11px sans-serif";
  for (let i = 0; i <= 4; i++) {
    const y = padT + ((h - padT - padB) * i) / 4;
    const val = Math.round(maxVal * (1 - i / 4));
    g.strokeStyle = i === 4 ? "rgba(148,163,184,0.45)" : "rgba(148,163,184,0.14)";
    g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke();
    g.fillStyle = "#94a3b8";
    g.fillText(val + (i === 0 ? unit : ""), 6, y + 4);
  }
  return { padL, padR, padT, padB };
}

export function buildBioCsvColumns(s) {
  return [
    s.hr_rest_pre,
    s.hr_active_mean,
    s.hr_recovery_60s,
    s.hrr_60,
    s.rmssd_pre,
    s.rmssd_post,
    s.sdnn_pre,
    s.spo2_pre,
    s.spo2_post,
    s.imu_freefall_count ?? s.imu_apex_count,
    s.imu_cv_sync_ms,
  ];
}
