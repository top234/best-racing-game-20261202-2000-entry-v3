// ai.js — the rival drivers. Each one chases a point on the racing line ahead,
// brakes for corners by the curvature it can see coming, never leaves the
// asphalt, and gets a little rubber-banding so the pack stays close all race:
// a rival far ahead eases off, one far behind finds a little extra pace.
import { ROAD_HALF } from './track.js';

// How far ahead (in samples) an AI looks, growing with speed.
function lookAhead(car) {
  return Math.floor(9 + Math.abs(car.speed) * 0.028);
}

// The fastest speed a car can carry through a bend of the given curvature:
// v = sqrt(lateral grip / curvature), clamped to a sensible corner minimum.
function cornerSpeed(def, curv) {
  if (curv < 0.0004) return def.topSpeed;
  const v = Math.sqrt(1500 * def.grip / curv);
  return Math.max(300, Math.min(def.topSpeed, v));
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
  for (let k = 4; k < 44; k++) {
    const s = track.samples[(car.sampleIdx + k) % N];
    maxCurv = Math.max(maxCurv, Math.abs(s.curv));
  }
  const ahead = track.samples[(car.sampleIdx + 26) % N];
  const inside = ahead.curv > 0.0006 ? 1 : ahead.curv < -0.0006 ? -1 : 0;
  const wobble = Math.sin(car.totalProg * 0.004 + car.index * 2.1) * 10;
  const wantOffset = Math.max(-ROAD_HALF + 22, Math.min(ROAD_HALF - 22,
    car.lineOffset * 0.6 + inside * -26 + wobble));
  car.lineOffset = wantOffset;

  const tx = target.x + target.nx * wantOffset;
  const ty = target.y + target.ny * wantOffset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Pace: corner speed ahead, then the rubber-band. skill scales the whole
  // target so the seven rivals spread out but never run away.
  let targetSpeed = cornerSpeed(def, maxCurv) * def.skill;
  const gap = playerTotalProg - car.totalProg; // >0: player ahead of this AI
  if (gap > 500) targetSpeed *= 1.07;       // well behind: chase
  else if (gap > 200) targetSpeed *= 1.03;
  else if (gap < -500) targetSpeed *= 0.93; // well ahead: ease off, pack closes
  else if (gap < -200) targetSpeed *= 0.97;
  if (car.offroad) targetSpeed = Math.min(targetSpeed, 320);

  const speed = Math.hypot(car.vx, car.vy);
  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 60 ? 1 : 0;
  // AI drift: only a touch, on the tightest corners, for visible tyre marks.
  const drift = Math.abs(steer) > 0.85 && speed > 520 && maxCurv > 0.004;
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
