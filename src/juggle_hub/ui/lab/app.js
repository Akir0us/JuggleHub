/* Jagli_Lab — логика интерфейса беты (T-09). Работает с FastAPI-бэкендом или автономно (localStorage). */
"use strict";

// ---------- Утилиты ----------
const $ = (id) => document.getElementById(id);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const API = location.protocol.startsWith("http") ? "" : null;
// Модули НЕЙРОКУ (src/frontend/modules/bootstrap.js, Волны 1, 3, 5)
const _NM = (typeof window !== "undefined" && window.NeurokuModules) || {};
const GROUPS = _NM.curriculum?.GROUPS || {
  G1_norm: "G1 — Норма / студенты", G2_light: "G2 — Лёгкие нарушения",
  G3a_kids_ovz: "G3а — Дети с ОВЗ", G3b_adults_svo: "G3б — Взрослые / СВО",
  rehab_oda: "Адаптивная моторика ОДА", svo: "СВО (координация)", adhd: "Когнитивный фокус (арх.)", control: "Контрольная",
};
const POS = _NM.curriculum?.POS || { standing: "Стоя", sitting: "Сидя" };
const FORMAT_MODES = _NM.curriculum?.FORMAT_MODES || { offline: "Очно", online: "Онлайн" };
const VISIT_LABELS = _NM.curriculum?.VISIT_LABELS || { training: "Трен.", T0: "T0", T1: "T1", T2: "T2" };
const CURRICULUM_STEPS = _NM.curriculum?.CURRICULUM_STEPS || [
  { code: "L1", order: 1, balls: 1, bpm: 70, siteswap: "30020", short: "Образ", title: "L1 — Моторный образ", goal: "", advance: "", adapt: "", manualCheck: true, voiceKey: "step_l1", voiceText: "Ступень один." },
  { code: "L2", order: 2, balls: 1, bpm: 80, siteswap: "300", short: "1м·90°", title: "L2 — 1 мяч", goal: "", advance: "", adapt: "", manualCheck: false, voiceKey: "step_l2", voiceText: "Ступень два." },
  { code: "L3", order: 3, balls: 1, bpm: 80, siteswap: "300", short: "Хлопки", title: "L3 — Хлопки", goal: "", advance: "", adapt: "", manualCheck: true, voiceKey: "step_l3", voiceText: "Ступень три." },
  { code: "L4", order: 4, balls: 1, bpm: 85, siteswap: "300", short: "XY · ∞", title: "L4 — Плоскость XY", goal: "", advance: "", adapt: "", manualCheck: false, voiceKey: "step_l4", voiceText: "Ступень четыре." },
  { code: "L5", order: 5, balls: 1, bpm: 85, siteswap: "30020", short: "Баланс", title: "L5 — Баланс", goal: "", advance: "", adapt: "", manualCheck: true, voiceKey: "step_l5", voiceText: "Ступень пять." },
  { code: "L6", order: 6, balls: 1, bpm: 90, siteswap: "300", short: "Перехват", title: "L6 — Перехват", goal: "", advance: "", adapt: "", manualCheck: false, voiceKey: "step_l6", voiceText: "Ступень шесть." },
  { code: "L7", order: 7, balls: 2, bpm: 100, siteswap: "330", short: "2м·Ритм", title: "L7 — 2 мяча", goal: "", advance: "", adapt: "", manualCheck: false, voiceKey: "step_l7", voiceText: "Ступень семь." },
  { code: "L8", order: 8, balls: 2, bpm: 105, siteswap: "40", short: "2 из 1", title: "L8 — 2 из 1 руки", goal: "", advance: "", adapt: "", manualCheck: true, voiceKey: "step_l8", voiceText: "Ступень восемь." },
  { code: "L9", order: 9, balls: 3, bpm: 120, siteswap: "333", short: "Каскад", title: "L9 — Каскад 3 мячами", goal: "", advance: "", adapt: "", manualCheck: false, voiceKey: "step_l9", voiceText: "Ступень девять." },
];
const CURRICULUM_BY_CODE = _NM.curriculum?.CURRICULUM_BY_CODE || Object.fromEntries(CURRICULUM_STEPS.map((s) => [s.code, s]));

function currentStep() {
  const raw = String($("selectLevel")?.value || "L9").trim().toUpperCase();
  if (CURRICULUM_BY_CODE[raw]) return CURRICULUM_BY_CODE[raw];
  const num = parseInt(raw, 10);
  if (num >= 1 && num <= 9) return CURRICULUM_STEPS[num - 1];
  return CURRICULUM_BY_CODE.L9;
}
function currentStepCode() { return currentStep().code; }
function currentLevel() { return currentStep().order; }
function currentTargetBalls() { return currentStep().balls; }
function currentSessionProtocolMeta() {
  const st = currentStep();
  const activeP = state.participants.find((x) => x.subject_id === state.activeSubject);
  const visit = $("selectVisit")?.value || "training";
  const chkOk = Boolean($("chkInstructorPass")?.checked);
  const selMastery = $("selectMastery")?.value || (chkOk ? "passed" : "in_progress");
  const masteryDecision = (selMastery === "in_progress" && chkOk) ? "passed" : selMastery;
  const isWl = Boolean(activeP && (activeP.cohort_arm === "waitlist" || activeP.is_waitlist));
  let wlPhase = null;
  if (isWl) {
    if (visit === "T1_post" || visit === "T2_post") wlPhase = "post_course_training";
    else if (visit === "T0" || visit === "T_mid" || visit === "T1") wlPhase = "control_period";
  }
  let activeSiteswap = st.siteswap || "333";
  if (st.code === "L9") {
    const rawSs = String($("siteswapInput")?.value || "").trim();
    const animPat = (typeof ssAnim !== "undefined" && ssAnim?.pattern) ? String(ssAnim.pattern) : "";
    activeSiteswap = (rawSs || animPat || activeSiteswap).slice(0, 32);
  }
  return {
    level_id: st.order,
    step_code: st.code,
    target_balls: st.balls,
    visit_code: visit,
    waitlist_phase: wlPhase,
    session_format: activeP?.format_mode || "offline",
    probe_type: $("selectProbeType")?.value || "training",
    adaptation_mode: $("selectAdaptation")?.value || "standard",
    siteswap_pattern: activeSiteswap,
    mastery_decision: masteryDecision,
    safety_note: String($("inputSafetyNote")?.value || "").trim().slice(0, 240),
    instructor_override: masteryDecision !== "in_progress" || chkOk,
  };
}
const fmtMs = (v) => (v == null || isNaN(v) ? "—" : Math.round(v) + " мс");
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toast(msg) {
  const el = $("toastNotification");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3200);
}

// ---------- Состояние ----------
const LS_KEY = "jagli_lab_state_v1";
const TOKEN_KEY = "jagli_api_token";
const ACTIVE_SUBJECT_KEY = "jagli_active_subject";
const INITIAL_URL_SUBJECT = (() => {
  try {
    const raw = (new URLSearchParams(location.search).get("subject_id") || "").trim().toUpperCase();
    return /^[A-Z0-9_-]{3,32}$/.test(raw) ? raw : "";
  } catch (e) { return ""; }
})();
const INITIAL_SAVED_SUBJECT = (() => {
  try {
    const raw = (localStorage.getItem(ACTIVE_SUBJECT_KEY) || "").trim().toUpperCase();
    return /^[A-Z0-9_-]{3,32}$/.test(raw) ? raw : "";
  } catch (e) { return ""; }
})();
const state = {
  online: false,
  tokenRequired: false,
  researchMode: false,
  participants: [],
  sessions: [],
  activeSubject: INITIAL_URL_SUBJECT || INITIAL_SAVED_SUBJECT || "SUBJ-001",
  current: null, // { id, results: { pre: {reaction, stroop, ...}, post: {...} } }
  phase: "pre",
};

function syncNeoMatrixLinks(subjectId) {
  const subj = String(subjectId || state.activeSubject || "SUBJ-001").trim() || "SUBJ-001";
  try { localStorage.setItem(ACTIVE_SUBJECT_KEY, subj); } catch (e) { /* ignore */ }
  const href = `neo_matrix.html?subject_id=${encodeURIComponent(subj)}`;
  $$('a[data-neo-link="1"], a[href^="neo_matrix.html"]').forEach((a) => {
    if (a.id === "btnOpenNeoForSubj") return;
    a.href = href;
  });
}

function getApiToken() {
  try { return (sessionStorage.getItem(TOKEN_KEY) || "").trim(); } catch (e) { return ""; }
}
function setApiToken(tok) {
  const clean = String(tok || "").trim();
  try {
    if (clean) sessionStorage.setItem(TOKEN_KEY, clean);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch (e) { /* пусто */ }
}
function getActiveSessionId() {
  return state.current && state.current.id != null ? String(state.current.id) : null;
}
function withAuthQuery(path, params = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  }
  const tok = getApiToken();
  if (tok) q.set("token", tok);
  const qs = q.toString();
  return qs ? `${path}${path.includes("?") ? "&" : "?"}${qs}` : path;
}
function updateAuthButton() {
  const btn = $("btnAuthToken");
  if (!btn) return;
  btn.classList.toggle("hidden", !state.tokenRequired);
  btn.title = getApiToken()
    ? "Токен API активен (нажмите, чтобы сменить JAGLI_API_TOKEN)"
    : "Требуется токен доступа API (JAGLI_API_TOKEN)";
}
function showTokenModal(errMsg = "") {
  const modal = $("tokenModal");
  if (!modal) return;
  if (typeof hideSplash === "function") hideSplash();
  const errEl = $("tokenError");
  if (errEl) {
    errEl.textContent = errMsg;
    errEl.classList.toggle("hidden", !errMsg);
  }
  const inp = $("tokenInput");
  if (inp) inp.value = getApiToken();
  modal.classList.remove("hidden");
  if (inp) setTimeout(() => inp.focus(), 30);
}
function hideTokenModal() {
  const modal = $("tokenModal");
  if (modal) modal.classList.add("hidden");
  const errEl = $("tokenError");
  if (errEl) { errEl.textContent = ""; errEl.classList.add("hidden"); }
}
function broadcastStudioContext() {
  if (typeof studioChannel !== "undefined" && studioChannel) {
    studioChannel.postMessage({
      type: "sync_context",
      token: getApiToken(),
      session_id: getActiveSessionId(),
    });
  }
}
function syncTelemetrySession() {
  broadcastStudioContext();
  if (state.online && typeof connectTelemetryWS === "function") {
    connectTelemetryWS(true);
  }
}

// Читаем ?token= из URL при открытии, сохраняем в sessionStorage и очищаем параметр из строки адреса
(() => {
  const qs = new URLSearchParams(location.search);
  const t = qs.get("token");
  if (t) {
    setApiToken(t);
    qs.delete("token");
    const clean = qs.toString() ? `${location.pathname}?${qs.toString()}` : location.pathname;
    try { history.replaceState(null, "", clean); } catch (e) { /* пусто */ }
  }
})();

function applyResearchMode(enabled) {
  state.researchMode = Boolean(enabled);
  try { localStorage.setItem("jagli_research_mode", state.researchMode ? "1" : "0"); } catch (e) { /* ignore */ }
  const b = $("btnResearchMode");
  if (b) {
    b.classList.toggle("btn-research-on", state.researchMode);
    b.textContent = state.researchMode ? "🔬 Протокол: Исследование" : "🔬 Протокол: Демо";
    b.title = state.researchMode
      ? "Включен строгий научный протокол: симуляции датчиков отключены, сохраняются только валидированные данные"
      : "Включен демонстрационный режим: фоновые симуляции включены для наглядности";
  }
  if (state.researchMode) {
    stopTelemetrySim();
    const badge = $("wsSensorBadge");
    if (badge && (!tele.ws || tele.ws.readyState !== WebSocket.OPEN)) {
      badge.textContent = "Исследование: ожидание ЭЭГ/датчиков";
    }
  } else if (!tele.ws || tele.ws.readyState !== WebSocket.OPEN) {
    startTelemetrySim();
  }
}

function seedLocal() {
  const now = new Date().toISOString();
  const p = [
    { subject_id: "SUBJ-001", group_type: "G3b_adults_svo", position: "sitting", age_range: "35-44", consent: 1, is_waitlist: 0, format_mode: "offline", created_at: now },
    { subject_id: "SUBJ-002", group_type: "G2_light", position: "standing", age_range: "25-34", consent: 1, is_waitlist: 0, format_mode: "offline", created_at: now },
    { subject_id: "SUBJ-003", group_type: "G1_norm", position: "standing", age_range: "18-24", consent: 1, is_waitlist: 0, format_mode: "offline", created_at: now },
  ];
  const mk = (id, subj, code, visit, adapt, d, t, c, sym, rh, tech, pre, post) => {
    const st = CURRICULUM_BY_CODE[code] || CURRICULUM_BY_CODE.L2;
    return {
      id, subject_id: subj, level_id: st.order, step_code: st.code, visit_code: visit, adaptation_mode: adapt,
      instructor_override: 0, target_balls: st.balls, started_at: d, ended_at: d,
      throws: t, catches: c, drops: t - c, symmetry_pct: sym, rhythm_pct: rh, apex_height_norm: 0.7, technique_index: tech,
      cognitive_tests: [
        { phase: "pre", test_type: "reaction", mean_rt_ms: pre, accuracy_pct: 100 },
        { phase: "post", test_type: "reaction", mean_rt_ms: post, accuracy_pct: 100 },
      ],
    };
  };
  return {
    participants: p,
    sessions: [
      mk(1, "SUBJ-001", "L2", "T0", "seated_orthosis", "2026-11-15T10:00:00Z", 36, 30, 71, 68.5, 66, 412, 384),
      mk(2, "SUBJ-001", "L3", "training", "silent_touch", "2026-11-18T10:00:00Z", 52, 47, 79.4, 76.2, 75, 389, 351),
      mk(3, "SUBJ-002", "L7", "T0", "standard", "2026-11-17T14:00:00Z", 64, 59, 84.5, 81, 82, 318, 286),
      mk(4, "SUBJ-003", "L9", "T0", "standard", "2026-11-19T16:30:00Z", 110, 106, 92.1, 90.4, 91, 265, 241),
    ],
  };
}

function loadLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY));
    if (raw && raw.participants) return raw;
  } catch (e) { /* пусто */ }
  const s = seedLocal();
  localStorage.setItem(LS_KEY, JSON.stringify(s));
  return s;
}
function saveLocal(force = false) {
  if (state.online && !force) return;
  localStorage.setItem(LS_KEY, JSON.stringify({ participants: state.participants, sessions: state.sessions }));
}

