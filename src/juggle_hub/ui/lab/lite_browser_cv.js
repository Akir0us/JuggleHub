// -*- coding: utf-8 -*-
// Браузерный офлайн-движок LITE CV (MediaPipe Pose + Hands, WebGL GPU -> CPU fallback).
// Работает полностью локально в браузере из ./vendor/mediapipe и ./models без облака и Python-сервера.

const WASM_BASE_URL = "./vendor/mediapipe/wasm";
const VISION_BUNDLE_URL = "./vendor/mediapipe/vision_bundle.mjs";
const POSE_MODEL_URL = "./models/pose_landmarker.task";
const HAND_MODEL_URL = "./models/hand_landmarker.task";

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function calcElbowDeg(sx, sy, ex, ey, wx, wy, fw, fh) {
  const ax = (sx - ex) * fw;
  const ay = (sy - ey) * fh;
  const bx = (wx - ex) * fw;
  const by = (wy - ey) * fh;
  const den = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (den < 1e-4) return 90;
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / den));
  return Math.round((Math.acos(cos) * 180) / Math.PI * 10) / 10;
}

export function formatCameraErrorRu(err) {
  const name = String((err && err.name) || "");
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Доступ к веб-камере запрещён. Разрешите камеру в адресной строке браузера.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
    return "Веб-камера не найдена. Подключите камеру и попробуйте снова.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Веб-камера занята другим приложением. Закройте программы, использующие камеру.";
  }
  const msg = String((err && err.message) || err || "").trim();
  return msg ? `Ошибка камеры LITE: ${msg}` : "Не удалось запустить камеру LITE.";
}

export class LiteBrowserCvController {
  constructor(opts = {}) {
    this.videoEl = opts.videoEl || null;
    this.onPacket = typeof opts.onPacket === "function" ? opts.onPacket : null;
    this.onStats = typeof opts.onStats === "function" ? opts.onStats : null;
    this.onStatus = typeof opts.onStatus === "function" ? opts.onStatus : null;
    this.poseLandmarker = null;
    this.handLandmarker = null;
    this.poseDelegate = "GPU";
    this.handDelegate = "GPU";
    this.delegate = "GPU";
    this.stream = null;
    this.running = false;
    this.fps = 0;
    this.frameIdx = 0;
    this._rafId = 0;
    this._runToken = 0;
    this._lastMpTs = 0;
    this._lastVideoTime = -1;
    this._lastFramePerf = 0;
    this._cachedHandRes = null;
    this._shSpan = 0.24;
    this._shCx = 0.50;
    this._shCy = 0.34;
    this._initPromise = null;
  }

  async ensureInitialized() {
    if (this.poseLandmarker && this.handLandmarker) return;
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      this._emitStatus("⏳ Загрузка офлайн-моделей MediaPipe LITE (Pose + Hands)...");
      const mp = await import(VISION_BUNDLE_URL);
      const { FilesetResolver, PoseLandmarker, HandLandmarker } = mp;
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_URL);

