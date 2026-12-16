// -*- coding: utf-8 -*-
// Физическая Матрица с Нео (Neo Physics Matrix, T-77 Волна 1)
// Изоморфное 3D-физическое ядро (dt = 1/240 с) + реактивный планировщик перехвата NeoInterceptPlanner.
// Без зависимостей от DOM и Three.js — 100% покрывается автотестами Node (node --test).

import {
  BALL_RADIUS,
  BALL_PALM_OFFSET,
  BALL_PALETTE,
  BODY,
  v3,
  vAdd,
  vSub,
  vScale,
  vDot,
  vCross,
  vLen,
  vDist,
  vNorm,
  vLerp,
  clamp,
  smoothstep,
  solveArmIK3D,
  computeHandBasis,
  ballCenterFromPalm,
  wristFromPalm,
} from "./juggle_physics.js";

export const NEO_DT = 1 / 240; // Фиксированный физический подшаг 240 Гц
export const GRAVITY_Y = -9.81;
export const BALL_MASS = 0.120; // 120 г
export const AIR_RHO = 1.225;
export const DRAG_CD = 0.47; // Сфера
export const BALL_AREA = Math.PI * BALL_RADIUS * BALL_RADIUS;
export const DRAG_COEFF = (0.5 * AIR_RHO * DRAG_CD * BALL_AREA) / BALL_MASS; // ~0.008716 1/м
export const MAGNUS_COEFF = 0.0032; // Коэффициент подъёмной силы Магнуса (omega x v)

export const HAND_V_MAX = 4.8; // Биомеханический потолок скорости кисти (м/с)
export const HAND_A_MAX = 38.0; // Биомеханический потолок ускорения кисти (м/с^2)
export const HEAD_SAFE_RADIUS = 0.165; // Сфера рефлекса Matrix Dodge вокруг головы (м)
export const HEAD_HIT_RADIUS = 0.102; // Физический радиус головы для честного рикошета (м)
export const CATCH_RADIUS = 0.060; // Допуск попадания центра мяча в чашу ладони (м)
export const RIM_EXTRA_RADIUS = 0.036; // Кольцо срыва с кончиков пальцев / края ладони (rim hit)
export const CATCH_MAX_CONE_DEG = 55.0; // Максимальный угол входа мяча относительно нормали ладони

export const SKILL_PROFILES = {
  novice: { label: "Новичок", tauVis: 0.190, obsNoiseM: 0.026, vCap: 3.4, aCap: 24.0 },
  master: { label: "Мастер", tauVis: 0.110, obsNoiseM: 0.008, vCap: 4.4, aCap: 34.0 },
  neo:    { label: "Нео (Избранный)", tauVis: 0.015, obsNoiseM: 0.000, vCap: 5.8, aCap: 52.0 },
};

// 3D «Рамка ровности» вокруг центральной оси тела жонглёра X = 0 (в стоячих метрах корпуса)
export const CONTROL_FRAME = Object.freeze({
  halfWidth: 0.37,
  yMin: 0.86,
  yMax: 1.96,
  zMin: 0.18,
  zMax: 0.50,
});
export const CLOUD_COOLING_WINDOW_SEC = 5.5;
export const CLOUD_COOLING_CAP = 1600;
export const CLOUD_FULL_CAP = 1800;

export function isPointInControlFrame(relX, relY, relZ, frame = CONTROL_FRAME) {
  return (
    Math.abs(relX) <= frame.halfWidth &&
    relY >= frame.yMin &&
    relY <= frame.yMax &&
    relZ >= frame.zMin &&
    relZ <= frame.zMax
  );
}

// Детерминированный генератор псевдослучайных чисел (для воспроизводимости тестов и шума новичка)
export function createRng(seed = 42) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function clampVecLen(v, maxLen) {
  const l = vLen(v);
  return l > maxLen && l > 1e-8 ? vScale(v, maxLen / l) : { x: v.x, y: v.y, z: v.z };
}

// Аэродинамическое ускорение мяча: гравитация + квадратичное сопротивление воздуха + эффект Магнуса
export function computeBallAccel(vel, omega) {
  const speed = vLen(vel);
  const drag = speed > 1e-6 ? -DRAG_COEFF * speed : 0;
  const mag = omega ? vCross(omega, vel) : v3(0, 0, 0);
  return {
    x: drag * vel.x + MAGNUS_COEFF * mag.x,
    y: GRAVITY_Y + drag * vel.y + MAGNUS_COEFF * mag.y,
    z: drag * vel.z + MAGNUS_COEFF * mag.z,
  };
}

// Один шаг интегрирования мяча (Velocity-Verlet, dt = 1/240 с)
export function integrateBallStep(pos, vel, omega, dt = NEO_DT) {
  const a0 = computeBallAccel(vel, omega);
  const nextPos = {
    x: pos.x + vel.x * dt + 0.5 * a0.x * dt * dt,
    y: pos.y + vel.y * dt + 0.5 * a0.y * dt * dt,
    z: pos.z + vel.z * dt + 0.5 * a0.z * dt * dt,
  };
  const vPred = {
    x: vel.x + a0.x * dt,
    y: vel.y + a0.y * dt,
    z: vel.z + a0.z * dt,
  };
  const a1 = computeBallAccel(vPred, omega);
  const nextVel = {
    x: vel.x + 0.5 * (a0.x + a1.x) * dt,
    y: vel.y + 0.5 * (a0.y + a1.y) * dt,
    z: vel.z + 0.5 * (a0.z + a1.z) * dt,
  };
  return { pos: nextPos, vel: nextVel };
}

// Прогноз траектории мяча вперёд на horizonSec с шагом sampleDt
export function rolloutBallTrajectory(pos, vel, omega, horizonSec = 1.8, sampleDt = 0.02) {
  const samples = [];
  let p = { ...pos };
  let v = { ...vel };
  const w = omega ? { ...omega } : v3(0, 0, 0);
  const substeps = Math.max(1, Math.round(sampleDt / NEO_DT));
  const subDt = sampleDt / substeps;
  const steps = Math.max(1, Math.floor(horizonSec / sampleDt));
  samples.push({ t: 0, pos: { ...p }, vel: { ...v } });
  for (let i = 1; i <= steps; i++) {
    for (let k = 0; k < substeps; k++) {
      const nxt = integrateBallStep(p, v, w, subDt);
      p = nxt.pos;
      v = nxt.vel;
    }
    samples.push({ t: i * sampleDt, pos: { ...p }, vel: { ...v } });
    if (p.y <= BALL_RADIUS) break;
  }
  return samples;
}

// ==================== Полином 5-й степени Minimum-Jerk (Flash & Hogan, 1985) ====================
// Базовая скалярная функция s(u) = 10u^3 - 15u^4 + 6u^5
export function minimumJerkScalar(u) {
  const t = clamp(u, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    s: 10 * t3 - 15 * t3 * t + 6 * t3 * t2,
    ds: 30 * t2 - 60 * t3 + 30 * t3 * t,
    dds: 60 * t - 180 * t2 + 120 * t3,
  };
}

// Полный C2-непрерывный 3D-сплайн Minimum-Jerk из состояния (p0, v0, a0) в (p1, v1, a1) за время T
export function evalMinimumJerk3D(seg, elapsedSec, vCap = HAND_V_MAX, aCap = HAND_A_MAX) {
  const T = Math.max(0.035, seg.T);
  const u = clamp(elapsedSec / T, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  const u4 = u2 * u2;
  const u5 = u3 * u2;

  const evalAxis = (p0, v0, a0, p1, v1, a1) => {
    const V0 = v0 * T;
    const A0 = a0 * T * T;
    const V1 = v1 * T;
    const A1 = a1 * T * T;
    const dp = p1 - p0;
    const c0 = p0;
    const c1 = V0;
    const c2 = 0.5 * A0;
    const c3 = 10 * dp - 6 * V0 - 1.5 * A0 - 4 * V1 + 0.5 * A1;
    const c4 = -15 * dp + 8 * V0 + 1.5 * A0 + 7 * V1 - A1;
    const c5 = 6 * dp - 3 * V0 - 0.5 * A0 - 3 * V1 + 0.5 * A1;
    const pos = c0 + c1 * u + c2 * u2 + c3 * u3 + c4 * u4 + c5 * u5;
    const vel = (c1 + 2 * c2 * u + 3 * c3 * u2 + 4 * c4 * u3 + 5 * c5 * u4) / T;
    const acc = (2 * c2 + 6 * c3 * u + 12 * c4 * u2 + 20 * c5 * u3) / (T * T);
    return { pos, vel, acc };
  };

  const rx = evalAxis(seg.p0.x, seg.v0.x, seg.a0.x, seg.p1.x, seg.v1.x, seg.a1.x);
  const ry = evalAxis(seg.p0.y, seg.v0.y, seg.a0.y, seg.p1.y, seg.v1.y, seg.a1.y);
  const rz = evalAxis(seg.p0.z, seg.v0.z, seg.a0.z, seg.p1.z, seg.v1.z, seg.a1.z);

  return {
    pos: { x: rx.pos, y: ry.pos, z: rz.pos },
    vel: clampVecLen({ x: rx.vel, y: ry.vel, z: rz.vel }, vCap),
    acc: clampVecLen({ x: rx.acc, y: ry.acc, z: rz.acc }, aCap),
    done: elapsedSec >= T,
  };
}

// Минимально допустимое время перехода по биомеханическим потолкам скорости и ускорения (пик s'=1.875, s''=5.7735)
export function minJerkDurationForBounds(p0, p1, vCap = HAND_V_MAX, aCap = HAND_A_MAX) {
  const dist = vDist(p0, p1);
  const tVel = (1.875 * dist) / Math.max(0.5, vCap);
  const tAcc = Math.sqrt((5.7735 * dist) / Math.max(1.0, aCap));
  return Math.max(0.055, tVel, tAcc);
}

// ==================== Честные столкновения (мяч-мяч, капсулы тела, пол) ====================
export function closestPointOnSegment(p, a, b) {
  const ab = vSub(b, a);
  const ab2 = vDot(ab, ab);
  if (ab2 < 1e-8) return { ...a };
  const t = clamp(vDot(vSub(p, a), ab) / ab2, 0, 1);
  return { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
}

export function collideSphereCapsule(ball, segA, segB, capsuleRadius, restitution = 0.28, segVel = null) {
  const cp = closestPointOnSegment(ball.pos, segA, segB);
  const delta = vSub(ball.pos, cp);
  const dist = vLen(delta);
  const minDist = BALL_RADIUS + capsuleRadius;
  if (dist >= minDist) return false;

  const n = dist > 1e-6 ? vScale(delta, 1 / dist) : v3(0, 0, 1);
  const pen = minDist - dist;
  ball.pos = vAdd(ball.pos, vScale(n, pen + 1e-4));

  const vSurf = segVel || v3(0, 0, 0);
  const relV = vSub(ball.vel, vSurf);
  const vn = vDot(relV, n);
  if (vn < 0) {
    const vt = vSub(relV, vScale(n, vn));
    const nextRel = vAdd(vScale(vt, 0.86), vScale(n, -restitution * vn));
    ball.vel = vAdd(vSurf, nextRel);
    // Касательный момент закручивает мяч при чирканье о капсулу/край ладони
    const tangSpin = vCross(n, vt);
    ball.omega = vAdd(ball.omega, vScale(tangSpin, 2.4));
    return true;
  }
  return false;
}

export function collideBallPair(b1, b2, restitution = 0.22) {
  const delta = vSub(b2.pos, b1.pos);
  const dist = vLen(delta);
  const minDist = BALL_RADIUS * 2;
  if (dist >= minDist) return false;

  const n = dist > 1e-6 ? vScale(delta, 1 / dist) : v3(1, 0, 0);
  const overlap = 0.5 * (minDist - dist + 1e-4);
  b1.pos = vSub(b1.pos, vScale(n, overlap));
  b2.pos = vAdd(b2.pos, vScale(n, overlap));

  const relV = vSub(b2.vel, b1.vel);
  const vn = vDot(relV, n);
  if (vn >= 0) return false;

  const j = -(1 + restitution) * vn * 0.5;
  const impulse = vScale(n, j);
  b1.vel = vSub(b1.vel, impulse);
  b2.vel = vAdd(b2.vel, impulse);
  return true;
}

// Рабочая 3D-зона перехвата конкретной руки Нео (с учётом наклона/подачи плеча до 0.70 м)
export function isPointReachableByHand(pt, shoulderPos, handSide, sitting = false) {
  const sideSign = handSide === 0 ? -1 : 1;
  const distShoulder = vDist(pt, shoulderPos);
  if (distShoulder > 0.695 || distShoulder < 0.14) return false;
  // Запрет ловить за спиной и слишком глубоко на чужой половине (кроме умеренного скрещивания <= 18 см)
  if (pt.z < 0.06 || pt.z > 0.78) return false;
  const minY = sitting ? 0.42 : 0.58;
  if (pt.y < minY || pt.y > shoulderPos.y + 0.44) return false;
  if (sideSign < 0 && pt.x > 0.18) return false; // Правая рука (-X) не лезет далеко влево (+X)
  if (sideSign > 0 && pt.x < -0.18) return false; // Левая рука (+X) не лезет далеко вправо (-X)
  return true;
}

// Спокойная физиологичная супинация кисти жонглёра (ладонь чашей вверх-вперёд без выкручивания запястья)
export function computeAdaptivePalmBasis(sideSign, incomingVel = null) {
  let wristPitch = 0.06;
  let roll = 0.04;
  if (incomingVel && Number.isFinite(incomingVel.x) && Number.isFinite(incomingVel.y) && Number.isFinite(incomingVel.z)) {
    const spd = vLen(incomingVel);
    if (spd >= 0.25) {
      // Мягкий наклон навстречу фронтальному пасу (-Z) без переворота ладони вниз (basisY.y >= 0.78 всегда)
      const frontal = incomingVel.z < -0.45 ? clamp((-incomingVel.z - 0.45) * 0.28, 0, 0.66) : 0;
      wristPitch = clamp(0.06 - frontal, -0.64, 0.18);
      roll = clamp(0.04 - sideSign * incomingVel.x * 0.035, -0.10, 0.14);
    }
  }
  return computeHandBasis(sideSign, { wristPitch, roll });
}

// Адаптивный фильтр One-Euro (Casiez et al., CHI 2012): подавляет тремор в покое (minCutoff) и убирает лаг на рывках (beta)
export class OneEuroFilter1D {
  constructor(minCutoff = 1.85, beta = 4.2, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
  _alpha(cutoff, dt) {
    const tau = 1.0 / (2.0 * Math.PI * Math.max(0.05, cutoff));
    return 1.0 / (1.0 + tau / Math.max(1e-4, dt));
  }
  filter(x, tSec) {
    if (!Number.isFinite(x)) return this.xPrev ?? 0;
    if (this.xPrev === null || this.tPrev === null || tSec <= this.tPrev) {
      this.xPrev = x;
      this.dxPrev = 0;
      this.tPrev = tSec;
      return x;
    }
    const dt = clamp(tSec - this.tPrev, 1 / 240, 0.25);
    const dx = (x - this.xPrev) / dt;
    const aD = this._alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this._alpha(cutoff, dt);
    const xHat = aX * x + (1 - aX) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = tSec;
    return xHat;
  }
}

export class OneEuroFilter3D {
  constructor(minCutoff = 1.85, beta = 4.2, dCutoff = 1.0) {
    this.fx = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter1D(minCutoff, beta, dCutoff);
  }
  setParams(minCutoff, beta) {
    for (const f of [this.fx, this.fy, this.fz]) { f.minCutoff = minCutoff; f.beta = beta; }
  }
  reset() { this.fx.reset(); this.fy.reset(); this.fz.reset(); }
  filter(pt, tSec) {
    return v3(this.fx.filter(pt.x, tSec), this.fy.filter(pt.y, tSec), this.fz.filter(pt.z, tSec));
  }
}

export function blendHandBasis(b0, b1, u) {
  const t = clamp(u, 0, 1);
  const up = vNorm(vLerp(b0.basisY, b1.basisY, t));
  let fwd = vLerp(b0.basisZ, b1.basisZ, t);
  fwd = vSub(fwd, vScale(up, vDot(fwd, up)));
  if (vLen(fwd) < 1e-5) fwd = v3(0, 0, 1);
  fwd = vNorm(fwd);
  const basisX = vNorm(vCross(up, fwd));
  return { basisX, basisY: up, basisZ: vNorm(vCross(basisX, up)) };
}

// ==================== Рефлекс уклонения головой Matrix Dodge ====================
export function computeMatrixDodge(balls, simTime, restHeadPos, skillProfile) {
  let threatDist = Infinity;
  let dodgeX = 0;
  let dodgeLean = 0;
  let threatBallId = null;

  const reflexDelay = skillProfile.tauVis * 0.55;
  for (const b of balls) {
    if (b.inHand || b.isPassBack || b.isDroppedOnFloor) continue;
    if (!b.selfThrown && simTime - b.spawnedAt < reflexDelay) continue;
    if (b.vel.z > -0.15 && Math.abs(b.pos.z - restHeadPos.z) > 0.28) continue;

    const samples = rolloutBallTrajectory(b.pos, b.vel, b.omega, 0.58, 0.015);
    for (const s of samples) {
      if (s.t < 0.01) continue;
      const d = vDist(s.pos, restHeadPos);
      if (d < HEAD_SAFE_RADIUS && d < threatDist) {
        threatDist = d;
        threatBallId = b.id;
        // Уклоняемся в сторону, противоположную смещению мяча от оси симметрии головы
        const dx = s.pos.x - restHeadPos.x;
        const dirSign = Math.abs(dx) > 0.012 ? -Math.sign(dx) : 1;
        const urgency = clamp(1.18 - d / HEAD_SAFE_RADIUS, 0.45, 1.0);
        dodgeX = dirSign * (0.19 + 0.06 * urgency);
        dodgeLean = -0.17 * urgency; // Отклон корпуса назад в стиле Нео
      }
    }
  }
  return { active: threatBallId !== null, dodgeX, dodgeLean, threatBallId, minDist: threatDist };
}

// ==================== Планировщик перехвата NeoInterceptPlanner ====================
export function planHandIntercepts(balls, hands, shoulders, simTime, opts = {}) {
  const {
    skillProfile = SKILL_PROFILES.neo,
    sitting = false,
    maxHandSlots = 1,
    noiseOffsets = null,
  } = opts;

  // 1. Собираем кандидатов среди летящих мячей с учётом зрительно-моторной задержки tauVis
  const candidates = [];
  for (const b of balls) {
    if (b.inHand || b.isPassBack || b.isDroppedOnFloor) continue;
    const effDelay = (b.selfThrown && b.siteswapDigit === 1)
      ? 0.0
      : (b.selfThrown ? Math.min(0.02, skillProfile.tauVis) : skillProfile.tauVis);
    if (simTime - b.spawnedAt < effDelay) continue;

    const delayed = b.getDelayedState(simTime - effDelay);
    // Экстраполируем с задержанного кадра к текущему моменту
    let percPos = delayed.pos;
    let percVel = delayed.vel;
    if (effDelay > 1e-4) {
      const extrap = rolloutBallTrajectory(percPos, percVel, b.omega, effDelay, Math.min(0.015, effDelay));
      const last = extrap[extrap.length - 1];
      percPos = last.pos;
      percVel = last.vel;
    }
    if (noiseOffsets && noiseOffsets.has(b.id) && skillProfile.obsNoiseM > 0) {
      const nz = noiseOffsets.get(b.id);
      percPos = vAdd(percPos, vScale(nz, skillProfile.obsNoiseM));
    }

    const horizon = balls.length >= 7 ? 2.85 : 2.15;
    const samples = rolloutBallTrajectory(percPos, percVel, b.omega, horizon, 0.02);
    const isOne = b.siteswapDigit === 1;
    let urgencyT = samples[samples.length - 1].t;
    for (const s of samples) {
      if (!isOne && s.vel.y > 0.25 && s.vel.z > -1.1) continue;
      if (b.selfThrown && s.pos.y > BODY.handBaseY + (sitting ? BODY.seatDeltaY : 0) + 0.14) continue;
      urgencyT = s.t;
      break;
    }
    candidates.push({ ball: b, samples, urgencyT });
  }

  // Сортируем мячи по срочности входа в зону перехвата (пас 1 и падающие первыми)
  candidates.sort((a, b) => a.urgencyT - b.urgencyT);

  const assignments = [null, null]; // по 1 ближайшей цели на каждую руку (0 = Правая, 1 = Левая)
  const usedHands = new Set();

  for (const cand of candidates) {
    if (usedHands.size >= 2) break;
    let bestChoice = null;

    for (let hIdx = 0; hIdx < 2; hIdx++) {
      if (usedHands.has(hIdx)) continue;
      const hand = hands[hIdx];
      const shoulder = shoulders[hIdx];
      const sideSign = hIdx === 0 ? -1 : 1;
      const homePos = v3(sideSign * 0.21, BODY.handBaseY + (sitting ? BODY.seatDeltaY : 0), BODY.juggleZ);

      for (const s of cand.samples) {
        if (s.t < (cand.ball.siteswapDigit === 1 ? 0.015 : 0.035)) continue;
        // Ловим либо на нисходящей ветви (vy <= 0.25), либо быстрый фронтальный бросок (vz <= -1.1), либо пас 1
        if (cand.ball.siteswapDigit !== 1 && s.vel.y > 0.25 && s.vel.z > -1.1) continue;
        // Свои мячи в каскаде/фонтане Нео ловит строго в эргономичной поясной зоне (локти ~90°, без подъёма рук к лицу)
        if (cand.ball.selfThrown && s.pos.y > BODY.handBaseY + (sitting ? BODY.seatDeltaY : 0) + 0.14) continue;

        const basis = computeAdaptivePalmBasis(sideSign, s.vel);
        const targetPalm = vSub(s.pos, vScale(basis.basisY, BALL_PALM_OFFSET));
        if (!isPointReachableByHand(targetPalm, shoulder, hIdx, sitting)) continue;

        const minDur = minJerkDurationForBounds(hand.palm, targetPalm, skillProfile.vCap, skillProfile.aCap);
        // Проактивно освобождаем руку при любом удерживаемом мяче; для 4–7 мячей и паса 1 цикл короче
        const needFreeSlot = hand.heldBalls.length >= 1;
        const hardFull = hand.heldBalls.length >= maxHandSlots;
        const isOnePass = cand.ball.siteswapDigit === 1;
        const prepTime = needFreeSlot ? (isOnePass ? 0.015 : (balls.length >= 4 ? 0.052 : 0.110)) : 0.0;
        if (s.t < minDur * (isOnePass ? 0.55 : (balls.length >= 4 ? 0.78 : 0.88)) + (hardFull ? prepTime : prepTime * 0.60)) continue;

        const distMove = vDist(hand.palm, targetPalm);
        const njCost = (distMove * distMove) / Math.pow(Math.max(0.12, s.t), 3);
        const posturePen = vDist(targetPalm, homePos) * 1.8 + Math.max(0, targetPalm.z - 0.44) * 3.2;
        const crossPen = (sideSign < 0 && targetPalm.x > -0.02) || (sideSign > 0 && targetPalm.x < 0.02) ? 1.35 : 0;
        const targetHandPen = (cand.ball.targetHand !== undefined && cand.ball.targetHand !== null && cand.ball.targetHand !== hIdx) ? 8.5 : 0;
        const busyPen = needFreeSlot ? (isOnePass ? 0.15 : 0.95) : 0.0;
        const urgencyCost = s.t * 1.15 - (isOnePass ? 1.5 : 0);
        const totalCost = 0.35 * njCost + posturePen + crossPen + targetHandPen + busyPen + urgencyCost;

        if (!bestChoice || totalCost < bestChoice.cost) {
          bestChoice = {
            handSide: hIdx,
            ballId: cand.ball.id,
            eta: s.t,
            catchBallPos: s.pos,
            catchBallVel: s.vel,
            targetPalm,
            targetBasis: basis,
            needAutoThrow: needFreeSlot,
            cost: totalCost,
            samples: cand.samples,
          };
        }
      }
    }

    if (bestChoice) {
      assignments[bestChoice.handSide] = bestChoice;
      usedHands.add(bestChoice.handSide);
    }
  }

  return assignments;
}

// ==================== Физический снаряд NeoBall ====================
class NeoBall {
  constructor(id, pos, vel, opts = {}) {
    this.id = id;
    this.color = opts.color || BALL_PALETTE[id % BALL_PALETTE.length];
    this.pos = { ...pos };
    this.vel = { ...vel };
    this.omega = opts.omega ? { ...opts.omega } : v3(0, 0, 0);
    this.spinAngle = 0;
    this.inHand = Boolean(opts.inHand);
    this.handSide = opts.handSide ?? null;
    this.selfThrown = Boolean(opts.selfThrown);
    this.isPassBack = Boolean(opts.isPassBack);
    this.targetHand = opts.targetHand ?? null;
    this.nextThrowBeat = opts.nextThrowBeat ?? null;
    this.siteswapDigit = opts.siteswapDigit ?? null;
    this.isDroppedOnFloor = false;
    this.countedDrop = false;
    this.spawnedAt = opts.spawnedAt ?? 0;
    this.lastRimHitAt = -10;
    this.prevVy = this.vel.y;
    this.isApex = false;
    this.history = [{ t: this.spawnedAt, pos: { ...this.pos }, vel: { ...this.vel } }];
  }

  recordState(t) {
    const last = this.history[this.history.length - 1];
    if (!last || t - last.t >= 0.008) {
      this.history.push({ t, pos: { ...this.pos }, vel: { ...this.vel } });
      if (this.history.length > 48) this.history.shift();
    }
  }

  getDelayedState(targetT) {
    if (this.history.length === 0) return { pos: { ...this.pos }, vel: { ...this.vel } };
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].t <= targetT) {
        return { pos: { ...this.history[i].pos }, vel: { ...this.history[i].vel } };
      }
    }
    return { pos: { ...this.history[0].pos }, vel: { ...this.history[0].vel } };
  }
}

