// -*- coding: utf-8 -*-
// Чистый 3D биомеханический движок жонглирования для НЕЙРОКУ (T-59)
// Без зависимостей от DOM/Three.js — полностью покрывается юнит-тестами Node.
// Система координат (правосторонняя, метры):
//   +X — влево от тела жонглёра (правая сторона экрана в виде спереди)
//   +Y — вверх от пола (y = 0)
//   +Z — вперёд от груди жонглёра (к зрителю в виде спереди)
//   handSide: 0 = Правая рука (sideSign = -1, -X), 1 = Левая рука (sideSign = +1, +X)

export const BALL_RADIUS = 0.034; // 68 мм — стандартный мяч для жонглирования
export const PALM_HALF_THICK = 0.013; // половина толщины ладони
export const BALL_PALM_OFFSET = BALL_RADIUS + PALM_HALF_THICK; // 0.047 м от центра ладони до центра мяча
export const SOLIDARITY_G = 9.81; // Реальная гравитация для физичного падения мяча на пол (м/с^2)
export const SOLIDARITY_RESTITUTION = 0.42; // Мягкий упругий отскок мяча от пола
export const SOLIDARITY_DROP_LABEL = "🤝 Солидарное падение — спокойно поднимаем!";

export const BODY = {
  pelvisY: 0.94,
  waistY: 1.09,
  chestY: 1.35,
  shoulderY: 1.43,
  shoulderX: 0.205,
  shoulderZ: 0.0,
  neckY: 1.49,
  headY: 1.635,
  eyeY: 1.65,
  upperArmLen: 0.31,
  forearmLen: 0.27,
  wristToPalm: 0.072,
  handBaseY: 1.125,
  juggleZ: 0.355,
  seatDeltaY: -0.34,
};

export const STEP_PROFILES = {
  L1: { defaultPattern: "30020", dwell: 0.72, style: "intro", slowHold: true },
  L2: { defaultPattern: "300", dwell: 0.68, style: "single" },
  L3: { defaultPattern: "300", dwell: 0.64, style: "clap" },
  L4: { defaultPattern: "300", dwell: 0.66, style: "plane_xy" },
  L5: { defaultPattern: "30020", dwell: 0.72, style: "balance" },
  L6: { defaultPattern: "300", dwell: 0.62, style: "transfer" },
  L7: { defaultPattern: "330", dwell: 0.62, style: "two_rhythm" },
  L8: { defaultPattern: "40", dwell: 0.58, style: "two_in_one" },
  L9: { defaultPattern: "333", dwell: 0.58, style: "cascade" },
};

export const BALL_PALETTE = [
  "#f43f5e", "#38bdf8", "#10b981", "#f59e0b", "#a855f7", "#ec4899", "#22d3ee",
];

// ==================== 3D Векторная математика ====================
export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const vAdd = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const vSub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const vScale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const vDot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vCross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const vLen = (a) => Math.hypot(a.x, a.y, a.z);
export const vDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const vNorm = (a) => {
  const l = vLen(a);
  return l > 1e-8 ? { x: a.x / l, y: a.y / l, z: a.z / l } : { x: 0, y: 1, z: 0 };
};
export const vLerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const smoothstep = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

// Кубический C1-сплайн Эрмита (позиция и производная по u in [0, 1])
export function hermite3(p0, m0, p1, m1, u) {
  const t = clamp(u, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const dh00 = 6 * t2 - 6 * t;
  const dh10 = 3 * t2 - 4 * t + 1;
  const dh01 = -6 * t2 + 6 * t;
  const dh11 = 3 * t2 - 2 * t;
  return {
    pos: {
      x: h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
      y: h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
      z: h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
    },
    vel: {
      x: dh00 * p0.x + dh10 * m0.x + dh01 * p1.x + dh11 * m1.x,
      y: dh00 * p0.y + dh10 * m0.y + dh01 * p1.y + dh11 * m1.y,
      z: dh00 * p0.z + dh10 * m0.z + dh01 * p1.z + dh11 * m1.z,
    },
  };
}

// ==================== Валидация Сайтсвопа ====================
export function validateSiteswap(raw) {
  const clean = String(raw || "").trim().replace(/\s+/g, "");
  if (!/^[0-9]{1,8}$/.test(clean)) {
    return { ok: false, reason: "Только цифры 0–9 (от 1 до 8 знаков), например 333, 441, 531" };
  }
  const seq = [...clean].map(Number);
  const sum = seq.reduce((a, b) => a + b, 0);
  if (sum === 0) return { ok: false, reason: "Нужен хотя бы один бросок больше 0" };
  if (sum % seq.length !== 0) {
    return { ok: false, reason: `Сумма цифр (${sum}) не делится на длину (${seq.length}) — нецелое число мячей` };
  }
  const nBalls = sum / seq.length;
  if (nBalls > 7) return { ok: false, reason: `Слишком много мячей (${nBalls}), максимум 7` };
  const landings = new Set();
  for (let i = 0; i < seq.length; i++) {
    const land = (i + seq[i]) % seq.length;
    if (landings.has(land)) {
      return { ok: false, reason: `Коллизия на такте ${land + 1}: два мяча прилетают в одну руку` };
    }
    landings.add(land);
  }
  return { ok: true, seq, nBalls, pattern: clean };
}

// ==================== 3D Обратная кинематика руки (2-bone IK) ====================
export function solveArmIK3D(shoulder, wristTarget, L1, L2, sideSign) {
  const toWrist = vSub(wristTarget, shoulder);
  const distRaw = vLen(toWrist);
  const maxReach = (L1 + L2) * 0.996;
  const minReach = Math.abs(L1 - L2) + 0.025;
  const d = clamp(distRaw, minReach, maxReach);
  const dir = distRaw > 1e-6 ? vScale(toWrist, 1 / distRaw) : v3(0, -1, 0);
  const wrist = distRaw > maxReach || distRaw < minReach ? vAdd(shoulder, vScale(dir, d)) : wristTarget;

  const a = (L1 * L1 + d * d - L2 * L2) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));

  // Физиологический вектор полюса локтя: вниз, слегка назад и слегка наружу от рёбер
  const pole = vNorm(v3(sideSign * 0.24, -0.88, -0.42));
  let bend = vSub(pole, vScale(dir, vDot(pole, dir)));
  if (vLen(bend) < 1e-5) {
    bend = vCross(dir, v3(0, 0, 1));
  }
  bend = vNorm(bend);

  const elbow = vAdd(vAdd(shoulder, vScale(dir, a)), vScale(bend, h));
  const uUpper = vNorm(vSub(shoulder, elbow));
  const uFore = vNorm(vSub(wrist, elbow));
  const elbowDeg = Math.acos(clamp(vDot(uUpper, uFore), -1, 1)) * (180 / Math.PI);

  return { shoulder, elbow, wrist, elbowDeg };
}

