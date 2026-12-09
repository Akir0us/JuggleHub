/* Кабинет исследователя (KPI, таблица сессий, научные графики, экспорт CSV/JSON) и вкладка ИИ/дистилляции. */
import { drawChartGrid, buildBioCsvColumns } from "./charts.js";
import { csvCell, extractCognitiveMetric } from "./cognitive_utils.js";

const SIGNAL_SRC_LABELS = {
  camera: "Камера CV",
  client_camera: "Камера устройства (WS)",
  synthetic: "Демо CV",
  sim: "Симуляция",
};

export function createResearchController(deps) {
  const {
    $, state, avg, clamp, toast, api,
    withAuthQuery, applyResearchMode,
    CURRICULUM_BY_CODE, VISIT_LABELS,
  } = deps;

  function sessionReaction(s) {
    const t = s.cognitive_tests || [];
    const pre = t.find((x) => x.phase === "pre" && x.test_type === "reaction");
    const post = t.find((x) => x.phase === "post" && x.test_type === "reaction");
    return { pre: pre ? pre.mean_rt_ms : null, post: post ? post.mean_rt_ms : null };
  }

  function participantById(subjectId) {
    return state.participants.find((p) => p.subject_id === subjectId) || null;
  }

  function sessionCohortArm(s) {
    const p = participantById(s.subject_id);
    const raw = (p && p.cohort_arm) || s.cohort_arm;
    if (raw === "waitlist" || raw === "active") return raw;
    return (p && Number(p.is_waitlist) === 1) || Number(s.is_waitlist) === 1 ? "waitlist" : "active";
  }

  function sessionGroupType(s) {
    const p = participantById(s.subject_id);
    return (p && p.group_type) || s.group_type || "control";
  }

  function sessionCatchRate(s) {
    if (s.catch_rate_pct != null && !isNaN(Number(s.catch_rate_pct))) return Number(s.catch_rate_pct);
    const th = Number(s.throws || 0), ca = Number(s.catches || 0);
    return th > 0 ? Math.round((1000 * ca) / th) / 10 : null;
  }

  function sessionSummaryObj(s) {
    if (s && s.summary && typeof s.summary === "object") return s.summary;
    if (s && typeof s.summary_json === "string" && s.summary_json.trim()) {
      try { const p = JSON.parse(s.summary_json); if (p && typeof p === "object") return p; } catch (_) {}
    }
    return {};
  }

  function sessionQ1Q2(s) {
    const sum = sessionSummaryObj(s);
    const l3 = (sum.l3_mastery && typeof sum.l3_mastery === "object") ? sum.l3_mastery : {};
    return {
      cycle_wrist_nj_left: s.cycle_wrist_nj_left ?? sum.cycle_wrist_nj_left ?? null,
      cycle_wrist_nj_right: s.cycle_wrist_nj_right ?? sum.cycle_wrist_nj_right ?? null,
      nmj_asymmetry_pct: s.nmj_asymmetry_pct ?? sum.nmj_asymmetry_pct ?? null,
      l3_best_streak: s.l3_best_streak ?? l3.best_streak ?? null,
      l3_achieved: s.l3_achieved ?? (l3.achieved != null ? (l3.achieved ? 1 : 0) : null),
    };
  }

  function sessionEffectiveVisit(s) {
    const vc = s.visit_code || "training";
    if (sessionCohortArm(s) === "waitlist" && s.waitlist_phase === "post_course_training") {
      if (vc === "T1") return "T1_post";
      if (vc === "T2") return "T2_post";
    }
    return vc;
  }

  function participantMean(bucket, getter) {
    const bySubj = new Map();
    bucket.forEach((s) => {
      const v = getter(s);
      if (v == null || isNaN(Number(v))) return;
      const k = s.subject_id || ("__s" + s.id);
      if (!bySubj.has(k)) bySubj.set(k, []);
      bySubj.get(k).push(Number(v));
    });
    const vals = Array.from(bySubj.values()).map((arr) => avg(arr));
    return vals.length ? avg(vals) : null;
  }

  function activeResearchFilters() {
    return {
      subject_id: $("filterSubjectSelect")?.value || "",
      group_type: $("filterCohortSelect")?.value || "",
      cohort_arm: $("filterArmSelect")?.value || "",
      visit_code: $("filterVisitSelect")?.value || "",
      probe_type: $("filterProbeSelect")?.value || "",
    };
  }

  function filteredSessions() {
    const f = activeResearchFilters();
    return state.sessions.filter((s) => {
      if (f.subject_id && s.subject_id !== f.subject_id) return false;
      if (f.group_type && sessionGroupType(s) !== f.group_type) return false;
      if (f.cohort_arm && sessionCohortArm(s) !== f.cohort_arm) return false;
      if (f.visit_code && (s.visit_code || "training") !== f.visit_code) return false;
      if (f.probe_type && (s.probe_type || "training") !== f.probe_type) return false;
      return true;
    });
  }

  function renderKpis() {
    const f = activeResearchFilters();
    const hasFilter = Boolean(f.subject_id || f.group_type || f.cohort_arm || f.visit_code || f.probe_type);
    const rows = filteredSessions();
    const matchedParticipants = state.participants.filter((p) => {
      const arm = p.cohort_arm || (Number(p.is_waitlist) === 1 ? "waitlist" : "active");
      if (f.subject_id && p.subject_id !== f.subject_id) return false;
      if (f.group_type && p.group_type !== f.group_type) return false;
      if (f.cohort_arm && arm !== f.cohort_arm) return false;
      return true;
    });
    if ($("kpiParticipants")) {
      $("kpiParticipants").textContent = f.subject_id ? "1" : String(matchedParticipants.length);
    }
    if ($("kpiParticipantsSub")) {
      const tag = [f.subject_id, f.group_type, f.cohort_arm].filter(Boolean).join(" · ");
      $("kpiParticipantsSub").textContent = tag ? `Фильтр: ${tag}` : "Обезличенные ID (152-ФЗ)";
    }
    if ($("kpiSessions")) $("kpiSessions").textContent = String(rows.length);
    if ($("kpiSessionsSub")) {
      const tag = [f.visit_code, f.probe_type].filter(Boolean).join(" · ");
      $("kpiSessionsSub").textContent = f.subject_id
        ? `Сессии участника ${f.subject_id}`
        : (tag ? `Срез: ${tag}` : (hasFilter ? "По активным фильтрам" : "Пилотный набор данных"));
    }
    const deltas = rows.map((s) => {
      const r = sessionReaction(s);
      return r.pre != null && r.post != null ? r.pre - r.post : null;
    }).filter((x) => x != null);
    if ($("kpiAvgDeltaRt")) $("kpiAvgDeltaRt").textContent = deltas.length ? Math.round(avg(deltas)) + " мс" : "—";
    const techs = rows.map((s) => s.technique_index).filter((x) => x != null && x > 0);
    if ($("kpiAvgTech")) $("kpiAvgTech").textContent = techs.length ? Math.round(avg(techs)) + " / 100" : "—";
    if ($("kpiAvgTechSub")) {
      const crs = rows.map(sessionCatchRate).filter((x) => x != null);
      const crTxt = crs.length ? ` · Перехват ${Math.round(avg(crs))}%` : "";
      $("kpiAvgTechSub").textContent = (f.subject_id ? `Участник ${f.subject_id}` : "По выборке") + crTxt;
    }
  }

  function computeLocalCohortAnalytics(f = activeResearchFilters()) {
    const parts = state.participants.filter((p) => {
      const arm = p.cohort_arm || (Number(p.is_waitlist) === 1 ? "waitlist" : "active");
      if (f.subject_id && p.subject_id !== f.subject_id) return false;
      if (f.group_type && p.group_type !== f.group_type) return false;
      if (f.cohort_arm && arm !== f.cohort_arm) return false;
      return true;
    });
    const sessionsAllVisits = state.sessions.filter((s) => {
      if (f.subject_id && s.subject_id !== f.subject_id) return false;
      if (f.group_type && sessionGroupType(s) !== f.group_type) return false;
      if (f.cohort_arm && sessionCohortArm(s) !== f.cohort_arm) return false;
      if (f.probe_type && (s.probe_type || "training") !== f.probe_type) return false;
      return true;
    });
    const rows = f.visit_code
      ? sessionsAllVisits.filter((s) => sessionEffectiveVisit(s) === f.visit_code || (s.visit_code || "training") === f.visit_code)
      : sessionsAllVisits;

    const visitsBySubj = new Map();
    const wlCtrlBySubj = new Map();
    sessionsAllVisits.forEach((s) => {
      const vc = sessionEffectiveVisit(s);
      if (!visitsBySubj.has(s.subject_id)) visitsBySubj.set(s.subject_id, new Set());
      visitsBySubj.get(s.subject_id).add(vc);
      if (sessionCohortArm(s) === "waitlist" && (!s.waitlist_phase || s.waitlist_phase === "control_period")) {
        if (!wlCtrlBySubj.has(s.subject_id)) wlCtrlBySubj.set(s.subject_id, new Set());
        wlCtrlBySubj.get(s.subject_id).add(vc);
      }
    });
    let actReady = 0, wlReady = 0;
    parts.forEach((p) => {
      const arm = p.cohort_arm || (Number(p.is_waitlist) === 1 ? "waitlist" : "active");
      const vs = visitsBySubj.get(p.subject_id) || new Set();
      const wlVs = wlCtrlBySubj.get(p.subject_id) || new Set();
      if (arm === "active" && vs.has("T0") && vs.has("T1") && vs.has("T2")) actReady += 1;
      if (arm === "waitlist" && wlVs.has("T0") && wlVs.has("T1")) wlReady += 1;
    });
    return { parts, rows, actReady, wlReady };
  }

  function renderCohortMatrix() {
    const strip = $("cohortProgressStrip");
    const body = $("cohortMatrixBody");
    const cutoffEl = $("cohortCutoffSummary");
    const { parts, rows, actReady, wlReady } = computeLocalCohortAnalytics();

    if (strip) {
      strip.innerHTML = "";
      const targets = [
        ["G1_norm", "G1 Норма", 60],
        ["G2_light", "G2 Дефицит", 60],
        ["G3a_kids_ovz", "G3a ОВЗ", 30],
        ["G3b_adults_svo", "G3b СВО", 30],
      ];
      targets.forEach(([code, label, tgt]) => {
        const cnt = parts.filter((p) => p.group_type === code).length;
        const span = document.createElement("span");
        span.className = "cohort-pill";
        span.textContent = `${label}: ${cnt}/${tgt}`;
        strip.appendChild(span);
      });
      const wlCnt = parts.filter((p) => (p.cohort_arm || (Number(p.is_waitlist) === 1 ? "waitlist" : "active")) === "waitlist").length;
      const wlPill = document.createElement("span");
      wlPill.className = "cohort-pill";
      wlPill.textContent = `Wait-list: ${wlCnt}/36–45`;
      strip.appendChild(wlPill);
      const totPill = document.createElement("span");
      totPill.className = "cohort-pill";
      totPill.textContent = `Всего: ${parts.length}/180`;
      strip.appendChild(totPill);
    }

    if (cutoffEl) {
      cutoffEl.textContent = `Срез янв 2028: активные T0+T1+T2 — ${actReady} · wait-list контроль T0+T1 — ${wlReady}`;
    }

    if (!body) return;
    body.innerHTML = "";
    const visitOrder = ["T0", "T_mid", "T1", "T2", "T1_post", "T2_post", "training"];
    const entries = [];
    ["active", "waitlist"].forEach((arm) => {
      visitOrder.forEach((vc) => {
        const bucket = rows.filter((s) => sessionCohortArm(s) === arm && sessionEffectiveVisit(s) === vc);
        if (bucket.length) entries.push({ arm, vc, bucket });
      });
    });
    entries.forEach(({ arm, vc, bucket }) => {
      const subjN = new Set(bucket.map((s) => s.subject_id)).size;
      const refN = bucket.filter((s) => s.probe_type === "baseline_ref").length;
      const crMean = participantMean(bucket, sessionCatchRate);
      const njMean = participantMean(bucket, (s) => s.normalized_jerk);
      const symMean = participantMean(bucket, (s) => s.symmetry_pct);
      const techMean = participantMean(bucket, (s) => (s.technique_index != null && Number(s.technique_index) > 0 ? s.technique_index : null));
      const rtMean = participantMean(bucket, (s) => {
        const r = sessionReaction(s);
        return r.pre != null && r.post != null ? (r.post - r.pre) : null;
      });
      const tr = document.createElement("tr");
      const vals = [
        null,
        (VISIT_LABELS && VISIT_LABELS[vc]) || vc,
        `${subjN} / ${bucket.length}`,
        String(refN),
        crMean != null ? crMean.toFixed(1) + "%" : "—",
        njMean != null ? njMean.toFixed(1) : "—",
        symMean != null ? Math.round(symMean) + "%" : "—",
        techMean != null ? Math.round(techMean) + "/100" : "—",
        rtMean != null ? `${Math.round(rtMean) > 0 ? "+" : ""}${Math.round(rtMean)} мс` : "—",
      ];
      vals.forEach((val, idx) => {
        const td = document.createElement("td");
        if (idx === 0) {
          const b = document.createElement("span");
          b.className = "arm-badge " + arm;
          b.textContent = arm === "waitlist" ? "Wait-list" : "Active";
          td.appendChild(b);
        } else {
          td.textContent = val;
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!entries.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 9;
      td.className = "muted";
      td.textContent = "Нет сессий по выбранным фильтрам Q1–Q4.";
      tr.appendChild(td);
      body.appendChild(tr);
    }
  }

  function renderFilter() {
    const sel = $("filterSubjectSelect");
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = '<option value="">Все участники</option>';
    state.participants.forEach((p) => {
      const o = document.createElement("option");
      o.value = p.subject_id;
      o.textContent = p.subject_id;
      sel.appendChild(o);
    });
    sel.value = cur;
  }

  function formatSessionStepLabel(s) {
    const sc = s.step_code ? String(s.step_code).toUpperCase() : "";
    const st = CURRICULUM_BY_CODE[sc];
    let lbl = st
      ? `${st.code} (${s.target_balls ?? st.balls} м.)`
      : ("Ур. " + (s.level_id ?? "—"));
    const vc = s.visit_code;
    if (vc && vc !== "training") lbl += " · " + (VISIT_LABELS[vc] || vc);
    if (s.probe_type === "baseline_ref") lbl += " [Этал.]";
    else if (s.probe_type === "max_siteswap") lbl += s.siteswap_pattern ? ` [SS:${s.siteswap_pattern}]` : " [Макс.]";
    if (s.mastery_decision === "adapted_pass") lbl += " ≈";
    else if (s.mastery_decision === "passed" || s.instructor_override) lbl += " ✓";
    return lbl;
  }

  function renderSessionsTable() {
    const body = $("sessionsTableBody");
    if (!body) return;
    body.innerHTML = "";
    const rows = filteredSessions().slice().sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
    rows.forEach((s) => {
      const r = sessionReaction(s);
      const elL = s.elbow_angle_left_deg != null ? `${Math.round(Number(s.elbow_angle_left_deg))}°` : null;
      const elR = s.elbow_angle_right_deg != null ? `${Math.round(Number(s.elbow_angle_right_deg))}°` : null;
      const elbowsTxt = (elL || elR) ? `${elL || "—"} / ${elR || "—"}` : "—";
      const jerkTxt = s.normalized_jerk != null ? Number(s.normalized_jerk).toFixed(1) : "—";
      const srcTxt = s.signal_source ? (SIGNAL_SRC_LABELS[s.signal_source] || String(s.signal_source)) : "—";
      const cr = sessionCatchRate(s);
      const throwsCatchesTxt = cr != null
        ? `${s.throws ?? 0} / ${s.catches ?? 0} (${Math.round(cr)}%)`
        : `${s.throws ?? 0} / ${s.catches ?? 0}`;
      const subjArmTag = sessionCohortArm(s) === "waitlist" ? `${s.subject_id} [WL]` : s.subject_id;
      const tr = document.createElement("tr");
      const cells = [
        "#" + s.id,
        subjArmTag,
        formatSessionStepLabel(s),
        throwsCatchesTxt,
        s.symmetry_pct != null ? Math.round(s.symmetry_pct) + "%" : "—",
        s.technique_index != null ? s.technique_index + "/100" : "—",
        elbowsTxt,
        jerkTxt,
        srcTxt,
        null,
        s.started_at ? new Date(s.started_at).toLocaleDateString("ru-RU") : "—",
      ];
      cells.forEach((c, idx) => {
        const td = document.createElement("td");
        if (idx === 9) {
          if (r.pre != null && r.post != null) {
            const d = Math.round(r.post - r.pre);
            td.textContent = `${Math.round(r.pre)} → ${Math.round(r.post)} мс`;
            const b = document.createElement("span");
            b.className = "delta-badge " + (d <= 0 ? "good" : "warn");
            b.textContent = (d <= 0 ? "" : "+") + d + " мс";
            td.appendChild(b);
          } else td.textContent = "—";
        } else {
          td.textContent = c;
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 11;
      td.textContent = "Сессий пока нет — пройдите протокол на вкладках 1–3.";
      td.className = "muted";
      tr.appendChild(td);
      body.appendChild(tr);
    }
  }

  function renderChartProgress() {
    const c = $("chartProgress");
    if (!c) return;
    const g = c.getContext("2d");
    const w = c.width, h = c.height;
    const mode = $("chartProgressMetric")?.value || "tech_sym";
    const titles = {
      tech_sym: "Динамика техники и симметрии",
      catch_rate: "Доля успешных перехватов (catch_rate_pct)",
      rhythm: "Динамика ритмичности (%)",
      jerk: "Плавность движений (Norm. Jerk)",
      elbows: "Углы локтей L / R (цель ≈90°)",
    };
    if ($("chartProgressTitle")) $("chartProgressTitle").textContent = titles[mode] || titles.tech_sym;

    const sorted = filteredSessions().slice().sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
    const rows = mode === "tech_sym" ? sorted.filter((s) => s.technique_index != null && s.technique_index > 0)
      : mode === "catch_rate" ? sorted.filter((s) => sessionCatchRate(s) != null)
      : mode === "rhythm" ? sorted.filter((s) => s.rhythm_pct != null)
      : mode === "jerk" ? sorted.filter((s) => s.normalized_jerk != null)
      : sorted.filter((s) => s.elbow_angle_left_deg != null || s.elbow_angle_right_deg != null);

    let maxVal = 100, unit = "";
    if (mode === "rhythm" || mode === "catch_rate") { maxVal = 100; unit = "%"; }
    else if (mode === "elbows") { maxVal = 180; unit = "°"; }
    else if (mode === "jerk") {
      const peak = rows.length ? Math.max(...rows.map((s) => Number(s.normalized_jerk) || 0)) : 20;
      maxVal = Math.max(10, Math.ceil((peak * 1.15) / 5) * 5);
      unit = "";
    }
    const { padL, padR, padT, padB } = drawChartGrid(g, w, h, maxVal, unit);
    if (rows.length < 2) {
      g.fillStyle = "#94a3b8"; g.font = "13px sans-serif";
      g.fillText("Нужно минимум 2 сессии с этой метрикой для графика динамики", 36, h / 2);
      return;
    }
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const xAt = (i) => padL + (i / (rows.length - 1)) * plotW;
    const yAt = (v) => padT + plotH - (clamp(v, 0, maxVal) / maxVal) * plotH;

    if (mode === "elbows") {
      const yHi = yAt(105), yLo = yAt(75);
      g.fillStyle = "rgba(16,185,129,0.12)";
      g.fillRect(padL, yHi, plotW, yLo - yHi);
      g.strokeStyle = "rgba(16,185,129,0.45)";
      g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(padL, yAt(90)); g.lineTo(w - padR, yAt(90)); g.stroke();
      g.setLineDash([]);
    }

    const drawSeries = (getter, color, labelOffset, digits = 0, labelYs = null) => {
      g.beginPath(); g.strokeStyle = color; g.lineWidth = 2.4;
      let started = false;
      rows.forEach((s, i) => {
        const v = getter(s);
        if (v == null || isNaN(v)) { started = false; return; }
        const x = xAt(i), y = yAt(v);
        if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
      });
      g.stroke();
      rows.forEach((s, i) => {
        const v = getter(s);
        if (v == null || isNaN(v)) return;
        const x = xAt(i), y = yAt(v);
        g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2);
        g.fillStyle = color; g.fill();
        g.strokeStyle = "#0f172a"; g.lineWidth = 1.5; g.stroke();
        const txt = digits > 0 ? Number(v).toFixed(digits) : String(Math.round(v));
        const ly = (labelYs && labelYs[i] != null)
          ? labelYs[i]
          : clamp(y + labelOffset, padT + 11, padT + plotH - 4);
        g.font = "bold 10px sans-serif";
        g.textAlign = "center";
        g.lineWidth = 3;
        g.strokeStyle = "rgba(15,23,42,0.88)";
        g.strokeText(txt, x, ly);
        g.fillStyle = color;
        g.fillText(txt, x, ly);
        g.textAlign = "left";
      });
    };

    const resolvePairedLabelYs = (getA, getB) => {
      const ysA = [], ysB = [];
      const minY = padT + 11, maxY = padT + plotH - 4;
      rows.forEach((s, i) => {
        const a = getA(s), b = getB(s);
        const hasA = a != null && !isNaN(a), hasB = b != null && !isNaN(b);
        if (hasA && hasB) {
          const yA = yAt(a), yB = yAt(b);
          let lA = yA <= yB ? yA - 9 : yA + 14;
          let lB = yB < yA ? yB - 9 : yB + 14;
          lA = clamp(lA, minY, maxY);
          lB = clamp(lB, minY, maxY);
          if (Math.abs(lA - lB) < 13) {
            if (yA <= yB) { lA = clamp(lA - 6, minY, maxY - 13); lB = clamp(lA + 13, minY + 13, maxY); }
            else { lB = clamp(lB - 6, minY, maxY - 13); lA = clamp(lB + 13, minY + 13, maxY); }
          }
          ysA[i] = lA; ysB[i] = lB;
        } else {
          ysA[i] = hasA ? clamp(yAt(a) - 9, minY, maxY) : null;
          ysB[i] = hasB ? clamp(yAt(b) - 9, minY, maxY) : null;
        }
      });
      return [ysA, ysB];
    };

    if (mode === "tech_sym") {
      g.beginPath();
      rows.forEach((s, i) => {
        const x = xAt(i), y = yAt(s.technique_index);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.lineTo(xAt(rows.length - 1), padT + plotH);
      g.lineTo(xAt(0), padT + plotH);
      g.closePath();
      g.fillStyle = "rgba(56,189,248,0.12)";
      g.fill();
      const [ysTech, ysSym] = resolvePairedLabelYs((s) => s.technique_index, (s) => s.symmetry_pct);
      drawSeries((s) => s.technique_index, "#38bdf8", -9, 0, ysTech);
      drawSeries((s) => s.symmetry_pct, "#10b981", 14, 0, ysSym);
      g.fillStyle = "#38bdf8"; g.font = "bold 11px sans-serif"; g.fillText("● Индекс техники", padL, 15);
      g.fillStyle = "#10b981"; g.fillText("● Симметрия %", padL + 135, 15);
    } else if (mode === "catch_rate") {
      drawSeries((s) => sessionCatchRate(s), "#10b981", -9, 1);
      g.fillStyle = "#34d399"; g.font = "bold 11px sans-serif"; g.fillText("● Перехваты (%)", padL, 15);
    } else if (mode === "rhythm") {
      drawSeries((s) => s.rhythm_pct, "#a855f7", -9);
      g.fillStyle = "#c084fc"; g.font = "bold 11px sans-serif"; g.fillText("● Ритмичность (%)", padL, 15);
    } else if (mode === "jerk") {
      drawSeries((s) => s.normalized_jerk, "#f59e0b", -9, 1);
      g.fillStyle = "#fbbf24"; g.font = "bold 11px sans-serif"; g.fillText("● Norm. Jerk (ниже — плавнее)", padL, 15);
    } else {
      const [ysL, ysR] = resolvePairedLabelYs((s) => s.elbow_angle_left_deg, (s) => s.elbow_angle_right_deg);
      drawSeries((s) => s.elbow_angle_left_deg, "#14b8a6", -9, 0, ysL);
      drawSeries((s) => s.elbow_angle_right_deg, "#818cf8", 14, 0, ysR);
      g.fillStyle = "#2dd4bf"; g.font = "bold 11px sans-serif"; g.fillText("● Левый локоть °", padL, 15);
      g.fillStyle = "#a5b4fc"; g.fillText("● Правый локоть ° (зона 75–105°)", padL + 130, 15);
    }

    g.fillStyle = "#94a3b8"; g.font = "10px sans-serif";
    rows.forEach((s, i) => g.fillText("#" + s.id, xAt(i) - 6, h - 10));
  }

  function renderChartCognitive() {
    const c = $("chartCognitive");
    if (!c) return;
    const g = c.getContext("2d");
    const w = c.width, h = c.height;
    const testType = $("chartCognitiveType")?.value || "reaction";
    const cfgMap = {
      reaction:      { title: "Когнитивный эффект: Реакция ДО vs ПОСЛЕ", unit: " мс", lowerBetter: true, digits: 0, defMax: 500, step: 50 },
      stroop:        { title: "Когнитивный эффект: Струп ДО vs ПОСЛЕ", unit: "%", lowerBetter: false, digits: 0, defMax: 100, step: 20 },
      gonogo:        { title: "Когнитивный эффект: Go/No-Go ДО vs ПОСЛЕ", unit: "%", lowerBetter: false, digits: 0, defMax: 100, step: 20 },
      tapping:       { title: "Теппинг: Симметрия L/R ДО vs ПОСЛЕ", unit: "%", lowerBetter: false, digits: 0, defMax: 100, step: 20 },
      box_and_block: { title: "Box & Block: Кубиков/60с ДО vs ПОСЛЕ", unit: " куб.", lowerBetter: false, digits: 1, defMax: 80, step: 10 },
      nine_hole_peg: { title: "9-Hole Peg: Время ДО vs ПОСЛЕ (с)", unit: " с", lowerBetter: true, digits: 1, defMax: 40, step: 5 },
    };
    const cfg = cfgMap[testType] || cfgMap.reaction;
    if ($("chartCognitiveTitle")) $("chartCognitiveTitle").textContent = cfg.title;

    const rows = filteredSessions()
      .slice()
      .sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)))
      .map((s) => {
        const list = s.cognitive_tests || [];
        const preRec = list.find((x) => x.phase === "pre" && x.test_type === testType);
        const postRec = list.find((x) => x.phase === "post" && x.test_type === testType);
        return { s, pre: extractCognitiveMetric(preRec, testType), post: extractCognitiveMetric(postRec, testType) };
      })
      .filter((x) => x.pre != null && x.post != null)
      .slice(-6);

    let maxV = cfg.defMax;
    if (rows.length) {
      const peak = Math.max(...rows.map((x) => Math.max(x.pre, x.post)));
      maxV = cfg.unit === "%" ? 100 : Math.max(cfg.step, Math.ceil((peak * 1.15) / cfg.step) * cfg.step);
    }
    const { padL, padR, padT, padB } = drawChartGrid(g, w, h, maxV, cfg.unit);
    if (!rows.length) {
      g.fillStyle = "#94a3b8"; g.font = "13px sans-serif";
      g.fillText("Нет пар ДО/ПОСЛЕ по выбранному тесту", 75, h / 2);
      return;
    }
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const groupW = plotW / rows.length;
    const barW = Math.min(28, groupW * 0.34);

    rows.forEach((x, i) => {
      const cx = padL + i * groupW + groupW / 2;
      const hPre = (clamp(x.pre, 0, maxV) / maxV) * plotH;
      const hPost = (clamp(x.post, 0, maxV) / maxV) * plotH;
      const yBase = padT + plotH;

      g.fillStyle = "#f59e0b";
      g.fillRect(cx - barW - 2, yBase - hPre, barW, hPre);
      g.fillStyle = "#14b8a6";
      g.fillRect(cx + 2, yBase - hPost, barW, hPost);

      const rawDelta = x.post - x.pre;
      const improved = cfg.lowerBetter ? rawDelta <= 0 : rawDelta >= 0;
      const deltaStr = cfg.digits > 0 ? rawDelta.toFixed(cfg.digits) : String(Math.round(rawDelta));
      g.fillStyle = improved ? "#34d399" : "#fbbf24";
      g.font = "bold 10px sans-serif";
      const topY = Math.min(yBase - hPre, yBase - hPost) - 6;
      g.fillText(`${rawDelta > 0 ? "+" : ""}${deltaStr}${cfg.unit}`, cx - 22, Math.max(padT + 8, topY));

      g.fillStyle = "#94a3b8"; g.font = "10px sans-serif";
      g.fillText(`#${x.s.id} ${String(x.s.subject_id || "").slice(-3)}`, cx - 18, h - 10);
    });

    g.fillStyle = "#f59e0b"; g.font = "bold 11px sans-serif"; g.fillText(`■ ДО (${cfg.unit.trim()})`, padL, 15);
    g.fillStyle = "#14b8a6"; g.fillText(`■ ПОСЛЕ (${cfg.unit.trim()})`, padL + 95, 15);
  }

  let neoFetchSeq = 0;

  function getNeoTargetSubjectId() {
    const sel = $("filterSubjectSelect")?.value;
    if (sel && sel !== "all") return sel;
    if (state.activeSubject) return state.activeSubject;
    try {
      if (typeof localStorage !== "undefined") {
        const stored = localStorage.getItem("jagli_active_subject");
        if (stored) return stored;
      }
    } catch (_) { /* ignore storage errors */ }
    return "SUBJ-001";
  }

  function formatSignedNeo(val, suffix = "") {
    if (val == null || isNaN(Number(val))) return "—";
    const num = Number(val);
    return `${num >= 0 ? "+" : ""}${num.toFixed(1)}${suffix}`;
  }

  function drawNeo4dChart(trials) {
    const c = $("chartNeo4dProgress");
    const g = c && typeof c.getContext === "function" ? c.getContext("2d") : null;
    if (!g) return;
    const w = Number(c.width) || 680;
    const h = Number(c.height) || 190;
    const { padL, padR, padT, padB } = drawChartGrid(g, w, h, 100, "");
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    g.font = "bold 11px sans-serif";
    g.fillStyle = "#10b981";
    g.fillText("● Балл 0..100", padL, 15);
    g.fillStyle = "#22d3ee";
    g.fillText("┄ В рамке оси 0 (%)", padL + 102, 15);
    g.fillStyle = "#818cf8";
    g.fillText("● Симметрия рук (%)", padL + 245, 15);

    const rows = Array.isArray(trials) ? trials.slice(-12) : [];
    if (!rows.length) {
      g.fillStyle = "#94a3b8";
      g.font = "12px sans-serif";
      g.fillText("Нет сохранённых 4D-замеров Нео — нажмите «Демо-серия T0→T2» или проведите замер", padL + 10, padT + plotH / 2);
      return;
    }

    const xAt = (i) => (rows.length === 1 ? padL + plotW / 2 : padL + (i * plotW) / (rows.length - 1));
    const yAt = (v) => padT + plotH - (clamp(Number(v) || 0, 0, 100) / 100) * plotH;

    const plotLine = (getter, color, dashed = false, showLabels = false) => {
      g.save?.();
      g.strokeStyle = color;
      g.lineWidth = showLabels ? 2.6 : 2;
      g.setLineDash?.(dashed ? [5, 4] : []);
      g.beginPath();
      let started = false;
      rows.forEach((tr, i) => {
        const val = getter(tr);
        if (val == null || isNaN(Number(val))) return;
        const x = xAt(i), y = yAt(val);
        if (!started) { g.moveTo(x, y); started = true; }
        else g.lineTo(x, y);
      });
      g.stroke();
      g.setLineDash?.([]);
      g.restore?.();

      rows.forEach((tr, i) => {
        const val = getter(tr);
        if (val == null || isNaN(Number(val))) return;
        const x = xAt(i), y = yAt(val);
        g.beginPath();
        g.arc(x, y, showLabels ? 4.2 : 3.2, 0, Math.PI * 2);
        g.fillStyle = showLabels ? "#fbbf24" : color;
        g.fill();
        g.strokeStyle = "#0f172a";
        g.lineWidth = 1.4;
        g.stroke();
        if (showLabels) {
          g.font = "bold 10px sans-serif";
          g.textAlign = "center";
          g.fillStyle = "#34d399";
          g.fillText(String(Math.round(Number(val))), x, clamp(y - 8, padT + 10, padT + plotH - 4));
          g.textAlign = "left";
        }
      });
    };

    plotLine((tr) => tr.in_frame_pct, "#22d3ee", true, false);
    plotLine((tr) => tr.hand_symmetry_pct, "#818cf8", false, false);
    plotLine((tr) => tr.total_score, "#10b981", false, true);

    g.fillStyle = "#94a3b8";
    g.font = "10px sans-serif";
    g.textAlign = "center";
    rows.forEach((tr, i) => {
      const label = tr.visit_code || `#${i + 1}`;
      g.fillText(String(label), xAt(i), h - 10);
    });
    g.textAlign = "left";
  }

  function renderNeo4dDom(subjId, payload) {
    const trials = Array.isArray(payload?.trials) ? payload.trials : [];
    const sum = payload && typeof payload.summary === "object" && payload.summary ? payload.summary : {};

    if ($("neoKpiCount")) $("neoKpiCount").textContent = String(sum.count ?? trials.length ?? 0);
    if ($("neoKpiDeltaScore")) {
      if (sum.delta_score != null && !isNaN(Number(sum.delta_score))) {
        const rangeTxt = (sum.first_score != null && sum.latest_score != null)
          ? ` (${Math.round(Number(sum.first_score))}→${Math.round(Number(sum.latest_score))})`
          : "";
        $("neoKpiDeltaScore").textContent = `${formatSignedNeo(sum.delta_score, " б.")}${rangeTxt}`;
      } else if (sum.latest_score != null && !isNaN(Number(sum.latest_score))) {
        $("neoKpiDeltaScore").textContent = `${Number(sum.latest_score).toFixed(1)} б.`;
      } else {
        $("neoKpiDeltaScore").textContent = "—";
      }
    }
    if ($("neoKpiDeltaFrame")) {
      $("neoKpiDeltaFrame").textContent = sum.delta_in_frame_pct != null
        ? formatSignedNeo(sum.delta_in_frame_pct, "%")
        : (sum.latest_in_frame_pct != null ? `${Number(sum.latest_in_frame_pct).toFixed(1)}%` : "—");
    }
    if ($("neoKpiDeltaSym")) {
      $("neoKpiDeltaSym").textContent = sum.delta_symmetry_pct != null
        ? formatSignedNeo(sum.delta_symmetry_pct, "%")
        : (sum.latest_symmetry_pct != null ? `${Number(sum.latest_symmetry_pct).toFixed(1)}%` : "—");
    }
    if ($("neoKpiTrendVerdict")) {
      $("neoKpiTrendVerdict").textContent = sum.trend_verdict || (trials.length ? "Прогресс 4D загружен" : "Нет сохранённых 4D-замеров");
    }

    drawNeo4dChart(trials);

    const tbody = $("neoTrialsTableBody");
    if (!tbody || typeof document === "undefined") return;
    tbody.innerHTML = "";
    const latestRows = trials.slice(-5);
    if (!latestRows.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.className = "muted";
      td.textContent = `Нет сохранённых 4D-замеров Нео для ${subjId}`;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    latestRows.forEach((trItem) => {
      const tr = document.createElement("tr");
      const visitLabel = VISIT_LABELS?.[trItem.visit_code] || trItem.visit_code || "training";
      const approachLabel = trItem.trial_label || trItem.step_code || "—";
      const scoreStr = trItem.total_score != null && !isNaN(Number(trItem.total_score)) ? Number(trItem.total_score).toFixed(1) : "—";
      const frameStr = trItem.in_frame_pct != null && !isNaN(Number(trItem.in_frame_pct)) ? `${Number(trItem.in_frame_pct).toFixed(1)}%` : "—";
      const symStr = trItem.hand_symmetry_pct != null && !isNaN(Number(trItem.hand_symmetry_pct)) ? `${Number(trItem.hand_symmetry_pct).toFixed(1)}%` : "—";
      const reactStr = trItem.reaction_ms ? `${Math.round(Number(trItem.reaction_ms))} мс` : "—";
      const dwellStr = trItem.dwell_ms ? `${Math.round(Number(trItem.dwell_ms))} мс` : "—";
      const cells = [visitLabel, approachLabel, scoreStr, frameStr, symStr, `${reactStr} / ${dwellStr}`, trItem.verdict || "—"];
      cells.forEach((val) => {
        const td = document.createElement("td");
        td.textContent = String(val);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function bindNeoSeedButton() {
    const seedBtn = $("btnSeedNeoResearch");
    if (!seedBtn || seedBtn.dataset?.bound === "1" || typeof seedBtn.addEventListener !== "function") return;
    if (seedBtn.dataset) seedBtn.dataset.bound = "1";
    seedBtn.addEventListener("click", async () => {
      const subjId = getNeoTargetSubjectId();
      if (!state.online) {
        toast("Оффлайн-режим: демо-серия T0→T2 требует подключения к серверу");
        return;
      }
      seedBtn.disabled = true;
      try {
        await api("/api/neo_matrix/seed_series", { method: "POST", body: { subject_id: subjId } });
        try {
          const freshSessions = await api("/api/sessions");
          if (Array.isArray(freshSessions)) state.sessions = freshSessions;
        } catch (_) { /* ignore if sessions refresh unavailable */ }
        renderResearch();
        toast(`📈 Демо-серия T0→T2 создана для ${subjId}`);
      } catch (err) {
        toast(`Не удалось создать демо-серию: ${err?.message || "ошибка"}`);
      } finally {
        seedBtn.disabled = false;
      }
    });
  }

  async function renderNeo4dProgress() {
    const seq = ++neoFetchSeq;
    const subjId = getNeoTargetSubjectId();
    try {
      bindNeoSeedButton();
      const openBtn = $("btnOpenNeoForSubj");
      if (openBtn) {
        openBtn.href = `neo_matrix.html?subject_id=${encodeURIComponent(subjId)}`;
        openBtn.textContent = `🕶 4D-замер с Нео (${subjId})`;
      }

      let payload = null;
      if (state.online && typeof api === "function") {
        try {
          payload = await api(`/api/neo_matrix/progress?subject_id=${encodeURIComponent(subjId)}`);
        } catch (_) {
          payload = null;
        }
      }
      if (seq !== neoFetchSeq) return;
      renderNeo4dDom(subjId, payload || {
        subject_id: subjId,
        trials: [],
        summary: { count: 0, trend_verdict: "Нет сохранённых 4D-замеров" },
      });
    } catch (_) {
      // Безопасный fallback для headless/VM тестов без DOM/сети
    }
  }

  function renderResearch() {
    renderFilter();
    renderKpis();
    renderCohortMatrix();
    renderSessionsTable();
    renderChartProgress();
    renderChartCognitive();
    renderNeo4dProgress();
  }

  ["filterSubjectSelect", "filterCohortSelect", "filterArmSelect", "filterVisitSelect", "filterProbeSelect"].forEach((id) => {
    if ($(id)) {
      $(id).addEventListener("change", () => {
        renderKpis(); renderCohortMatrix(); renderSessionsTable(); renderChartProgress(); renderChartCognitive();
        if (id === "filterSubjectSelect") renderNeo4dProgress();
      });
    }
  });
  if ($("chartProgressMetric")) {
    $("chartProgressMetric").addEventListener("change", () => renderChartProgress());
  }
  if ($("chartCognitiveType")) {
    $("chartCognitiveType").addEventListener("change", () => renderChartCognitive());
  }

  function exportSession(kind) {
    const rows = filteredSessions().slice().sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
    const s = rows[0];
    if (!s) { toast("Нет сессий для экспорта"); return; }
    if (state.online) {
      window.open(withAuthQuery(`/api/sessions/${s.id}/export/${kind}`), "_blank");
    } else {
      let blob, name;
      if (kind === "json") {
        blob = new Blob([JSON.stringify(s, null, 2)], { type: "application/json" });
        name = `jagli_session_${s.id}.json`;
      } else {
        const r = sessionReaction(s);
        const p = state.participants.find((x) => x.subject_id === s.subject_id) || {};
        const q12 = sessionQ1Q2(s);
        const head = [
          "session_id", "subject_id", "group_type", "is_waitlist", "cohort_arm", "format_mode",
          "level_id", "step_code", "visit_code", "waitlist_phase", "session_format",
          "probe_type", "adaptation_mode", "siteswap_pattern", "mastery_decision", "safety_note",
          "instructor_override", "instructor_note", "target_balls",
          "throws", "catches", "drops", "catch_rate_pct", "symmetry_pct", "rhythm_pct",
          "apex_height_norm", "technique_index", "elbow_angle_left_deg",
          "elbow_angle_right_deg", "normalized_jerk", "ldlj", "sparc", "cycle_wrist_nj_left",
          "cycle_wrist_nj_right", "nmj_asymmetry_pct", "l3_best_streak", "l3_achieved",
          "signal_source",
          "hr_rest_pre", "hr_active_mean", "hr_recovery_60s", "hrr_60",
          "rmssd_pre", "rmssd_post", "sdnn_pre", "spo2_pre", "spo2_post",
          "imu_freefall_count", "imu_cv_sync_ms", "baevsky_si_pre", "baevsky_si_post",
          "reaction_pre_ms", "reaction_post_ms", "started_at",
        ].join(",") + "\n";
        const bioCols = buildBioCsvColumns(s);
        const line = [
          s.id, s.subject_id, sessionGroupType(s), p.is_waitlist ?? s.is_waitlist ?? 0,
          sessionCohortArm(s), p.format_mode ?? s.format_mode ?? "offline",
          s.level_id, s.step_code ?? "", s.visit_code ?? "training", s.waitlist_phase ?? "",
          s.session_format ?? p.format_mode ?? "offline",
          s.probe_type ?? "training", s.adaptation_mode ?? "standard", s.siteswap_pattern ?? "",
          s.mastery_decision ?? (s.instructor_override ? "passed" : "in_progress"), s.safety_note ?? "",
          s.instructor_override ? 1 : 0, s.instructor_note ?? "", s.target_balls ?? "",
          s.throws, s.catches, s.drops, sessionCatchRate(s) ?? "", s.symmetry_pct ?? "", s.rhythm_pct ?? "",
          s.apex_height_norm ?? "", s.technique_index ?? "", s.elbow_angle_left_deg ?? "",
          s.elbow_angle_right_deg ?? "", s.normalized_jerk ?? "", s.ldlj ?? "", s.sparc ?? "", q12.cycle_wrist_nj_left ?? "",
          q12.cycle_wrist_nj_right ?? "", q12.nmj_asymmetry_pct ?? "",
          q12.l3_best_streak ?? "", q12.l3_achieved ?? "", s.signal_source ?? "",
          ...bioCols.map((v) => v ?? ""), s.baevsky_si_pre ?? "", s.baevsky_si_post ?? "",
          r.pre ?? "", r.post ?? "", s.started_at,
        ].map(csvCell).join(",");
        blob = new Blob(["\ufeff" + head + line], { type: "text/csv;charset=utf-8" });
        name = `jagli_session_${s.id}.csv`;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      URL.revokeObjectURL(a.href);
    }
    toast(`Экспорт ${kind.toUpperCase()}: сессия #${s.id} (${s.subject_id})`);
  }

  function exportAll(kind) {
    const f = activeResearchFilters();
    const subj = f.subject_id;
    const queryParams = {
      subject_id: f.subject_id || null,
      group_type: f.group_type || null,
      cohort_arm: f.cohort_arm || null,
      visit_code: f.visit_code || null,
      probe_type: f.probe_type || null,
    };
    if (state.online) {
      window.open(withAuthQuery(`/api/export/${kind}`, queryParams), "_blank");
      const activeTags = Object.values(f).filter(Boolean).join(", ");
      toast(`Массовый экспорт ${kind.toUpperCase()}${activeTags ? " (" + activeTags + ")" : " (вся выборка)"}.`);
      return;
    }
    const rows = filteredSessions();
    if (!rows.length) { toast("Нет сессий для массового экспорта"); return; }
    let blob, name;
    const suffix = subj ? subj : (f.group_type || f.cohort_arm || "all");
    if (kind === "json") {
      blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), subject_id_filter: subj || null, filters: f, sessions_count: rows.length, sessions: rows }, null, 2)], { type: "application/json" });
      name = `jagli_lab_export_${suffix}.json`;
    } else {
      const head = [
        "session_id", "subject_id", "group_type", "is_waitlist", "cohort_arm", "format_mode",
        "level_id", "step_code", "visit_code", "waitlist_phase", "session_format",
        "probe_type", "adaptation_mode", "siteswap_pattern", "mastery_decision", "safety_note",
        "instructor_override", "instructor_note", "target_balls",
        "signal_source", "throws", "catches", "drops", "catch_rate_pct", "symmetry_pct", "rhythm_pct",
        "technique_index", "elbow_angle_left_deg", "elbow_angle_right_deg",
        "normalized_jerk", "ldlj", "sparc", "cycle_wrist_nj_left", "cycle_wrist_nj_right",
        "nmj_asymmetry_pct", "l3_best_streak", "l3_achieved", "baevsky_si_pre", "baevsky_si_post", "started_at",
      ].join(",") + "\n";
      const lines = rows.map((s) => {
        const p = state.participants.find((x) => x.subject_id === s.subject_id) || {};
        const q12 = sessionQ1Q2(s);
        return [
          s.id, s.subject_id, sessionGroupType(s), p.is_waitlist ?? s.is_waitlist ?? 0,
          sessionCohortArm(s), p.format_mode ?? s.format_mode ?? "offline",
          s.level_id, s.step_code ?? "", s.visit_code ?? "training", s.waitlist_phase ?? "",
          s.session_format ?? p.format_mode ?? "offline",
          s.probe_type ?? "training", s.adaptation_mode ?? "standard", s.siteswap_pattern ?? "",
          s.mastery_decision ?? (s.instructor_override ? "passed" : "in_progress"), s.safety_note ?? "",
          s.instructor_override ? 1 : 0, s.instructor_note ?? "", s.target_balls ?? "",
          s.signal_source ?? "", s.throws ?? "", s.catches ?? "", s.drops ?? "", sessionCatchRate(s) ?? "",
          s.symmetry_pct ?? "", s.rhythm_pct ?? "", s.technique_index ?? "", s.elbow_angle_left_deg ?? "",
          s.elbow_angle_right_deg ?? "", s.normalized_jerk ?? "", s.ldlj ?? "", s.sparc ?? "", q12.cycle_wrist_nj_left ?? "",
          q12.cycle_wrist_nj_right ?? "", q12.nmj_asymmetry_pct ?? "",
          q12.l3_best_streak ?? "", q12.l3_achieved ?? "", s.baevsky_si_pre ?? "", s.baevsky_si_post ?? "", s.started_at ?? "",
        ].map(csvCell).join(",");
      });
      blob = new Blob(["\ufeff" + head + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      name = `jagli_lab_export_${suffix}.csv`;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    URL.revokeObjectURL(a.href);
    toast(`Массовый экспорт ${kind.toUpperCase()} (${rows.length} сесс.)`);
  }

  if ($("btnExportAllCsv")) $("btnExportAllCsv").addEventListener("click", () => exportAll("csv"));
  if ($("btnExportAllJson")) $("btnExportAllJson").addEventListener("click", () => exportAll("json"));
  if ($("btnExportCohortAnalytics")) {
    $("btnExportCohortAnalytics").addEventListener("click", () => {
      const f = activeResearchFilters();
      if (state.online) {
        window.open(withAuthQuery("/api/analytics/cohorts", {
          group_type: f.group_type || null,
          cohort_arm: f.cohort_arm || null,
          probe_type: f.probe_type || null,
        }), "_blank");
        toast("Открыта сводка когорт Q1–Q4 (JSON)");
        return;
      }
      const { parts, rows, actReady, wlReady } = computeLocalCohortAnalytics(f);
      const visitOrder = ["T0", "T_mid", "T1", "T2", "T1_post", "T2_post", "training"];
      const armsByVisit = { active: {}, waitlist: {} };
      ["active", "waitlist"].forEach((arm) => {
        visitOrder.forEach((vc) => {
          const b = rows.filter((s) => sessionCohortArm(s) === arm && sessionEffectiveVisit(s) === vc);
          armsByVisit[arm][vc] = {
            participants_n: new Set(b.map((s) => s.subject_id)).size,
            sessions_n: b.length,
            catch_rate_pct_mean: participantMean(b, sessionCatchRate),
            normalized_jerk_mean: participantMean(b, (s) => s.normalized_jerk),
            symmetry_pct_mean: participantMean(b, (s) => s.symmetry_pct),
          };
        });
      });
      const blob = new Blob([JSON.stringify({
        canon_ref: "ROMAN-20261204-001",
        exported_at: new Date().toISOString(),
        filters: f,
        canonical_sample: {
          total_target: 180,
          waitlist_target_range: [36, 45],
          enrolled_total: parts.length,
          enrolled_active: parts.filter((p) => (p.cohort_arm || (Number(p.is_waitlist) === 1 ? "waitlist" : "active")) === "active").length,
          enrolled_waitlist: parts.filter((p) => (p.cohort_arm || (Number(p.is_waitlist) === 1 ? "waitlist" : "active")) === "waitlist").length,
        },
        arms_by_visit: armsByVisit,
        january_2028_cutoff_ready: {
          active_t0_t1_t2_complete_n: actReady,
          waitlist_t0_t1_control_complete_n: wlReady,
        },
        sessions_count: rows.length,
      }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "jagli_cohort_analytics.json"; a.click();
      URL.revokeObjectURL(a.href);
      toast("Сводка когорт Q1–Q4 сохранена (оффлайн JSON)");
    });
  }
  if ($("btnExportCsv")) $("btnExportCsv").addEventListener("click", () => exportSession("csv"));
  if ($("btnExportJson")) $("btnExportJson").addEventListener("click", () => exportSession("json"));
  if ($("btnPrintReport")) $("btnPrintReport").addEventListener("click", () => window.print());

  if ($("btnParticipantReport")) {
    $("btnParticipantReport").addEventListener("click", () => {
      if (!state.online) {
        toast("Детальный протокол генерируется бэкендом SQLite. В оффлайн-режиме открывается стандартное окно печати.");
        window.print();
        return;
      }
      const subj = $("filterSubjectSelect")?.value || state.activeSubject || "SUBJ-001";
      window.open(withAuthQuery(`/api/participants/${encodeURIComponent(subj)}/report`), "_blank");
    });
  }

  if ($("btnResearchMode")) {
    $("btnResearchMode").addEventListener("click", () => {
      applyResearchMode(!state.researchMode);
      toast(state.researchMode ? "Режим исследования: симуляции отключены" : "Режим демо: симуляции включены");
    });
  }

  // ---------- Вкладка 5: ИИ, массивы данных и дистилляция ----------
  async function renderMlTab() {
    let info = null;
    if (state.online) {
      try { info = await api("/api/ml/status"); } catch (e) { /* fallback */ }
    }
    if (!info) {
      info = {
        hardware: { gpu: "RTX 3060 12 GB", pipeline_fps: "79 FPS" },
        models: [
          { name: "juggling_prop_net.pt", size_kb: 349.2, role: "Student-детектор мячей (TorchScript, ~166 FPS)" },
          { name: "juggling_prop_net.pth", size_kb: 283.5, role: "Веса Student-сети (PyTorch)" },
          { name: "hand_landmarker.task", size_kb: 7635.8, role: "Трекинг кистей (MediaPipe 30 Гц)" },
          { name: "pose_landmarker.task", size_kb: 5642.3, role: "Трекинг скелета (MediaPipe Pose)" },
        ],
        datasets: {
          juggling_events: state.sessions.reduce((s, x) => s + (x.throws || 0), 0),
          ingested_videos: 0,
        },
        distillation: { status: "Конвейер готов • ожидание видео Ромы (T-24)" },
      };
    }
    if ($("mlGpu")) $("mlGpu").textContent = (info.hardware?.gpu || "RTX 3060").replace("NVIDIA GeForce ", "");
    if ($("mlFps")) {
      const fpsMatch = String(info.hardware?.pipeline_fps || "79 FPS").match(/\d+(?:[.,]\d+)?\s*FPS/i);
      $("mlFps").textContent = fpsMatch ? fpsMatch[0] : "79 FPS";
    }
    if ($("mlEventsCount")) $("mlEventsCount").textContent = String(info.datasets?.juggling_events ?? 0);
    if ($("mlVideosCount")) $("mlVideosCount").textContent = String(info.datasets?.ingested_videos ?? 0);
    if ($("mlDistillStatus")) $("mlDistillStatus").textContent = info.distillation?.status || "Конвейер готов";

    const tbody = $("mlModelsTableBody");
    if (tbody) {
      tbody.innerHTML = "";
      (info.models || []).forEach((m) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td><code></code></td><td></td><td></td>`;
        tr.querySelector("code").textContent = m.name;
        tr.children[1].textContent = m.size_kb >= 1024 ? (m.size_kb / 1024).toFixed(1) + " МБ" : m.size_kb + " КБ";
        tr.children[2].textContent = m.role;
        tbody.appendChild(tr);
      });
    }
    renderChartDistill();
  }

  function renderChartDistill() {
    const c = $("chartDistill");
    if (!c) return;
    const g = c.getContext("2d");
    const w = c.width, h = c.height;
    const { padL, padR, padT, padB } = drawChartGrid(g, w, h, 100, "%");
    const items = [
      { name: "Color HSV", acc: 68, fps: 207, col: "#64748b" },
      { name: "Student (синт.)", acc: 72, fps: 166, col: "#f59e0b" },
      { name: "Teacher (GPU)", acc: 96, fps: 28, col: "#818cf8" },
      { name: "Student (дистил.)", acc: 93, fps: 166, col: "#14b8a6" },
    ];
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const gw = plotW / items.length;
    const bw = Math.min(46, gw * 0.45);
    items.forEach((it, i) => {
      const cx = padL + i * gw + gw / 2;
      const bh = (it.acc / 100) * plotH;
      const y0 = padT + plotH - bh;
      g.fillStyle = it.col;
      g.fillRect(cx - bw / 2, y0, bw, bh);
      g.fillStyle = "#f8fafc"; g.font = "bold 11px sans-serif";
      g.fillText(`${it.acc}%`, cx - 13, y0 - 16);
      g.fillStyle = "#94a3b8"; g.font = "10px sans-serif";
      g.fillText(`${it.fps} FPS`, cx - 18, y0 - 4);
      g.fillStyle = "#cbd5e1"; g.font = "10px sans-serif";
      g.fillText(it.name, cx - 34, h - 10);
    });
    g.fillStyle = "#14b8a6"; g.font = "bold 11px sans-serif";
    g.fillText("Цель дистилляции: точность Учителя (~93% mAP) на скорости Ученика (166 FPS)", padL, 15);
  }

  if ($("btnRefreshMl")) {
    $("btnRefreshMl").addEventListener("click", async () => {
      await renderMlTab();
      toast("Статус моделей и массивов обновлён с сервера");
    });
  }

  return {
    sessionReaction, sessionCatchRate, activeResearchFilters, filteredSessions, formatSessionStepLabel,
    renderKpis, renderCohortMatrix, renderFilter, renderSessionsTable,
    renderChartProgress, renderChartCognitive, renderNeo4dProgress, renderResearch,
    renderMlTab, renderChartDistill, exportSession, exportAll,
  };
}