// ==================== Двусторонняя математика сайтсвопов (Прямой & Обратный движок) ====================
const TRICK_NAMES = {
  "3": "3 · Каскад",
  "333": "3 · Каскад",
  "3r": "3r · Обратный каскад",
  "cols": "Колонны (Columns)",
  "(4,4)": "(4,4) · Колонны (синхр.)",
  "4": "4 · Фонтан",
  "44": "4 · Фонтан",
  "5": "5 · Каскад 5",
  "6": "6 · Фонтан 6",
  "7": "7 · Каскад 7",
  "9": "9 · Каскад 9",
  "441": "441 · Трюк 441",
  "531": "531 · Башня",
  "423": "423 · W-каскад",
  "51": "51 · Душ",
  "552": "552 · Спринт 552",
  "7531": "7531 · Башня-4",
  "97531": "97531 · Башня-5",
  "40": "40 · Полуфонтан",
  "330": "330 · 2 мяча в каскаде",
};

export function lookupTrickLabel(canonical, nBalls = null, style = "siteswap") {
  if (style === "reverse_cascade") return TRICK_NAMES["3r"];
  if (style === "columns") return TRICK_NAMES["cols"];
  if (style === "sync_columns") return TRICK_NAMES["(4,4)"];
  if (canonical && TRICK_NAMES[canonical]) return TRICK_NAMES[canonical];
  if (nBalls && nBalls > 15) return `${nBalls} · Гипер-каскад`;
  return canonical ? `${canonical} · Сайтсвоп (${nBalls ?? "?"} м.)` : "Ожидание бросков";
}

function canonicalizeSiteswapSeq(seq) {
  if (!seq || !seq.length) return "";
  const n = seq.length;
  let best = seq.slice();
  for (let k = 1; k < n; k++) {
    const rot = seq.slice(k).concat(seq.slice(0, k));
    for (let i = 0; i < n; i++) {
      if (rot[i] > best[i]) { best = rot; break; }
      if (rot[i] < best[i]) break;
    }
  }
  if (best.every((v) => v === best[0])) return String(best[0]);
  return best.map((v) => v.toString(16)).join("");
}

export function parseSiteswap(rawInput) {
  const raw = String(rawInput ?? "").trim();
  const low = raw.toLowerCase().replace(/\s+/g, "");
  if (!low) return { valid: false, error: "Введите цифры сайтсвопа (например 441, 531, 423)" };
  if (low === "3r" || low === "reverse" || low === "3rev" || low === "обр") {
    return { valid: true, raw, seq: [3], L: 1, nBalls: 3, style: "reverse_cascade", canonical: "3r", label: TRICK_NAMES["3r"] };
  }
  if (low === "cols" || low === "columns" || low === "колонны") {
    return { valid: true, raw, seq: [3], L: 1, nBalls: 3, style: "columns", canonical: "cols", label: TRICK_NAMES["cols"] };
  }
  if (low === "(4,4)" || low === "4,4" || low === "(4,4)x") {
    return { valid: true, raw, seq: [4, 4], L: 2, nBalls: 4, style: "sync_columns", canonical: "(4,4)", label: TRICK_NAMES["(4,4)"] };
  }
  const hyperMatch = low.match(/^hyper:(\d+)$/);
  if (hyperMatch) {
    const nH = clamp(parseInt(hyperMatch[1], 10) || 1500, 16, 1500);
    return { valid: true, raw, seq: [nH], L: 1, nBalls: nH, style: "hyper", canonical: String(nH), label: `${nH} · Гипер-каскад` };
  }
  if (!/^[0-9a-f]+$/.test(low)) {
    return { valid: false, error: "Неизвестный формат: допустимы цифры 0-9, a-f, 3r, cols, (4,4)" };
  }
  const seq = [...low].map((ch) => parseInt(ch, 16));
  const L = seq.length;
  const sum = seq.reduce((a, b) => a + b, 0);
  if ((low === "50" || low === "1500") && sum % L !== 0) {
    const nH = clamp(parseInt(low, 10), 16, 1500);
    return { valid: true, raw, seq: [nH], L: 1, nBalls: nH, style: "hyper", canonical: String(nH), label: `${nH} · Гипер-каскад` };
  }
  if (sum === 0 || sum % L !== 0) {
    return { valid: false, reason: "collision_avg", error: `Коллизия: сумма ${sum} не делится на длину ${L} (среднее не целое)` };
  }
  const lands = new Map();
  for (let i = 0; i < L; i++) {
    const land = (i + seq[i]) % L;
    if (lands.has(land)) {
      return { valid: false, reason: "collision_landing", error: `Коллизия приземления: такты ${lands.get(land) + 1} и ${i + 1} падают в такт ${land + 1}` };
    }
    lands.set(land, i);
  }
  const nBalls = sum / L;
  if (nBalls > 15) return { valid: true, raw, seq: [nBalls], L: 1, nBalls, style: "hyper", canonical: String(nBalls), label: `${nBalls} · Гипер-каскад` };
  const canonical = canonicalizeSiteswapSeq(seq);
  return { valid: true, raw, seq, L, nBalls, style: "siteswap", canonical, label: lookupTrickLabel(canonical, nBalls, "siteswap") };
}

function isSiteswapPeriodValid(period) {
  const L = period.length;
  const sum = period.reduce((a, b) => a + b, 0);
  if (L === 0 || sum === 0 || sum % L !== 0) return false;
  const seen = new Set();
  for (let i = 0; i < L; i++) {
    const land = (i + period[i]) % L;
    if (seen.has(land)) return false;
    seen.add(land);
  }
  return true;
}

function recomputeSiteswapFromCycles(cycles, inFlightThrowTimes = []) {
  if (!cycles || cycles.length < 3) return null;
  const sortedAll = cycles.slice().sort((a, b) => a.tThrow - b.tThrow);
  let cyc = sortedAll;
  if (inFlightThrowTimes && inFlightThrowTimes.length > 0) {
    const earliestInFlight = Math.min(...inFlightThrowTimes);
    const complete = sortedAll.filter((c) => c.tThrow < earliestInFlight - 0.015);
    if (complete.length >= 4 && complete.length >= Math.floor(sortedAll.length * 0.35)) {
      cyc = complete;
    }
  }
  const unitDts = [];
  let syncCount = 0;
  for (let i = 0; i < cyc.length - 1; i++) {
    const dt = cyc[i + 1].tThrow - cyc[i].tThrow;
    if (dt < 0.075) { syncCount += 1; continue; }
    if (dt > 1.5) continue;
    unitDts.push(cyc[i + 1].throwHand === cyc[i].throwHand ? dt * 0.5 : dt);
  }
  const validDts = unitDts.filter((d) => d >= 0.11 && d <= 0.65).sort((a, b) => a - b);
  const tBeat = validDts.length ? clamp(validDts[Math.floor(validDts.length * 0.30)], 0.14, 0.55) : 0.27;
  const seq = [];
  for (let i = 0; i < cyc.length; i++) {
    const c = cyc[i];
    if (i > 0 && syncCount === 0) {
      const gapBeats = (c.tThrow - cyc[i - 1].tThrow) / tBeat;
      const empty = Math.min(2, Math.max(0, Math.round(gapBeats) - 1));
      if (gapBeats >= 1.75) for (let e = 0; e < empty; e++) seq.push(0);
    }
    const nEst = c.flightS / tBeat + 0.58;
    const cand = c.sameHand
      ? clamp(Math.round(nEst / 2) * 2, 2, 8)
      : ((c.flightS <= Math.max(0.24, tBeat * 0.92) && nEst < 1.92) ? 1 : clamp(Math.round((nEst - 1) / 2) * 2 + 1, 1, 9));
    seq.push(cand);
  }
  let bestPat = null;
  let bestConf = 0;
  let bestBalls = null;
  for (const pLen of [1, 2, 3, 4, 5]) {
    const minNeed = Math.max(3, pLen * 2);
    if (seq.length < minNeed) continue;
    const tail = seq.slice(-Math.min(seq.length, Math.max(4, pLen * 2)));
    const period = tail.slice(-pLen);
    if (!isSiteswapPeriodValid(period)) continue;
    let matches = 0;
    for (let i = 0; i < tail.length; i++) if (tail[i] === period[i % pLen]) matches += 1;
    const conf = matches / tail.length;
    if (conf >= 0.68 && conf > bestConf + 0.01) {
      bestConf = conf;
      bestPat = canonicalizeSiteswapSeq(period);
      bestBalls = Math.round(period.reduce((a, b) => a + b, 0) / pLen);
    }
  }
  const recent = cyc.slice(-8);
  const vertRatio = recent.filter((c) => c.isVertical).length / recent.length;
  const sameRatio = recent.filter((c) => c.sameHand).length / recent.length;
  const outInRatio = recent.filter((c) => c.isOutsideIn).length / recent.length;
  const syncRatio = syncCount / Math.max(1, cyc.length - 1);
  let canonical = bestPat;
  let trickLabel = canonical ? lookupTrickLabel(canonical, bestBalls) : "Анализ ритма...";
  if (vertRatio >= 0.62 && sameRatio >= 0.62) {
    if (syncRatio >= 0.28) { canonical = "(4,4)"; trickLabel = TRICK_NAMES["(4,4)"]; }
    else { canonical = "cols"; trickLabel = TRICK_NAMES["cols"]; }
    bestConf = Math.max(bestConf, Math.round(vertRatio * 100) / 100);
  } else if (canonical === "3" && outInRatio >= 0.55) {
    canonical = "3r";
    trickLabel = TRICK_NAMES["3r"];
  }
  const estBalls = bestBalls ?? Math.round((seq.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, seq.length)) * 10) / 10;
  return {
    pattern: canonical,
    canonical,
    trickLabel,
    sequence: seq.slice(-10),
    tape: seq.slice(-8).join("-"),
    estimatedBalls: estBalls,
    beatMs: Math.round(tBeat * 1000),
    confidence: Math.round(clamp(bestConf, 0, 1) * 100),
  };
}

export class ReverseSiteswapTracker {
  constructor(opts = {}) {
    this.window = Math.max(12, Number(opts.window) || 28);
    this.reset();
  }

  reset() {
    this._states = new Map();
    this._cycles = [];
    this._lastT = -1;
    this._result = {
      pattern: null, canonical: null, trickLabel: "Ожидание бросков",
      sequence: [], tape: "—", estimatedBalls: null, beatMs: null, confidence: 0,
    };
  }

  update(tSec, balls, bodyCenterX = 0, shoulderY = 1.44, opts = {}) {
    if (!Number.isFinite(tSec) || !Array.isArray(balls)) return this._result;
    if (this._lastT >= 0 && tSec < this._lastT - 0.12) this.reset();
    const dt = this._lastT >= 0 ? clamp(tSec - this._lastT, 1 / 240, 0.25) : 1 / 60;
    this._lastT = tSec;
    const kinFallback = Boolean(opts.kinematicFallback);
    const seen = new Set();
    let changed = false;

    for (const b of balls) {
      if (!b || b.isPassBack || b.isDroppedOnFloor) continue;
      seen.add(b.id);
      const x = (b.pos?.x ?? 0) - bodyCenterX;
      const y = b.pos?.y ?? 0;
      let st = this._states.get(b.id);
      if (!st) {
        st = {
          phase: b.inHand ? "held" : "unknown", wasInHand: Boolean(b.inHand),
          lastHandSide: b.handSide ?? (x <= 0 ? 0 : 1), lastX: x, lastY: y,
          lastVy: b.vel?.y ?? 0, minY: y, minYTime: tSec, minYX: x,
          throwTime: tSec, throwX: x, throwY: y, throwHand: 0, throwVx: 0,
          apexY: y, riseDist: 0, lastSeenT: tSec,
        };
        this._states.set(b.id, st);
        continue;
      }
      st.lastSeenT = tSec;
      const vy = Number.isFinite(b.vel?.y) ? b.vel.y : (y - st.lastY) / dt;
      const vx = Number.isFinite(b.vel?.x) ? b.vel.x : (x - st.lastX) / dt;
      const inHandNow = Boolean(b.inHand);
      const kinThrow = kinFallback && st.phase !== "flight" && y < shoulderY + 0.05 &&
        ((st.lastVy <= 0.35 && vy > 0.72) || (Math.abs(vx) > 1.35 && vy > -0.35));

      if ((st.wasInHand && !inHandNow) || kinThrow) {
        const useMin = st.minYTime !== null && (tSec - st.minYTime) < 0.14;
        st.phase = "flight";
        st.throwTime = useMin ? st.minYTime : tSec;
        st.throwX = useMin ? st.minYX : x;
        st.throwY = useMin ? st.minY : y;
        st.throwHand = st.wasInHand ? (st.lastHandSide ?? (st.throwX <= 0 ? 0 : 1)) : (st.throwX <= 0 ? 0 : 1);
        st.throwVx = vx;
        st.apexY = y;
        st.riseDist = 0;
      } else if (st.phase === "flight") {
        if (y > st.apexY) { st.apexY = y; st.riseDist = Math.max(st.riseDist, st.apexY - st.throwY); }
        const fAge = tSec - st.throwTime;
        const kinCatch = kinFallback && fAge >= 0.11 && st.riseDist >= 0.045 && y < shoulderY - 0.04 &&
          ((st.lastVy < -0.35 && vy >= -0.22) || (y <= st.throwY + 0.08 && vy < 0 && st.lastY > y));
        if ((inHandNow && fAge >= 0.05) || kinCatch) {
          const catchHand = inHandNow ? (b.handSide ?? (x <= 0 ? 0 : 1)) : (x <= 0 ? 0 : 1);
          const crossDist = Math.abs(x - st.throwX);
          const sameHand = inHandNow ? (catchHand === st.throwHand) : (crossDist < 0.13 && Math.sign(x || 0.01) === Math.sign(st.throwX || 0.01));
          if (fAge >= 0.05 && fAge <= 2.4) {
            this._cycles.push({
              tThrow: st.throwTime, tCatch: tSec, flightS: fAge, throwHand: st.throwHand,
              catchHand, sameHand, isOutsideIn: !sameHand && Math.abs(st.throwX) > Math.abs(x) + 0.025,
              isVertical: sameHand && crossDist < 0.125, apexH: Math.max(0.02, st.apexY - st.throwY),
            });
            if (this._cycles.length > this.window) this._cycles.shift();
            changed = true;
          }
          st.phase = inHandNow ? "held" : "unknown";
          st.minY = y; st.minYTime = tSec; st.minYX = x;
        }
      }
      if (inHandNow || (st.phase !== "flight" && y <= st.minY + 0.015)) {
        st.minY = y; st.minYTime = tSec; st.minYX = x;
      }
      if (inHandNow) st.lastHandSide = b.handSide ?? (x <= 0 ? 0 : 1);
      st.wasInHand = inHandNow; st.lastX = x; st.lastY = y; st.lastVy = vy;
    }
    for (const [id, st] of this._states) if (!seen.has(id) && tSec - st.lastSeenT > 0.45) this._states.delete(id);
    if (changed && this._cycles.length >= 3) {
      const inFlightThrowTimes = [];
      for (const [id, st] of this._states) {
        if (seen.has(id) && st.phase === "flight" && tSec - st.throwTime < 2.2) {
          inFlightThrowTimes.push(st.throwTime);
        }
      }
      const rec = recomputeSiteswapFromCycles(this._cycles, inFlightThrowTimes);
      if (rec) this._result = rec;
    }
    return this._result;
  }

  snapshot() { return this._result; }
}

// ==================== Мир Физической Матрицы Нео ====================
export class NeoMatrixWorld {
  constructor(opts = {}) {
    this.sitting = Boolean(opts.sitting);
    this.skill = SKILL_PROFILES[opts.skill] ? opts.skill : "neo";
    this.ballRestitution = Number.isFinite(opts.ballRestitution) ? opts.ballRestitution : 0.22;
    this.bulletTime = Boolean(opts.bulletTime);
    this.passBackMode = Boolean(opts.passBackMode);
    this.cascadeMode = Boolean(opts.cascadeMode);
    this.targetCascadeBalls = 0;
    this.siteswapSpec = null;
    this._hyperState = null;
    this._feedQueue = null;
    this._playing = false;
    this.reverseTracker = new ReverseSiteswapTracker({ window: 28 });
    this._lastReverseUpdateT = -1;
    this.twinMode = false;
    this._baseMaxHandSlots = Number.isFinite(opts.maxHandSlots) ? opts.maxHandSlots : 2;
    this.maxHandSlots = this._baseMaxHandSlots;
    this.handConfThreshold = Number.isFinite(opts.handConfThreshold) ? clamp(Number(opts.handConfThreshold), 0.10, 0.90) : 0.38;
    this.ballConfThreshold = Number.isFinite(opts.ballConfThreshold) ? clamp(Number(opts.ballConfThreshold), 0.08, 0.85) : 0.24;
    this.handFilterMinCutoff = Number.isFinite(opts.handFilterMinCutoff) ? clamp(Number(opts.handFilterMinCutoff), 0.35, 8.0) : 2.25;
    this.handFilterBeta = Number.isFinite(opts.handFilterBeta) ? clamp(Number(opts.handFilterBeta), 0.1, 25.0) : 14.0;
    this.maxHandSpeed = Number.isFinite(opts.maxHandSpeed) ? clamp(Number(opts.maxHandSpeed), 1.5, 14.0) : 8.5;
    this.cloudMode = ["cooling", "full", "off"].includes(opts.cloudMode) ? opts.cloudMode : "cooling";
    this.showControlFrame = opts.showControlFrame !== undefined ? Boolean(opts.showControlFrame) : true;
    this.coolingWindowSec = CLOUD_COOLING_WINDOW_SEC;
    this.rng = createRng(opts.seed || 20261205);
    this._nextBallId = 0;
    this._camTracker = { leftPrev: null, rightPrev: null, lastThrowTs: -10, ballTracks: new Map() };
    this.clearCloud4D();
    this.reset({ cascadeBalls: opts.cascadeBalls || 0 });
  }

  setCloudMode(mode) {
    if (["cooling", "full", "off"].includes(mode)) this.cloudMode = mode;
    return this.cloudMode;
  }

  setShowControlFrame(show) {
    this.showControlFrame = Boolean(show);
    return this.showControlFrame;
  }

  clearCloud4D() {
    this._cloudCooling = [];
    this._cloudSessionFull = [];
    this._cloudSessionStride = 1;
    this._cloudSessionCounter = 0;
    this._lastCloudSampleT = -10;
    this._liveQuality = createQualityAccumulator();
  }

  buildFullClipCloud4D(clip, opts = {}) {
    return buildFullClipCloud4D(clip, { ballConfThreshold: this.ballConfThreshold, ...opts });
  }

  evaluateClipQuality(clip, opts = {}) {
    return evaluateClipQuality(clip, {
      handConfThreshold: this.handConfThreshold,
      ballConfThreshold: this.ballConfThreshold,
      maxHandSpeed: this.maxHandSpeed,
      ...opts,
    });
  }

  getRenderFrame() {
    return this.evaluateFrame();
  }

  get skillProfile() {
    return SKILL_PROFILES[this.skill] || SKILL_PROFILES.neo;
  }

  _homePalm(handSide) {
    const sideSign = handSide === 0 ? -1 : 1;
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    return v3(sideSign * 0.215, BODY.handBaseY + dy, BODY.juggleZ);
  }

  _makeHandState(handSide) {
    const sideSign = handSide === 0 ? -1 : 1;
    const palm = this._homePalm(handSide);
    const basis = computeHandBasis(sideSign, { wristPitch: 0.05, roll: 0.05 });
    return {
      handSide,
      sideSign,
      palm,
      vel: v3(0, 0, 0),
      acc: v3(0, 0, 0),
      basis,
      startBasis: basis,
      targetBasis: basis,
      seg: null,
      segStartT: 0,
      phase: "rest",
      phaseLabel: "ГОТОВ",
      fingerCurl: 0.22,
      heldBalls: [],
      dwellSince: 0,
      pendingRelease: null,
      complianceUntil: -1,
      assignment: null,
      jerkSqSum: 0,
      jerkSamples: 0,
      prevAcc: v3(0, 0, 0),
    };
  }