async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  const tok = getApiToken();
  if (tok) headers["X-API-Token"] = tok;
  const res = await fetch(API + path, {
    ...opts,
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    let detail = "HTTP " + res.status;
    try {
      const errBody = await res.json();
      if (errBody && errBody.detail) detail = String(errBody.detail);
    } catch (e) { /* текстовый ответ */ }
    if (res.status === 401) {
      state.tokenRequired = true;
      updateAuthButton();
      showTokenModal(detail);
    }
    const err = new Error(detail);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function syncAuthRole() {
  try {
    const auth = await api("/api/auth/status");
    state.tokenRequired = Boolean(auth && auth.token_required);
    if (state.tokenRequired && !auth.role) {
      state.role = null;
      state.permissions = {};
    } else {
      state.role = auth?.role || "researcher";
      state.permissions = auth?.permissions || null;
      if (_NM.rbac) {
        const roleInfo = _NM.rbac.resolvePermissions(state.role, state.permissions);
        _NM.rbac.applyRbacToDom(roleInfo);
        const curTab = document.querySelector(".nav-btn.active")?.dataset.tab;
        if (
          (curTab === "research" && !roleInfo.permissions.can_view_research_cabinet) ||
          (curTab === "ml" && !roleInfo.permissions.can_view_ml)
        ) {
          showTab("training");
        }
      }
    }
    return auth;
  } catch (e) {
    state.tokenRequired = false;
    return null;
  }
}

async function initBackend() {
  if (API !== null) {
    try {
      const h = await api("/api/health");
      if (h.status === "ok") state.online = true;
    } catch (e) { state.online = false; }
  }
  const badge = $("backendStatus");
  if (state.online) {
    await syncAuthRole();
    updateAuthButton();

    if (state.tokenRequired && !getApiToken()) {
      badge.className = "pill pill-warn";
      badge.textContent = "🔐 Нужен токен";
      const s = loadLocal();
      state.participants = s.participants;
      state.sessions = s.sessions;
      renderAll();
      showTokenModal();
      return;
    }
    try {
      await refreshData();
      hideTokenModal();
      badge.className = "pill pill-ok";
      badge.textContent = "● SQLite";
      connectTelemetryWS(true);
      broadcastStudioContext();
      try {
        const lslSt = await api("/api/lsl/status");
        const pill = $("lslStatusPill");
        if (pill && lslSt) {
          pill.textContent = lslSt.pylsl_active
            ? `🟢 LSL: ${lslSt.stream_name} + JSONL`
            : `🟡 LSL: markers.jsonl fallback (${lslSt.emitted_count} марк.)`;
        }
      } catch (_) {}
      // Подтягиваем сохранённые примагниченные мячи после перезапуска
      try {
        const stCv = await api("/api/cv/status");
        if (stCv && Array.isArray(stCv.calibrated_balls) && typeof syncCalibratedBalls === "function") {
          syncCalibratedBalls(stCv.calibrated_balls, stCv.keep_presets);
        }
        if (stCv && stCv.capture_zone && typeof applyCaptureZoneMain === "function") {
          applyCaptureZoneMain(stCv.capture_zone, false);
        }
      } catch (e) { /* CV не запущен или ошибка опроса */ }
    } catch (e) {
      if (e && e.status === 401) {
        badge.className = "pill pill-warn";
        badge.textContent = "🔐 Ошибка токена";
        return;
      }
      badge.className = "pill pill-warn";
      badge.textContent = "● Ошибка API";
      toast("Ошибка загрузки данных с сервера: " + e.message);
    }
  } else {
    badge.className = "pill pill-warn";
    badge.textContent = "● Автономно";
    const s = loadLocal();
    state.participants = s.participants;
    state.sessions = s.sessions;
  }
  renderAll();
}

async function refreshData() {
  if (!state.online) return;
  state.participants = await api("/api/participants");
  if (!state.permissions || state.permissions.can_bulk_export !== false) {
    try {
      const exp = await api("/api/export/json");
      if (exp && Array.isArray(exp.sessions)) {
        state.sessions = exp.sessions.slice().reverse();
        return;
      }
    } catch (e) {
      if (e && e.status === 401) throw e;
    }
  }
  state.sessions = await api("/api/sessions");
}

if ($("btnAuthToken")) {
  $("btnAuthToken").addEventListener("click", () => showTokenModal(""));
}
if ($("btnTokenCancel")) {
  $("btnTokenCancel").addEventListener("click", () => {
    hideTokenModal();
    toast("Работа без токена: защищённые API-запросы недоступны.");
  });
}
if ($("tokenForm")) {
  $("tokenForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tok = ($("tokenInput")?.value || "").trim();
    if (!tok) return;
    setApiToken(tok);
    try {
      const auth = await syncAuthRole();
      if (auth && auth.token_required && !auth.role) {
        throw new Error("Неверный токен доступа.");
      }
      await refreshData();
      hideTokenModal();
      updateAuthButton();
      const badge = $("backendStatus");
      if (badge) { badge.className = "pill pill-ok"; badge.textContent = "● SQLite"; }
      connectTelemetryWS(true);
      broadcastStudioContext();
      try {
        const stCv = await api("/api/cv/status");
        if (stCv && Array.isArray(stCv.calibrated_balls) && typeof syncCalibratedBalls === "function") {
          syncCalibratedBalls(stCv.calibrated_balls, stCv.keep_presets);
        }
        if (stCv && stCv.capture_zone && typeof applyCaptureZoneMain === "function") {
          applyCaptureZoneMain(stCv.capture_zone, false);
        }
      } catch (err) { /* ignore */ }
      renderAll();
      toast("Токен принят, подключение к серверу активно.");
    } catch (err) {
      showTokenModal(err.message || "Неверный токен доступа.");
    }
  });
}

// ---------- Навигация и тема ----------
function showTab(name) {
  $$(".nav-btn").forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on);
  });
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
  if (name === "training" && window.Neuroku3D) {
    if (typeof syncStageLayout === "function") syncStageLayout();
    else window.Neuroku3D.setActive(train.mode === "sim");
    requestAnimationFrame(() => window.Neuroku3D.resize());
  }
  if (name === "research") renderResearch();
  if (name === "ml") renderMlTab();
  if (typeof updateStepper === "function") updateStepper();
}
$$(".nav-btn").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $("themeToggle").textContent = t === "dark" ? "☀️" : "🌙";
  localStorage.setItem("jagli_theme", t);
}
$("themeToggle").addEventListener("click", () =>
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
applyTheme(localStorage.getItem("jagli_theme") || "dark");

// ---------- Участники ----------
function subjectMeta(p) {
  const parts = [GROUPS[p.group_type] || p.group_type, POS[p.position] || p.position, p.age_range];
  if (p.format_mode === "online") parts.push(FORMAT_MODES.online);
  if (p.is_waitlist) parts.push("Wait-list");
  return parts.join(" • ");
}

function renderParticipants() {
  const list = $("participantsList");
  list.innerHTML = "";
  state.participants.forEach((p) => {
    const n = state.sessions.filter((s) => s.subject_id === p.subject_id).length;
    const el = document.createElement("div");
    el.className = "participant-item" + (p.subject_id === state.activeSubject ? " selected" : "");
    el.innerHTML = `<div><div class="participant-title"></div><div class="muted"></div></div><span class="pill pill-info"></span>`;
    el.querySelector(".participant-title").textContent = p.subject_id;
    el.querySelector(".muted").textContent = subjectMeta(p);
    el.querySelector(".pill").textContent = n + " сесс.";
    el.addEventListener("click", () => selectSubject(p.subject_id));
    list.appendChild(el);
  });
  const p = state.participants.find((x) => x.subject_id === state.activeSubject) || state.participants[0];
  if (p) {
    state.activeSubject = p.subject_id;
    $("activeSubjectCode").textContent = p.subject_id;
    $("activeSubjectMeta").textContent = subjectMeta(p);
    $("cognitiveSubjectBadge").textContent = p.subject_id;
  }
  syncNeoMatrixLinks(state.activeSubject);
}

function selectSubject(id) {
  if (state.activeSubject !== id && (train.running || train.events.length || savingSession)) {
    toast("Сначала сохраните текущую тренировку.");
    return;
  }
  if (state.activeSubject !== id) {
    state.current = null;
    syncTelemetrySession();
  }
  state.activeSubject = id;
  syncNeoMatrixLinks(id);
  if (typeof postureUserOverride !== "undefined") postureUserOverride = null;
  renderParticipants();
  renderDelta();
  const activeP = state.participants.find((x) => x.subject_id === id);
  if (activeP && $("selectAdaptation")) {
    if (activeP.position === "sitting") $("selectAdaptation").value = "seated_orthosis";
    else if (activeP.group_type === "G3b_adults_svo" || activeP.group_type === "svo") $("selectAdaptation").value = "silent_touch";
    else $("selectAdaptation").value = "standard";
  }
  if (typeof renderLevelPanel === "function") renderLevelPanel();
  if (typeof sync3DInstructor === "function") sync3DInstructor(false);
  if (typeof syncManualMotorUI === "function") syncManualMotorUI();
  if (typeof updateStepper === "function") updateStepper();
  toast("Выбран участник " + id);
}

$("participantForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("inputSubjectId").value.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(id)) { toast("Код: латиница/цифры, без ФИО (например SUBJ-004)"); return; }
  const data = {
    subject_id: id,
    group_type: $("inputGroup").value,
    position: $("inputPosition").value,
    age_range: $("inputAgeRange").value,
    format_mode: $("inputFormatMode")?.value || "offline",
    is_waitlist: Boolean($("inputWaitlist")?.checked),
    cohort_arm: $("inputWaitlist")?.checked ? "waitlist" : "active",
    consent: $("inputConsent").checked,
  };
  try {
    if (state.online) {
      await api("/api/participants", { method: "POST", body: data });
      await refreshData();
    } else {
      if (state.participants.some((p) => p.subject_id === id)) {
        toast(`Участник ${id} уже существует — перезапись запрещена для сохранности истории.`);
        return;
      }
      state.participants.unshift({ ...data, consent: 1, is_waitlist: data.is_waitlist ? 1 : 0, created_at: new Date().toISOString() });
      saveLocal();
    }
    $("inputSubjectId").value = "";
    if ($("inputWaitlist")) $("inputWaitlist").checked = false;
    selectSubject(id);
  } catch (err) { toast("Не удалось сохранить профиль: " + err.message); }
});

// ---------- Сессия ----------
async function ensureSession() {
  if (state.current) return state.current;
  const proto = currentSessionProtocolMeta();
  const sigInit = train.mode === "cam" ? "camera" : (train.mode === "cv" ? "synthetic" : "sim");
  let s;
  if (state.online) {
    s = await api("/api/sessions", { method: "POST", body: { subject_id: state.activeSubject, ...proto, signal_source: sigInit } });
  } else {
    const id = state.sessions.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    s = { id, subject_id: state.activeSubject, ...proto, signal_source: sigInit, started_at: new Date().toISOString(),
      throws: 0, catches: 0, drops: 0, symmetry_pct: null, rhythm_pct: null, apex_height_norm: null, technique_index: null, cognitive_tests: [] };
    state.sessions.unshift(s);
    saveLocal();
  }
  state.current = { id: s.id, remote: state.online, results: { pre: {}, post: {} } };
  syncTelemetrySession();
  return state.current;
}

async function saveCognitive(testType, meanRt, acc, trials) {
  const cur = await ensureSession();
  cur.results[state.phase][testType] = { mean_rt_ms: meanRt, accuracy_pct: acc, raw_trials: trials };
  const rec = { phase: state.phase, test_type: testType, mean_rt_ms: meanRt, accuracy_pct: acc, raw_trials: trials };
  try {
    if (state.online) {
      await api(`/api/sessions/${cur.id}/cognitive`, { method: "POST", body: rec });
      refreshData().then(() => {
        const activeTab = document.querySelector(".nav-btn.active")?.dataset.tab;
        if (activeTab === "research") renderResearch();
      }).catch(() => {});
    } else {
      const s = state.sessions.find((x) => x.id === cur.id);
      if (s) {
        s.cognitive_tests = s.cognitive_tests.filter((t) => !(t.phase === rec.phase && t.test_type === testType));
        s.cognitive_tests.push({ phase: rec.phase, test_type: testType, mean_rt_ms: meanRt, accuracy_pct: acc, raw_trials: trials });
        saveLocal();
      }
    }
  } catch (err) { toast("Ошибка сохранения теста: " + err.message); }
  renderDelta();
  if (typeof syncManualMotorUI === "function") syncManualMotorUI();
  if (typeof updateStepper === "function") updateStepper();
}

$("btnStartProtocol").addEventListener("click", async () => {
  if (train.running || train.events.length || savingSession) { toast("Сначала сохраните текущую тренировку."); return; }
  state.current = null;
  await ensureSession();
  setPhase("pre");
  showTab("cognitive");
  toast("Сессия начата. Пройдите тесты ДО тренировки.");
});
if ($("btnQuickDemo")) {
  $("btnQuickDemo").addEventListener("click", async () => {
    if (train.running || train.events.length || savingSession) { toast("Сначала сохраните текущую тренировку."); return; }
    state.current = null;
    await ensureSession();
    showTab("training");
    if (state.online) {
      $("btnModeCv").click();
      toast("Демо-режим (T-32): запущен живой CV-конвейер без камеры. Нажмите «Сохранить» для перехода к тестам и кабинету.");
    } else {
      $("btnModeSim").click();
      if (!train.running) await startTraining();
      toast("Автономное демо (T-32): стикмен-инструктор и симуляция метрик запущены.");
    }
  });
}
$("btnGoTraining").addEventListener("click", () => showTab("training"));
$$(".step-pill[data-goto-tab]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const tab = btn.dataset.gotoTab;
    const ph = btn.dataset.gotoPhase;
    if (ph) {
      await ensureSession();
      setPhase(ph);
    }
    if (tab) showTab(tab);
  });
});

// ---------- Когнитивные и моторные тесты (делегировано в modules/cognitive_ui.js) ----------
function emitLslMarker(marker, meta = null) {
  if (!state.online) return;
  const sid = getActiveSessionId();
  api("/api/lsl/marker", {
    method: "POST",
    body: { marker, session_id: sid, ts_ms: Date.now(), meta },
  }).catch(() => {});
}

const cogCtrl = _NM.cognitiveUi.createCognitiveController({
  $, $$, state, avg, clamp, fmtMs, toast,
  saveCognitive, emitLslMarker,
  onPhaseUpdated: () => { if (typeof updateStepper === "function") updateStepper(); },
});
const {
  setPhase, resetReaction, resetStroop, resetGoNoGo, resetTapping,
  syncManualMotorUI, renderDelta,
} = cogCtrl;

// ==================== ВКЛАДКА 3: ТРЕНИРОВКА (симуляция + камера) ====================
// Kimi, 22 ноября 2026: доведение T-15 — тренировка, телеметрия, кабинет, init.

const canvas = $("stageCanvas");
const ctx = canvas.getContext("2d");
const HAND_Y = 0.86;      // нормированная высота рук
const APEX_Y = 0.18;      // нормированная высота апекса
const HAND_LX = 0.30, HAND_RX = 0.70;

const train = {
  running: false,
  mode: "sim",            // sim | cv | cam
  balls: [],              // {phase, dir, dropped, dropY}
  lastTs: 0,
  events: [],             // пакет для /api/sessions/{id}/events
  throwsL: 0, throwsR: 0,
  throws: 0, catches: 0, drops: 0,
  throwIntervals: [], lastThrowAt: 0,
  apexHeights: [],
  flightMs: 1250,         // время полёта мяча рука→рука
  stream: null,           // MediaStream камеры
  metricsTimer: null,
};

// Живой поток от CV-модуля (T-10/T-11/T-12 по WebSocket /ws/telemetry)
const cvLive = {
  lastPacketAt: 0,
  usedInSession: false,
  signalSource: "synthetic", // camera | synthetic
  fps: null,
  balls: [],
  hands: { visible: false, left: null, right: null },
  metrics: null,
  apexFlashes: [],        // {x, y, createdAt}
  trails: {},             // ball_id -> [{x, y}]
  trailSeenAt: {},        // ball_id -> performance.now()
};
const CV_FRESH_MS = 1500;
const isCvFresh = () => cvLive.lastPacketAt > 0 && (performance.now() - cvLive.lastPacketAt) < CV_FRESH_MS;
const simTrails = new Map();

function updateStepper() {
  const lbl = $("stepSubjectLabel");
  if (lbl) lbl.textContent = state.activeSubject || "—";
  const r = state.current ? state.current.results : { pre: {}, post: {} };
  const hasAnyTest = (bag) => Boolean(
    bag && (bag.reaction || bag.stroop || bag.gonogo || bag.tapping || bag.box_and_block || bag.nine_hole_peg)
  );
  const preDone = hasAnyTest(r.pre);
  const trainDone = Boolean(train.throws > 0 || (cvLive.usedInSession && cvLive.metrics && (cvLive.metrics.throws || 0) > 0));
  const postDone = hasAnyTest(r.post);
  const doneMap = { profile: Boolean(state.activeSubject), pre: preDone, train: trainDone, post: postDone };
  const defaultNum = { profile: "1", pre: "2", train: "3", post: "4" };
  const activeTab = document.querySelector(".nav-btn.active")?.dataset.tab;
  $$(".step-pill[data-goto-tab]").forEach((el) => {
    const gotoTab = el.dataset.gotoTab;
    const gotoPhase = el.dataset.gotoPhase;
    const k = gotoTab === "start" ? "profile"
      : (gotoTab === "cognitive" && gotoPhase === "pre") ? "pre"
      : (gotoTab === "training") ? "train"
      : (gotoTab === "cognitive" && gotoPhase === "post") ? "post"
      : null;
    if (!k) return;
    const done = Boolean(doneMap[k]);
    const cur =
      (k === "profile" && activeTab === "start") ||
      (k === "pre" && activeTab === "cognitive" && state.phase === "pre") ||
      (k === "train" && activeTab === "training") ||
      (k === "post" && activeTab === "cognitive" && state.phase === "post");
    el.classList.toggle("done", done);
    el.classList.toggle("current", cur);
    el.classList.toggle("active", cur);
    const badge = el.querySelector("span");
    if (badge) badge.textContent = done ? "✓" : defaultNum[k];
  });
}

const COACH_TIPS = [
  "Смотрите мягко в зону Апекса (верх дуги), не провожайте мяч глазами до руки.",
  "Локти ближе к корпусу — бросок идёт из предплечья.",
  "Дыхание ровное: выдох на броске.",
  "Высота обеих рук одинаковая — держите симметрию.",
  "Не гонитесь за скоростью: ритм важнее темпа.",
];
let coachIdx = 0;

function coachSay(msg) { $("coachMessage").textContent = msg; }

function resetTrainStats() {
  Object.assign(train, {
    balls: [], events: [], throwsL: 0, throwsR: 0,
    throws: 0, catches: 0, drops: 0,
    throwIntervals: [], lastThrowAt: 0, apexHeights: [],
  });
  cvLive.usedInSession = false;
  cvLive.signalSource = train.mode === "cam" ? "camera" : "synthetic";
  cvLive.metrics = null;
  cvLive.apexFlashes = [];
  cvLive.trails = {};
  cvLive.trailSeenAt = {};
  cvLive.trails = {};
  simTrails.clear();
  if (typeof coachPrevDrops !== "undefined") coachPrevDrops = 0;
  if (typeof cvPartnerPrevDrops !== "undefined") cvPartnerPrevDrops = 0;
  if (typeof lastDemoDropAt !== "undefined") lastDemoDropAt = 0;
}

function spawnBalls(n) {
  train.balls = [];
  for (let i = 0; i < n; i++) {
    train.balls.push({
      phase: i / n,          // доля цикла 0..1
      dir: i % 2 === 0 ? 1 : -1, // 1: L→R, -1: R→L
      dropped: false, dropY: 0,
    });
  }
}

function ballPos(b) {
  // полёт: парабола между руками; phase 0→1
  const t = b.phase;
  const x0 = b.dir === 1 ? HAND_LX : HAND_RX;
  const x1 = b.dir === 1 ? HAND_RX : HAND_LX;
  const x = x0 + (x1 - x0) * t;
  // парабола: y=HAND_Y на концах, APEX_Y в середине
  const k = 4 * (HAND_Y - APEX_Y);
  const y = HAND_Y - k * t * (1 - t);
  return { x, y };
}

let postureUserOverride = null;
let pipSwapped = false;
let cvPartnerPrevDrops = 0;
let lastDemoDropAt = 0;
let sideCamActive = false;