      const createPose = async (delegate) => PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.45,
        minPosePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });

      const createHands = async (delegate) => HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.42,
        minHandPresenceConfidence: 0.42,
        minTrackingConfidence: 0.42,
      });

      try {
        this.poseLandmarker = await createPose("GPU");
        this.poseDelegate = "GPU";
      } catch (_) {
        this.poseLandmarker = await createPose("CPU");
        this.poseDelegate = "CPU";
      }

      try {
        this.handLandmarker = await createHands("GPU");
        this.handDelegate = "GPU";
      } catch (_) {
        this.handLandmarker = await createHands("CPU");
        this.handDelegate = "CPU";
      }

      this.delegate = (this.poseDelegate === "GPU" && this.handDelegate === "GPU") ? "GPU" : "CPU";
    })();

    try {
      await this._initPromise;
    } finally {
      this._initPromise = null;
    }
  }

  async start(videoEl = this.videoEl) {
    if (videoEl) this.videoEl = videoEl;
    if (!this.videoEl) throw new Error("Не найден элемент <video> для камеры LITE.");
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      throw new Error("Браузер не предоставляет доступ к веб-камере (проверьте разрешения страницы).");
    }

    this.stop();
    const token = ++this._runToken;

    let stream = null;
    try {
      this._emitStatus("📷 Запрос доступа к веб-камере (640×480)...");
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      if (token !== this._runToken) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      await this.ensureInitialized();
      if (token !== this._runToken) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      this.stream = stream;
      const vid = this.videoEl;
      vid.pause();
      vid.removeAttribute("src");
      vid.srcObject = stream;
      vid.muted = true;
      vid.playsInline = true;
      vid.classList.remove("hidden");
      vid.classList.add("nm-mirror");
      await vid.play();
      if (token !== this._runToken) {
        this.stop();
        return false;
      }

      this.running = true;
      this.frameIdx = 0;
      this.fps = 0;
      this._lastVideoTime = -1;
      this._lastFramePerf = 0;
      this._cachedHandRes = null;
      this._emitStatus("");
      this._scheduleLoop(token);
      return true;
    } catch (err) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      this.stop();
      const ruMsg = formatCameraErrorRu(err);
      const wrapped = new Error(ruMsg);
      wrapped.cause = err;
      throw wrapped;
    }
  }

  stop() {
    this._runToken += 1;
    this.running = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    if (this.stream) {
      try {
        this.stream.getTracks().forEach((t) => t.stop());
      } catch (_) {}
      this.stream = null;
    }
    if (this.videoEl) {
      if (this.videoEl.srcObject) {
        try { this.videoEl.pause(); } catch (_) {}
        this.videoEl.srcObject = null;
      }
      this.videoEl.classList.remove("nm-mirror");
    }
    this._cachedHandRes = null;
  }

  _emitStatus(msg) {
    if (this.onStatus) this.onStatus(msg);
  }

  _scheduleLoop(token) {
    const tick = () => {
      if (!this.running || token !== this._runToken) return;
      this._processVideoFrame();
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _processVideoFrame() {
    const vid = this.videoEl;
    if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return;
    if (vid.currentTime === this._lastVideoTime) return;
    this._lastVideoTime = vid.currentTime;

    const nowPerf = performance.now();
    if (this._lastFramePerf > 0) {
      const dtSec = (nowPerf - this._lastFramePerf) * 0.001;
      if (dtSec > 0.002 && dtSec < 1.0) {
        const instFps = 1.0 / dtSec;
        this.fps = this.fps > 0 ? this.fps * 0.85 + instFps * 0.15 : instFps;
      }
    }
    this._lastFramePerf = nowPerf;

    const mpTs = Math.max(this._lastMpTs + 1, Math.floor(nowPerf));
    this._lastMpTs = mpTs;
    const fIdx = this.frameIdx++;

    let poseRes = null;
    let handRes = this._cachedHandRes;
    try {
      poseRes = this.poseLandmarker ? this.poseLandmarker.detectForVideo(vid, mpTs) : null;
      const runHands = this.handLandmarker && (this.handDelegate === "GPU" || fIdx % 2 === 0 || !this._cachedHandRes);
      if (runHands) {
        handRes = this.handLandmarker.detectForVideo(vid, mpTs);
        this._cachedHandRes = handRes;
      }
    } catch (_) {
      return;
    }

    const pkt = this._buildTelemetryPacket(vid.videoWidth, vid.videoHeight, nowPerf, fIdx, poseRes, handRes);
    if (this.onPacket) this.onPacket(pkt);
    if (this.onStats) {
      this.onStats({
        delegate: this.delegate,
        poseDelegate: this.poseDelegate,
        handDelegate: this.handDelegate,
        fps: Math.max(1, Math.round(this.fps || 24)),
        frameIdx: fIdx,
      });
    }
  }

  _buildTelemetryPacket(fw, fh, nowPerf, fIdx, poseRes, handRes) {
    const poseLms = (poseRes && poseRes.landmarks && poseRes.landmarks[0]) || null;
    // В зеркальном режиме (mx = 1 - lm.x):
    // левая рука пользователя (Pose 11,13,15) находится слева на экране (hands.left),
    // правая рука пользователя (Pose 12,14,16) находится справа на экране (hands.right).
    const buildPoseArm = (shIdx, elIdx, wrIdx, p1Idx, p2Idx) => {
      if (!poseLms || poseLms.length <= p2Idx) return null;
      const sh = poseLms[shIdx];
      const el = poseLms[elIdx];
      const wr = poseLms[wrIdx];
      const p1 = poseLms[p1Idx];
      const p2 = poseLms[p2Idx];
      const shVis = Number(sh.visibility ?? 1);
      const elVis = Number(el.visibility ?? 1);
      const wrVis = Number(wr.visibility ?? 1);
      const out = {
        x: null,
        y: null,
        palm_x: null,
        palm_y: null,
        elbow_x: elVis >= 0.30 ? clamp01(1 - el.x) : null,
        elbow_y: elVis >= 0.30 ? clamp01(el.y) : null,
        shoulder_x: shVis >= 0.30 ? clamp01(1 - sh.x) : null,
        shoulder_y: shVis >= 0.30 ? clamp01(sh.y) : null,
        elbow_angle_deg: 90,
        conf: 0,
      };
      if (wrVis >= 0.30) {
        out.x = clamp01(1 - wr.x);
        out.y = clamp01(wr.y);
        out.conf = Math.round(wrVis * 1000) / 1000;
        if (p1 && p2 && Number(p1.visibility ?? 1) >= 0.25) {
          out.palm_x = clamp01(1 - (wr.x * 0.35 + p1.x * 0.325 + p2.x * 0.325));
          out.palm_y = clamp01(wr.y * 0.35 + p1.y * 0.325 + p2.y * 0.325);
        } else {
          out.palm_x = out.x;
          out.palm_y = out.y;
        }
      }
      if (out.shoulder_x !== null && out.elbow_x !== null && out.x !== null) {
        out.elbow_angle_deg = calcElbowDeg(out.shoulder_x, out.shoulder_y, out.elbow_x, out.elbow_y, out.x, out.y, fw, fh);
      }
      return out;
    };

    let leftArm = buildPoseArm(11, 13, 15, 17, 19);
    let rightArm = buildPoseArm(12, 14, 16, 18, 20);

    if (leftArm && rightArm && leftArm.shoulder_x !== null && rightArm.shoulder_x !== null) {
      const span = Math.hypot(rightArm.shoulder_x - leftArm.shoulder_x, rightArm.shoulder_y - leftArm.shoulder_y);
      if (span >= 0.08 && span <= 0.72) this._shSpan = this._shSpan * 0.75 + span * 0.25;
      this._shCx = this._shCx * 0.75 + ((leftArm.shoulder_x + rightArm.shoulder_x) * 0.5) * 0.25;
      this._shCy = this._shCy * 0.75 + ((leftArm.shoulder_y + rightArm.shoulder_y) * 0.5) * 0.25;
    }

    const handList = (handRes && handRes.landmarks) || [];
    const handScores = (handRes && (handRes.handednesses || handRes.handedness)) || [];
    const usedSlots = { left: false, right: false };

    for (let i = 0; i < handList.length; i++) {
      const hlm = handList[i];
      if (!hlm || hlm.length < 18) continue;
      const wx = clamp01(1 - hlm[0].x);
      const wy = clamp01(hlm[0].y);
      const px = clamp01(1 - (hlm[0].x + hlm[5].x + hlm[9].x + hlm[17].x) * 0.25);
      const py = clamp01((hlm[0].y + hlm[5].y + hlm[9].y + hlm[17].y) * 0.25);
      const hScore = Number((handScores[i] && handScores[i][0] && handScores[i][0].score) ?? 0.85);

      const dL = leftArm && leftArm.x !== null ? Math.hypot(wx - leftArm.x, wy - leftArm.y) : Infinity;
      const dR = rightArm && rightArm.x !== null ? Math.hypot(wx - rightArm.x, wy - rightArm.y) : Infinity;
      let slot = null;
      if (dL <= 0.24 && dL <= dR && !usedSlots.left) slot = "left";
      else if (dR <= 0.24 && !usedSlots.right) slot = "right";
      else if (wx < this._shCx && !usedSlots.left) slot = "left";
      else if (!usedSlots.right) slot = "right";
      else if (!usedSlots.left) slot = "left";
      if (!slot) continue;
      usedSlots[slot] = true;

      const base = (slot === "left" ? leftArm : rightArm) || {
        shoulder_x: null, shoulder_y: null, elbow_x: null, elbow_y: null, elbow_angle_deg: 90,
      };
      const merged = {
        ...base,
        x: wx,
        y: wy,
        palm_x: px,
        palm_y: py,
        conf: Math.round(Math.max(base.conf || 0, hScore) * 1000) / 1000,
      };
      if (merged.shoulder_x !== null && merged.elbow_x !== null) {
        merged.elbow_angle_deg = calcElbowDeg(merged.shoulder_x, merged.shoulder_y, merged.elbow_x, merged.elbow_y, wx, wy, fw, fh);
      }
      if (slot === "left") leftArm = merged;
      else rightArm = merged;
    }

    const hasAnyWrist = Boolean((leftArm && leftArm.x !== null) || (rightArm && rightArm.x !== null));
    return {
      source: "cv",
      lite: true,
      mirrored: true,
      delegate: this.delegate,
      frame_idx: fIdx,
      ts_ms: Math.round(nowPerf),
      fps: Math.max(1, Math.round(this.fps || 24)),
      frame_w: fw,
      frame_h: fh,
      shoulderSpanNorm: Math.round(this._shSpan * 10000) / 10000,
      shoulderCenterX: Math.round(this._shCx * 10000) / 10000,
      shoulderCenterY: Math.round(this._shCy * 10000) / 10000,
      balls: [],
      events: [],
      hands: {
        visible: hasAnyWrist,
        left: leftArm,
        right: rightArm,
      },
    };
  }
}

const BALL_PALETTE = ["#38bdf8", "#f59e0b", "#f472b6", "#34d399", "#a78bfa", "#fb7185", "#facc15"];

function medianOf(arr, fallback = 0) {
  if (!arr || arr.length === 0) return fallback;
  const sorted = arr.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.5)];
}

function quantileOf(arr, q, fallback = 0) {
  if (!arr || arr.length === 0) return fallback;
  const sorted = arr.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)));
  return sorted[idx];
}

