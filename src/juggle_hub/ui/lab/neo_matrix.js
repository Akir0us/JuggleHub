// -*- coding: utf-8 -*-
// Интерактивная 3D-сцена «Физическая Матрица с Нео» (T-77)
// Использует штатный анатомический 3D-риг тренера (juggler3d.js: скелет, 5 пальцев, голова, мячи)
// со скином Нео (очки + причёска + статичный чёрный плащ) и физическое ядро NeoMatrixWorld.
import { Juggler3DScene } from "./juggler3d.js?v=t85";
import { NeoMatrixWorld, parseSiteswap } from "./neo_matrix_engine.js?v=t85";
import {
  LiteBrowserCvController,
  analyzeVideoBlobInBrowser,
  computeClipTrickAndSpeedSummary,
} from "./lite_browser_cv.js?v=t87";

const hostEl = document.getElementById("nmHost");
const aimCanvas = document.getElementById("nmAimCanvas");
const aimCtx = aimCanvas ? aimCanvas.getContext("2d") : null;

const world = new NeoMatrixWorld({ skill: "neo" });
const scene3d = new Juggler3DScene(hostEl, { appearance: "neo", leftDragOrbit: false });

const elAppearanceBtn = document.getElementById("nmAppearanceBtn");
const elSkillSelect = document.getElementById("nmSkillSelect");
const elBigPlayBtn = document.getElementById("nmBigPlayBtn");
const elBigPlayIco = document.getElementById("nmBigPlayIco");
const elBigPlayTitle = document.getElementById("nmBigPlayTitle");
const elBigPlaySub = document.getElementById("nmBigPlaySub");
const elCascadeBtn = document.getElementById("nmCascadeBtn");
const elBallCountSelect = document.getElementById("nmBallCountSelect");
const elTrickPresetSelect = document.getElementById("nmTrickPresetSelect");
const elSiteswapInput = document.getElementById("nmSiteswapInput");
const elApplySiteswapBtn = document.getElementById("nmApplySiteswapBtn");
const elSiteswapStatus = document.getElementById("nmSiteswapStatus");
const elUploadVideoBtn = document.getElementById("nmUploadVideoBtn");
const elTopUploadBtn = document.getElementById("nmTopUploadBtn");
const elVideoFileInput = document.getElementById("nmVideoFileInput");
const elRecordCamBtn = document.getElementById("nmRecordCamBtn");
const elTopRecordBtn = document.getElementById("nmTopRecordBtn");
const elVideoTwinBtn = document.getElementById("nmVideoTwinBtn");
const elPresetVideoSelect = document.getElementById("nmPresetVideoSelect");
const elCloudModeBtn = document.getElementById("nmCloudModeBtn");
const elFrameBoxBtn = document.getElementById("nmFrameBoxBtn");
const elLoadClipBtn = document.getElementById("nmLoadClipBtn");
const elClipFileInput = document.getElementById("nmClipFileInput");
const elBulletBtn = document.getElementById("nmBulletBtn");
const elPassBackBtn = document.getElementById("nmPassBackBtn");
const elCamWsBtn = document.getElementById("nmCamWsBtn");
const elLiteCamBtn = document.getElementById("nmLiteCamBtn");
const elModeLevelPill = document.getElementById("nmModeLevelPill");
const elPostureBtn = document.getElementById("nmPostureBtn");
const elResetBtn = document.getElementById("nmResetBtn");
const elDodgeBanner = document.getElementById("nmDodgeBanner");
const elHandR = document.getElementById("nmHandR");
const elHandL = document.getElementById("nmHandL");
const elForecast = document.getElementById("nmForecastPill");
const elStats = document.getElementById("nmStatsPill");
const elWsDot = document.getElementById("nmWsDot");
const elControlDeck = document.getElementById("nmControlDeck");
const elToggleControlsBtn = document.getElementById("nmToggleControlsBtn");
const elVideoPane = document.getElementById("nmVideoPane");
const elSkeletonPane = document.getElementById("nmSkeletonPane");
const elNeoPane = document.getElementById("nmNeoPane");
const elTogglePaneVideo = document.getElementById("nmTogglePaneVideo");
const elTogglePaneSkel = document.getElementById("nmTogglePaneSkel");
const elTogglePaneNeo = document.getElementById("nmTogglePaneNeo");
const elCloseVideoPaneBtn = document.getElementById("nmCloseVideoPaneBtn");
const elCloseSkelPaneBtn = document.getElementById("nmCloseSkelPaneBtn");
const elCloseNeoPaneBtn = document.getElementById("nmCloseNeoPaneBtn");
const elToggleStatsBtn = document.getElementById("nmToggleStatsBtn");
const elStatsPanel = document.getElementById("nmStatsPanel");
const elNeoModePill = document.getElementById("nmNeoModePill");
const elVpStage = document.getElementById("nmVpStage");
const elSkelStage = document.getElementById("nmSkelStage");
const elSkelMeta = document.getElementById("nmSkelMeta");
const elVideoEmptyHint = document.getElementById("nmVideoEmptyHint");
const elOrigVideo = document.getElementById("nmOrigVideo");
const elLiveCamImg = document.getElementById("nmLiveCamImg");
const elRecBadge = document.getElementById("nmRecBadge");
const elVpStatusBadge = document.getElementById("nmVpStatusBadge");
const cvOverlayCanvas = document.getElementById("nmCvOverlayCanvas");
const cvOverlayCtx = cvOverlayCanvas ? cvOverlayCanvas.getContext("2d") : null;
const elVpMeta = document.getElementById("nmVpMeta");
const elVpOverlayBtn = document.getElementById("nmVpOverlayBtn");
const elReleasePhysicsBtn = document.getElementById("nmReleasePhysicsBtn");
const elVpPlayBtn = document.getElementById("nmVpPlayBtn");
const elVpScrub = document.getElementById("nmVpScrub");
const elVpTime = document.getElementById("nmVpTime");
const elConfRange = document.getElementById("nmConfRange");
const elConfVal = document.getElementById("nmConfVal");
const elHudCv = document.getElementById("nmHudCv");
const elHudTrick = document.getElementById("nmHudTrick");
const elHudSiteswap = document.getElementById("nmHudSiteswap");
const elHudScore = document.getElementById("nmHudScore");
const elHudInFrame = document.getElementById("nmHudInFrame");
const elHudSymmetry = document.getElementById("nmHudSymmetry");
const elHudVerdict = document.getElementById("nmHudVerdict");
const elHudBalls = document.getElementById("nmHudBalls");
const elHudBallSpd = document.getElementById("nmHudBallSpd");
const elHudThrowSpd = document.getElementById("nmHudThrowSpd");
const elHudReact = document.getElementById("nmHudReact");
const elHudDwell = document.getElementById("nmHudDwell");
const elHudElbows = document.getElementById("nmHudElbows");
const elHudSym = document.getElementById("nmHudSym");
const elHudProgFill = document.getElementById("nmHudProgFill");
const elSubjectSelect = document.getElementById("nmSubjectSelect");
const elVisitSelect = document.getElementById("nmVisitSelect");
const elSaveTrialBtn = document.getElementById("nmSaveTrialBtn");
const elSeedSeriesBtn = document.getElementById("nmSeedSeriesBtn");
const elToResearchLink = document.getElementById("nmToResearchLink");
const elProgTitle = document.getElementById("nmProgTitle");
const elProgDelta = document.getElementById("nmProgDelta");
const progCanvas = document.getElementById("nmProgCanvas");
const progCtx = progCanvas ? progCanvas.getContext("2d") : null;
const elProgSummary = document.getElementById("nmProgSummary");
const camBtns = Array.from(document.querySelectorAll("[data-cam-preset]"));
const presetBtns = Array.from(document.querySelectorAll("[data-preset]"));

function resizeAimCanvas() {
  if (!aimCanvas || !hostEl) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  aimCanvas.width = Math.max(2, Math.floor(hostEl.clientWidth * dpr));
  aimCanvas.height = Math.max(2, Math.floor(hostEl.clientHeight * dpr));
  if (aimCtx) aimCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resizeAimCanvas();

function selectedBallCount() {
  const n = Number(elBallCountSelect ? elBallCountSelect.value : 3);
  return Number.isFinite(n) ? Math.max(3, Math.min(1500, Math.round(n))) : 3;
}

function updateSiteswapBadge(raw) {
  const parsed = parseSiteswap(raw);
  if (elSiteswapInput) elSiteswapInput.classList.toggle("invalid", !parsed.valid);
  if (elSiteswapStatus) {
    elSiteswapStatus.classList.toggle("err", !parsed.valid);
    elSiteswapStatus.textContent = parsed.valid ? `✓ ${parsed.nBalls} м.` : "✗ коллизия";
    elSiteswapStatus.title = parsed.valid ? `${parsed.canonical} • ${parsed.label}` : (parsed.error || "Невалидный сайтсвоп");
  }
  return parsed;
}

const isCompactEmbed = (typeof window !== "undefined") && ((window.self !== window.top) || window.innerWidth < 1360);
const elTopPresetSelect = document.getElementById("nmTopPresetSelect");
const paneState = { video: true, skel: true, neo: true, stats: !isCompactEmbed, controls: !isCompactEmbed };

function syncPaneLayout() {
  if (elVideoPane) elVideoPane.classList.toggle("hidden", !paneState.video);
  if (elSkeletonPane) elSkeletonPane.classList.toggle("hidden", !paneState.skel);
  if (elNeoPane) elNeoPane.classList.toggle("hidden", !paneState.neo);
  if (elTogglePaneVideo) elTogglePaneVideo.classList.toggle("active", paneState.video);
  if (elTogglePaneSkel) elTogglePaneSkel.classList.toggle("active", paneState.skel);
  if (elTogglePaneNeo) elTogglePaneNeo.classList.toggle("active", paneState.neo);
  if (elControlDeck) elControlDeck.classList.toggle("hidden", !paneState.controls);
  if (elToggleControlsBtn) {
    elToggleControlsBtn.classList.toggle("active", paneState.controls);
    elToggleControlsBtn.textContent = paneState.controls ? "▲ Панель" : "▼ Панель";
  }
  if (elStatsPanel) elStatsPanel.classList.toggle("hidden", !paneState.stats);
  if (elToggleStatsBtn) elToggleStatsBtn.classList.toggle("active", paneState.stats);
  const doResize = () => { scene3d.resize(); resizeAimCanvas(); resizeCvOverlayCanvas(); };
  doResize();
  requestAnimationFrame(doResize);
}

function setPaneVisible(key, visible) {
  if (!(key in paneState)) return;
  paneState[key] = Boolean(visible);
  syncPaneLayout();
}

function resizeCvOverlayCanvas() {
  const stage = elSkelStage || elVpStage;
  if (!cvOverlayCanvas || !stage) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cvOverlayCanvas.width = Math.max(2, Math.floor(stage.clientWidth * dpr));
  cvOverlayCanvas.height = Math.max(2, Math.floor(stage.clientHeight * dpr));
  if (cvOverlayCtx) cvOverlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (typeof splitTwinState !== "undefined" && splitTwinState.lastPacket && (splitTwinState.locked1to1 || splitTwinState.isLiveCam)) {
    drawCvVideoOverlay(splitTwinState.lastPacket);
  }
}

function setVideoPlaybackRateSafe(rate) {
  if (!elOrigVideo) return;
  try { elOrigVideo.playbackRate = rate; } catch (_) {}
}

let userCloudPreference = "cooling";
let selectedPlayTrick = null;

function syncCloudUi() {
  if (elCloudModeBtn) {
    const endedSummary = typeof splitTwinState !== "undefined" && splitTwinState.endedImprintActive;
    elCloudModeBtn.textContent = world.cloudMode === "full"
      ? (endedSummary ? "🖼 4D: Итог" : "🖼 4D: Рисунок")
      : (world.cloudMode === "cooling" ? "🔥 4D След" : "🌌 4D: Выкл");
    elCloudModeBtn.classList.toggle("active", world.cloudMode !== "off");
  }
  if (elFrameBoxBtn) {
    elFrameBoxBtn.textContent = world.showControlFrame ? "📐 Рамка 0" : "📐 Рамка: Выкл";
    elFrameBoxBtn.classList.toggle("active", world.showControlFrame);
  }
}

function syncBigPlayUi() {
  const playing = !world.twinMode && world.isPlaying();
  if (elBigPlayBtn) elBigPlayBtn.classList.toggle("playing", playing);
  if (elBigPlayIco) elBigPlayIco.textContent = playing ? "⏹" : "▶";
  if (elBigPlayTitle) elBigPlayTitle.textContent = playing ? "СТОП" : "ПЛЕЙ";
  if (elBigPlaySub) elBigPlaySub.textContent = playing ? "остановить подачу" : "подача по 1 мячу";
}

function syncUi() {
  const isNeo = scene3d.appearance === "neo";
  if (elAppearanceBtn) {
    elAppearanceBtn.textContent = isNeo ? "🕶 Нео" : "🧍 Тренер";
    elAppearanceBtn.classList.toggle("active", isNeo);
  }
  if (elBulletBtn) elBulletBtn.classList.toggle("active", world.bulletTime);
  setVideoPlaybackRateSafe(world.bulletTime ? 0.2 : 1.0);
  if (elPassBackBtn) elPassBackBtn.classList.toggle("active", world.passBackMode);
  if (elCascadeBtn) {
    elCascadeBtn.textContent = "🤹 3 мяча";
    elCascadeBtn.classList.toggle("active", world.cascadeMode && !world.twinMode && !world.siteswapSpec && world.targetCascadeBalls === 3);
  }
  if (elPostureBtn) {
    elPostureBtn.textContent = world.sitting ? "🪑 Сидя" : "🧍 Стоя";
    elPostureBtn.classList.toggle("active", world.sitting);
  }
  syncBigPlayUi();
  syncCloudUi();
  camBtns.forEach((b) => b.classList.toggle("active", b.dataset.camPreset === scene3d.activePreset));
}

// ==================== Прицел-рогатка мышкой / тачем ====================
const drag = { active: false, pointerId: null, sx: 0.5, sy: 0.7, ex: 0.5, ey: 0.5 };

function drawAimOverlay() {
  if (!aimCtx || !hostEl) return;
  const w = hostEl.clientWidth;
  const h = hostEl.clientHeight;
  aimCtx.clearRect(0, 0, w, h);
  if (!drag.active) return;

  const x0 = drag.sx * w;
  const y0 = drag.sy * h;
  const x1 = drag.ex * w;
  const y1 = drag.ey * h;

  aimCtx.save();
  aimCtx.strokeStyle = "rgba(52, 211, 153, 0.92)";
  aimCtx.lineWidth = 2.5;
  aimCtx.setLineDash([7, 5]);
  aimCtx.beginPath();
  aimCtx.moveTo(x0, y0);
  const cx = (x0 + x1) * 0.5;
  const cy = Math.min(y0, y1) - 58;
  aimCtx.quadraticCurveTo(cx, cy, x1, y1);
  aimCtx.stroke();

  aimCtx.setLineDash([]);
  aimCtx.fillStyle = "rgba(16, 185, 129, 0.35)";
  aimCtx.beginPath();
  aimCtx.arc(x0, y0, 11, 0, Math.PI * 2);
  aimCtx.fill();
  aimCtx.stroke();

  aimCtx.fillStyle = "#34d399";
  aimCtx.beginPath();
  aimCtx.arc(x1, y1, 6, 0, Math.PI * 2);
  aimCtx.fill();
  aimCtx.restore();
}
function normCoords(e) {
  const r = hostEl.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) / Math.max(1, r.width),
    y: (e.clientY - r.top) / Math.max(1, r.height),
  };
}

