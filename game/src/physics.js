// physics.js — arcade car movement shared by the player and the AI: throttle and
// brake, speed-sensitive steering, drift (velocity lags heading when the car is
// thrown sideways), sand slowdown off the asphalt, boost pads, and simple
// bumper-to-bumper shoves between cars.
import { ROAD_HALF } from './track.js';

export const KMH_PER_PXS = 0.31; // display speed: 800 px/s reads as ~248 km/h

// Advance one car one step (dt seconds). input: {steer -1..1, throttle 0..1,
// brake 0..1, drift bool}. fx is a particle hook: (kind, x, y, angle).
export function stepCar(track, car, input, dt, fx) {
  const def = car.def;
  const near = track.nearest(car.x, car.y, car.sampleIdx);
  car.sampleIdx = near.idx;
  car.offroad = near.dist > ROAD_HALF + 4;

  // --- longitudinal: throttle, brake, drag, boost ---
  let maxSpeed = def.topSpeed * (car.offroad ? 0.45 : 1);
  if (car.boostT > 0) { maxSpeed += 260; car.boostT -= dt; }
  const accel = def.accel * (car.offroad ? 0.5 : 1) * input.throttle;
  car.speed += accel * dt;
  if (input.brake > 0) car.speed -= 950 * input.brake * dt;
  if (car.speed < 0) car.speed = Math.max(car.speed, -160); // a little reverse
  // Drag + rolling resistance pull toward the cap.
  car.speed -= car.speed * 0.28 * dt;
  if (car.speed > maxSpeed) car.speed = Math.max(maxSpeed, car.speed - 500 * dt);

  // --- steering: sharper slow, lazier fast; drifting loosens the rear ---
  const speedRatio = Math.min(1, Math.abs(car.speed) / def.topSpeed);
  const steerRate = def.turn * (1.25 - 0.55 * speedRatio) * (input.drift ? 1.35 : 1);
  car.steer = input.steer;
  const turnAmount = car.steer * steerRate * dt * Math.sign(car.speed || 1);
  car.angle += turnAmount * (car.speed < 0 ? -1 : 1);

  // --- velocity follows the heading, with drift lag ---
  const grip = def.grip * (car.offroad ? 0.55 : 1) * (input.drift ? 0.5 : 1);
  const hx = Math.cos(car.angle), hy = Math.sin(car.angle);
  const wantVx = hx * car.speed, wantVy = hy * car.speed;
  const blend = Math.min(1, grip * 6 * dt);
  car.vx += (wantVx - car.vx) * blend;
  car.vy += (wantVy - car.vy) * blend;
  const actualSpeed = Math.hypot(car.vx, car.vy);
  const forward = car.vx * hx + car.vy * hy;
  const lateral = -car.vx * hy + car.vy * hx;
  car.slip = actualSpeed > 60 ? Math.abs(lateral) / actualSpeed : 0;
  car.drifting = car.slip > 0.28 && actualSpeed > 380;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // --- tyre marks, smoke and dust, from the real motion ---
  if (fx) {
    if (car.drifting) {
      fx('smoke', car.x - hx * 14, car.y - hy * 14, car.angle);
      fx('mark', car.x - hx * 16 - hy * 8, car.y - hy * 16 + hx * 8, car.angle);
      fx('mark', car.x - hx * 16 + hy * 8, car.y - hy * 16 - hx * 8, car.angle);
    } else if (car.offroad && actualSpeed > 200) {
      fx('dust', car.x - hx * 14, car.y - hy * 14, car.angle);
    }
    if (car.boostT > 0) fx('boost', car.x - hx * 18, car.y - hy * 18, car.angle);
  }

  // --- boost pads: a glowing strip across the road at fixed lap fractions ---
  for (const pad of track.pads) {
    const dIdx = Math.abs(((car.sampleIdx - pad.idx + track.count * 1.5) % track.count) - track.count / 2);
    if (dIdx <= pad.half && Math.abs(near.lateral) < ROAD_HALF) {
      if (car.boostT <= 0 && forward > 0) {
        car.boostT = 0.9;
        car.speed = Math.min(car.speed + 240, def.topSpeed + 260);
        if (fx) fx('boostburst', car.x, car.y, car.angle);
      }
    }
  }

  // --- progress along the loop, for laps and positions ---
  const delta = forward * dt;
  car.prog += delta;
  car.totalProg += delta;
  return { near, actualSpeed, forward };
}

// Push two overlapping cars apart so the pack cannot sit inside itself.
export function collideCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 34;
  if (d === 0 || d >= min) return;
  const push = (min - d) / 2;
  const nx = dx / d, ny = dy / d;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    a.vx += nx * rel * 0.4; a.vy += ny * rel * 0.4;
    b.vx -= nx * rel * 0.4; b.vy -= ny * rel * 0.4;
  }
}

// A car's lap bookkeeping: checkpoints in order, then the start line.
// Returns 'lap' when a lap completed, 'checkpoint' when one was passed.
// The lap branch must be checked first: at the start line cp and
// nextCheckpoint are both 0, and that means a lap, not a checkpoint.
export function updateLap(track, car) {
  const cp = Math.floor(car.sampleIdx / track.count * 8) % 8;
  if (car.nextCheckpoint === 0 && cp === 0 && car.prog > track.length * 0.5) {
    car.nextCheckpoint = 1;
    return 'lap';
  }
  if (cp === car.nextCheckpoint) {
    car.nextCheckpoint = (car.nextCheckpoint + 1) % 8;
    return 'checkpoint';
  }
  return null;
}