export function computeClipTrickAndSpeedSummary(clip) {
  const frames = (clip && Array.isArray(clip.frames)) ? clip.frames : [];
  if (frames.length === 0) {
    return {
      trickLabel: "Нет данных видео",
      siteswap: "—",
      nBalls: 0,
      throwCount: 0,
      avgBallSpeedMps: 0,
      peakThrowSpeedMps: 0,
      throwsPerMin: 0,
      avgApexM: 0,
      symmetryPct: 100,
      inFramePct: 100,
      smoothnessPct: 100,
      leftElbowDeg: 90,
      rightElbowDeg: 90,
      rmsJerk: 0,
      score: 0,
      verdictText: "Мячи в кадре не обнаружены",
    };
  }

  const fps = Math.max(8, Math.min(120, Number(clip.fps || frames[0].fps) || 30));
  const fw = Math.max(64, Number(clip.frame_w || frames[0].frame_w) || 640);
  const fh = Math.max(64, Number(clip.frame_h || frames[0].frame_h) || 480);
  const durSec = Math.max(0.25, frames.length / fps);

  const spansPx = [];
  const visBallCounts = [];
  const leftElbows = [];
  const rightElbows = [];
  const leftWrists = [];
  const rightWrists = [];
  let totalBallObs = 0;
  let inFrameBallObs = 0;

  const tracks = new Map();
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i] || {};
    const l = fr.hands && fr.hands.left ? fr.hands.left : null;
    const r = fr.hands && fr.hands.right ? fr.hands.right : null;
    if (l && r && l.shoulder_x != null && r.shoulder_x != null) {
      const sp = Math.hypot((r.shoulder_x - l.shoulder_x) * fw, ((r.shoulder_y ?? 0.35) - (l.shoulder_y ?? 0.35)) * fh);
      if (sp >= fw * 0.05 && sp <= fw * 0.78) spansPx.push(sp);
    } else if (Number(fr.shoulderSpanNorm) > 0.05) {
      spansPx.push(Number(fr.shoulderSpanNorm) * fw);
    }
    if (l && Number.isFinite(l.elbow_angle_deg)) leftElbows.push(Number(l.elbow_angle_deg));
    if (r && Number.isFinite(r.elbow_angle_deg)) rightElbows.push(Number(r.elbow_angle_deg));
    if (l && l.x != null && l.y != null) leftWrists.push({ i, x: Number(l.x), y: Number(l.y) });
    if (r && r.x != null && r.y != null) rightWrists.push({ i, x: Number(r.x), y: Number(r.y) });

    const bs = Array.isArray(fr.balls) ? fr.balls : [];
    let visN = 0;
    for (const b of bs) {
      if (!b || b.x == null || b.y == null) continue;
      if (!b.predicted) visN++;
      totalBallObs++;
      if (b.x >= 0.035 && b.x <= 0.965 && b.y >= 0.025 && b.y <= 0.975) inFrameBallObs++;
      const tid = b.track_id ?? b.id ?? 0;
      if (!tracks.has(tid)) tracks.set(tid, []);
      tracks.get(tid).push({ i, x: Number(b.x), y: Number(b.y), pred: Boolean(b.predicted), is_apex: Boolean(b.is_apex), fr });
    }
    visBallCounts.push(visN);
  }

  const medSpanPx = medianOf(spansPx, fw * 0.21);
  const mPerPx = 0.40 / Math.max(24, medSpanPx);

  let twoHighFrames = 0;
  for (const fr of frames) {
    const bs = (Array.isArray(fr.balls) ? fr.balls : []).filter((b) => b && !b.predicted && b.x != null && b.y != null);
    if (bs.length < 2) continue;
    const l = fr.hands && fr.hands.left;
    const r = fr.hands && fr.hands.right;
    const wy = (l && l.y != null && r && r.y != null) ? (l.y + r.y) * 0.5 : ((l && l.y != null) ? l.y : ((r && r.y != null) ? r.y : 0.72));
    const high = bs.filter((b) => (wy - b.y) * fh * mPerPx > 0.28);
    if (high.length >= 2) {
      let foundPair = false;
      for (let a = 0; a < high.length && !foundPair; a++) {
        for (let bIdx = a + 1; bIdx < high.length; bIdx++) {
          const dyM = Math.abs(high[a].y - high[bIdx].y) * fh * mPerPx;
          const dxM = Math.abs(high[a].x - high[bIdx].x) * fw * mPerPx;
          if (dyM < 0.062 && dxM > 0.20) {
            foundPair = true;
            break;
          }
        }
      }
      if (foundPair) twoHighFrames++;
    }
  }

  const flightSpeeds = [];
  const launchSpeeds = [];
  const apexes = [];
  const winF = Math.max(2, Math.round(fps * 0.18));
  const minGapF = Math.max(3, Math.round(fps * 0.24));
  const stepK = fps >= 24 ? 2 : 1;

  for (const [tid, pts] of tracks.entries()) {
    for (let k = stepK; k < pts.length; k++) {
      const p0 = pts[k - stepK];
      const p1 = pts[k];
      const dt = (p1.i - p0.i) / fps;
      if (dt <= 0 || dt > 0.26 || (p0.pred && p1.pred)) continue;
      const vx = ((p1.x - p0.x) * fw * mPerPx) / dt;
      const vy = ((p0.y - p1.y) * fh * mPerPx) / dt;
      const sp = Math.hypot(vx, vy);
      if (sp >= 0.42 && sp <= 9.0) {
        flightSpeeds.push(sp);
        if (vy > 1.25) launchSpeeds.push(sp);
      }
    }

    for (let k = 1; k < pts.length - 1; k++) {
      const p = pts[k];
      let minY = p.y;
      let yBefore = p.y;
      let yAfter = p.y;
      let xStart = p.x;
      let xEnd = p.x;
      for (let j = k - 1; j >= 0 && (p.i - pts[j].i) <= winF * 2; j--) {
        if ((p.i - pts[j].i) <= winF && pts[j].y < minY) minY = pts[j].y;
        if (pts[j].y > yBefore) { yBefore = pts[j].y; xStart = pts[j].x; }
      }
      for (let j = k + 1; j < pts.length && (pts[j].i - p.i) <= winF * 2; j++) {
        if ((pts[j].i - p.i) <= winF && pts[j].y < minY) minY = pts[j].y;
        if (pts[j].y > yAfter) { yAfter = pts[j].y; xEnd = pts[j].x; }
      }
      if (p.y > minY + 1e-6) continue;
      const riseM = (yBefore - p.y) * fh * mPerPx;
      const fallM = (yAfter - p.y) * fh * mPerPx;
      if (riseM < 0.075 || fallM < 0.075) continue;
      if (apexes.some((a) => a.tid === tid && Math.abs(a.i - p.i) < minGapF)) continue;

      const dxSignedM = (xEnd - xStart) * fw * mPerPx;
      const dxM = Math.abs(dxSignedM);
      const l = p.fr.hands && p.fr.hands.left;
      const r = p.fr.hands && p.fr.hands.right;
      const wristSpanM = (l && l.x != null && r && r.x != null) ? Math.abs(r.x - l.x) * fw * mPerPx : 0.34;
      const midX = (l && l.x != null && r && r.x != null) ? (l.x + r.x) * 0.5 : (p.fr.shoulderCenterX ?? 0.5);
      const crossedMid = (xStart - midX) * (xEnd - midX) < -0.0002;
      const isCross = dxM >= Math.max(0.11, wristSpanM * 0.38) || (crossedMid && dxM >= 0.08);
      const wy = (l && l.y != null && r && r.y != null) ? (l.y + r.y) * 0.5 : ((l && l.y != null) ? l.y : ((r && r.y != null) ? r.y : 0.72));
      const hAboveHandM = Math.max(0.10, (wy - p.y) * fh * mPerPx);
      const dropRef = Math.max(riseM, fallM, hAboveHandM * 0.72);
      const arcDur = Math.max(0.24, 2 * Math.sqrt((2 * dropRef) / 9.81));
      const v0Ballistic = Math.hypot(dxM / arcDur, Math.sqrt(2 * 9.81 * dropRef));
      apexes.push({ tid, i: p.i, x: p.x, y: p.y, isCross, dir: Math.sign(dxSignedM), hAboveHandM, v0Ballistic });
    }
  }

  apexes.sort((a, b) => a.i - b.i);
  let syncPairs = 0;
  for (let a = 1; a < apexes.length; a++) {
    if (apexes[a].tid !== apexes[a - 1].tid && Math.abs(apexes[a].i - apexes[a - 1].i) <= Math.round(fps * 0.11)) {
      syncPairs++;
    }
  }

  const activeTracksCount = Array.from(tracks.values()).filter((pts) => pts.filter((p) => !p.pred).length >= Math.max(3, Math.round(fps * 0.18))).length;
  const p92Vis = quantileOf(visBallCounts, 0.92, 0);
  const maxVis = visBallCounts.length ? Math.max(...visBallCounts) : 0;
  let nBalls = p92Vis > 0 ? p92Vis : maxVis;
  if (nBalls === 0 && totalBallObs > 0) nBalls = Math.min(3, Math.max(1, activeTracksCount));
  if (activeTracksCount >= 3 && maxVis >= 3 && nBalls === 2 && apexes.length >= 6) nBalls = 3;

  const throwCount = apexes.length > 0
    ? apexes.length
    : Number((clip.summary && clip.summary.detected_throws) || (Array.isArray(clip.reconstructed_throws) ? clip.reconstructed_throws.length : 0));
  const throwsPerMin = throwCount > 0 ? Math.round((throwCount / durSec) * 60) : 0;

  const avgFlightMps = flightSpeeds.length > 0 ? flightSpeeds.reduce((s, v) => s + v, 0) / flightSpeeds.length : 0;
  const avgBallisticV0 = apexes.length > 0 ? apexes.reduce((s, a) => s + a.v0Ballistic, 0) / apexes.length : 0;
  const rawAvgSpd = (avgFlightMps > 0 && avgBallisticV0 > 0)
    ? (avgFlightMps * 0.50 + avgBallisticV0 * 0.50)
    : (avgFlightMps || avgBallisticV0);
  const avgBallSpeedMps = Math.round(rawAvgSpd * 100) / 100;

  const p85Launch = quantileOf(launchSpeeds, 0.85, 0);
  const p90Ballistic = quantileOf(apexes.map((a) => a.v0Ballistic), 0.90, 0);
  const rawPeakSpd = Math.max(avgBallSpeedMps, p85Launch > 0 && p90Ballistic > 0 ? (p85Launch * 0.6 + p90Ballistic * 0.4) : (p85Launch || p90Ballistic));
  const peakThrowSpeedMps = Math.round(rawPeakSpd * 100) / 100;

  const avgHAboveHandM = apexes.length > 0 ? apexes.reduce((s, a) => s + a.hAboveHandM, 0) / apexes.length : 0;
  const avgApexM = apexes.length > 0 ? Math.round((1.08 + avgHAboveHandM) * 100) / 100 : 0;

  const leftElbowDeg = Math.round(medianOf(leftElbows, 92));
  const rightElbowDeg = Math.round(medianOf(rightElbows, 92));

  const calcWristActivityAndJerk = (wPts) => {
    if (wPts.length < 5) return { amp: 0, jerk: 6 };
    const ys = wPts.map((p) => p.y * fh * mPerPx);
    const amp = Math.max(0.01, quantileOf(ys, 0.90, 0) - quantileOf(ys, 0.10, 0));
    const vels = [];
    const kStep = Math.max(1, Math.round(fps * 0.08));
    for (let k = kStep; k < wPts.length; k++) {
      const dt = (wPts[k].i - wPts[k - kStep].i) / fps;
      if (dt <= 0 || dt > 0.35) continue;
      const vx = ((wPts[k].x - wPts[k - kStep].x) * fw * mPerPx) / dt;
      const vy = ((wPts[k].y - wPts[k - kStep].y) * fh * mPerPx) / dt;
      vels.push({ t: wPts[k].i / fps, vx, vy });
    }
    const jerks = [];
    for (let k = 2; k < vels.length; k++) {
      const dt1 = Math.max(0.03, vels[k - 1].t - vels[k - 2].t);
      const dt2 = Math.max(0.03, vels[k].t - vels[k - 1].t);
      const ax1 = (vels[k - 1].vx - vels[k - 2].vx) / dt1;
      const ay1 = (vels[k - 1].vy - vels[k - 2].vy) / dt1;
      const ax2 = (vels[k].vx - vels[k - 1].vx) / dt2;
      const ay2 = (vels[k].vy - vels[k - 1].vy) / dt2;
      const jMag = Math.hypot(ax2 - ax1, ay2 - ay1) / ((dt1 + dt2) * 0.5);
      if (jMag < 450) jerks.push(jMag);
    }
    const medJ = medianOf(jerks, 45);
    return { amp, jerk: Math.round(Math.min(42, Math.max(3, medJ * 0.08))) };
  };

  const lStat = calcWristActivityAndJerk(leftWrists);
  const rStat = calcWristActivityAndJerk(rightWrists);
  const rmsJerk = Math.round((lStat.jerk + rStat.jerk) * 0.5);
  const ampRatio = (lStat.amp > 0.02 && rStat.amp > 0.02)
    ? Math.min(lStat.amp, rStat.amp) / Math.max(lStat.amp, rStat.amp)
    : 0.88;
  const elbowPenalty = Math.min(22, Math.abs(leftElbowDeg - rightElbowDeg) * 0.48);
  const symmetryPct = Math.round(Math.max(54, Math.min(99, 68 + ampRatio * 31 - elbowPenalty * 0.55)));
  const inFramePct = totalBallObs > 0 ? Math.round((inFrameBallObs / totalBallObs) * 100) : 100;
  const smoothnessPct = Math.round(Math.max(58, Math.min(99, 102 - rmsJerk * 0.95)));

  const crossN = apexes.filter((a) => a.isCross).length;
  const crossRatio = apexes.length > 0 ? crossN / apexes.length : 0.7;
  const posDirN = apexes.filter((a) => a.isCross && a.dir > 0).length;
  const negDirN = apexes.filter((a) => a.isCross && a.dir < 0).length;
  const dirAsym = crossN > 0 ? Math.abs(posDirN - negDirN) / crossN : 0;
  const twoHighRatio = frames.length > 0 ? twoHighFrames / frames.length : 0;

  let trickLabel = "Каскад (3 мяча)";
  let siteswap = "3";
  if (nBalls <= 0 && throwCount === 0) {
    trickLabel = "Движение рук (без мячей)";
    siteswap = "0";
  } else if (nBalls <= 1) {
    trickLabel = crossRatio >= 0.45 ? "Переброс 1 мяча (дуга)" : "Вертикальный бросок (1 мяч)";
    siteswap = "1";
  } else if (nBalls === 2) {
    if (crossRatio < 0.38) {
      trickLabel = "Колонны (2 мяча)";
      siteswap = "(4,0)";
    } else if (dirAsym >= 0.58 && throwCount >= 4) {
      trickLabel = "Душ / Обмен в 1 руке (2 мяча)";
      siteswap = "31";
    } else {
      trickLabel = "Каскадный обмен (2 мяча)";
      siteswap = "330";
    }
  } else if (nBalls === 3) {
    if (twoHighRatio >= 0.20 || crossRatio < 0.34) {
      trickLabel = "Колонны (3 мяча)";
      siteswap = "(4,4)(4x,0)";
    } else if ((twoHighRatio >= 0.032 && crossRatio >= 0.50) || (crossRatio >= 0.34 && crossRatio < 0.50 && syncPairs >= 2)) {
      trickLabel = "Связка: Каскад + Колонны (3 м.)";
      siteswap = "3 → (4,4)";
    } else if (dirAsym >= 0.68 && throwCount >= 6) {
      trickLabel = "Душ (3 мяча)";
      siteswap = "51";
    } else if (avgHAboveHandM >= 0.72) {
      trickLabel = "Высокий каскад (3 мяча)";
      siteswap = "3";
    } else {
      trickLabel = "Каскад (3 мяча)";
      siteswap = "3";
    }
  } else if (nBalls === 4) {
    if (twoHighRatio >= 0.12 || syncPairs >= 3) {
      trickLabel = "Синхронный фонтан (4 мяча)";
      siteswap = "(4,4)";
    } else {
      trickLabel = "Фонтан (4 мяча)";
      siteswap = "4";
    }
  } else {
    trickLabel = nBalls % 2 === 1 ? `Каскад (${nBalls} мячей)` : `Фонтан (${nBalls} мячей)`;
    siteswap = String(nBalls);
  }

  let rhythmScore = 88;
  if (apexes.length >= 4) {
    const gaps = [];
    for (let a = 1; a < apexes.length; a++) {
      const dt = (apexes[a].i - apexes[a - 1].i) / fps;
      if (dt >= 0.08 && dt <= 1.1) gaps.push(dt);
    }
    if (gaps.length >= 3) {
      const meanG = gaps.reduce((s, v) => s + v, 0) / gaps.length;
      const stdG = Math.sqrt(gaps.reduce((s, v) => s + (v - meanG) ** 2, 0) / gaps.length);
      const cv = meanG > 0.05 ? stdG / meanG : 0.4;
      rhythmScore = Math.round(Math.max(60, Math.min(98, 98 - cv * 38)));
    }
  } else if (throwCount === 0) {
    rhythmScore = 52;
  }

  const score = nBalls === 0 && throwCount === 0
    ? Math.round(symmetryPct * 0.5)
    : Math.round(Math.max(45, Math.min(99, rhythmScore * 0.34 + inFramePct * 0.28 + symmetryPct * 0.22 + smoothnessPct * 0.16)));

  let verdictText = `${trickLabel} • темп ${throwsPerMin} бр/мин • локти ${leftElbowDeg}°/${rightElbowDeg}°`;
  if (nBalls === 0 && throwCount === 0) {
    verdictText = "Скелет построен • подбросьте яркие мячи в освещённой зоне перед грудью";
  } else if (inFramePct < 84) {
    verdictText = `Вылеты за рамку оси 0 (${100 - inFramePct}%) • отойдите на полшага от камеры`;
  } else if (symmetryPct < 76) {
    verdictText = `Заметная асимметрия рук (${symmetryPct}%) • выровняйте высоту бросков Л/П`;
  } else if (score >= 86) {
    verdictText = `Чистый ритм на оси 0 (${throwsPerMin} бр/мин, ${avgBallSpeedMps.toFixed(2)} м/с)`;
  }

  return {
    trickLabel,
    siteswap,
    nBalls,
    throwCount,
    avgBallSpeedMps,
    peakThrowSpeedMps,
    throwsPerMin,
    avgApexM,
    symmetryPct,
    inFramePct,
    smoothnessPct,
    leftElbowDeg,
    rightElbowDeg,
    rmsJerk,
    score,
    verdictText,
  };
}