hostEl.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.altKey || e.shiftKey) return;
  const p = normCoords(e);
  drag.active = true;
  drag.pointerId = e.pointerId;
  drag.sx = p.x; drag.sy = p.y; drag.ex = p.x; drag.ey = p.y;
  drawAimOverlay();
});
window.addEventListener("pointermove", (e) => {
  if (!drag.active || e.pointerId !== drag.pointerId) return;
  const p = normCoords(e);
  drag.ex = p.x; drag.ey = p.y;
  drawAimOverlay();
});
window.addEventListener("pointercancel", (e) => {
  if (!drag.active || e.pointerId !== drag.pointerId) return;
  drag.active = false;
  drawAimOverlay();
});
window.addEventListener("pointerup", (e) => {
  if (!drag.active || e.pointerId !== drag.pointerId) return;
  drag.active = false;
  drawAimOverlay();
  const spinY = (drag.ex - drag.sx) * 42;
  if (splitTwinState.locked1to1) {
    world.releaseVideoTwinToPhysics();
    detachSplitTwinLock();
  }
  world.throwFromScreenSlingshot({
    startXNorm: drag.sx, startYNorm: drag.sy,
    endXNorm: drag.ex, endYNorm: drag.ey,
    spinY,
  });
});

// ==================== Управление режимами и пресетами ====================
if (elAppearanceBtn) {
  elAppearanceBtn.addEventListener("click", () => {
    scene3d.setAppearance(scene3d.appearance === "neo" ? "trainer" : "neo");
    syncUi();
  });
}
if (elSkillSelect) elSkillSelect.addEventListener("change", () => world.setSkill(elSkillSelect.value));
presetBtns.forEach((btn) => btn.addEventListener("click", () => {
  if (splitTwinState.locked1to1) {
    world.releaseVideoTwinToPhysics();
    detachSplitTwinLock();
  }
  world.throwPreset(btn.dataset.preset);
  syncUi();
}));
camBtns.forEach((btn) => btn.addEventListener("click", () => {
  scene3d.setPreset(btn.dataset.camPreset);
  if ((world.cascadeMode || world.siteswapSpec) && !world.twinMode) {
    const fr = world.evaluateFrame();
    scene3d.autoFrameBallCount(fr.balls.length, fr.apexHeightM, true);
  }
  syncUi();
}));

if (elTogglePaneVideo) elTogglePaneVideo.addEventListener("click", () => setPaneVisible("video", !paneState.video));
if (elTogglePaneSkel) elTogglePaneSkel.addEventListener("click", () => setPaneVisible("skel", !paneState.skel));
if (elTogglePaneNeo) elTogglePaneNeo.addEventListener("click", () => setPaneVisible("neo", !paneState.neo));
if (elCloseSkelPaneBtn) elCloseSkelPaneBtn.addEventListener("click", () => setPaneVisible("skel", false));
if (elCloseNeoPaneBtn) elCloseNeoPaneBtn.addEventListener("click", () => setPaneVisible("neo", false));
if (elToggleControlsBtn) elToggleControlsBtn.addEventListener("click", () => setPaneVisible("controls", !paneState.controls));
if (elToggleStatsBtn) elToggleStatsBtn.addEventListener("click", () => setPaneVisible("stats", !paneState.stats));

function applySiteswap(rawInput) {
  const parsed = updateSiteswapBadge(rawInput);
  if (!parsed.valid) {
    showStatusNotice(`⚠ ${parsed.error || "Невалидный сайтсвоп"}`, 3500);
    return { ok: false, error: parsed.error };
  }
  stopVideoTwin();
  detachSplitTwinLock();
  selectedPlayTrick = parsed;
  const res = world.startSiteswap(parsed);
  if (elSiteswapInput) elSiteswapInput.value = parsed.canonical;
  if (elBallCountSelect) {
    const opt = Array.from(elBallCountSelect.options).find((o) => Number(o.value) === parsed.nBalls);
    if (opt) elBallCountSelect.value = opt.value;
  }
  if (elTrickPresetSelect) {
    const opt = Array.from(elTrickPresetSelect.options).find((o) => o.value === parsed.canonical);
    if (opt) elTrickPresetSelect.value = opt.value;
  }
  const fr = world.evaluateFrame();
  scene3d.autoFrameBallCount(fr.balls.length, fr.apexHeightM, true);
  syncUi();
  return res;
}

if (elBigPlayBtn) {
  elBigPlayBtn.addEventListener("click", () => {
    if (!world.twinMode && world.isPlaying()) {
      world.stopPlay();
      scene3d.autoFrameBallCount(0, 2.0, true);
      syncUi();
      return;
    }
    stopVideoTwin();
    detachSplitTwinLock();
    if (wsCam) { wsCam.close(); wsCam = null; }
    if (!paneState.neo) setPaneVisible("neo", true);
    const nBalls = selectedBallCount();
    const res = world.startSequentialPlay({ balls: nBalls, siteswap: selectedPlayTrick });
    if (res && res.ok === false) {
      showStatusNotice(`⚠ ${res.error || "Не удалось запустить подачу"}`, 3200);
    } else {
      scene3d.autoFrameBallCount(nBalls, nBalls > 15 ? 3.5 : 2.2, true);
    }
    syncUi();
  });
}

if (elCascadeBtn) {
  elCascadeBtn.addEventListener("click", () => {
    stopVideoTwin();
    detachSplitTwinLock();
    selectedPlayTrick = null;
    if (elBallCountSelect) elBallCountSelect.value = "3";
    if (elTrickPresetSelect) elTrickPresetSelect.value = "3";
    const shouldStop = world.cascadeMode && !world.twinMode && !world.siteswapSpec && world.targetCascadeBalls === 3;
    if (shouldStop) world.stopPlay();
    else world.startSequentialPlay({ balls: 3, siteswap: null });
    scene3d.autoFrameBallCount(shouldStop ? 0 : 3, 2.1, true);
    syncUi();
  });
}
if (elBallCountSelect) {
  elBallCountSelect.addEventListener("change", () => {
    const nBalls = selectedBallCount();
    selectedPlayTrick = null;
    if (elTrickPresetSelect) {
      const opt = Array.from(elTrickPresetSelect.options).find((o) => o.value === String(nBalls));
      if (opt) elTrickPresetSelect.value = opt.value;
    }
    if (!world.twinMode && world.isPlaying()) {
      world.startSequentialPlay({ balls: nBalls, siteswap: null });
    }
    const fr = world.evaluateFrame();
    scene3d.autoFrameBallCount(world.isPlaying() ? Math.max(nBalls, fr.balls.length) : nBalls, fr.apexHeightM, true);
    syncUi();
  });
}
if (elTrickPresetSelect) {
  elTrickPresetSelect.addEventListener("change", () => {
    const val = elTrickPresetSelect.value;
    if (elSiteswapInput) elSiteswapInput.value = val;
    applySiteswap(val);
  });
}
if (elSiteswapInput) {
  elSiteswapInput.addEventListener("input", () => updateSiteswapBadge(elSiteswapInput.value));
  elSiteswapInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applySiteswap(elSiteswapInput.value);
    }
  });
}
if (elApplySiteswapBtn) {
  elApplySiteswapBtn.addEventListener("click", () => applySiteswap(elSiteswapInput ? elSiteswapInput.value : "441"));
}
if (elBulletBtn) {
  elBulletBtn.addEventListener("click", () => { world.bulletTime = !world.bulletTime; syncUi(); });
}
if (elPassBackBtn) {
  elPassBackBtn.addEventListener("click", () => { world.passBackMode = !world.passBackMode; syncUi(); });
}
if (elPostureBtn) {
  elPostureBtn.addEventListener("click", () => {
    world.sitting = !world.sitting;
    scene3d.setAppearance(scene3d.appearance);
    syncUi();
  });
}
if (elResetBtn) {
  elResetBtn.addEventListener("click", () => {
    stopVideoTwin();
    detachSplitTwinLock();
    splitTwinState.clipEnded = false;
    splitTwinState.endedImprintActive = false;
    world.reset({ cascadeBalls: 0 });
    world.setCloudMode(userCloudPreference === "off" ? "off" : "cooling");
    scene3d.autoFrameBallCount(0, 2.0, true);
    syncUi();
  });
}
if (elCloudModeBtn) {
  elCloudModeBtn.addEventListener("click", () => {
    const order = ["cooling", "full", "off"];
    const next = order[(order.indexOf(world.cloudMode) + 1) % order.length];
    setCloudMode(next, { manual: true });
  });
}
if (elFrameBoxBtn) {
  elFrameBoxBtn.addEventListener("click", () => {
    setShowControlFrame(!world.showControlFrame);
  });
}
if (elConfRange) {
  elConfRange.addEventListener("input", () => {
    const v = Math.max(0.15, Math.min(0.85, Number(elConfRange.value) || 0.38));
    if (elConfVal) elConfVal.textContent = v.toFixed(2);
    world.setHandTrackingConfig({ handConfThreshold: v });
  });
}

// ==================== Режим «Как на видео» (Video -> Matrix Twin), JSON-клип и Веб-камера ====================
let videoTwinTimer = null;
function stopVideoTwin() {
  if (videoTwinTimer) {
    clearInterval(videoTwinTimer);
    videoTwinTimer = null;
  }
  if (elVideoTwinBtn) elVideoTwinBtn.classList.remove("active");
}

function playTwinFrames(frames, intervalMs = 34) {
  stopVideoTwin();
  detachSplitTwinLock();
  if (!Array.isArray(frames) || frames.length === 0) return;
  world.resetCameraTracker();
  if (elVideoTwinBtn) elVideoTwinBtn.classList.add("active");
  let idx = 0;
  videoTwinTimer = setInterval(() => {
    const pkt = frames[idx++];
    if (!pkt) {
      stopVideoTwin();
      return;
    }
    if (Array.isArray(pkt.throws)) {
      for (const th of pkt.throws) world.spawnThrow(th);
    } else {
      world.ingestVideoTrackFrame(pkt);
    }
    if (idx >= frames.length) stopVideoTwin();
  }, Math.max(16, intervalMs));
}