// ==================== Ортонормированный базис ладони ====================
// Локальные оси кисти:
//   basisX — поперек ладони (в сторону +X при супинации спереди)
//   basisY — нормаль ладонной поверхности (вверх к мячу при супинации!)
//   basisZ — направление от запястья к кончикам пальцев (вперёд +Z)
export function computeHandBasis(sideSign, { wristPitch = 0, roll = 0, yaw = 0, clapBlend = 0, touchBlend = 0 } = {}) {
  const cp = Math.cos(wristPitch);
  const sp = Math.sin(wristPitch);
  // Базовое направление пальцев: вперёд (+Z), слегка внутрь и с тангажом запястья
  let fwd = vNorm(v3(-sideSign * (0.10 + yaw), sp, cp));
  // Базовая нормаль ладони: вверх (+Y), лёгкий разворот внутрь и крен (roll)
  let up = vNorm(v3(-sideSign * (0.12 - roll), Math.cos(roll), -sp * 0.85));

  if (clapBlend > 0.001) {
    const clapFwd = vNorm(v3(-sideSign * 0.15, 0.35, 0.92));
    const clapUp = vNorm(v3(-sideSign * 0.96, 0.22, 0.12));
    fwd = vNorm(vLerp(fwd, clapFwd, clapBlend));
    up = vNorm(vLerp(up, clapUp, clapBlend));
  }
  if (touchBlend > 0.001) {
    const touchFwd = vNorm(v3(-sideSign * 0.18, -0.58, 0.79));
    const touchUp = vNorm(v3(-sideSign * 0.92, -0.30, -0.22));
    fwd = vNorm(vLerp(fwd, touchFwd, touchBlend));
    up = vNorm(vLerp(up, touchUp, touchBlend));
  }

  let basisX = vCross(up, fwd);
  if (vLen(basisX) < 1e-5) basisX = v3(1, 0, 0);
  basisX = vNorm(basisX);
  const basisY = vNorm(vCross(fwd, basisX));
  const basisZ = fwd;
  return { basisX, basisY, basisZ };
}

export function ballCenterFromPalm(palmPos, basisY) {
  return vAdd(palmPos, vScale(basisY, BALL_PALM_OFFSET));
}

export function wristFromPalm(palmPos, basisZ) {
  return vSub(palmPos, vScale(basisZ, BODY.wristToPalm));
}

// ==================== Эффективная гравитация и якорные точки ====================
export function computeEffectiveGravity(bpm, seq, dwell) {
  const beatDur = 60 / clamp(bpm, 40, 240);
  const tRef = Math.max(0.24, (3 - dwell) * beatDur);
  // При комфортном темпе 150-180 BPM выходит реальная гравитация 9.81 м/с^2;
  // при замедленном реабилитационном темпе 70-120 BPM мягко масштабируется,
  // чтобы апекс 3-броска оставался в естественной зоне (~0.62 м над кистью),
  // а более высокие броски (4, 5) были строго пропорционально выше: h ∝ (T_flight)^2!
  let gEff = Math.min(9.81, Math.max(1.2, (8 * 0.62) / (tRef * tRef)));
  const maxS = Math.max(3, ...seq);
  if (maxS >= 4) {
    const tMax = Math.max(0.3, (maxS - dwell) * beatDur);
    const maxPeak = 0.125 * gEff * tMax * tMax;
    const capPeak = maxS >= 5 ? 1.28 : 0.98;
    if (maxPeak > capPeak) {
      gEff = (8 * capPeak) / (tMax * tMax);
    }
  }
  return { gEff, beatDur };
}

export function getHandAnchor(handSide, kind, opts = {}) {
  // handSide: 0 = Правая (-X), 1 = Левая (+X)
  const sideSign = handSide === 0 ? -1 : 1;
  const dy = opts.sitting ? BODY.seatDeltaY : 0;
  const style = opts.style || "cascade";
  const y0 = BODY.handBaseY + dy;
  const z0 = BODY.juggleZ;

  if (kind === "rest") {
    return {
      palm: v3(sideSign * 0.215, y0 - 0.005, z0 - 0.015),
      basis: computeHandBasis(sideSign, { wristPitch: 0.04, roll: 0.08 }),
    };
  }
  if (kind === "hold") {
    return {
      palm: v3(sideSign * 0.205, y0, z0),
      basis: computeHandBasis(sideSign, { wristPitch: 0.06, roll: 0.02 }),
    };
  }
  if (kind === "clap") {
    return {
      // Реальный контакт ладонь-к-ладони (толщина ладони ~2.1 см => центры на ±1.5 см!)
      palm: v3(sideSign * 0.015, y0 + 0.145, z0 - 0.03),
      basis: computeHandBasis(sideSign, { clapBlend: 1.0 }),
    };
  }
  if (kind === "clap_knee") {
    // Хлопок под поднятым левым коленом (ступень L5)
    const yKneeClap = opts.sitting ? 0.54 : 0.74;
    const zKneeClap = opts.sitting ? 0.29 : 0.25;
    return {
      palm: v3(0.08 + sideSign * 0.015, yKneeClap, zKneeClap),
      basis: computeHandBasis(sideSign, { clapBlend: 1.0 }),
    };
  }
  if (kind === "touch") {
    return {
      // Отчётливое тихое касание внешнего бедра (адаптация 3б)
      palm: v3(sideSign * 0.185, BODY.pelvisY + dy + 0.01, 0.16),
      basis: computeHandBasis(sideSign, { touchBlend: 1.0 }),
    };
  }

  // Для «2 мяча в 1 руке» (L8 / 40) или чётного броска (4): более компактный вертикальный овал
  const isSameHand = style === "two_in_one" || (opts.s != null && opts.s % 2 === 0 && opts.s >= 4);
  const widePlane = style === "plane_xy" ? 1.15 : 1.0;

  if (kind === "catch") {
    const x = sideSign * (isSameHand ? 0.25 : 0.255 * widePlane);
    const y = y0 + 0.004;
    const z = z0 + (isSameHand ? 0.008 : 0.004);
    return {
      palm: v3(x, y, z),
      basis: computeHandBasis(sideSign, { wristPitch: -0.06, roll: -0.08 }),
    };
  }
  // kind === "throw"
  const isZip1 = opts.s === 1;
  const x = sideSign * (isZip1 ? 0.145 : isSameHand ? 0.165 : 0.118 * widePlane);
  const y = y0 + (isZip1 ? 0.005 : 0.034);
  const z = z0 - (isSameHand ? 0.008 : 0.006);
  return {
    palm: v3(x, y, z),
    basis: computeHandBasis(sideSign, { wristPitch: isZip1 ? 0.05 : 0.22, roll: 0.06 }),
  };
}

// ==================== Вспомогательные функции расписания ====================
function mod(n, m) {
  return ((n % m) + m) % m;
}

function dwellForBeat(seq, b, baseDwell) {
  const s = seq[mod(b, seq.length)];
  if (s === 1) return Math.min(baseDwell, 0.44);
  return baseDwell;
}

function blendBasis(a, b, t) {
  const u = clamp(t, 0, 1);
  if (u <= 0) return a;
  if (u >= 1) return b;
  const fwd = vNorm(vLerp(a.basisZ, b.basisZ, u));
  const upRaw = vNorm(vLerp(a.basisY, b.basisY, u));
  let bx = vCross(upRaw, fwd);
  if (vLen(bx) < 1e-5) bx = a.basisX;
  bx = vNorm(bx);
  const by = vNorm(vCross(fwd, bx));
  return { basisX: bx, basisY: by, basisZ: fwd };
}

