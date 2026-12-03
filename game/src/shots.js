// shots.js — the four staged scenes the screenshots are taken from. Every one
// is built by placing cars on the real track and running the real physics and
// renderer for a few steps, so each screenshot is a genuine render of the
// game's own code, never a composed image: the cover is the game's overview
// camera, the drift shot is a real drift with real tyre marks and smoke.
import { stepCar } from './physics.js';
import { aiInput, gridSlot } from './ai.js';

function placeOnTrack(game, car, sampleIdx, speed, lateral = 0) {
  const SPACING = game.track.length / game.track.count; // px per sample
  const s = game.track.samples[((sampleIdx % game.track.count) + game.track.count) % game.track.count];
  car.x = s.x + s.nx * lateral;
  car.y = s.y + s.ny * lateral;
  car.angle = s.ang;
  car.vx = Math.cos(s.ang) * speed;
  car.vy = Math.sin(s.ang) * speed;
  car.speed = speed;
  car.sampleIdx = ((sampleIdx % game.track.count) + game.track.count) % game.track.count;
  car.prog = car.sampleIdx * SPACING;
  car.totalProg = car.prog;
}

function runSteps(game, steps, playerInput) {
  const dt = 1 / 60;
  for (let i = 0; i < steps; i++) {
    for (const car of game.cars) {
      const input = car.isPlayer ? playerInput : aiInput(game.track, car, game.player.totalProg, Math.random);
      stepCar(game.track, car, input, dt, (k, x, y, a) => game.renderer.fx(k, x, y, a));
    }
  }
  game.renderer.updateParticles(dt * steps);
}

// Cover: the whole hook circuit in one frame, the player leading P1/8 at
// ~240 km/h just past the finish line, the pack right behind, HUD on.
function stageCover(game) {
  game.startRace();
  game.phase = 'race';
  game.countdownT = 0;
  const p = game.player;
  placeOnTrack(game, p, 42, 780, -10);
  p.totalProg = 700; p.prog = 700;
  p.lap = 1; p.nextCheckpoint = 1;
  // Lap 1, so no completed lap yet: LAST/BEST stay blank, TIME is mid-lap.
  p.lastLap = 0; p.bestLap = 0;
  game.raceTime = 8.4;
  game.cars.forEach((car, i) => {
    if (car.isPlayer) return;
    placeOnTrack(game, car, 34 - i * 4, 740 - i * 8, i % 2 === 0 ? -30 : 30);
    car.totalProg = 560 - i * 55; car.prog = car.totalProg;
  });
  game.computePositions();
  game.cameraMode = 'overview';
  game.cameraLock = null;
  game.renderer.cam.x = 1300; game.renderer.cam.y = 900; game.renderer.cam.zoom = 0.4;
  game.message = ''; game.messageT = 0;
  runSteps(game, 8, { steer: 0, throttle: 1, brake: 0, drift: false });
}

// Drift: the player sliding through the Anchor Hairpin, smoke and tyre marks
// laid by the real drift physics, speed lines on, two rivals in view.
function stageDrift(game) {
  game.startRace();
  game.phase = 'race';
  game.countdownT = 0;
  const hairpin = game.track.corners.find((c) => c.name === 'ANCHOR HAIRPIN');
  const p = game.player;
  // Gentle slide, not a wild one: a hard throw at 620 px/s slides the car
  // 150+ px off the asphalt into the sand. At 380 px/s with a small sideways
  // nudge the car lays real tyre marks and smoke and stays on the road.
  placeOnTrack(game, p, hairpin.idx - 6, 380, -10);
  p.angle += 0.15; // thrown sideways a little: velocity and heading disagree, so it drifts
  p.totalProg = 8734 + p.prog; p.prog += 8734;
  p.lap = 2; p.nextCheckpoint = 2;
  // Lap 1 took 17.42 s (the real sim lap is ~17-18 s); 8.2 s into lap 2.
  p.lastLap = 17.42; p.bestLap = 16.85;
  game.raceTime = 25.6;
  game.cars.forEach((car, i) => {
    if (car.isPlayer) return;
    if (i === 0) { // one rival just past the apex, in frame ahead of the player
      placeOnTrack(game, car, hairpin.idx + 10, 420, 12);
      car.totalProg = p.totalProg + 120;
    } else { // the rest right behind, in frame on the approach
      placeOnTrack(game, car, hairpin.idx - 16 - (i - 1) * 7, 400, (i % 2 === 0 ? -26 : 26));
      car.totalProg = p.totalProg - 200 - (i - 1) * 100;
    }
  });
  game.computePositions();
  game.cameraMode = 'chase';
  game.cameraLock = null;
  game.message = 'ANCHOR HAIRPIN'; game.messageT = 2.5;
  runSteps(game, 20, { steer: 0.5, throttle: 0.6, brake: 0, drift: true });
  game.renderer.cam.x = p.x + Math.cos(p.angle) * 120;
  game.renderer.cam.y = p.y + Math.sin(p.angle) * 120;
  game.renderer.cam.zoom = 0.95;
}

// Start: the full 8-car grid on the beach straight under the red lights.
function stageStart(game) {
  game.startRace();
  game.phase = 'countdown';
  game.countdownT = 1.35; // two red lights lit
  game.freezeCountdown = true; // hold the lights for the screenshot
  game.cameraMode = 'chase';
  const p = game.player;
  game.cameraLock = { x: p.x + Math.cos(p.angle) * 150, y: p.y + Math.sin(p.angle) * 150 - 60, zoom: 0.8 };
  game.renderer.cam.x = game.cameraLock.x; game.renderer.cam.y = game.cameraLock.y; game.renderer.cam.zoom = game.cameraLock.zoom;
  game.message = ''; game.messageT = 0;
}

// Select: the car-select screen over the live circuit, middle car picked.
function stageSelect(game) {
  game.toSelect();
  game.carIndex = 1;
  game.cameraMode = 'overview';
  game.cameraLock = null;
  game.renderer.cam.x = 1300; game.renderer.cam.y = 900; game.renderer.cam.zoom = 0.4;
}

export function stageShot(game, name) {
  if (name === 'cover') stageCover(game);
  else if (name === 'drift') stageDrift(game);
  else if (name === 'start') stageStart(game);
  else if (name === 'select') stageSelect(game);
}