const UPLOADED_PRESET_ID = "__uploaded__";
const DEFAULT_PRESET = {
  id: "default_combo",
  title: "🎞 Эталон: Комбо 1:1",
  video_url: "/api/neo_matrix/demo_video",
  clip_url: "sample_neo_twin_clip.json?v=t85",
};
let neoPresets = [DEFAULT_PRESET];
let presetsLoaded = false;
const presetClipCache = new Map();

function getAuthHeaders() {
  let tok = "";
  try { tok = sessionStorage.getItem("jagli_api_token") || localStorage.getItem("jagli_api_token") || ""; } catch (_) {}
  return tok ? { "X-API-Token": tok } : {};
}

function upsertUploadedOption(fileName) {
  if (!elPresetVideoSelect) return;
  let opt = Array.from(elPresetVideoSelect.options).find((o) => o.value === UPLOADED_PRESET_ID);
  if (!opt) {
    opt = document.createElement("option");
    opt.value = UPLOADED_PRESET_ID;
    elPresetVideoSelect.insertBefore(opt, elPresetVideoSelect.firstChild);
  }
  opt.textContent = `📁 Загружено: ${fileName || "video.mp4"}`;
  elPresetVideoSelect.value = UPLOADED_PRESET_ID;
}

async function fetchPresets() {
  try {
    const resp = await fetch("/api/neo_matrix/presets", { headers: getAuthHeaders() });
    if (resp.ok) {
      const data = await resp.json().catch(() => null);
      if (data && Array.isArray(data.presets) && data.presets.length > 0) {
        neoPresets = data.presets;
        presetsLoaded = true;
      }
    }
  } catch (_) {}
  if (!presetsLoaded) {
    try {
      const demoResp = await fetch("./demo_suite/manifest.json", { cache: "no-store" });
      if (demoResp.ok) {
        const demoData = await demoResp.json().catch(() => null);
        if (demoData && Array.isArray(demoData.presets) && demoData.presets.length > 0) {
          neoPresets = demoData.presets.map((p) => ({
            ...p,
            video_url: p.video_url || `./demo_suite/${p.video_file}`,
            clip_url: p.clip_url || `./demo_suite/${p.clip_file}`,
          }));
          presetsLoaded = true;
        }
      }
    } catch (_) {}
  }
  if (elPresetVideoSelect) {
    const curVal = elPresetVideoSelect.value;
    elPresetVideoSelect.innerHTML = "";
    if (splitTwinState.uploadedVideoUrl || splitTwinState.uploadedClip) {
      upsertUploadedOption(splitTwinState.uploadedFileName);
    }
    for (const p of neoPresets) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title || p.label || p.id;
      elPresetVideoSelect.appendChild(opt);
    }
    if (curVal === UPLOADED_PRESET_ID && (splitTwinState.uploadedVideoUrl || splitTwinState.uploadedClip)) {
      elPresetVideoSelect.value = UPLOADED_PRESET_ID;
    } else if (neoPresets.some((p) => p.id === curVal)) {
      elPresetVideoSelect.value = curVal;
    }
  }
  if (elTopPresetSelect) {
    const curTop = elTopPresetSelect.value;
    elTopPresetSelect.innerHTML = "";
    for (const p of neoPresets) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title || p.label || p.id;
      elTopPresetSelect.appendChild(opt);
    }
    if (neoPresets.some((p) => p.id === curTop)) elTopPresetSelect.value = curTop;
  }
  return neoPresets;
}

async function loadPreset(presetId, opts = {}) {
  if (presetId === UPLOADED_PRESET_ID) {
    if (splitTwinState.uploadedClip && splitTwinState.uploadedVideoUrl) {
      await activateUploadedClip(opts);
      return { ok: true, presetId: UPLOADED_PRESET_ID, frames: splitTwinState.uploadedClip.frames.length };
    }
    return { ok: false, presetId: UPLOADED_PRESET_ID };
  }
  if (!presetsLoaded) await fetchPresets();
  const preset = neoPresets.find((p) => p.id === presetId)
    || (!presetId ? neoPresets[0] : {
      id: String(presetId),
      title: String(presetId),
      video_url: `/api/neo_matrix/preset_video/${encodeURIComponent(presetId)}`,
      clip_url: `/api/neo_matrix/preset_clip/${encodeURIComponent(presetId)}`,
    });
  let clip = presetClipCache.get(preset.id) || null;
  if (!clip) {
    const urls = [preset.clip_url, preset.id === "default_combo" ? "sample_neo_twin_clip.json?v=t85" : null].filter(Boolean);
    for (const u of urls) {
      try {
        const r = await fetch(u, { headers: getAuthHeaders(), cache: "no-store" });
        if (r.ok) {
          const parsed = await r.json();
          if (parsed && Array.isArray(parsed.frames) && parsed.frames.length > 0) {
            clip = parsed;
            presetClipCache.set(preset.id, clip);
            break;
          }
        }
      } catch (_) {}
    }
  }
  if (!clip) return { ok: false, presetId: preset.id };
  if (elPresetVideoSelect && neoPresets.some((p) => p.id === preset.id)) elPresetVideoSelect.value = preset.id;
  if (elTopPresetSelect && neoPresets.some((p) => p.id === preset.id)) elTopPresetSelect.value = preset.id;
  await openSplitDemoVideoWithClip(clip, {
    videoUrl: preset.video_url || "/api/neo_matrix/demo_video",
    title: preset.title || preset.label || "Эталон CV",
    presetId: preset.id,
    isDemo: true,
    autoplay: opts.autoplay !== false,
  });
  return { ok: true, presetId: preset.id, frames: clip.frames.length };
}

if (elPresetVideoSelect) {
  elPresetVideoSelect.addEventListener("change", () => {
    loadPreset(elPresetVideoSelect.value, { autoplay: true });
  });
}
if (elTopPresetSelect) {
  elTopPresetSelect.addEventListener("change", () => {
    loadPreset(elTopPresetSelect.value, { autoplay: true });
  });
}

if (elVideoTwinBtn) {
  elVideoTwinBtn.addEventListener("click", async () => {
    if (videoTwinTimer) { stopVideoTwin(); return; }
    const targetId = elPresetVideoSelect ? elPresetVideoSelect.value : "default_combo";
    if (targetId === UPLOADED_PRESET_ID) {
      if (splitTwinState.uploadedClip && splitTwinState.uploadedVideoUrl) {
        await activateUploadedClip({ autoplay: true });
      } else {
        showStatusNotice("⏳ Видео ещё обрабатывается или не выбрано", 3000);
      }
      return;
    }
    const res = await loadPreset(targetId, { autoplay: true });
    if (res && res.ok) return;
    world.startSequentialPlay({ balls: selectedBallCount() });
    syncUi();
  });
}

let statusNoticeText = "";
let statusNoticeUntil = 0;
function showStatusNotice(msg, durationMs = 3500) {
  statusNoticeText = msg;
  statusNoticeUntil = performance.now() + durationMs;
  if (elForecast) {
    elForecast.textContent = msg;
    elForecast.classList.add("warn");
  }
}

if (elLoadClipBtn && elClipFileInput) {
  elLoadClipBtn.addEventListener("click", () => elClipFileInput.click());
  elClipFileInput.addEventListener("change", async () => {
    const file = elClipFileInput.files && elClipFileInput.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const frames = Array.isArray(data) ? data : (data && Array.isArray(data.frames) ? data.frames : []);
      if (frames.length > 0) {
        statusNoticeUntil = 0;
        const fps = Number(data && data.fps) || 30;
        playTwinFrames(frames, Math.round(1000 / clampFps(fps)));
      } else {
        showStatusNotice("Клип JSON: нет кадров");
      }
    } catch (_) {
      showStatusNotice("Клип JSON: ошибка формата");
    }
    elClipFileInput.value = "";
  });
}
function clampFps(v) { return Math.min(120, Math.max(10, v)); }

let wsCam = null;
let liteStarting = false;
let liteStartGen = 0;
function setVpBadge(msg) {
  if (!elVpStatusBadge) return;
  elVpStatusBadge.textContent = msg || "";
  elVpStatusBadge.classList.toggle("hidden", !msg);
}
function setRecBadge(msg, isRec = false) {
  if (!elRecBadge) return;
  elRecBadge.textContent = msg || "";
  elRecBadge.classList.toggle("hidden", !msg);
  elRecBadge.classList.toggle("rec", Boolean(isRec));
}
function setModeLevelPill(isLite, stats = null) {
  if (elModeLevelPill) {
    elModeLevelPill.classList.toggle("warn", !isLite);
    elModeLevelPill.classList.toggle("lite-live", Boolean(isLite));
    if (isLite) {
      elModeLevelPill.textContent = stats
        ? `LITE · ${stats.delegate} · ${stats.fps} FPS`
        : "LITE · ЗАПУСК...";
    } else {
      elModeLevelPill.textContent = "ДЕМО · ГОТОВЫЕ ВИДЕО";
    }
  }
  if (elLiteCamBtn) elLiteCamBtn.classList.toggle("active", Boolean(isLite));
  if (elCamWsBtn) elCamWsBtn.classList.toggle("active", Boolean(isLite));
}
const liteCv = new LiteBrowserCvController({
  onStatus: (msg) => {
    setVpBadge(msg);
    if (msg && elVpMeta) elVpMeta.textContent = msg;
  },
  onPacket: (pkt) => {
    splitTwinState.lastPacket = pkt;
    setVpBadge("");
    drawCvVideoOverlay(pkt);
    world.ingestLiveCameraTelemetry(pkt);
    if (elWsDot) elWsDot.style.background = "#22d3ee";
  },
  onStats: (st) => {
    setModeLevelPill(true, st);
    if (elSkelMeta) elSkelMeta.textContent = `LITE CV (${st.delegate}) • ${st.fps} FPS`;
    if (elVpMeta) elVpMeta.textContent = `Веб-камера LITE (${st.delegate}) • ${st.fps} FPS`;
  },
});
function stopLiteCamera({ restoreDefault = false } = {}) {
  liteStartGen += 1;
  liteStarting = false;
  liteCv.stop();
  if (elOrigVideo) elOrigVideo.classList.remove("nm-mirror");
  if (splitTwinState.isLiveCam) {
    splitTwinState.isLiveCam = false;
    splitTwinState.lastPacket = null;
  }
  if (elWsDot) elWsDot.style.background = "#10b981";
  setVpBadge("");
  setModeLevelPill(false);
  if (restoreDefault) {
    if (neoPresets.length > 0) {
      loadPreset(neoPresets[0].id, { autoplay: true }).catch(() => {});
    } else {
      closeVideoSplitPane();
    }
  }
}
async function startLiteCamera() {
  if (liteStarting) return false;
  if (liteCv.running) return true;
  const gen = ++liteStartGen;
  liteStarting = true;
  stopVideoTwin();
  detachSplitTwinLock();
  if (wsCam) { wsCam.close(); wsCam = null; }
  stopCameraRecording();
  world.resetCameraTracker();
  world.clearCloud4D();
  splitTwinState.clip = null;
  splitTwinState.clipSummary = null;
  splitTwinState.lastPacket = null;
  splitTwinState.active = true;
  splitTwinState.locked1to1 = false;
  splitTwinState.isLiveCam = true;
  splitTwinState.isDemo = false;
  splitTwinState.clipEnded = false;
  splitTwinState.endedImprintActive = false;
  splitTwinState.trailMap.clear();
  setPaneVisible("video", true);
  setPaneVisible("skel", true);
  if (elVideoEmptyHint) elVideoEmptyHint.classList.add("hidden");
  if (elLiveCamImg) { elLiveCamImg.classList.add("hidden"); elLiveCamImg.removeAttribute("src"); }
  if (elOrigVideo) elOrigVideo.classList.remove("hidden");
  if (elVpMeta) elVpMeta.textContent = "Камера LITE (браузер)";
  if (elSkelMeta) elSkelMeta.textContent = "LITE CV 1:1";
  if (elVpTime) elVpTime.textContent = "LIVE";
  setModeLevelPill(true);
  syncSplitUi();
  try {
    const started = await liteCv.start(elOrigVideo);
    if (gen !== liteStartGen || !started) {
      if (gen === liteStartGen) stopLiteCamera();
      return false;
    }
    return true;
  } catch (err) {
    if (gen === liteStartGen) {
      const msg = (err && err.message) ? err.message : "Не удалось запустить веб-камеру LITE.";
      stopLiteCamera();
      showStatusNotice(`⚠ ${msg}`, 5500);
    }
    return false;
  } finally {
    if (gen === liteStartGen) liteStarting = false;
  }
}
function toggleLiteCamera() {
  if (liteCv.running || liteStarting) {
    stopLiteCamera({ restoreDefault: true });
    return;
  }
  startLiteCamera();
}
if (elCamWsBtn) elCamWsBtn.addEventListener("click", toggleLiteCamera);
if (elLiteCamBtn) elLiteCamBtn.addEventListener("click", toggleLiteCamera);
if (elModeLevelPill) elModeLevelPill.addEventListener("click", toggleLiteCamera);
window.addEventListener("pagehide", () => stopLiteCamera());

