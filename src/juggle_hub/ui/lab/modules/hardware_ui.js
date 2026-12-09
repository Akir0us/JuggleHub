/* Волна 1 & 3: контроллер PWA, мобильной камеры, BLE HR/HRV и 3-фазного научного протокола (T-60/T-61). */
import { createPwaController } from "./pwa.js";
import { createThreePhaseProtocol } from "./three_phase.js";
import { createBleBioClient } from "./ble_bio.js";

export function createHardwareUiController(deps) {
  const {
    $, state, tele, remoteCam,
    isRemoteCamActive, startRemoteCameraCv,
    getActiveSessionId, withAuthQuery, api,
    toast, speak, emitLslMarker, renderSensorFooter,
  } = deps;

  const pwaCtrl = createPwaController({ installBtn: $("btnInstallPwa"), toast });
  pwaCtrl.init();

  if ($("btnFlipMobileCam")) {
    $("btnFlipMobileCam").addEventListener("click", async () => {
      remoteCam.facingMode = remoteCam.facingMode === "environment" ? "user" : "environment";
      remoteCam.preferFacingMode = true;
      $("btnFlipMobileCam").textContent = remoteCam.facingMode === "environment" ? "🔄 Тыловая" : "🔄 Фронтальная";
      if (isRemoteCamActive()) {
        try { await startRemoteCameraCv(); } catch (err) { toast("Камера: " + err.message); }
      }
    });
  }

  const hwState = {
    imuFreefallCount: 0,
    devices: {},
    bioWs: null,
    bioWsSessionId: null,
    pendingBioSamples: [],
    bioFlushTimer: null,
  };

  let threePhaseTimerId = null;
  const threePhaseProto = createThreePhaseProtocol({
    restSec: 60,
    recoverySec: 60,
    onPhaseChange: (ph, label) => {
      const active3p = threePhaseProto.isEnabled();
      const bar = $("threePhaseBar");
      if (bar) bar.classList.toggle("hidden", !active3p || ph === "idle" || ph === "done");
      if (!active3p) return;
      if ($("threePhaseLabel")) $("threePhaseLabel").textContent = label;
      if (ph === "rest_pre") {
        emitLslMarker("phase_rest_pre");
        speak("Фаза один: спокойный отдых шестьдесят секунд.", "phase_rest_pre");
      } else if (ph === "active") {
        emitLslMarker("phase_active");
        speak("Фаза два: приступаем к жонглированию.", "phase_active");
      } else if (ph === "recovery_post") {
        emitLslMarker("phase_recovery_post");
        speak("Фаза три: восстановление шестьдесят секунд.", "phase_recovery_post");
      }
    },
  });

  function startThreePhaseIfEnabled() {
    threePhaseProto.setEnabled(Boolean($("chkThreePhase")?.checked));
    hwState.imuFreefallCount = 0;
    threePhaseProto.start();
    clearInterval(threePhaseTimerId);
    if (threePhaseProto.isEnabled()) {
      threePhaseTimerId = setInterval(() => {
        const st = threePhaseProto.tick();
        if ($("threePhaseTimer")) $("threePhaseTimer").textContent = st.remaining > 0 ? `${st.remaining} с` : "активно";
        if (st.phase === "done") clearInterval(threePhaseTimerId);
      }, 500);
    }
  }

  function beginThreePhaseRecoveryIfEnabled() {
    if (!threePhaseProto.isEnabled()) return;
    if (threePhaseProto.getPhase() === "active" || threePhaseProto.getPhase() === "rest_pre") {
      threePhaseProto.beginRecovery();
      clearInterval(threePhaseTimerId);
      threePhaseTimerId = setInterval(() => {
        const st = threePhaseProto.tick();
        if ($("threePhaseTimer")) $("threePhaseTimer").textContent = st.remaining > 0 ? `${st.remaining} с` : "готово";
        if (st.phase === "done") {
          clearInterval(threePhaseTimerId);
          toast("3-фазный замер завершён — можно сохранить сессию.");
        }
      }, 500);
    }
  }

  function resetThreePhaseAfterSave() {
    clearInterval(threePhaseTimerId);
    threePhaseProto.reset();
    if ($("threePhaseBar")) $("threePhaseBar").classList.add("hidden");
    hwState.imuFreefallCount = 0;
    hwState.pendingBioSamples = [];
  }

  if ($("btnThreePhaseSkip")) {
    $("btnThreePhaseSkip").addEventListener("click", () => {
      const ph = threePhaseProto.getPhase();
      if (ph === "rest_pre") threePhaseProto.advanceToActive();
      else if (ph === "active") beginThreePhaseRecoveryIfEnabled();
      else if (ph === "recovery_post") { threePhaseProto.finish(); clearInterval(threePhaseTimerId); }
    });
  }

  function handleHardwareImuPacket(p) {
    if (p.event === "freefall_end") hwState.imuFreefallCount++;
    const devId = p.device_id || "imu_1";
    hwState.devices[devId] = { type: "imu", bat_pct: p.bat_pct ?? null, last_ms: Date.now() };
    const pill = $("hwImuPill");
    if (pill) {
      const bat = p.bat_pct != null ? ` (${p.bat_pct}%)` : "";
      pill.textContent = `🟢 Умный мяч ${devId}${bat} • 0g: ${hwState.imuFreefallCount}`;
      pill.className = "pill pill-ok";
    }
  }

  function handleHardwareBioPacket(p) {
    if (typeof p.hr_bpm === "number" && p.hr_bpm > 0) tele.hr = p.hr_bpm;
    if (typeof p.rmssd_ms === "number" && p.rmssd_ms > 0) tele.rmssd = p.rmssd_ms;
    if (typeof p.baevsky_si === "number" && p.baevsky_si > 0) tele.baevskySi = p.baevsky_si;
    threePhaseProto.ingestBioPacket(p);
    const devId = p.device_id || "bio_hrv";
    hwState.devices[devId] = { type: "bio", quality: p.signal_quality ?? null, last_ms: Date.now() };
    const pill = $("hwBioPill");
    if (pill) {
      const q = p.signal_quality != null ? ` (${Math.round(p.signal_quality * 100)}%)` : "";
      pill.textContent = `🟢 ЭКГ/HRV ${Math.round(tele.hr)} уд/м${q}`;
      pill.className = "pill pill-ok";
    }
    if ($("hwLeadsOffWarn")) $("hwLeadsOffWarn").classList.toggle("hidden", !p.leads_off);
  }

  function collectBioAndImuSummary() {
    const out = {};
    const s = threePhaseProto.buildSummary();
    Object.entries(s).forEach(([k, v]) => { if (v != null) out[k] = v; });
    if (hwState.imuFreefallCount > 0) out.imu_freefall_count = hwState.imuFreefallCount;
    if (Object.keys(hwState.devices).length > 0) out.hardware_devices = hwState.devices;
    return Object.keys(out).length ? out : null;
  }

  async function flushPendingSensorSamples(explicitSid = null) {
    const sid = explicitSid ?? (state.current && state.current.remote ? state.current.id : null);
    if (!state.online || !sid || !hwState.pendingBioSamples.length) return;
    const batch = hwState.pendingBioSamples.splice(0, hwState.pendingBioSamples.length);
    try {
      await api(`/api/sessions/${sid}/sensor_samples`, { method: "POST", body: batch });
    } catch (_) {
      hwState.pendingBioSamples = batch.concat(hwState.pendingBioSamples).slice(-500);
    }
  }

  function reconnectBioTelemetryWs(force = false) {
    if (!state.online || !bleBioClient || !bleBioClient.isConnected()) return;
    const sid = getActiveSessionId();
    if (state.role === "participant" && !sid) {
      if (hwState.bioWs) { try { hwState.bioWs.close(); } catch (_) {} hwState.bioWs = null; }
      hwState.bioWsSessionId = null;
      return;
    }
    if (!force && hwState.bioWs && hwState.bioWs.readyState <= 1 && hwState.bioWsSessionId === sid) return;
    if (hwState.bioWs) { try { hwState.bioWs.close(); } catch (_) {} hwState.bioWs = null; }
    const proto = location.protocol === "https:" ? "wss://" : "ws://";
    const url = withAuthQuery(`${proto}${location.host}/ws/telemetry`, {
      role: "producer", signal_source: "hardware", session_id: sid,
    });
    hwState.bioWsSessionId = sid;
    hwState.bioWs = new WebSocket(url);
  }

  const bleBioClient = createBleBioClient({
    getPhase: () => (threePhaseProto.getPhase() !== "idle" && threePhaseProto.getPhase() !== "done" ? threePhaseProto.getPhase() : "active"),
    onPacket: (pkt) => {
      handleHardwareBioPacket(pkt);
      renderSensorFooter();
      if (hwState.pendingBioSamples.length < 500) {
        hwState.pendingBioSamples.push({
          ts_ms: pkt.ts_ms || Date.now(), source: "bio", device_id: pkt.device_id || "ble_hr_belt",
          phase: pkt.phase || "active", hr_bpm: pkt.hr_bpm, rr_ms: pkt.rr_ms,
          rmssd_ms: pkt.rmssd_ms, sdnn_ms: pkt.sdnn_ms,
          signal_quality: pkt.signal_quality, leads_off: pkt.leads_off,
        });
      }
      const sid = getActiveSessionId();
      if (state.online && hwState.bioWsSessionId !== sid) reconnectBioTelemetryWs(true);
      if (state.online && hwState.bioWs && hwState.bioWs.readyState === WebSocket.OPEN && hwState.bioWsSessionId === sid) {
        hwState.bioWs.send(JSON.stringify(sid ? { ...pkt, session_id: sid } : pkt));
      }
    },
    onStatus: (st) => {
      const btn = $("btnConnectBleBio");
      if (btn) btn.textContent = st.connected ? `🔌 Откл. ${st.name}` : "🔗 Подключить BLE HR/HRV";
      if (!st.connected && $("hwBioPill")) {
        $("hwBioPill").textContent = "⚪ BLE / ЭКГ HRV: отключён";
        $("hwBioPill").className = "pill";
      }
    },
  });

  if ($("btnConnectBleBio")) {
    $("btnConnectBleBio").addEventListener("click", async () => {
      if (bleBioClient.isConnected()) {
        clearInterval(hwState.bioFlushTimer); hwState.bioFlushTimer = null;
        await flushPendingSensorSamples().catch(() => {});
        bleBioClient.disconnect();
        if (hwState.bioWs) { try { hwState.bioWs.close(); } catch (_) {} hwState.bioWs = null; hwState.bioWsSessionId = null; }
        return;
      }
      try {
        const name = await bleBioClient.connect();
        toast(`Подключён BLE-датчик ЧСС/HRV: ${name}`);
        reconnectBioTelemetryWs(true);
        clearInterval(hwState.bioFlushTimer);
        hwState.bioFlushTimer = setInterval(() => { flushPendingSensorSamples().catch(() => {}); }, 5000);
      } catch (err) {
        toast("BLE HR/HRV: " + err.message);
      }
    });
  }

  return {
    pwaCtrl, hwState, threePhaseProto, bleBioClient,
    startThreePhaseIfEnabled, beginThreePhaseRecoveryIfEnabled, resetThreePhaseAfterSave,
    handleHardwareImuPacket, handleHardwareBioPacket, collectBioAndImuSummary,
    flushPendingSensorSamples, reconnectBioTelemetryWs,
  };
}