function isHybridPartnerActive() {
  const chk = $("chkPartner3d");
  return (train.mode === "cam" || train.mode === "cv") && Boolean(chk ? chk.checked : true);
}

function syncStageLayout() {
  const isSim = train.mode === "sim";
  const hybrid = isHybridPartnerActive();
  const cvWrap = $("cvStageWrap");
  const wrap3d = $("stage3dWrap");
  const canvas2d = $("stageCanvas");
  const pip3dHdr = $("stage3dPipHeader");
  const pipCvHdr = $("cvPipHeader");
  const pipCvTitle = $("cvPipTitle");
  const grid = $("cvStageGrid");
  const sidePane = $("cvSidePane");
  const frontBadge = $("cvFrontBadge");

  if (isSim) {
    pipSwapped = false;
    if (cvWrap) { cvWrap.classList.add("hidden"); cvWrap.classList.remove("pip-corner"); }
    if (wrap3d) { wrap3d.classList.remove("hidden", "pip-corner"); }
    if (pip3dHdr) pip3dHdr.classList.add("hidden");
    if (pipCvHdr) pipCvHdr.classList.add("hidden");
    if (window.Neuroku3D) {
      window.Neuroku3D.setPipMode(false, false);
      window.Neuroku3D.setActive(true, false);
    }
  } else if (hybrid) {
    if (cvWrap) cvWrap.classList.remove("hidden");
    if (canvas2d) canvas2d.classList.remove("hidden");
    if (wrap3d) wrap3d.classList.remove("hidden");
    if (!pipSwapped) {
      if (cvWrap) cvWrap.classList.remove("pip-corner");
      if (pipCvHdr) pipCvHdr.classList.add("hidden");
      if (wrap3d) wrap3d.classList.add("pip-corner");
      if (pip3dHdr) pip3dHdr.classList.remove("hidden");
      if (window.Neuroku3D) {
        window.Neuroku3D.setPipMode(true, false);
        window.Neuroku3D.setActive(true, true);
      }
    } else {
      if (wrap3d) wrap3d.classList.remove("pip-corner");
      if (pip3dHdr) pip3dHdr.classList.add("hidden");
      if (cvWrap) cvWrap.classList.add("pip-corner");
      if (pipCvHdr) pipCvHdr.classList.remove("hidden");
      if (pipCvTitle) pipCvTitle.textContent = train.mode === "cam" ? "📷 Камера + ИИ" : "🤖 Демо CV";
      if (window.Neuroku3D) {
        window.Neuroku3D.setPipMode(true, true);
        window.Neuroku3D.setActive(true, true);
      }
    }
  } else {
    pipSwapped = false;
    if (cvWrap) { cvWrap.classList.remove("hidden", "pip-corner"); }
    if (canvas2d) canvas2d.classList.remove("hidden");
    if (wrap3d) { wrap3d.classList.add("hidden"); wrap3d.classList.remove("pip-corner"); }
    if (pip3dHdr) pip3dHdr.classList.add("hidden");
    if (pipCvHdr) pipCvHdr.classList.add("hidden");
    if (window.Neuroku3D) {
      window.Neuroku3D.setPipMode(false, false);
      window.Neuroku3D.setActive(false, true);
    }
  }

  const showDual = train.mode === "cam" && sideCamActive;
  if (grid) grid.classList.toggle("dual-cam", showDual);
  if (sidePane) sidePane.classList.toggle("hidden", !showDual);
  const magnetBanner = $("magnetBannerMain");
  let isMagnet = false;
  try { isMagnet = Boolean(magnetArmed); } catch (_) {}
  if (magnetBanner) magnetBanner.classList.toggle("show", Boolean(isMagnet && train.mode === "cam" && !pipSwapped));
  if (frontBadge) frontBadge.classList.toggle("hidden", train.mode !== "cam");
  if (window.Neuroku3D && (isSim || hybrid)) {
    requestAnimationFrame(() => window.Neuroku3D.resize());
  }
}

function isSittingActive() {
  if (postureUserOverride !== null) return Boolean(postureUserOverride);
  const p = state.participants.find((x) => x.subject_id === state.activeSubject);
  const adapt = $("selectAdaptation")?.value || "standard";
  return Boolean((p && p.position === "sitting") || adapt === "seated_orthosis");
}

function sync3DInstructor(resetBeat = false) {
  if (!window.Neuroku3D) return;
  const bpm = parseInt($("bpmRange")?.value || String(currentStep().bpm || 110), 10);
  const adapt = $("selectAdaptation")?.value || "standard";
  let pat = currentStep().siteswap;
  try { if (ssAnim && ssAnim.pattern) pat = ssAnim.pattern; } catch (e) { /* до инициализации ssAnim */ }
  window.Neuroku3D.configure({
    stepCode: currentStepCode(),
    pattern: pat,
    bpm,
    sitting: isSittingActive(),
    adaptationMode: adapt,
    resetBeat,
  });
  syncStageLayout();
}

function bind3DPreviewEvents(doSync = true) {
  if (!window.Neuroku3D) return;
  window.Neuroku3D.onPreviewEvent = (out) => {
    if (!train.running && train.mode === "sim" && out) {
      if (out.beatTicked && (metro.on || metro.visualOn)) metroTick();
      if (out.events && out.events.some((e) => e.type === "clap")) playSoftClapSound();
    }
  };
  window.Neuroku3D.onPostureChange = (sitting, isManual) => {
    if (isManual) {
      postureUserOverride = Boolean(sitting);
      if ($("sittingChip")) $("sittingChip").classList.toggle("hidden", !sitting);
    }
  };
  window.Neuroku3D.onSolidarityDrop = () => {
    coachSay("🤝 Мяч упал — напарник тоже уронил! Спокойно поднимаем");
  };
  if (doSync) sync3DInstructor(false);
}
if (window.Neuroku3D) bind3DPreviewEvents(false);
window.addEventListener("neuroku3d:ready", () => bind3DPreviewEvents(true));

function playSoftClapSound() {
  if (!coachFx.sound) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!metro.ctx) metro.ctx = new AudioCtx();
    const ac = metro.ctx;
    const len = Math.floor(ac.sampleRate * 0.055);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.014));
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filt = ac.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = 1350;
    filt.Q.value = 1.2;
    const gain = ac.createGain();
    gain.gain.value = 0.22;
    src.connect(filt);
    filt.connect(gain);
    gain.connect(ac.destination);
    src.start();
  } catch (e) { /* игнорируем ограничения автоплея */ }
}

function trainStep(ts) {
  if (!train.running) return;
  const dt = Math.min(50, ts - (train.lastTs || ts));
  train.lastTs = ts;

  // В режиме 3D-инструктора двигаем точный биомеханический движок 1:1 с BPM метронома (T-59)
  if (train.mode === "sim" && !isCvFresh() && window.Neuroku3D) {
    const res = window.Neuroku3D.step(dt);
    if (res.beatTicked && (metro.on || metro.visualOn)) {
      metroTick();
    }
    const now = performance.now();
    for (const ev of res.events) {
      if (ev.type === "throw") {
        train.throws++;
        if (ev.hand === 1) train.throwsL++; else train.throwsR++;
        if (train.lastThrowAt) {
          train.throwIntervals.push(now - train.lastThrowAt);
          if (train.throwIntervals.length > 60) train.throwIntervals.shift();
        }
        train.lastThrowAt = now;
        recordTrainingEvent({ event_type: "throw", ts_ms: Date.now(), ball_id: ev.ballId, source: "sim" });
      } else if (ev.type === "catch") {
        train.catches++;
        train.apexHeights.push(0.82);
        if (train.apexHeights.length > 60) train.apexHeights.shift();
        recordTrainingEvent({ event_type: "catch", ts_ms: Date.now(), ball_id: ev.ballId, source: "sim" });
      } else if (ev.type === "clap") {
        playSoftClapSound();
      }
    }
    updatePipelineStrip();
    requestAnimationFrame(trainStep);
    return;
  }

  // Fallback (если WebGL недоступен) или режим CV
  if (train.mode === "sim" && !isCvFresh()) {
    stepSiteswapBalls(dt);
    const nBalls = currentTargetBalls();
    if (train.balls.length !== nBalls) spawnBalls(nBalls);

    for (const b of train.balls) {
      if (b.dropped) {
        b.dropY += dt * 0.0016; // падение вниз
        if (b.dropY > 0.20) { b.dropped = false; b.phase = 0; b.dropY = 0; }
        continue;
      }
      const prev = b.phase;
      b.phase += dt / train.flightMs;
      // апекс: переход через середину полёта
      if (prev < 0.5 && b.phase >= 0.5) {
        const noise = (Math.random() - 0.5) * 0.08;
        train.apexHeights.push(clamp(1 - APEX_Y + noise, 0, 1));
        if (train.apexHeights.length > 60) train.apexHeights.shift();
        recordTrainingEvent({ event_type: "apex", ts_ms: Date.now(), ball_id: train.balls.indexOf(b) + 1, source: "sim" });
      }
      if (b.phase >= 1) {
        // прилёт в руку: ловля или дроп
        if (Math.random() < 0.03) {
          b.dropped = true; b.dropY = 0; train.drops++;
          recordTrainingEvent({ event_type: "drop", ts_ms: Date.now(), ball_id: train.balls.indexOf(b) + 1, source: "sim" });
        } else {
          train.catches++;
          recordTrainingEvent({ event_type: "catch", ts_ms: Date.now(), ball_id: train.balls.indexOf(b) + 1, source: "sim" });
        }
        // бросок обратно
        b.phase = 0;
        b.dir *= -1;
        train.throws++;
        if (b.dir === 1) train.throwsL++; else train.throwsR++;
        const now = performance.now();
        if (train.lastThrowAt) {
          train.throwIntervals.push(now - train.lastThrowAt);
          if (train.throwIntervals.length > 60) train.throwIntervals.shift();
        }
        train.lastThrowAt = now;
        recordTrainingEvent({ event_type: "throw", ts_ms: Date.now(), ball_id: train.balls.indexOf(b) + 1, source: "sim" });
      }
    }
  }

  drawStage();
  requestAnimationFrame(trainStep);
}

// ==================== МАТЕМАТИЧЕСКИЙ САЙТСВОП-АНИМАТОР + 2-JOINT IK СТИКМЕНА (modules/stage_2d.js) ====================
const stage2dCtrl = _NM.stage2d.createStage2DRenderer({
  $, $$, canvas, ctx, HAND_Y, APEX_Y,
  train, cvLive, simTrails, clamp,
  isCvFresh, isClientCamSelected,
  getRemoteCam: () => { try { return remoteCam; } catch (_) { return null; } },
  getMetro: () => { try { return metro; } catch (_) { return null; } },
  getCaptureState: () => { try { return { captureZoneState, magnetArmed }; } catch (_) { return {}; } },
  sync3DInstructor, syncStageLayout,
  startTraining: () => startTraining(),
  toast,
});
const {
  ssAnim, validateSiteswap, initSiteswap, handPosAtBeat, solveArmIK,
  stepSiteswapBalls, siteswapBallPos, updatePipelineStrip, drawStage,
} = stage2dCtrl;
initSiteswap(currentStep().siteswap);

function computeMetrics() {
  const total = train.throwsL + train.throwsR;
  const symmetry = total ? 100 - (Math.abs(train.throwsL - train.throwsR) / total) * 100 : 100;
  let rhythm = 100;
  if (train.throwIntervals.length > 3) {
    const m = avg(train.throwIntervals);
    const sd = Math.sqrt(avg(train.throwIntervals.map((x) => (x - m) ** 2)));
    rhythm = clamp(100 - (sd / m) * 160, 0, 100);
  }
  const apexN = train.apexHeights.length ? avg(train.apexHeights) : 0.8;
  const catchRate = train.throws ? (train.catches / train.throws) * 100 : 100;
  const tech = Math.round(clamp(0.4 * catchRate + 0.25 * symmetry + 0.2 * rhythm + 0.15 * apexN * 100, 0, 100));
  return { symmetry, rhythm, apexN, catchRate, tech };
}

function updateMetricBars(sym, rhythm, tech) {
  const bS = $("barSymmetry"), bR = $("barRhythm"), bT = $("barTech");
  if (bS) bS.style.width = `${clamp(sym || 0, 0, 100)}%`;
  if (bR) bR.style.width = `${clamp(rhythm || 0, 0, 100)}%`;
  if (bT) bT.style.width = `${clamp(tech || 0, 0, 100)}%`;
  const starsEl = $("mStars");
  if (starsEl) {
    starsEl.textContent = tech >= 85 ? "★★★" : tech >= 65 ? "★★☆" : tech >= 35 ? "★☆☆" : "☆☆☆";
  }
  const badge = $("mTechBadge");
  if (badge) {
    if (!tech) { badge.className = "pill pill-info"; badge.textContent = "Ожидание"; }
    else if (tech >= 85) { badge.className = "pill pill-ok"; badge.textContent = "Мастер ритма"; }
    else if (tech >= 65) { badge.className = "pill pill-info"; badge.textContent = "Уверенно"; }
    else { badge.className = "pill pill-warn"; badge.textContent = "Разминка"; }
  }
}

function renderMetrics() {
  if (cvLive.usedInSession && cvLive.metrics) {
    renderCvMetrics(cvLive.metrics);
    return;
  }
  if (train.throws === 0) {
    $("mThrowsCatches").textContent = "0 / 0";
    $("mDrops").textContent = "0";
    $("mSymmetry").textContent = "—";
    $("mRhythm").textContent = "—";
    $("mApex").textContent = "—";
    $("mTechIndex").textContent = "0 / 100";
    updateMetricBars(0, 0, 0);
    updateStepper();
    return;
  }
  const m = computeMetrics();
  $("mThrowsCatches").textContent = `${train.throws} / ${train.catches}`;
  $("mDrops").textContent = String(train.drops);
  $("mSymmetry").textContent = Math.round(m.symmetry) + "%";
  $("mRhythm").textContent = Math.round(m.rhythm) + "%";
  $("mApex").textContent = m.apexN.toFixed(2);
  $("mTechIndex").textContent = m.tech + " / 100";
  if ($("mElbows")) {
    const f3d = window.Neuroku3D?.getState()?.lastFrame;
    $("mElbows").textContent = f3d
      ? `${Math.round(f3d.hands[1].elbowDeg)}° / ${Math.round(f3d.hands[0].elbowDeg)}°`
      : "—";
  }
  if ($("mJerk")) $("mJerk").textContent = "—";
  updateMetricBars(m.symmetry, m.rhythm, m.tech);
  updateStepper();
}

function renderCvMetrics(m) {
  const l3 = m.l3_mastery;
  const l3Tag = (l3 && currentStepCode() === "L3")
    ? ` · L3 ${l3.streak}/${l3.target}${l3.achieved ? " ✓" : ""}`
    : "";
  $("mThrowsCatches").textContent = `${m.throws ?? 0} / ${m.catches ?? 0}${l3Tag}`;
  $("mDrops").textContent = String(m.drops ?? 0);
  $("mSymmetry").textContent = m.symmetry_pct != null ? Math.round(m.symmetry_pct) + "%" : "—";
  $("mRhythm").textContent = m.rhythm_pct != null ? Math.round(m.rhythm_pct) + "%" : "—";
  $("mApex").textContent = m.apex_height_norm != null ? Number(m.apex_height_norm).toFixed(2) : "—";
  $("mTechIndex").textContent = m.technique_index != null ? `${Math.round(m.technique_index)} / 100` : "сбор…";
  if ($("mElbows")) {
    const elL = m.elbow_angle_left_deg != null ? `L ${Math.round(m.elbow_angle_left_deg)}°` : null;
    const elR = m.elbow_angle_right_deg != null ? `R ${Math.round(m.elbow_angle_right_deg)}°` : null;
    $("mElbows").textContent = (elL || elR) ? [elL || "L —", elR || "R —"].join(" / ") : "—";
  }
  if ($("mJerk")) {
    const njTxt = m.normalized_jerk != null ? Number(m.normalized_jerk).toFixed(1) : "—";
    const asymTxt = m.nmj_asymmetry_pct != null ? ` · Kₐ ${Math.round(m.nmj_asymmetry_pct)}%` : "";
    $("mJerk").textContent = njTxt + asymTxt;
  }
  updateMetricBars(m.symmetry_pct ?? 0, m.rhythm_pct ?? 0, m.technique_index ?? 0);
  updateStepper();
}

// ==================== T-55: КЛИЕНТСКАЯ КАМЕРА УСТРОЙСТВА (ВАРИАНТ 2 — ОБЛАЧНЫЙ СЕРВЕР) ====================
const remoteCam = {
  ws: null,
  timer: null,
  canvas: null,
  ctx: null,
  inflight: false,
  inflightSince: 0,
  rttMs: null,
  procMs: null,
  pendingAcks: new Map(),
  ackSeq: 0,
  autoSelectedClient: false,
  facingMode: "user",
  preferFacingMode: false,
};

function isClientCamSelected() {
  return Boolean($("selectCamSource") && $("selectCamSource").value === "client");
}

function isRemoteCamActive() {
  return Boolean(remoteCam.ws && remoteCam.ws.readyState <= 1);
}

function updateRemoteRttBadge(text, visible) {
  const b = $("remoteRttBadge");
  if (!b) return;
  if (text != null) b.textContent = text;
  b.classList.toggle("hidden", !visible);
}