// ==================== Класс симуляции жонглирования ====================
export class JuggleSimulation {
  constructor(opts = {}) {
    this.stepCode = "L9";
    this.adaptationMode = "standard";
    this.sitting = false;
    this.bpm = 120;
    this.speed = 1.0; // 0.25x, 0.5x, 1.0x
    this.paused = false;
    this.beat = 0;
    this.lastBeatInt = -1;
    this.pattern = "333";
    this.seq = [3, 3, 3];
    this.nBalls = 3;
    this.dwell = 0.58;
    this.style = "cascade";
    this.balls = [];
    this.recentPulses = []; // { type: 'catch'|'release'|'apex'|'drop', pos, color, hand, beat }
    this._emittedEvents = new Set();
    this._drop = null;

    this.configure(opts);
  }

  configure({ stepCode, pattern, bpm, sitting, adaptationMode, resetBeat = false } = {}) {
    if (stepCode && STEP_PROFILES[stepCode]) {
      this.stepCode = stepCode;
      const prof = STEP_PROFILES[stepCode];
      this.dwell = prof.dwell;
      this.style = prof.style;
    }
    if (typeof sitting === "boolean") this.sitting = sitting;
    if (adaptationMode) this.adaptationMode = adaptationMode;
    if (typeof bpm === "number" && Number.isFinite(bpm)) this.bpm = clamp(bpm, 40, 240);

    const targetPattern = pattern || (stepCode && STEP_PROFILES[stepCode]?.defaultPattern);
    if (targetPattern) {
      const v = validateSiteswap(targetPattern);
      if (!v.ok) return v;
      const changed = v.pattern !== this.pattern || resetBeat || this.balls.length !== v.nBalls;
      this.pattern = v.pattern;
      this.seq = v.seq;
      this.nBalls = v.nBalls;
      if (changed) {
        this.beat = 0;
        this.lastBeatInt = -1;
        this.recentPulses = [];
        this._emittedEvents.clear();
        this._drop = null;
        this._initBalls();
      }
      return v;
    }
    return { ok: true, seq: this.seq, nBalls: this.nBalls, pattern: this.pattern };
  }

  _initBalls() {
    const L = this.seq.length;
    const occupied = new Map();
    let nextId = 0;
    this.balls = [];
    const span = Math.max(L * 3, 12);

    for (let b = -span; b < span; b++) {
      const s = this.seq[mod(b, L)];
      if (s === 0) continue;
      let bi;
      if (occupied.has(b)) {
        bi = occupied.get(b);
        occupied.delete(b);
      } else if (nextId < this.nBalls) {
        bi = nextId++;
        this.balls.push({
          id: bi + 1,
          color: BALL_PALETTE[bi % BALL_PALETTE.length],
          throwBeat: b,
          landBeat: b + s,
          s,
          fromHand: mod(b, 2),
          toHand: mod(b + s, 2),
          spinAngle: bi * 1.1,
        });
      } else {
        continue;
      }
      const ball = this.balls[bi];
      if (b <= 0 && b + s > 0) {
        ball.throwBeat = b;
        ball.landBeat = b + s;
        ball.s = s;
        ball.fromHand = mod(b, 2);
        ball.toHand = mod(b + s, 2);
      }
      occupied.set(b + s, bi);
    }
  }

  _anchorOpts(s) {
    return { sitting: this.sitting, style: this.style, s };
  }

  _buildHandEvents(handSide, centerBeat) {
    const L = this.seq.length;
    const base = Math.floor(centerBeat);
    const halfWin = Math.max(L * 2 + 6, 14);
    const events = [];

    for (let b = base - halfWin; b <= base + halfWin; b++) {
      const s = this.seq[mod(b, L)];
      if (s === 0 || s === 2) continue; // 0 = пустой такт, 2 = удержание без броска

      // Событие THROW на руке handSide
      if (mod(b, 2) === handSide) {
        events.push({
          type: "throw",
          time: b,
          beatInt: b,
          s,
          anchor: getHandAnchor(handSide, "throw", this._anchorOpts(s)),
        });
      }

      // Событие CATCH на руке handSide от реального воздушного броска (s != 0 && s != 2)
      const landBeat = b + s;
      if (mod(landBeat, 2) === handSide) {
        const dLand = dwellForBeat(this.seq, landBeat, this.dwell);
        events.push({
          type: "catch",
          time: landBeat - dLand,
          beatInt: landBeat,
          s,
          fromBeat: b,
          anchor: getHandAnchor(handSide, "catch", this._anchorOpts(s)),
        });
      }
    }

    events.sort((a, b) => a.time - b.time);
    return events;
  }

  // Проверка окна хлопка / касания под дугой полёта мяча (L3: перед грудью / бедро; L5: под коленом)
  _midAirActionInfo(beat) {
    if (this.stepCode !== "L3" && this.stepCode !== "L5") return { blend: 0, kneeLift: 0, kind: null };
    const isSilent = this.adaptationMode === "silent_touch";
    const kind = isSilent ? "touch" : (this.stepCode === "L5" ? "clap_knee" : "clap");
    for (const ball of this.balls) {
      if (ball.s === 0 || ball.s === 2) continue;
      const dLand = dwellForBeat(this.seq, ball.landBeat, this.dwell);
      const flight = Math.max(0.25, ball.s - dLand);
      const u = (beat - ball.throwBeat) / flight;
      if (u > 0.14 && u < 0.86) {
        // Колено на L5 поднимается заранее и опускается чуть позже хлопка
        const kneeLift = this.stepCode === "L5"
          ? smoothstep(clamp(Math.sin(((u - 0.14) / 0.72) * Math.PI) * 1.45, 0, 1))
          : 0;
        // Хлопок: чёткое плато контакта ровно в Апексе (u in [0.44, 0.56])!
        let blend = 0;
        if (u >= 0.44 && u <= 0.56) blend = 1.0;
        else if (u > 0.18 && u < 0.44) blend = smoothstep((u - 0.18) / 0.26);
        else if (u > 0.56 && u < 0.82) blend = smoothstep((0.82 - u) / 0.26);
        return { blend, kneeLift, kind };
      }
    }
    return { blend: 0, kneeLift: 0, kind: null };
  }

