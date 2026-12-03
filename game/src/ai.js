// ai.js — the rival drivers. Each one chases a point on the racing line ahead,
// brakes for corners by the curvature it can see coming, never leaves the
// asphalt, and gets a little rubber-banding so the pack stays close all race:
// a rival far ahead eases off, one far behind finds a little extra pace.
import { ROAD_HALF } from './track.js';

// How far ahead (in samples) an AI looks, growing with speed.
function lookAhead(car) {
  return Math.floor(12 + Math.abs(car.speed) * 0.04);
}

// The fastest speed a car can carry through a bend of the given curvature:
// v = sqrt(lateral grip / curvature), clamped to a sensible corner minimum.
function cornerSpeed(def, curv) {
  if (curv < 0.0004) return def.topSpeed;
  const R = 1 / curv;
  // Two limits: the tyres' lateral grip, and the steering itself — a car
  // turning at turnRate rad/s cannot follow a bend tighter than v/turnRate.
  const gripLimit = Math.sqrt(1500 * def.grip * R);
  const steerLimit = def.turn * 1.0 * R;
  return Math.max(170, Math.min(def.topSpeed, gripLimit, steerLimit));
}

// One AI decision: steer, throttle, brake, drift. playerTotalProg is the
// player's race progress, for the rubber-band.
export function aiInput(track, car, playerTotalProg, rng) {
  const def = car.def;
  const N = track.count;
  const look = lookAhead(car);
  const targetIdx = (car.sampleIdx + look) % N;
  const target = track.samples[targetIdx];

  // Racing line: each driver holds a favourite offset from the centre, eased
  // toward the inside of the next corner, and wobbles a little like a human.
  let maxCurv = 0;
  for (let k = 4; k < 60; k++) {
    const s = track.samples[(car.sampleIdx + k) % N];
    maxCurv = Math.max(maxCurv, Math.abs(s.curv));
  }
  const ahead = track.samples[(car.sampleIdx + 26) % N];
  const inside = ahead.curv > 0.0006 ? 1 : ahead.curv < -0.0006 ? -1 : 0;
  const wobble = Math.sin(car.totalProg * 0.004 + car.index * 2.1) * 6;
  const wantOffset = Math.max(-ROAD_HALF + 22, Math.min(ROAD_HALF - 22,
    car.lineOffset * 0.6 + inside * -18 + wobble));
  car.lineOffset = wantOffset;

  const tx = target.x + target.nx * wantOffset;
  const ty = target.y + target.ny * wantOffset;
  // Steer at the lookahead point, with a gentle gain: a hard gain over-rotates
  // a car that is a little off its line and shoots it across the road.
  // (Pure pursuit was tried and dropped: near a U-turn its angle goes quiet
  // and a spun car never turns back toward the road.)
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 4.0));

  // Pace: corner speed ahead, then the rubber-band. skill scales the whole
  // target so the seven rivals spread out but never run away.
  let targetSpeed = cornerSpeed(def, maxCurv) * 0.92 * (def.skill ?? 1);
  const gap = playerTotalProg - car.totalProg; // >0: player ahead of this AI
  if (gap > 500) targetSpeed *= 1.07;       // well behind: chase
  else if (gap > 200) targetSpeed *= 1.03;
  else if (gap < -500) targetSpeed *= 0.93; // well ahead: ease off, pack closes
  else if (gap < -200) targetSpeed *= 0.97;
  if (car.offroad) targetSpeed = Math.min(targetSpeed, 320);

  const speed = Math.hypot(car.vx, car.vy);
  // Never accelerate hard while the wheel is turned: that is what throws a
  // car wide off the exit. Ease on only once the road straightens.
  if (Math.abs(steer) > 0.6) targetSpeed = Math.min(targetSpeed, speed * 1.02 + 40);
  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 30 ? 1 : 0;
  // No AI drift: sliding halves the grip and throws a car wide off the exit,
  // and the brief is that rivals never leave the asphalt. The player may
  // drift; the rivals stay planted and let their lines do the talking.
  const drift = false;
  return { steer, throttle, brake, drift };
}

// Where a car sits on the grid: two columns behind the start line, staggered.
export function gridSlot(track, slot) {
  const col = slot % 2, row = Math.floor(slot / 2);
  const idx = (((-8 - row * 7) % track.count) + track.count) % track.count;
  const s = track.samples[idx];
  const lateral = col === 0 ? -26 : 26;
  return {
    x: s.x + s.nx * lateral, y: s.y + s.ny * lateral,
    angle: s.ang, sampleIdx: idx,
  };
}