function stopRemoteCameraCv() {
  if (remoteCam.timer) {
    clearInterval(remoteCam.timer);
    remoteCam.timer = null;
  }
  remoteCam.inflight = false;
  remoteCam.rttMs = null;
  remoteCam.procMs = null;
  if (remoteCam.ws) {
    const ws = remoteCam.ws;
    remoteCam.ws = null;
    try { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); } catch (e) { /* пусто */ }
  }
  for (const [, pending] of remoteCam.pendingAcks.entries()) {
    clearTimeout(pending.timer);
    pending.reject(new Error("Поток клиентской камеры остановлен"));
  }
  remoteCam.pendingAcks.clear();
  if (train.stream) {
    try { train.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* пусто */ }
    train.stream = null;
  }
  const v = $("webcamVideo");
  if (v) {
    v.srcObject = null;
    v.classList.add("hidden");
  }
  updateRemoteRttBadge("🌐 WS: —", false);
}

function sendRemoteCamCommand(cmdObj, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (!remoteCam.ws || remoteCam.ws.readyState !== WebSocket.OPEN) {
      reject(new Error("Клиентская камера не подключена к серверу"));
      return;
    }
    const key = `${cmdObj.cmd || "cmd"}_${++remoteCam.ackSeq}`;
    const timer = setTimeout(() => {
      remoteCam.pendingAcks.delete(key);
      reject(new Error("Таймаут ответа сервера на команду " + (cmdObj.cmd || "")));
    }, timeoutMs);
    remoteCam.pendingAcks.set(key, { cmd: String(cmdObj.cmd || "").toLowerCase(), resolve, reject, timer });
    try {
      remoteCam.ws.send(JSON.stringify(cmdObj));
    } catch (e) {
      clearTimeout(timer);
      remoteCam.pendingAcks.delete(key);
      reject(e);
    }
  });
}

async function populateBrowserCameras() {
  const sel = $("selectCamera");
  if (!sel) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    sel.innerHTML = `<option value="">Камера устройства (по умолч.)</option>`;
    return;
  }
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    if (devs.length > 0) {
      sel.innerHTML = devs.map((d, i) => `<option value="${d.deviceId}">${d.label || ("Камера устройства #" + (i + 1))}</option>`).join("");
    } else {
      sel.innerHTML = `<option value="">Камера устройства (по умолч.)</option>`;
    }
  } catch (e) {
    sel.innerHTML = `<option value="">Камера устройства (по умолч.)</option>`;
  }
}

async function startRemoteCameraCv() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Браузер не даёт доступ к камере (для удалённого облака нужен HTTPS или localhost).");
  }
  stopMjpegFeed();
  stopRemoteCameraCv();
  try { await api("/api/cv/stop", { method: "POST" }); } catch (e) { /* пусто */ }

  const camSel = $("selectCamera");
  const devId = (!remoteCam.preferFacingMode && camSel && camSel.value && !/^\d+$/.test(camSel.value)) ? camSel.value : "";
  remoteCam.preferFacingMode = false;
  const facingMode = remoteCam.facingMode || "user";
  const shouldMirror = facingMode !== "environment";
  const mediaConstraints = _NM.pwa
    ? _NM.pwa.buildMobileCameraConstraints({ deviceId: devId, facingMode })
    : { video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 }, ...(devId ? { deviceId: { exact: devId } } : { facingMode }) }, audio: false };
  train.stream = await navigator.mediaDevices.getUserMedia(mediaConstraints);
  const v = $("webcamVideo");
  v.srcObject = train.stream;
  v.classList.add("hidden");
  await v.play().catch(() => {});
  await populateBrowserCameras();
  if (camSel) camSel.classList.remove("hidden");
  updateCamConfigVisibility();

  const nBalls = currentTargetBalls();
  const cvMode = $("selectCvMode") ? $("selectCvMode").value : "color";
  const ballColors = $("selectBallColors") ? $("selectBallColors").value : "orange,yellow,green";
  const sMin = $("chkAntiSkin") ? ($("chkAntiSkin").checked ? 165 : 0) : 165;
  const smartFilter = $("chkSmartFilter") ? Boolean($("chkSmartFilter").checked) : true;
  const proto = location.protocol === "https:" ? "wss://" : "ws://";
  const wsUrl = withAuthQuery(`${proto}${location.host}/ws/cv/client`, {
    mode: cvMode,
    balls: nBalls,
    colors: ballColors,
    s_min: sMin,
    smart_filter: smartFilter ? "true" : "false",
    mirror: shouldMirror ? "true" : "false",
    session_id: getActiveSessionId(),
  });

  if (!remoteCam.canvas) {
    remoteCam.canvas = document.createElement("canvas");
    remoteCam.canvas.width = 480;
    remoteCam.canvas.height = 270;
    remoteCam.ctx = remoteCam.canvas.getContext("2d", { willReadFrequently: false });
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    remoteCam.ws = ws;
    updateRemoteRttBadge("🌐 Подключение…", true);

    const openTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        stopRemoteCameraCv();
        reject(new Error("Таймаут подключения к /ws/cv/client"));
      }
    }, 6000);

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.type === "cv_ready") {
        clearTimeout(openTimer);
        if (Array.isArray(msg.calibrated_balls)) syncCalibratedBalls(msg.calibrated_balls, msg.keep_presets);
        if (msg.capture_zone && typeof applyCaptureZoneMain === "function") applyCaptureZoneMain(msg.capture_zone, false);
        updateRemoteRttBadge("🌐 WS: готов", true);
        if (!settled) { settled = true; resolve(msg); }
        return;
      }
      if (msg.type === "cv_ack") {
        const ackCmd = String(msg.cmd || "").toLowerCase();
        for (const [k, pending] of remoteCam.pendingAcks.entries()) {
          if (pending.cmd === ackCmd) {
            clearTimeout(pending.timer);
            remoteCam.pendingAcks.delete(k);
            if (msg.ok === false) pending.reject(new Error(msg.error || "Ошибка команды"));
            else pending.resolve(msg);
            break;
          }
        }
        return;
      }
      if (msg.type === "cv_frame" || msg.source === "cv") {
        remoteCam.inflight = false;
        if (typeof msg.client_ts_ms === "number") {
          const rtt = Math.max(1, Date.now() - msg.client_ts_ms);
          remoteCam.rttMs = remoteCam.rttMs == null ? rtt : (remoteCam.rttMs * 0.7 + rtt * 0.3);
        }
        if (typeof msg.server_proc_ms === "number") remoteCam.procMs = msg.server_proc_ms;
        const fpsTxt = msg.fps ? `${Math.round(msg.fps)} FPS` : "—";
        const rttTxt = remoteCam.rttMs != null ? `${Math.round(remoteCam.rttMs)} мс` : "—";
        updateRemoteRttBadge(`🌐 ${fpsTxt} • ${rttTxt}`, true);
        handleIncomingCvPacket(msg);
      }
    };

    ws.onerror = () => {
      if (!settled) {
        clearTimeout(openTimer);
        settled = true;
        stopRemoteCameraCv();
        reject(new Error("Ошибка WebSocket /ws/cv/client"));
      }
    };

    ws.onclose = (ev) => {
      clearTimeout(openTimer);
      if (remoteCam.ws === ws) {
        if (remoteCam.timer) { clearInterval(remoteCam.timer); remoteCam.timer = null; }
        remoteCam.ws = null;
        remoteCam.inflight = false;
      }
      if (ev && ev.code === 1008) {
        state.tokenRequired = true;
        updateAuthButton();
        showTokenModal("WebSocket камеры отклонён (1008): введите токен API.");
      }
      if (!settled) {
        settled = true;
        reject(new Error("Соединение /ws/cv/client закрыто"));
      }
    };

    // Адаптивная отправка сжатых JPEG (480×270 @ ≤20 FPS, zero-backlog: не более 1 кадра в полёте)
    remoteCam.timer = setInterval(() => {
      if (remoteCam.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      const vid = $("webcamVideo");
      if (!vid || vid.readyState < 2 || !vid.videoWidth) return;
      const nowMs = Date.now();
      if (remoteCam.inflight && (nowMs - remoteCam.inflightSince) < 750) return;
      const cw = 480;
      const ch = Math.max(180, Math.round(cw * (vid.videoHeight / vid.videoWidth)));
      if (remoteCam.canvas.width !== cw || remoteCam.canvas.height !== ch) {
        remoteCam.canvas.width = cw;
        remoteCam.canvas.height = ch;
      }
      remoteCam.ctx.drawImage(vid, 0, 0, cw, ch);
      remoteCam.inflight = true;
      remoteCam.inflightSince = nowMs;
      remoteCam.canvas.toBlob((blob) => {
        if (!blob || remoteCam.ws !== ws || ws.readyState !== WebSocket.OPEN) {
          remoteCam.inflight = false;
          return;
        }
        blob.arrayBuffer().then((jpgBuf) => {
          if (remoteCam.ws !== ws || ws.readyState !== WebSocket.OPEN) {
            remoteCam.inflight = false;
            return;
          }
          const out = new Uint8Array(12 + jpgBuf.byteLength);
          out[0] = 0x4A; out[1] = 0x47; out[2] = 0x4C; out[3] = 0x31; // "JGL1"
          const dv = new DataView(out.buffer);
          const ts = nowMs; // Метка захвата изображения, до JPEG-кодирования.
          dv.setUint32(4, ts % 0x100000000, true);
          dv.setUint32(8, Math.floor(ts / 0x100000000), true);
          out.set(new Uint8Array(jpgBuf), 12);
          ws.send(out.buffer);
        }).catch(() => { remoteCam.inflight = false; });
      }, "image/jpeg", 0.62);
    }, 50);
  });
}

async function stopCvBackend() {
  stopRemoteCameraCv();
  if (!state.online) return;
  try { await api("/api/cv/stop", { method: "POST" }); } catch (e) { /* пусто */ }
}

function setModeButtons(activeId) {
  ["btnModeSim", "btnModeCv", "btnModeCam"].forEach((id) => {
    const el = $(id);
    if (el) el.classList.toggle("active", id === activeId);
  });
}

function stopSideMjpegFeed() {
  sideCamActive = false;
  const sideImg = $("cvSideMjpegImg");
  if (sideImg) {
    sideImg.removeAttribute("src");
  }
  const sideBadge = $("cvSideBadge");
  if (sideBadge) sideBadge.textContent = "Сбоку 90° · — FPS";
  const sideMetrics = $("cvSideMetricsBadge");
  if (sideMetrics) sideMetrics.classList.add("hidden");
  syncStageLayout();
}

function stopMjpegFeed() {
  const img = $("cvMjpegImg");
  if (img) {
    img.removeAttribute("src");
    img.classList.add("hidden");
  }
  const frontBadge = $("cvFrontBadge");
  if (frontBadge) frontBadge.textContent = "Фронт X,Y · — FPS";
  stopSideMjpegFeed();
}

async function refreshCameraList() {
  if (!state.online) return;
  const sel = $("selectCamera");
  const sideSel = $("selectSideCamera");
  if (!sel) return;
  if (isClientCamSelected()) {
    await populateBrowserCameras();
    sel.classList.remove("hidden");
    return;
  }
  try {
    const res = await api("/api/cameras");
    const cams = (res && res.cameras) || [];
    if (cams.length > 0) {
      const prevFront = sel.value;
      sel.innerHTML = cams.map((c) => `<option value="${c.index}">${c.label}</option>`).join("");
      if (cams.some((c) => String(c.index) === String(prevFront))) sel.value = prevFront;
      sel.classList.toggle("hidden", cams.length <= 1 && train.mode !== "cam");

      if (sideSel) {
        const prevSide = sideSel.value;
        sideSel.innerHTML = `<option value="">Выкл (1 камера)</option>` + cams
          .map((c) => `<option value="${c.index}">${c.label}</option>`)
          .join("");
        if (prevSide && cams.some((c) => String(c.index) === String(prevSide))) {
          sideSel.value = prevSide;
        }
      }
    } else if ($("selectCamSource") && !remoteCam.autoSelectedClient) {
      // На облачном сервере нет физических USB-камер → автоматически включаем камеру устройства (Вариант 2)
      remoteCam.autoSelectedClient = true;
      $("selectCamSource").value = "client";
      await populateBrowserCameras();
      sel.classList.remove("hidden");
    }
  } catch (e) { /* оставляем дефолт Камера #0 */ }
}

function updateCamConfigVisibility() {
  const bar = $("camConfigBar");
  const showBar = state.online && (train.mode === "cam" || train.mode === "cv");
  if (bar) {
    bar.classList.toggle("hidden", !showBar);
    bar.classList.toggle("demo-cv-only", train.mode === "cv");
  }
  const chips = $("calChipsMain");
  if (chips) chips.classList.toggle("hidden", train.mode !== "cam" || !state.online || !calibratedBalls.length);
  const flipBtn = $("btnFlipMobileCam");
  if (flipBtn) flipBtn.classList.toggle("hidden", !(train.mode === "cam" && isClientCamSelected()));
  if (train.mode !== "cam" || !isClientCamSelected()) {
    updateRemoteRttBadge(null, false);
  }
}

async function startSyntheticCv() {
  const nBalls = currentTargetBalls();
  return api("/api/cv/start", {
    method: "POST",
    body: {
      source: "synthetic",
      mode: "color",
      balls: nBalls,
      session_id: getActiveSessionId(),
    },
  });
}

async function startCameraCv() {
  if (isClientCamSelected()) {
    stopSideMjpegFeed();
    return startRemoteCameraCv();
  }
  stopRemoteCameraCv();
  const nBalls = currentTargetBalls();
  const camSel = $("selectCamera");
  const camIdx = camSel ? parseInt(camSel.value || "0", 10) : 0;
  const targetFps = $("selectCamFps") ? (parseInt($("selectCamFps").value || "0", 10) || 0) : 0;
  const sideSelVal = $("selectSideCamera") ? $("selectSideCamera").value : "";
  let sideCamIdx = sideSelVal !== "" ? parseInt(sideSelVal, 10) : null;
  if (sideCamIdx !== null && sideCamIdx === camIdx) {
    toast("⚠️ Боковая камера совпадает с основной — выберите другую или «Выкл».");
    sideCamIdx = null;
  }
  const cvMode = $("selectCvMode") ? $("selectCvMode").value : "color";
  const ballColors = $("selectBallColors") ? $("selectBallColors").value : "orange,yellow,green";
  const sMin = $("chkAntiSkin") ? ($("chkAntiSkin").checked ? 165 : 0) : 165;
  const smartFilter = $("chkSmartFilter") ? Boolean($("chkSmartFilter").checked) : true;
  if (train.stream) { train.stream.getTracks().forEach((t) => t.stop()); train.stream = null; }
  $("webcamVideo").classList.add("hidden");
  if (camSel) camSel.classList.remove("hidden");
  updateCamConfigVisibility();
  const st = await api("/api/cv/start", {
    method: "POST",
    body: {
      source: "camera",
      mode: cvMode,
      balls: nBalls,
      colors: ballColors,
      camera_index: camIdx,
      target_fps: targetFps,
      side_camera_index: sideCamIdx,
      side_fps: 30,
      s_min: sMin,
      smart_filter: smartFilter,
      session_id: getActiveSessionId(),
    },
  });
  if (st && st.side_warning) {
    toast("⚠️ " + st.side_warning);
  }
  if (st && typeof st.smart_filter === "boolean" && $("chkSmartFilter")) {
    $("chkSmartFilter").checked = st.smart_filter;
  }
  if (st && Array.isArray(st.calibrated_balls)) {
    syncCalibratedBalls(st.calibrated_balls, st.keep_presets);
  }
  if (st && st.capture_zone && typeof applyCaptureZoneMain === "function") {
    applyCaptureZoneMain(st.capture_zone, false);
  } else if (cvMode === "color" && !calibratedBalls.length && typeof setMagnetArmed === "function") {
    setMagnetArmed(true);
  }
  const img = $("cvMjpegImg");
  if (img) img.src = withAuthQuery("/api/cv/video_feed", { t: Date.now() });

  if (st && st.side_camera_running) {
    sideCamActive = true;
    const sideImg = $("cvSideMjpegImg");
    if (sideImg) sideImg.src = withAuthQuery("/api/cv/video_feed_side", { t: Date.now() });
    const sideBadge = $("cvSideBadge");
    if (sideBadge) sideBadge.textContent = `Сбоку 90° · ${Math.round(st.side_fps || 30)} FPS`;
  } else {
    stopSideMjpegFeed();
  }
  syncStageLayout();

  if (studioChannel) {
    studioChannel.postMessage({
      type: "cam_started",
      meta: st,
      calibrated: calibratedBalls,
      keep_presets: Boolean($("chkKeepPresets")?.checked),
    });
  }
  return st;
}