  evaluateHand(handSide, beat = this.beat) {
    const sideSign = handSide === 0 ? -1 : 1;
    const events = this._buildHandEvents(handSide, beat);
    const restAnchor = getHandAnchor(handSide, "rest", this._anchorOpts(null));
    const holdAnchor = getHandAnchor(handSide, "hold", this._anchorOpts(null));
    const breathe = Math.sin(beat * 0.65 + handSide * 0.4) * 0.0025;

    let prev = null;
    let next = null;
    for (const ev of events) {
      if (ev.time <= beat) prev = ev;
      else { next = ev; break; }
    }

    let palm = vAdd(restAnchor.palm, v3(0, breathe, 0));
    let basis = restAnchor.basis;
    let fingerCurl = 0.36;
    let phase = "rest";
    let phaseLabel = "ОТДЫХ";

    if (!prev || !next) {
      // Рука без бросков (например, левая рука в L8 «2 из 1» или паттерн pure 2)
      const holdingStatic = this.balls.some((b) => b.s === 2 && b.fromHand === handSide);
      if (holdingStatic) {
        palm = vAdd(holdAnchor.palm, v3(0, breathe, 0));
        basis = holdAnchor.basis;
        fingerCurl = 0.78;
        phase = "dwell";
        phaseLabel = "УДЕРЖАНИЕ";
      }
    } else if (prev.type === "catch" && next.type === "throw") {
      // Фаза УДЕРЖАНИЯ / АМОРТИЗАЦИИ / РАЗГОНА (мяч в ладони!)
      const dur = Math.max(0.12, next.time - prev.time);
      const dtSinceCatch = beat - prev.time;
      const dtToThrow = next.time - beat;
      const u = clamp(dtSinceCatch / dur, 0, 1);

      const p0 = prev.anchor.palm;
      const p1 = next.anchor.palm;
      const isCrossThrow = next.s % 2 === 1;
      const launchDirX = isCrossThrow ? -sideSign * 0.22 : -sideSign * 0.06;

      if (dur <= 1.05) {
        const m0 = v3(-sideSign * 0.08 * dur, -0.52 * dur, 0.01);
        const m1 = v3(launchDirX * dur, 0.68 * dur, -0.01);
        palm = hermite3(p0, m0, p1, m1, u).pos;
        basis = blendBasis(prev.anchor.basis, next.anchor.basis, smoothstep(u));
      } else {
        // Длительное удержание (L1/L5 или s=2 в 423/552): мягкий приём -> пауза -> замах
        const tCushion = 0.30;
        const tWindup = 0.44;
        const pMid = vAdd(holdAnchor.palm, v3(0, breathe * 0.6, 0));
        if (dtSinceCatch < tCushion) {
          const w = dtSinceCatch / tCushion;
          palm = hermite3(p0, v3(-sideSign * 0.03, -0.18, 0), pMid, v3(0, 0, 0), w).pos;
          basis = blendBasis(prev.anchor.basis, holdAnchor.basis, smoothstep(w));
        } else if (dtToThrow < tWindup) {
          const w = 1 - dtToThrow / tWindup;
          const mLaunch = v3(launchDirX * tWindup, 0.42, 0);
          palm = hermite3(pMid, v3(0, -0.26, 0), p1, mLaunch, w).pos;
          basis = blendBasis(holdAnchor.basis, next.anchor.basis, smoothstep(w));
        } else {
          palm = pMid;
          basis = holdAnchor.basis;
        }
      }

      // Плавная работа 5 пальцев: открытая чашечка -> мягкий захват -> раскрытие на выпуске
      const tWrap = Math.min(0.15, dur * 0.26);
      const tOpen = Math.min(0.14, dur * 0.24);
      if (dtSinceCatch < tWrap) {
        fingerCurl = 0.26 + 0.58 * smoothstep(dtSinceCatch / tWrap);
        phase = "catch";
        phaseLabel = "ЛОВЛЯ";
      } else if (dtToThrow < tOpen) {
        fingerCurl = 0.84 - 0.70 * smoothstep(1 - dtToThrow / tOpen);
        phase = "release";
        phaseLabel = "ВЫПУСК";
      } else {
        fingerCurl = 0.84;
        phase = "dwell";
        phaseLabel = "УДЕРЖАНИЕ";
      }
    } else if (prev.type === "throw" && next.type === "catch") {
      // ПУСТАЯ РУКА между выпуском и следующей ловлей — БЕЗ слепого цикла!
      const gap = Math.max(0.1, next.time - prev.time);
      const dtAfter = beat - prev.time;
      const dtBefore = next.time - beat;
      const p0 = prev.anchor.palm;
      const p1 = next.anchor.palm;

      if (gap <= 1.55) {
        const u = clamp(dtAfter / gap, 0, 1);
        const m0 = v3(sideSign * 0.06 * gap, 0.24 * gap, 0);
        const m1 = v3(sideSign * 0.04 * gap, -0.10 * gap, 0);
        palm = hermite3(p0, m0, p1, m1, u).pos;
        basis = blendBasis(prev.anchor.basis, next.anchor.basis, smoothstep(u));
        fingerCurl = 0.14 + 0.12 * smoothstep(u);
        if (dtAfter < 0.15) { phase = "release"; phaseLabel = "ВЫПУСК"; }
        else if (dtBefore < 0.30) { phase = "anticipate"; phaseLabel = "ГОТОВНОСТЬ"; }
        else { phase = "return"; phaseLabel = "ВОЗВРАТ"; }
      } else {
        const tFollow = 0.36;
        const tAntic = 0.44;
        const pRest = vAdd(restAnchor.palm, v3(0, breathe, 0));
        if (dtAfter < tFollow) {
          const w = dtAfter / tFollow;
          palm = hermite3(p0, v3(0, 0.16, 0), pRest, v3(0, 0, 0), w).pos;
          basis = blendBasis(prev.anchor.basis, restAnchor.basis, smoothstep(w));
          fingerCurl = 0.14 + 0.22 * smoothstep(w);
          phase = dtAfter < 0.15 ? "release" : "return";
          phaseLabel = dtAfter < 0.15 ? "ВЫПУСК" : "К СТОЙКЕ";
        } else if (dtBefore < tAntic) {
          const w = 1 - dtBefore / tAntic;
          palm = hermite3(pRest, v3(0, 0, 0), p1, v3(0, -0.06, 0), w).pos;
          basis = blendBasis(restAnchor.basis, next.anchor.basis, smoothstep(w));
          fingerCurl = 0.36 - 0.12 * smoothstep(w);
          phase = "anticipate";
          phaseLabel = "ГОТОВНОСТЬ";
        } else {
          palm = pRest;
          basis = restAnchor.basis;
          fingerCurl = 0.36;
          phase = "rest";
          phaseLabel = "ОТДЫХ";
        }

        // Специальное упражнение L3 (хлопок / тихое касание) и L5 (хлопок под поднятым коленом)
        const act = this._midAirActionInfo(beat);
        if (act.blend > 0.01 && dtAfter > 0.14 && dtBefore > 0.28) {
          const actAnchor = getHandAnchor(handSide, act.kind, this._anchorOpts(null));
          palm = vLerp(palm, actAnchor.palm, act.blend);
          basis = blendBasis(basis, actAnchor.basis, act.blend);
          fingerCurl = fingerCurl * (1 - act.blend) + 0.05 * act.blend;
          phase = "clap";
          phaseLabel = act.kind === "touch"
            ? "КАСАНИЕ"
            : (act.kind === "clap_knee" ? "ПОД НОГОЙ" : "ХЛОПОК");
        }
      }
    }

    const dy = this.sitting ? BODY.seatDeltaY : 0;
    const shoulder = v3(sideSign * BODY.shoulderX, BODY.shoulderY + dy, BODY.shoulderZ);
    const wristTarget = wristFromPalm(palm, basis.basisZ);
    const ik = solveArmIK3D(shoulder, wristTarget, BODY.upperArmLen, BODY.forearmLen, sideSign);

    return {
      handSide,
      sideSign,
      shoulder: ik.shoulder,
      elbow: ik.elbow,
      wrist: ik.wrist,
      palm,
      basis,
      elbowDeg: ik.elbowDeg,
      fingerCurl: clamp(fingerCurl, 0, 1),
      phase,
      phaseLabel,
    };
  }

  _advanceBallsToBeat(targetBeat) {
    const L = this.seq.length;
    for (const ball of this.balls) {
      while (targetBeat >= ball.landBeat) {
        const b = ball.landBeat;
        const s = this.seq[mod(b, L)] || 2;
        ball.throwBeat = b;
        ball.landBeat = b + s;
        ball.s = s;
        ball.fromHand = mod(b, 2);
        ball.toHand = mod(b + s, 2);
      }
    }
  }