// ==================== Сплит-плеер Оригинал Видео + Скелет 2D + Нео 3D ====================
const splitTwinState = {
  active: false,
  locked1to1: false,
  isDemo: false,
  isLiveCam: false,
  overlayVisible: true,
  scrubbing: false,
  busyUploading: false,
  clipEnded: false,
  endedImprintActive: false,
  presetId: "default_combo",
  clip: null,
  clipSummary: null,
  lastPacket: null,
  objUrl: null,
  uploadedVideoUrl: null,
  uploadedClip: null,
  uploadedFileName: "",
  trailMap: new Map(),
};

function setCloudMode(mode, { manual = true } = {}) {
  const next = world.setCloudMode(mode);
  if (manual) {
    userCloudPreference = next;
    splitTwinState.endedImprintActive = false;
  }
  syncCloudUi();
  const fr = world.evaluateFrame();
  scene3d.render(fr);
  updateHudMetrics(fr);
  return next;
}

function setShowControlFrame(show) {
  const next = world.setShowControlFrame(show);
  syncCloudUi();
  const fr = world.evaluateFrame();
  scene3d.render(fr);
  return next;
}

async function openSplitDemoVideoWithClip(clip, opts = {}) {
  stopVideoTwin();
  stopLiteCamera();
  if (wsCam) { wsCam.close(); wsCam = null; }
  splitTwinState.clip = clip;
  splitTwinState.clipSummary = opts.summary || (clip && clip.browserSummary) || computeClipTrickAndSpeedSummary(clip);
  splitTwinState.active = true;
  splitTwinState.locked1to1 = true;
  splitTwinState.isDemo = opts.isDemo !== false;
  splitTwinState.isLiveCam = false;
  splitTwinState.clipEnded = false;
  splitTwinState.endedImprintActive = false;
  splitTwinState.presetId = opts.presetId || "default_combo";
  splitTwinState.trailMap.clear();
  world.reset({ cascadeBalls: 0 });
  world.clearCloud4D();
  world.setCloudMode(userCloudPreference === "off" ? "off" : "cooling");
  setPaneVisible("video", true);
  setPaneVisible("skel", true);
  if (!splitTwinState.isDemo) {
    paneState.stats = true;
  }
  if (elVideoEmptyHint) elVideoEmptyHint.classList.add("hidden");
  if (elLiveCamImg) { elLiveCamImg.classList.add("hidden"); elLiveCamImg.removeAttribute("src"); }
  if (elVpMeta) elVpMeta.textContent = `${opts.title || "Эталон CV"} • ${clip.frames.length} кадр. • ${clip.fps || 30} FPS`;
  if (elSkelMeta) elSkelMeta.textContent = `CV 1:1 • ${clip.fps || 30} FPS`;
  setVpBadge("");
  const sync0 = world.syncVideoTwinAtTime(clip, 0);
  splitTwinState.lastPacket = sync0 ? sync0.packet : null;
  drawCvVideoOverlay(splitTwinState.lastPacket);
  if (elOrigVideo) {
    elOrigVideo.classList.remove("hidden");
    const targetUrl = opts.videoUrl || "/api/neo_matrix/demo_video";
    if (elOrigVideo.getAttribute("src") !== targetUrl && elOrigVideo.src !== targetUrl) {
      elOrigVideo.src = targetUrl;
    }
    setVideoPlaybackRateSafe(world.bulletTime ? 0.2 : 1.0);
    elOrigVideo.currentTime = 0;
    if (opts.autoplay !== false) await elOrigVideo.play().catch(() => {});
  }
  syncPaneLayout();
  syncSplitUi();
  syncUi();
  const fr = world.evaluateFrame();
  scene3d.render(fr);
  updateHudMetrics(fr);
}

async function activateUploadedClip(opts = {}) {
  if (!splitTwinState.uploadedClip || !splitTwinState.uploadedVideoUrl) return false;
  upsertUploadedOption(splitTwinState.uploadedFileName);
  await openSplitDemoVideoWithClip(splitTwinState.uploadedClip, {
    videoUrl: splitTwinState.uploadedVideoUrl,
    title: `📁 ${splitTwinState.uploadedFileName || "Загружено"}`,
    presetId: UPLOADED_PRESET_ID,
    isDemo: false,
    summary: splitTwinState.uploadedClip.browserSummary || null,
    autoplay: opts.autoplay !== false,
  });
  return true;
}

function handleTwinClipEnded() {
  if (!splitTwinState.active || !splitTwinState.clip || splitTwinState.clipEnded) return;
  splitTwinState.clipEnded = true;
  splitTwinState.endedImprintActive = true;
  if (elOrigVideo && !elOrigVideo.paused) elOrigVideo.pause();
  const clipDur = splitTwinState.clip.frames.length / Math.max(10, Number(splitTwinState.clip.fps) || 30);
  const syncEnd = world.syncVideoTwinAtTime(splitTwinState.clip, Math.max(0, clipDur - 0.01));
  splitTwinState.lastPacket = syncEnd ? syncEnd.packet : splitTwinState.lastPacket;
  world.setCloudMode("full");
  syncCloudUi();
  syncSplitUi();
  const fr = world.evaluateFrame();
  scene3d.render(fr);
  updateHudMetrics(fr);
}

function syncSplitUi() {
  if (elVpOverlayBtn) elVpOverlayBtn.classList.toggle("active", splitTwinState.overlayVisible);
  if (elReleasePhysicsBtn) {
    elReleasePhysicsBtn.textContent = splitTwinState.locked1to1 ? "⚡ Перехват в 3D-физику" : "🔗 Вернуть 1:1";
    elReleasePhysicsBtn.classList.toggle("active", !splitTwinState.locked1to1 && splitTwinState.active);
  }
  if (elVideoTwinBtn) {
    elVideoTwinBtn.classList.toggle("active", splitTwinState.active && splitTwinState.locked1to1);
  }
  if (elVpPlayBtn && elOrigVideo) {
    const isEnded = splitTwinState.clipEnded || elOrigVideo.ended;
    elVpPlayBtn.textContent = isEnded ? "↻ Повтор" : (elOrigVideo.paused ? "▶ Пуск" : "⏸ Пауза");
  }
  if (elUploadVideoBtn) elUploadVideoBtn.classList.toggle("active", splitTwinState.active && splitTwinState.locked1to1 && !splitTwinState.isDemo);
  if (elTopUploadBtn) elTopUploadBtn.classList.toggle("active", splitTwinState.active && splitTwinState.locked1to1 && !splitTwinState.isDemo);
}

function detachSplitTwinLock() {
  if (splitTwinState.locked1to1) {
    splitTwinState.locked1to1 = false;
    splitTwinState.clipSummary = null;
    world.twinMode = false;
    if (elOrigVideo && !elOrigVideo.paused) elOrigVideo.pause();
    syncSplitUi();
  }
}

function closeVideoSplitPane() {
  stopLiteCamera();
  if (splitTwinState.locked1to1) world.reset({ cascadeBalls: 0 });
  splitTwinState.active = false;
  splitTwinState.locked1to1 = false;
  splitTwinState.isDemo = false;
  splitTwinState.isLiveCam = false;
  splitTwinState.clip = null;
  splitTwinState.clipSummary = null;
  splitTwinState.lastPacket = null;
  splitTwinState.trailMap.clear();
  world.twinMode = false;
  setVpBadge("");
  setRecBadge("");
  if (elLiveCamImg) { elLiveCamImg.classList.add("hidden"); elLiveCamImg.removeAttribute("src"); }
  if (elOrigVideo) elOrigVideo.pause();
  setPaneVisible("video", false);
  syncSplitUi();
  syncUi();
}

function drawSkelBackdrop(ctx, cw, ch, axisX, box) {
  ctx.save();
  ctx.strokeStyle = "rgba(16, 185, 129, 0.10)";
  ctx.lineWidth = 1;
  const step = Math.max(28, Math.round(Math.min(cw, ch) / 10));
  for (let x = axisX % step; x < cw; x += step) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke();
  }
  for (let y = ch % step; y < ch; y += step) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(axisX, 8); ctx.lineTo(axisX, ch - 8); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(110, 231, 183, 0.78)";
  ctx.font = "bold 10px system-ui, sans-serif";
  ctx.fillText("Ось 0", axisX + 5, 16);
  if (box) {
    ctx.strokeStyle = box.warn ? "rgba(251, 113, 133, 0.78)" : "rgba(52, 211, 153, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function elbowAngleDeg(sx, sy, ex, ey, wx, wy) {
  const ax = sx - ex, ay = sy - ey, bx = wx - ex, by = wy - ey;
  const den = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (den < 1e-4) return 90;
  return Math.round(Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / den))) * (180 / Math.PI));
}

