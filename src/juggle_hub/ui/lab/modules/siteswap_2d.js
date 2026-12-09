/* Математический 2D-валидатор и кинематика сайтсвопов + аналитический 2-joint IK руки. */
import { clamp } from "./cognitive_utils.js";

export function validateSiteswap(raw) {
  const clean = String(raw || "").replace(/[^0-9]/g, "");
  if (!clean.length) return { ok: false, reason: "Введите цифры 0–9 (например 333, 441, 531)" };
  const seq = clean.split("").map(Number);
  const L = seq.length;
  const sum = seq.reduce((a, b) => a + b, 0);
  if (sum % L !== 0) return { ok: false, reason: `Сумма (${sum}) не делится на длину (${L}) — невалидный сайтсвоп` };
  const nBalls = sum / L;
  if (nBalls < 1 || nBalls > 7) return { ok: false, reason: `Число мячей ${nBalls} вне диапазона 1–7` };
  const land = new Set();
  for (let i = 0; i < L; i++) {
    const k = (i + seq[i]) % L;
    if (land.has(k)) return { ok: false, reason: `Коллизия приземления на такте ${k + 1}` };
    land.add(k);
  }
  return { ok: true, pattern: clean, seq, nBalls };
}

export function handPosAtBeat(handSide, beat) {
  const phase = ((beat - handSide) % 2 + 2) % 2;
  const ang = phase * Math.PI;
  const dir = handSide === 0 ? 1 : -1;
  const cx = 0.50 + dir * 0.108;
  const x = cx - dir * 0.038 * Math.cos(ang);
  const y = 0.77 - 0.028 * Math.sin(ang);
  return { x, y };
}

export function solveArmIK(shX, shY, hx, hy, L1, L2, sideDir) {
  const dx = hx - shX;
  const dy = hy - shY;
  const d = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 2, L1 + L2 - 1);
  const base = Math.atan2(dy, dx);
  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const a = Math.acos(cosA);
  const elbowAngle = sideDir < 0 ? base + a : base - a;
  return { x: shX + Math.cos(elbowAngle) * L1, y: shY + Math.sin(elbowAngle) * L1 };
}

export function buildSiteswapOrbits(seq, nBalls) {
  const palette = ["#f43f5e", "#38bdf8", "#10b981", "#f59e0b", "#a855f7", "#ec4899", "#22d3ee"];
  const balls = [];
  const L = seq.length;
  const occupied = new Map();
  let nextId = 0;
  for (let b = -L * 2; b < L * 2; b++) {
    const s = seq[((b % L) + L) % L];
    if (s === 0) continue;
    let bi;
    if (occupied.has(b)) {
      bi = occupied.get(b);
      occupied.delete(b);
    } else if (nextId < nBalls) {
      bi = nextId++;
      balls.push({
        id: bi + 1,
        color: palette[bi % palette.length],
        throwBeat: b,
        landBeat: b + s,
        s,
        fromHand: ((b % 2) + 2) % 2,
        toHand: (((b + s) % 2) + 2) % 2,
      });
    } else continue;
    const ball = balls[bi];
    if (b <= 0 && b + s > 0) {
      ball.throwBeat = b;
      ball.landBeat = b + s;
      ball.s = s;
      ball.fromHand = ((b % 2) + 2) % 2;
      ball.toHand = (((b + s) % 2) + 2) % 2;
    }
    occupied.set(b + s, bi);
  }
  return balls;
}

export function siteswapBallPos(ball, beat, seq, dwell = 0.38, handY = 0.86) {
  const elapsed = beat - ball.throwBeat;
  const s = ball.s;
  if (s <= 2 || elapsed < 0) {
    return { ...handPosAtBeat(ball.fromHand, beat), inHand: true, isApex: false };
  }
  const flightDur = Math.max(0.2, s - dwell);
  const u = elapsed / flightDur;
  if (u >= 1) {
    return { ...handPosAtBeat(ball.toHand, beat), inHand: true, isApex: false };
  }
  const p0 = handPosAtBeat(ball.fromHand, ball.throwBeat);
  const p1 = handPosAtBeat(ball.toHand, ball.landBeat - dwell);
  const x = p0.x + (p1.x - p0.x) * u;
  const maxS = Math.max(3, ...seq);
  const maxFlight = Math.max(2.6, maxS - dwell);
  const relH = Math.pow(flightDur / maxFlight, 1.65);
  const peakLift = clamp(0.14 + relH * (handY - 0.14), 0.12, handY - 0.10);
  const baseY = p0.y + (p1.y - p0.y) * u;
  const y = baseY - 4 * peakLift * u * (1 - u);
  return { x, y, inHand: false, isApex: Math.abs(u - 0.5) < 0.08, u };
}