  startSiteswap(input) {
    const parsed = typeof input === "string" ? parseSiteswap(input) : input;
    if (!parsed || !parsed.valid) {
      return { ok: false, error: parsed?.error || "Невалидный сайтсвоп", parsed };
    }
    this.reset({ siteswap: parsed });
    return { ok: true, parsed };
  }

  isPlaying() {
    return Boolean(
      this._playing
      || (this._feedQueue && this._feedQueue.length > 0)
      || this._hyperState
      || (this.siteswapSpec && this._ssState)
      || (this.cascadeMode && this._activeBallCount() > 0)
    );
  }

  stopPlay() {
    this._playing = false;
    this._feedQueue = null;
    this.reset({ cascadeBalls: 0, siteswap: null });
  }

  startSequentialPlay({ balls = 3, siteswap = null } = {}) {
    const ssParsed = siteswap ? (typeof siteswap === "string" ? parseSiteswap(siteswap) : siteswap) : null;
    if (siteswap && (!ssParsed || !ssParsed.valid)) {
      return { ok: false, error: ssParsed?.error || "Невалидный сайтсвоп", parsed: ssParsed };
    }
    const validSs = ssParsed && ssParsed.valid ? ssParsed : null;
    const rawN = validSs
      ? (validSs.style === "columns" ? 3 : (validSs.style === "sync_columns" ? 4 : validSs.nBalls))
      : clamp(Math.floor(Number(balls) || 3), 1, 1500);

    this.reset({ cascadeBalls: 0, siteswap: null });
    this._playing = true;
    this.targetCascadeBalls = rawN;
    this.cascadeMode = rawN >= 2;
    this.maxHandSlots = rawN >= 7 ? Math.max(this._baseMaxHandSlots || 2, 4) : (this._baseMaxHandSlots || 2);

    if (rawN > 15) {
      this._initHyperCascade(rawN, { sequential: true });
      return { ok: true, balls: rawN, mode: "hyper", parsed: validSs };
    }

    const firstSpawn = 0.05;
    const feedFlightT = rawN >= 6 ? 0.38 : 0.44;
    if (validSs) {
      this.siteswapSpec = validSs;
      const style = validSs.style || "siteswap";
      const seq = style === "columns" ? [4, 4, 4, 0] : (style === "sync_columns" ? [4, 4] : validSs.seq.slice());
      const L = seq.length;
      const timing = this._siteswapTiming({ seq, style });
      const firstBeatTime = firstSpawn + feedFlightT + Math.max(0.085, timing.dwellDur) + timing.windupDur;
      this._ssState = { spec: validSs, seq, L, timing, nextBeatIdx: 0, nextBeatTime: firstBeatTime, colPhase: 0 };

      const queue = [];
      if (style === "sync_columns") {
        for (let k = 0; k < rawN; k++) {
          queue.push({
            spawnAt: firstSpawn + k * timing.beatDt, targetHand: k % 2,
            beatIdx: k < 2 ? 0 : 2, feedFlightT, color: BALL_PALETTE[k % BALL_PALETTE.length],
          });
        }
      } else {
        const occupiedBeat = new Map();
        for (let b = 0; b < 64 && queue.length < rawN; b++) {
          const d = seq[b % L];
          if (d === 0) continue;
          let slot = occupiedBeat.get(b);
          if (!slot) {
            const k = queue.length;
            slot = { id: k };
            queue.push({
              spawnAt: firstSpawn + b * timing.beatDt, targetHand: b % 2,
              beatIdx: b, feedFlightT, color: BALL_PALETTE[k % BALL_PALETTE.length],
            });
          }
          occupiedBeat.set(b + d, slot);
        }
      }
      this._feedQueue = queue;
      return { ok: true, balls: rawN, mode: "siteswap", parsed: validSs };
    }

    const pp = this._patternParams(rawN);
    const beatDt = (pp.flightT + pp.dwellMax + pp.windupDur) / Math.max(2, rawN);
    const queue = [];
    for (let k = 0; k < rawN; k++) {
      queue.push({
        spawnAt: firstSpawn + k * beatDt, targetHand: k % 2,
        beatIdx: null, feedFlightT, color: BALL_PALETTE[k % BALL_PALETTE.length],
      });
    }
    this._feedQueue = queue;
    return { ok: true, balls: rawN, mode: "cascade", parsed: null };
  }

  _processFeedQueue(rig) {
    if (!this._feedQueue || this._feedQueue.length === 0) return;
    while (this._feedQueue.length > 0 && this.simTime >= this._feedQueue[0].spawnAt) {
      const item = this._feedQueue.shift();
      const sideSign = item.targetHand === 0 ? -1 : 1;
      const dstPalm = vAdd(this._homePalm(item.targetHand), v3(rig.shoulderCenter.x * 0.45, 0, 0));
      const dstBasis = computeHandBasis(sideSign, { wristPitch: 0.06, roll: 0.04 });
      const pTarget = ballCenterFromPalm(dstPalm, dstBasis.basisY);
      const pStart = v3(sideSign * 0.36, BODY.handBaseY + rig.dy + 0.12, 0.90);
      const vel = this.computeBallisticLaunchVel(pStart, pTarget, item.feedFlightT);
      this.spawnThrow({
        pos: pStart, vel, omega: v3(3, sideSign * 2, 0), color: item.color,
        selfThrown: false, targetHand: item.targetHand, nextThrowBeat: item.beatIdx,
      });
    }
  }

  _siteswapTiming(spec) {
    const maxD = Math.max(3, ...(spec?.seq || [3]));
    const beatDt = maxD <= 3 ? 0.285 : (maxD === 4 ? 0.265 : (maxD === 5 ? 0.250 : (maxD === 6 ? 0.235 : 0.215)));
    const dwellFrac = maxD <= 3 ? 0.34 : (maxD === 4 ? 0.30 : (maxD === 5 ? 0.25 : (maxD === 6 ? 0.22 : 0.18)));
    return { beatDt, dwellFrac, windupDur: Math.min(0.064, beatDt * 0.22), dwellDur: dwellFrac * beatDt };
  }

  reset({ cascadeBalls = 0, siteswap = null } = {}) {
    this.simTime = 0;
    this._accumDt = 0;
    this._lastPlanTime = -1;
    this.balls = [];
    this.pulses = [];
    this.noiseOffsets = new Map();
    this.dodgeState = { active: false, dodgeX: 0, dodgeLean: 0, smoothX: 0, smoothLean: 0, threatBallId: null };
    this.hands = [this._makeHandState(0), this._makeHandState(1)];
    this.stats = {
      throws: 0, catches: 0, drops: 0, rimHits: 0, dodges: 0, autoThrows: 0, passesBack: 0,
    };
    this._activeDodgeCounted = new Set();
    this._twinFullCloudCache = null;
    this._twinClipQualityCache = null;
    this.clearCloud4D();
    this.resetCameraTracker();
    if (this.reverseTracker) this.reverseTracker.reset();
    this._lastReverseUpdateT = -1;

    const ssParsed = siteswap ? (typeof siteswap === "string" ? parseSiteswap(siteswap) : siteswap) : null;
    const validSs = ssParsed && ssParsed.valid ? ssParsed : null;
    this.siteswapSpec = (validSs && validSs.style !== "hyper") ? validSs : null;
    const n = validSs ? validSs.nBalls : clamp(Math.floor(cascadeBalls || 0), 0, 1500);
    this.targetCascadeBalls = n;
    this.twinMode = false;
    this._twinPrevHandState = [false, false];
    this.cascadeMode = n >= 2;
    this.maxHandSlots = n >= 7 ? Math.max(this._baseMaxHandSlots || 2, 4) : (this._baseMaxHandSlots || 2);
    this._hyperState = null;
    this._ssState = null;
    this._feedQueue = null;
    this._playing = n > 0 || Boolean(this.siteswapSpec);

    if (n > 15) {
      this._initHyperCascade(n);
      return;
    }
    if (this.siteswapSpec) {
      this._initSiteswapOrbit(this.siteswapSpec);
      return;
    }
    const pp = this._patternParams(n);
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const holdDur = pp.dwellMax + pp.windupDur;
    const beatDt = (pp.flightT + holdDur) / Math.max(2, n);

    // Строго равномерная стационарная 3D-орбита по теореме Шеннона для любого числа мячей (2..9)
    for (let k = 0; k < n; k++) {
      const catchHand = k % 2;
      const throwTime = 0.024 + k * beatDt;
      const catchTime = throwTime - holdDur;
      if (catchTime <= 0 && this.hands[catchHand].heldBalls.length < this.maxHandSlots) {
        const h = this.hands[catchHand];
        const bPos = ballCenterFromPalm(h.palm, h.basis.basisY);
        const ball = new NeoBall(this._nextBallId++, bPos, v3(0, 0, 0), {
          inHand: true,
          handSide: catchHand,
          selfThrown: true,
          spawnedAt: 0,
        });
        this.balls.push(ball);
        h.heldBalls.push(ball);
        h.dwellSince = catchTime + pp.windupDur;
        h.fingerCurl = 0.82;
        h.phase = "dwell";
        h.phaseLabel = "УДЕРЖАНИЕ";
      } else {
        const dstHand = catchHand;
        const srcHand = pp.isFountain ? dstHand : (1 - dstHand);
        const srcSign = srcHand === 0 ? -1 : 1;
        const dstSign = dstHand === 0 ? -1 : 1;
        const zSep = n >= 5 && !pp.isFountain ? srcSign * 0.052 : 0;
        const zFount = n >= 6 ? 0.050 : 0.030;
        const zRel = BODY.juggleZ + (pp.isFountain ? -zFount : zSep);
        const zDst = BODY.juggleZ + (pp.isFountain ? zFount : zSep);
        const xIn = pp.isFountain ? (n >= 6 ? 0.092 : 0.118) : (n >= 4 ? 0.118 : 0.145);
        const relPalm = v3(srcSign * xIn, BODY.handBaseY + dy + 0.065, zRel);
        const relBasis = computeHandBasis(srcSign, { wristPitch: 0.14, roll: -0.05 });
        const pRel = ballCenterFromPalm(relPalm, relBasis.basisY);
        const xDst = pp.isFountain ? dstSign * (n >= 6 ? 0.318 : 0.282) : dstSign * (n >= 5 ? 0.265 : 0.215);
        const pDst = v3(xDst, BODY.handBaseY + dy + 0.03, zDst);
        const v0 = this.computeBallisticLaunchVel(pRel, pDst, pp.flightT);
        const omega0 = n >= 4 ? v3(1.5, srcSign * 1.0, 0) : v3(8, srcSign * 4, 0);
        const eta = clamp(Math.max(0.06, catchTime), 0.06, pp.flightT - 0.04);
        const elapsed = Math.max(0.02, pp.flightT - eta);
        const arc = rolloutBallTrajectory(pRel, v0, omega0, elapsed, 0.005);
        const st = arc[arc.length - 1];
        this.spawnThrow({ pos: st.pos, vel: st.vel, omega: omega0, selfThrown: true });
      }
    }
  }

  _activeBallCount() {
    let c = 0;
    for (const b of this.balls) {
      if (!b.isDroppedOnFloor && !b.isPassBack) c++;
    }
    return Math.max(this.targetCascadeBalls || 0, c);
  }

  _patternParams(forceN = null) {
    const n = forceN !== null ? forceN : this._activeBallCount();
    const isFountain = n >= 4 && n % 2 === 0;
    if (n <= 3) return { n, isFountain: false, flightT: 0.78, dwellMax: 0.22, windupDur: 0.072, cushionDur: 0.088 };
    if (n === 4) return { n, isFountain: true, flightT: 0.86, dwellMax: 0.135, windupDur: 0.054, cushionDur: 0.048 };
    if (n === 5) return { n, isFountain: false, flightT: 0.96, dwellMax: 0.090, windupDur: 0.045, cushionDur: 0.034 };
    if (n === 6) return { n, isFountain: true, flightT: 1.22, dwellMax: 0.058, windupDur: 0.038, cushionDur: 0.024 };
    if (n === 7) return { n, isFountain: false, flightT: 1.34, dwellMax: 0.048, windupDur: 0.036, cushionDur: 0.020 };
    const extra = Math.max(0, Math.min(8, n - 7));
    return { n, isFountain, flightT: 1.34 + extra * 0.14, dwellMax: Math.max(0.034, 0.048 - extra * 0.0015), windupDur: 0.032, cushionDur: 0.018 };
  }

  _siteswapThrowGeometry(srcHand, d, beatIdx, rig, style, timing) {
    const srcSign = srcHand === 0 ? -1 : 1;
    const isSame = (d % 2 === 0);
    const dstHand = isSame ? srcHand : (1 - srcHand);
    const dstSign = dstHand === 0 ? -1 : 1;
    const dy = rig.dy;
    const shX = rig.shoulderCenter.x;
    const beatDt = timing.beatDt;
    const flightT = d === 1
      ? clamp(0.62 * beatDt, 0.150, 0.185)
      : Math.max(0.24, (d - 0.58) * beatDt);

    let releasePalm;
    let pTarget;
    let omega;

    if (style === "reverse_cascade") {
      releasePalm = v3(srcSign * 0.255 + shX * 0.5, BODY.handBaseY + dy + 0.060, BODY.juggleZ + srcSign * 0.036);
      pTarget = v3(dstSign * 0.125 + shX * 0.4, BODY.handBaseY + dy + 0.030, BODY.juggleZ + srcSign * 0.036);
      omega = v3(6, -srcSign * 4, 0);
    } else if (style === "columns") {
      const slot = beatIdx % 4;
      const laneX = slot === 2 ? -0.055 : srcSign * 0.250;
      const laneZ = BODY.juggleZ + (slot === 2 ? 0.045 : 0.0);
      releasePalm = v3(laneX + shX * 0.5, BODY.handBaseY + dy + 0.055, laneZ);
      pTarget = v3(laneX + shX * 0.4, BODY.handBaseY + dy + 0.030, laneZ);
      omega = v3(1.5, srcSign * 0.8, 0);
    } else if (style === "sync_columns") {
      const colPhase = Math.floor(beatIdx / 2) % 2;
      const laneX = srcSign * (colPhase === 0 ? 0.255 : 0.115);
      const laneZ = BODY.juggleZ + (colPhase === 0 ? 0.0 : 0.036);
      releasePalm = v3(laneX + shX * 0.5, BODY.handBaseY + dy + 0.055, laneZ);
      pTarget = v3(laneX + shX * 0.4, BODY.handBaseY + dy + 0.030, laneZ);
      omega = v3(1.5, srcSign * 0.8, 0);
    } else if (d === 1) {
      releasePalm = v3(srcSign * 0.165 + shX * 0.5, BODY.handBaseY + dy + 0.025, BODY.juggleZ + 0.055);
      pTarget = v3(dstSign * 0.185 + shX * 0.4, BODY.handBaseY + dy + 0.020, BODY.juggleZ + 0.055);
      omega = v3(2, srcSign * 2, 0);
    } else if (d === 2) {
      releasePalm = v3(srcSign * 0.225 + shX * 0.5, BODY.handBaseY + dy + 0.050, BODY.juggleZ - 0.025);
      pTarget = v3(srcSign * 0.215 + shX * 0.4, BODY.handBaseY + dy + 0.030, BODY.juggleZ - 0.025);
      omega = v3(1.5, srcSign * 1.0, 0);
    } else if (isSame) {
      const zF = d >= 6 ? 0.045 : 0.032;
      releasePalm = v3(srcSign * 0.120 + shX * 0.5, BODY.handBaseY + dy + 0.065, BODY.juggleZ - zF);
      pTarget = v3(srcSign * 0.285 + shX * 0.4, BODY.handBaseY + dy + 0.030, BODY.juggleZ + zF);
      omega = v3(1.8, srcSign * 1.2, 0);
    } else {
      const zSep = srcSign * (d >= 5 ? 0.050 : 0.036);
      const xIn = d >= 5 ? 0.115 : 0.140;
      const xOut = d >= 5 ? 0.265 : 0.215;
      releasePalm = v3(srcSign * xIn + shX * 0.5, BODY.handBaseY + dy + 0.065, BODY.juggleZ + zSep);
      pTarget = v3(dstSign * xOut + shX * 0.4, BODY.handBaseY + dy + 0.030, BODY.juggleZ + zSep);
      omega = d >= 5 ? v3(1.5, srcSign * 1.0, 0) : v3(7, srcSign * 3.5, 0);
    }

    const basis = computeHandBasis(srcSign, { wristPitch: 0.14, roll: -0.05 });
    const pRel = ballCenterFromPalm(releasePalm, basis.basisY);
    return { srcHand, dstHand, flightT, releasePalm, pRel, pTarget, basis, omega };
  }