function drawCvVideoOverlay(pkt) {
  const stage = elSkelStage || elVpStage;
  if (!cvOverlayCtx || !stage) return;
  const cw = stage.clientWidth;
  const ch = stage.clientHeight;
  cvOverlayCtx.clearRect(0, 0, cw, ch);
  if (!splitTwinState.overlayVisible || !pkt) {
    drawSkelBackdrop(cvOverlayCtx, cw, ch, cw * 0.5, null);
    return;
  }

  const vw = (!splitTwinState.isLiveCam && elOrigVideo && elOrigVideo.videoWidth) || Number(pkt.frame_w) || 1280;
  const vh = (!splitTwinState.isLiveCam && elOrigVideo && elOrigVideo.videoHeight) || Number(pkt.frame_h) || 720;
  const scale = Math.min(cw / Math.max(1, vw), ch / Math.max(1, vh));
  const rw = vw * scale, rh = vh * scale;
  const ox = (cw - rw) * 0.5, oy = (ch - rh) * 0.5;
  const hands = pkt.hands || {};
  const hasShoulders = hands.left && hands.right && Number.isFinite(hands.left.shoulder_x) && Number.isFinite(hands.right.shoulder_x);
  const axisX = hasShoulders ? ox + ((hands.left.shoulder_x + hands.right.shoulder_x) * 0.5) * rw : cw * 0.5;
  const boxW = Math.min(rw * 0.72, hasShoulders ? Math.abs(hands.left.shoulder_x - hands.right.shoulder_x) * rw * 2.5 : rw * 0.58);
  drawSkelBackdrop(cvOverlayCtx, cw, ch, axisX, { x: axisX - boxW * 0.5, y: oy + rh * 0.08, w: boxW, h: rh * 0.78 });

  cvOverlayCtx.save();
  const hConfMin = world.handConfThreshold ?? 0.38;
  for (const [side, col] of [["left", "#38bdf8"], ["right", "#34d399"]]) {
    const h = hands[side];
    if (!h || !Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
    const hc = Number(h.conf ?? h.visibility ?? 1.0);
    if (Number.isFinite(hc) && hc < hConfMin) continue;
    const wx = ox + h.x * rw, wy = oy + h.y * rh;
    if (Number.isFinite(h.shoulder_x) && Number.isFinite(h.shoulder_y) && Number.isFinite(h.elbow_x) && Number.isFinite(h.elbow_y)) {
      const sx = ox + h.shoulder_x * rw, sy = oy + h.shoulder_y * rh;
      const ex = ox + h.elbow_x * rw, ey = oy + h.elbow_y * rh;
      cvOverlayCtx.strokeStyle = col; cvOverlayCtx.lineWidth = 2.6;
      cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(sx, sy); cvOverlayCtx.lineTo(ex, ey); cvOverlayCtx.lineTo(wx, wy); cvOverlayCtx.stroke();
      for (const [jx, jy] of [[sx, sy], [ex, ey]]) {
        cvOverlayCtx.fillStyle = col; cvOverlayCtx.beginPath(); cvOverlayCtx.arc(jx, jy, 4.2, 0, Math.PI * 2); cvOverlayCtx.fill();
      }
      const deg = elbowAngleDeg(sx, sy, ex, ey, wx, wy);
      cvOverlayCtx.fillStyle = "#ecfdf5"; cvOverlayCtx.font = "bold 10px system-ui, sans-serif";
      cvOverlayCtx.fillText(`${deg}°`, ex + (side === "left" ? -26 : 7), ey - 4);
    }
    if (Number.isFinite(h.palm_x) && Number.isFinite(h.palm_y)) {
      const px = ox + h.palm_x * rw, py = oy + h.palm_y * rh;
      cvOverlayCtx.strokeStyle = col; cvOverlayCtx.lineWidth = 2.0;
      cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(wx, wy); cvOverlayCtx.lineTo(px, py); cvOverlayCtx.stroke();
      cvOverlayCtx.fillStyle = "#fde047"; cvOverlayCtx.beginPath(); cvOverlayCtx.arc(px, py, 4.5, 0, Math.PI * 2); cvOverlayCtx.fill();
    }
    cvOverlayCtx.fillStyle = col; cvOverlayCtx.beginPath(); cvOverlayCtx.arc(wx, wy, 5.0, 0, Math.PI * 2); cvOverlayCtx.fill();
  }
  if (hasShoulders) {
    const lsx = ox + hands.left.shoulder_x * rw, lsy = oy + hands.left.shoulder_y * rh;
    const rsx = ox + hands.right.shoulder_x * rw, rsy = oy + hands.right.shoulder_y * rh;
    const mx = (lsx + rsx) * 0.5, my = (lsy + rsy) * 0.5;
    const shSpan = Math.max(24, Math.hypot(lsx - rsx, lsy - rsy));
    cvOverlayCtx.strokeStyle = "rgba(167, 243, 208, 0.72)"; cvOverlayCtx.lineWidth = 2.0;
    cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(lsx, lsy); cvOverlayCtx.lineTo(rsx, rsy);
    cvOverlayCtx.moveTo(mx, my); cvOverlayCtx.lineTo(mx, my + shSpan * 1.15);
    cvOverlayCtx.moveTo(mx, my); cvOverlayCtx.lineTo(mx, my - shSpan * 0.48); cvOverlayCtx.stroke();
    cvOverlayCtx.beginPath(); cvOverlayCtx.arc(mx, my - shSpan * 0.65, shSpan * 0.19, 0, Math.PI * 2); cvOverlayCtx.stroke();
  }

  const bConfMin = world.ballConfThreshold ?? 0.24;
  for (const b of pkt.balls || []) {
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    if (Number(b.conf ?? b.score ?? 1.0) < bConfMin) continue;
    const tid = b.track_id ?? b.id ?? 0;
    const bx = ox + b.x * rw, by = oy + b.y * rh;
    const tr = splitTwinState.trailMap.get(tid) || [];
    if (tr.length && Math.hypot(bx - tr[tr.length - 1].x, by - tr[tr.length - 1].y) > 140) tr.length = 0;
    tr.push({ x: bx, y: by }); if (tr.length > 9) tr.shift();
    splitTwinState.trailMap.set(tid, tr);
    const col = b.color || "#34d399";
    if (tr.length >= 2) {
      cvOverlayCtx.strokeStyle = col; cvOverlayCtx.globalAlpha = 0.45; cvOverlayCtx.lineWidth = 2.0;
      cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(tr[0].x, tr[0].y);
      for (let k = 1; k < tr.length; k++) cvOverlayCtx.lineTo(tr[k].x, tr[k].y);
      cvOverlayCtx.stroke(); cvOverlayCtx.globalAlpha = 1.0;
    }
    const rPx = Math.max(7, (Number(b.r_px) || 14) * (rw / Math.max(1, Number(pkt.frame_w) || vw)));
    cvOverlayCtx.strokeStyle = b.is_apex ? "#fde047" : col;
    cvOverlayCtx.lineWidth = b.is_apex ? 2.8 : 2.1;
    cvOverlayCtx.setLineDash(b.predicted ? [4, 3] : []);
    cvOverlayCtx.beginPath(); cvOverlayCtx.arc(bx, by, rPx, 0, Math.PI * 2); cvOverlayCtx.stroke();
    cvOverlayCtx.setLineDash([]);
    if (Number.isFinite(b.vx) && Number.isFinite(b.vy)) {
      cvOverlayCtx.strokeStyle = "#fde047"; cvOverlayCtx.lineWidth = 1.4;
      cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(bx, by);
      cvOverlayCtx.lineTo(bx + b.vx * 14, by + b.vy * 14); cvOverlayCtx.stroke();
    }
    cvOverlayCtx.fillStyle = col; cvOverlayCtx.font = "bold 10px system-ui, sans-serif";
    cvOverlayCtx.fillText(`#${b.track_id ?? b.id ?? "?"}`, bx + rPx + 4, by + 3);
  }
  cvOverlayCtx.restore();
}

function drawNeoSkeleton2D(frame) {
  const stage = elSkelStage || elVpStage;
  if (!cvOverlayCtx || !stage || !frame) return;
  const cw = stage.clientWidth, ch = stage.clientHeight;
  cvOverlayCtx.clearRect(0, 0, cw, ch);
  const viewH = Math.max(2.35, (frame.apexHeightM || 2.1) + 0.35);
  const scale = Math.min(cw / 2.15, (ch - 26) / viewH) * 0.92;
  const bcx = frame.bodyCenterX || 0;
  const cx = cw * 0.5 - bcx * scale;
  const floorY = ch - 16;
  const toX = (x) => cx + x * scale;
  const toY = (y) => floorY - y * scale;
  const cf = frame.controlFrame || { halfWidthM: 0.48, minY: 0.55, maxY: 2.35 };
  const seatDy = frame.seatOffsetY || 0;
  const box = {
    x: toX(bcx - (cf.halfWidthM || 0.48)),
    y: toY((cf.maxY || 2.35) + seatDy),
    w: (cf.halfWidthM || 0.48) * 2 * scale,
    h: ((cf.maxY || 2.35) - (cf.minY || 0.55)) * scale,
    warn: Boolean(frame.cloud4d && frame.cloud4d.activeOutOfFrame),
  };
  drawSkelBackdrop(cvOverlayCtx, cw, ch, toX(bcx), box);
  if (!splitTwinState.overlayVisible) return;

  cvOverlayCtx.save();
  const hands = frame.hands || [];
  if (hands.length === 2 && hands[0].shoulder && hands[1].shoulder) {
    const rsx = toX(hands[0].shoulder.x), rsy = toY(hands[0].shoulder.y);
    const lsx = toX(hands[1].shoulder.x), lsy = toY(hands[1].shoulder.y);
    const mx = (rsx + lsx) * 0.5, my = (rsy + lsy) * 0.5;
    const headY = toY(1.66 + seatDy + (frame.headOffset?.y || 0));
    const headX = toX(bcx + (frame.headOffset?.x || 0));
    const hipY = toY(0.95 + seatDy);
    cvOverlayCtx.strokeStyle = "rgba(167, 243, 208, 0.72)"; cvOverlayCtx.lineWidth = 2.2;
    cvOverlayCtx.beginPath();
    cvOverlayCtx.moveTo(rsx, rsy); cvOverlayCtx.lineTo(lsx, lsy);
    cvOverlayCtx.moveTo(mx, my); cvOverlayCtx.lineTo(mx, hipY);
    cvOverlayCtx.moveTo(mx, my); cvOverlayCtx.lineTo(headX, headY + 12);
    cvOverlayCtx.stroke();
    cvOverlayCtx.beginPath(); cvOverlayCtx.arc(headX, headY, Math.max(9, 0.11 * scale), 0, Math.PI * 2); cvOverlayCtx.stroke();
  }
  const cols = ["#34d399", "#38bdf8"];
  hands.forEach((h, i) => {
    if (!h || !h.shoulder || !h.elbow || !h.wrist || !h.palm) return;
    const col = cols[i % 2];
    const sx = toX(h.shoulder.x), sy = toY(h.shoulder.y);
    const ex = toX(h.elbow.x), ey = toY(h.elbow.y);
    const wx = toX(h.wrist.x), wy = toY(h.wrist.y);
    const px = toX(h.palm.x), py = toY(h.palm.y);
    cvOverlayCtx.strokeStyle = col; cvOverlayCtx.lineWidth = 2.6;
    cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(sx, sy); cvOverlayCtx.lineTo(ex, ey); cvOverlayCtx.lineTo(wx, wy); cvOverlayCtx.lineTo(px, py); cvOverlayCtx.stroke();
    for (const [jx, jy, r] of [[sx, sy, 4], [ex, ey, 4.2], [wx, wy, 4], [px, py, 4.6]]) {
      cvOverlayCtx.fillStyle = r > 4.4 ? "#fde047" : col;
      cvOverlayCtx.beginPath(); cvOverlayCtx.arc(jx, jy, r, 0, Math.PI * 2); cvOverlayCtx.fill();
    }
    cvOverlayCtx.fillStyle = "#ecfdf5"; cvOverlayCtx.font = "bold 10px system-ui, sans-serif";
    cvOverlayCtx.fillText(`${Math.round(h.elbowDeg || 90)}°`, ex + (i === 0 ? 7 : -28), ey - 4);
  });

  const seq = frame.siteswapRec && Array.isArray(frame.siteswapRec.sequence) ? frame.siteswapRec.sequence : [];
  const balls = frame.balls || [];
  const drawLim = balls.length > 30 ? 30 : balls.length;
  for (let i = 0; i < drawLim; i++) {
    const b = balls[i];
    const bx = toX(b.pos.x), by = toY(b.pos.y);
    const col = b.color || "#34d399";
    if (!b.inHand && b.vel) {
      cvOverlayCtx.strokeStyle = "rgba(253, 224, 71, 0.72)"; cvOverlayCtx.lineWidth = 1.4;
      cvOverlayCtx.beginPath(); cvOverlayCtx.moveTo(bx, by);
      cvOverlayCtx.lineTo(bx + b.vel.x * 8, by - b.vel.y * 8); cvOverlayCtx.stroke();
    }
    cvOverlayCtx.fillStyle = col; cvOverlayCtx.strokeStyle = b.isApex ? "#fde047" : "#ecfdf5"; cvOverlayCtx.lineWidth = 1.5;
    cvOverlayCtx.beginPath(); cvOverlayCtx.arc(bx, by, b.isApex ? 7.5 : 6, 0, Math.PI * 2); cvOverlayCtx.fill(); cvOverlayCtx.stroke();
    const ssDig = seq.length ? seq[i % seq.length] : null;
    if (ssDig != null) {
      cvOverlayCtx.fillStyle = "#ecfdf5"; cvOverlayCtx.font = "bold 10px system-ui, sans-serif";
      cvOverlayCtx.fillText(`${ssDig}`, bx + 8, by + 3);
    }
  }
  cvOverlayCtx.restore();
}
async function processVideoFile(file, opts = {}) {
  if (!file || splitTwinState.busyUploading) return;
  splitTwinState.busyUploading = true;
  stopVideoTwin();
  stopLiteCamera();
  if (wsCam) { wsCam.close(); wsCam = null; }
  if (elOrigVideo) {
    elOrigVideo.pause();
    elOrigVideo.srcObject = null;
    elOrigVideo.classList.remove("nm-mirror");
  }
  splitTwinState.clipEnded = false;
  splitTwinState.endedImprintActive = false;
  world.clearCloud4D();
  if (splitTwinState.uploadedVideoUrl) URL.revokeObjectURL(splitTwinState.uploadedVideoUrl);
  splitTwinState.uploadedVideoUrl = URL.createObjectURL(file);
  splitTwinState.uploadedFileName = file.name || "upload.mp4";
  splitTwinState.uploadedClip = null;
  splitTwinState.clipSummary = null;
  upsertUploadedOption(splitTwinState.uploadedFileName);

  splitTwinState.active = true;
  splitTwinState.locked1to1 = false;
  splitTwinState.isDemo = false;
  splitTwinState.isLiveCam = false;
  splitTwinState.clip = null;
  splitTwinState.lastPacket = null;
  splitTwinState.trailMap.clear();
  setPaneVisible("video", true);
  setPaneVisible("skel", true);
  if (elVideoEmptyHint) elVideoEmptyHint.classList.add("hidden");
  if (elLiveCamImg) { elLiveCamImg.classList.add("hidden"); elLiveCamImg.removeAttribute("src"); }
  if (elOrigVideo) {
    elOrigVideo.classList.remove("hidden");
    elOrigVideo.src = splitTwinState.uploadedVideoUrl;
    elOrigVideo.currentTime = 0;
    elOrigVideo.pause();
  }
  if (elVpMeta) elVpMeta.textContent = `${splitTwinState.uploadedFileName} • разбор LITE CV...`;
  if (elSkelMeta) elSkelMeta.textContent = "⏳ LITE CV: 0%";
  setRecBadge("");
  setVpBadge("⏳ Загружаем модели LITE CV (MediaPipe + YOLO)...");
  if (elModeLevelPill) {
    elModeLevelPill.classList.remove("warn");
    elModeLevelPill.classList.add("lite-live");
    elModeLevelPill.textContent = "LITE · РАЗБОР ВИДЕО 0%";
  }
  syncPaneLayout();
  syncSplitUi();
  if (elUploadVideoBtn) elUploadVideoBtn.textContent = "⏳ Разбор CV...";
  if (elTopUploadBtn) elTopUploadBtn.textContent = "⏳ Разбор CV...";
  showStatusNotice("⏳ Строим скелет, треки мячей и скорость в браузере LITE CV...", 60000);
  try {
    const res = await analyzeVideoBlobInBrowser(file, {
      durationHintSec: opts.durationHintSec,
      onStatus: (msg) => {
        if (!msg) return;
        setVpBadge(msg);
        if (elSkelMeta) elSkelMeta.textContent = msg;
      },
      onProgress: ({ pct, ballsFound }) => {
        const p = Math.max(0, Math.min(100, Math.round(pct || 0)));
        const nB = Math.max(0, Math.round(ballsFound || 0));
        setVpBadge(`⏳ LITE CV: разбор видео ${p}% • мячей: ${nB}`);
        if (elSkelMeta) elSkelMeta.textContent = `⏳ Разбор ${p}% • ${nB} м.`;
        if (elModeLevelPill) elModeLevelPill.textContent = `LITE · РАЗБОР ВИДЕО ${p}%`;
      },
    });
    const clip = res && res.clip;
    if (!res || !res.ok || !clip || !Array.isArray(clip.frames) || clip.frames.length === 0) {
      const msg = "Не удалось извлечь кадры из видео";
      setVpBadge(`⚠ ${msg}`);
      showStatusNotice(`⚠ Видео 1:1: ${msg}`, 6000);
      setModeLevelPill(false);
      return;
    }
    const s = res.summary || computeClipTrickAndSpeedSummary(clip);
    splitTwinState.uploadedClip = clip;
    await openSplitDemoVideoWithClip(clip, {
      videoUrl: splitTwinState.uploadedVideoUrl,
      title: file.name || "Видео LITE",
      presetId: UPLOADED_PRESET_ID,
      isDemo: false,
      summary: s,
      autoplay: true,
    });
    paneState.stats = true;
    syncPaneLayout();
    if (elVpMeta) {
      const modeBadge = clip.tracker_mode_effective === "lite_yolo_onnx" ? "YOLO+Pose (LITE)" : "Pose+Motion (LITE)";
      elVpMeta.textContent = `📁 ${splitTwinState.uploadedFileName} • ${clip.frames.length} к. • ${modeBadge}`;
    }
    if (elModeLevelPill) {
      elModeLevelPill.classList.remove("warn");
      elModeLevelPill.classList.add("lite-live");
      elModeLevelPill.textContent = `LITE · ${s.trickLabel}`;
    }
    showStatusNotice(
      `✅ Трюк: ${s.trickLabel} (${s.siteswap}) • Скорость: ${s.avgBallSpeedMps} м/с (${s.throwsPerMin} бр/мин) • Балл: ${s.score}/100`,
      9000,
    );
  } catch (err) {
    const errMsg = (err && err.message) ? String(err.message) : "ошибка разбора видео в браузере";
    setVpBadge(`⚠ ${errMsg}`);
    setModeLevelPill(false);
    showStatusNotice(`⚠ Видео 1:1: ${errMsg}`, 6000);
  } finally {
    splitTwinState.busyUploading = false;
    if (elUploadVideoBtn) elUploadVideoBtn.textContent = "📁 Загрузить своё видео";
    if (elTopUploadBtn) elTopUploadBtn.textContent = "📁 Закинуть видео";
    syncSplitUi();
  }
}

if (elUploadVideoBtn && elVideoFileInput) {
  elUploadVideoBtn.addEventListener("click", () => {
    if (!splitTwinState.busyUploading) elVideoFileInput.click();
  });
  elVideoFileInput.addEventListener("change", () => {
    const file = elVideoFileInput.files && elVideoFileInput.files[0];
    elVideoFileInput.value = "";
    if (file) processVideoFile(file);
  });
}
if (elTopUploadBtn && elVideoFileInput) {
  elTopUploadBtn.addEventListener("click", () => {
    if (!splitTwinState.busyUploading) elVideoFileInput.click();
  });
}
if (elTopRecordBtn && elRecordCamBtn) {
  elTopRecordBtn.addEventListener("click", () => {
    elRecordCamBtn.click();
  });
}

let camRecState = {
  active: false,
  canceled: false,
  recorder: null,
  stream: null,
  countdownTimer: null,
  timer: null,
  chunks: [],
  leftSec: 0,
  countdownSec: 0,
};
function resetCameraRecordButtons() {
  if (elRecordCamBtn) {
    elRecordCamBtn.classList.remove("active");
    elRecordCamBtn.textContent = "📷 Отснять ролик";
  }
  if (elTopRecordBtn) {
    elTopRecordBtn.classList.remove("active");
    elTopRecordBtn.textContent = "🎬 Снять тест (7 с)";
  }
}
function stopCameraRecording({ cancel = false } = {}) {
  if (cancel) camRecState.canceled = true;
  if (camRecState.countdownTimer) { clearInterval(camRecState.countdownTimer); camRecState.countdownTimer = null; }
  if (camRecState.timer) { clearInterval(camRecState.timer); camRecState.timer = null; }
  const rec = camRecState.recorder;
  if (rec && rec.state !== "inactive") {
    try { rec.stop(); } catch (_) {}
  } else if (camRecState.stream) {
    camRecState.stream.getTracks().forEach((t) => t.stop());
    camRecState.stream = null;
    if (elOrigVideo) {
      elOrigVideo.srcObject = null;
      elOrigVideo.classList.remove("nm-mirror");
    }
  }
  camRecState.active = false;
  setRecBadge("");
  resetCameraRecordButtons();
}
if (elRecordCamBtn) {
  elRecordCamBtn.addEventListener("click", async () => {
    stopLiteCamera();
    if (splitTwinState.busyUploading) return;
    if (camRecState.active || (camRecState.recorder && camRecState.recorder.state === "recording")) {
      stopCameraRecording({ cancel: camRecState.countdownSec > 0 });
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      showStatusNotice("⚠ Браузер не поддерживает запись с веб-камеры (используйте Закинуть видео)", 4000);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      camRecState = {
        active: true,
        canceled: false,
        recorder: null,
        stream,
        countdownTimer: null,
        timer: null,
        chunks: [],
        leftSec: 7,
        countdownSec: 3,
      };
      setPaneVisible("video", true);
      if (elVideoEmptyHint) elVideoEmptyHint.classList.add("hidden");
      if (elLiveCamImg) elLiveCamImg.classList.add("hidden");
      if (elOrigVideo) {
        elOrigVideo.classList.remove("hidden");
        elOrigVideo.classList.add("nm-mirror");
        elOrigVideo.srcObject = stream;
        elOrigVideo.play().catch(() => {});
      }
      const updateCountdownUi = () => {
        const c = camRecState.countdownSec;
        setRecBadge(`⏳ Приготовьтесь: ${c}..`, false);
        if (elVpMeta) elVpMeta.textContent = `📷 Старт через ${c} с...`;
        if (elRecordCamBtn) {
          elRecordCamBtn.classList.add("active");
          elRecordCamBtn.textContent = `⏹ Отмена (${c}с)`;
        }
        if (elTopRecordBtn) {
          elTopRecordBtn.classList.add("active");
          elTopRecordBtn.textContent = `⏹ Отмена (${c}с)`;
        }
      };
      updateCountdownUi();
      const startActualRecording = () => {
        if (!camRecState.active || camRecState.canceled) return;
        const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
          ? "video/webm;codecs=vp8"
          : (MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "");
        const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        camRecState.recorder = rec;
        rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) camRecState.chunks.push(ev.data); };
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          camRecState.stream = null;
          camRecState.active = false;
          setRecBadge("");
          resetCameraRecordButtons();
          if (elOrigVideo) {
            elOrigVideo.srcObject = null;
            elOrigVideo.classList.remove("nm-mirror");
          }
          if (camRecState.canceled) return;
          const blob = new Blob(camRecState.chunks, { type: rec.mimeType || "video/webm" });
          if (blob.size > 0) {
            const f = new File([blob], `camera_${Date.now()}.webm`, { type: blob.type || "video/webm" });
            processVideoFile(f, { durationHintSec: 7 });
          }
        };
        rec.start(250);
        const updateRecUi = () => {
          const s = camRecState.leftSec;
          setRecBadge(`🔴 Запись: ${s} с — жонглируйте в кадре!`, true);
          if (elVpMeta) elVpMeta.textContent = `🔴 Запись теста (${s} с)...`;
          if (elRecordCamBtn) elRecordCamBtn.textContent = `⏹ Стоп (${s}с)`;
          if (elTopRecordBtn) elTopRecordBtn.textContent = `⏹ Стоп (${s}с)`;
        };
        updateRecUi();
        camRecState.timer = setInterval(() => {
          camRecState.leftSec -= 1;
          if (camRecState.leftSec <= 0) {
            stopCameraRecording();
          } else {
            updateRecUi();
          }
        }, 1000);
      };
      camRecState.countdownTimer = setInterval(() => {
        camRecState.countdownSec -= 1;
        if (camRecState.countdownSec <= 0) {
          clearInterval(camRecState.countdownTimer);
          camRecState.countdownTimer = null;
          camRecState.countdownSec = 0;
          startActualRecording();
        } else {
          updateCountdownUi();
        }
      }, 1000);
    } catch (_) {
      stopCameraRecording({ cancel: true });
      showStatusNotice("⚠ Нет доступа к веб-камере", 3500);
    }
  });
}