  _emitPulse(type, pos, color, hand, beat) {
    this.recentPulses.push({ type, pos, color, hand, beat });
    if (this.recentPulses.length > 16) this.recentPulses.shift();
  }

  _idleDropState() {
    return {
      active: false,
      phase: "idle",
      ballId: null,
      ballPos: null,
      progress: 0,
      handSide: null,
      handIndex: null,
      crouchY: 0,
      torsoLean: 0,
      bounces: 0,
      label: "",
    };
  }

  _normalizeDropHand(handSide) {
    if (handSide === 0 || handSide === "R" || handSide === "r" || handSide === "right") return 0;
    if (handSide === 1 || handSide === "L" || handSide === "l" || handSide === "left") return 1;
    return null;
  }

  triggerSolidarityDrop(handSide = null) {
    // Безопасный дебаунс: повторный вызов во время активного падения не сбрасывает физику
    if (this._drop && this._drop.active) {
      return { triggered: false, reason: "already_active", dropState: this._computeDropPose().dropState };
    }
    if (!this.balls.length) {
      return { triggered: false, reason: "no_balls", dropState: this._idleDropState() };
    }

    const base = this._evaluateNormalFrame(this.beat);
    const prefHand = this._normalizeDropHand(handSide);
    let chosenIdx = 0;

    if (prefHand !== null) {
      const sideSign = prefHand === 0 ? -1 : 1;
      const inPref = base.balls.findIndex((b) => b.inHand && b.handSide === prefHand);
      if (inPref >= 0) {
        chosenIdx = inPref;
      } else {
        // Ближайший активный мяч на стороне запрошенной руки
        let bestScore = Infinity;
        for (let i = 0; i < base.balls.length; i++) {
          const b = base.balls[i];
          const sc = Math.abs(b.pos.x - sideSign * 0.22) + (b.inHand ? 0.15 : 0);
          if (sc < bestScore) { bestScore = sc; chosenIdx = i; }
        }
      }
    } else {
      // Предпочитаем самый заметный летящий мяч (иначе первый активный)
      let bestScore = -Infinity;
      for (let i = 0; i < base.balls.length; i++) {
        const b = base.balls[i];
        const sc = (b.inHand ? 0 : 1.0) + b.pos.y * 0.35;
        if (sc > bestScore) { bestScore = sc; chosenIdx = i; }
      }
    }

    const chosen = base.balls[chosenIdx];
    const startHandIdx = prefHand !== null
      ? prefHand
      : (chosen.handSide != null ? chosen.handSide : (chosen.pos.x < 0 ? 0 : 1));
    const sideSign = startHandIdx === 0 ? -1 : 1;

    const startPos = v3(
      clamp(chosen.pos.x, -0.34, 0.34),
      Math.max(BALL_RADIUS + 0.12, chosen.pos.y),
      clamp(chosen.pos.z, 0.26, 0.45)
    );
    const initVel = v3(
      clamp((chosen.vel ? chosen.vel.x * 0.18 : 0) + sideSign * 0.18, -0.45, 0.45),
      clamp(chosen.vel ? chosen.vel.y * 0.15 : -0.15, -0.55, 0.35),
      0.22
    );

    const otherStartPos = {};
    for (const b of base.balls) {
      if (b.id !== chosen.id) otherStartPos[b.id] = { ...b.pos };
    }

    this._drop = {
      active: true,
      phase: "falling",
      ballId: chosen.id,
      ballIdx: chosenIdx,
      pos: startPos,
      vel: initVel,
      spinAngle: chosen.spinAngle || 0,
      bounces: 0,
      elapsed: 0,
      phaseTime: 0,
      pickupHand: startHandIdx,
      pickupDur: 0.44,
      recoverDur: 0.42,
      restPos: { ...startPos },
      startHands: [
        { palm: { ...base.hands[0].palm }, basis: base.hands[0].basis },
        { palm: { ...base.hands[1].palm }, basis: base.hands[1].basis },
      ],
      otherStartPos,
    };

    return { triggered: true, dropState: this._computeDropPose().dropState };
  }

  _advanceSolidarityDrop(dtSec) {
    const ds = this._drop;
    if (!ds || !ds.active || dtSec <= 0) return [];
    const events = [];
    const totalStep = Math.min(0.12, dtSec);
    const subSteps = Math.max(1, Math.ceil(totalStep / 0.004));
    const h = totalStep / subSteps;

    for (let s = 0; s < subSteps; s++) {
      if (!ds.active) break;
      ds.elapsed += h;
      ds.phaseTime += h;

      if (ds.phase === "falling" || ds.phase === "bouncing") {
        ds.vel.y -= SOLIDARITY_G * h;
        ds.pos.x += ds.vel.x * h;
        ds.pos.y += ds.vel.y * h;
        ds.pos.z += ds.vel.z * h;
        ds.spinAngle += (Math.hypot(ds.vel.x, ds.vel.z) * 14 + 3.2) * h;

        // Удерживаем горизонтальный откат в удобной зоне досягаемости перед жонглёром
        if (ds.pos.x < -0.40) { ds.pos.x = -0.40; ds.vel.x = Math.abs(ds.vel.x) * 0.4; }
        if (ds.pos.x > 0.40) { ds.pos.x = 0.40; ds.vel.x = -Math.abs(ds.vel.x) * 0.4; }
        if (ds.pos.z > 0.56) { ds.pos.z = 0.56; ds.vel.z *= 0.35; }
        if (ds.pos.z < 0.28) { ds.pos.z = 0.28; ds.vel.z = Math.abs(ds.vel.z) * 0.35; }

        if (ds.pos.y <= BALL_RADIUS) {
          ds.pos.y = BALL_RADIUS;
          if (ds.vel.y < -0.22 && ds.bounces < 2) {
            ds.vel.y = -ds.vel.y * SOLIDARITY_RESTITUTION;
            ds.vel.x *= 0.72;
            ds.vel.z *= 0.72;
            ds.bounces += 1;
            if (ds.phase === "falling") {
              ds.phase = "bouncing";
              ds.phaseTime = 0;
            }
            this._emitPulse("drop", { ...ds.pos }, "#f59e0b", ds.pickupHand, this.beat);
            events.push({ type: "drop_bounce", bounce: ds.bounces, ballId: ds.ballId, pos: { ...ds.pos } });
          } else {
            // Завершаем 2-й мягкий отскок, мяч спокойно останавливается на полу (y = BALL_RADIUS)
            ds.vel.y = 0;
            ds.vel.x *= Math.pow(0.08, h);
            ds.vel.z *= Math.pow(0.08, h);
            if (ds.bounces >= 2 || ds.elapsed >= 1.15) {
              ds.pos.y = BALL_RADIUS;
              ds.vel = v3(0, 0, 0);
              ds.restPos = { ...ds.pos };
              ds.pickupHand = ds.pos.x < 0 ? 0 : 1;
              ds.phase = "pickup";
              ds.phaseTime = 0;
              events.push({ type: "drop_pickup", ballId: ds.ballId, hand: ds.pickupHand, pos: { ...ds.restPos } });
            }
          }
        } else if (ds.phase === "bouncing" && ds.elapsed >= 1.32) {
          ds.pos.y = BALL_RADIUS;
          ds.vel = v3(0, 0, 0);
          ds.restPos = { ...ds.pos };
          ds.pickupHand = ds.pos.x < 0 ? 0 : 1;
          ds.phase = "pickup";
          ds.phaseTime = 0;
        }
      } else if (ds.phase === "pickup") {
        ds.pos.y = Math.max(BALL_RADIUS, ds.restPos.y);
        if (ds.phaseTime >= ds.pickupDur) {
          ds.phase = "recovering";
          ds.phaseTime = 0;
          events.push({ type: "drop_recover", ballId: ds.ballId, hand: ds.pickupHand });
        }
      } else if (ds.phase === "recovering") {
        if (ds.phaseTime >= ds.recoverDur) {
          ds.active = false;
          this._drop = null;
          events.push({ type: "drop_done", ballId: ds.ballId });
          break;
        }
      }
    }
    return events;
  }