let camHealthTick = 0;
async function startTraining() {
  if (savingSession) { toast("Дождитесь сохранения текущей сессии."); return; }
  await ensureSession();
  resetTrainStats();
  const nBalls = currentTargetBalls();
  spawnBalls(nBalls);
  train.running = true;
  train.lastTs = 0;
  train.camOk = false;
  camHealthTick = 0;
  cvPartnerPrevDrops = 0;
  lastDemoDropAt = performance.now();
  $("btnToggleRun").textContent = "⏹ Стоп сессии";
  if (typeof pwaCtrl !== "undefined" && pwaCtrl) pwaCtrl.acquireWakeLock();
  if (typeof startThreePhaseIfEnabled === "function") startThreePhaseIfEnabled();
  coachSay(COACH_TIPS[0]);
  syncStageLayout();
  if (window.Neuroku3D) {
    window.Neuroku3D.setPaused(false);
    window.Neuroku3D.setRunning(train.mode === "sim");
    if (train.mode === "sim" || isHybridPartnerActive()) sync3DInstructor(train.mode === "sim");
  }
  if (metro.on || metro.visualOn) metroSyncTimer();
  if (train.mode === "cv" && state.online) {
    try {
      await startSyntheticCv();
    } catch (e) { toast("Не удалось запустить Демо CV: " + e.message); }
  } else if (train.mode === "cam" && state.online) {
    try {
      await startCameraCv();
      train.camOk = true;
    } catch (e) {
      stopMjpegFeed();
      toast("Камера CV: " + e.message + " — переключите номер камеры или нажмите «Демо CV».");
    }
  }
  train.metricsTimer = setInterval(async () => {
    renderMetrics();
    if (!train.running) return;
    if (train.mode === "cam" && state.online && !isRemoteCamActive() && (++camHealthTick % 3 === 0)) {
      try {
        const stCv = await api("/api/cv/status");
        if (stCv && Array.isArray(stCv.calibrated_balls)) {
          syncCalibratedBalls(stCv.calibrated_balls, stCv.keep_presets);
        }
        if (stCv && stCv.capture_zone && typeof applyCaptureZoneMain === "function") {
          applyCaptureZoneMain(stCv.capture_zone, false);
        }
        if (stCv && stCv.last_error) {
          coachSay("⚠️ Камера: " + stCv.last_error);
          toast("Камера: " + stCv.last_error);
        }
      } catch (e) { /* игнорируем кратковременный таймаут опроса */ }
    }
    if (!isCvFresh() && Math.random() < 0.25 && performance.now() - (coachFx.lastAny || 0) > 8000) {
      const tips = currentStepCode() === "L9" ? COACH_TIPS.concat(SITESWAP_TIPS) : COACH_TIPS;
      coachSay(tips[++coachIdx % tips.length]);
    }
  }, 1500);
  requestAnimationFrame(trainStep);
}

async function stopTraining() {
  train.running = false;
  clearInterval(train.metricsTimer);
  if (window.Neuroku3D) {
    window.Neuroku3D.setRunning(false);
    window.Neuroku3D.setPaused(true);
  }
  if (metro.on || metro.visualOn) metroSyncTimer();
  if (train.mode === "cv" || train.mode === "cam") {
    const wasCam = train.mode === "cam";
    stopMjpegFeed();
    await stopCvBackend();
    if (wasCam && studioChannel) studioChannel.postMessage({ type: "cam_stopped" });
  }
  renderMetrics();
  if (typeof pwaCtrl !== "undefined" && pwaCtrl) pwaCtrl.releaseWakeLock();
  if (typeof beginThreePhaseRecoveryIfEnabled === "function") beginThreePhaseRecoveryIfEnabled();
  $("btnToggleRun").textContent = "▶ Старт сессии";
}

$("btnToggleRun").addEventListener("click", () => (train.running ? stopTraining() : startTraining()));

// Режимы: симуляция / демо CV (синтетика) / живая камера + ИИ
$("btnModeSim").addEventListener("click", async () => {
  if (train.mode === "cv" || train.mode === "cam") {
    stopMjpegFeed();
    await stopCvBackend();
  }
  train.mode = "sim";
  pipSwapped = false;
  setModeButtons("btnModeSim");
  updateCamConfigVisibility();
  $("webcamVideo").classList.add("hidden");
  if ($("selectCamera")) $("selectCamera").classList.add("hidden");
  if (train.stream) { train.stream.getTracks().forEach((t) => t.stop()); train.stream = null; }
  if (window.Neuroku3D) {
    window.Neuroku3D.setRunning(train.running);
    sync3DInstructor(false);
  } else {
    syncStageLayout();
  }
  if (metro.on || metro.visualOn) metroSyncTimer();
  if (!train.running) drawStage();
});

$("btnModeCv").addEventListener("click", async () => {
  if (!state.online) {
    toast("Для Демо CV запустите сервер (start_beta.bat).");
    return;
  }
  if (train.stream) { train.stream.getTracks().forEach((t) => t.stop()); train.stream = null; }
  stopMjpegFeed();
  $("webcamVideo").classList.add("hidden");
  if ($("selectCamera")) $("selectCamera").classList.add("hidden");
  train.mode = "cv";
  cvPartnerPrevDrops = 0;
  lastDemoDropAt = performance.now();
  setModeButtons("btnModeCv");
  updateCamConfigVisibility();
  if (window.Neuroku3D) {
    window.Neuroku3D.setRunning(false);
    sync3DInstructor(false);
  } else {
    syncStageLayout();
  }
  const nBalls = currentTargetBalls();
  try {
    if (!train.running) {
      await startTraining();
    } else {
      await stopCvBackend();
      await startSyntheticCv();
    }
    toast(`Запущен Демо CV (${currentStepCode()}, ${nBalls} мяч.) — данные идут по WebSocket.`);
  } catch (e) {
    toast("Ошибка запуска CV: " + e.message);
  }
});

["selectCamSource", "selectCamFps", "selectSideCamera", "selectCvMode", "selectBallColors", "chkAntiSkin", "chkSmartFilter"].forEach((id) => {
  const el = $(id);
  if (!el) return;
  el.addEventListener("change", async () => {
    if (id === "selectCamSource") {
      await refreshCameraList();
    }
    if (train.mode === "cam" && state.online && train.running) {
      try {
        await startCameraCv();
        const fpsLabel = id === "selectCamFps"
          ? `Режим FPS: ${$("selectCamFps").selectedOptions[0]?.textContent || "Авто"}`
          : (id === "selectSideCamera"
            ? (sideCamActive ? "Включена 2-я боковая камера (90°, 2/3 : 1/3)." : "Боковая камера (90°) выключена.")
            : (id === "selectCamSource"
              ? (isClientCamSelected() ? "Переключено на камеру этого устройства (Облако WS)." : "Переключено на камеру сервера (USB).")
              : "Параметры живой камеры применены."));
        toast(fpsLabel);
      } catch (e) { toast("Не удалось применить настройки камеры: " + e.message); }
    }
  });
});

if ($("chkPartner3d")) {
  $("chkPartner3d").addEventListener("change", () => {
    if (window.Neuroku3D && isHybridPartnerActive()) {
      window.Neuroku3D.setRunning(false);
      if (train.running) window.Neuroku3D.setPaused(false);
      sync3DInstructor(false);
    } else {
      syncStageLayout();
    }
  });
}

function togglePipSwap() {
  if (!isHybridPartnerActive()) return;
  pipSwapped = !pipSwapped;
  syncStageLayout();
}
if ($("btnSwapPip")) $("btnSwapPip").addEventListener("click", togglePipSwap);
if ($("btnSwapPipFromCam")) $("btnSwapPipFromCam").addEventListener("click", togglePipSwap);

$("btnModeCam").addEventListener("click", async () => {
  if (state.online) {
    await refreshCameraList();
    train.mode = "cam";
    cvPartnerPrevDrops = 0;
    setModeButtons("btnModeCam");
    updateCamConfigVisibility();
    if ($("selectCamera")) $("selectCamera").classList.remove("hidden");
    if (window.Neuroku3D) {
      window.Neuroku3D.setRunning(false);
      sync3DInstructor(false);
    } else {
      syncStageLayout();
    }
    try {
      if (!train.running) {
        await startTraining();
        if (train.camOk) {
          toast("Живая камера + ИИ-трекер запущены (152-ФЗ: обработка только в RAM).");
        }
      } else {
        await startCameraCv();
        train.camOk = true;
        drawStage();
        toast("Живая камера + ИИ-трекер запущены (152-ФЗ: обработка только в RAM).");
      }
    } catch (e) {
      toast("Python-камера не открылась (" + e.message + "). Переключите номер камеры или нажмите «Демо CV».");
      stopMjpegFeed();
    }
    return;
  }
  // Fallback (если сервер оффлайн)
  try {
    train.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 800, height: 480 } });
    const v = $("webcamVideo");
    v.srcObject = train.stream;
    train.mode = "cam";
    setModeButtons("btnModeCam");
    updateCamConfigVisibility();
    syncStageLayout();
    toast("Камера подключена в оффлайн-режиме браузера.");
    if (!train.running) drawStage();
  } catch (e) {
    syncStageLayout();
    toast("Камера недоступна: " + e.message + ". Остаёмся в симуляции.");
  }
});

if ($("selectCamera")) {
  $("selectCamera").addEventListener("change", async () => {
    if (train.mode === "cam" && state.online) {
      try {
        await startCameraCv();
        toast("Переключено на камеру #" + $("selectCamera").value);
      } catch (e) {
        toast("Не удалось переключить камеру: " + e.message);
      }
    }
  });
}

// ==================== T-48 / T-49: ПРИМАГНИЧИВАНИЕ МЯЧА, ШИРОКИЙ ЭКРАН И ОТДЕЛЬНОЕ ОКНО КАМЕРЫ ====================
const studioChannel = ("BroadcastChannel" in window) ? new BroadcastChannel("neuroku_studio") : null;
let magnetArmed = false;
let calibratedBalls = [];
let captureZoneState = { armed: false, state: "idle", progress: 0, x: 0.5, y: 0.5, r_norm: 0.075, preview_hex: null, hint: "" };
let lastCaptureChimeAt = 0;
let captureAnimRaf = null;

function playCaptureLockChime() {
  const now = performance.now();
  if (now - lastCaptureChimeAt < 400) return;
  lastCaptureChimeAt = now;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ac = new AudioCtx();
    const t0 = ac.currentTime;
    [587.33, 880.0].forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t0 + idx * 0.085);
      gain.gain.setValueAtTime(0.001, t0 + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.14, t0 + idx * 0.085 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + idx * 0.085 + 0.22);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0 + idx * 0.085);
      osc.stop(t0 + idx * 0.085 + 0.24);
    });
    setTimeout(() => { try { ac.close(); } catch (e) {} }, 500);
  } catch (e) {}
}

function ensureCaptureAnim() {
  if (captureAnimRaf !== null) return;
  const step = () => {
    captureAnimRaf = null;
    if (train.mode === "cam" && !train.running && (magnetArmed || (captureZoneState && captureZoneState.state === "locked"))) {
      if (typeof drawStage === "function") drawStage();
      captureAnimRaf = requestAnimationFrame(step);
    }
  };
  captureAnimRaf = requestAnimationFrame(step);
}

function syncCalibratedBalls(balls, keepPresets) {
  calibratedBalls = Array.isArray(balls) ? balls : [];
  if (typeof keepPresets === "boolean" && $("chkKeepPresets")) {
    $("chkKeepPresets").checked = keepPresets;
  }
  if ($("btnMagnetReset")) {
    $("btnMagnetReset").classList.toggle("hidden", calibratedBalls.length === 0);
  }
  const box = $("calChipsMain");
  if (!box) return;
  if (!calibratedBalls.length) {
    box.innerHTML = "";
    box.classList.add("hidden");
    return;
  }
  box.innerHTML = `<span class="cal-chips-label">🧲 Захваченные мячи:</span>` + calibratedBalls.map((b) => {
    const hex = /^#[0-9a-fA-F]{6}$/.test(String(b.hex || "")) ? b.hex : "#14b8a6";
    return `<span class="ball-chip"><span class="ball-dot" style="background:${hex}"></span><span>Мяч #${b.id}</span><button type="button" class="ball-chip-del" data-ball-id="${b.id}" title="Удалить мяч #${b.id}" aria-label="Удалить мяч #${b.id}">×</button></span>`;
  }).join("");
  box.classList.toggle("hidden", train.mode !== "cam" || !state.online);
}

if ($("calChipsMain")) {
  $("calChipsMain").addEventListener("click", async (ev) => {
    const btn = ev.target.closest(".ball-chip-del");
    if (!btn) return;
    const bid = parseInt(btn.dataset.ballId || "", 10);
    if (isNaN(bid)) return;
    try {
      const res = isRemoteCamActive()
        ? await sendRemoteCamCommand({ cmd: "delete_calibrated_ball", ball_id: bid })
        : await api(`/api/cv/calibrate_ball/${bid}`, { method: "DELETE" });
      syncCalibratedBalls(res.calibrated_balls || []);
      toast(`Мяч #${bid} удалён из магнита.`);
      if (studioChannel) {
        studioChannel.postMessage({
          type: "calibrated",
          calibrated: calibratedBalls,
          keep_presets: Boolean($("chkKeepPresets")?.checked),
        });
      }
    } catch (e) { toast("Удаление мяча: " + e.message); }
  });
}

function applyCaptureZoneMain(cz, fromWs = false) {
  const next = (cz && typeof cz === "object")
    ? {
        armed: Boolean(cz.armed),
        x: typeof cz.x === "number" ? cz.x : 0.5,
        y: typeof cz.y === "number" ? cz.y : 0.5,
        r_norm: typeof cz.r_norm === "number" ? cz.r_norm : 0.075,
        progress: typeof cz.progress === "number" ? cz.progress : 0,
        state: String(cz.state || (cz.armed ? "waiting" : "idle")),
        preview_hex: cz.preview_hex || null,
        hint: cz.hint || "",
        just_locked: Boolean(cz.just_locked),
      }
    : { armed: false, x: 0.5, y: 0.5, r_norm: 0.075, progress: 0, state: "idle", preview_hex: null, hint: "", just_locked: false };
  captureZoneState = next;
  magnetArmed = next.armed;
  const btn = $("btnMagnetBall");
  if (btn) btn.classList.toggle("armed", magnetArmed);
  if (canvas) canvas.classList.toggle("magnet-armed", magnetArmed);
  const banner = $("magnetBannerMain");
  if (banner) banner.classList.toggle("show", Boolean(magnetArmed && train.mode === "cam" && !pipSwapped));
  const bTxt = $("magnetBannerMainText");
  if (bTxt && next.hint) {
    bTxt.textContent = "🧲 " + next.hint + " (или Пробел / клик по мячу)";
  }
  if (next.just_locked && fromWs) {
    playCaptureLockChime();
    if (Array.isArray(cz.calibrated_balls)) {
      syncCalibratedBalls(cz.calibrated_balls, cz.keep_presets);
    } else {
      api("/api/cv/status").then((st) => {
        if (st && Array.isArray(st.calibrated_balls)) syncCalibratedBalls(st.calibrated_balls, st.keep_presets);
      }).catch(() => {});
    }
    const cap = cz.ball || { id: "?" };
    coachSay(`✓ Мяч #${cap.id} захвачен автоматически! Можно жонглировать.`);
    toast(`✓ Мяч #${cap.id} захвачен!`);
    if (studioChannel) {
      studioChannel.postMessage({
        type: "calibrated",
        calibrated: calibratedBalls,
        keep_presets: Boolean($("chkKeepPresets")?.checked),
      });
    }
  }
  if (magnetArmed || next.state === "locked") ensureCaptureAnim();
  if (typeof drawStage === "function") drawStage();
}

function setMagnetArmed(on) {
  applyCaptureZoneMain(
    on
      ? { armed: true, x: 0.5, y: 0.5, r_norm: 0.075, progress: 0, state: "waiting", preview_hex: null, hint: "Поднесите мяч в круг и держите 1.2 сек" }
      : { armed: false, state: "idle", progress: 0 },
    false
  );
}

async function requestCaptureZoneMain(armed) {
  const keepPresets = Boolean($("chkKeepPresets")?.checked);
  setMagnetArmed(armed);
  try {
    const res = isRemoteCamActive()
      ? await sendRemoteCamCommand({ cmd: "capture_zone", armed: Boolean(armed), replace: false, keep_presets: keepPresets })
      : await api("/api/cv/capture_zone", {
          method: "POST",
          body: { armed: Boolean(armed), replace: false, keep_presets: keepPresets },
        });
    if (res && res.capture_zone) applyCaptureZoneMain(res.capture_zone, false);
  } catch (e) {
    if (armed) {
      setMagnetArmed(false);
      toast("Зона захвата: " + e.message);
    }
  }
}

let magnetBusy = false;
async function calibrateBallAt(xNorm, yNorm) {
  if (!magnetArmed || train.mode !== "cam" || !state.online || magnetBusy) return;
  if (xNorm < 0.02 || xNorm > 0.98 || yNorm < 0.02 || yNorm > 0.98) return;
  magnetBusy = true;
  try {
    const keepPresets = Boolean($("chkKeepPresets")?.checked);
    const res = isRemoteCamActive()
      ? await sendRemoteCamCommand({ cmd: "calibrate_ball", x_norm: xNorm, y_norm: yNorm, radius_norm: 0.045, replace: false, keep_presets: keepPresets })
      : await api("/api/cv/calibrate_ball", {
          method: "POST",
          body: { x_norm: xNorm, y_norm: yNorm, radius_norm: 0.045, replace: false, keep_presets: keepPresets },
        });
    playCaptureLockChime();
    applyCaptureZoneMain({
      armed: false, x: 0.5, y: 0.5, r_norm: 0.075, progress: 1.0,
      state: "locked", preview_hex: (res.ball || {}).hex || null, hint: "✓ МЯЧ ЗАХВАЧЕН!",
    }, false);
    setTimeout(() => {
      if (captureZoneState && captureZoneState.state === "locked" && !captureZoneState.armed) {
        setMagnetArmed(false);
      }
    }, 1800);
    syncCalibratedBalls(res.calibrated_balls || [], res.keep_presets);
    const cap = res.ball || res.captured || { id: "?", h: "?", s: "?" };
    coachSay(`✓ Мяч #${cap.id} захвачен (H=${cap.h}, S=${cap.s})!`);
    toast(`✓ Мяч #${cap.id} захвачен!`);
    if (studioChannel) {
      studioChannel.postMessage({
        type: "calibrated",
        calibrated: calibratedBalls,
        keep_presets: Boolean($("chkKeepPresets")?.checked),
      });
    }
  } catch (e) {
    toast("Захват мяча: " + e.message);
  } finally {
    magnetBusy = false;
  }
}