let _offlineVisionPromise = null;
let _offlineYoloPromise = null;
let _offlineMpTsMs = 1000;

async function ensureOfflineVisionAnalyzers(onStatus) {
  if (_offlineVisionPromise) return _offlineVisionPromise;
  _offlineVisionPromise = (async () => {
    if (onStatus) onStatus("⏳ Загрузка MediaPipe Pose + Hands (офлайн)...");
    const mp = await import(VISION_BUNDLE_URL);
    const { FilesetResolver, PoseLandmarker, HandLandmarker } = mp;
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
    const mkPose = (delegate) => PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.42,
      minPosePresenceConfidence: 0.42,
      minTrackingConfidence: 0.42,
    });
    const mkHands = (delegate) => HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.40,
      minHandPresenceConfidence: 0.40,
      minTrackingConfidence: 0.40,
    });
    let pose = null;
    let hands = null;
    try { pose = await mkPose("GPU"); } catch (_) { pose = await mkPose("CPU"); }
    try { hands = await mkHands("GPU"); } catch (_) { hands = await mkHands("CPU"); }
    return { pose, hands };
  })();
  try {
    return await _offlineVisionPromise;
  } catch (err) {
    _offlineVisionPromise = null;
    throw err;
  }
}

async function ensureOfflineYoloSession(onStatus) {
  if (_offlineYoloPromise) return _offlineYoloPromise;
  _offlineYoloPromise = (async () => {
    if (onStatus) onStatus("⏳ Загрузка нейросети мячей YOLO ONNX (офлайн WASM)...");
    const ortModUrl = new URL("./vendor/ort/ort.wasm.min.mjs", import.meta.url).href;
    const ortWasmDir = new URL("./vendor/ort/", import.meta.url).href;
    const modelUrl = new URL("./models/juggling_yolo.onnx", import.meta.url).href;
    const ort = await import(ortModUrl);
    ort.env.wasm.wasmPaths = ortWasmDir;
    ort.env.wasm.numThreads = 1;
    const resp = await fetch(modelUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} for juggling_yolo.onnx`);
    const modelBytes = new Uint8Array(await resp.arrayBuffer());
    const session = await ort.InferenceSession.create(modelBytes, { executionProviders: ["wasm"] });
    return { ort, session, inputName: session.inputNames[0] || "images", outputName: session.outputNames[0] || "output0" };
  })();
  try {
    return await _offlineYoloPromise;
  } catch (err) {
    _offlineYoloPromise = null;
    return null;
  }
}

function buildUnmirroredHands(poseRes, handRes, fw, fh, shState) {
  const poseLms = (poseRes && poseRes.landmarks && poseRes.landmarks[0]) || null;
  let noseX = null;
  let noseY = null;
  if (poseLms && poseLms[0] && Number(poseLms[0].visibility ?? 1) >= 0.35) {
    noseX = clamp01(poseLms[0].x);
    noseY = clamp01(poseLms[0].y);
  }
  const mkArm = (shIdx, elIdx, wrIdx, p1Idx, p2Idx) => {
    if (!poseLms || poseLms.length <= p2Idx) return null;
    const sh = poseLms[shIdx];
    const el = poseLms[elIdx];
    const wr = poseLms[wrIdx];
    const p1 = poseLms[p1Idx];
    const p2 = poseLms[p2Idx];
    const shVis = Number(sh.visibility ?? 1);
    const elVis = Number(el.visibility ?? 1);
    const wrVis = Number(wr.visibility ?? 1);
    const out = {
      x: null, y: null, palm_x: null, palm_y: null,
      elbow_x: elVis >= 0.28 ? clamp01(el.x) : null,
      elbow_y: elVis >= 0.28 ? clamp01(el.y) : null,
      shoulder_x: shVis >= 0.28 ? clamp01(sh.x) : null,
      shoulder_y: shVis >= 0.28 ? clamp01(sh.y) : null,
      elbow_angle_deg: 90,
      conf: 0,
    };
    if (wrVis >= 0.28) {
      out.x = clamp01(wr.x);
      out.y = clamp01(wr.y);
      out.conf = Math.round(wrVis * 1000) / 1000;
      if (p1 && p2 && Number(p1.visibility ?? 1) >= 0.25) {
        out.palm_x = clamp01(wr.x * 0.35 + p1.x * 0.325 + p2.x * 0.325);
        out.palm_y = clamp01(wr.y * 0.35 + p1.y * 0.325 + p2.y * 0.325);
      } else {
        out.palm_x = out.x;
        out.palm_y = out.y;
      }
    }
    if (out.shoulder_x !== null && out.elbow_x !== null && out.x !== null) {
      out.elbow_angle_deg = calcElbowDeg(out.shoulder_x, out.shoulder_y, out.elbow_x, out.elbow_y, out.x, out.y, fw, fh);
    }
    return out;
  };

  let leftArm = mkArm(11, 13, 15, 17, 19);
  let rightArm = mkArm(12, 14, 16, 18, 20);
  if (leftArm && rightArm && leftArm.shoulder_x !== null && rightArm.shoulder_x !== null) {
    const span = Math.hypot(rightArm.shoulder_x - leftArm.shoulder_x, rightArm.shoulder_y - leftArm.shoulder_y);
    if (span >= 0.07 && span <= 0.74) shState.span = shState.span * 0.75 + span * 0.25;
    shState.cx = shState.cx * 0.75 + ((leftArm.shoulder_x + rightArm.shoulder_x) * 0.5) * 0.25;
    shState.cy = shState.cy * 0.75 + ((leftArm.shoulder_y + rightArm.shoulder_y) * 0.5) * 0.25;
  }

  const handList = (handRes && handRes.landmarks) || [];
  const handScores = (handRes && (handRes.handednesses || handRes.handedness)) || [];
  const used = { left: false, right: false };
  for (let i = 0; i < handList.length; i++) {
    const hlm = handList[i];
    if (!hlm || hlm.length < 18) continue;
    const wx = clamp01(hlm[0].x);
    const wy = clamp01(hlm[0].y);
    const px = clamp01((hlm[0].x + hlm[5].x + hlm[9].x + hlm[17].x) * 0.25);
    const py = clamp01((hlm[0].y + hlm[5].y + hlm[9].y + hlm[17].y) * 0.25);
    const hScore = Number((handScores[i] && handScores[i][0] && handScores[i][0].score) ?? 0.85);
    const dL = leftArm && leftArm.x !== null ? Math.hypot(wx - leftArm.x, wy - leftArm.y) : Infinity;
    const dR = rightArm && rightArm.x !== null ? Math.hypot(wx - rightArm.x, wy - rightArm.y) : Infinity;
    let slot = null;
    if (dL <= 0.24 && dL <= dR && !used.left) slot = "left";
    else if (dR <= 0.24 && !used.right) slot = "right";
    else if (wx >= shState.cx && !used.left) slot = "left";
    else if (!used.right) slot = "right";
    else if (!used.left) slot = "left";
    if (!slot) continue;
    used[slot] = true;
    const base = (slot === "left" ? leftArm : rightArm) || { shoulder_x: null, shoulder_y: null, elbow_x: null, elbow_y: null, elbow_angle_deg: 90 };
    const merged = { ...base, x: wx, y: wy, palm_x: px, palm_y: py, conf: Math.round(Math.max(base.conf || 0, hScore) * 1000) / 1000 };
    if (merged.shoulder_x !== null && merged.elbow_x !== null) {
      merged.elbow_angle_deg = calcElbowDeg(merged.shoulder_x, merged.shoulder_y, merged.elbow_x, merged.elbow_y, wx, wy, fw, fh);
    }
    if (slot === "left") leftArm = merged; else rightArm = merged;
  }
  return { leftArm, rightArm, noseX, noseY };
}

async function detectYoloBallsOnFrame(yolo, ctx416, chwBuf, srcCanvas, fw, fh, confThresh, noseX, noseY, shSpanPx) {
  if (!yolo || !yolo.session) return [];
  const scale = Math.min(416 / fw, 416 / fh);
  const nw = Math.max(1, Math.round(fw * scale));
  const nh = Math.max(1, Math.round(fh * scale));
  const padX = Math.floor((416 - nw) * 0.5);
  const padY = Math.floor((416 - nh) * 0.5);

  ctx416.fillStyle = "rgb(114, 114, 114)";
  ctx416.fillRect(0, 0, 416, 416);
  ctx416.drawImage(srcCanvas, 0, 0, fw, fh, padX, padY, nw, nh);
  const rgba = ctx416.getImageData(0, 0, 416, 416).data;
  const plane = 416 * 416;
  const inv255 = 1 / 255;
  for (let p = 0, q = 0; p < plane; p++, q += 4) {
    chwBuf[p] = rgba[q] * inv255;
    chwBuf[plane + p] = rgba[q + 1] * inv255;
    chwBuf[plane * 2 + p] = rgba[q + 2] * inv255;
  }

  const inputTensor = new yolo.ort.Tensor("float32", chwBuf, [1, 3, 416, 416]);
  const res = await yolo.session.run({ [yolo.inputName]: inputTensor });
  const out = res[yolo.outputName];
  if (!out || !out.data) return [];
  const data = out.data;
  const nAnchors = (out.dims && out.dims[2]) ? out.dims[2] : 3549;
  const cands = [];
  for (let j = 0; j < nAnchors; j++) {
    const conf = data[4 * nAnchors + j];
    if (conf < confThresh) continue;
    const cx = data[j];
    const cy = data[nAnchors + j];
    const bw = data[2 * nAnchors + j];
    const bh = data[3 * nAnchors + j];
    if (bw <= 2 || bh <= 2 || bw > 145 || bh > 145) continue;
    const ratio = bw / bh;
    if (ratio < 0.42 || ratio > 2.35) continue;
    const xn = (cx - padX) / nw;
    const yn = (cy - padY) / nh;
    if (xn < -0.02 || xn > 1.02 || yn < -0.02 || yn > 1.02) continue;
    const wPx = (bw / nw) * fw;
    const hPx = (bh / nh) * fh;
    const rPx = Math.max(5, (wPx + hPx) * 0.25);
    if (noseX !== null && noseY !== null && rPx > shSpanPx * 0.36) {
      const dNose = Math.hypot((xn - noseX) * fw, (yn - noseY) * fh);
      if (dNose < shSpanPx * 0.42) continue;
    }
    cands.push({
      x: clamp01(xn),
      y: clamp01(yn),
      wPx,
      hPx,
      r_px: Math.round(rPx * 10) / 10,
      conf: Math.round(conf * 1000) / 1000,
    });
  }
  cands.sort((a, b) => b.conf - a.conf);
  const kept = [];
  for (const c of cands) {
    let dup = false;
    for (const k of kept) {
      const distPx = Math.hypot((c.x - k.x) * fw, (c.y - k.y) * fh);
      if (distPx < Math.max(8, Math.min(c.r_px, k.r_px) * 1.35)) {
        dup = true;
        break;
      }
    }
    if (!dup) {
      kept.push(c);
      if (kept.length >= 9) break;
    }
  }
  return kept;
}

function detectMotionBlobsFallback(motCtx, srcCanvas, prevLuma, fw, fh, shState, handsInfo, existingBalls) {
  const mw = 160;
  const mh = 120;
  motCtx.drawImage(srcCanvas, 0, 0, fw, fh, 0, 0, mw, mh);
  const rgba = motCtx.getImageData(0, 0, mw, mh).data;
  const curLuma = new Uint8Array(mw * mh);
  for (let i = 0, q = 0; i < curLuma.length; i++, q += 4) {
    curLuma[i] = (rgba[q] * 77 + rgba[q + 1] * 150 + rgba[q + 2] * 29) >> 8;
  }
  if (!prevLuma) return { blobs: [], nextLuma: curLuma };

  const xMin = Math.max(3, Math.floor(clamp01(shState.cx - shState.span * 1.55) * mw));
  const xMax = Math.min(mw - 4, Math.ceil(clamp01(shState.cx + shState.span * 1.55) * mw));
  const yMin = Math.max(2, Math.floor(clamp01(shState.cy - shState.span * 2.10) * mh));
  const wristLow = Math.max(
    shState.cy + shState.span * 1.35,
    (handsInfo.leftArm && handsInfo.leftArm.y) || 0,
    (handsInfo.rightArm && handsInfo.rightArm.y) || 0,
  );
  const yMax = Math.min(mh - 3, Math.ceil(clamp01(wristLow + 0.05) * mh));

  const cell = 6;
  const patches = [];
  for (let gy = yMin; gy <= yMax - cell; gy += cell) {
    for (let gx = xMin; gx <= xMax - cell; gx += cell) {
      let diffSum = 0;
      let brightSum = 0;
      for (let dy = 0; dy < cell; dy++) {
        const row = (gy + dy) * mw + gx;
        for (let dx = 0; dx < cell; dx++) {
          const idx = row + dx;
          const d = Math.abs(curLuma[idx] - prevLuma[idx]);
          if (d > 22) diffSum += d;
          brightSum += curLuma[idx];
        }
      }
      if (diffSum < 420 || brightSum < 36 * 68) continue;
      const xn = (gx + cell * 0.5) / mw;
      const yn = (gy + cell * 0.5) / mh;
      if (handsInfo.noseX !== null && Math.hypot(xn - handsInfo.noseX, yn - handsInfo.noseY) < shState.span * 0.48) continue;
      if (handsInfo.leftArm && handsInfo.leftArm.x !== null && Math.hypot(xn - handsInfo.leftArm.x, yn - handsInfo.leftArm.y) < shState.span * 0.36) continue;
      if (handsInfo.rightArm && handsInfo.rightArm.x !== null && Math.hypot(xn - handsInfo.rightArm.x, yn - handsInfo.rightArm.y) < shState.span * 0.36) continue;
      if (existingBalls.some((b) => Math.hypot((b.x - xn) * fw, (b.y - yn) * fh) < Math.max(22, fw * 0.045))) continue;
      patches.push({ x: xn, y: yn, score: diffSum, r_px: Math.round(Math.max(8, fw * shState.span * 0.095)), conf: 0.32 });
    }
  }
  patches.sort((a, b) => b.score - a.score);
  const blobs = [];
  for (const p of patches) {
    if (blobs.some((b) => Math.hypot((b.x - p.x) * fw, (b.y - p.y) * fh) < Math.max(26, fw * 0.055))) continue;
    blobs.push({ x: p.x, y: p.y, r_px: p.r_px, conf: p.conf });
    if (blobs.length >= 3) break;
  }
  return { blobs, nextLuma: curLuma };
}

class MultiBallTracker {
  constructor() {
    this.tracks = [];
    this.nextId = 1;
  }

  step(detections, dtSec, fw, fh) {
    const dt = Math.max(0.02, Math.min(0.25, dtSec));
    const gatePx = Math.max(46, Math.min(fw, fh) * 0.24);
    const preds = this.tracks.map((tr) => ({
      tr,
      px: clamp01(tr.x + tr.vx * dt),
      py: clamp01(tr.y + tr.vy * dt + 0.5 * 1.45 * dt * dt),
    }));

    const usedTr = new Set();
    const usedDet = new Set();
    const pairs = [];
    for (let t = 0; t < preds.length; t++) {
      for (let d = 0; d < detections.length; d++) {
        const distPx = Math.hypot((preds[t].px - detections[d].x) * fw, (preds[t].py - detections[d].y) * fh);
        if (distPx <= gatePx) pairs.push({ t, d, distPx });
      }
    }
    pairs.sort((a, b) => a.distPx - b.distPx);

    const outBalls = [];
    for (const pr of pairs) {
      if (usedTr.has(pr.t) || usedDet.has(pr.d)) continue;
      usedTr.add(pr.t);
      usedDet.add(pr.d);
      const tr = preds[pr.t].tr;
      const det = detections[pr.d];
      const ivx = (det.x - tr.x) / dt;
      const ivy = (det.y - tr.y) / dt;
      tr.vx = tr.age > 1 ? (tr.vx * 0.35 + ivx * 0.65) : ivx;
      tr.vy = tr.age > 1 ? (tr.vy * 0.35 + ivy * 0.65) : ivy;
      tr.x = det.x;
      tr.y = det.y;
      tr.r_px = tr.r_px * 0.4 + det.r_px * 0.6;
      tr.conf = det.conf;
      tr.missed = 0;
      tr.age += 1;
      outBalls.push(this._toBallObj(tr, false));
    }

    for (let d = 0; d < detections.length; d++) {
      if (usedDet.has(d)) continue;
      const det = detections[d];
      if (det.conf < 0.30 && this.tracks.length >= 3) continue;
      const tid = this.nextId++;
      const tr = {
        track_id: tid,
        x: det.x,
        y: det.y,
        vx: 0,
        vy: 0,
        r_px: det.r_px,
        conf: det.conf,
        color: BALL_PALETTE[(tid - 1) % BALL_PALETTE.length],
        missed: 0,
        age: 1,
      };
      this.tracks.push(tr);
      outBalls.push(this._toBallObj(tr, false));
    }

    const alive = [];
    for (let t = 0; t < preds.length; t++) {
      const tr = preds[t].tr;
      if (usedTr.has(t)) {
        alive.push(tr);
        continue;
      }
      tr.missed += 1;
      tr.x = preds[t].px;
      tr.y = preds[t].py;
      tr.vy += 1.45 * dt;
      if (tr.age >= 2 && tr.missed <= 2 && tr.x >= 0.01 && tr.x <= 0.99 && tr.y >= 0.01 && tr.y <= 0.99) {
        outBalls.push(this._toBallObj(tr, true));
      }
      if (tr.missed <= 3) alive.push(tr);
    }
    this.tracks = alive.slice(0, 12);
    outBalls.sort((a, b) => a.track_id - b.track_id);
    return outBalls;
  }

  _toBallObj(tr, predicted) {
    return {
      id: tr.track_id,
      track_id: tr.track_id,
      x: Math.round(tr.x * 10000) / 10000,
      y: Math.round(tr.y * 10000) / 10000,
      vx: Math.round(tr.vx * 1000) / 1000,
      vy: Math.round(tr.vy * 1000) / 1000,
      r_px: Math.round(tr.r_px * 10) / 10,
      conf: Math.round((predicted ? tr.conf * 0.7 : tr.conf) * 1000) / 1000,
      predicted,
      is_apex: false,
      color: tr.color,
    };
  }
}

function markApexFlagsOnClipFrames(frames, fps) {
  const winF = Math.max(2, Math.round(fps * 0.18));
  const minGapF = Math.max(3, Math.round(fps * 0.24));
  const byTrack = new Map();
  for (let i = 0; i < frames.length; i++) {
    for (const b of (frames[i].balls || [])) {
      if (!byTrack.has(b.track_id)) byTrack.set(b.track_id, []);
      byTrack.get(b.track_id).push({ i, b });
    }
  }
  for (const pts of byTrack.values()) {
    let lastApexI = -999;
    for (let k = 1; k < pts.length - 1; k++) {
      const cur = pts[k];
      if (cur.i - lastApexI < minGapF) continue;
      let minY = cur.b.y;
      let maxBefore = cur.b.y;
      let maxAfter = cur.b.y;
      for (let j = k - 1; j >= 0 && (cur.i - pts[j].i) <= winF * 2; j--) {
        if ((cur.i - pts[j].i) <= winF && pts[j].b.y < minY) minY = pts[j].b.y;
        if (pts[j].b.y > maxBefore) maxBefore = pts[j].b.y;
      }
      for (let j = k + 1; j < pts.length && (pts[j].i - cur.i) <= winF * 2; j++) {
        if ((pts[j].i - cur.i) <= winF && pts[j].b.y < minY) minY = pts[j].b.y;
        if (pts[j].b.y > maxAfter) maxAfter = pts[j].b.y;
      }
      if (cur.b.y <= minY + 1e-5 && (maxBefore - cur.b.y) >= 0.045 && (maxAfter - cur.b.y) >= 0.045) {
        cur.b.is_apex = true;
        lastApexI = cur.i;
      }
    }
  }
}

function waitVideoEvent(vid, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(tm);
      vid.removeEventListener(eventName, onOk);
      vid.removeEventListener("error", onErr);
      if (err) reject(err); else resolve();
    };
    const onOk = () => finish(null);
    const onErr = () => finish(new Error("Не удалось декодировать видеофайл в браузере."));
    const tm = setTimeout(() => finish(null), timeoutMs);
    vid.addEventListener(eventName, onOk, { once: true });
    vid.addEventListener("error", onErr, { once: true });
  });
}

export async function analyzeVideoBlobInBrowser(fileOrBlob, opts = {}) {
  if (!fileOrBlob || typeof document === "undefined") {
    throw new Error("Анализ видео доступен только в браузере.");
  }
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  const onStatus = typeof opts.onStatus === "function" ? opts.onStatus : null;
  const sampleFps = Math.max(12, Math.min(24, Number(opts.sampleFps) || 16));
  const maxDurationSec = Math.max(3, Math.min(25, Number(opts.maxDurationSec) || 20));
  const confThresh = Math.max(0.18, Math.min(0.65, Number(opts.confThresh) || 0.26));
  const hintDur = Number(opts.durationHintSec) > 0 ? Number(opts.durationHintSec) : 7.0;

  const [vision, yolo] = await Promise.all([
    ensureOfflineVisionAnalyzers(onStatus),
    ensureOfflineYoloSession(onStatus),
  ]);

  const objUrl = URL.createObjectURL(fileOrBlob);
  const vid = document.createElement("video");
  vid.muted = true;
  vid.playsInline = true;
  vid.preload = "auto";
  vid.src = objUrl;

  try {
    await waitVideoEvent(vid, "loadedmetadata", 5000);
    if (vid.readyState < 2) await waitVideoEvent(vid, "loadeddata", 4000);

    let durSec = Number(vid.duration);
    if (!Number.isFinite(durSec) || durSec <= 0 || durSec > 3600) {
      try {
        vid.currentTime = 1e6;
        await waitVideoEvent(vid, "seeked", 1600);
        if (Number.isFinite(vid.duration) && vid.duration > 0.1 && vid.duration < 3600) {
          durSec = vid.duration;
        } else if (Number(vid.currentTime) > 0.2 && Number(vid.currentTime) < 3600) {
          durSec = Number(vid.currentTime);
        }
      } catch (_) {}
      if (!Number.isFinite(durSec) || durSec <= 0.1 || durSec > 3600) durSec = hintDur;
      vid.currentTime = 0;
      await waitVideoEvent(vid, "seeked", 1200);
    }
    durSec = Math.min(maxDurationSec, Math.max(0.35, durSec));

    const srcW = Math.max(160, vid.videoWidth || 640);
    const srcH = Math.max(120, vid.videoHeight || 480);
    const procScale = Math.min(1, 640 / Math.max(srcW, srcH));
    const fw = Math.max(160, Math.round(srcW * procScale));
    const fh = Math.max(120, Math.round(srcH * procScale));

    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = fw;
    frameCanvas.height = fh;
    const frameCtx = frameCanvas.getContext("2d", { willReadFrequently: true });

    const c416 = document.createElement("canvas");
    c416.width = 416;
    c416.height = 416;
    const ctx416 = c416.getContext("2d", { willReadFrequently: true });
    const chwBuf = new Float32Array(3 * 416 * 416);

    const motCanvas = document.createElement("canvas");
    motCanvas.width = 160;
    motCanvas.height = 120;
    const motCtx = motCanvas.getContext("2d", { willReadFrequently: true });
    let prevLuma = null;

    const dtSec = 1 / sampleFps;
    const totalFrames = Math.max(2, Math.ceil(durSec * sampleFps));
    const shState = { span: 0.22, cx: 0.50, cy: 0.36 };
    const tracker = new MultiBallTracker();
    const frames = [];
    _offlineMpTsMs += 1000;
    const baseTsMs = _offlineMpTsMs;
    let prevActualTime = -1;

    for (let fIdx = 0; fIdx < totalFrames; fIdx++) {
      const targetT = Math.min(durSec, fIdx * dtSec);
      if (fIdx > 0 || Math.abs(vid.currentTime - targetT) > 0.01) {
        vid.currentTime = targetT;
        await waitVideoEvent(vid, "seeked", 1200);
      }
      const curT = Number(vid.currentTime) || targetT;
      if (fIdx > 3 && vid.ended) break;
      if (fIdx > 4 && Math.abs(curT - prevActualTime) < 0.001 && targetT > curT + dtSec * 1.5) break;
      prevActualTime = curT;

      frameCtx.drawImage(vid, 0, 0, fw, fh);
      _offlineMpTsMs = Math.max(_offlineMpTsMs + 20, Math.round(baseTsMs + fIdx * dtSec * 1000));

      let poseRes = null;
      let handRes = null;
      try { poseRes = vision.pose ? vision.pose.detectForVideo(frameCanvas, _offlineMpTsMs) : null; } catch (_) {}
      try { handRes = vision.hands ? vision.hands.detectForVideo(frameCanvas, _offlineMpTsMs) : null; } catch (_) {}

      const handsInfo = buildUnmirroredHands(poseRes, handRes, fw, fh, shState);
      const shSpanPx = Math.max(28, shState.span * fw);
      const yoloBalls = await detectYoloBallsOnFrame(
        yolo, ctx416, chwBuf, frameCanvas, fw, fh, confThresh, handsInfo.noseX, handsInfo.noseY, shSpanPx,
      );
      let dets = yoloBalls;
      if (dets.length < 2) {
        const mot = detectMotionBlobsFallback(motCtx, frameCanvas, prevLuma, fw, fh, shState, handsInfo, dets);
        prevLuma = mot.nextLuma;
        if (dets.length === 0 || !yolo) dets = dets.concat(mot.blobs).slice(0, 5);
      } else {
        const mot = detectMotionBlobsFallback(motCtx, frameCanvas, prevLuma, fw, fh, shState, handsInfo, dets);
        prevLuma = mot.nextLuma;
      }

      const trackedBalls = tracker.step(dets, dtSec, fw, fh);
      const hasAnyWrist = Boolean((handsInfo.leftArm && handsInfo.leftArm.x !== null) || (handsInfo.rightArm && handsInfo.rightArm.x !== null));
      frames.push({
        source: "browser_lite_cv",
        lite: true,
        mirrored: false,
        frame_idx: frames.length,
        ts_ms: Math.round(frames.length * dtSec * 1000),
        fps: sampleFps,
        frame_w: fw,
        frame_h: fh,
        shoulderSpanNorm: Math.round(shState.span * 10000) / 10000,
        shoulderCenterX: Math.round(shState.cx * 10000) / 10000,
        shoulderCenterY: Math.round(shState.cy * 10000) / 10000,
        balls: trackedBalls,
        events: [],
        hands: {
          visible: hasAnyWrist,
          left: handsInfo.leftArm,
          right: handsInfo.rightArm,
        },
      });

      if (onProgress) {
        const pct = Math.min(99, Math.round(((fIdx + 1) / totalFrames) * 100));
        onProgress({ pct, frameIdx: fIdx + 1, totalFrames, ballsFound: trackedBalls.filter((b) => !b.predicted).length });
      }
      await new Promise((r) => setTimeout(r, 0));
    }

    markApexFlagsOnClipFrames(frames, sampleFps);
    const clip = {
      schema: "neo-browser-lite-v1",
      source: "browser_lite_cv",
      mode: "lite_offline_browser",
      tracker_mode_effective: yolo ? "lite_yolo_onnx" : "lite_motion_mp",
      fps: sampleFps,
      frame_w: fw,
      frame_h: fh,
      frames,
    };
    const summary = computeClipTrickAndSpeedSummary(clip);
    clip.browserSummary = summary;
    clip.summary = {
      total_frames: frames.length,
      detected_throws: summary.throwCount,
      trick_label: summary.trickLabel,
      siteswap: summary.siteswap,
      avg_ball_speed_mps: summary.avgBallSpeedMps,
    };
    if (onProgress) onProgress({ pct: 100, frameIdx: frames.length, totalFrames: frames.length, ballsFound: summary.nBalls });
    return { ok: true, clip, summary };
  } finally {
    try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch (_) {}
    URL.revokeObjectURL(objUrl);
  }
}
