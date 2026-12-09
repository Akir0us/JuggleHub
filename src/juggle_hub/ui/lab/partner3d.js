// -*- coding: utf-8 -*-
// Отдельное вертикальное окно 3D-напарника для вывода на 2-й монитор (T-60, 100% оффлайн)
import { JuggleSimulation } from "./juggle_physics.js";
import { Juggler3DScene } from "./juggler3d.js?v=t77";

const PHASE_CSS = {
  catch: "phase-catch",
  dwell: "phase-dwell",
  release: "phase-release",
  anticipate: "phase-antic",
  clap: "phase-clap",
  return: "phase-rest",
  rest: "phase-rest",
};

const hostEl = document.getElementById("p3dHost");
const sim = new JuggleSimulation({ stepCode: "L9", pattern: "333", bpm: 110 });
const scene3d = new Juggler3DScene(hostEl);

const elR = document.getElementById("p3dPhaseR");
const elL = document.getElementById("p3dPhaseL");
const elMeta = document.getElementById("p3dMeta");
const elDrop = document.getElementById("p3dDropBanner");
const elClap = document.getElementById("p3dClapBadge");
const btnPause = document.getElementById("p3dPause");
const btnPosture = document.getElementById("p3dPosture");
const btnDrop = document.getElementById("p3dTestDrop");
const btnGuides = document.getElementById("p3dGuides");
const btnNeoSkin = document.getElementById("p3dNeoSkin");
const btnFull = document.getElementById("p3dFullscreen");
const btnWheel = document.getElementById("p3dWheel");
const camBtns = Array.from(document.querySelectorAll("[data-cam-preset]"));

let lastTs = 0;
let channel = null;

function syncButtons() {
  if (btnPause) {
    btnPause.textContent = sim.paused ? "▶ Показ" : "⏸ Пауза";
    btnPause.classList.toggle("active", sim.paused);
  }
  if (btnPosture) {
    btnPosture.textContent = sim.sitting ? "🪑 Сидя" : "🧍 Стоя";
    btnPosture.classList.toggle("active", sim.sitting);
  }
  if (btnGuides) btnGuides.classList.toggle("active", scene3d.guidesVisible);
  if (btnNeoSkin) btnNeoSkin.classList.toggle("active", scene3d.appearance === "neo");
  camBtns.forEach((b) => b.classList.toggle("active", b.dataset.camPreset === scene3d.activePreset));
}

function updateHud(frame) {
  if (!frame) return;
  const hR = frame.hands[0];
  const hL = frame.hands[1];
  if (elR) {
    elR.textContent = `П: ${hR.phaseLabel} (${Math.round(hR.elbowDeg)}°)`;
    elR.className = "hud3d-pill " + (PHASE_CSS[hR.phase] || "phase-rest");
  }
  if (elL) {
    elL.textContent = `Л: ${hL.phaseLabel} (${Math.round(hL.elbowDeg)}°)`;
    elL.className = "hud3d-pill " + (PHASE_CSS[hL.phase] || "phase-rest");
  }
  if (elDrop) {
    const active = Boolean(frame.dropState && frame.dropState.active);
    elDrop.classList.toggle("hidden", !active);
    if (active && frame.dropState.label) elDrop.textContent = frame.dropState.label;
  }
  if (elClap) {
    const activeClap = (frame.clapBlend || 0) > 0.65;
    elClap.classList.toggle("hidden", !activeClap);
    if (activeClap) {
      elClap.textContent = frame.clapKind === "touch"
        ? "✋ ТИХОЕ КАСАНИЕ (3б)"
        : (frame.clapKind === "clap_knee" ? "👏 ХЛОПОК ПОД КОЛЕНОМ!" : "👏 ХЛОПОК В АПЕКСЕ!");
    }
  }
  if (elMeta) {
    const spd = sim.speed === 1 ? "1×" : `${sim.speed}×`;
    const sit = frame.sitting ? " • Сидя" : "";
    elMeta.textContent = `${frame.stepCode} (${frame.pattern}) • ${sim.nBalls} м. • ${frame.bpm} BPM • ${spd}${sit}`;
  }
}

function renderNow() {
  const frame = sim.evaluateFrame(sim.beat);
  scene3d.render(frame);
  updateHud(frame);
}