if ($("btnMagnetBall")) {
  $("btnMagnetBall").addEventListener("click", async () => {
    if (train.mode !== "cam" || !state.online) {
      toast("Переключитесь в режим «📷 Камера + ИИ».");
      return;
    }
    if (!train.running) await startTraining();
    await requestCaptureZoneMain(!magnetArmed);
    if (magnetArmed) {
      coachSay("🧲 Поднесите мяч в круг в центре и держите 1.2 сек (или нажмите Пробел / кликните по мячу)!");
      toast("Поднесите мяч в круг в центре и держите 1.2 сек (или Пробел).");
    }
  });
}

if ($("btnCaptureCenterMain")) {
  $("btnCaptureCenterMain").addEventListener("click", (ev) => {
    ev.stopPropagation();
    calibrateBallAt(0.5, 0.5);
  });
}

if ($("btnHideCaptureMain")) {
  $("btnHideCaptureMain").addEventListener("click", (ev) => {
    ev.stopPropagation();
    requestCaptureZoneMain(false);
  });
}

document.addEventListener("keydown", (ev) => {
  if (!magnetArmed || train.mode !== "cam" || !state.online) return;
  const tag = (ev.target && ev.target.tagName) || "";
  if ((tag === "INPUT" && ev.target.type !== "checkbox") || tag === "TEXTAREA" || tag === "SELECT") return;
  if (ev.code === "Space" || ev.key === " ") {
    ev.preventDefault();
    ev.stopPropagation();
    calibrateBallAt(0.5, 0.5);
  } else if (ev.key === "Escape") {
    ev.preventDefault();
    requestCaptureZoneMain(false);
  }
});

if ($("btnMagnetReset")) {
  $("btnMagnetReset").addEventListener("click", async () => {
    try {
      const res = isRemoteCamActive()
        ? await sendRemoteCamCommand({ cmd: "calibrate_reset" })
        : await api("/api/cv/calibrate_reset", { method: "POST" });
      syncCalibratedBalls(res.calibrated_balls || [], false);
      setMagnetArmed(false);
      toast("Магнит сброшен — используются стандартные цвета.");
      if (studioChannel) studioChannel.postMessage({ type: "calibrated", calibrated: [], keep_presets: false });
    } catch (e) { toast("Сброс магнита: " + e.message); }
  });
}

if (canvas) {
  canvas.addEventListener("click", (ev) => {
    if (!magnetArmed || train.mode !== "cam" || !state.online) return;
    const rect = canvas.getBoundingClientRect();
    const xNorm = (ev.clientX - rect.left) / rect.width;
    const yNorm = (ev.clientY - rect.top) / rect.height;
    calibrateBallAt(xNorm, yNorm);
  });
}

if ($("btnPopoutCam")) {
  $("btnPopoutCam").addEventListener("click", () => {
    const url = withAuthQuery("/camera_studio.html", { session_id: getActiveSessionId() });
    window.open(url, "neuroku_camera_studio", "width=1280,height=800,resizable=yes");
  });
}

if ($("btnWideStage")) {
  $("btnWideStage").addEventListener("click", () => {
    const layout = document.querySelector(".training-layout");
    if (!layout) return;
    const wide = layout.classList.toggle("wide-stage");
    $("btnWideStage").textContent = wide ? "↙ Обычный вид" : "⛶ Крупно";
  });
}

if ($("btnQuickTestStage")) {
  $("btnQuickTestStage").addEventListener("click", () => {
    if ($("btnPlacement")) $("btnPlacement").click();
  });
}

if (studioChannel) {
  studioChannel.onmessage = (ev) => {
    const d = ev.data || {};
    if (d.type === "start_placement" && $("btnPlacement")) {
      showTab("training");
      $("btnPlacement").click();
    } else if (d.type === "studio_hello") {
      broadcastStudioContext();
    } else if (d.type === "auth_token" && d.token) {
      setApiToken(d.token);
      hideTokenModal();
      initBackend();
    } else if (d.type === "calibrated" && Array.isArray(d.calibrated)) {
      syncCalibratedBalls(d.calibrated, d.keep_presets);
    } else if (d.type === "cam_started") {
      train.mode = "cam";
      setModeButtons("btnModeCam");
      if (Array.isArray(d.calibrated)) syncCalibratedBalls(d.calibrated, d.keep_presets);
      updateCamConfigVisibility();
    } else if (d.type === "cam_stopped") {
      stopMjpegFeed();
    }
  };
}

// Видеозахват (T-24 / T-49): запись сцены/камеры в webm.
// Автономный режим веб-камеры браузера (train.stream) — сырой поток камеры (без оверлея);
// режим Python-камеры (MJPEG) и симуляции — запись канваса сцены с CV-оверлеем (canvas.captureStream).
const rec = { active: false, recorder: null, chunks: [], startedAt: 0, timer: null };
function stopRecording() {
  if (!rec.active) return;
  rec.active = false;
  clearInterval(rec.timer);
  try { rec.recorder.stop(); } catch (e) { /* уже остановлен */ }
}
$("btnRecord").addEventListener("click", () => {
  if (rec.active) { stopRecordingUI(); return; }
  let stream, what, isRawWebCam = false;
  if (train.mode === "cam" && train.stream) {
    stream = train.stream;
    what = "сырой поток веб-камеры (без оверлея)";
    isRawWebCam = true;
  } else if (train.mode === "cam") {
    stream = canvas.captureStream(60);
    what = "канвас камеры с CV-оверлеем";
  } else {
    const capCanvas = (train.mode === "sim" && window.Neuroku3D?.getCanvas()) || canvas;
    stream = capCanvas.captureStream(60);
    what = train.mode === "sim" && window.Neuroku3D ? "3D-сцена инструктора" : "канвас сцены с оверлеем";
  }
  let mime = "video/webm;codecs=vp9";
  if (!MediaRecorder.isTypeSupported(mime)) mime = "video/webm;codecs=vp8";
  if (!MediaRecorder.isTypeSupported(mime)) mime = "video/webm";
  try {
    rec.recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  } catch (e) { toast("Запись недоступна: " + e.message); return; }
  rec.chunks = [];
  rec.recorder.ondataavailable = (e) => { if (e.data && e.data.size) rec.chunks.push(e.data); };
  rec.recorder.onstop = () => {
    const blob = new Blob(rec.chunks, { type: "video/webm" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `jagli_rec_${new Date().toISOString().replace(/[:.]/g, "-")}.webm`;
    a.click();
    URL.revokeObjectURL(a.href);
    const mb = (blob.size / 1048576).toFixed(1);
    const hint = isRawWebCam
      ? "пригодно для ingest_video.py."
      : "запись канваса с оверлеем для разбора техники (не сырой клип).";
    toast(`Запись сохранена (${mb} МБ, ${what}) — ${hint}`);
  };
  rec.active = true;
  rec.startedAt = performance.now();
  rec.recorder.start(500);
  $("btnRecord").textContent = "■ Стоп (0:00)";
  $("btnRecord").classList.add("rec-active");
  rec.timer = setInterval(() => {
    const s = Math.floor((performance.now() - rec.startedAt) / 1000);
    $("btnRecord").textContent = `■ Стоп (${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")})`;
  }, 1000);
  toast(`● Идёт запись: ${what}. Остановка — той же кнопкой.`);
});
function stopRecordingUI() {
  stopRecording();
  $("btnRecord").textContent = "● Запись";
  $("btnRecord").classList.remove("rec-active");
}

// Метроном (WebAudio + беззвучный визуальный ритм для подкогорты 3б — T-20/T-44)
const metro = { on: false, visualOn: false, timer: null, ctx: null, lastPulseAt: 0 };
function metroTick() {
  if (metro.visualOn) {
    metro.lastPulseAt = performance.now();
    if (train.mode === "sim" && window.Neuroku3D) window.Neuroku3D.triggerVisualPulse();
    else if (!train.running) drawStage();
  }
  if (!metro.on) return;
  if (!metro.ctx) metro.ctx = new (window.AudioContext || window.webkitAudioContext)();
  const o = metro.ctx.createOscillator(), g = metro.ctx.createGain();
  o.frequency.value = 880; g.gain.setValueAtTime(0.08, metro.ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, metro.ctx.currentTime + 0.08);
  o.connect(g); g.connect(metro.ctx.destination);
  o.start(); o.stop(metro.ctx.currentTime + 0.09);
}
function metroSyncTimer() {
  clearInterval(metro.timer);
  metro.timer = null;
  if (!metro.on && !metro.visualOn) return;
  // В 3D-режиме (и в живом показе, и в сессии) метроном тикает строго по тактам 3D-физики (0 мс рассинхрона!)
  if (train.mode === "sim" && !isCvFresh() && window.Neuroku3D && !window.Neuroku3D.getState().paused) return;
  metroTick();
  metro.timer = setInterval(metroTick, 60000 / (parseInt($("bpmRange").value, 10) || 110));
}
function metroStart() { metroSyncTimer(); }
$("btnMetronome").addEventListener("click", () => {
  metro.on = !metro.on;
  $("btnMetronome").textContent = metro.on ? "🎵 Метроном: ВКЛ" : "🎵 Метроном: ВЫКЛ";
  metroSyncTimer();
});
if ($("btnVisualMetro")) {
  $("btnVisualMetro").addEventListener("click", () => {
    metro.visualOn = !metro.visualOn;
    $("btnVisualMetro").textContent = metro.visualOn ? "👁 Визуальный ритм: ВКЛ" : "👁 Визуальный ритм: ВЫКЛ";
    $("btnVisualMetro").classList.toggle("btn-visual-on", metro.visualOn);
    metroSyncTimer();
    toast(metro.visualOn ? "Включён беззвучный визуальный ритм (подкогорта 3б)" : "Визуальный ритм выключен");
  });
}
$("bpmRange").addEventListener("input", () => {
  $("bpmVal").textContent = $("bpmRange").value;
  sync3DInstructor(false);
  if (metro.on || metro.visualOn) metroSyncTimer();
});

// ==================== T-20 / T-57: 9 СТУПЕНЕЙ L1..L9, ВХОДНОЙ ТЕСТ, САЙТСВОП ====================
const SITESWAPS = [
  { code: "333", desc: "база: три ровных броска одинаковой высоты" },
  { code: "441", desc: "два средних + низкая передача — смена высоты без сбоя ритма" },
  { code: "531", desc: "высокий–средний–низкий — темп и панорамное зрение" },
  { code: "552", desc: "два высоких и перенос — пауза для дыхания и плоскости" },
];
const SITESWAP_TIPS = SITESWAPS.slice(1).map((s) => `Сайтсвоп ${s.code}: ${s.desc}.`);

function buildStepLadder() {
  const ladder = $("stepLadder");
  if (!ladder || ladder.children.length === CURRICULUM_STEPS.length) return;
  ladder.innerHTML = "";
  CURRICULUM_STEPS.forEach((st) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "step-chip";
    btn.dataset.step = st.code;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", "false");
    btn.title = `${st.title} (${st.balls} мяч., ${st.bpm} BPM)`;
    btn.innerHTML = '<span class="step-chip-code"></span><span class="step-chip-lbl"></span>';
    btn.querySelector(".step-chip-code").textContent = st.code;
    btn.querySelector(".step-chip-lbl").textContent = st.short;
    btn.addEventListener("click", () => {
      const sel = $("selectLevel");
      if (!sel || sel.value === st.code) return;
      sel.value = st.code;
      sel.dispatchEvent(new Event("change"));
    });
    ladder.appendChild(btn);
  });
}

function renderLevelPanel() {
  buildStepLadder();
  const st = currentStep();
  if ($("levelGoal")) $("levelGoal").textContent = st.title + " — " + st.goal;
  if ($("levelAdvance")) $("levelAdvance").textContent = "Критерий перехода: " + st.advance;
  if ($("levelAdaptHint")) {
    $("levelAdaptHint").textContent = st.adapt || "";
    $("levelAdaptHint").classList.toggle("hidden", !st.adapt);
  }
  $$("#stepLadder .step-chip").forEach((btn) => {
    const isAct = btn.dataset.step === st.code;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", isAct ? "true" : "false");
  });
  if ($("siteswapPanel")) $("siteswapPanel").classList.toggle("hidden", st.code !== "L9");
  if ($("instructorPassWrap")) $("instructorPassWrap").classList.toggle("manual-highlight", Boolean(st.manualCheck));
  const p = state.participants.find((x) => x.subject_id === state.activeSubject);
  if ($("sittingChip")) $("sittingChip").classList.toggle("hidden", !(p && p.position === "sitting"));
}

if ($("siteswapList")) {
  $("siteswapList").innerHTML = SITESWAPS
    .map((s) => `<div class="siteswap-item"><span class="siteswap-code">${s.code}</span><span>${s.desc}</span></div>`)
    .join("");
}

// Метрики текущей ступени: из живого CV, если он использовался, иначе из симуляции
function stageMetrics() {
  if (cvLive.usedInSession && cvLive.metrics) {
    const m = cvLive.metrics;
    const th = m.throws ?? 0;
    return {
      throws: th,
      catchRate: th ? (100 * (m.catches ?? 0)) / th : 0,
      rhythm: m.rhythm_pct ?? 0,
      symmetry: m.symmetry_pct ?? 0,
    };
  }
  const m = computeMetrics();
  return { throws: train.throws, catchRate: m.catchRate, rhythm: m.rhythm, symmetry: m.symmetry };
}

function isStepMastered(st, m) {
  const manualOk = Boolean($("chkInstructorPass")?.checked);
  switch (st.code) {
    case "L1": return manualOk;
    case "L2": return m.throws >= 10 && m.catchRate >= 80;
    case "L3": return manualOk && m.throws >= 10 && m.catchRate >= 80;
    case "L4": return m.throws >= 12 && m.catchRate >= 80 && m.symmetry >= 75;
    case "L5": return manualOk && m.throws >= 10 && m.catchRate >= 75;
    case "L6": return m.throws >= 12 && m.catchRate >= 85 && m.rhythm >= 70;
    case "L7": return m.throws >= 16 && m.catchRate >= 80 && m.rhythm >= 70;
    case "L8": return manualOk && m.throws >= 12 && m.catchRate >= 75;
    default: return false;
  }
}

// Подсказка «ступень освоена» во время обычной сессии (вне входного теста)
const masteryNotified = {};
setInterval(() => {
  if (!train.running || placement.active) return;
  const st = currentStep();
  if (st.code === "L9" || masteryNotified[st.code]) return;
  const m = stageMetrics();
  if (isStepMastered(st, m)) {
    masteryNotified[st.code] = true;
    const nextSt = CURRICULUM_STEPS[st.order] || null;
    const tail = nextSt ? `переходите на ${nextSt.code} (${nextSt.short})!` : "можно закреплять результат!";
    const msg = `Ступень ${st.code} освоена (${m.throws} бросков, поимки ${Math.round(m.catchRate)}%) — ${tail}`;
    coachSay(msg);
    toast(msg);
    speak("Уровень освоен. Переходим дальше, когда готовы.", "mastered");
  }
}, 4000);

$("selectLevel").addEventListener("change", async () => {
  const st = currentStep();
  Object.keys(masteryNotified).forEach((k) => delete masteryNotified[k]);
  if ($("chkInstructorPass")) $("chkInstructorPass").checked = false;
  if ($("selectMastery")) $("selectMastery").value = "in_progress";
  if ($("bpmRange")) $("bpmRange").value = String(st.bpm);
  if ($("bpmVal")) $("bpmVal").textContent = String(st.bpm);
  initSiteswap(st.siteswap);
  if (!train.running) drawStage();
  if (metro.on || metro.visualOn) metroSyncTimer();
  renderLevelPanel();
  toast(`${st.title} (${st.balls} мяч.). Рекомендуемый темп: ${st.bpm} BPM.`);
  speak(st.voiceText, st.voiceKey);
  // При смене ступени во время активной камеры или Демо CV перезапускаем CV с нужным числом мячей
  if (train.running && state.online && !placement.active) {
    try {
      if (train.mode === "cam") {
        await startCameraCv();
        toast(`Живая камера переключена на ${st.code} (${st.balls} мяч.).`);
      } else if (train.mode === "cv") {
        await stopCvBackend();
        await startSyntheticCv();
        toast(`Демо CV переключено на ${st.code} (${st.balls} мяч.).`);
      }
    } catch (e) {
      toast("Перезапуск CV под новую ступень: " + e.message);
    }
  }
});

if ($("selectAdaptation")) {
  $("selectAdaptation").addEventListener("change", () => {
    const mode = $("selectAdaptation").value;
    if (mode === "visual_metronome") {
      if (!metro.visualOn) {
        metro.visualOn = true;
        if ($("btnVisualMetro")) {
          $("btnVisualMetro").textContent = "👁 Визуальный ритм: ВКЛ";
          $("btnVisualMetro").classList.add("btn-visual-on");
        }
        metroSyncTimer();
      }
      toast("Адаптация: включён беззвучный визуальный ритм (3б).");
    } else if (mode === "silent_touch") {
      toast("Адаптация 3б: тихие касания бедра/плеча вместо громкого хлопка.");
    } else if (mode === "seated_orthosis") {
      postureUserOverride = null;
      toast("Адаптация 3а/3б: режим сидя / в ортезах.");
    } else if (mode === "with_support") {
      toast("Адаптация: выполнение упражнения с опорой.");
    } else if (mode === "tactile_balls") {
      toast("Адаптация 3а/3б: тактильные мячи для сенсорной обратной связи.");
    } else if (mode === "standard") {
      postureUserOverride = null;
    }
    sync3DInstructor(false);
  });
}
if ($("selectMastery") && $("chkInstructorPass")) {
  $("selectMastery").addEventListener("change", () => {
    $("chkInstructorPass").checked = $("selectMastery").value !== "in_progress";
  });
  $("chkInstructorPass").addEventListener("change", () => {
    if ($("chkInstructorPass").checked && $("selectMastery").value === "in_progress") {
      $("selectMastery").value = "passed";
    } else if (!$("chkInstructorPass").checked) {
      $("selectMastery").value = "in_progress";
    }
  });
}

// Входной тест: 3 пробы по 20 с (L2 → L7 → L9: 1 → 2 → 3 мяча), подбор стартовой ступени L1/L3/L8/L9
const PLACEMENT_PROBES = ["L2", "L7", "L9"];
const PLACEMENT_REC = ["L1", "L3", "L8", "L9"];
const placement = { active: false, stage: 0, passedStages: 0, stageEndAt: 0, tickTimer: null };
const PLACEMENT_STAGE_MS = 20000;

async function startPlacement() {
  if (placement.active) {
    await finishPlacement("Входной тест прерван — оставлена ступень " + currentStepCode() + ".", currentStepCode());
    return;
  }
  placement.active = true;
  placement.stage = 0;
  placement.passedStages = 0;
  $("btnPlacement").textContent = "⏹ Прервать тест";
  const intro = "Входной тест. Три ступени по двадцать секунд: один, два и три мяча. Начинаем с одного мяча.";
  coachSay(intro);
  speak(intro, "test_start");
  await ensureSession();
  await nextPlacementStage();
}

async function nextPlacementStage() {
  placement.stage += 1;
  if (placement.stage > PLACEMENT_PROBES.length) { await finishPlacement(null); return; }
  if (train.running) await stopTraining();
  const probeCode = PLACEMENT_PROBES[placement.stage - 1];
  const st = CURRICULUM_BY_CODE[probeCode];
  $("selectLevel").value = probeCode;
  if ($("bpmRange")) $("bpmRange").value = String(st.bpm);
  if ($("bpmVal")) $("bpmVal").textContent = String(st.bpm);
  if (metro.on || metro.visualOn) metroSyncTimer();
  initSiteswap(st.siteswap);
  renderLevelPanel();
  if (placement.stage === 2) speak("Ступень два — два мяча. Тот же мягкий бросок.", "stage2");
  if (placement.stage === 3) speak("Ступень три — каскад. Смотрим в верх дуги.", "stage3");
  await startTraining();
  if (!placement.active) return;
  placement.stageEndAt = performance.now() + PLACEMENT_STAGE_MS;
  $("placementStatus").classList.remove("hidden");
  placementTick();
}

function placementTick() {
  if (!placement.active) return;
  const left = Math.max(0, placement.stageEndAt - performance.now());
  const probeCode = PLACEMENT_PROBES[placement.stage - 1] || currentStepCode();
  const st = CURRICULUM_BY_CODE[probeCode] || currentStep();
  $("placementStatus").textContent = `Тест ${placement.stage}/3 (${probeCode}, ${st.balls} мяч.): ${Math.ceil(left / 1000)} с`;
  if (left <= 0) evaluatePlacementStage();
  else placement.tickTimer = setTimeout(placementTick, 500);
}

function evaluatePlacementStage() {
  const m = stageMetrics();
  const pass = m.throws >= 8 && m.catchRate >= 80;
  const probeCode = PLACEMENT_PROBES[placement.stage - 1] || currentStepCode();
  coachSay(`Проба ${placement.stage}/3 (${probeCode}): бросков ${m.throws}, поимки ${Math.round(m.catchRate)}% — ${pass ? "зачёт ✔" : "стоп ✋"}`);
  if (pass) placement.passedStages = placement.stage;
  if (pass && placement.stage < PLACEMENT_PROBES.length) nextPlacementStage();
  else finishPlacement(null);
}

async function finishPlacement(note, forcedCode = null) {
  clearTimeout(placement.tickTimer);
  const recCode = forcedCode || PLACEMENT_REC[clamp(placement.passedStages, 0, PLACEMENT_REC.length - 1)];
  const recStep = CURRICULUM_BY_CODE[recCode] || CURRICULUM_BY_CODE.L1;
  placement.active = false;
  if (train.running) await stopTraining();
  $("placementStatus").classList.add("hidden");
  $("btnPlacement").textContent = "🎯 Тест";
  $("selectLevel").value = recStep.code;
  if ($("chkInstructorPass")) $("chkInstructorPass").checked = false;
  if ($("bpmRange")) $("bpmRange").value = String(recStep.bpm);
  if ($("bpmVal")) $("bpmVal").textContent = String(recStep.bpm);
  if (metro.on || metro.visualOn) metroSyncTimer();
  initSiteswap(recStep.siteswap);
  renderLevelPanel();
  drawStage();
  const msg = note || `Входной тест завершён: рекомендуемая ступень — ${recStep.code} (${recStep.short}).`;
  toast(msg);
  coachSay(msg + " " + recStep.goal);
  if (!note) speak("Тест завершён. Ваш уровень определён. Начинаем спокойно.", "test_done");
}

$("btnPlacement").addEventListener("click", () => { startPlacement(); });

renderLevelPanel();

// ==================== T-21: ЖИВАЯ ОБРАТНАЯ СВЯЗЬ — текст + звук (Kimi, 23.11) ====================
// Звуковые сигналы тренера (WebAudio, без внешних файлов)
// ВАЖНО: звук ВЫКЛЮЧЕН по умолчанию — включает только сам участник
// кнопкой 🔔; выбор запоминается в localStorage. Фразы — только предзаписанные wav.
const coachFx = { sound: false, ctx: null, lastAt: {}, lastAny: 0, audio: null };
function cue(kind) {
  if (!coachFx.sound) return;
  try {
    if (!coachFx.ctx) coachFx.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const ac = coachFx.ctx;
    const play = (f, t0, dur, vol = 0.07) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(vol, ac.currentTime + t0);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t0 + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + dur + 0.02);
    };
    if (kind === "drop") play(180, 0, 0.25, 0.09);                       // низкий — ронение
    else if (kind === "warn") { play(440, 0, 0.08); play(440, 0.12, 0.08); } // двойной — сбой
    else if (kind === "praise") { play(660, 0, 0.1); play(880, 0.1, 0.14); } // вверх — успех
  } catch (e) { /* аудио недоступно — работаем молча */ }
}