  _initSiteswapOrbit(spec) {
    const style = spec.style || "siteswap";
    const seq = style === "columns" ? [4, 4, 4, 0] : (style === "sync_columns" ? [4, 4] : spec.seq.slice());
    const L = seq.length;
    const nBalls = style === "columns" ? 3 : (style === "sync_columns" ? 4 : spec.nBalls);
    const timing = this._siteswapTiming({ seq, style });
    const rig = this._computePostureRig();
    const beatDt = timing.beatDt;

    if (style === "sync_columns") {
      this._ssState = { spec, seq, L, timing, nextBeatIdx: 0, nextBeatTime: 0.04, colPhase: 0 };
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const h = this.hands[hIdx];
        const bPos = ballCenterFromPalm(h.palm, h.basis.basisY);
        const ball = new NeoBall(this._nextBallId++, bPos, v3(0, 0, 0), {
          inHand: true, handSide: hIdx, selfThrown: true, targetHand: hIdx, nextThrowBeat: hIdx, siteswapDigit: 4, spawnedAt: 0,
        });
        this.balls.push(ball);
        h.heldBalls.push(ball);
        h.dwellSince = -timing.dwellDur;
        h.fingerCurl = 0.82; h.phase = "dwell"; h.phaseLabel = "УДЕРЖАНИЕ";
      }
      const elapsed = 2 * beatDt - 0.04;
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const g = this._siteswapThrowGeometry(hIdx, 4, 2 + hIdx, rig, style, timing);
        const v0 = this.computeBallisticLaunchVel(g.pRel, g.pTarget, g.flightT);
        const arc = rolloutBallTrajectory(g.pRel, v0, g.omega, elapsed, 0.005);
        const st = arc[arc.length - 1];
        this.spawnThrow({ pos: st.pos, vel: st.vel, omega: g.omega, selfThrown: true, targetHand: g.dstHand, nextThrowBeat: 2 + hIdx, siteswapDigit: 4 });
      }
      return;
    }

    const refBeat = Math.ceil(24 / (2 * L)) * (2 * L);
    const occupiedBeat = new Map();
    const active = [];
    for (let b = 0; b < refBeat; b++) {
      const d = seq[b % L];
      if (d === 0) continue;
      let ball = occupiedBeat.get(b);
      if (!ball) {
        if (active.length < nBalls) {
          ball = { id: active.length, throwBeat: b, d, landBeat: b + d };
          active.push(ball);
        } else continue;
      } else {
        ball.throwBeat = b; ball.d = d; ball.landBeat = b + d;
      }
      occupiedBeat.set(b + d, ball);
    }

    const tZeroBeat = refBeat - 0.16;
    this._ssState = { spec, seq, L, timing, nextBeatIdx: refBeat, nextBeatTime: 0.16 * beatDt, colPhase: 0 };

    for (const ab of active) {
      const srcHand = ab.throwBeat % 2;
      const g = this._siteswapThrowGeometry(srcHand, ab.d, ab.throwBeat, rig, style, timing);
      const landRelBeat = ab.throwBeat + g.flightT / beatDt;
      if (landRelBeat <= tZeroBeat && this.hands[g.dstHand].heldBalls.length < this.maxHandSlots) {
        const h = this.hands[g.dstHand];
        const bPos = ballCenterFromPalm(h.palm, h.basis.basisY);
        const ball = new NeoBall(this._nextBallId++, bPos, v3(0, 0, 0), {
          inHand: true, handSide: g.dstHand, selfThrown: true, targetHand: g.dstHand,
          nextThrowBeat: ab.landBeat, siteswapDigit: ab.d, spawnedAt: 0,
        });
        this.balls.push(ball);
        h.heldBalls.push(ball);
        h.dwellSince = (landRelBeat - tZeroBeat) * beatDt;
        h.fingerCurl = 0.82; h.phase = "dwell"; h.phaseLabel = "УДЕРЖАНИЕ";
      } else {
        const elapsed = clamp((tZeroBeat - ab.throwBeat) * beatDt, 0.01, Math.max(0.02, g.flightT - 0.03));
        const v0 = this.computeBallisticLaunchVel(g.pRel, g.pTarget, g.flightT);
        const arc = rolloutBallTrajectory(g.pRel, v0, g.omega, elapsed, 0.005);
        const st = arc[arc.length - 1];
        this.spawnThrow({
          pos: st.pos, vel: st.vel, omega: g.omega, selfThrown: true,
          targetHand: g.dstHand, nextThrowBeat: ab.landBeat, siteswapDigit: ab.d,
        });
      }
    }
  }

  _initHyperCascade(n, { sequential = false } = {}) {
    const count = clamp(Math.floor(n), 16, 1500);
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const handY = BODY.handBaseY + dy + 0.04;
    const apexHeightM = 2.4 + 3.4 * Math.log10(count);
    const riseH = Math.max(1.2, apexHeightM - handY);
    const baseFlightT = Math.sqrt((8 * riseH) / Math.abs(GRAVITY_Y));
    const rampDur = 1.2;
    const items = new Array(count);
    const isFountain = count % 2 === 0;
    for (let i = 0; i < count; i++) {
      const srcHand = i % 2;
      const dstHand = isFountain ? srcHand : (1 - srcHand);
      const srcSign = srcHand === 0 ? -1 : 1;
      const dstSign = dstHand === 0 ? -1 : 1;
      const jx = (this.rng() - 0.5) * 0.16;
      const jz = (this.rng() - 0.5) * 0.24;
      const jh = 0.86 + this.rng() * 0.22;
      const x0 = srcSign * 0.14 + jx * 0.35;
      const x1 = dstSign * 0.24 + jx;
      const z0 = BODY.juggleZ + jz * 0.4;
      const z1 = BODY.juggleZ + jz;
      const flightT = baseFlightT * Math.sqrt(jh);
      const u = sequential ? 0 : (i / count + this.rng() * (0.35 / count)) % 1;
      const apexY = handY + riseH * jh;
      const y = handY + 4 * (apexY - handY) * u * (1 - u);
      const vy = sequential ? 0 : (4 * (apexY - handY) / flightT) * (1 - 2 * u);
      const launchAt = sequential ? (0.03 + (i / Math.max(1, count - 1)) * (rampDur - 0.05)) : 0;
      items[i] = {
        id: this._nextBallId++,
        color: BALL_PALETTE[i % BALL_PALETTE.length],
        u,
        flightT,
        x0,
        x1,
        z0,
        z1,
        handY,
        apexY,
        srcHand,
        dstHand,
        launchAt,
        launched: !sequential,
        pos: v3(x0 + (x1 - x0) * u, y, z0 + (z1 - z0) * u),
        vel: v3(sequential ? 0 : (x1 - x0) / flightT, vy, sequential ? 0 : (z1 - z0) / flightT),
        inHand: u < 0.03,
        handSide: u < 0.03 ? srcHand : null,
        isApex: !sequential && Math.abs(u - 0.5) < 0.04,
        spinAngle: i * 0.37,
      };
    }
    this._hyperState = {
      n: count,
      apexHeightM,
      handY,
      flightT: baseFlightT,
      items,
      sequential,
      rampDur,
      visibleCount: sequential ? 0 : count,
      cloudSampleAccum: 0,
    };
  }

  _stepHyperCascade(dt) {
    const hs = this._hyperState;
    if (!hs) return;
    this.simTime += dt;
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const rig = this._computePostureRig();
    const handFreq = Math.min(9.5, 2.4 + 1.8 * Math.log10(hs.n));
    const omegaHand = 2 * Math.PI * handFreq;

    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const h = this.hands[hIdx];
      const ph = this.simTime * omegaHand + hIdx * Math.PI;
      const rScoop = 0.075;
      const baseX = h.sideSign * 0.21 + rig.shoulderCenter.x * 0.45;
      h.palm = v3(
        baseX + h.sideSign * rScoop * Math.cos(ph),
        BODY.handBaseY + dy + 0.035 * Math.sin(ph),
        BODY.juggleZ + 0.025 * Math.sin(ph * 0.5)
      );
      h.vel = v3(
        -h.sideSign * rScoop * omegaHand * Math.sin(ph),
        0.035 * omegaHand * Math.cos(ph),
        0
      );
      h.basis = computeHandBasis(h.sideSign, { wristPitch: 0.10, roll: 0.02 });
      h.fingerCurl = 0.45 + 0.30 * Math.sin(ph);
      h.phase = "release";
      h.phaseLabel = "ГИПЕР-КАСКАД";
    }

    const items = hs.items;
    const len = items.length;
    let visCount = 0;
    for (let i = 0; i < len; i++) {
      const b = items[i];
      if (hs.sequential && this.simTime < b.launchAt) {
        b.u = 0;
        b.pos.x = b.x0;
        b.pos.y = b.handY;
        b.pos.z = b.z0;
        b.vel.x = 0;
        b.vel.y = 0;
        b.vel.z = 0;
        b.inHand = true;
        b.handSide = b.srcHand;
        b.isApex = false;
        continue;
      }
      if (hs.sequential && !b.launched) {
        b.launched = true;
        this.stats.autoThrows += 1;
      }
      visCount++;
      const prevU = b.u;
      const du = dt / b.flightT;
      let u = prevU + du;
      if (u >= 1) {
        u %= 1;
        this.stats.catches += 1;
        this.stats.autoThrows += 1;
      }
      b.u = u;
      const hSpan = b.apexY - b.handY;
      b.pos.x = b.x0 + (b.x1 - b.x0) * u;
      b.pos.y = b.handY + 4 * hSpan * u * (1 - u);
      b.pos.z = b.z0 + (b.z1 - b.z0) * u;
      b.vel.x = (b.x1 - b.x0) / b.flightT;
      b.vel.y = ((4 * hSpan) / b.flightT) * (1 - 2 * u);
      b.vel.z = (b.z1 - b.z0) / b.flightT;
      b.inHand = u < 0.025;
      b.handSide = b.inHand ? b.srcHand : null;
      b.isApex = Math.abs(u - 0.5) < 0.04;
      b.spinAngle += 4.5 * dt;
    }
    hs.visibleCount = hs.sequential ? visCount : len;

    hs.cloudSampleAccum += dt;
    if (hs.cloudSampleAccum >= 0.045) {
      hs.cloudSampleAccum = 0;
      const qa = this._liveQuality;
      qa.framesTotal += 1;
      qa.framesValid += 1;
      const activeLen = hs.visibleCount || 0;
      const stride = Math.max(1, Math.floor(activeLen / 12));
      for (let i = 0; i < activeLen; i += stride) {
        const b = items[i];
        pushBallQualitySample(qa, b.id, b.pos.x, b.pos.y - dy, b.pos.z, true, 0.045);
      }
      for (let s = 0; s < 2; s++) {
        const hp = this.hands[s].palm;
        pushHandQualitySample(qa, s, hp.x, hp.y - dy, hp.z, 0.045);
      }
    }
  }

  resetCameraTracker() {
    if (this.handConfThreshold === undefined) this.handConfThreshold = 0.38;
    if (this.handFilterMinCutoff === undefined) this.handFilterMinCutoff = 2.25;
    if (this.handFilterBeta === undefined) this.handFilterBeta = 14.0;
    if (this.maxHandSpeed === undefined) this.maxHandSpeed = 8.5;
    const minC = this.handFilterMinCutoff;
    const beta = this.handFilterBeta;
    this._camTracker = {
      leftPrev: null,
      rightPrev: null,
      leftMissing: 0,
      rightMissing: 0,
      leftFx: new OneEuroFilter1D(minC, beta),
      leftFy: new OneEuroFilter1D(minC, beta),
      rightFx: new OneEuroFilter1D(minC, beta),
      rightFy: new OneEuroFilter1D(minC, beta),
      leftUpStreak: 0,
      rightUpStreak: 0,
      lastThrowTs: -10,
      lastLiveSimTime: -10,
      shSpanSmooth: 0.24,
      shCxSmooth: 0.50,
      shCySmooth: 0.34,
      ballTracks: new Map(),
      lastLivePacket: null,
    };
    this._resetTwinKinematicState();
  }

  configure(opts = {}) {
    if (!opts || typeof opts !== "object") return this;
    if (opts.skill && SKILL_PROFILES[opts.skill]) this.setSkill(opts.skill);
    if (opts.sitting !== undefined) this.sitting = Boolean(opts.sitting);
    if (opts.bulletTime !== undefined) this.bulletTime = Boolean(opts.bulletTime);
    if (opts.passBackMode !== undefined) this.passBackMode = Boolean(opts.passBackMode);
    if (Number.isFinite(opts.ballRestitution)) this.ballRestitution = clamp(Number(opts.ballRestitution), 0.05, 0.95);
    this.setHandTrackingConfig({
      confThreshold: opts.handConfThreshold ?? opts.confThreshold,
      ballConfThreshold: opts.ballConfThreshold,
      minCutoff: opts.handFilterMinCutoff ?? opts.minCutoff,
      beta: opts.handFilterBeta ?? opts.beta,
      maxHandSpeed: opts.maxHandSpeed,
    });
    return this;
  }

  setHandTrackingConfig({ confThreshold, handConfThreshold, ballConfThreshold, minCutoff, beta, maxHandSpeed } = {}) {
    const cVal = Number.isFinite(handConfThreshold) ? handConfThreshold : confThreshold;
    if (Number.isFinite(cVal)) {
      this.handConfThreshold = clamp(Number(cVal), 0.10, 0.90);
      if (!Number.isFinite(ballConfThreshold)) {
        this.ballConfThreshold = clamp(this.handConfThreshold * 0.68, 0.10, 0.75);
      }
    }
    if (Number.isFinite(ballConfThreshold)) this.ballConfThreshold = clamp(Number(ballConfThreshold), 0.08, 0.85);
    if (Number.isFinite(minCutoff)) this.handFilterMinCutoff = clamp(Number(minCutoff), 0.35, 8.0);
    if (Number.isFinite(beta)) this.handFilterBeta = clamp(Number(beta), 0.1, 25.0);
    if (Number.isFinite(maxHandSpeed)) this.maxHandSpeed = clamp(Number(maxHandSpeed), 1.5, 14.0);
    if (this._twinKin) this._resetTwinKinematicState();
    if (this._camTracker) {
      for (const k of ["leftFx", "leftFy", "rightFx", "rightFy"]) {
        if (this._camTracker[k]) {
          this._camTracker[k].minCutoff = this.handFilterMinCutoff;
          this._camTracker[k].beta = this.handFilterBeta;
        }
      }
    }
  }

  _resetTwinKinematicState() {
    const minC = this.handFilterMinCutoff ?? 2.25;
    const beta = this.handFilterBeta ?? 14.0;
    this._twinKin = {
      lastClipRef: null,
      lastTimeSec: null,
      selfieHands: null,
      shSpanF: new OneEuroFilter1D(1.1, 1.4),
      shCxF: new OneEuroFilter1D(1.2, 1.8),
      shCyF: new OneEuroFilter1D(1.2, 1.8),
      shValidSpan: 0.24,
      shValidCx: 0.50,
      shValidCy: 0.36,
      handFilters: [new OneEuroFilter3D(minC, beta), new OneEuroFilter3D(minC, beta)],
      hands: [0, 1].map(() => ({
        pos: null, rawPalm: null, last2d: null, vel: v3(0, 0, 0), vx2d: 0, vy2d: 0, tSec: null,
        lastValidPos: null, lastValidTSec: null, lastValidFrameIdx: null,
        missingFrames: 0, candPos: null, candCount: 0, rejected: 0,
      })),
      procIdx: -1,
      cacheMirror: null,
      cacheSitting: null,
      frameHands: [],
      ballZFilters: new Map(),
      ballPosFilters: new Map(),
      ballMemory: new Map(),
      throwSpeeds: [],
      dwellDurationsMs: [],
      reactionLeadMs: [],
      apexTimeByBall: new Map(),
      validFramesCount: 0,
      totalFramesCount: 0,
    };
  }

  setSkill(skillName) {
    if (SKILL_PROFILES[skillName]) {
      this.skill = skillName;
      this._lastPlanTime = -1;
    }
  }

  _planHandMove(hand, targetPalm, targetVel, durationSec, targetBasis, phase, phaseLabel) {
    const T = Math.max(0.04, durationSec);
    hand.seg = {
      p0: { ...hand.palm },
      v0: { ...hand.vel },
      a0: { ...hand.acc },
      p1: { ...targetPalm },
      v1: targetVel ? { ...targetVel } : v3(0, 0, 0),
      a1: v3(0, 0, 0),
      T,
    };
    hand.segStartT = this.simTime;
    hand.startBasis = hand.basis;
    hand.targetBasis = targetBasis || hand.basis;
    hand.phase = phase;
    hand.phaseLabel = phaseLabel;
  }

  // Расчёт начальной скорости броска из p0 в pTarget за время flightT с поправкой на сопротивление воздуха
  computeBallisticLaunchVel(p0, pTarget, flightT = 0.76) {
    const T = Math.max(0.08, flightT);
    const vx0 = (pTarget.x - p0.x) / T;
    const vy0 = (pTarget.y - p0.y - 0.5 * GRAVITY_Y * T * T) / T;
    const vz0 = (pTarget.z - p0.z) / T;
    const approxSpd = Math.hypot(vx0, vy0, vz0);
    const dragBoost = 1 + 0.48 * DRAG_COEFF * approxSpd * T;
    return v3(vx0 * dragBoost, vy0 * (1 + 0.28 * DRAG_COEFF * approxSpd * T), vz0 * dragBoost);
  }

  spawnThrow({
    pos = v3(0.18, 1.15, 1.45),
    vel = v3(-0.1, 2.4, -2.6),
    omega = v3(0, 0, 0),
    color = null,
    selfThrown = false,
    isPassBack = false,
    targetHand = null,
    nextThrowBeat = null,
    siteswapDigit = null,
  } = {}) {
    if (!pos || !vel || ![pos.x, pos.y, pos.z, vel.x, vel.y, vel.z].every(Number.isFinite)) return null;
    const cleanOmega = (omega && [omega.x, omega.y, omega.z].every(Number.isFinite)) ? omega : v3(0, 0, 0);
    // Ограничиваем общее число мячей в сцене (удаляем старые укатившиеся/пасы за экраном)
    if (this.balls.length >= 24) {
      const idx = this.balls.findIndex((b) => !b.inHand && (b.isDroppedOnFloor || b.isPassBack || b.pos.z > 1.9));
      if (idx >= 0) this.balls.splice(idx, 1);
    }
    const id = this._nextBallId++;
    const ball = new NeoBall(id, pos, vel, {
      omega: cleanOmega,
      color,
      selfThrown,
      isPassBack,
      targetHand,
      nextThrowBeat,
      siteswapDigit,
      spawnedAt: this.simTime,
    });
    this.balls.push(ball);
    this.noiseOffsets.set(
      id,
      v3(this.rng() * 2 - 1, this.rng() * 2 - 1, (this.rng() * 2 - 1) * 0.6)
    );
    if (!selfThrown) this.stats.throws += 1;
    this._lastPlanTime = -1;
    return ball;
  }

  // Прицельный бросок рогаткой/вектором с экрана (0..1 -> 3D метры Матрицы)
  throwFromScreenSlingshot({
    startXNorm = 0.5,
    startYNorm = 0.72,
    endXNorm = 0.38,
    endYNorm = 0.48,
    flightTime = 0.52,
    spinY = 0,
    color = null,
  } = {}) {
    const sx = clamp(Number(startXNorm) || 0.5, 0.02, 0.98);
    const sy = clamp(Number(startYNorm) || 0.72, 0.02, 0.98);
    const dragDist = Math.hypot((endXNorm ?? sx) - sx, (endYNorm ?? sy) - sy);
    const ex = dragDist < 0.015 ? sx : clamp(Number(endXNorm), 0.02, 0.98);
    const ey = dragDist < 0.015 ? clamp(sy - 0.18, 0.08, 0.88) : clamp(Number(endYNorm), 0.02, 0.98);

    const pStart = v3((sx - 0.5) * 0.96, clamp(1.82 - sy * 1.12, 0.68, 1.78), 1.48);
    const pTarget = v3((ex - 0.5) * 1.06, clamp(1.98 - ey * 1.38, 0.64, 1.92), BODY.juggleZ);
    const T = clamp(Number(flightTime) || (0.60 - clamp(dragDist, 0, 0.5) * 0.42), 0.28, 0.85);
    const vel = this.computeBallisticLaunchVel(pStart, pTarget, T);
    // При закрутке Магнуса слегка компенсируем стартовый угол, чтобы дуга красиво входила в зону
    const omega = v3(0, clamp(Number(spinY) || 0, -45, 45), 0);
    return this.spawnThrow({ pos: pStart, vel, omega, color, selfThrown: false });
  }

  // Готовые боевые пресеты испытаний для Нео
  throwPreset(kind) {
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    if (kind === "head_shot") {
      // Прямой прострел точно в переносицу Нео -> вызывает Matrix Dodge + перехват рукой!
      const p0 = v3(0.02, BODY.headY + dy - 0.02, 1.52);
      const pHead = v3(0.0, BODY.headY + dy, 0.02);
      const vel = this.computeBallisticLaunchVel(p0, pHead, 0.36);
      return [this.spawnThrow({ pos: p0, vel, color: "#ef4444" })];
    }
    if (kind === "novice_wild") {
      // Кривой высокий бросок новичка с вылетом вперёд и боковым вращением Магнуса
      const side = this.rng() > 0.5 ? 1 : -1;
      const p0 = v3(side * 0.34, 1.05 + dy, 1.38);
      const pTarget = v3(-side * 0.32, 1.24 + dy, 0.52);
      const vel = this.computeBallisticLaunchVel(p0, pTarget, 0.68);
      return [this.spawnThrow({ pos: p0, vel, omega: v3(0, side * 28, 8), color: "#f59e0b" })];
    }
    if (kind === "curve_magnus") {
      const p0 = v3(-0.36, 1.18 + dy, 1.48);
      const pTarget = v3(0.18, 1.22 + dy, BODY.juggleZ);
      const vel = this.computeBallisticLaunchVel(p0, pTarget, 0.56);
      return [this.spawnThrow({ pos: p0, vel, omega: v3(0, 36, 12), color: "#a855f7" })];
    }
    if (kind === "burst_4") {
      // Пулемётная очередь из 4 мячей по обеим рукам -> вынуждает Нео включать Auto-Throw!
      const spawned = [];
      const targets = [
        v3(-0.22, 1.16 + dy, BODY.juggleZ),
        v3(0.22, 1.18 + dy, BODY.juggleZ),
        v3(-0.18, 1.24 + dy, BODY.juggleZ + 0.04),
        v3(0.20, 1.22 + dy, BODY.juggleZ + 0.04),
      ];
      for (let i = 0; i < 4; i++) {
        const p0 = v3((i % 2 === 0 ? -0.25 : 0.25), 1.12 + dy + i * 0.04, 1.48 + i * 0.28);
        const vel = this.computeBallisticLaunchVel(p0, targets[i], 0.44 + i * 0.19);
        spawned.push(this.spawnThrow({ pos: p0, vel }));
      }
      return spawned;
    }
    return [this.throwFromScreenSlingshot({})];
  }

  // Живой мост веб-камеры (/ws/telemetry -> бросок взмахом руки игрока в экран к Нео + фильтрация выбросов)
  _extractHandPalm2D(cur, fw = 1280, fh = 720, mPerPx = 0.00133) {
    if (!cur || !Number.isFinite(cur.x) || !Number.isFinite(cur.y)) return null;
    const conf = Number(cur.conf ?? cur.visibility ?? cur.score ?? 1.0);
    if (!Number.isFinite(conf) || conf < (this.handConfThreshold ?? 0.38)) return null;
    if (cur.x < 0.01 || cur.x > 0.99 || cur.y < 0.03 || cur.y > 0.99) return null;
    let px = cur.x;
    let py = cur.y;
    if (
      Number.isFinite(cur.palm_x) &&
      Number.isFinite(cur.palm_y) &&
      cur.palm_x >= 0.01 &&
      cur.palm_x <= 0.99 &&
      cur.palm_y >= 0.02 &&
      cur.palm_y <= 0.99
    ) {
      px = cur.palm_x;
      py = cur.palm_y;
    } else if (Number.isFinite(cur.elbow_x) && Number.isFinite(cur.elbow_y)) {
      const dxE = cur.x - cur.elbow_x;
      const dyE = cur.y - cur.elbow_y;
      const lenM = Math.hypot(dxE * fw, dyE * fh) * mPerPx;
      if (lenM > 1e-4 && lenM <= 0.55) {
        const kExt = Math.min(0.22, 0.095 / lenM);
        px = clamp(cur.x + kExt * dxE, 0.01, 0.99);
        py = clamp(cur.y + kExt * dyE, 0.02, 0.99);
      }
    }
    return { x: px, y: py, wristX: cur.x, wristY: cur.y, conf };
  }

  ingestLiveCameraTelemetry(packet) {
    if (!packet || packet.source !== "cv") return null;
    this._camTracker.lastLivePacket = packet;
    this._camTracker.lastLiveSimTime = this.simTime;
    if (Number.isFinite(packet.shoulderSpanNorm) && packet.shoulderSpanNorm >= 0.08 && packet.shoulderSpanNorm <= 0.75) {
      const prevSpan = Number(this._camTracker.shSpanSmooth) || packet.shoulderSpanNorm;
      this._camTracker.shSpanSmooth = prevSpan + (packet.shoulderSpanNorm - prevSpan) * 0.25;
    }
    if (Number.isFinite(packet.shoulderCenterX) && packet.shoulderCenterX >= 0.05 && packet.shoulderCenterX <= 0.95) {
      const prevCx = Number.isFinite(this._camTracker.shCxSmooth) ? this._camTracker.shCxSmooth : packet.shoulderCenterX;
      this._camTracker.shCxSmooth = prevCx + (packet.shoulderCenterX - prevCx) * 0.28;
    }
    if (Number.isFinite(packet.shoulderCenterY) && packet.shoulderCenterY >= 0.05 && packet.shoulderCenterY <= 0.88) {
      const prevCy = Number.isFinite(this._camTracker.shCySmooth) ? this._camTracker.shCySmooth : packet.shoulderCenterY;
      this._camTracker.shCySmooth = prevCy + (packet.shoulderCenterY - prevCy) * 0.28;
    }
    const tsSec = Number.isFinite(packet.ts_ms) ? packet.ts_ms * 0.001 : this.simTime;
    const confMin = this.handConfThreshold ?? 0.38;
    const hands = packet.hands || {};
    const prevSnap = { left: this._camTracker.leftPrev ? { ...this._camTracker.leftPrev } : null, right: this._camTracker.rightPrev ? { ...this._camTracker.rightPrev } : null };
    const accepted = this._updateCamHands(hands, tsSec, confMin, packet);
    if (tsSec - this._camTracker.lastThrowTs < 0.36) return null;

    let triggered = null;
    const isMirrored = Boolean(packet.mirrored);
    for (const side of ["left", "right"]) {
      const curSm = accepted[side];
      const prev = prevSnap[side];
      const streakKey = side === "left" ? "leftUpStreak" : "rightUpStreak";
      if (curSm && !curSm.coasted && prev) {
        const dt = tsSec - prev.t;
        if (dt >= 0.012 && dt <= 0.25) {
          const vx = (curSm.x - prev.x) / dt;
          const vy = (curSm.y - prev.y) / dt;
          const spd = Math.hypot(vx, vy);
          if (vy < -0.95 && spd < 5.8 && Math.abs(vx) < 4.2) {
            this._camTracker[streakKey] = (this._camTracker[streakKey] || 0) + 1;
            if (this._camTracker[streakKey] >= 1 && spd < 4.6) {
              const screenX = isMirrored ? clamp(curSm.x, 0.1, 0.9) : clamp(1 - curSm.x, 0.1, 0.9);
              const screenVx = isMirrored ? vx : -vx;
              const targetX = clamp(screenX + clamp(screenVx * 0.18, -0.32, 0.32), 0.22, 0.78);
              const targetY = clamp(0.52 - clamp((-vy - 0.95) * 0.08, 0, 0.22), 0.26, 0.62);
              triggered = this.throwFromScreenSlingshot({
                startXNorm: screenX,
                startYNorm: clamp(curSm.y, 0.25, 0.88),
                endXNorm: targetX,
                endYNorm: targetY,
                flightTime: 0.50,
                color: "#22d3ee",
              });
              this._camTracker.lastThrowTs = tsSec;
              this._camTracker[streakKey] = 0;
              break;
            }
          } else {
            this._camTracker[streakKey] = 0;
          }
        }
      } else {
        this._camTracker[streakKey] = 0;
      }
    }
    return triggered;
  }

  _getLiveCamHandTargets3D(rig) {
    const ct = this._camTracker;
    if (!ct || !ct.lastLivePacket) return null;
    const ageSim = this.simTime - (ct.lastLiveSimTime ?? -10);
    if (!(ageSim >= 0 && ageSim < 0.45)) return null;
    const pkt = ct.lastLivePacket;
    const pktTs = Number.isFinite(pkt.ts_ms) ? pkt.ts_ms * 0.001 : null;
    const fw = Math.max(64, Number(pkt.frame_w) || 640);
    const fh = Math.max(64, Number(pkt.frame_h) || 480);
    const shNorm = clamp(Number(ct.shSpanSmooth || pkt.shoulderSpanNorm) || 0.24, 0.10, 0.65);
    const mPerPx = 0.345 / Math.max(12, shNorm * fw);
    const cx = Number.isFinite(ct.shCxSmooth) ? ct.shCxSmooth : 0.50;
    const sy = Number.isFinite(ct.shCySmooth) ? ct.shCySmooth : 0.34;
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const xSign = pkt.mirrored ? 1 : -1;
    const centerShiftX = rig.shoulderCenter.x * 0.45;
    const to3D = (nx, ny) => v3(
      clamp(xSign * (nx - cx) * fw * mPerPx + centerShiftX, -0.62, 0.62),
      clamp(BODY.shoulderY + dy - (ny - sy) * fh * mPerPx, 0.42 + dy, 2.25 + dy),
      BODY.juggleZ
    );
    const active = [];
    for (const side of ["left", "right"]) {
      const prev = ct[side === "left" ? "leftPrev" : "rightPrev"];
      const miss = ct[side === "left" ? "leftMissing" : "rightMissing"] || 0;
      if (!prev || miss > 8) continue;
      if (pktTs !== null && pktTs - prev.t > 0.35) continue;
      const palm = to3D(prev.x, prev.y);
      const vel = v3(
        clamp(xSign * (prev.vx || 0) * fw * mPerPx, -2.5, 2.5),
        clamp(-(prev.vy || 0) * fh * mPerPx, -2.5, 2.5),
        0
      );
      active.push({ palm, vel, screenDeltaX: palm.x - centerShiftX });
    }
    const targets = [null, null];
    if (active.length === 2) {
      active.sort((a, b) => a.palm.x - b.palm.x);
      targets[0] = active[0];
      targets[1] = active[1];
    } else if (active.length === 1) {
      const hIdx = active[0].screenDeltaX < 0 ? 0 : 1;
      targets[hIdx] = active[0];
    }
    return targets;
  }

  _updateCamHands(hands, tsSec, confMin = 0.38, packet = null) {
    const out = { left: null, right: null };
    const fw = Math.max(64, Number(packet && packet.frame_w) || 1280);
    const fh = Math.max(64, Number(packet && packet.frame_h) || 720);
    const shSpan = clamp(Number((packet && packet.shoulderSpanNorm) || this._camTracker.shSpanSmooth) || 0.24, 0.10, 0.65);
    const mPerPx = 0.41 / Math.max(12, shSpan * fw);
    let rawL = hands ? this._extractHandPalm2D(hands.left, fw, fh, mPerPx) : null;
    let rawR = hands ? this._extractHandPalm2D(hands.right, fw, fh, mPerPx) : null;
    if (rawL && rawL.conf < confMin) rawL = null;
    if (rawR && rawR.conf < confMin) rawR = null;
    const prevL = this._camTracker.leftPrev;
    const prevR = this._camTracker.rightPrev;
    if (rawL && rawR && prevL && prevR && (prevL.x - prevR.x) * (rawL.x - rawR.x) < 0 && Math.abs(rawL.x - rawR.x) > 0.06) {
      rawL = null;
      rawR = null;
    }
    const cands = { left: rawL, right: rawR };
    for (const side of ["left", "right"]) {
      const key = side === "left" ? "leftPrev" : "rightPrev";
      const missKey = side === "left" ? "leftMissing" : "rightMissing";
      const fx = this._camTracker[side === "left" ? "leftFx" : "rightFx"];
      const fy = this._camTracker[side === "left" ? "leftFy" : "rightFy"];
      const prev = this._camTracker[key];
      const otherPrev = side === "left" ? prevR : prevL;
      let cur = cands[side];
      if (cur && prev && otherPrev) {
        const dOwn = Math.hypot((cur.x - prev.x) * fw, (cur.y - prev.y) * fh) * mPerPx;
        const dOth = Math.hypot((cur.x - otherPrev.x) * fw, (cur.y - otherPrev.y) * fh) * mPerPx;
        if (dOth + 0.06 < dOwn) cur = null;
      }
      if (cur && prev && tsSec > prev.t && tsSec - prev.t <= 0.35 && (this._camTracker[missKey] || 0) <= 8) {
        const spdM = (Math.hypot((cur.x - prev.rawX) * fw, (cur.y - prev.rawY) * fh) * mPerPx) / (tsSec - prev.t);
        if (spdM > (this.maxHandSpeed ?? 4.5)) cur = null;
      }
      if (cur) {
        if ((this._camTracker[missKey] || 0) > 8) { fx?.reset(); fy?.reset(); }
        const sx = fx ? fx.filter(cur.x, tsSec) : cur.x;
        const sy = fy ? fy.filter(cur.y, tsSec) : cur.y;
        const dt = prev && tsSec > prev.t ? clamp(tsSec - prev.t, 1 / 120, 0.25) : 0;
        const vx = dt > 0 ? clamp((sx - prev.x) / dt, -3.5, 3.5) : 0;
        const vy = dt > 0 ? clamp((sy - prev.y) / dt, -3.5, 3.5) : 0;
        this._camTracker[missKey] = 0;
        this._camTracker[key] = { x: sx, y: sy, rawX: cur.x, rawY: cur.y, vx, vy, t: tsSec, coasted: false };
        out[side] = this._camTracker[key];
      } else {
        this._camTracker[missKey] = (this._camTracker[missKey] || 0) + 1;
        if (prev && this._camTracker[missKey] <= 8 && tsSec - prev.t <= 0.35) {
          const dtStep = clamp(tsSec - prev.t, 0, 0.08);
          const vx = (prev.vx || 0) * 0.72;
          const vy = (prev.vy || 0) * 0.72;
          const cx = fx ? fx.filter(clamp(prev.x + vx * dtStep, 0.01, 0.99), tsSec) : clamp(prev.x + vx * dtStep, 0.01, 0.99);
          const cy = fy ? fy.filter(clamp(prev.y + vy * dtStep, 0.02, 0.99), tsSec) : clamp(prev.y + vy * dtStep, 0.02, 0.99);
          this._camTracker[key] = { ...prev, x: cx, y: cy, vx, vy, t: tsSec, coasted: true };
          out[side] = this._camTracker[key];
        } else {
          this._camTracker[key] = null;
          fx?.reset();
          fy?.reset();
        }
      }
    }
    return out;
  }

  // Мост Video -> Matrix Twin: переводит реальные треки мячей с видео/веб-камеры (2D norm + масштаб плеч -> 3D броски Нео)
  ingestVideoTrackFrame(packet) {
    if (!packet || !Array.isArray(packet.balls)) return [];
    const tsSec = Number.isFinite(packet.ts_ms)
      ? packet.ts_ms * 0.001
      : (Number.isFinite(packet.ts) ? packet.ts : this.simTime);
    const dy = this.sitting ? BODY.seatDeltaY : 0;

    // Извлекаем плечевой масштаб из канонического CV-пакета /ws/telemetry (hands.left/right.shoulder_x/y) либо явных полей клипа
    const hL = packet.hands && packet.hands.left;
    const hR = packet.hands && packet.hands.right;
    const hasShoulders = Boolean(
      hL && hR &&
      Number.isFinite(hL.shoulder_x) && Number.isFinite(hL.shoulder_y) &&
      Number.isFinite(hR.shoulder_x) && Number.isFinite(hR.shoulder_y)
    );
    const derivedSpan = hasShoulders
      ? Math.hypot(hR.shoulder_x - hL.shoulder_x, hR.shoulder_y - hL.shoulder_y)
      : 0;
    const rawSpan = Number.isFinite(packet.shoulderSpanNorm) && packet.shoulderSpanNorm > 0
      ? Number(packet.shoulderSpanNorm)
      : (derivedSpan > 0.05 ? derivedSpan : (this._camTracker.shSpanSmooth || 0.24));
    const clampedSpan = clamp(rawSpan, 0.10, 0.65);
    this._camTracker.shSpanSmooth = this._camTracker.shSpanSmooth
      ? this._camTracker.shSpanSmooth * 0.75 + clampedSpan * 0.25
      : clampedSpan;
    const shSpanNorm = this._camTracker.shSpanSmooth;
    const metersPerNorm = 0.41 / shSpanNorm;
    const centerXNorm = Number.isFinite(packet.shoulderCenterX)
      ? packet.shoulderCenterX
      : (hasShoulders ? 0.5 * (hL.shoulder_x + hR.shoulder_x) : 0.5);
    const shoulderYNorm = Number.isFinite(packet.shoulderCenterY)
      ? packet.shoulderCenterY
      : (hasShoulders ? 0.5 * (hL.shoulder_y + hR.shoulder_y) : 0.36);
    if (packet.hands) this._updateCamHands(packet.hands, tsSec, this.handConfThreshold ?? 0.38, packet);

    const spawned = [];
    const tracks = this._camTracker.ballTracks;
    for (const raw of packet.balls) {
      if (!raw || raw.untracked || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) continue;
      const tid = raw.track_id ?? raw.id ?? 0;
      const prev = tracks.get(tid);
      // Если таймкод видео откатился назад (повтор клипа), сбрасываем историю трека
      if (prev && tsSec < prev.t - 0.05) {
        tracks.delete(tid);
      }
      const curPrev = tracks.get(tid);
      // Зеркалим X для естественного эффекта «зеркала» с видео, переводим в метры относительно плеч
      const xM = clamp(-(raw.x - centerXNorm) * metersPerNorm, -0.44, 0.44);
      const yM = clamp(BODY.shoulderY + dy - (raw.y - shoulderYNorm) * metersPerNorm, 0.62, 2.05);
      // Мягкая монокулярная поправка глубины по r_px относительно эталона 68 мм при ширине кадра ~1280 px
      let zOffset = 0.03;
      if (Number.isFinite(raw.r_px) && raw.r_px > 2) {
        const expectedRpx = (BALL_RADIUS / 0.41) * shSpanNorm * (Number(packet.frame_w) || 1280);
        zOffset = clamp((raw.r_px / Math.max(4, expectedRpx) - 1.0) * 0.16 + 0.03, -0.08, 0.16);
      }

      if (curPrev) {
        const dt = tsSec - curPrev.t;
        if (dt >= 0.010 && dt <= 0.22) {
          const vx = (xM - curPrev.xM) / dt;
          const vy = (yM - curPrev.yM) / dt;
          // Фиксируем фазу отрыва мяча вверх из зоны рук (переход к восходящей дуге)
          const cooledDown = tsSec - (curPrev.lastLaunchT ?? -10) >= 0.34;
          if (cooledDown && vy > 1.05 && vy < 7.2 && yM < BODY.shoulderY + dy + 0.08 && (curPrev.vy === undefined || curPrev.vy <= 0.85 || !curPrev.launched)) {
            const p0 = v3(clamp(xM, -0.34, 0.34), clamp(yM, 0.82 + dy, 1.36 + dy), BODY.juggleZ + zOffset);
            const targetSide = Math.abs(vx) > 0.22 ? Math.sign(vx) : (xM >= 0 ? -1 : 1);
            const estFlight = clamp((2 * vy) / 9.81, 0.42, 0.92);
            const pTarget = v3(
              clamp(p0.x + vx * estFlight * 0.85, -0.28, 0.28) || targetSide * 0.21,
              BODY.handBaseY + dy + 0.02,
              BODY.juggleZ
            );
            const vel = this.computeBallisticLaunchVel(p0, pTarget, estFlight);
            const b = this.spawnThrow({ pos: p0, vel, color: raw.color || "#34d399", selfThrown: false });
            if (b) {
              spawned.push(b);
              tracks.set(tid, { xM, yM, vy, t: tsSec, launched: true, lastLaunchT: tsSec });
              continue;
            }
          }
          tracks.set(tid, { xM, yM, vy, t: tsSec, launched: vy > 0.4 ? Boolean(curPrev.launched) : false, lastLaunchT: curPrev.lastLaunchT ?? -10 });
          continue;
        }
      }
      tracks.set(tid, { xM, yM, vy: 0, t: tsSec, launched: false, lastLaunchT: curPrev?.lastLaunchT ?? -10 });
    }
    return spawned;
  }

  _computePostureRig() {
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const lean = this.dodgeState.smoothLean;
    const dx = this.dodgeState.smoothX;
    const pelvis = v3(dx * 0.18, BODY.pelvisY + dy, 0.0);
    const spineH = BODY.shoulderY - BODY.pelvisY;
    const shoulderCenter = v3(
      dx * 0.82,
      pelvis.y + spineH * Math.cos(lean),
      0.0 + spineH * Math.sin(lean)
    );
    const headH = BODY.headY - BODY.pelvisY;
    const headCenter = v3(
      dx,
      pelvis.y + headH * Math.cos(lean),
      0.01 + headH * Math.sin(lean)
    );
    const shoulders = [
      v3(shoulderCenter.x - BODY.shoulderX, shoulderCenter.y, shoulderCenter.z),
      v3(shoulderCenter.x + BODY.shoulderX, shoulderCenter.y, shoulderCenter.z),
    ];
    return { dy, pelvis, shoulderCenter, headCenter, shoulders };
  }

  _startAutoThrow(hand, rig) {
    if (hand.heldBalls.length === 0 || hand.pendingRelease) return;
    const pp = this._patternParams();
    const sideSign = hand.sideSign;
    const dy = rig.dy;

    let pTarget;
    let flightT;
    let zRel = BODY.juggleZ - 0.015;
    let isPassBack = false;
    const liveCamActive = Boolean(this._camTracker && this._camTracker.lastLivePacket && (this.simTime - (this._camTracker.lastLiveSimTime ?? -10) < 0.45));
    if ((this.passBackMode || liveCamActive) && !this.cascadeMode && pp.n < 3) {
      pTarget = v3(sideSign * 0.12, 1.22 + dy, 1.52);
      flightT = 0.56;
      isPassBack = true;
    } else if (pp.isFountain) {
      // Чётное число мячей (4, 6, 8) — асинхронный фонтан «изнутри наружу» с разведением восходящей и нисходящей ветвей >8.6 см
      const zFount = pp.n >= 6 ? 0.050 : 0.030;
      const xOutFount = pp.n >= 6 ? 0.318 : 0.282;
      zRel = BODY.juggleZ - zFount;
      pTarget = v3(sideSign * xOutFount + rig.shoulderCenter.x * 0.4, BODY.handBaseY + dy + 0.03, BODY.juggleZ + zFount);
      flightT = pp.flightT;
    } else {
      // Нечётный каскад (3, 5, 7) — разведение встречных потоков по Z-коридору и внутренний черпок
      const zSep = sideSign * (pp.n >= 5 ? 0.052 : 0.038);
      zRel = BODY.juggleZ + zSep;
      const xOut = pp.n >= 5 ? 0.265 : 0.215;
      pTarget = v3(-sideSign * xOut + rig.shoulderCenter.x * 0.4, BODY.handBaseY + dy + 0.03, BODY.juggleZ + zSep);
      flightT = pp.flightT;
    }

    const xInRel = pp.isFountain ? (pp.n >= 6 ? 0.092 : 0.118) : (pp.n >= 4 ? 0.118 : 0.145);
    const releasePalm = v3(
      sideSign * xInRel + rig.shoulderCenter.x * 0.5,
      BODY.handBaseY + dy + 0.065,
      zRel
    );
    const releaseBasis = computeHandBasis(sideSign, { wristPitch: 0.14, roll: -0.05 });
    const releaseBallPos = ballCenterFromPalm(releasePalm, releaseBasis.basisY);
    const launchVel = this.computeBallisticLaunchVel(releaseBallPos, pTarget, flightT);
    const handReleaseVel = clampVecLen(vScale(launchVel, 0.52), this.skillProfile.vCap);

    const windupDur = pp.windupDur;
    this._planHandMove(hand, releasePalm, handReleaseVel, windupDur, releaseBasis, "release", "БРОСОК");
    hand.pendingRelease = {
      atTime: this.simTime + windupDur,
      launchVel,
      isPassBack,
    };
  }

  _startSiteswapThrow(hand, rig, d, beatIdx, releaseAtTime = null) {
    if (!this._ssState || hand.heldBalls.length === 0 || hand.pendingRelease || d <= 0) return;
    if (hand.heldBalls.length > 1) {
      let bestI = 0;
      let bestBeat = hand.heldBalls[0].nextThrowBeat ?? Infinity;
      for (let i = 1; i < hand.heldBalls.length; i++) {
        const nb = hand.heldBalls[i].nextThrowBeat ?? Infinity;
        if (nb === beatIdx) { bestI = i; break; }
        if (nb < bestBeat) { bestBeat = nb; bestI = i; }
      }
      if (bestI > 0) {
        const [picked] = hand.heldBalls.splice(bestI, 1);
        hand.heldBalls.unshift(picked);
      }
    }
    const ss = this._ssState;
    const style = ss.spec.style || "siteswap";
    const g = this._siteswapThrowGeometry(hand.handSide, d, beatIdx, rig, style, ss.timing);
    const launchVel = this.computeBallisticLaunchVel(g.pRel, g.pTarget, g.flightT);
    const handReleaseVel = clampVecLen(vScale(launchVel, 0.34), Math.min(2.6, this.skillProfile.vCap));
    const windupDur = releaseAtTime !== null
      ? clamp(releaseAtTime - this.simTime, 0.014, ss.timing.windupDur)
      : ss.timing.windupDur;
    const lbl = (style === "columns" || style === "sync_columns")
      ? "КОЛОННЫ"
      : (d === 1 ? "ПАС 1" : `БРОСОК ${d}`);
    this._planHandMove(hand, g.releasePalm, handReleaseVel, windupDur, g.basis, "release", lbl);
    hand.pendingRelease = {
      atTime: this.simTime + windupDur,
      launchVel,
      pTarget: g.pTarget,
      flightT: g.flightT,
      isPassBack: false,
      omega: g.omega,
      targetHand: g.dstHand,
      nextThrowBeat: beatIdx + d,
      siteswapDigit: d,
    };
  }

  _executePendingRelease(hand) {
    const rel = hand.pendingRelease;
    hand.pendingRelease = null;
    const ball = hand.heldBalls.shift();
    if (!ball) return;

    ball.inHand = false;
    ball.handSide = null;
    ball.selfThrown = true;
    ball.isPassBack = rel.isPassBack;
    ball.targetHand = rel.targetHand ?? null;
    ball.nextThrowBeat = rel.nextThrowBeat ?? null;
    ball.siteswapDigit = rel.siteswapDigit ?? null;
    ball.pos = ballCenterFromPalm(hand.palm, hand.basis.basisY);
    ball.vel = (rel.pTarget && rel.flightT)
      ? this.computeBallisticLaunchVel(ball.pos, rel.pTarget, rel.flightT)
      : { ...rel.launchVel };
    hand.vel = vScale(hand.vel, 0.20);
    hand.seg = null;
    const nAct = this._activeBallCount();
    ball.omega = rel.omega
      ? { ...rel.omega }
      : (rel.isPassBack ? v3(-6, hand.sideSign * 4, 0) : (nAct >= 4 ? v3(2, hand.sideSign * 1.5, 0) : v3(8, hand.sideSign * 4, 0)));
    ball.spawnedAt = this.simTime;
    ball.releasedAt = this.simTime;
    ball.releasedFromHand = hand.handSide;
    ball.history = [{ t: this.simTime, pos: { ...ball.pos }, vel: { ...ball.vel } }];

    hand.fingerCurl = 0.18;
    if (rel.isPassBack) this.stats.passesBack += 1;
    else this.stats.autoThrows += 1;
    this.pulses.push({ type: "release", pos: { ...ball.pos }, bornAt: this.simTime, age: 0 });
    this._lastPlanTime = -1;
  }

  _stepSub(dt) {
    this.simTime += dt;
    const prof = this.skillProfile;
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const restHead = v3(0, BODY.headY + dy, 0.01);

    // 1. Рефлекс Matrix Dodge вокруг сферы головы
    const dodge = computeMatrixDodge(this.balls, this.simTime, restHead, prof);
    this.dodgeState.active = dodge.active;
    this.dodgeState.dodgeX = dodge.dodgeX;
    this.dodgeState.dodgeLean = dodge.dodgeLean;
    this.dodgeState.threatBallId = dodge.threatBallId;
    if (dodge.active && dodge.threatBallId !== null && !this._activeDodgeCounted.has(dodge.threatBallId)) {
      this._activeDodgeCounted.add(dodge.threatBallId);
      this.stats.dodges += 1;
    }
    const kDodge = clamp(dt * (dodge.active ? 19.0 : 8.5), 0, 1);
    this.dodgeState.smoothX += (dodge.dodgeX - this.dodgeState.smoothX) * kDodge;
    this.dodgeState.smoothLean += (dodge.dodgeLean - this.dodgeState.smoothLean) * kDodge;

    const rig = this._computePostureRig();
    this._processFeedQueue(rig);

    // 1b. Тактовый планировщик прямого сайтсвопа (0, 1, 2, >=3, 3r, cols, (4,4))
    if (this._ssState && this.siteswapSpec) {
      const ss = this._ssState;
      if (ss.spec.style === "sync_columns") {
        if (this.simTime >= ss.nextBeatTime - ss.timing.windupDur) {
          for (let hIdx = 0; hIdx < 2; hIdx++) {
            const h = this.hands[hIdx];
            if (h.heldBalls.length > 0 && !h.pendingRelease) {
              this._startSiteswapThrow(h, rig, 4, ss.nextBeatIdx + hIdx, ss.nextBeatTime);
            }
          }
          ss.nextBeatIdx += 2;
          ss.nextBeatTime += ss.timing.beatDt * 2;
        }
      } else {
        while (this.simTime >= ss.nextBeatTime - ss.timing.windupDur) {
          const bIdx = ss.nextBeatIdx;
          const d = ss.seq[bIdx % ss.L];
          if (d === 0) {
            ss.nextBeatIdx += 1;
            ss.nextBeatTime += ss.timing.beatDt;
            continue;
          }
          const h = this.hands[bIdx % 2];
          if (h.heldBalls.length > 0 && !h.pendingRelease) {
            this._startSiteswapThrow(h, rig, d, bIdx, ss.nextBeatTime);
            ss.nextBeatIdx += 1;
            ss.nextBeatTime += ss.timing.beatDt;
          } else if (this.simTime > ss.nextBeatTime + ss.timing.beatDt * 0.65) {
            ss.nextBeatIdx += 1;
            ss.nextBeatTime += ss.timing.beatDt;
          } else {
            break;
          }
        }
      }
    }

    // 2. Перепланирование перехвата (50 Гц или сразу после событий)
    if (this._lastPlanTime < 0 || this.simTime - this._lastPlanTime >= 0.020) {
      this._lastPlanTime = this.simTime;
      const plans = planHandIntercepts(this.balls, this.hands, rig.shoulders, this.simTime, {
        skillProfile: prof,
        sitting: this.sitting,
        maxHandSlots: this.maxHandSlots,
        noiseOffsets: this.noiseOffsets,
      });

      const pp = this._patternParams();
      const autoSustain = !this._ssState && (this.cascadeMode || (!this.passBackMode && pp.n >= 3));
      const liveCamTargets = (!this.cascadeMode && !this._ssState) ? this._getLiveCamHandTargets3D(rig) : null;
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const h = this.hands[hIdx];
        const plan = plans[hIdx];
        const liveTarget = liveCamTargets ? liveCamTargets[hIdx] : null;
        h.assignment = plan;
        if (h.pendingRelease) continue;
        if (this.simTime < h.complianceUntil && !(plan && (plan.needAutoThrow || plan.eta <= 0.18) && plan.eta <= 0.28)) continue;

        if (plan) {
          const dwellReady = autoSustain && (this.simTime - h.dwellSince >= pp.dwellMax);
          const urgentEta = pp.n >= 7 ? 0.20 : (pp.n >= 5 ? 0.28 : 0.42);
          if (autoSustain && plan.needAutoThrow && (plan.eta <= urgentEta || dwellReady)) {
            this._startAutoThrow(h, rig);
          } else if (!plan.needAutoThrow) {
            const cushionVel = clampVecLen(vScale(plan.catchBallVel, 0.42), Math.min(2.2, prof.vCap * 0.6));
            this._planHandMove(h, plan.targetPalm, cushionVel, plan.eta, plan.targetBasis, "anticipate", "ПЕРЕХВАТ");
          }
        } else if (h.heldBalls.length > 0) {
          const dwellAge = this.simTime - h.dwellSince;
          if ((autoSustain && dwellAge >= pp.dwellMax) || (!this._ssState && (this.passBackMode || liveCamTargets !== null) && dwellAge >= 0.30)) {
            this._startAutoThrow(h, rig);
          } else if (!h.seg || h.phase !== "dwell") {
            // Настоящий черпак жонглёра (Scoop): в нижней фазе рука не замирает, а ведёт мяч по дуге снаружи-вниз-внутрь к точке выброса
            const scoopInX = pp.isFountain ? h.sideSign * 0.235 : h.sideSign * 0.155;
            const scoopPalm = v3(scoopInX + rig.shoulderCenter.x * 0.45, BODY.handBaseY + dy - 0.038, BODY.juggleZ);
            const scoopVel = v3((pp.isFountain ? h.sideSign : -h.sideSign) * 0.55, 0.22, 0);
            const basis = computeHandBasis(h.sideSign, { wristPitch: 0.08, roll: 0.04 });
            this._planHandMove(h, scoopPalm, scoopVel, Math.max(0.06, pp.dwellMax * 0.85), basis, "dwell", "ЧЕРПАК");
          }
        } else if (liveTarget) {
          const basis = computeHandBasis(h.sideSign, { wristPitch: 0.05, roll: 0.05 });
          this._planHandMove(h, liveTarget.palm, liveTarget.vel, 0.075, basis, "live", "КАМЕРА 1:1");
        } else if (!h.seg || h.phase === "live") {
          const home = vAdd(this._homePalm(hIdx), v3(rig.shoulderCenter.x * 0.45, 0, 0));
          const basis = computeHandBasis(h.sideSign, { wristPitch: 0.05, roll: 0.06 });
          this._planHandMove(h, home, v3(0, 0, 0), 0.26, basis, "rest", "ГОТОВ");
        }
      }
    }

    // 3. Обновление кинематики рук по закону Minimum-Jerk + 2-звенная IK
    const handIK = [null, null];
    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const h = this.hands[hIdx];
      if (h.seg) {
        const elapsed = this.simTime - h.segStartT;
        const mj = evalMinimumJerk3D(h.seg, elapsed, prof.vCap, prof.aCap);
        const jerkVec = vScale(vSub(mj.acc, h.prevAcc), 1 / dt);
        h.prevAcc = mj.acc;
        h.jerkSqSum += vDot(jerkVec, jerkVec) * dt;
        h.jerkSamples += 1;
        h.palm = mj.pos;
        h.vel = mj.vel;
        h.acc = mj.acc;
        const uBasis = smoothstep(clamp(elapsed / Math.max(0.04, h.seg.T), 0, 1));
        h.basis = blendHandBasis(h.startBasis, h.targetBasis, uBasis);
        if (mj.done) {
          h.vel = { ...h.seg.v1 };
          h.acc = v3(0, 0, 0);
          h.seg = null;
        }
      }

      if (h.pendingRelease && this.simTime >= h.pendingRelease.atTime) {
        this._executePendingRelease(h);
      }

      const targetCurl = h.heldBalls.length > 0 ? 0.84 : (h.phase === "anticipate" ? 0.16 : 0.24);
      h.fingerCurl += (targetCurl - h.fingerCurl) * clamp(dt * 18, 0, 1);

      const wristPos = wristFromPalm(h.palm, h.basis.basisZ);
      handIK[hIdx] = solveArmIK3D(rig.shoulders[hIdx], wristPos, BODY.upperArmLen, BODY.forearmLen, h.sideSign);

      for (let slot = 0; slot < h.heldBalls.length; slot++) {
        const hb = h.heldBalls[slot];
        const slotShift = slot === 0 ? 0 : h.sideSign * 0.036;
        hb.pos = vAdd(ballCenterFromPalm(h.palm, h.basis.basisY), v3(slotShift, 0, slot > 0 ? 0.018 : 0));
        hb.vel = { ...h.vel };
        hb.isApex = false;
      }
    }

    // 4. Интегрирование летящих мячей, столкновения и Catch Gate / Rim Hit
    const chestTop = vAdd(rig.shoulderCenter, v3(0, -0.06, 0));
    const headTop = vAdd(rig.headCenter, v3(0, 0.03, 0));

    for (const b of this.balls) {
      if (b.inHand) continue;
      b.prevVy = b.vel.y;
      const nxt = integrateBallStep(b.pos, b.vel, b.omega, dt);
      b.pos = nxt.pos;
      b.vel = nxt.vel;
      b.spinAngle += Math.max(2.2, vLen(b.omega) * 0.35 + vLen(b.vel) * 0.8) * dt;
      b.isApex = b.prevVy > 0 && b.vel.y <= 0 && b.pos.y > 1.25;
      b.recordState(this.simTime);

      // Столкновение с корпусом, головой (с учётом уклона Нео!) и плечами/предплечьями
      const skipSelfArm = Boolean(b.selfThrown && (this.siteswapSpec || this._activeBallCount() >= 7));
      if (!skipSelfArm) {
        collideSphereCapsule(b, rig.pelvis, chestTop, 0.132, 0.24);
        collideSphereCapsule(b, rig.headCenter, headTop, HEAD_HIT_RADIUS, 0.32);
        for (let hIdx = 0; hIdx < 2; hIdx++) {
          const ik = handIK[hIdx];
          collideSphereCapsule(b, ik.shoulder, ik.elbow, 0.042, 0.25);
          const foreMid = vLerp(ik.elbow, ik.wrist, 0.62);
          collideSphereCapsule(b, ik.elbow, foreMid, 0.035, 0.25);
        }
      }

      // Отскок от пола
      if (b.pos.y <= BALL_RADIUS) {
        b.pos.y = BALL_RADIUS;
        if (b.vel.y < 0) {
          b.vel.y = -b.vel.y * 0.42;
          b.vel.x *= 0.82;
          b.vel.z *= 0.82;
        }
        if (Math.abs(b.vel.y) < 0.22) b.vel.y = 0;
        b.isDroppedOnFloor = true;
        if (!b.countedDrop && !b.isPassBack) {
          b.countedDrop = true;
          this.stats.drops += 1;
        }
      }
    }

    // 5. Парные столкновения мяч-мяч в воздухе (в плотных сайтсвопах / >=7 мячах свои потоки разведены)
    const skipSelfPair = Boolean(this.siteswapSpec || this._activeBallCount() >= 7);
    for (let i = 0; i < this.balls.length; i++) {
      const b1 = this.balls[i];
      if (b1.inHand) continue;
      for (let j = i + 1; j < this.balls.length; j++) {
        const b2 = this.balls[j];
        if (b2.inHand) continue;
        if (skipSelfPair && b1.selfThrown && b2.selfThrown) continue;
        if (collideBallPair(b1, b2, this.ballRestitution)) {
          this._lastPlanTime = -1;
        }
      }
    }

    // 6. Проверка физического захвата Catch Gate + амортизации ИЛИ срыва с пальцев (Rim Hit)
    const cosCone = Math.cos((CATCH_MAX_CONE_DEG * Math.PI) / 180);
    for (const b of this.balls) {
      if (b.inHand || b.isPassBack || b.isDroppedOnFloor) continue;
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const h = this.hands[hIdx];
        if (b.releasedFromHand === hIdx && this.simTime - (b.releasedAt || 0) < 0.13) continue;

        const cupCenter = ballCenterFromPalm(h.palm, h.basis.basisY);
        const dCup = vDist(b.pos, cupCenter);
        const relP = vSub(b.pos, h.palm);
        const localY = vDot(relP, h.basis.basisY);
        const radial = Math.hypot(vDot(relP, h.basis.basisX), vDot(relP, h.basis.basisZ));

        const speed = vLen(b.vel);
        const approachCos = speed > 0.25 ? vDot(vScale(b.vel, -1 / speed), h.basis.basisY) : 1.0;
        const relImpact = vDist(b.vel, h.vel);

        const isZipOne = b.siteswapDigit === 1;
        const catchRad = isZipOne ? CATCH_RADIUS + 0.022 : CATCH_RADIUS;
        const minCos = isZipOne ? -0.35 : cosCone;
        if (dCup <= catchRad && (isZipOne || localY >= -0.008)) {
          if (h.heldBalls.length < this.maxHandSlots && approachCos >= minCos && relImpact <= 12.8) {
            // Успешный захват с уступающей амортизацией (8–11 см гашения импульса!)
            const inVel = { ...b.vel };
            b.inHand = true;
            b.handSide = hIdx;
            b.vel = { ...h.vel };
            h.heldBalls.push(b);
            h.dwellSince = this.simTime;
            h.fingerCurl = 0.85;
            this.stats.catches += 1;
            this.pulses.push({ type: "catch", pos: { ...b.pos }, bornAt: this.simTime, age: 0 });

            const ppCushion = this._patternParams().cushionDur;
            const cushionDisp = clampVecLen(vScale(inVel, ppCushion >= 0.06 ? 0.022 : 0.012), 0.095);
            const cushionPalm = vAdd(h.palm, cushionDisp);
            cushionPalm.y = Math.max(this.sitting ? 0.46 : 0.64, cushionPalm.y);
            this._planHandMove(h, cushionPalm, v3(0, 0, 0), ppCushion, h.basis, "catch", "АМОРТИЗАЦИЯ");
            h.complianceUntil = this.simTime + ppCushion;
            this._lastPlanTime = -1;
            break;
          } else if (this.simTime - b.lastRimHitAt > 0.09) {
            // Рука занята или удар в тыльную сторону кисти -> честный отскок!
            const palmTip = vAdd(h.palm, vScale(h.basis.basisZ, 0.045));
            if (collideSphereCapsule(b, h.palm, palmTip, 0.022, 0.34, h.vel)) {
              b.lastRimHitAt = this.simTime;
              this.stats.rimHits += 1;
              this._lastPlanTime = -1;
            }
          }
        } else if (
          !(isZipOne && h.heldBalls.length < this.maxHandSlots) &&
          radial > 0.052 &&
          radial <= 0.088 &&
          Math.abs(localY) <= BALL_RADIUS + 0.015 &&
          this.simTime - b.lastRimHitAt > 0.09
        ) {
          // Rim Hit: мяч задел кончики пальцев / край ладони и сорвался по касательной
          const rimPt = vAdd(
            h.palm,
            vAdd(
              vScale(h.basis.basisX, clamp(vDot(relP, h.basis.basisX), -0.045, 0.045)),
              vScale(h.basis.basisZ, clamp(vDot(relP, h.basis.basisZ), -0.035, 0.055))
            )
          );
          if (collideSphereCapsule(b, rimPt, rimPt, 0.014, 0.36, h.vel)) {
            b.lastRimHitAt = this.simTime;
            this.stats.rimHits += 1;
            this._lastPlanTime = -1;
          }
        }
      }
    }
    this._recordLiveCloudAndQuality(this.simTime, Math.max(this.coolingWindowSec, this.simTime), rig);
    if (this.reverseTracker && (this._lastReverseUpdateT < 0 || this.simTime - this._lastReverseUpdateT >= 0.010)) {
      this._lastReverseUpdateT = this.simTime;
      this.reverseTracker.update(this.simTime, this.balls, rig.shoulderCenter.x, BODY.shoulderY + dy, { kinematicFallback: false });
    }
  }

  _stepTwinClipHands(frames, targetMaxIdx, clip, fps, xSign, dy) {
    const kin = this._twinKin;
    const endIdx = Math.min(frames.length - 1, targetMaxIdx);
    const maxSpd = this.maxHandSpeed ?? 4.5;
    for (let fi = kin.procIdx + 1; fi <= endIdx; fi++) {
      const fr = frames[fi];
      const tFi = Number(fr.ts_ms ?? (fi * 1000) / fps) * 0.001;
      const fw = Math.max(64, Number(fr.frame_w || (clip && clip.frame_w)) || 1280);
      const fh = Math.max(64, Number(fr.frame_h || (clip && clip.frame_h)) || 720);
      const rSpan = Number(fr.shoulderSpanNorm);
      const shF = Number.isFinite(rSpan) && rSpan >= 0.08 && rSpan <= 0.70 ? clamp(rSpan, 0.08, 0.70) : 0.22;
      const rawPpmF = Math.max(12, shF * fw) / 0.345;
      const effPpmF = kin.refPxPerM > 80 ? clamp(rawPpmF, kin.refPxPerM * 0.92, kin.refPxPerM * 1.15) : rawPpmF;
      const mPerPx = 1.0 / effPpmF;
      const cxF = Number.isFinite(fr.shoulderCenterX) && fr.shoulderCenterX >= 0.05 && fr.shoulderCenterX <= 0.95 ? fr.shoulderCenterX : 0.50;
      const syF = Number.isFinite(fr.shoulderCenterY) && fr.shoulderCenterY >= 0.05 && fr.shoulderCenterY <= 0.85 ? fr.shoulderCenterY : 0.36;
      const to3DF = (nx, ny, zEx = 0) => v3(clamp(xSign * (nx - cxF) * fw * mPerPx, -0.62, 0.62), clamp(BODY.shoulderY + dy - (ny - syF) * fh * mPerPx, 0.35, 2.45), 0.29 + zEx);
      // to3DF уже центрирован относительно середины плеч жонглёра cxF -> ось корпуса Нео строго X = 0!
      const shCenterX = 0;
      const shPos = [v3(shCenterX - BODY.shoulderX, BODY.shoulderY + dy, 0), v3(shCenterX + BODY.shoulderX, BODY.shoulderY + dy, 0)];
      const cvH = fr.hands || {};
      const eR = this._extractHandPalm2D(cvH.right, fw, fh, mPerPx);
      const eL = this._extractHandPalm2D(cvH.left, fw, fh, mPerPx);
      const pR = eR ? { ...eR, p3d: to3DF(eR.x, eR.y, 0.01) } : null;
      const pL = eL ? { ...eL, p3d: to3DF(eL.x, eL.y, 0.01) } : null;
      if (kin.selfieHands === null && pR && pL && Math.abs(pR.p3d.x - pL.p3d.x) > 0.06) kin.selfieHands = pR.p3d.x > pL.p3d.x;
      let cands = [null, null];
      if (kin.selfieHands !== null) {
        cands[0] = kin.selfieHands ? pL : pR;
        cands[1] = kin.selfieHands ? pR : pL;
      } else {
        for (const p of [pR, pL]) if (p) { const s = p.p3d.x <= shCenterX ? 0 : 1; if (!cands[s]) cands[s] = p; }
      }
      if (cands[0] && cands[1] && cands[0].p3d.x > cands[1].p3d.x + 0.06) cands = [null, null];
      const snap = [null, null];
      for (let s = 0; s < 2; s++) {
        const hk = kin.hands[s];
        const oHk = kin.hands[1 - s];
        let cs = cands[s];
        if (cs) {
          if ((s === 0 && cs.p3d.x > shCenterX + 0.16) || (s === 1 && cs.p3d.x < shCenterX - 0.16)) cs = null;
          else if (hk.lastValidPos && oHk.lastValidPos && vDist(cs.p3d, oHk.lastValidPos) + 0.07 < vDist(cs.p3d, hk.lastValidPos)) cs = null;
          else if (hk.lastValidPos && hk.lastValidTSec !== null && tFi > hk.lastValidTSec && hk.missingFrames <= 4) {
            const spdNow = vDist(cs.p3d, hk.lastValidPos) / Math.max(1 / 120, tFi - hk.lastValidTSec);
            if (spdNow > maxSpd) {
              // 1-кадровый lookahead: если на следующем кадре рука остаётся рядом с cs, это реальный быстрый бросок, а не спайк!
              const nxtH = frames[fi + 1] && frames[fi + 1].hands;
              const rawNxt = nxtH ? (kin.selfieHands ? (s === 0 ? nxtH.left : nxtH.right) : (s === 0 ? nxtH.right : nxtH.left)) : null;
              const eNxt = rawNxt ? this._extractHandPalm2D(rawNxt, fw, fh, mPerPx) : null;
              const confirmed = eNxt && vDist(to3DF(eNxt.x, eNxt.y, 0.01), cs.p3d) <= 0.20;
              if (!confirmed) cs = null;
            }
          }
        }
        if (cs) {
          const dtS = Number.isFinite(hk.tSec) ? clamp(tFi - hk.tSec, 1 / 120, 0.12) : (1 / fps);
          if (hk.missingFrames > 8) kin.handFilters[s].reset();
          const in3d = hk.pos && hk.missingFrames > 0 ? vAdd(hk.pos, clampVecLen(vSub(cs.p3d, hk.pos), maxSpd * dtS)) : cs.p3d;
          const sm = kin.handFilters[s].filter(in3d, tFi);
          hk.vel = hk.pos ? clampVecLen(vScale(vSub(sm, hk.pos), 1 / dtS), maxSpd) : v3(0, 0, 0);
          hk.vx2d = hk.last2d ? clamp((cs.x - hk.last2d.x) / dtS, -3.5, 3.5) : 0;
          hk.vy2d = hk.last2d ? clamp((cs.y - hk.last2d.y) / dtS, -3.5, 3.5) : 0;
          hk.pos = sm; hk.rawPalm = cs.p3d; hk.lastValidPos = cs.p3d; hk.lastValidTSec = tFi; hk.tSec = tFi; hk.last2d = { x: cs.x, y: cs.y }; hk.missingFrames = 0;
        } else {
          hk.missingFrames += 1;
          if (hk.pos && hk.missingFrames <= 8) {
            const dtS = Number.isFinite(hk.tSec) ? clamp(tFi - hk.tSec, 0, 0.08) : (1 / fps);
            hk.vel = vScale(hk.vel, 0.72);
            hk.pos = kin.handFilters[s].filter(vAdd(hk.pos, vScale(hk.vel, dtS)), tFi);
            hk.rawPalm = vAdd(hk.rawPalm || hk.pos, vScale(hk.vel, dtS));
            if (hk.last2d) hk.last2d = { x: clamp(hk.last2d.x + (hk.vx2d || 0) * dtS * 0.72, 0.01, 0.99), y: clamp(hk.last2d.y + (hk.vy2d || 0) * dtS * 0.72, 0.02, 0.99) };
            hk.tSec = tFi;
          }
        }
        if (hk.pos && hk.missingFrames <= 6 && hk.last2d) {
          const basis = computeAdaptivePalmBasis(s === 0 ? -1 : 1, null);
          const ik = solveArmIK3D(shPos[s], wristFromPalm(hk.pos, basis.basisZ), BODY.upperArmLen, BODY.forearmLen, s === 0 ? -1 : 1);
          const palm3d = vAdd(ik.wrist, vScale(basis.basisZ, BODY.wristToPalm));
          snap[s] = { tracked: true, x2d: hk.last2d.x, y2d: hk.last2d.y, wx2d: cs ? cs.wristX : hk.last2d.x, wy2d: cs ? cs.wristY : hk.last2d.y, vy3d: hk.vel ? hk.vel.y : 0, rawPalm: hk.rawPalm || hk.pos, palm3d, cup3d: ballCenterFromPalm(palm3d, basis.basisY) };
        }
      }
      kin.frameHands[fi] = { tSec: tFi, fw, fh, mPerPx, to3DF, hands: snap };
      kin.procIdx = fi;
    }
  }

  // Прямой покадровый 1:1 двойник видео (Video -> Matrix 1:1 Twin, play/pause/scrub/Bullet-Time)
  syncVideoTwinAtTime(clip, timeSec, opts = {}) {
    const frames = Array.isArray(clip) ? clip : (clip && Array.isArray(clip.frames) ? clip.frames : []);
    if (frames.length === 0) return null;
    this.twinMode = true;
    const mirror = Boolean(opts.mirror);
    const xSign = mirror ? -1 : 1;
    const fps = Math.max(10, Number(clip && clip.fps) || 30);
    const tMs = Math.max(0, (Number(timeSec) || 0) * 1000);
    let idx = 0;
    while (idx + 1 < frames.length && Number(frames[idx + 1].ts_ms ?? ((idx + 1) * 1000) / fps) <= tMs) idx++;
    const cur = frames[idx];
    const nxt = idx + 1 < frames.length ? frames[idx + 1] : null;
    const t0 = Number(cur.ts_ms ?? (idx * 1000) / fps) * 0.001;
    const t1 = nxt ? Number(nxt.ts_ms ?? ((idx + 1) * 1000) / fps) * 0.001 : t0;
    const dtF = Math.max(1e-4, t1 - t0);
    const alpha = nxt && dtF < 0.25 ? clamp(((Number(timeSec) || 0) - t0) / dtF, 0, 1) : 0;

    this.simTime = Math.max(0, Number(timeSec) || 0);
    const tSec = this.simTime;
    if (!this._twinKin) this._resetTwinKinematicState();
    const tk = this._twinKin;
    if (tk.lastClipRef !== frames || tk.cacheMirror !== mirror || tk.cacheSitting !== this.sitting) {
      this._resetTwinKinematicState();
      this._twinKin.lastClipRef = frames;
      this._twinKin.cacheMirror = mirror;
      this._twinKin.cacheSitting = this.sitting;
      this._twinKin.refPxPerM = computeClipRefPxPerM(frames, clip);
      if (!opts._skipCache) {
        this._twinFullCloudCache = this.buildFullClipCloud4D(clip, { mirror });
        this._twinClipQualityCache = this.evaluateClipQuality(clip, { mirror });
      }
      this.clearCloud4D();
    } else if (tk.lastTimeSec !== null && (tSec < tk.lastTimeSec - 0.04 || tSec - tk.lastTimeSec > 0.35)) {
      tk.ballZFilters.clear();
      tk.ballPosFilters.clear();
      tk.ballMemory.clear();
      tk.shSpanF.reset();
      tk.shCxF.reset();
      tk.shCyF.reset();
      if (tSec < tk.lastTimeSec - 0.04) this.clearCloud4D();
    }
    const kin = this._twinKin;
    kin.lastTimeSec = tSec;

    const fw = Math.max(64, Number(cur.frame_w || (clip && clip.frame_w)) || 1280);
    const fh = Math.max(64, Number(cur.frame_h || (clip && clip.frame_h)) || 720);
    const rawSpan = Number(cur.shoulderSpanNorm);
    const shNorm = Number.isFinite(rawSpan) && rawSpan >= 0.08 && rawSpan <= 0.70
      ? clamp(kin.shSpanF.filter(rawSpan, tSec), 0.08, 0.70)
      : clamp(kin.shValidSpan, 0.08, 0.70);
    kin.shValidSpan = shNorm;
    const rawPpm = Math.max(12, shNorm * fw) / 0.345;
    const effPpm = kin.refPxPerM > 80 ? clamp(rawPpm, kin.refPxPerM * 0.92, kin.refPxPerM * 1.15) : rawPpm;
    const mPerPx = 1.0 / effPpm;
    if (Number.isFinite(cur.shoulderCenterX) && cur.shoulderCenterX >= 0.05 && cur.shoulderCenterX <= 0.95) {
      kin.shValidCx = kin.shCxF.filter(cur.shoulderCenterX, tSec);
    }
    if (Number.isFinite(cur.shoulderCenterY) && cur.shoulderCenterY >= 0.05 && cur.shoulderCenterY <= 0.85) {
      kin.shValidCy = kin.shCyF.filter(cur.shoulderCenterY, tSec);
    }
    const cx = kin.shValidCx;
    const sy = kin.shValidCy;
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const to3D = (nx, ny, zExtra = 0) => v3(
      clamp(xSign * (nx - cx) * fw * mPerPx, -0.62, 0.62),
      clamp(BODY.shoulderY + dy - (ny - sy) * fh * mPerPx, 0.35, 2.45),
      0.29 + zExtra
    );

    // Середина тела жонглёра (cx) уже привязана в to3D к X = 0 — корпус Нео стоит ровно на оси X = 0 без смещения
    this.dodgeState.smoothX = 0;
    this.dodgeState.smoothLean = 0;
    const rig = this._computePostureRig();

    // 1. Мячи 1:1 с субкадровой баллистической интерполяцией + сохранение 2D-координат для Contact-Aware Retargeting
    const nxtMap = new Map();
    if (nxt && Array.isArray(nxt.balls)) {
      for (const nb of nxt.balls) if (nb && Number.isFinite(nb.x) && Number.isFinite(nb.y)) nxtMap.set(nb.track_id ?? nb.id ?? 0, nb);
    }
    const twinBalls = [];
    const ballConfMin = this.ballConfThreshold ?? 0.24;
    for (let k = 0; k < (cur.balls || []).length; k++) {
      const rb = cur.balls[k];
      if (!rb || !Number.isFinite(rb.x) || !Number.isFinite(rb.y) || rb.untracked) continue;
      const bConf = Number(rb.conf ?? rb.score ?? 1.0);
      if (Number.isFinite(bConf) && bConf < ballConfMin) continue;
      const tid = rb.track_id ?? rb.id ?? (k + 1);
      const nb = nxtMap.get(tid);
      const expR = (BALL_RADIUS / 0.41) * shNorm * fw;
      const zRaw0 = Number.isFinite(rb.r_px) && rb.r_px > 2 ? clamp((rb.r_px / Math.max(4, expR) - 1) * 0.08, -0.05, 0.08) : 0;
      if (!kin.ballZFilters.has(tid)) kin.ballZFilters.set(tid, new OneEuroFilter1D(1.5, 2.0));
      const z0 = kin.ballZFilters.get(tid).filter(zRaw0, tSec);
      const p0 = to3D(rb.x, rb.y, z0);
      let pos = p0;
      let vel = v3(0, 0, 0);
      let bx2d = rb.x;
      let by2d = rb.y;
      if (nb && dtF >= 0.005 && dtF <= 0.25 && Math.hypot(nb.x - rb.x, nb.y - rb.y) / dtF < 8.5) {
        const z1 = Number.isFinite(nb.r_px) && nb.r_px > 2 ? clamp((nb.r_px / Math.max(4, expR) - 1) * 0.08, -0.05, 0.08) : z0;
        const p1 = to3D(nb.x, nb.y, z1);
        if (vDist(p1, p0) <= 0.36) {
          vel = vScale(vSub(p1, p0), 1 / dtF);
          vel.y += -0.5 * GRAVITY_Y * dtF * (1 - 2 * alpha);
          const sagY = -0.5 * GRAVITY_Y * dtF * dtF * alpha * (1 - alpha);
          pos = v3(p0.x + (p1.x - p0.x) * alpha, p0.y + (p1.y - p0.y) * alpha + sagY, p0.z + (p1.z - p0.z) * alpha + clamp(vel.x * 0.015, -0.03, 0.03));
          bx2d = rb.x + (nb.x - rb.x) * alpha;
          by2d = rb.y + (nb.y - rb.y) * alpha;
        }
      }
      const bObj = new NeoBall(tid, pos, vel, { color: rb.color || BALL_PALETTE[Math.abs(tid) % BALL_PALETTE.length], selfThrown: true, spawnedAt: 0 });
      bObj.isApex = Boolean(rb.is_apex) || (Math.abs(vel.y) < 0.45 && pos.y > BODY.shoulderY + dy - 0.05);
      bObj.cvPDrop = Number.isFinite(rb.p_drop) ? clamp(Number(rb.p_drop), 0, 1) : null;
      bObj._nx = bx2d;
      bObj._ny = by2d;
      twinBalls.push(bObj);
    }

    // 2. Кисти Нео 1:1 (One-Euro + гейты выбросов/L-R-swap + спокойные кисти + контакт 0–2 см)
    this._stepTwinClipHands(frames, Math.min(frames.length - 1, idx + 1), clip, fps, xSign, dy);
    const snap0 = kin.frameHands[idx]?.hands || [null, null];
    const snap1 = nxt ? (kin.frameHands[idx + 1]?.hands || [null, null]) : [null, null];
    const handAnchors = [null, null];

    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const h = this.hands[hIdx];
      h.heldBalls = []; h.assignment = null; h.pendingRelease = null; h.seg = null;
      const calmBasis = computeAdaptivePalmBasis(h.sideSign, null);
      h.basis = calmBasis;
      const s0 = snap0[hIdx], s1 = snap1[hIdx];
      let nearBall = null, bestScore = Infinity;
      for (const b of twinBalls) {
        if (b.inHand || (hIdx === 0 && b.pos.x > 0.14) || (hIdx === 1 && b.pos.x < -0.14)) continue;
        const lowDist = Math.abs(b.pos.y - (BODY.handBaseY + dy)) + Math.abs(b.pos.x - h.sideSign * 0.20) * 0.6;
        if (b.pos.y < BODY.shoulderY + dy - 0.06 && lowDist < bestScore) { bestScore = lowDist; nearBall = b; }
      }
      let target = s0 ? (s1 ? vLerp(s0.palm3d, s1.palm3d, alpha) : s0.palm3d) : null;
      if (!target) {
        target = nearBall && nearBall.pos.y <= BODY.handBaseY + dy + 0.18
          ? v3(clamp(nearBall.pos.x, -0.38, 0.38), clamp(nearBall.pos.y - BALL_PALM_OFFSET, 0.62 + dy, 1.32 + dy), nearBall.pos.z)
          : vAdd(this._homePalm(hIdx), v3(rig.shoulderCenter.x * 0.5, 0, 0));
      }
      const ik = solveArmIK3D(rig.shoulders[hIdx], wristFromPalm(target, calmBasis.basisZ), BODY.upperArmLen, BODY.forearmLen, h.sideSign);
      h.palm = vAdd(ik.wrist, vScale(calmBasis.basisZ, BODY.wristToPalm));
      const cup3d = ballCenterFromPalm(h.palm, calmBasis.basisY);
      if (s0) {
        const x2d = s1 ? s0.x2d + (s1.x2d - s0.x2d) * alpha : s0.x2d;
        const y2d = s1 ? s0.y2d + (s1.y2d - s0.y2d) * alpha : s0.y2d;
        const vy3d = s1 ? s0.vy3d + (s1.vy3d - s0.vy3d) * alpha : (s0.vy3d || 0);
        const wx2d = s1 ? (s0.wx2d ?? x2d) + ((s1.wx2d ?? s1.x2d) - (s0.wx2d ?? x2d)) * alpha : (s0.wx2d ?? x2d);
        const wy2d = s1 ? (s0.wy2d ?? y2d) + ((s1.wy2d ?? s1.y2d) - (s0.wy2d ?? y2d)) * alpha : (s0.wy2d ?? y2d);
        handAnchors[hIdx] = { x2d, y2d, wx2d, wy2d, vy3d, cup3d, delta3d: vSub(cup3d, to3D(x2d, y2d, 0.01)), nearBall };
      } else if (nearBall && vDist(nearBall.pos, cup3d) <= 0.105 && Math.abs(nearBall.vel.y) < 2.2) {
        nearBall.inHand = true; nearBall.handSide = hIdx; nearBall.pos = { ...cup3d }; h.heldBalls.push(nearBall);
      }
    }

    const seenTids = new Set();
    for (const b of twinBalls) {
      seenTids.add(b.id);
      if (b.isApex) kin.apexTimeByBall.set(b.id, tSec);
      if (!b.inHand) {
        let shift = v3(0, 0, 0), bestH = -1, bestD2d = Infinity;
        for (let hIdx = 0; hIdx < 2; hIdx++) {
          const anc = handAnchors[hIdx];
          if (!anc) continue;
          const dPalm = Math.hypot((b._nx - anc.x2d) * fw, (b._ny - anc.y2d) * fh) * mPerPx;
          const dWrist = Math.hypot((b._nx - anc.wx2d) * fw, (b._ny - anc.wy2d) * fh) * mPerPx;
          const d2dM = Math.min(dPalm, dWrist);
          const wAlign = 1 - smoothstep(clamp((d2dM - 0.06) / 0.20, 0, 1));
          if (wAlign > 0) shift = vAdd(shift, vScale(anc.delta3d, wAlign));
          if (d2dM < bestD2d) { bestD2d = d2dM; bestH = hIdx; }
        }
        b.pos = vAdd(b.pos, shift);
        if (bestH >= 0 && bestD2d <= 0.145) {
          const anc = handAnchors[bestH], h = this.hands[bestH];
          const wDist = 1 - smoothstep(clamp((bestD2d - 0.075) / 0.070, 0, 1));
          const wVel = 1 - smoothstep(clamp((Math.abs(b.vel.y - anc.vy3d) - 1.4) / 1.5, 0, 1));
          const holdW = wDist * wVel;
          if (holdW > 0.02 && h.heldBalls.length < this.maxHandSlots) {
            b.pos = vLerp(b.pos, anc.cup3d, holdW);
            if (holdW >= 0.45) { b.inHand = true; b.handSide = bestH; h.heldBalls.push(b); }
          }
        }
      }
      const prevMem = kin.ballMemory.get(b.id);
      if (prevMem && prevMem.wasHeld && !b.inHand) {
        const dtHold = (tSec - (prevMem.holdStartT ?? tSec)) * 1000;
        if (dtHold >= 55 && dtHold <= 850) kin.dwellDurationsMs.push(dtHold);
        if (vLen(b.vel) >= 1.1) kin.throwSpeeds.push(vLen(b.vel));
      }
      if (!prevMem?.wasHeld && b.inHand && kin.apexTimeByBall.has(b.id)) {
        const rMs = (tSec - kin.apexTimeByBall.get(b.id)) * 1000 * 0.46;
        if (rMs >= 70 && rMs <= 480) kin.reactionLeadMs.push(rMs);
      }
      const nearSide = b.handSide ?? (b.pos.x <= rig.shoulderCenter.x ? 0 : 1);
      kin.ballMemory.set(b.id, {
        lastIdx: idx, lastNy: b._ny, color: b.color, handSide: nearSide,
        wasHeld: b.inHand || b._ny >= 0.80,
        holdStartT: (b.inHand || b._ny >= 0.80) ? (prevMem?.wasHeld && prevMem.holdStartT !== null ? prevMem.holdStartT : tSec) : null,
      });
    }

    // Удержание мяча в нижней дуге черпака (Scoop Dwell Persistence): если мяч скрыт пальцами внизу кадра, он НЕ пропадает, а едет в ладони Нео!
    for (const [tid, mem] of kin.ballMemory.entries()) {
      const gapF = idx - mem.lastIdx;
      if (seenTids.has(tid) || !mem.wasHeld || gapF < 1 || gapF > 18) continue;
      const hIdx = mem.handSide ?? 0;
      const h = this.hands[hIdx];
      if (h.heldBalls.length >= this.maxHandSlots) continue;
      const cup = handAnchors[hIdx]?.cup3d || ballCenterFromPalm(h.palm, h.basis.basisY);
      const carryBall = new NeoBall(tid, cup, v3(0, handAnchors[hIdx]?.vy3d || 0, 0), { color: mem.color, inHand: true, handSide: hIdx, selfThrown: true });
      twinBalls.push(carryBall);
      h.heldBalls.push(carryBall);
    }
    if (kin.lastSampledIdx !== idx) {
      kin.lastSampledIdx = idx;
      kin.totalFramesCount += 1;
      if (twinBalls.length >= 2 && (handAnchors[0] || handAnchors[1])) kin.validFramesCount += 1;
    }

    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const h = this.hands[hIdx];
      const nearBall = handAnchors[hIdx]?.nearBall || null;
      const hasNow = h.heldBalls.length > 0;
      const hadPrev = Boolean(this._twinPrevHandState && this._twinPrevHandState[hIdx]);
      if (hasNow && !hadPrev) this.stats.catches += 1;
      if (!hasNow && hadPrev) this.stats.autoThrows += 1;
      if (this._twinPrevHandState) this._twinPrevHandState[hIdx] = hasNow;
      h.fingerCurl = hasNow ? 0.84 : 0.22;
      h.phase = hasNow ? "dwell" : (nearBall ? "anticipate" : "rest");
      h.phaseLabel = hasNow ? "1:1 В РУКЕ" : (nearBall ? "1:1 СЛЕЖЕНИЕ" : "1:1 СИНХР.");
    }
    this.balls = twinBalls;
    for (const b of twinBalls) {
      if (Number.isFinite(b.id) && b.id >= this._nextBallId) this._nextBallId = Math.floor(b.id) + 1;
    }
    if (this.reverseTracker) {
      this.reverseTracker.update(tSec, twinBalls, rig.shoulderCenter.x, BODY.shoulderY + dy, { kinematicFallback: true });
    }
    const lastFr = frames[frames.length - 1];
    const clipDurSec = Math.max(0.1, Number(lastFr?.ts_ms ?? ((frames.length - 1) * 1000) / fps) * 0.001);
    this._recordLiveCloudAndQuality(tSec, clipDurSec, rig, handAnchors);
    return { frameIdx: idx, totalFrames: frames.length, alpha, packet: cur };
  }

  // Бесшовная передача текущего 1:1 кадра видео живому физическому планировщику Нео
  releaseVideoTwinToPhysics() {
    if (!this.twinMode) return;
    this.twinMode = false;
    this._lastPlanTime = -1;
    const nTotal = this.balls.length;
    const pp = this._patternParams(nTotal);
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const rig = this._computePostureRig();

    const holdDur = pp.dwellMax + pp.windupDur;
    const beatStep = Math.max(0.22, (pp.flightT + holdDur) / Math.max(2, nTotal));
    // Оставляем в руке максимум 1 стартовый мяч (остальные переводим в упорядоченную очередь полёта по ритму Шеннона)
    let startHand = -1;
    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const h = this.hands[hIdx];
      h.complianceUntil = -1;
      h.pendingRelease = null;
      h.seg = null;
      h.vel = v3(0, 0, 0);
      h.acc = v3(0, 0, 0);
      if (h.heldBalls.length > 0 && startHand < 0) {
        startHand = hIdx;
        const keep = h.heldBalls[0];
        const extra = h.heldBalls.slice(1);
        h.heldBalls = [keep];
        h.dwellSince = this.simTime - pp.dwellMax;
        keep.inHand = true;
        keep.handSide = hIdx;
        keep.vel = v3(0, 0, 0);
        keep.pos = ballCenterFromPalm(h.palm, h.basis.basisY);
        keep.spawnedAt = this.simTime;
        for (const eb of extra) {
          eb.inHand = false;
          eb.handSide = null;
          eb.releasedFromHand = hIdx;
          eb.releasedAt = this.simTime;
        }
      } else {
        for (const eb of h.heldBalls) {
          eb.inHand = false;
          eb.handSide = null;
          eb.releasedFromHand = hIdx;
          eb.releasedAt = this.simTime;
        }
        h.heldBalls = [];
        h.dwellSince = this.simTime;
        h.fingerCurl = 0.22;
        h.palm = vAdd(this._homePalm(hIdx), v3(rig.shoulderCenter.x * 0.45, 0, 0));
        h.basis = computeHandBasis(h.sideSign, { wristPitch: 0.05, roll: 0.05 });
      }
    }

    const airborne = this.balls.filter((b) => !b.inHand);
    airborne.sort((a, b) => (a.pos.y + a.vel.y * 0.14) - (b.pos.y + b.vel.y * 0.14));
    const firstCatchHand = startHand >= 0 ? (pp.isFountain ? (1 - startHand) : startHand) : 0;
    const dstSeq = [];
    for (let i = 0; i < airborne.length; i++) {
      dstSeq.push((firstCatchHand + i + (startHand >= 0 && !pp.isFountain ? 1 : 0)) % 2);
    }
    // Для смежных пар противоположных рук избегаем лишнего перекреста слева-направо в момент передачи
    for (let i = 0; i + 1 < airborne.length; i += 2) {
      if (dstSeq[i] !== dstSeq[i + 1]) {
        const wantLeftFirst = dstSeq[i] === 0;
        const isLeftFirst = airborne[i].pos.x <= airborne[i + 1].pos.x;
        if (wantLeftFirst !== isLeftFirst) {
          const tmp = airborne[i];
          airborne[i] = airborne[i + 1];
          airborne[i + 1] = tmp;
        }
      }
    }
    const etaBase = nTotal >= 2
      ? Math.max(0.50, startHand >= 0 ? beatStep * 1.25 : beatStep)
      : 0.42;

    for (let i = 0; i < airborne.length; i++) {
      const b = airborne[i];
      if (Number.isFinite(b.id) && b.id >= this._nextBallId) this._nextBallId = Math.floor(b.id) + 1;
      const dstHand = dstSeq[i];
      const dstSign = dstHand === 0 ? -1 : 1;
      const xCatch = pp.isFountain
        ? dstSign * (nTotal >= 6 ? 0.30 : 0.26)
        : dstSign * (nTotal >= 5 ? 0.25 : 0.215);
      const catchX = xCatch + rig.shoulderCenter.x * 0.4;
      b.pos.x = clamp(b.pos.x, -0.32, 0.32);
      b.pos.y = clamp(b.pos.y, BODY.handBaseY + dy + 0.18, 2.05 + dy);
      const zFount = nTotal >= 6 ? 0.050 : 0.030;
      const zSep = -dstSign * (nTotal >= 5 ? 0.052 : 0.042);
      b.pos.z = BODY.juggleZ + (pp.isFountain ? -zFount : zSep);
      const pCatch = v3(catchX, BODY.handBaseY + dy + 0.03, BODY.juggleZ + (pp.isFountain ? zFount : zSep));
      const eta = etaBase + i * beatStep;
      b.vel = this.computeBallisticLaunchVel(b.pos, pCatch, eta);
      b.omega = v3(2.0, dstSign * 1.5, 0);
      b.selfThrown = true;
      b.isPassBack = false;
      b.isDroppedOnFloor = false;
      b.spawnedAt = this.simTime - 0.08;
      b.history = [{ t: this.simTime, pos: { ...b.pos }, vel: { ...b.vel } }];
    }
    this.cascadeMode = nTotal >= 2;
    this.targetCascadeBalls = nTotal;
  }

  // Продвижение мира на реальное время dtReal с фиксированным подшагом dt = 1/240 с и поддержкой Bullet Time
  step(dtReal) {
    if (this.twinMode) return;
    if (!Number.isFinite(dtReal) || dtReal <= 0) return;
    const clampedReal = Math.min(0.12, dtReal);
    const timeScale = this.bulletTime ? 0.20 : 1.0;
    if (this._hyperState) {
      this._stepHyperCascade(clampedReal * timeScale);
      return;
    }
    this._accumDt += clampedReal * timeScale;

    let guard = 0;
    while (this._accumDt >= NEO_DT && guard < 120) {
      this._stepSub(NEO_DT);
      this._accumDt -= NEO_DT;
      guard++;
    }

    // Старение визуальных колец-вспышек
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i].age = (this.simTime - this.pulses[i].bornAt) / 0.42;
      if (this.pulses[i].age >= 1) this.pulses.splice(i, 1);
    }
  }

  _recordLiveCloudAndQuality(tSec, normDenomSec, rig, handAnchors = null) {
    if (this._lastCloudSampleT > -5 && Math.abs(tSec - this._lastCloudSampleT) < 0.026) return;
    const dtS = this._lastCloudSampleT > -5 ? clamp(tSec - this._lastCloudSampleT, 0.01, 0.25) : (1 / 36);
    this._lastCloudSampleT = tSec;
    const bodyCenterX = rig.shoulderCenter.x;
    const dy = rig.dy;
    const normT = clamp(tSec / Math.max(0.1, normDenomSec), 0, 1);
    const qa = this._liveQuality;
    qa.framesTotal += 1;
    let validBallsInFrame = 0;

    for (const b of this.balls) {
      if (b.isPassBack) continue;
      if (b.isDroppedOnFloor && b.pos.y <= BALL_RADIUS * 1.05 && tSec - (b.floorAtT ?? (b.floorAtT = tSec)) > 0.22) continue;
      const relX = b.pos.x - bodyCenterX;
      const relY = b.pos.y - dy;
      const relZ = b.pos.z;
      const inFrame = isPointInControlFrame(relX, relY, relZ);
      const pt = { relX, relY, relZ, bornAt: tSec, normT, inFrame, trackId: b.id };
      this._cloudCooling.push(pt);
      if (!this.twinMode) {
        if (this._cloudSessionCounter % this._cloudSessionStride === 0) {
          this._cloudSessionFull.push(pt);
          if (this._cloudSessionFull.length >= CLOUD_FULL_CAP * 2) {
            this._cloudSessionFull = this._cloudSessionFull.filter((_, idx) => idx % 2 === 0);
            this._cloudSessionStride *= 2;
          }
        }
        this._cloudSessionCounter += 1;
      }
      validBallsInFrame += 1;
      pushBallQualitySample(qa, b.id, relX, relY, relZ, inFrame, dtS);
    }
    if (this._cloudCooling.length > CLOUD_COOLING_CAP) {
      this._cloudCooling.splice(0, this._cloudCooling.length - CLOUD_COOLING_CAP);
    }
    let anyHandTracked = false;
    for (let s = 0; s < 2; s++) {
      const tracked = this.twinMode ? Boolean(handAnchors && handAnchors[s]) : true;
      if (tracked) {
        anyHandTracked = true;
        const hp = this.hands[s].palm;
        pushHandQualitySample(qa, s, hp.x - bodyCenterX, hp.y - dy, hp.z, dtS);
      }
    }
    if (validBallsInFrame > 0 && (anyHandTracked || !this.twinMode)) qa.framesValid += 1;
  }

  // Формирование кадра, 100% совместимого с Juggler3DScene.render(frame) + телеметрия neoState
  evaluateFrame() {
    const rig = this._computePostureRig();
    const handsOut = [null, null];
    let minEta = null;
    let pDropMax = 0.0;

    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const h = this.hands[hIdx];
      const wrist = wristFromPalm(h.palm, h.basis.basisZ);
      const ik = solveArmIK3D(rig.shoulders[hIdx], wrist, BODY.upperArmLen, BODY.forearmLen, h.sideSign);
      const syncedPalm = vAdd(ik.wrist, vScale(h.basis.basisZ, BODY.wristToPalm));
      if (this.twinMode) h.palm = syncedPalm;
      if (h.assignment && (minEta === null || h.assignment.eta < minEta)) {
        minEta = h.assignment.eta;
      }
      handsOut[hIdx] = {
        shoulder: ik.shoulder,
        elbow: ik.elbow,
        wrist: ik.wrist,
        palm: syncedPalm,
        basis: h.basis,
        elbowDeg: ik.elbowDeg,
        fingerCurl: clamp(h.fingerCurl, 0, 1),
        phase: h.phase,
        phaseLabel: h.phaseLabel,
      };
    }

    // Оценка 21-точечных дуг и калиброванного риска падения P(drop) для летящих мячей
    const assignedBallIds = new Set(
      this.hands.map((h) => h.assignment && h.assignment.ballId).filter((v) => v !== null && v !== undefined)
    );
    let gazeTarget = v3(0, 1.56 + rig.dy, 0.42);
    let nearestZ = Infinity;

    let ballsOut;
    if (this._hyperState) {
      const hyperItems = this._hyperState.sequential
        ? this._hyperState.items.slice(0, this._hyperState.visibleCount)
        : this._hyperState.items;
      ballsOut = hyperItems.map((b) => ({
        id: b.id,
        color: b.color,
        pos: { ...b.pos },
        vel: { ...b.vel },
        inHand: b.inHand,
        handSide: b.handSide,
        isApex: b.isApex,
        spinAngle: b.spinAngle,
        arc: null,
        catchPos: null,
      }));
      gazeTarget = v3(0, Math.min(3.5, this._hyperState.apexHeightM * 0.45), BODY.juggleZ);
    } else {
      ballsOut = this.balls.map((b) => {
        let arc = null;
        let catchPos = null;
        if (!b.inHand && !b.isDroppedOnFloor) {
          if (b.pos.z < nearestZ && !b.isPassBack) {
            nearestZ = b.pos.z;
            gazeTarget = { ...b.pos };
          }
          const assign = this.hands.find((h) => h.assignment && h.assignment.ballId === b.id)?.assignment;
          const horizon = assign ? Math.max(0.12, assign.eta) : 0.65;
          const traj = rolloutBallTrajectory(b.pos, b.vel, b.omega, horizon, horizon / 20);
          if (traj.length >= 2) {
            arc = Array.from({ length: 21 }, (_, k) => {
              const idx = Math.min(traj.length - 1, k);
              return traj[idx].pos;
            });
          }
          if (assign) catchPos = assign.catchBallPos;
          if (this.twinMode) {
            if (Number.isFinite(b.cvPDrop)) {
              pDropMax = Math.max(pDropMax, b.cvPDrop);
            } else if (b.pos.y < BODY.handBaseY + rig.dy - 0.16 && b.vel.y < -0.5) {
              pDropMax = Math.max(pDropMax, 0.75);
            }
          } else if (!b.isPassBack && !assignedBallIds.has(b.id) && b.vel.y < 0.8) {
            pDropMax = Math.max(pDropMax, 0.86);
          } else if (assign) {
            const margin = clamp((assign.cost - 1.2) * 0.14, 0.02, 0.68);
            pDropMax = Math.max(pDropMax, margin);
          }
        }
        return {
          id: b.id,
          color: b.color,
          pos: { ...b.pos },
          vel: { ...b.vel },
          inHand: b.inHand,
          handSide: b.handSide,
          isApex: b.isApex,
          spinAngle: b.spinAngle,
          arc,
          catchPos,
        };
      });
    }

    const rmsJerk = Math.sqrt(
      (this.hands[0].jerkSqSum + this.hands[1].jerkSqSum) / Math.max(1, this.simTime * 2)
    );

    const bodyCenterX = rig.shoulderCenter.x;
    let activeOutOfFrame = false;
    for (const b of this.balls) {
      if (b.isPassBack || b.isDroppedOnFloor) continue;
      if (!isPointInControlFrame(b.pos.x - bodyCenterX, b.pos.y - rig.dy, b.pos.z)) {
        activeOutOfFrame = true;
        break;
      }
    }
    const winSec = this.coolingWindowSec;
    this._cloudCooling = this._cloudCooling.filter((p) => this.simTime - p.bornAt <= winSec && p.bornAt <= this.simTime + 0.05);
    let cloudPoints = [];
    if (this.cloudMode === "cooling") {
      cloudPoints = this._cloudCooling.map((p) => ({
        ...p,
        heat: clamp(1 - (this.simTime - p.bornAt) / winSec, 0, 1),
      }));
    } else if (this.cloudMode === "full") {
      if (this.twinMode && Array.isArray(this._twinFullCloudCache)) {
        cloudPoints = this._twinFullCloudCache;
      } else {
        cloudPoints = uniformCapPoints(this._cloudSessionFull, CLOUD_FULL_CAP).map((p, i, arr) => ({
          ...p,
          normT: arr.length > 1 ? i / (arr.length - 1) : 0,
          heat: 1.0,
        }));
      }
    }
    const trickScore = (this.twinMode && this.cloudMode === "full" && this._twinClipQualityCache)
      ? this._twinClipQualityCache
      : finalizeQualityScore(this._liveQuality);

    const activeN = this._hyperState ? this._hyperState.n : this._activeBallCount();
    const patName = this.twinMode
      ? "1:1-VIDEO-TWIN"
      : (this._hyperState
        ? `${activeN}-BALL-HYPER-CASCADE`
        : (this.siteswapSpec
          ? `SITESWAP-${this.siteswapSpec.canonical.toUpperCase()}`
          : (this.cascadeMode || activeN >= 3 ? `${activeN}-BALL-${activeN % 2 === 0 && activeN >= 4 ? "FOUNTAIN" : "CASCADE"}` : "FREE-INTERCEPT")));
    let apexHeightM = 2.0 + rig.dy;
    if (this._hyperState) {
      apexHeightM = this._hyperState.apexHeightM;
    } else if (this.siteswapSpec && this._ssState) {
      const maxD = Math.max(3, ...(this._ssState.seq || [3]));
      const ftMax = (maxD - 0.58) * this._ssState.timing.beatDt;
      apexHeightM = BODY.handBaseY + rig.dy + 0.125 * Math.abs(GRAVITY_Y) * ftMax * ftMax;
    } else if (activeN >= 4) {
      const pp = this._patternParams(activeN);
      apexHeightM = BODY.handBaseY + rig.dy + 0.125 * Math.abs(GRAVITY_Y) * pp.flightT * pp.flightT;
    } else {
      for (const b of ballsOut) if (b.pos.y > apexHeightM) apexHeightM = b.pos.y;
    }
    const siteswapRec = this._hyperState
      ? {
          pattern: String(this._hyperState.n),
          canonical: String(this._hyperState.n),
          trickLabel: `${this._hyperState.n} · Гипер-каскад`,
          sequence: [this._hyperState.n],
          tape: String(this._hyperState.n),
          estimatedBalls: this._hyperState.n,
          beatMs: Math.round((this._hyperState.flightT / Math.max(1, this._hyperState.n)) * 1000),
          confidence: 100,
        }
      : (this.reverseTracker ? this.reverseTracker.snapshot() : null);
    let maxBallSpd = 0;
    const spdList = this._hyperState
      ? (this._hyperState.sequential ? this._hyperState.items.slice(0, this._hyperState.visibleCount) : this._hyperState.items)
      : this.balls;
    const spdLim = this._hyperState ? Math.min(24, spdList.length) : spdList.length;
    for (let i = 0; i < spdLim; i++) {
      const b = spdList[i];
      if (!b.inHand) maxBallSpd = Math.max(maxBallSpd, vLen(b.vel));
    }
    return {
      stepCode: "MATRIX",
      pattern: patName,
      hyperCascade: Boolean(this._hyperState),
      apexHeightM: Math.round(apexHeightM * 100) / 100,
      siteswapRec,
      bpm: this.bulletTime ? 24 : 120,
      sitting: this.sitting,
      seatOffsetY: rig.dy,
      bodyCenterX,
      controlFrame: CONTROL_FRAME,
      showControlFrame: this.showControlFrame,
      cloud4d: {
        mode: this.cloudMode,
        coolingWindowSec: winSec,
        showControlFrame: this.showControlFrame,
        controlFrame: CONTROL_FRAME,
        activeOutOfFrame,
        points: cloudPoints,
      },
      trickScore,
      kneeLift: 0,
      clapBlend: 0,
      clapKind: null,
      hands: handsOut,
      balls: ballsOut,
      pulses: this.pulses,
      gazeTarget,
      dropState: {
        active: Math.abs(this.dodgeState.smoothLean) > 0.01 || Math.abs(this.dodgeState.smoothX) > 0.01,
        crouchY: -Math.abs(this.dodgeState.smoothX) * 0.14,
        torsoLean: this.dodgeState.smoothLean,
        ballPos: null,
        phase: "idle",
      },
      neoState: {
        headDodgeX: this.dodgeState.smoothX,
        dodgeActive: this.dodgeState.active,
        bulletTime: this.bulletTime,
        skill: this.skill,
        minEta,
        pDrop: Math.round(pDropMax * 100),
        rmsJerk: Math.round(rmsJerk * 10) / 10,
        ballSpeedCur: Math.round(maxBallSpd * 100) / 100,
        lastThrowSpeed: this._twinKin?.throwSpeeds?.length
          ? Math.round(this._twinKin.throwSpeeds[this._twinKin.throwSpeeds.length - 1] * 100) / 100
          : Math.round(maxBallSpd * 100) / 100,
        dwellMs: this._twinKin?.dwellDurationsMs?.length
          ? Math.round(this._twinKin.dwellDurationsMs.slice(-6).reduce((a, c) => a + c, 0) / Math.min(6, this._twinKin.dwellDurationsMs.length))
          : Math.round(this._patternParams().dwellMax * 1000),
        humanReactionMs: this._twinKin?.reactionLeadMs?.length
          ? Math.round(this._twinKin.reactionLeadMs.slice(-6).reduce((a, c) => a + c, 0) / Math.min(6, this._twinKin.reactionLeadMs.length))
          : Math.round((this.skillProfile?.tauVis || 0.015) * 1000),
        throwsPerMin: this.simTime > 0.4 ? Math.round(((this.stats.autoThrows + this.stats.throws) / this.simTime) * 60) : 0,
        cvQualityPct: this._twinKin?.totalFramesCount > 0
          ? Math.round((this._twinKin.validFramesCount / this._twinKin.totalFramesCount) * 100)
          : 100,
        bodyCenterX,
        apexHeightM: Math.round(apexHeightM * 100) / 100,
        hyperCascade: Boolean(this._hyperState),
        siteswapActive: this.siteswapSpec ? this.siteswapSpec.canonical : null,
        siteswapRec,
        trickScore,
        stats: { ...this.stats },
      },
    };
  }
}