if (elVpPlayBtn && elOrigVideo) {
  elVpPlayBtn.addEventListener("click", () => {
    if (!splitTwinState.active) return;
    if (!splitTwinState.locked1to1) splitTwinState.locked1to1 = true;
    if (splitTwinState.clipEnded || elOrigVideo.ended) {
      splitTwinState.clipEnded = false;
      splitTwinState.endedImprintActive = false;
      elOrigVideo.currentTime = 0;
      world.clearCloud4D();
      world.setCloudMode(userCloudPreference === "off" ? "off" : "cooling");
      elOrigVideo.play().catch(() => {});
    } else if (elOrigVideo.paused) {
      elOrigVideo.play().catch(() => {});
    } else {
      elOrigVideo.pause();
    }
    syncSplitUi();
    syncUi();
  });
  elOrigVideo.addEventListener("play", syncSplitUi);
  elOrigVideo.addEventListener("pause", syncSplitUi);
  elOrigVideo.addEventListener("ended", handleTwinClipEnded);
}
if (elVpScrub && elOrigVideo) {
  elVpScrub.addEventListener("pointerdown", () => { splitTwinState.scrubbing = true; });
  window.addEventListener("pointerup", () => { splitTwinState.scrubbing = false; });
  window.addEventListener("pointercancel", () => { splitTwinState.scrubbing = false; });
  elVpScrub.addEventListener("change", () => { splitTwinState.scrubbing = false; });
  elVpScrub.addEventListener("input", () => {
    if (!splitTwinState.active) return;
    splitTwinState.locked1to1 = true;
    world.cascadeMode = false;
    const clipDur = ((splitTwinState.clip && splitTwinState.clip.frames.length) || 30) / Math.max(10, Number(splitTwinState.clip && splitTwinState.clip.fps) || 30);
    const dur = Number.isFinite(elOrigVideo.duration) && elOrigVideo.duration > 0
      ? Math.min(elOrigVideo.duration, clipDur + 0.05)
      : clipDur;
    elOrigVideo.currentTime = (Number(elVpScrub.value) / 1000) * dur;
    syncSplitUi();
    syncUi();
  });
}
if (elVpOverlayBtn) {
  elVpOverlayBtn.addEventListener("click", () => {
    splitTwinState.overlayVisible = !splitTwinState.overlayVisible;
    drawCvVideoOverlay(splitTwinState.lastPacket);
    syncSplitUi();
  });
}
if (elReleasePhysicsBtn) {
  elReleasePhysicsBtn.addEventListener("click", () => {
    if (!splitTwinState.active || !splitTwinState.clip) return;
    if (splitTwinState.locked1to1) {
      if (elOrigVideo && !elOrigVideo.paused) elOrigVideo.pause();
      world.releaseVideoTwinToPhysics();
      splitTwinState.locked1to1 = false;
      showStatusNotice("⚡ Мячи переданы из 1:1 видео в живую 3D-физику Нео!", 3000);
    } else {
      splitTwinState.locked1to1 = true;
      world.cascadeMode = false;
      if (elOrigVideo) elOrigVideo.play().catch(() => {});
    }
    syncSplitUi();
    syncUi();
  });
}
if (elCloseVideoPaneBtn) {
  elCloseVideoPaneBtn.addEventListener("click", closeVideoSplitPane);
}

if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(() => { scene3d.resize(); resizeAimCanvas(); resizeCvOverlayCanvas(); }).observe(hostEl);
  if (elSkelStage) new ResizeObserver(() => resizeCvOverlayCanvas()).observe(elSkelStage);
  if (elVpStage && elVpStage !== elSkelStage) new ResizeObserver(() => resizeCvOverlayCanvas()).observe(elVpStage);
}