  step(dtMs) {
    if (this.paused || dtMs <= 0) return { beatTicked: false, events: [] };
    if (this._drop && this._drop.active) {
      const dtSec = (dtMs / 1000) * clamp(this.speed || 1, 0.25, 2.0);
      const events = this._advanceSolidarityDrop(dtSec);
      return { beatTicked: false, events };
    }
    const beatsPerSec = (this.bpm / 60) * this.speed; // строго 1:1 с BPM метронома!
    const prevBeat = this.beat;
    this.beat += (dtMs / 1000) * beatsPerSec;
    return this._collectStepEvents(prevBeat, this.beat);
  }

  stepBeats(deltaBeats) {
    if (deltaBeats <= 0) return { beatTicked: false, events: [] };
    if (this._drop && this._drop.active) {
      const dtSec = deltaBeats * (60 / clamp(this.bpm, 40, 240));
      const events = this._advanceSolidarityDrop(dtSec);
      return { beatTicked: false, events };
    }
    const prevBeat = this.beat;
    this.beat += deltaBeats;
    return this._collectStepEvents(prevBeat, this.beat);
  }

  _collectStepEvents(prevBeat, curBeat) {
    const events = [];
    const curInt = Math.floor(curBeat);
    let beatTicked = false;
    if (curInt > this.lastBeatInt) {
      this.lastBeatInt = curInt;
      beatTicked = true;
    }

    const L = this.seq.length;
    // Детектируем точные пересечения событий CATCH и THROW в интервале (prevBeat, curBeat]
    for (const ball of this.balls) {
      if (ball.s !== 0 && ball.s !== 2) {
        const dLand = dwellForBeat(this.seq, ball.landBeat, this.dwell);
        const tCatch = ball.landBeat - dLand;
        // Событие хлопка / тихого касания ровно в момент Апекса (L3 и L5)
        if (this.stepCode === "L3" || this.stepCode === "L5") {
          const tClap = ball.throwBeat + 0.5 * Math.max(0.25, ball.s - dLand);
          const clapKey = `X:${ball.id}:${ball.throwBeat}`;
          if (prevBeat < tClap && curBeat >= tClap && !this._emittedEvents.has(clapKey)) {
            this._emittedEvents.add(clapKey);
            const isSilent = this.adaptationMode === "silent_touch";
            if (isSilent) {
              for (const hs of [0, 1]) {
                const posT = getHandAnchor(hs, "touch", this._anchorOpts(null)).palm;
                this._emitPulse("touch", posT, "#38bdf8", hs, tClap);
              }
              events.push({ type: "touch", beat: tClap });
            } else {
              const k = this.stepCode === "L5" ? "clap_knee" : "clap";
              const pR = getHandAnchor(0, k, this._anchorOpts(null)).palm;
              const pL = getHandAnchor(1, k, this._anchorOpts(null)).palm;
              const mid = vLerp(pR, pL, 0.5);
              this._emitPulse("clap", mid, "#c084fc", null, tClap);
              events.push({ type: "clap", pos: mid, beat: tClap, kind: k });
            }
          }
        }
        const catchKey = `C:${ball.id}:${ball.landBeat}`;
        if (prevBeat < tCatch && curBeat >= tCatch && !this._emittedEvents.has(catchKey)) {
          this._emittedEvents.add(catchKey);
          const cAnc = getHandAnchor(ball.toHand, "catch", this._anchorOpts(ball.s));
          const pos = ballCenterFromPalm(cAnc.palm, cAnc.basis.basisY);
          this._emitPulse("catch", pos, ball.color, ball.toHand, tCatch);
          events.push({ type: "catch", hand: ball.toHand, ballId: ball.id, pos, color: ball.color, beat: tCatch });
        }
      }

      while (curBeat >= ball.landBeat) {
        const b = ball.landBeat;
        const s = this.seq[mod(b, L)] || 2;
        ball.throwBeat = b;
        ball.landBeat = b + s;
        ball.s = s;
        ball.fromHand = mod(b, 2);
        ball.toHand = mod(b + s, 2);
        if (s !== 0 && s !== 2) {
          const throwKey = `T:${ball.id}:${b}`;
          if (!this._emittedEvents.has(throwKey)) {
            this._emittedEvents.add(throwKey);
            const tAnc = getHandAnchor(ball.fromHand, "throw", this._anchorOpts(s));
            const pos = ballCenterFromPalm(tAnc.palm, tAnc.basis.basisY);
            this._emitPulse("release", pos, ball.color, ball.fromHand, b);
            events.push({ type: "throw", hand: ball.fromHand, ballId: ball.id, s, pos, color: ball.color, beat: b });
          }
        }
      }
      // Натуральное лёгкое вращение мяча в полёте
      ball.spinAngle += (curBeat - prevBeat) * 2.2;
    }

    // Чистим старые ключи событий и вспышки старше 1.1 такта
    if (this._emittedEvents.size > 200) this._emittedEvents.clear();
    this.recentPulses = this.recentPulses.filter((p) => curBeat - p.beat < 1.15);

    return { beatTicked, events };
  }

  evaluateBall(ball, beat, hands, grav) {
    const { gEff, beatDur } = grav;
    if (ball.s === 0 || ball.s === 2) {
      const h = hands[ball.fromHand];
      return {
        id: ball.id,
        color: ball.color,
        pos: ballCenterFromPalm(h.palm, h.basis.basisY),
        vel: v3(0, 0, 0),
        inHand: true,
        handSide: ball.fromHand,
        isApex: false,
        u: 0,
        spinAngle: ball.spinAngle,
        arc: null,
      };
    }

    const dLand = dwellForBeat(this.seq, ball.landBeat, this.dwell);
    const tThrow = ball.throwBeat;
    const tCatch = ball.landBeat - dLand;

    if (beat < tThrow) {
      const h = hands[ball.fromHand];
      return {
        id: ball.id, color: ball.color,
        pos: ballCenterFromPalm(h.palm, h.basis.basisY),
        vel: v3(0, 0, 0), inHand: true, handSide: ball.fromHand,
        isApex: false, u: 0, spinAngle: ball.spinAngle, arc: null,
      };
    }
    if (beat >= tCatch) {
      const h = hands[ball.toHand];
      return {
        id: ball.id, color: ball.color,
        pos: ballCenterFromPalm(h.palm, h.basis.basisY),
        vel: v3(0, 0, 0), inHand: true, handSide: ball.toHand,
        isApex: false, u: 1, spinAngle: ball.spinAngle, arc: null,
      };
    }

    const tAnc = getHandAnchor(ball.fromHand, "throw", this._anchorOpts(ball.s));
    const cAnc = getHandAnchor(ball.toHand, "catch", this._anchorOpts(ball.s));
    const p0 = ballCenterFromPalm(tAnc.palm, tAnc.basis.basisY);
    const p1 = ballCenterFromPalm(cAnc.palm, cAnc.basis.basisY);
    const T = Math.max(0.06, (tCatch - tThrow) * beatDur);
    const tau = clamp((beat - tThrow) * beatDur, 0, T);
    const v0x = (p1.x - p0.x) / T;
    const v0z = (p1.z - p0.z) / T;
    const v0y = (p1.y - p0.y + 0.5 * gEff * T * T) / T;

    const pos = v3(
      p0.x + v0x * tau,
      p0.y + v0y * tau - 0.5 * gEff * tau * tau,
      p0.z + v0z * tau
    );
    const vel = v3(v0x, v0y - gEff * tau, v0z);
    const u = tau / T;
    const isApex = Math.abs(vel.y) <= gEff * T * 0.085 && u > 0.22 && u < 0.78;

    // Точки предсказуемой параболы для наглядного 3D-ориентира
    const arc = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const tk = (T * i) / steps;
      arc.push(v3(p0.x + v0x * tk, p0.y + v0y * tk - 0.5 * gEff * tk * tk, p0.z + v0z * tk));
    }