// ==================== T-82: 4D-облако, Рамка ровности X = 0 и комбо-оценка трюка ====================
function createQualityAccumulator() {
  return {
    framesTotal: 0,
    framesValid: 0,
    ballSamples: 0,
    inFrameSamples: 0,
    excursions: 0,
    outLateral: 0,
    outHigh: 0,
    outLow: 0,
    outDepth: 0,
    tracks: new Map(),
    ballSides: [[], []],
    hands: [
      { xs: [], ys: [], prevPos: null, prevVel: null, accSqSum: 0, accCount: 0 },
      { xs: [], ys: [], prevPos: null, prevVel: null, accSqSum: 0, accCount: 0 },
    ],
  };
}

function pushBallQualitySample(qa, trackId, relX, relY, relZ, inFrame, dtS) {
  qa.ballSamples += 1;
  if (inFrame) qa.inFrameSamples += 1;
  else {
    if (Math.abs(relX) > CONTROL_FRAME.halfWidth) qa.outLateral += 1;
    else if (relY > CONTROL_FRAME.yMax) qa.outHigh += 1;
    else if (relY < CONTROL_FRAME.yMin) qa.outLow += 1;
    else qa.outDepth += 1;
  }
  qa.ballSides[relX <= 0 ? 0 : 1].push({ absX: Math.abs(relX), y: relY });
  let tr = qa.tracks.get(trackId);
  if (!tr) {
    tr = { outStreak: 0, outDur: 0, active: false, inStreak: 0 };
    qa.tracks.set(trackId, tr);
  }
  if (!inFrame) {
    tr.outStreak += 1;
    tr.outDur += dtS;
    tr.inStreak = 0;
    if (!tr.active && (tr.outStreak >= 2 || tr.outDur >= 0.058)) {
      tr.active = true;
      qa.excursions += 1;
    }
  } else {
    tr.inStreak += 1;
    if (tr.inStreak >= 2) {
      tr.active = false;
      tr.outStreak = 0;
      tr.outDur = 0;
    }
  }
}