let lastLiveScore = 100;
let lastProgDrawTs = 0;
const ACTIVE_SUBJECT_KEY = "jagli_active_subject";
let activeSubjectId = (() => {
  try {
    const q = (new URLSearchParams(location.search).get("subject_id") || "").trim().toUpperCase();
    if (/^[A-Z0-9_-]{3,32}$/.test(q)) return q;
    const s = (localStorage.getItem(ACTIVE_SUBJECT_KEY) || "").trim().toUpperCase();
    if (/^[A-Z0-9_-]{3,32}$/.test(s)) return s;
  } catch (_) {}
  return "SUBJ-001";
})();
let participantProgress = { subject_id: activeSubjectId, trials: [], summary: null };

function syncActiveSubjectUi(subj) {
  activeSubjectId = String(subj || "SUBJ-001").trim().toUpperCase() || "SUBJ-001";
  try { localStorage.setItem(ACTIVE_SUBJECT_KEY, activeSubjectId); } catch (_) {}
  if (elSubjectSelect) {
    if (!Array.from(elSubjectSelect.options).some((o) => o.value === activeSubjectId)) {
      const opt = document.createElement("option");
      opt.value = activeSubjectId;
      opt.textContent = activeSubjectId;
      elSubjectSelect.appendChild(opt);
    }
    elSubjectSelect.value = activeSubjectId;
  }
  if (elToResearchLink) elToResearchLink.href = `index.html?subject_id=${encodeURIComponent(activeSubjectId)}#research`;
}

function drawNeoProgressCanvas(liveScore = lastLiveScore, pulseTs = performance.now()) {
  if (!progCtx || !progCanvas) return;
  const w = progCanvas.width, h = progCanvas.height;
  progCtx.clearRect(0, 0, w, h);
  const padL = 10, padR = 26, padT = 13, padB = 13;
  const pw = w - padL - padR, ph = h - padT - padB;
  const yOf = (v) => padT + ph * (1 - Math.max(0, Math.min(100, Number(v) || 0)) / 100);
  progCtx.strokeStyle = "rgba(52, 211, 153, 0.14)";
  progCtx.lineWidth = 1;
  [50, 75, 100].forEach((lv) => { const y = yOf(lv); progCtx.beginPath(); progCtx.moveTo(padL, y); progCtx.lineTo(w - 6, y); progCtx.stroke(); });
  const trials = Array.isArray(participantProgress.trials) ? participantProgress.trials.slice(-8) : [];
  const totalSlots = trials.length + 1;
  const xAt = (i) => (totalSlots <= 1 ? padL + pw * 0.5 : padL + (pw * i) / (totalSlots - 1));
  if (trials.length > 0) {
    progCtx.strokeStyle = "rgba(56, 189, 248, 0.68)";
    progCtx.lineWidth = 1.4;
    progCtx.beginPath();
    trials.forEach((tr, i) => { const x = xAt(i), y = yOf(tr.hand_symmetry_pct ?? 80); if (i === 0) progCtx.moveTo(x, y); else progCtx.lineTo(x, y); });
    progCtx.stroke();

    const grad = progCtx.createLinearGradient(padL, 0, padL + pw, 0);
    grad.addColorStop(0, "#10b981"); grad.addColorStop(1, "#fbbf24");
    progCtx.strokeStyle = grad; progCtx.lineWidth = 2.2;
    progCtx.beginPath();
    trials.forEach((tr, i) => { const x = xAt(i), y = yOf(tr.total_score ?? 0); if (i === 0) progCtx.moveTo(x, y); else progCtx.lineTo(x, y); });
    progCtx.stroke();
    progCtx.font = "bold 9px sans-serif";
    trials.forEach((tr, i) => {
      const x = xAt(i), y = yOf(tr.total_score ?? 0);
      progCtx.fillStyle = i === trials.length - 1 ? "#fbbf24" : "#34d399";
      progCtx.beginPath(); progCtx.arc(x, y, 3, 0, Math.PI * 2); progCtx.fill();
      progCtx.fillStyle = "#a7f3d0";
      progCtx.fillText(String(tr.visit_code || `#${i + 1}`).slice(0, 5), Math.max(2, x - 8), h - 2);
    });
  }
  const xLive = xAt(trials.length), yLive = yOf(liveScore);
  if (trials.length > 0) {
    const prev = trials[trials.length - 1];
    progCtx.save(); progCtx.setLineDash([3, 3]); progCtx.strokeStyle = "rgba(110, 231, 183, 0.55)";
    progCtx.beginPath(); progCtx.moveTo(xAt(trials.length - 1), yOf(prev.total_score ?? 0)); progCtx.lineTo(xLive, yLive); progCtx.stroke(); progCtx.restore();
  }
  const r = 4.2 + 1.3 * Math.sin(pulseTs * 0.006);
  progCtx.save();
  progCtx.strokeStyle = "#6ee7b7"; progCtx.lineWidth = 1.8;
  progCtx.beginPath(); progCtx.moveTo(xLive, yLive - r); progCtx.lineTo(xLive + r, yLive); progCtx.lineTo(xLive, yLive + r); progCtx.lineTo(xLive - r, yLive); progCtx.closePath(); progCtx.stroke();
  progCtx.fillStyle = "#ecfdf5"; progCtx.font = "bold 9px sans-serif";
  progCtx.fillText(`${Math.round(liveScore)}`, Math.min(w - 22, xLive + 6), Math.max(10, yLive + 3));
  progCtx.fillStyle = "#6ee7b7"; progCtx.fillText("LIVE", Math.max(2, xLive - 11), h - 2);
  progCtx.restore();
}

function renderNeoProgressCard() {
  const trials = Array.isArray(participantProgress.trials) ? participantProgress.trials : [];
  const sum = participantProgress.summary || {};
  const cnt = Number(sum.count ?? trials.length) || 0;
  if (elProgTitle) elProgTitle.textContent = `📈 ${activeSubjectId} • ${cnt} зам.`;
  if (elProgDelta) {
    elProgDelta.classList.remove("pos", "neg");
    if (cnt >= 2 && sum.delta_score != null) {
      const d = Math.round(Number(sum.delta_score));
      elProgDelta.textContent = `${d >= 0 ? "+" : ""}${d} б. (${Math.round(sum.first_score)}→${Math.round(sum.latest_score)})`;
      elProgDelta.classList.add(d >= 0 ? "pos" : "neg");
    } else if (cnt === 1) {
      elProgDelta.textContent = `Старт: ${Math.round(trials[0].total_score)} б.`;
    } else {
      elProgDelta.textContent = "T0→T2: —";
    }
  }
  if (elProgSummary) {
    if (sum.trend_verdict) elProgSummary.textContent = sum.trend_verdict;
    else if (cnt >= 2) elProgSummary.textContent = `Рамка 0: ${sum.delta_in_frame_pct >= 0 ? "+" : ""}${Math.round(sum.delta_in_frame_pct || 0)}% • Симм.: ${sum.delta_symmetry_pct >= 0 ? "+" : ""}${Math.round(sum.delta_symmetry_pct || 0)}%`;
    else elProgSummary.textContent = "Нажмите «💾 В карту» или «📈 Серия T0→T2»";
  }
  drawNeoProgressCanvas(lastLiveScore);
}

async function loadParticipantProgress(subjectId = activeSubjectId) {
  syncActiveSubjectUi(subjectId);
  try {
    const resp = await fetch(`/api/neo_matrix/progress?subject_id=${encodeURIComponent(activeSubjectId)}`, { headers: getAuthHeaders(), cache: "no-store" });
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.ok !== false) {
        participantProgress = { subject_id: data.subject_id || activeSubjectId, trials: data.trials || [], summary: data.summary || null };
      }
    }
  } catch (_) {}
  renderNeoProgressCard();
  return participantProgress;
}

async function loadParticipantsList() {
  syncActiveSubjectUi(activeSubjectId);
  try {
    const resp = await fetch("/api/participants", { headers: getAuthHeaders(), cache: "no-store" });
    if (resp.ok) {
      const raw = await resp.json();
      const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.participants) ? raw.participants : []);
      if (elSubjectSelect && list.length > 0) {
        elSubjectSelect.innerHTML = "";
        list.forEach((p) => {
          const opt = document.createElement("option");
          opt.value = p.subject_id;
          opt.textContent = p.subject_id;
          elSubjectSelect.appendChild(opt);
        });
      }
    }
  } catch (_) {}
  syncActiveSubjectUi(activeSubjectId);
  return loadParticipantProgress(activeSubjectId);
}

async function saveCurrentTrialToParticipant(overrides = {}) {
  const fr = world.evaluateFrame();
  const tsObj = fr.trickScore || (fr.neoState && fr.neoState.trickScore) || {};
  const ns = fr.neoState || {};
  const cs = (splitTwinState.active && splitTwinState.locked1to1 && splitTwinState.clipSummary) ? splitTwinState.clipSummary : null;
  const targetBalls = cs && cs.nBalls > 0
    ? cs.nBalls
    : (world.cascadeMode && world.targetCascadeBalls >= 3 ? world.targetCascadeBalls : selectedBallCount());
  const sourceKind = splitTwinState.isLiveCam ? "live_cv" : ((splitTwinState.active && splitTwinState.clip) ? "video_cv" : "sim_3d");
  const curPreset = neoPresets.find((p) => p.id === (elPresetVideoSelect ? elPresetVideoSelect.value : splitTwinState.presetId));
  const trialLabel = splitTwinState.active
    ? ((cs && cs.trickLabel) || (curPreset && (curPreset.title || curPreset.label)) || (elVpMeta && elVpMeta.textContent.split("•")[0].trim()) || "Видео 1:1 CV")
    : (world.cascadeMode ? `Каскад 3D (${targetBalls} м.)` : `Интерактив 3D (${targetBalls} м.)`);
  const payload = {
    subject_id: activeSubjectId,
    visit_code: (elVisitSelect && elVisitSelect.value) || "T1",
    step_code: targetBalls > 3 ? "L9" : "L3",
    target_balls: targetBalls,
    source_kind: sourceKind,
    trial_label: String(trialLabel).replace(/^[\u{1F300}-\u{1FAFF}\s]+/u, "").trim() || String(trialLabel),
    total_score: Number((cs ? cs.score : tsObj.totalScore) ?? 100),
    in_frame_pct: Number((cs ? cs.inFramePct : tsObj.inFramePct) ?? 100),
    hand_symmetry_pct: Number((cs ? cs.symmetryPct : tsObj.handSymmetryPct) ?? 100),
    smoothness_pct: Number((cs ? cs.smoothnessPct : tsObj.smoothnessPct) ?? 100),
    excursions: Number(tsObj.excursions ?? 0),
    penalty_points: Number(tsObj.penaltyPoints ?? 0),
    ball_speed_mps: Number(((cs ? cs.avgBallSpeedMps : ns.ballSpeedCur) ?? 0).toFixed(2)),
    throw_speed_mps: Number(((cs ? cs.peakThrowSpeedMps : ns.lastThrowSpeed) ?? 0).toFixed(2)),
    throws_per_min: Number((cs ? cs.throwsPerMin : ns.throwsPerMin) ?? 0),
    reaction_ms: Number(ns.humanReactionMs ?? 15),
    dwell_ms: Number(ns.dwellMs ?? 180),
    verdict: String((cs ? cs.verdictText : tsObj.verdict) || "Ожидание бросков на оси 0"),
    ...overrides,
  };
  const resp = await fetch("/api/neo_matrix/trials", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({ ok: false }));
  if (resp.ok && data.ok !== false) {
    if (data.progress) participantProgress = data.progress;
    else await loadParticipantProgress(payload.subject_id);
    renderNeoProgressCard();
    if (elSaveTrialBtn) {
      elSaveTrialBtn.textContent = "✅ Записано в БД!";
      setTimeout(() => { elSaveTrialBtn.textContent = "💾 В карту участника"; }, 2200);
    }
    showStatusNotice(`✅ Записано в БД (${payload.subject_id} • ${payload.visit_code}: ${Math.round(payload.total_score)}/100)`, 2800);
  } else {
    showStatusNotice(`⚠ Ошибка записи замера (${resp.status})`, 3500);
  }
  return data;
}

async function seedParticipantDemoSeries(subjectId = activeSubjectId) {
  syncActiveSubjectUi(subjectId);
  const resp = await fetch("/api/neo_matrix/seed_series", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders() },
    body: JSON.stringify({ subject_id: activeSubjectId }),
  });
  const data = await resp.json().catch(() => ({ ok: false }));
  if (resp.ok && data.ok !== false) {
    if (data.progress) participantProgress = data.progress;
    else await loadParticipantProgress(activeSubjectId);
    renderNeoProgressCard();
    showStatusNotice(`📈 Серия T0→T2 загружена для ${activeSubjectId}`, 2800);
  } else {
    showStatusNotice(`⚠ Ошибка демо-серии (${resp.status})`, 3500);
  }
  return data;
}