// Озвучка тренера: ТОЛЬКО предгенерённый голос Джарвиса (voice/<key>.wav, XTTS v2), L1..L9 + 3-фазный протокол.
const voiceCoach = _NM.voice ? _NM.voice.createVoiceCoach() : null;
if (voiceCoach) voiceCoach.loadManifest();
const JARVIS_VOICE_KEYS = new Set([
  "test_start", "stage2", "stage3", "test_done",
  "level1", "level2", "level3",
  "step_l1", "step_l2", "step_l3", "step_l4", "step_l5", "step_l6", "step_l7", "step_l8", "step_l9",
  "phase_rest_pre", "phase_active", "phase_recovery_post",
  "drop", "catch", "rhythm", "sym", "elbow", "focus", "praise", "breath",
  "mastered", "session_done",
]);
function speak(text, key) {
  if (!coachFx.sound || !key || !JARVIS_VOICE_KEYS.has(key)) return;
  if (voiceCoach) {
    voiceCoach.playKey(key, coachFx.sound);
    return;
  }
  try {
    if (coachFx.audio) {
      coachFx.audio.onended = null;
      coachFx.audio.onerror = null;
      coachFx.audio.pause();
      coachFx.audio = null;
    }
    const a = new Audio("voice/" + key + ".wav");
    a.volume = 0.95;
    coachFx.audio = a;
    const clear = () => { if (coachFx.audio === a) coachFx.audio = null; };
    a.onended = clear;
    a.onerror = clear;
    a.play().catch(clear);
  } catch (e) { /* молчим, стандартный TTS не включаем */ }
}

if ($("btnCoachSound")) {
  try { coachFx.sound = localStorage.getItem("jagli_sound") === "1"; } catch (e) { /* пусто */ }
  $("btnCoachSound").textContent = coachFx.sound ? "🔔 Звук: ВКЛ" : "🔕 Звук: ВЫКЛ";
  $("btnCoachSound").addEventListener("click", () => {
    coachFx.sound = !coachFx.sound;
    try { localStorage.setItem("jagli_sound", coachFx.sound ? "1" : "0"); } catch (e) { /* пусто */ }
    if (!coachFx.sound) { // выключили — глушим всё звучащее сразу
      if (voiceCoach) voiceCoach.stop();
      if (coachFx.audio) { coachFx.audio.pause(); coachFx.audio = null; }
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    }
    $("btnCoachSound").textContent = coachFx.sound ? "🔔 Звук: ВКЛ" : "🔕 Звук: ВЫКЛ";
    toast(coachFx.sound ? "Звуковые подсказки включены" : "Звуковые подсказки выключены");
  });
}

// Правила живых подсказок: срабатывают по метрикам сессии, с антиспам-кулдаунами
let coachPrevDrops = 0;
function coachLive() {
  if (!train.running || placement.active) return;
  const now = performance.now();
  const curDrops = (cvLive.usedInSession && cvLive.metrics && typeof cvLive.metrics.drops === "number")
    ? cvLive.metrics.drops
    : train.drops;
  // 1) свежее ронение — вне очереди, но со своим кулдауном
  if (curDrops > coachPrevDrops) {
    coachPrevDrops = curDrops;
    if (now - (coachFx.lastAt.drop || 0) > 9000) {
      coachFx.lastAt.drop = now; coachFx.lastAny = now;
      const msg = "Упал — спокойно подняли и снова в ритм. Взгляд держим вверху.";
      coachSay(msg);
      cue("drop");
      speak(msg, "drop");
    }
    return;
  }
  if (curDrops < coachPrevDrops) {
    coachPrevDrops = curDrops;
  }
  if (now - coachFx.lastAny < 6000) return; // общий антиспам
  const m = stageMetrics();
  const sym = cvLive.usedInSession && cvLive.metrics && cvLive.metrics.symmetry_pct != null
    ? cvLive.metrics.symmetry_pct : computeMetrics().symmetry;
  const say = (key, msg, kind) => {
    coachFx.lastAt[key] = now; coachFx.lastAny = now;
    coachSay(msg); cue(kind); speak(msg, key);
  };
  if (m.throws >= 10 && m.catchRate < 70)
    return say("catch", "Много промахов. Сбавьте темп и бросайте чуть выше.", "warn");
  if (m.throws >= 12 && m.rhythm < 50)
    return say("rhythm", "Ритм плывёт. Бросок — по щелчку. Не спешите.", "warn");
  if (m.throws >= 12 && sym < 70)
    return say("sym", "Одна рука бросает ниже. Добавьте ей высоты.", "warn");
  if (cvLive.usedInSession && cvLive.metrics) {
    const elL = cvLive.metrics.elbow_angle_left_deg;
    const elR = cvLive.metrics.elbow_angle_right_deg;
    const badL = elL != null && (elL < 65 || elL > 120);
    const badR = elR != null && (elR < 65 || elR > 120);
    if ((badL || badR) && now - (coachFx.lastAt.elbow || 0) > 12000) {
      return say("elbow", "Держите локти ближе к 90° у корпуса — бросок идёт из предплечья.", "warn");
    }
  }
  if (m.throws >= 20 && m.catchRate >= 90 && m.rhythm >= 70)
    return say("praise", "Отличная серия. Ровно, спокойно. Держим темп.", "praise");
}
setInterval(coachLive, 2000);

// Сохранение сессии → тест ПОСЛЕ (защита от двойного клика и повтора событий)
let savingSession = false;
const eventOutbox = new JagliEventOutbox(localStorage, (sid, events) =>
  api(`/api/sessions/${sid}/events`, { method: "POST", body: events, signal: AbortSignal.timeout(15000) }));
let eventStorageError = false;
function recordTrainingEvent(event) {
  train.events.push(event);
  if (!state.current?.remote) return;
  try { eventOutbox.enqueue(state.current.id, event); }
  catch (err) {
    if (!eventStorageError) {
      eventStorageError = true;
      toast("Не удалось записать резерв событий. Сохраните сессию перед закрытием: " + err.message);
      void stopTraining();
    }
  }
}
setInterval(() => {
  if (state.online && (!state.tokenRequired || getApiToken())) {
    eventOutbox.flush().catch(() => { /* очередь остаётся до следующего подтверждения */ });
  }
}, 2000);
window.addEventListener("beforeunload", (event) => {
  if (eventStorageError || (train.running && train.events.length)) {
    event.preventDefault();
    event.returnValue = "";
  }
});
$("btnSaveSession").addEventListener("click", async () => {
  if (savingSession) return;
  savingSession = true;
  const saveBtn = $("btnSaveSession");
  if (saveBtn) saveBtn.disabled = true;
  try {
    if (train.running) await stopTraining();
    const cur = await ensureSession();
    const useCv = cvLive.usedInSession && cvLive.metrics;
    const cm = cvLive.metrics || {};
    const m = computeMetrics();
    const cvSigSrc = cvLive.signalSource || (train.mode === "cam" ? "camera" : "synthetic");
    const protoMeta = currentSessionProtocolMeta();
    const payload = useCv
      ? {
          ended_at: new Date().toISOString(),
          ...protoMeta,
          signal_source: cvSigSrc,
          throws: cm.throws ?? 0,
          catches: cm.catches ?? 0,
          drops: cm.drops ?? 0,
          symmetry_pct: cm.symmetry_pct != null ? Math.round(cm.symmetry_pct * 10) / 10 : null,
          rhythm_pct: cm.rhythm_pct != null ? Math.round(cm.rhythm_pct * 10) / 10 : null,
          apex_height_norm: cm.apex_height_norm != null ? Math.round(cm.apex_height_norm * 100) / 100 : null,
          technique_index: cm.technique_index != null ? Math.round(cm.technique_index) : null,
          elbow_angle_left_deg: cm.elbow_angle_left_deg != null ? Math.round(cm.elbow_angle_left_deg * 10) / 10 : null,
          elbow_angle_right_deg: cm.elbow_angle_right_deg != null ? Math.round(cm.elbow_angle_right_deg * 10) / 10 : null,
          normalized_jerk: cm.normalized_jerk != null ? Math.round(cm.normalized_jerk * 100) / 100 : null,
          ldlj: cm.ldlj != null ? Math.round(cm.ldlj * 1000) / 1000 : null,
          sparc: cm.sparc != null ? Math.round(cm.sparc * 1000) / 1000 : null,
          summary: {
            cycle_wrist_nj_left: cm.cycle_wrist_nj_left ?? null,
            cycle_wrist_nj_right: cm.cycle_wrist_nj_right ?? null,
            nmj_asymmetry_pct: cm.nmj_asymmetry_pct ?? null,
            l3_mastery: cm.l3_mastery ?? null,
            detected_siteswap: cm.detected_siteswap ?? null,
            claps_total: cm.claps_total ?? 0,
            posture_violation: Boolean(cm.posture_violation),
          },
        }
      : {
          ended_at: new Date().toISOString(),
          ...protoMeta,
          signal_source: "sim",
          throws: train.throws, catches: train.catches, drops: train.drops,
          symmetry_pct: train.throws > 0 ? Math.round(m.symmetry * 10) / 10 : null,
          rhythm_pct: train.throwIntervals.length > 3 ? Math.round(m.rhythm * 10) / 10 : null,
          apex_height_norm: train.apexHeights.length > 0 ? Math.round(m.apexN * 100) / 100 : null,
          technique_index: train.throws > 0 ? m.tech : null,
        };
    if (typeof collectBioAndImuSummary === "function") {
      const bioExtra = collectBioAndImuSummary();
      if (bioExtra) Object.assign(payload, bioExtra);
    }
    const evCount = train.events.length;
    if (cur.remote) {
      if (typeof flushPendingSensorSamples === "function") {
        await flushPendingSensorSamples(cur.id).catch(() => {});
      }
      await eventOutbox.flush(cur.id);
      await api(`/api/sessions/${cur.id}/finalize`, {
        method: "POST", body: { summary: payload, events: train.events }, signal: AbortSignal.timeout(15000),
      });
      train.events = [];
      eventStorageError = false;
      await refreshData().catch(() => { /* Итог уже зафиксирован; список можно обновить позже. */ });
    } else {
      const s = state.sessions.find((x) => x.id === cur.id);
      if (s) Object.assign(s, payload, { events: [...train.events] });
      saveLocal(true);
      train.events = [];
    }
    if (typeof resetThreePhaseAfterSave === "function") resetThreePhaseAfterSave();
    if ($("inputSafetyNote")) $("inputSafetyNote").value = "";
    const techLabel = payload.technique_index != null ? `${payload.technique_index}/100` : "нет данных (NULL)";
    toast(`Сессия сохранена (${payload.signal_source}): техника ${techLabel}, событий ${evCount}. Теперь тест ПОСЛЕ.`);
    speak("Сессия завершена. Хорошая работа. Переходим к тесту после.", "session_done");
    setPhase("post");
    showTab("cognitive");
  } catch (err) { toast("Ошибка сохранения: " + err.message); }
  finally {
    savingSession = false;
    if (saveBtn) saveBtn.disabled = false;
  }
});