function pushHandQualitySample(qa, side, relX, relY, relZ, dtS) {
  const h = qa.hands[side];
  h.xs.push(relX);
  h.ys.push(relY);
  const pos = v3(relX, relY, relZ);
  if (h.prevPos && dtS >= 0.008 && dtS <= 0.25) {
    const vel = vScale(vSub(pos, h.prevPos), 1 / dtS);
    if (h.prevVel) {
      const acc = vLen(vSub(vel, h.prevVel)) / dtS;
      h.accSqSum += Math.min(acc, 45) * Math.min(acc, 45);
      h.accCount += 1;
    }
    h.prevVel = vel;
  } else {
    h.prevVel = null;
  }
  h.prevPos = pos;
}

function arrStats(arr) {
  if (!arr.length) return { mean: 0, std: 0 };
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const std = Math.sqrt(arr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / arr.length);
  return { mean, std };
}

function uniformCapPoints(arr, cap = CLOUD_FULL_CAP) {
  if (!Array.isArray(arr) || arr.length <= cap) return arr ? arr.slice() : [];
  const out = [];
  for (let i = 0; i < cap; i++) out.push(arr[Math.floor((i * arr.length) / cap)]);
  return out;
}

function finalizeQualityScore(qa) {
  if (!qa || qa.ballSamples === 0) {
    return {
      totalScore: 100, inFramePct: 100, handSymmetryPct: 100, smoothnessPct: 100,
      excursions: 0, penaltyPoints: 0, verdict: "Ожидание бросков на оси 0",
    };
  }
  const inFrameRatio = qa.inFrameSamples / Math.max(1, qa.ballSamples);
  const inFramePct = Math.round(inFrameRatio * 100);
  const hR = qa.hands[0], hL = qa.hands[1];
  let symRatio = 0.90;
  if (hR.xs.length >= 4 && hL.xs.length >= 4) {
    const rx = arrStats(hR.xs.map(Math.abs)), lx = arrStats(hL.xs.map(Math.abs));
    const ry = arrStats(hR.ys), ly = arrStats(hL.ys);
    const sX = clamp(1 - Math.abs(lx.mean - rx.mean) / 0.18, 0, 1);
    const sSp = clamp(1 - Math.abs(lx.std - rx.std) / 0.14, 0, 1);
    const sY = clamp(1 - Math.abs(ly.mean - ry.mean) / 0.18, 0, 1);
    const sAmp = clamp(1 - Math.abs(ly.std - ry.std) / 0.16, 0, 1);
    symRatio = 0.34 * sX + 0.20 * sSp + 0.26 * sY + 0.20 * sAmp;
  } else if ((hR.xs.length >= 6) !== (hL.xs.length >= 6)) {
    symRatio = 0.42;
  } else if (qa.ballSides[0].length >= 2 && qa.ballSides[1].length >= 2) {
    const bR = arrStats(qa.ballSides[0].map((v) => v.absX)), bL = arrStats(qa.ballSides[1].map((v) => v.absX));
    const yR = arrStats(qa.ballSides[0].map((v) => v.y)), yL = arrStats(qa.ballSides[1].map((v) => v.y));
    symRatio = 0.5 * clamp(1 - Math.abs(bL.mean - bR.mean) / 0.20, 0, 1) + 0.5 * clamp(1 - Math.abs(yL.mean - yR.mean) / 0.22, 0, 1);
  }
  const handSymmetryPct = Math.round(clamp(symRatio, 0, 1) * 100);
  const accCnt = hR.accCount + hL.accCount;
  const rmsAcc = accCnt > 0 ? Math.sqrt((hR.accSqSum + hL.accSqSum) / accCnt) : 10.0;
  const jerkRatio = clamp(1 - Math.max(0, rmsAcc - 14.0) / 34.0, 0.25, 1);
  const contRatio = qa.framesTotal > 0 ? clamp(qa.framesValid / qa.framesTotal, 0.35, 1) : 1;
  const smoothnessPct = Math.round((0.58 * jerkRatio + 0.42 * contRatio) * 100);

  const windowNorm = Math.max(1.0, qa.framesTotal / 300);
  const penaltyPoints = qa.excursions > 0
    ? Math.max(1, Math.min(36, Math.round((qa.excursions / windowNorm) * 1.5)))
    : 0;
  const rawScore = 0.45 * inFramePct + 0.35 * handSymmetryPct + 0.20 * smoothnessPct;
  const totalScore = clamp(Math.round(rawScore - penaltyPoints), 0, 100);

  let verdict = "Хороший контроль оси 0 (комбо в рабочей рамке)";
  if (totalScore >= 88 && qa.excursions <= 1 && handSymmetryPct >= 82) {
    verdict = "Эталон оси 0: чистая рамка и ровные руки";
  } else if (qa.excursions >= 2 || inFramePct < 86) {
    const maxOut = Math.max(qa.outLateral, qa.outHigh, qa.outLow, qa.outDepth);
    if (maxOut === qa.outLateral) verdict = `Вылеты по ширине от оси 0 (-${penaltyPoints} б.) — сузьте коридор`;
    else if (maxOut === qa.outHigh) verdict = `Прострелы выше рамки (-${penaltyPoints} б.) — стабилизируйте апекс`;
    else if (maxOut === qa.outLow) verdict = `Низкие подхваты (-${penaltyPoints} б.) — держите черпак выше талии`;
    else verdict = `Вынос мячей из плоскости (-${penaltyPoints} б.) — ближе к груди`;
  } else if (handSymmetryPct < 76) {
    verdict = "Асимметрия рук относительно оси 0 — выровняйте левую и правую дуги";
  } else if (smoothnessPct < 74) {
    verdict = "Резкие рывки кистей — смягчите приём и черпак";
  }
  return { totalScore, inFramePct, handSymmetryPct, smoothnessPct, excursions: qa.excursions, penaltyPoints, verdict };
}