if (elSubjectSelect) elSubjectSelect.addEventListener("change", () => loadParticipantProgress(elSubjectSelect.value));
if (elSaveTrialBtn) elSaveTrialBtn.addEventListener("click", () => { saveCurrentTrialToParticipant().catch(() => {}); });
if (elSeedSeriesBtn) elSeedSeriesBtn.addEventListener("click", () => { seedParticipantDemoSeries().catch(() => {}); });

function updateHudMetrics(frame) {
  const cs = (splitTwinState.active && splitTwinState.locked1to1 && splitTwinState.clipSummary)
    ? splitTwinState.clipSummary
    : null;
  if (cs) {
    if (elHudTrick) elHudTrick.textContent = cs.trickLabel || "Видео 1:1";
    if (elHudSiteswap) elHudSiteswap.textContent = `[ ${cs.siteswap || "—"} ] • ${cs.nBalls || 0} м.`;
    if (Number.isFinite(cs.score)) lastLiveScore = cs.score;
    if (elHudScore) elHudScore.textContent = `${cs.score}/100`;
    if (elHudInFrame) elHudInFrame.textContent = `${cs.inFramePct ?? 100}%`;
    if (elHudSymmetry) elHudSymmetry.textContent = `${cs.symmetryPct ?? 100}%`;
    if (elHudVerdict) {
      elHudVerdict.textContent = cs.verdictText || `${cs.trickLabel} • ${cs.throwsPerMin || 0} бр/мин`;
      elHudVerdict.classList.toggle("warn", Boolean(cs.score < 72 || cs.inFramePct < 82));
    }
    return;
  }
  const rec = frame.siteswapRec || null;
  if (elHudTrick) {
    elHudTrick.textContent = (rec && rec.trickLabel) ? rec.trickLabel : "Ожидание бросков";
  }
  if (elHudSiteswap) {
    if (rec && rec.canonical) {
      elHudSiteswap.textContent = `[ ${rec.canonical} ] • ${rec.confidence ?? 0}%`;
    } else if (rec && rec.tape && rec.tape !== "—") {
      elHudSiteswap.textContent = rec.tape;
    } else {
      elHudSiteswap.textContent = "—";
    }
  }
  const tsObj = frame.trickScore || (frame.neoState && frame.neoState.trickScore) || null;
  if (tsObj && Number.isFinite(tsObj.totalScore)) lastLiveScore = tsObj.totalScore;
  if (elHudScore) {
    const pen = tsObj && tsObj.penaltyPoints > 0 ? ` (-${tsObj.penaltyPoints} б.)` : "";
    elHudScore.textContent = tsObj ? `${tsObj.totalScore}/100${pen}` : "100/100";
  }
  if (elHudInFrame) elHudInFrame.textContent = tsObj ? `${tsObj.inFramePct}%` : "100%";
  if (elHudSymmetry) elHudSymmetry.textContent = tsObj ? `${tsObj.handSymmetryPct}%` : "100%";
  if (elHudVerdict) {
    elHudVerdict.textContent = tsObj && tsObj.verdict ? tsObj.verdict : "Ожидание бросков на оси 0";
    const warn = Boolean((tsObj && (tsObj.excursions >= 2 || tsObj.totalScore < 78)) || (frame.cloud4d && frame.cloud4d.activeOutOfFrame));
    elHudVerdict.classList.toggle("warn", warn);
  }
}

let lastRaf = 0;
function animate(ts) {
  const dt = lastRaf > 0 ? Math.min(0.06, (ts - lastRaf) * 0.001) : 1 / 60;
  lastRaf = ts;
  if (splitTwinState.active && splitTwinState.clip && elOrigVideo) {
    const clipDur = splitTwinState.clip.frames.length / Math.max(10, Number(splitTwinState.clip.fps) || 30);
    const dur = Number.isFinite(elOrigVideo.duration) && elOrigVideo.duration > 0
      ? Math.min(elOrigVideo.duration, clipDur + 0.05)
      : clipDur;
    const tCur = Number(elOrigVideo.currentTime) || 0;
    if (splitTwinState.locked1to1 && !splitTwinState.scrubbing && !elOrigVideo.paused && dur > 0.1 && tCur >= dur + 0.02) {
      handleTwinClipEnded();
    }
    if (!splitTwinState.scrubbing && elVpScrub && dur > 0) {
      elVpScrub.value = String(Math.round(Math.min(1, Math.max(0, tCur / dur)) * 1000));
    }
    if (elVpTime) elVpTime.textContent = `${tCur.toFixed(2)} / ${Math.max(0, dur).toFixed(2)} с`;
    if (splitTwinState.locked1to1) {
      if (!splitTwinState.clipEnded) {
        const syncRes = world.syncVideoTwinAtTime(splitTwinState.clip, tCur);
        splitTwinState.lastPacket = syncRes ? syncRes.packet : null;
        drawCvVideoOverlay(splitTwinState.lastPacket);
      }
    } else {
      world.step(dt);
    }
  } else {
    world.step(dt);
  }
  const frame = world.evaluateFrame();
  if ((world.cascadeMode || world.siteswapSpec) && !world.twinMode) {
    scene3d.autoFrameBallCount(frame.balls.length, frame.apexHeightM);
  }
  scene3d.render(frame);
  updateHudMetrics(frame);
  if (!(splitTwinState.active && (splitTwinState.locked1to1 || splitTwinState.isLiveCam) && splitTwinState.lastPacket)) {
    drawNeoSkeleton2D(frame);
  }
  syncBigPlayUi();
  if (elNeoModePill) {
    elNeoModePill.textContent = splitTwinState.isLiveCam ? "Камера Live" : (splitTwinState.locked1to1 ? "Видео 1:1" : (world.isPlaying() ? "Подача / Жонгл." : "Автономно 3D"));
  }
  if (elSkelMeta && !splitTwinState.busyUploading && !splitTwinState.locked1to1 && !splitTwinState.isLiveCam) {
    elSkelMeta.textContent = "Нео 2D • Ось 0";
  }

  const ns = frame.neoState;
  if (elDodgeBanner) elDodgeBanner.classList.toggle("hidden", !ns.dodgeActive);
  if (elHandR) elHandR.textContent = `П: ${frame.hands[0].phaseLabel} (${Math.round(frame.hands[0].elbowDeg)}°)`;
  if (elHandL) elHandL.textContent = `Л: ${frame.hands[1].phaseLabel} (${Math.round(frame.hands[1].elbowDeg)}°)`;
  if (elForecast) {
    if (ts < statusNoticeUntil && statusNoticeText) {
      elForecast.textContent = statusNoticeText;
      elForecast.classList.add("warn");
    } else {
      const etaStr = ns.minEta !== null ? `${Math.round(ns.minEta * 1000)} мс` : "—";
      elForecast.textContent = `Прогноз ETA: ${etaStr} • P(drop): ${ns.pDrop}% • Jerk: ${ns.rmsJerk}`;
      elForecast.classList.toggle("warn", ns.pDrop >= 45);
    }
  }
  if (elStats) {
    const s = ns.stats;
    elStats.textContent = `Поймано: ${s.catches} • Авто-бросков: ${s.autoThrows} • Dodge: ${s.dodges} • Падений: ${s.drops}`;
  }
  const pkt = splitTwinState.lastPacket;
  const qPct = ns.cvQualityPct ?? 100;
  if (elHudCv) elHudCv.textContent = `${splitTwinState.isLiveCam ? "Камера CV" : (splitTwinState.locked1to1 ? "Видео 1:1 CV" : "Автономно 3D")} • ${qPct}%`;
  if (elHudBalls) {
    const nB = pkt && Array.isArray(pkt.balls) ? pkt.balls.length : frame.balls.length;
    const heldN = frame.balls.filter((b) => b.inHand).length;
    elHudBalls.textContent = `${frame.balls.length} актив. (${heldN} в руке) / ${splitTwinState.trailMap.size || nB} тр.`;
  }
  const cs = (splitTwinState.active && splitTwinState.locked1to1 && splitTwinState.clipSummary)
    ? splitTwinState.clipSummary
    : null;
  if (elHudBallSpd) {
    elHudBallSpd.textContent = cs
      ? `${Number(cs.avgBallSpeedMps || 0).toFixed(2)} м/с (пик ${Number(cs.peakThrowSpeedMps || 0).toFixed(2)})`
      : `${(ns.ballSpeedCur || 0).toFixed(2)} м/с`;
  }
  if (elHudThrowSpd) {
    elHudThrowSpd.textContent = cs
      ? `${Number(cs.peakThrowSpeedMps || cs.avgBallSpeedMps || 0).toFixed(2)} м/с (${cs.throwsPerMin || 0} бр/мин)`
      : `${(ns.lastThrowSpeed || 0).toFixed(2)} м/с (${ns.throwsPerMin || 0}/мин)`;
  }
  if (elHudReact) elHudReact.textContent = `${ns.humanReactionMs || 15} мс`;
  if (elHudDwell) elHudDwell.textContent = `${ns.dwellMs || 180} мс`;
  if (elHudElbows) {
    if (cs) {
      elHudElbows.textContent = `${cs.avgApexM > 0 ? cs.avgApexM.toFixed(2) + " м" : "—"} • ${Math.round(cs.leftElbowDeg ?? 90)}°/${Math.round(cs.rightElbowDeg ?? 90)}°`;
    } else {
      const maxY = frame.balls.reduce((m, b) => Math.max(m, b.pos.y), 0);
      elHudElbows.textContent = `${maxY > 0.2 ? maxY.toFixed(2) + " м" : "—"} • ${Math.round(frame.hands[1].elbowDeg)}°/${Math.round(frame.hands[0].elbowDeg)}°`;
    }
  }
  if (elHudSym) {
    if (cs) {
      elHudSym.textContent = `Jerk ${cs.rmsJerk ?? 0} • ${cs.smoothnessPct ?? 100}%`;
    } else {
      const sym = Math.max(60, Math.round(100 - Math.abs(frame.hands[0].elbowDeg - frame.hands[1].elbowDeg) * 0.65));
      elHudSym.textContent = `Jerk ${ns.rmsJerk} • ${sym}%`;
    }
  }
  if (elHudProgFill) {
    const pct = splitTwinState.active && elVpScrub ? Math.round(Number(elVpScrub.value) / 10) : Math.min(100, Math.round((ns.stats.catches / 30) * 100));
    elHudProgFill.style.width = `${pct}%`;
  }
  if (ts - lastProgDrawTs > 70) {
    lastProgDrawTs = ts;
    drawNeoProgressCanvas(lastLiveScore, ts);
  }
  requestAnimationFrame(animate);
}
window.__neoMatrixApp = {
  engine: world,
  renderer3d: scene3d,
  loadPreset,
  startSiteswap: applySiteswap,
  setCloudMode: (mode) => setCloudMode(mode, { manual: true }),
  setShowControlFrame,
  getPresets: () => neoPresets.slice(),
  saveTrial: saveCurrentTrialToParticipant,
  seedSeries: seedParticipantDemoSeries,
  loadProgress: loadParticipantProgress,
};
(function initNeoSplash() {
  const sp = document.getElementById("splashScreen");
  if (!sp) return;
  let timer = null;
  const hide = () => {
    clearTimeout(timer);
    sp.classList.add("is-hidden");
    try { sessionStorage.setItem("neuroku_splash_shown", "1"); } catch (_) {}
  };
  const show = (ms = 2400) => {
    const fill = sp.querySelector(".splash-loader-fill");
    if (fill) { fill.style.animation = "none"; void fill.offsetWidth; fill.style.animation = ""; }
    sp.classList.remove("is-hidden");
    clearTimeout(timer);
    timer = setTimeout(hide, ms);
  };
  sp.addEventListener("click", hide);
  document.getElementById("nmBrandSplash")?.addEventListener("click", () => show(2600));
  const already = (() => { try { return sessionStorage.getItem("neuroku_splash_shown") === "1"; } catch (_) { return false; } })()
    || new URLSearchParams(location.search).has("nosplash");
  if (already) sp.classList.add("is-hidden");
  else timer = setTimeout(hide, 2400);
})();

if (typeof ResizeObserver !== "undefined" && hostEl) {
  new ResizeObserver(() => {
    scene3d.resize();
    resizeAimCanvas();
    resizeCvOverlayCanvas();
  }).observe(hostEl);
}

const autoLite = new URLSearchParams(location.search).get("autolite") === "1";
fetchPresets().then(async () => {
  if (autoLite) {
    const ok = await startLiteCamera();
    if (ok) return;
  }
  if (neoPresets.length > 0) {
    loadPreset(neoPresets[0].id, { autoplay: true }).catch(() => {});
  }
});
loadParticipantsList();
if (elSiteswapInput) updateSiteswapBadge(elSiteswapInput.value);
syncPaneLayout();
syncUi();
requestAnimationFrame(animate);