// ==================== ТЕЛЕМЕТРИЯ (WS + симуляция) ====================
const tele = {
  theta: [], alpha: [], imu: [], // кольцевые буферы (последние 120 точек)
  focus: 72, hr: 76, imuState: "ожидание IMU",
  ws: null, simTimer: null,
};
const TELE_MAX = 120;

function pushTele(arr, v) { arr.push(v); if (arr.length > TELE_MAX) arr.shift(); }

function drawTelemetry() {
  const c = $("telemetryCanvas"), g = c.getContext("2d");
  const w = c.width, h = c.height;
  g.clearRect(0, 0, w, h);
  g.strokeStyle = "rgba(100,116,139,0.25)";
  g.strokeRect(0, 0, w, h);
  const drawLine = (data, color) => {
    if (data.length < 2) return;
    g.beginPath();
    g.strokeStyle = color; g.lineWidth = 1.6;
    data.forEach((v, i) => {
      const x = (i / (TELE_MAX - 1)) * w;
      const y = h - clamp(v, 0, 1) * (h - 8) - 4;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.stroke();
  };
  drawLine(tele.theta, "#8b5cf6");
  drawLine(tele.alpha, "#10b981");
  drawLine(tele.imu, "#f59e0b");
}

function renderSensorFooter() {
  $("sFocus").textContent = Math.round(tele.focus) + "%";
  $("sHr").textContent = Math.round(tele.hr) + " уд/мин";
  if ($("sRmssd")) {
    const rTxt = tele.rmssd != null ? `${Math.round(tele.rmssd)} мс` : "—";
    const siTxt = tele.baevskySi != null ? ` · SI ${Math.round(tele.baevskySi)}` : "";
    $("sRmssd").textContent = rTxt + siTxt;
  }
  $("sImuState").textContent = tele.imuState;
}

// Симуляция датчиков (когда нет живого WS-потока)
function stopTelemetrySim() {
  if (tele.simTimer) {
    clearInterval(tele.simTimer);
    tele.simTimer = null;
  }
}

function startTelemetrySim() {
  if (state.researchMode || tele.simTimer) return;
  tele.simTimer = setInterval(() => {
    const t = Date.now() / 1000;
    // По Kim et al. (2026, DOI: 10.1098/rspb.2025.0823): в Апексе — десинхронизация мю/альфа (10–15 Гц),
    // фронтальный тета (4–8 Гц) отражает когнитивный контроль, а не пик в апексе.
    const apexPhase = Math.max(0, Math.sin(t * 3.1));
    const baseTheta = train.running ? 0.58 : 0.45;
    pushTele(tele.theta, clamp(baseTheta + 0.08 * Math.sin(t * 0.7) + Math.random() * 0.05, 0, 1));
    pushTele(tele.alpha, clamp((train.running ? 0.56 - 0.22 * apexPhase : 0.55) + 0.06 * Math.sin(t * 0.9) + Math.random() * 0.04, 0, 1));
    pushTele(tele.imu, clamp(0.5 + 0.45 * Math.sin(t * 3.1), 0, 1));
    tele.focus = clamp(tele.focus + (Math.random() - 0.48) * 4, 40, 98);
    tele.hr = clamp(tele.hr + (Math.random() - 0.5) * 3, 58, 110);
    tele.imuState = Math.sin(t * 3.1) > 0.85 ? "полёт (демо)" : "контакт (демо)";
    renderSensorFooter();
    drawTelemetry();
  }, 120);
}

// Живой WS-клиент (viewer) по API_CONTRACT (с поддержкой token и session_id)
function handleIncomingCvPacket(p) {
  const now = performance.now();
  const physSrc = String(p.signal_source || (train.mode === "cam" ? "camera" : "synthetic"));
  cvLive.lastPacketAt = now;
  cvLive.signalSource = physSrc;
  cvLive.fps = p.fps ?? null;
  cvLive.balls = Array.isArray(p.balls) ? p.balls : [];
  cvLive.juggling = p.juggling || null;
  cvLive.hands = p.hands || { visible: false, left: null, right: null };

  // Живые бейджи FPS и 2-й боковой камеры (90°, Z,Y)
  const frontBadge = $("cvFrontBadge");
  if (frontBadge && train.mode === "cam") {
    const fpsStr = p.fps != null ? Math.round(Number(p.fps)) : "—";
    frontBadge.textContent = `Фронт X,Y · ${fpsStr} FPS`;
  }
  if (typeof p.side_camera_running === "boolean") {
    if (p.side_camera_running !== sideCamActive && train.mode === "cam") {
      sideCamActive = p.side_camera_running;
      if (sideCamActive) {
        const sideImg = $("cvSideMjpegImg");
        if (sideImg && !sideImg.getAttribute("src")) {
          sideImg.src = withAuthQuery("/api/cv/video_feed_side", { t: Date.now() });
        }
      }
      syncStageLayout();
    }
    if (p.side_camera_running) {
      const sideBadge = $("cvSideBadge");
      if (sideBadge) {
        const sFps = p.side_fps != null ? Math.round(Number(p.side_fps)) : "—";
        sideBadge.textContent = `Сбоку 90° · ${sFps} FPS`;
      }
      const sideMet = $("cvSideMetricsBadge");
      if (sideMet) {
        const zStr = p.depth_plane_std != null ? Number(p.depth_plane_std).toFixed(3) : "—";
        const eStr = p.side_elbow_angle_deg != null ? `${Math.round(Number(p.side_elbow_angle_deg))}°` : "—";
        sideMet.textContent = `Разброс X сбоку: ${zStr} • Локоть: ${eStr}`;
        sideMet.classList.remove("hidden");
      }
    }
  }

  // Авто-солидарное падение 3D-напарника при реальном ронении мяча в Камере + ИИ / Демо CV (T-60)
  const pktDrops = (p.metrics && typeof p.metrics.drops === "number") ? p.metrics.drops : null;
  const dropEv = Array.isArray(p.events)
    ? p.events.find((e) => e && (e.type === "drop" || e.event_type === "drop"))
    : null;
  let triggerDropNow = Boolean(dropEv);
  if (pktDrops !== null) {
    if (pktDrops > cvPartnerPrevDrops) {
      cvPartnerPrevDrops = pktDrops;
      triggerDropNow = true;
    } else if (pktDrops < cvPartnerPrevDrops) {
      cvPartnerPrevDrops = pktDrops;
    }
  }
  if (triggerDropNow && window.Neuroku3D && (isHybridPartnerActive() || train.mode === "sim")) {
    const handHint = dropEv && dropEv.hand
      ? (String(dropEv.hand).toLowerCase().startsWith("l") ? "L" : "R")
      : null;
    const r = window.Neuroku3D.triggerSolidarityDrop(handHint);
    if (r && r.triggered) {
      coachSay("🤝 Мяч упал — напарник тоже уронил! Спокойно поднимаем");
    }
  } else if (train.mode === "cv" && train.running && isHybridPartnerActive() && window.Neuroku3D) {
    // В Демо CV раз в ~14 с мягко показываем солидарное падение напарника без искажения метрик CV
    if (!lastDemoDropAt) lastDemoDropAt = now;
    if (now - lastDemoDropAt > 14000) {
      lastDemoDropAt = now;
      const r = window.Neuroku3D.triggerSolidarityDrop(null);
      if (r && r.triggered) {
        coachSay("🤝 Мяч упал — напарник тоже уронил! Спокойно поднимаем");
      }
    }
  }
  if (p.capture_zone && typeof p.capture_zone === "object" && typeof applyCaptureZoneMain === "function") {
    applyCaptureZoneMain(p.capture_zone, true);
  }
  if (p.metrics) {
    cvLive.metrics = p.metrics;
    if (train.running) cvLive.usedInSession = true;
    renderCvMetrics(p.metrics);
  }
  // Шлейфы мячей с очисткой устаревших ball_id (>1.5 с или когда мячей 0)
  if (!cvLive.balls.length) {
    cvLive.trails = {};
    cvLive.trailSeenAt = {};
  } else {
    for (const b of cvLive.balls) {
      const tr = cvLive.trails[b.id] || [];
      tr.push({ x: b.x, y: b.y });
      if (tr.length > 18) tr.shift();
      cvLive.trails[b.id] = tr;
      cvLive.trailSeenAt[b.id] = now;
      if (b.is_apex) {
        cvLive.apexFlashes.push({ x: b.x, y: b.y, createdAt: now });
        tele.imuState = "Апекс (CV)";
      }
    }
    for (const id of Object.keys(cvLive.trails)) {
      if (!cvLive.trailSeenAt[id] || (now - cvLive.trailSeenAt[id]) > 1500) {
        delete cvLive.trails[id];
        delete cvLive.trailSeenAt[id];
      }
    }
  }
  if (train.running && Array.isArray(p.events) && p.events.length) {
    for (const e of p.events) {
      recordTrainingEvent({
        ts_ms: Number(e.ts_ms || Date.now()),
        ball_id: Number(e.ball_id || 1),
        event_type: String(e.event_type || e.type || "apex"),
        hand: String(e.hand || "unknown"),
        height_norm: e.height_norm != null ? Number(e.height_norm) : null,
        plane_dev: e.plane_dev != null ? Number(e.plane_dev) : null,
        source: String(e.source || physSrc),
      });
    }
  }
  if (p.feedback) coachSay(p.feedback);
  if (!train.running) drawStage();
}

function connectTelemetryWS(forceReconnect = false) {
  if (!state.online) return;
  if (typeof reconnectBioTelemetryWs === "function") reconnectBioTelemetryWs(forceReconnect);
  if (state.role === "participant" && !getActiveSessionId()) {
    clearTimeout(tele.wsTimer);
    if (tele.ws) {
      try { tele.ws.onclose = null; tele.ws.close(); } catch (e) { /* пусто */ }
      tele.ws = null;
    }
    if ($("wsSensorBadge")) $("wsSensorBadge").textContent = "Начните сессию для live-потока";
    return;
  }
  if (tele.ws && !forceReconnect) return;
  clearTimeout(tele.wsTimer);
  if (tele.ws) {
    try { tele.ws.onclose = null; tele.ws.close(); } catch (e) { /* пусто */ }
    tele.ws = null;
  }
  try {
    const proto = location.protocol === "https:" ? "wss://" : "ws://";
    const url = withAuthQuery(`${proto}${location.host}/ws/telemetry`, {
      role: "viewer",
      session_id: getActiveSessionId(),
    });
    const ws = new WebSocket(url);
    tele.ws = ws;
    ws.onopen = () => {
      $("wsSensorBadge").textContent = "Live: ожидание потока";
    };
    ws.onmessage = (ev) => {
      stopTelemetrySim();
      let p;
      try { p = JSON.parse(ev.data); } catch (e) { return; }
      const liveLabel = p.source === "cv"
        ? `cv:${p.signal_source || (train.mode === "cam" ? "camera" : "synthetic")}`
        : (p.source || "поток");
      $("wsSensorBadge").textContent = "Live: " + liveLabel;
      if (p.source === "eeg") {
        if (typeof p.theta === "number") pushTele(tele.theta, p.theta);
        if (typeof p.alpha === "number") pushTele(tele.alpha, p.alpha);
        if (typeof p.focus_index === "number") tele.focus = p.focus_index;
        if (typeof p.hr_bpm === "number") tele.hr = p.hr_bpm;
        renderSensorFooter(); drawTelemetry();
      } else if (p.source === "imu") {
        pushTele(tele.imu, p.freefall ? 0.95 : 0.4);
        tele.imuState = p.freefall ? "Свободный полёт (IMU)" : (p.event || "контакт");
        if (typeof handleHardwareImuPacket === "function") handleHardwareImuPacket(p);
        renderSensorFooter(); drawTelemetry();
      } else if (p.source === "bio") {
        if (typeof handleHardwareBioPacket === "function") handleHardwareBioPacket(p);
        renderSensorFooter(); drawTelemetry();
      } else if (p.source === "cv") {
        // Не дублируем пакеты собственной клиентской камеры (/ws/cv/client уже доставил их напрямую)
        if (p.signal_source === "client_camera" && isRemoteCamActive()) return;
        handleIncomingCvPacket(p);
      }
    };
    ws.onclose = (ev) => {
      if (tele.ws === ws) tele.ws = null;
      if (ev && ev.code === 1008) {
        const reason = String(ev.reason || "");
        if (state.role === "participant" && (!getActiveSessionId() || reason.includes("session_id"))) {
          if ($("wsSensorBadge")) $("wsSensorBadge").textContent = "Начните сессию для live-потока";
          return;
        }
        state.tokenRequired = true;
        updateAuthButton();
        showTokenModal("WebSocket отклонён (1008): введите актуальный токен.");
        return;
      }
      if (state.researchMode) {
        $("wsSensorBadge").textContent = "Исследование: ожидание ЭЭГ/датчиков";
      } else {
        $("wsSensorBadge").textContent = "Симуляция";
        startTelemetrySim();
      }
      tele.wsTimer = setTimeout(() => connectTelemetryWS(false), 5000);
    };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* пусто */ } };
  } catch (e) { /* WS недоступен — остаёмся на симуляции */ }
}

// ==================== ВКЛАДКА 4 & 5: КАБИНЕТ ИССЛЕДОВАТЕЛЯ И ИИ (modules/research_ui.js) ====================
const researchCtrl = _NM.researchUi.createResearchController({
  $, state, avg, clamp, toast, api,
  withAuthQuery, applyResearchMode,
  CURRICULUM_BY_CODE, VISIT_LABELS,
});
const {
  sessionReaction, filteredSessions, renderResearch, renderMlTab, exportSession, exportAll,
} = researchCtrl;

// ==================== ОБЩИЙ РЕНДЕР И ЗАПУСК ====================
function renderAll() {
  renderParticipants();
  if (typeof renderLevelPanel === "function") renderLevelPanel();
  renderDelta();
  if (typeof syncManualMotorUI === "function") syncManualMotorUI();
  renderMetrics();
  drawStage();
  updateStepper();
  const activeTab = document.querySelector(".nav-btn.active")?.dataset.tab;
  if (activeTab === "research") renderResearch();
  if (activeTab === "ml") renderMlTab();
}

// ---------- Заставка при запуске (Фонд → НЕЙРОКУ → ННГУ) ----------
let splashTimer = null;
function hideSplash() {
  const s = $("splashScreen");
  if (!s) return;
  clearTimeout(splashTimer);
  s.classList.add("is-hidden");
  try { sessionStorage.setItem("neuroku_splash_shown", "1"); } catch (e) { /* пусто */ }
}
function showSplash(autoMs = 2400) {
  const s = $("splashScreen");
  if (!s) return;
  const fill = s.querySelector(".splash-loader-fill");
  if (fill) { fill.style.animation = "none"; void fill.offsetWidth; fill.style.animation = ""; }
  s.classList.remove("is-hidden");
  clearTimeout(splashTimer);
  splashTimer = setTimeout(hideSplash, autoMs);
}
if ($("splashScreen")) {
  $("splashScreen").addEventListener("click", hideSplash);
  const already = (() => { try { return sessionStorage.getItem("neuroku_splash_shown") === "1"; } catch (e) { return false; } })()
    || new URLSearchParams(location.search).has("nosplash"); // Kimi: флаг для headless-скриншотов
  if (already) $("splashScreen").classList.add("is-hidden");
  else splashTimer = setTimeout(hideSplash, 2400);
}
if ($("brandHome")) {
  $("brandHome").addEventListener("click", () => showSplash(2600));
}

// ==================== ВОЛНА 1 & 3: PWA, МОБИЛЬНАЯ КАМЕРА, BLE HR/HRV И 3-ФАЗНЫЙ ЗАМЕР (modules/hardware_ui.js) ====================
const hwCtrl = _NM.hardwareUi.createHardwareUiController({
  $, state, tele, remoteCam,
  isRemoteCamActive, startRemoteCameraCv,
  getActiveSessionId, withAuthQuery, api,
  toast, speak, emitLslMarker, renderSensorFooter,
});
const {
  pwaCtrl, hwState, threePhaseProto, bleBioClient,
  startThreePhaseIfEnabled, beginThreePhaseRecoveryIfEnabled, resetThreePhaseAfterSave,
  handleHardwareImuPacket, handleHardwareBioPacket, collectBioAndImuSummary,
  flushPendingSensorSamples, reconnectBioTelemetryWs,
} = hwCtrl;

syncNeoMatrixLinks(state.activeSubject);
renderAll();
applyResearchMode(localStorage.getItem("jagli_research_mode") === "1");
initBackend().then(() => {
  if (INITIAL_URL_SUBJECT && state.participants.some((p) => p.subject_id === INITIAL_URL_SUBJECT)) {
    selectSubject(INITIAL_URL_SUBJECT);
    if ($("filterSubjectSelect")) $("filterSubjectSelect").value = INITIAL_URL_SUBJECT;
    const activeTab = document.querySelector(".nav-btn.active")?.dataset.tab;
    if (activeTab === "research") renderResearch();
  }
});

// Поддержка прямого открытия вкладки по ?tab=training|cognitive|research|ml (и ?nosplash=1, ?subject_id=SUBJ-...)
(() => {
  const qs = new URLSearchParams(location.search);
  if (INITIAL_URL_SUBJECT) syncNeoMatrixLinks(INITIAL_URL_SUBJECT);
  const tab = qs.get("tab") || (location.hash ? location.hash.slice(1) : "");
  if (tab && document.getElementById("tab-" + tab)) showTab(tab);
  if (qs.get("nosplash") === "1") hideSplash();
})();