export function buildFullClipCloud4D(clip, opts = {}) {
  const frames = Array.isArray(clip) ? clip : (clip && Array.isArray(clip.frames) ? clip.frames : []);
  if (!frames.length) return [];
  const fps = Math.max(10, Number(clip && clip.fps) || 30);
  const mirror = Boolean(opts.mirror);
  const ballConfThreshold = Number.isFinite(opts.ballConfThreshold) ? opts.ballConfThreshold : 0.24;
  const probe = new NeoMatrixWorld({ ballConfThreshold });
  const rawPts = [];
  const tStart = Number(frames[0]?.ts_ms ?? 0) * 0.001;
  const tEnd = Math.max(tStart + 0.05, Number(frames[frames.length - 1]?.ts_ms ?? ((frames.length - 1) * 1000) / fps) * 0.001);
  for (let i = 0; i < frames.length; i++) {
    const tSec = Number(frames[i].ts_ms ?? (i * 1000) / fps) * 0.001;
    probe.syncVideoTwinAtTime(clip, tSec, { mirror, _skipCache: true });
    const normT = clamp((tSec - tStart) / (tEnd - tStart), 0, 1);
    for (const b of probe.balls) {
      const relX = b.pos.x;
      const relY = b.pos.y;
      const relZ = b.pos.z;
      rawPts.push({ relX, relY, relZ, bornAt: tSec, normT, heat: 1.0, inFrame: isPointInControlFrame(relX, relY, relZ), trackId: b.id });
    }
  }
  return uniformCapPoints(rawPts, opts.maxPoints || CLOUD_FULL_CAP);
}