function applySyncState(st) {
  if (!st || typeof st !== "object") return;
  sim.configure({
    stepCode: st.stepCode,
    pattern: st.pattern,
    bpm: st.bpm,
    sitting: st.sitting,
    adaptationMode: st.adaptationMode,
  });
  if (Number.isFinite(st.speed)) sim.speed = st.speed;
  if (typeof st.paused === "boolean") sim.paused = st.paused;
  if (Number.isFinite(st.beat) && Math.abs(st.beat - sim.beat) > 0.35) {
    sim.beat = st.beat;
  }
  if (typeof st.guidesVisible === "boolean") scene3d.setGuidesVisible(st.guidesVisible);
  syncButtons();
  renderNow();
}

// Синхронизация в реальном времени с главным окном НЕЙРОКУ через BroadcastChannel (0 нагрузки на сервер)
if (typeof BroadcastChannel !== "undefined") {
  try {
    channel = new BroadcastChannel("neuroku_3d_sync");
    channel.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "SYNC_STATE") {
        applySyncState(msg.state);
      } else if (msg.type === "BEAT_SYNC") {
        if (Number.isFinite(msg.bpm)) sim.bpm = msg.bpm;
        if (Number.isFinite(msg.speed)) sim.speed = msg.speed;
        if (typeof msg.paused === "boolean") sim.paused = msg.paused;
        if (Number.isFinite(msg.beat) && Math.abs(msg.beat - sim.beat) > 0.25) {
          sim.beat = msg.beat;
        }
        syncButtons();
      } else if (msg.type === "SOLIDARITY_DROP") {
        if (sim.paused) sim.paused = false;
        sim.triggerSolidarityDrop(msg.handSide || null);
        syncButtons();
      }
    };
    channel.postMessage({ type: "HELLO" });
  } catch (_) {
    channel = null;
  }
}

camBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    scene3d.setPreset(btn.dataset.camPreset);
    syncButtons();
    renderNow();
  });
});

if (btnPause) {
  btnPause.addEventListener("click", () => {
    sim.paused = !sim.paused;
    syncButtons();
    if (channel) channel.postMessage({ type: "POPOUT_TOGGLE_PAUSE" });
  });
}
if (btnPosture) {
  btnPosture.addEventListener("click", () => {
    sim.configure({ sitting: !sim.sitting });
    syncButtons();
    if (channel) channel.postMessage({ type: "POPOUT_TOGGLE_POSTURE" });
  });
}
if (btnDrop) {
  btnDrop.addEventListener("click", () => {
    if (sim.paused) sim.paused = false;
    sim.triggerSolidarityDrop(null);
    syncButtons();
    if (channel) channel.postMessage({ type: "POPOUT_TEST_DROP", handSide: null });
  });
}
if (btnGuides) {
  btnGuides.addEventListener("click", () => {
    scene3d.setGuidesVisible(!scene3d.guidesVisible);
    syncButtons();
    renderNow();
  });
}
if (btnNeoSkin) {
  btnNeoSkin.addEventListener("click", () => {
    scene3d.setAppearance(scene3d.appearance === "neo" ? "trainer" : "neo");
    syncButtons();
    renderNow();
  });
}
if (btnWheel) {
  btnWheel.addEventListener("click", () => {
    const next = scene3d.wheelMode === "rotate" ? "zoom" : "rotate";
    scene3d.setWheelMode(next);
    btnWheel.textContent = next === "rotate" ? "🖱 Колесо: Вращать" : "🖱 Колесо: Зум";
    btnWheel.classList.toggle("active", next === "rotate");
  });
}
if (btnFull) {
  btnFull.addEventListener("click", async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        btnFull.textContent = "🗗 Свернуть";
      } else {
        await document.exitFullscreen();
        btnFull.textContent = "⛶ Весь экран";
      }
    } catch (_) {}
  });
}

if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(() => {
    scene3d.resize();
    renderNow();
  }).observe(hostEl);
}
window.addEventListener("resize", () => {
  scene3d.resize();
  renderNow();
});

syncButtons();
scene3d.resize();
renderNow();

function loop(ts) {
  requestAnimationFrame(loop);
  const dt = lastTs ? Math.min(50, Math.max(0, ts - lastTs)) : 0;
  lastTs = ts;
  if (!sim.paused && dt > 0) {
    sim.step(dt);
  }
  renderNow();
}
requestAnimationFrame(loop);