    return {
      id: ball.id, color: ball.color,
      pos, vel, inHand: false, handSide: null,
      isApex, u, spinAngle: ball.spinAngle, arc,
      catchPos: p1, throwPos: p0,
    };
  }

  _evaluateNormalFrame(beat = this.beat) {
    this._advanceBallsToBeat(beat);
    const grav = computeEffectiveGravity(this.bpm, this.seq, this.dwell);
    const handR = this.evaluateHand(0, beat);
    const handL = this.evaluateHand(1, beat);
    const hands = [handR, handL];
    const balls = this.balls.map((b) => this.evaluateBall(b, beat, hands, grav));

    // Взгляд мягко фокусируется на зоне Апекса (наивысший мяч в полёте)
    const dy = this.sitting ? BODY.seatDeltaY : 0;
    let gazeTarget = v3(0, BODY.eyeY + dy + 0.06, BODY.juggleZ);
    let highest = null;
    for (const b of balls) {
      if (!b.inHand && (!highest || b.pos.y > highest.pos.y)) highest = b;
    }
    if (highest) {
      gazeTarget = v3(
        clamp(highest.pos.x * 0.35, -0.18, 0.18),
        clamp(highest.pos.y, BODY.chestY + dy, BODY.headY + dy + 0.55),
        BODY.juggleZ
      );
    }

    const midAct = this._midAirActionInfo(beat);
    return {
      beat,
      pattern: this.pattern,
      stepCode: this.stepCode,
      bpm: this.bpm,
      speed: this.speed,
      paused: this.paused,
      sitting: this.sitting,
      seatOffsetY: dy,
      kneeLift: midAct.kneeLift,
      clapBlend: midAct.blend,
      clapKind: midAct.kind,
      gravity: grav.gEff,
      hands, // [0]=Right, [1]=Left
      balls,
      gazeTarget,
      dropState: this._idleDropState(),
      pulses: this.recentPulses.map((p) => ({ ...p, age: clamp((beat - p.beat) / 0.85, 0, 1) })),
    };
  }

  _computeDropPose() {
    const ds = this._drop;
    if (!ds || !ds.active) return { crouchY: 0, torsoLean: 0, dropState: this._idleDropState() };

    let crouchY = 0;
    let torsoLean = 0;
    let progress = 0;
    const maxCrouch = this.sitting ? 0 : -0.50;
    const maxLean = this.sitting ? 0.64 : 0.76;

    if (ds.phase === "falling" || ds.phase === "bouncing") {
      const f = smoothstep(clamp(ds.elapsed / 0.95, 0, 1));
      crouchY = maxCrouch * 0.12 * f;
      torsoLean = maxLean * 0.24 * f;
      progress = clamp(ds.elapsed / 1.85, 0, 0.56);
    } else if (ds.phase === "pickup") {
      const u = smoothstep(clamp(ds.phaseTime / ds.pickupDur, 0, 1));
      crouchY = maxCrouch * (0.12 + 0.88 * u);
      torsoLean = maxLean * (0.24 + 0.76 * u);
      progress = 0.56 + 0.24 * u;
    } else if (ds.phase === "recovering") {
      const u = smoothstep(clamp(ds.phaseTime / ds.recoverDur, 0, 1));
      crouchY = maxCrouch * (1 - u);
      torsoLean = maxLean * (1 - u);
      progress = 0.80 + 0.20 * u;
    }

    return {
      crouchY,
      torsoLean,
      dropState: {
        active: true,
        phase: ds.phase,
        ballId: ds.ballId,
        ballPos: { x: ds.pos.x, y: Math.max(BALL_RADIUS, ds.pos.y), z: ds.pos.z },
        progress: clamp(progress, 0, 1),
        handSide: ds.pickupHand === 0 ? "R" : "L",
        handIndex: ds.pickupHand,
        crouchY,
        torsoLean,
        bounces: ds.bounces,
        label: SOLIDARITY_DROP_LABEL,
      },
    };
  }

  evaluateFrame(beat = this.beat) {
    const base = this._evaluateNormalFrame(beat);
    const ds = this._drop;
    if (!ds || !ds.active) return base;

    const dy = base.seatOffsetY;
    const { crouchY, torsoLean, dropState } = this._computeDropPose();
    const pickIdx = ds.pickupHand;
    const holdIdx = pickIdx === 0 ? 1 : 0;

    // Сдвинутые плечи с учётом приседа (стоя) и наклона корпуса вперёд (стоя и сидя)
    const pelvisY = BODY.pelvisY + dy + crouchY;
    const shOffY = BODY.shoulderY - BODY.pelvisY;
    const shY = pelvisY + shOffY * Math.cos(torsoLean);
    const shZ = BODY.shoulderZ + shOffY * Math.sin(torsoLean);

    const buildShiftedHand = (hIdx, targetPalm, basis, fingerCurl, phase, phaseLabel) => {
      const sideSign = hIdx === 0 ? -1 : 1;
      const shoulder = v3(sideSign * BODY.shoulderX, shY, shZ);
      const wristTarget = wristFromPalm(targetPalm, basis.basisZ);
      const ik = solveArmIK3D(shoulder, wristTarget, BODY.upperArmLen, BODY.forearmLen, sideSign);
      const palm = vAdd(ik.wrist, vScale(basis.basisZ, BODY.wristToPalm));
      return {
        handSide: hIdx,
        sideSign,
        shoulder: ik.shoulder,
        elbow: ik.elbow,
        wrist: ik.wrist,
        palm,
        basis,
        elbowDeg: ik.elbowDeg,
        fingerCurl: clamp(fingerCurl, 0, 1),
        phase,
        phaseLabel,
      };
    };

    const settleU = smoothstep(clamp(ds.elapsed / 0.28, 0, 1));
    const pickU = ds.phase === "pickup" ? smoothstep(clamp(ds.phaseTime / ds.pickupDur, 0, 1)) : 0;
    const recU = ds.phase === "recovering" ? smoothstep(clamp(ds.phaseTime / ds.recoverDur, 0, 1)) : 0;

    // 1. Вторая рука спокойно придерживает оставшиеся мячи у корпуса (без фантомных бросков!)
    const holdSign = holdIdx === 0 ? -1 : 1;
    const holdCalmPalm = v3(
      holdSign * 0.21,
      Math.max(0.28, BODY.handBaseY + dy + crouchY * 0.85 - Math.sin(torsoLean) * 0.14),
      BODY.juggleZ - 0.04 + Math.sin(torsoLean) * 0.16
    );
    const holdCalmBasis = computeHandBasis(holdSign, { wristPitch: 0.08, roll: 0.06 });
    let hHoldPalm = vLerp(ds.startHands[holdIdx].palm, holdCalmPalm, settleU);
    let hHoldBasis = blendBasis(ds.startHands[holdIdx].basis, holdCalmBasis, settleU);
    let hHoldCurl = 0.80;
    let hHoldPhase = "dwell";
    let hHoldLabel = "ПАУЗА";
    if (ds.phase === "recovering") {
      hHoldPalm = vLerp(holdCalmPalm, base.hands[holdIdx].palm, recU);
      hHoldBasis = blendBasis(holdCalmBasis, base.hands[holdIdx].basis, recU);
      hHoldCurl = 0.80 * (1 - recU) + base.hands[holdIdx].fingerCurl * recU;
      hHoldPhase = recU > 0.7 ? base.hands[holdIdx].phase : "return";
      hHoldLabel = "В РИТМ";
    }

    // 2. Рабочая рука сочувственно провожает, тянется к мячу на полу и плавно поднимает его
    const pickSign = pickIdx === 0 ? -1 : 1;
    const oopsPalm = v3(
      pickSign * 0.23,
      Math.max(0.32, BODY.handBaseY + dy + crouchY * 0.9 - 0.08),
      BODY.juggleZ + 0.04
    );
    const oopsBasis = computeHandBasis(pickSign, { wristPitch: -0.18, roll: -0.05 });
    const floorTargetPalm = v3(
      ds.restPos.x,
      Math.max(BALL_RADIUS + 0.03, ds.restPos.y + BALL_PALM_OFFSET),
      ds.restPos.z
    );
    const reachBasis = computeHandBasis(pickSign, { wristPitch: -0.62, roll: 0.02 });

    let hPickPalm = vLerp(ds.startHands[pickIdx].palm, oopsPalm, settleU);
    let hPickBasis = blendBasis(ds.startHands[pickIdx].basis, oopsBasis, settleU);
    let hPickCurl = 0.20;
    let hPickPhase = "anticipate";
    let hPickLabel = "ПАДЕНИЕ";

    if (ds.phase === "pickup") {
      hPickPalm = vLerp(oopsPalm, floorTargetPalm, pickU);
      hPickBasis = blendBasis(oopsBasis, reachBasis, pickU);
      hPickCurl = pickU > 0.72 ? (0.20 + 0.64 * smoothstep((pickU - 0.72) / 0.28)) : 0.20;
      hPickPhase = "catch";
      hPickLabel = "ПОДЪЁМ";
    } else if (ds.phase === "recovering") {
      hPickPalm = vLerp(floorTargetPalm, base.hands[pickIdx].palm, recU);
      hPickBasis = blendBasis(reachBasis, base.hands[pickIdx].basis, recU);
      hPickCurl = 0.84 * (1 - recU) + base.hands[pickIdx].fingerCurl * recU;
      hPickPhase = recU > 0.75 ? base.hands[pickIdx].phase : "return";
      hPickLabel = "В РИТМ";
    }

    const hands = [null, null];
    hands[holdIdx] = buildShiftedHand(holdIdx, hHoldPalm, hHoldBasis, hHoldCurl, hHoldPhase, hHoldLabel);
    hands[pickIdx] = buildShiftedHand(pickIdx, hPickPalm, hPickBasis, hPickCurl, hPickPhase, hPickLabel);

    // 3. Позиции мячей: упавший мяч строго y >= BALL_RADIUS, остальные спокойно в руке
    let heldCounter = 0;
    const balls = base.balls.map((b) => {
      if (b.id === ds.ballId) {
        let pos;
        let inHand = false;
        let handSide = null;
        if (ds.phase === "falling" || ds.phase === "bouncing") {
          pos = v3(ds.pos.x, Math.max(BALL_RADIUS, ds.pos.y), ds.pos.z);
        } else if (ds.phase === "pickup") {
          const graspT = pickU > 0.85 ? smoothstep((pickU - 0.85) / 0.15) : 0;
          const palmBall = ballCenterFromPalm(hands[pickIdx].palm, hands[pickIdx].basis.basisY);
          const rawPos = vLerp(v3(ds.restPos.x, BALL_RADIUS, ds.restPos.z), palmBall, graspT);
          pos = v3(rawPos.x, Math.max(BALL_RADIUS, rawPos.y), rawPos.z);
          inHand = graspT > 0.5;
          handSide = inHand ? pickIdx : null;
        } else {
          const palmBall = ballCenterFromPalm(hands[pickIdx].palm, hands[pickIdx].basis.basisY);
          const startLift = v3(ds.restPos.x, BALL_RADIUS, ds.restPos.z);
          const liftPos = recU < 0.35
            ? vLerp(startLift, palmBall, smoothstep(recU / 0.35))
            : vLerp(palmBall, b.pos, smoothstep((recU - 0.35) / 0.65));
          pos = v3(liftPos.x, Math.max(BALL_RADIUS, liftPos.y), liftPos.z);
          inHand = true;
          handSide = pickIdx;
        }
        dropState.ballPos = { x: pos.x, y: pos.y, z: pos.z };
        return {
          ...b,
          pos,
          vel: ds.phase === "falling" || ds.phase === "bouncing" ? { ...ds.vel } : v3(0, 0, 0),
          inHand,
          handSide,
          isApex: false,
          spinAngle: ds.spinAngle,
          arc: null,
          isDropped: true,
        };
      }
      // Остальные мячи спокойно пережидают в руке без фантомных бросков
      const slotOffset = (heldCounter++ === 0 ? 0 : holdSign * 0.036);
      const holdBallPos = vAdd(
        ballCenterFromPalm(hands[holdIdx].palm, hands[holdIdx].basis.basisY),
        v3(slotOffset, 0, heldCounter > 1 ? 0.015 : 0)
      );
      const startP = ds.otherStartPos[b.id] || holdBallPos;
      const calmPos = ds.phase === "recovering"
        ? vLerp(holdBallPos, b.pos, recU)
        : vLerp(startP, holdBallPos, settleU);
      return {
        ...b,
        pos: v3(calmPos.x, Math.max(BALL_RADIUS, calmPos.y), calmPos.z),
        vel: v3(0, 0, 0),
        inHand: true,
        handSide: holdIdx,
        isApex: false,
        arc: null,
      };
    });

    // Сочувственный взгляд вниз на упавший мяч, затем плавный возврат в зону Апекса
    const ballGaze = v3(
      clamp(dropState.ballPos.x, -0.35, 0.35),
      Math.max(BALL_RADIUS, dropState.ballPos.y),
      Math.max(0.28, dropState.ballPos.z)
    );
    const gazeTarget = ds.phase === "recovering"
      ? vLerp(ballGaze, base.gazeTarget, recU)
      : ballGaze;

    return {
      ...base,
      kneeLift: 0,
      clapBlend: 0,
      clapKind: null,
      hands,
      balls,
      gazeTarget,
      dropState,
    };
  }
}