export function evaluateClipQuality(clip, opts = {}) {
  const frames = Array.isArray(clip) ? clip : (clip && Array.isArray(clip.frames) ? clip.frames : []);
  if (!frames.length) return finalizeQualityScore(null);
  const fps = Math.max(10, Number(clip && clip.fps) || 30);
  const mirror = Boolean(opts.mirror);
  const probe = new NeoMatrixWorld({
    handConfThreshold: opts.handConfThreshold ?? 0.38,
    ballConfThreshold: opts.ballConfThreshold ?? 0.24,
    maxHandSpeed: opts.maxHandSpeed ?? 8.5,
  });
  for (let i = 0; i < frames.length; i++) {
    const tSec = Number(frames[i].ts_ms ?? (i * 1000) / fps) * 0.001;
    probe.syncVideoTwinAtTime(clip, tSec, { mirror, _skipCache: true });
  }
  return finalizeQualityScore(probe._liveQuality);
}

function computeClipRefPxPerM(frames, clip) {
  if (!Array.isArray(frames) || frames.length < 6) return 0;
  const shPpms = [];
  const armPpms = [];
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    if (!fr) continue;
    const fw = Math.max(64, Number(fr.frame_w || (clip && clip.frame_w)) || 1280);
    const fh = Math.max(64, Number(fr.frame_h || (clip && clip.frame_h)) || 720);
    const sp = Number(fr.shoulderSpanNorm);
    if (Number.isFinite(sp) && sp >= 0.08 && sp <= 0.70) {
      shPpms.push((sp * fw) / 0.345);
    }
    const hs = fr.hands;
    if (hs && typeof hs === "object") {
      for (const side of ["left", "right"]) {
        const h = hs[side];
        if (h && Number.isFinite(h.shoulder_x) && Number.isFinite(h.shoulder_y) && Number.isFinite(h.elbow_x) && Number.isFinite(h.elbow_y)) {
          const armPx = Math.hypot((h.elbow_x - h.shoulder_x) * fw, (h.elbow_y - h.shoulder_y) * fh);
          if (armPx > 12) armPpms.push(armPx / 0.295);
        }
      }
    }
  }
  shPpms.sort((a, b) => a - b);
  armPpms.sort((a, b) => a - b);
  const p85Sh = shPpms.length ? shPpms[Math.min(shPpms.length - 1, Math.floor(shPpms.length * 0.85))] : 0;
  const p75Arm = armPpms.length >= 8 ? armPpms[Math.min(armPpms.length - 1, Math.floor(armPpms.length * 0.75))] : 0;
  return Math.max(p85Sh, p75Arm);
}
