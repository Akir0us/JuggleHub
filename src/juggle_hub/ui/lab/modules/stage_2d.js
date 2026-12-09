/* 2D сайтсвоп-аниматор, биомеханический 2-joint IK стикмен и canvas-рендерер сцены / LIVE CV оверлея. */
import {
  validateSiteswap,
  buildSiteswapOrbits,
  handPosAtBeat,
  solveArmIK,
  siteswapBallPos as computeSiteswapBallPos,
} from "./siteswap_2d.js";

export function createStage2DRenderer(deps) {
  const {
    $, $$, canvas, ctx, HAND_Y, APEX_Y,
    train, cvLive, simTrails, clamp,
    isCvFresh, isClientCamSelected,
    getRemoteCam, getMetro, getCaptureState,
    sync3DInstructor, syncStageLayout, startTraining, toast,
  } = deps;

  const ssAnim = {
    pattern: "333",
    seq: [3, 3, 3],
    nBalls: 3,
    dwell: 0.38,
    beat: 0,
    lastTs: 0,
    balls: [],
    lastBeatInt: -1,
  };

  function initSiteswap(rawPattern) {
    const v = validateSiteswap(rawPattern);
    const msgEl = $("siteswapValidation");
    if (!v.ok) {
      if (msgEl) msgEl.textContent = "⚠️ " + v.reason;
      return false;
    }
    ssAnim.pattern = v.pattern;
    ssAnim.seq = v.seq;
    ssAnim.nBalls = v.nBalls;
    ssAnim.beat = 0;
    ssAnim.lastBeatInt = -1;
    simTrails.clear();
    ssAnim.balls = buildSiteswapOrbits(v.seq, v.nBalls);
    if (msgEl) msgEl.textContent = `✓ Паттерн ${v.pattern} валиден • ${v.nBalls} мяч. • 3D физика g и ритм 1:1 с BPM`;
    if ($("siteswapInput")) $("siteswapInput").value = v.pattern;
    $$(".ss-chip").forEach((c) => c.classList.toggle("active", c.dataset.ss === v.pattern));
    if (typeof sync3DInstructor === "function") sync3DInstructor(true);
    return true;
  }

  function stepSiteswapBalls(dtMs) {
    const bpm = parseInt($("bpmRange")?.value || "110", 10);
    const beatsPerSec = (bpm / 60) * 1.55;
    ssAnim.beat += (dtMs / 1000) * beatsPerSec;
    const L = ssAnim.seq.length;
    for (const ball of ssAnim.balls) {
      while (ssAnim.beat >= ball.landBeat) {
        const b = ball.landBeat;
        const s = ssAnim.seq[((b % L) + L) % L] || 2;
        ball.throwBeat = b;
        ball.landBeat = b + s;
        ball.s = s;
        ball.fromHand = ((b % 2) + 2) % 2;
        ball.toHand = (((b + s) % 2) + 2) % 2;
      }
    }
  }

  function siteswapBallPos(ball, beat) {
    return computeSiteswapBallPos(ball, beat, ssAnim.seq, ssAnim.dwell, HAND_Y);
  }

  function updatePipelineStrip() {
    const src = $("pipeSrc"), det = $("pipeDet"), hands = $("pipeHands"), apex = $("pipeApex");
    if (!src) return;
    const live = isCvFresh();
    const remoteCam = getRemoteCam ? getRemoteCam() : null;
    if (live) {
      const isClient = cvLive.signalSource === "client_camera";
      const fpsStr = cvLive.fps ? `${Math.round(cvLive.fps)} FPS` : "60 FPS";
      const rttStr = (isClient && remoteCam && remoteCam.rttMs != null) ? ` • ${Math.round(remoteCam.rttMs)} мс` : "";
      src.textContent = isClient ? `● Камера устройства → Облако (${fpsStr}${rttStr})` : `● LIVE CV (${fpsStr})`;
      [src, det, hands, apex].forEach((el) => el && el.classList.add("active"));
      if (hands) hands.classList.toggle("active", Boolean(cvLive.hands && cvLive.hands.visible));
    } else if (train.mode === "cam") {
      src.textContent = isClientCamSelected() ? "● Камера устройства (подключение WS…)" : "● Камера (ожидание CV)";
      src.classList.add("active");
      [det, hands, apex].forEach((el) => el && el.classList.remove("active"));
    } else if (train.mode === "cv") {
      src.textContent = "● Запуск Python CV…";
      src.classList.add("active");
      [det, hands, apex].forEach((el) => el && el.classList.remove("active"));
    } else {
      src.textContent = `● 3D-инструктор (${ssAnim.pattern})`;
      src.classList.add("active");
      if (det) det.classList.toggle("active", train.running);
      if (hands) hands.classList.toggle("active", train.running);
      if (apex) apex.classList.toggle("active", train.running);
    }
  }

  function drawLimbSegment(x1, y1, x2, y2, w1, w2, fill, stroke) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    ctx.beginPath();
    ctx.moveTo(x1 + nx * w1, y1 + ny * w1);
    ctx.lineTo(x2 + nx * w2, y2 + ny * w2);
    ctx.arc(x2, y2, w2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.lineTo(x1 - nx * w1, y1 - ny * w1);
    ctx.arc(x1, y1, w1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  function drawStickman(w, h, beat, gazeTarget) {
    const pR = handPosAtBeat(0, beat);
    const pL = handPosAtBeat(1, beat);
    const breathe = Math.sin(beat * Math.PI) * 2.2;

    const H = h * 0.098;
    const cx = w * 0.50;
    const headCy = h * 0.445 + breathe;
    const neckTop = headCy + H * 0.50;
    const shY = neckTop + H * 0.34;
    const waistY = shY + H * 2.25;
    const hipY = waistY + H * 0.85;
    const shHalf = H * 1.08;

    const shLx = cx - shHalf, shRx = cx + shHalf;
    const hlx = w * pL.x, hly = h * pL.y;
    const hrx = w * pR.x, hry = h * pR.y;

    const elbY = shY + H * 1.85;
    const eL = { x: shLx - H * 0.22 + (hlx - (shLx - H * 0.15)) * 0.18, y: elbY + (hly - elbY) * 0.14 };
    const eR = { x: shRx + H * 0.22 + (hrx - (shRx + H * 0.15)) * 0.18, y: elbY + (hry - elbY) * 0.14 };

    ctx.save();
    const gx = gazeTarget ? w * gazeTarget.x : cx;
    const gy = gazeTarget ? Math.min(h * gazeTarget.y, h * 0.25) : h * APEX_Y;
    const gazeGrad = ctx.createLinearGradient(cx, headCy, gx, gy);
    gazeGrad.addColorStop(0, "rgba(253,224,71,0.18)");
    gazeGrad.addColorStop(1, "rgba(253,224,71,0.02)");
    ctx.fillStyle = gazeGrad;
    ctx.beginPath();
    ctx.moveTo(cx, headCy - H * 0.12);
    ctx.lineTo(gx - 42, gy);
    ctx.lineTo(gx + 42, gy);
    ctx.closePath();
    ctx.fill();

    const torsoGrad = ctx.createLinearGradient(cx, shY, cx, hipY);
    torsoGrad.addColorStop(0, "rgba(51,65,85,0.88)");
    torsoGrad.addColorStop(1, "rgba(30,41,59,0.72)");
    ctx.beginPath();
    ctx.moveTo(cx - H * 0.22, neckTop);
    ctx.quadraticCurveTo(cx - H * 0.42, shY - H * 0.08, shLx, shY + H * 0.08);
    ctx.quadraticCurveTo(shLx + H * 0.06, shY + H * 1.15, cx - H * 0.72, waistY);
    ctx.quadraticCurveTo(cx - H * 0.86, waistY + H * 0.45, cx - H * 0.82, hipY);
    ctx.lineTo(cx + H * 0.82, hipY);
    ctx.quadraticCurveTo(cx + H * 0.86, waistY + H * 0.45, cx + H * 0.72, waistY);
    ctx.quadraticCurveTo(shRx - H * 0.06, shY + H * 1.15, shRx, shY + H * 0.08);
    ctx.quadraticCurveTo(cx + H * 0.42, shY - H * 0.08, cx + H * 0.22, neckTop);
    ctx.closePath();
    ctx.fillStyle = torsoGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(148,163,184,0.45)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = "rgba(45,212,191,0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, neckTop + 4); ctx.lineTo(cx, hipY - 4);
    ctx.moveTo(shLx + 4, shY + 4); ctx.lineTo(shRx - 4, shY + 4);
    ctx.stroke();

    drawLimbSegment(shLx, shY + 4, eL.x, eL.y, 7.5, 5.8, "rgba(20,184,166,0.38)", "rgba(45,212,191,0.75)");
    drawLimbSegment(shRx, shY + 4, eR.x, eR.y, 7.5, 5.8, "rgba(99,102,241,0.38)", "rgba(129,140,248,0.75)");
    drawLimbSegment(eL.x, eL.y, hlx, hly, 5.6, 4.2, "rgba(20,184,166,0.62)", "rgba(94,234,212,0.92)");
    drawLimbSegment(eR.x, eR.y, hrx, hry, 5.6, 4.2, "rgba(99,102,241,0.62)", "rgba(165,180,252,0.92)");

    for (const [jx, jy, c] of [
      [shLx, shY + 4, "#2dd4bf"], [eL.x, eL.y, "#2dd4bf"],
      [shRx, shY + 4, "#818cf8"], [eR.x, eR.y, "#818cf8"],
    ]) {
      ctx.beginPath();
      ctx.arc(jx, jy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = "#0f172a";
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.ellipse(cx, headCy, H * 0.40, H * 0.50, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#1e293b";
    ctx.fill();
    ctx.strokeStyle = "rgba(203,213,225,0.72)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const eyeShift = clamp((gx - cx) * 0.04, -3.5, 3.5);
    ctx.beginPath();
    ctx.arc(cx - 5.5 + eyeShift, headCy - 3.5, 2.2, 0, Math.PI * 2);
    ctx.arc(cx + 5.5 + eyeShift, headCy - 3.5, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "#fde047";
    ctx.fill();

    for (const [hx, hy, lbl, col] of [[hlx, hly, "L", "#14b8a6"], [hrx, hry, "R", "#6366f1"]]) {
      ctx.beginPath();
      ctx.arc(hx, hy, 10.5, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 9.5px sans-serif";
      ctx.fillText(lbl, hx - 3, hy + 3.2);
    }
    ctx.restore();
  }

  if ($("btnApplySiteswap")) {
    $("btnApplySiteswap").addEventListener("click", () => {
      const ok = initSiteswap($("siteswapInput")?.value);
      if (ok) {
        toast(`Стикмен показывает трюк ${ssAnim.pattern} (${ssAnim.nBalls} мяч.)`);
        if (!train.running && typeof startTraining === "function") startTraining();
      }
    });
  }
  $$(".ss-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const ok = initSiteswap(chip.dataset.ss);
      if (ok && !train.running && typeof startTraining === "function") startTraining();
    });
  });

  function drawTrail(points, color, w, h) {
    if (!points || points.length < 2) return;
    for (let i = 1; i < points.length; i++) {
      const a = i / points.length;
      ctx.beginPath();
      ctx.moveTo(w * points[i - 1].x, h * points[i - 1].y);
      ctx.lineTo(w * points[i].x, h * points[i].y);
      ctx.strokeStyle = color;
      ctx.globalAlpha = a * 0.45;
      ctx.lineWidth = 1.5 + a * 5;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
  }

  function drawBallOrb(bx, by, r, color, isApex, predicted) {
    ctx.save();
    ctx.globalAlpha = predicted ? 0.55 : 0.96;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx - r * 0.3, by - r * 0.3, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.strokeStyle = isApex ? "#fde047" : "rgba(255,255,255,0.8)";
    ctx.lineWidth = isApex ? 3 : 1.5;
    if (predicted) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  }

  function drawMagnetTarget(w, h) {
    const cap = getCaptureState ? getCaptureState() : {};
    const cz = (cap && typeof cap.captureZoneState === "object" && cap.captureZoneState) ? cap.captureZoneState : {};
    const cx = w * (typeof cz.x === "number" ? cz.x : 0.5);
    const cy = h * (typeof cz.y === "number" ? cz.y : 0.5);
    const rNorm = typeof cz.r_norm === "number" ? cz.r_norm : 0.075;
    const rad = Math.max(34, Math.round(Math.min(w, h) * rNorm));
    const progress = Math.max(0, Math.min(1, Number(cz.progress || 0)));
    const isLocked = cz.state === "locked";
    const isHolding = cz.state === "holding" || progress > 0.02;
    const ringColor = isLocked ? "#22c55e" : (isHolding ? "#2dd4bf" : "#fbbf24");
    const prevHex = /^#[0-9a-fA-F]{6}$/.test(String(cz.preview_hex || "")) ? cz.preview_hex : null;
    const now = performance.now();

    ctx.save();
    if (!isLocked) {
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.arc(cx, cy, rad + 10, 0, Math.PI * 2, true);
      ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
      ctx.fill("evenodd");
    }

    ctx.beginPath();
    ctx.arc(cx, cy, rad + 2, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.88)";
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    if (!isLocked) {
      ctx.setLineDash([9, 6]);
      ctx.lineDashOffset = -(now * 0.03);
    }
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = isLocked ? 4.5 : 3.2;
    ctx.shadowColor = ringColor;
    ctx.shadowBlur = isLocked ? 16 : 9;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    if (progress > 0.005) {
      const startAng = -Math.PI / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rad + 4, startAng, startAng + Math.PI * 2 * progress);
      ctx.strokeStyle = isLocked ? "#4ade80" : "#14b8a6";
      ctx.lineWidth = 6.5;
      ctx.lineCap = "round";
      ctx.shadowColor = "#2dd4bf";
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineCap = "butt";
    }

    if (!isLocked) {
      const gap = Math.max(9, Math.round(rad * 0.34));
      const arm = rad + 16;
      ctx.strokeStyle = isHolding ? "rgba(45, 212, 191, 0.9)" : "rgba(253, 224, 71, 0.92)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy); ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + arm);
      ctx.stroke();
    }

    if (prevHex) {
      ctx.beginPath();
      ctx.arc(cx + rad * 0.78, cy - rad * 0.78, 8, 0, Math.PI * 2);
      ctx.fillStyle = prevHex;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const pct = Math.round(progress * 100);
    const label = isLocked
      ? "✓ МЯЧ ЗАХВАЧЕН!"
      : (cz.hint || (isHolding ? `Держите ровно… ${pct}%` : "Поднесите мяч в круг и держите 1.2 сек"));
    ctx.font = "800 14px system-ui, -apple-system, sans-serif";
    const tw = ctx.measureText(label).width;
    const px = cx - tw / 2 - 14;
    const py = cy + rad + 18;
    ctx.fillStyle = isLocked ? "rgba(6, 78, 59, 0.94)" : "rgba(15, 23, 42, 0.92)";
    ctx.fillRect(px, py, tw + 28, 30);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(px, py, tw + 28, 30);
    ctx.fillStyle = isLocked ? "#bbf7d0" : (isHolding ? "#99f6e4" : "#fde047");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, py + 15);
    ctx.restore();
  }

  function drawStage() {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.32, 30, w * 0.5, h * 0.5, w * 0.65);
    bg.addColorStop(0, "#17253d");
    bg.addColorStop(1, "#0b1220");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const remoteCam = getRemoteCam ? getRemoteCam() : null;
    const mjpeg = $("cvMjpegImg");
    if (train.mode === "cam" && mjpeg && mjpeg.src && mjpeg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = 0.94;
      ctx.drawImage(mjpeg, 0, 0, w, h);
      ctx.restore();
    } else if (train.mode === "cam" && train.stream) {
      const v = $("webcamVideo");
      if (v && v.readyState >= 2) {
        ctx.save();
        if (!remoteCam || remoteCam.facingMode !== "environment") {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.globalAlpha = 0.92;
        ctx.drawImage(v, 0, 0, w, h);
        ctx.restore();
      }
    } else {
      ctx.strokeStyle = "rgba(148,163,184,0.08)";
      ctx.lineWidth = 1;
      for (let x = 80; x < w; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 60; y < h; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    }

    ctx.save();
    ctx.strokeStyle = "rgba(45,212,191,0.22)";
    ctx.setLineDash([5, 7]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const gx = 0.38 + (0.62 - 0.38) * t;
      const gy = 0.77 - 4 * (0.77 - APEX_Y) * t * (1 - t);
      i ? ctx.lineTo(w * gx, h * gy) : ctx.moveTo(w * gx, h * gy);
    }
    ctx.stroke();
    ctx.restore();

    const metro = getMetro ? getMetro() : null;
    const vPulseAge = metro && metro.visualOn ? (performance.now() - metro.lastPulseAt) : 9999;
    const vAlpha = vPulseAge < 240 ? (1 - vPulseAge / 240) : 0;
    ctx.fillStyle = vAlpha > 0 ? `rgba(45,212,191,${(0.11 + 0.24 * vAlpha).toFixed(3)})` : "rgba(56,189,248,0.11)";
    ctx.fillRect(w * 0.15, h * (APEX_Y - 0.06), w * 0.70, h * 0.12);
    ctx.strokeStyle = vAlpha > 0 ? `rgba(45,212,191,${(0.55 + 0.45 * vAlpha).toFixed(3)})` : "rgba(56,189,248,0.5)";
    ctx.lineWidth = vAlpha > 0 ? 2.5 : 1.5;
    ctx.setLineDash(vAlpha > 0 ? [] : [6, 6]);
    ctx.strokeRect(w * 0.15, h * (APEX_Y - 0.06), w * 0.70, h * 0.12);
    ctx.setLineDash([]);
    ctx.lineWidth = 1.5;
    if (vAlpha > 0) {
      ctx.strokeStyle = `rgba(45,212,191,${(0.65 * vAlpha).toFixed(3)})`;
      ctx.lineWidth = 5;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.lineWidth = 1.5;
    }
    ctx.fillStyle = "rgba(186,230,253,0.95)";
    ctx.font = "600 12px sans-serif";
    ctx.fillText("✦ Зона АПЕКСА — мягкий панорамный взгляд сюда", w * 0.15 + 10, h * (APEX_Y - 0.06) - 7);

    const colors = ["#f43f5e", "#38bdf8", "#10b981", "#f59e0b", "#a855f7"];
    const cap = getCaptureState ? getCaptureState() : {};
    const magnetOn = Boolean(cap.magnetArmed || (cap.captureZoneState && cap.captureZoneState.state === "locked"));

    if (isCvFresh()) {
      updatePipelineStrip();
      const now = performance.now();
      cvLive.apexFlashes = cvLive.apexFlashes.filter((f) => now - f.createdAt < 700);
      for (const f of cvLive.apexFlashes) {
        const p = (now - f.createdAt) / 700;
        ctx.beginPath();
        ctx.arc(w * f.x, h * f.y, 12 + p * 28, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 191, 36, ${(1 - p).toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.lineWidth = 1.5;

      const drawHand = (pt, label, color) => {
        if (!pt) return;
        if (pt.elbow_x != null && pt.elbow_y != null) {
          const ang = pt.elbow_angle_deg;
          const ok90 = ang != null && ang >= 75 && ang <= 105;
          ctx.save();
          ctx.strokeStyle = ok90 ? "rgba(52,211,153,0.9)" : "rgba(251,191,36,0.9)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          if (pt.shoulder_x != null && pt.shoulder_y != null) {
            ctx.moveTo(w * pt.shoulder_x, h * pt.shoulder_y);
            ctx.lineTo(w * pt.elbow_x, h * pt.elbow_y);
          } else {
            ctx.moveTo(w * pt.elbow_x, h * pt.elbow_y);
          }
          ctx.lineTo(w * pt.x, h * pt.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(w * pt.elbow_x, h * pt.elbow_y, 7, 0, Math.PI * 2);
          ctx.fillStyle = ok90 ? "#10b981" : "#f59e0b";
          ctx.fill();
          if (ang != null) {
            ctx.fillStyle = ok90 ? "#6ee7b7" : "#fde68a";
            ctx.font = "bold 11px sans-serif";
            ctx.fillText(`${Math.round(ang)}°`, w * pt.elbow_x + 9, h * pt.elbow_y + 4);
          }
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(w * pt.x, h * pt.y, 15, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 11px sans-serif";
        ctx.fillText(label, w * pt.x - 4, h * pt.y + 4);
      };
      if (cvLive.hands) {
        drawHand(cvLive.hands.left, "L", "rgba(13,148,136,0.85)");
        drawHand(cvLive.hands.right, "R", "rgba(79,70,229,0.85)");
      }

      const analysis = cvLive.juggling;
      for (const f of analysis?.forecasts || []) {
        if (!Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
        ctx.save();
        ctx.strokeStyle = f.risk === "high" ? "#fb7185" : f.risk === "low" ? "#2dd4bf" : "#fbbf24";
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        (f.path || []).forEach((p, i) => i ? ctx.lineTo(p.x*w, p.y*h) : ctx.moveTo(p.x*w, p.y*h));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo((f.x-f.uncertainty_x)*w, f.y*h);
        ctx.lineTo((f.x+f.uncertainty_x)*w, f.y*h);
        ctx.stroke();
        ctx.font = "bold 12px sans-serif";
        ctx.fillText(`${f.risk === "high" ? "Риск промаха" : "Прогноз"} ${f.eta_s.toFixed(2)} с`,
          Math.max(8, Math.min(w-155, f.x*w)), Math.max(16, Math.min(h-60, f.y*h-12)));
        ctx.restore();
      }
      if (analysis) {
        const g = analysis.geometry || {};
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "12px sans-serif";
        const quality = g.repeatability_pct == null ? "Геометрия: накопление дуг" :
          `Геометрия дуг: ${g.geometry_index}/100 • Повтор: ${g.repeatability_pct}% • Симметрия: ${g.symmetry_pct}% (2D)`;
        ctx.fillText(quality, 20, h-44);
        if (analysis.tracking_status !== "observed") {
          ctx.fillStyle = "#fbbf24";
          ctx.fillText(analysis.tracking_status === "no_observations" ?
            "Мячи сейчас не подтверждены — показана память" : "Часть мячей потеряна из наблюдения", 20, h-64);
        }
      }
      for (const b of cvLive.balls) {
        const col = colors[(b.id - 1) % colors.length];
        drawTrail(cvLive.trails[b.id], col, w, h);
        const bx = w * b.x, by = h * b.y;
        drawBallOrb(bx, by, b.is_apex ? 14 : 11, col, b.is_apex, b.predicted);
        if (b.is_apex) {
          ctx.fillStyle = "#fde047";
          ctx.font = "bold 11px sans-serif";
          ctx.fillText("APEX", bx - 14, by - 18);
        }
      }

      const fpsText = cvLive.fps != null ? `${Math.round(cvLive.fps)} FPS` : "— FPS";
      const handsText = cvLive.hands && cvLive.hands.visible ? "Руки: ✓" : "Руки: нет в кадре";
      const badge = `LIVE CV • ${fpsText} • Мячей: ${analysis ? `${analysis.visible_count} видно / ≈${analysis.remembered_count} в памяти` : cvLive.balls.length} • ${handsText}`;
      ctx.fillStyle = "rgba(15,23,42,0.82)";
      ctx.fillRect(12, h - 34, 320, 24);
      ctx.fillStyle = "#2dd4bf";
      ctx.font = "bold 12px sans-serif";
      ctx.fillText(badge, 20, h - 18);
      if (magnetOn && train.mode === "cam") drawMagnetTarget(w, h);
      return;
    }

    if (train.mode === "cam" || train.mode === "cv") {
      ctx.fillStyle = "rgba(15,23,42,0.78)";
      ctx.fillRect(12, h - 34, 355, 24);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "12px sans-serif";
      ctx.fillText(
        train.mode === "cv"
          ? "Ожидание потока от Python CV-модуля (/ws/telemetry)…"
          : "Камера активна. Запустите CV-поток для живого оверлея.",
        20, h - 18
      );
      if (magnetOn && train.mode === "cam") drawMagnetTarget(w, h);
      return;
    }

    updatePipelineStrip();
    if (typeof window !== "undefined" && window.Neuroku3D) {
      if (typeof syncStageLayout === "function") syncStageLayout();
      window.Neuroku3D.renderCurrent();
      return;
    }
    const ballPts = ssAnim.balls.map((b) => ({ b, p: siteswapBallPos(b, ssAnim.beat) }));
    let highest = null;
    for (const item of ballPts) {
      if (!item.p.inHand && (!highest || item.p.y < highest.y)) highest = item.p;
    }
    drawStickman(w, h, ssAnim.beat, highest);

    ballPts.forEach(({ b, p }, i) => {
      const tr = simTrails.get(i) || [];
      tr.push({ x: p.x, y: p.y });
      if (tr.length > 20) tr.shift();
      simTrails.set(i, tr);
      if (!p.inHand) drawTrail(tr, b.color, w, h);
      drawBallOrb(w * p.x, h * p.y, p.isApex ? 13.5 : 11, b.color, p.isApex, false);
      if (p.isApex) {
        ctx.beginPath();
        ctx.arc(w * p.x, h * p.y, 21, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(253,224,71,0.6)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.lineWidth = 1.5;
      }
    });

    const bpmNow = $("bpmRange") ? $("bpmRange").value : "110";
    ctx.fillStyle = "rgba(15,23,42,0.82)";
    ctx.fillRect(12, h - 32, 290, 22);
    ctx.fillStyle = "#5eead4";
    ctx.font = "bold 11.5px sans-serif";
    ctx.fillText(`Сайтсвоп: ${ssAnim.pattern} • Мячей: ${ssAnim.nBalls} • ${bpmNow} BPM`, 20, h - 17);
  }

  return {
    ssAnim, validateSiteswap, initSiteswap, handPosAtBeat, solveArmIK,
    stepSiteswapBalls, siteswapBallPos, updatePipelineStrip, drawStage,
  };
}
