// -*- coding: utf-8 -*-
// Мост между ES-модулями 3D-движка (juggle_physics.js + juggler3d.js) и app.js (T-59)
import { JuggleSimulation, validateSiteswap } from "./juggle_physics.js";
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

class Neuroku3DController {
  constructor() {
    this.sim = new JuggleSimulation({ stepCode: "L9", pattern: "333", bpm: 120 });
    this.scene3d = null;
    this.wrapEl = null;
    this.hostEl = null;
    this.active = true;
    this.running = false;
    this.pipMode = false;
    this.pipSwapped = false;
    this._prePipPreset = "front";
    this._rafId = null;
    this._lastLoopTs = 0;
    this._lastBeatSyncTs = 0;
    this._ro = null;
    this._lastFrame = null;
    this._pulseTimer = null;
    this._channel = null;
    this._popoutWin = null;
    this.onPreviewEvent = null;
    this.onPostureChange = null;
    this.onSolidarityDrop = null;
  }

  init() {
    this.wrapEl = document.getElementById("stage3dWrap");
    this.hostEl = document.getElementById("stage3dHost");
    if (!this.wrapEl || !this.hostEl) return false;
    try {
      this.scene3d = new Juggler3DScene(this.hostEl);
    } catch (err) {
      this.hostEl.innerHTML = `<div class="stage-3d-fallback">WebGL недоступен: ${err.message}</div>`;
      return false;
    }

    this._initBroadcastChannel();
    this._wireHud();
    if (typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => {
        if (this.scene3d && this.active) {
          this.scene3d.resize();
          this.renderCurrent();
        }
      });
      this._ro.observe(this.hostEl);
    }
    this._startIdleLoop();
    this.renderCurrent();
    return true;
  }

  _initBroadcastChannel() {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      this._channel = new BroadcastChannel("neuroku_3d_sync");
      this._channel.onmessage = (ev) => {
        const msg = ev && ev.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "HELLO") {
          this._broadcastState(true);
        } else if (msg.type === "POPOUT_TEST_DROP") {
          this.triggerSolidarityDrop(msg.handSide || null, false);
        } else if (msg.type === "POPOUT_TOGGLE_POSTURE") {
          this.togglePosture();
        } else if (msg.type === "POPOUT_TOGGLE_PAUSE") {
          this.setPaused(!this.sim.paused);
        }
      };
    } catch (_) {
      this._channel = null;
    }
  }

  _buildSyncPayload() {
    return {
      stepCode: this.sim.stepCode,
      pattern: this.sim.pattern,
      bpm: this.sim.bpm,
      speed: this.sim.speed,
      sitting: this.sim.sitting,
      adaptationMode: this.sim.adaptationMode,
      paused: this.sim.paused,
      running: this.running,
      beat: this.sim.beat,
      preset: this.scene3d ? this.scene3d.activePreset : "front",
      guidesVisible: this.scene3d ? this.scene3d.guidesVisible : true,
      wheelMode: this.scene3d ? this.scene3d.wheelMode : "rotate",
    };
  }

  _broadcastState(force = false) {
    if (!this._channel) return;
    try {
      this._channel.postMessage({ type: "SYNC_STATE", state: this._buildSyncPayload(), force: Boolean(force) });
    } catch (_) {}
  }

  openPopoutWindow() {
    const url = "partner3d.html?v=t60";
    const features = "width=540,height=940,resizable=yes,scrollbars=no";
    try {
      if (this._popoutWin && !this._popoutWin.closed) {
        this._popoutWin.focus();
      } else {
        this._popoutWin = window.open(url, "Neuroku3DPartner", features);
      }
      setTimeout(() => this._broadcastState(true), 250);
    } catch (_) {}
    return this._popoutWin;
  }

  _wireHud() {
    const camBtns = this.wrapEl.querySelectorAll("[data-cam-preset]");

    camBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.camPreset;
        if (this.scene3d) this.scene3d.setPreset(preset);
        camBtns.forEach((b) => b.classList.toggle("active", b === btn));
        this._broadcastState();
        this.renderCurrent();
      });
    });

    const wheelBtn = document.getElementById("btn3dWheelMode");
    if (wheelBtn) {
      wheelBtn.addEventListener("click", () => {
        if (!this.scene3d) return;
        const next = this.scene3d.wheelMode === "rotate" ? "zoom" : "rotate";
        this.scene3d.setWheelMode(next);
        wheelBtn.textContent = next === "rotate" ? "🖱 Колесо: Вращать" : "🖱 Колесо: Зум";
        wheelBtn.classList.toggle("active", next === "rotate");
        this._broadcastState();
      });
    }

    const spdBtns = this.wrapEl.querySelectorAll("[data-sim-speed]");
    spdBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const spd = parseFloat(btn.dataset.simSpeed || "1");
        this.sim.speed = Number.isFinite(spd) ? spd : 1;
        spdBtns.forEach((b) => b.classList.toggle("active", b === btn));
        this._broadcastState();
        this._updateHud(this._lastFrame);
      });
    });

    const pauseBtn = document.getElementById("btn3dPause");
    const stepBtn = document.getElementById("btn3dStep");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        this.setPaused(!this.sim.paused);
      });
    }
    if (stepBtn) {
      stepBtn.addEventListener("click", () => {
        // Пошаговый разбор (+0.08 такта): автоматически ставит паузу и сдвигает кадр
        if (!this.sim.paused) {
          this.setPaused(true);
        }
        this.sim.stepBeats(0.08);
        this._broadcastState();
        this.renderCurrent();
      });
    }

    const postureBtn = document.getElementById("btn3dPosture");
    if (postureBtn) {
      postureBtn.addEventListener("click", () => {
        this.togglePosture();
      });
    }

    const testDropBtn = document.getElementById("btn3dTestDrop");
    if (testDropBtn) {
      testDropBtn.addEventListener("click", () => {
        this.triggerSolidarityDrop(null);
      });
    }
    const pipDropBtn = document.getElementById("btnPipTestDrop");
    if (pipDropBtn) {
      pipDropBtn.addEventListener("click", () => {
        this.triggerSolidarityDrop(null);
      });
    }

    const popoutBtn = document.getElementById("btn3dPopout");
    if (popoutBtn) {
      popoutBtn.addEventListener("click", () => {
        this.openPopoutWindow();
      });
    }

    const guidesBtn = document.getElementById("btn3dGuides");
    if (guidesBtn) {
      guidesBtn.addEventListener("click", () => {
        if (!this.scene3d) return;
        const next = !this.scene3d.guidesVisible;
        this.scene3d.setGuidesVisible(next);
        guidesBtn.classList.toggle("active", next);
        this._broadcastState();
        this.renderCurrent();
      });
    }
  }

  _startIdleLoop() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    const tick = (ts) => {
      this._rafId = requestAnimationFrame(tick);
      if (!this.active || !this.scene3d) { this._lastLoopTs = 0; return; }
      // Не крутим WebGL, пока скрыта вкладка 3 или активен режим камеры/CV
      const rect = this.hostEl.getBoundingClientRect();
      if (this.wrapEl.classList.contains("hidden") || rect.width < 10 || rect.height < 10) {
        this._lastLoopTs = 0;
        return;
      }
      if (!this.running) {
        // Живой предпросмотр упражнения сразу при открытии вкладки (без записи метрик сессии!)
        const dt = this._lastLoopTs ? Math.min(50, Math.max(0, ts - this._lastLoopTs)) : 0;
        this._lastLoopTs = ts;
        if (!this.sim.paused && dt > 0) {
          const out = this.sim.step(dt);
          if (this.onPreviewEvent) this.onPreviewEvent(out);
        }
        this.renderCurrent();
      } else {
        this._lastLoopTs = 0;
        if (this.sim.paused) this.renderCurrent();
      }
    };
    this._rafId = requestAnimationFrame(tick);
  }

  setPaused(isPaused) {
    this.sim.paused = Boolean(isPaused);
    this._lastLoopTs = 0;
    const pauseBtn = document.getElementById("btn3dPause");
    if (pauseBtn) {
      pauseBtn.textContent = this.sim.paused ? "▶ Показ" : "⏸ Пауза";
      pauseBtn.classList.toggle("active", this.sim.paused);
    }
    this._broadcastState();
    this.renderCurrent();
  }

  setPosture(sitting, isManual = true) {
    const sitBool = Boolean(sitting);
    this.sim.configure({ sitting: sitBool });
    this._syncPostureButton(sitBool);
    if (typeof this.onPostureChange === "function") {
      this.onPostureChange(sitBool, Boolean(isManual));
    }
    this._broadcastState();
    this.renderCurrent();
  }

  togglePosture() {
    this.setPosture(!this.sim.sitting, true);
    return this.sim.sitting;
  }

  _syncPostureButton(sitting) {
    const postureBtn = document.getElementById("btn3dPosture");
    if (!postureBtn) return;
    postureBtn.textContent = sitting ? "🪑 Сидя" : "🧍 Стоя";
    postureBtn.classList.toggle("active", Boolean(sitting));
  }

  triggerSolidarityDrop(handSide = null, broadcast = true) {
    if (this.sim.paused) {
      this.setPaused(false);
    }
    const res = this.sim.triggerSolidarityDrop(handSide);
    if (res && res.triggered) {
      if (typeof this.onSolidarityDrop === "function") {
        this.onSolidarityDrop(res.dropState);
      }
      if (broadcast && this._channel) {
        try {
          this._channel.postMessage({ type: "SOLIDARITY_DROP", handSide });
        } catch (_) {}
      }
    }
    this.renderCurrent();
    return res;
  }

  setPipMode(isPip, isSwapped = false) {
    const compact = Boolean(isPip) && !Boolean(isSwapped);
    const prevCompact = this.pipMode && !this.pipSwapped;
    this.pipMode = Boolean(isPip);
    this.pipSwapped = Boolean(isSwapped);
    if (this.scene3d) {
      if (compact && !prevCompact) {
        this._prePipPreset = this.scene3d.activePreset || "front";
        this.scene3d.setPreset("front");
      } else if (!compact && prevCompact) {
        this.scene3d.setPreset(this._prePipPreset || "front");
      }
      const camBtns = this.wrapEl ? this.wrapEl.querySelectorAll("[data-cam-preset]") : [];
      camBtns.forEach((b) => b.classList.toggle("active", b.dataset.camPreset === this.scene3d.activePreset));
    }
    if (this.active && this.scene3d) {
      this.scene3d.resize();
      this.renderCurrent();
    }
  }

  setActive(is3d, keepCanvasVisible = false) {
    this.active = Boolean(is3d);
    const canvas2d = document.getElementById("stageCanvas");
    const cvWrap = document.getElementById("cvStageWrap");
    if (this.wrapEl) this.wrapEl.classList.toggle("hidden", !this.active);
    if (!keepCanvasVisible && !this.pipMode) {
      if (cvWrap) cvWrap.classList.toggle("hidden", this.active);
      else if (canvas2d) canvas2d.classList.toggle("hidden", this.active);
    }
    if (this.active && this.scene3d) {
      this.scene3d.resize();
      this.renderCurrent();
    }
  }

  setRunning(isRunning) {
    this.running = Boolean(isRunning);
    if (this.running && this.sim.paused) {
      this.setPaused(false);
    } else {
      this._broadcastState();
    }
  }

  configure(opts) {
    const res = this.sim.configure(opts);
    this._syncPostureButton(this.sim.sitting);
    this._broadcastState();
    this.renderCurrent();
    return res;
  }

  step(dtMs) {
    const out = this.sim.step(dtMs);
    const now = performance.now();
    if (this._channel && now - this._lastBeatSyncTs > 1500) {
      this._lastBeatSyncTs = now;
      try {
        this._channel.postMessage({
          type: "BEAT_SYNC",
          beat: this.sim.beat,
          paused: this.sim.paused,
          bpm: this.sim.bpm,
          speed: this.sim.speed,
        });
      } catch (_) {}
    }
    const frame = this.renderCurrent();
    return { ...out, frame };
  }

  renderCurrent() {
    const frame = this.sim.evaluateFrame(this.sim.beat);
    this._lastFrame = frame;
    if (this.scene3d && this.active) {
      this.scene3d.render(frame);
    }
    this._updateHud(frame);
    return frame;
  }

  _updateHud(frame) {
    if (!frame) return;
    const hR = frame.hands[0];
    const hL = frame.hands[1];
    const elR = document.getElementById("hud3dPhaseR");
    const elL = document.getElementById("hud3dPhaseL");
    const elMeta = document.getElementById("hud3dMeta");
    const elClap = document.getElementById("stage3dClapBadge");
    const elDrop = document.getElementById("stage3dDropBanner");
    if (elR) {
      elR.textContent = `П: ${hR.phaseLabel} (${Math.round(hR.elbowDeg)}°)`;
      elR.className = "hud3d-pill " + (PHASE_CSS[hR.phase] || "phase-rest");
    }
    if (elL) {
      elL.textContent = `Л: ${hL.phaseLabel} (${Math.round(hL.elbowDeg)}°)`;
      elL.className = "hud3d-pill " + (PHASE_CSS[hL.phase] || "phase-rest");
    }
    if (elDrop) {
      const dropActive = Boolean(frame.dropState && frame.dropState.active);
      elDrop.classList.toggle("hidden", !dropActive);
      if (dropActive && frame.dropState.label) {
        elDrop.textContent = frame.dropState.label;
      }
    }
    this._syncPostureButton(frame.sitting);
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
      const spd = this.sim.speed === 1 ? "1×" : `${this.sim.speed}×`;
      const sit = frame.sitting ? " • Сидя" : "";
      elMeta.textContent = `${frame.stepCode} (${frame.pattern}) • ${this.sim.nBalls} м. • ${frame.bpm} BPM • ${spd}${sit}`;
    }
  }

  triggerVisualPulse() {
    if (!this.wrapEl) return;
    this.wrapEl.classList.add("visual-pulse");
    clearTimeout(this._pulseTimer);
    this._pulseTimer = setTimeout(() => this.wrapEl.classList.remove("visual-pulse"), 220);
  }

  getState() {
    return {
      pattern: this.sim.pattern,
      seq: this.sim.seq,
      nBalls: this.sim.nBalls,
      beat: this.sim.beat,
      speed: this.sim.speed,
      paused: this.sim.paused,
      activePreset: this.scene3d ? this.scene3d.activePreset : "threeQuarter",
      guidesVisible: this.scene3d ? this.scene3d.guidesVisible : true,
      lastFrame: this._lastFrame,
    };
  }

  getCanvas() {
    return this.scene3d ? this.scene3d.renderer.domElement : null;
  }

  resize() {
    if (this.scene3d && this.active) {
      this.scene3d.resize();
      this.renderCurrent();
    }
  }

  validateSiteswap(raw) {
    return validateSiteswap(raw);
  }
}

const ctrl = new Neuroku3DController();
window.Neuroku3D = ctrl;
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    ctrl.init();
    window.dispatchEvent(new Event("neuroku3d:ready"));
  });
} else {
  ctrl.init();
  window.dispatchEvent(new Event("neuroku3d:ready"));
}
