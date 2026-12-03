// main.js — Ember Coast GP III: the game loop and state machine. Menu (with a
// live attract race running behind it), car select (three cars, Normal /
// Reverse), the three-light countdown, the 3-lap race, and the results table.
// Everything is drawn on one canvas; the HUD is canvas text so screenshots
// always show exactly what a player sees.
import { buildTrack } from './track.js';
import { PLAYER_CARS, AI_DRIVERS, makeCar } from './cars.js';
import { stepCar, collideCars, updateLap } from './physics.js';
import { aiInput, gridSlot } from './ai.js';
import { Renderer } from './render.js';
import { drawRaceHud, drawLights, drawMenu, drawButton, drawCarSelect, drawResults } from './hud.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { stageShot } from './shots.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOTAL_LAPS = 3;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height;
    const params = new URLSearchParams(location.search);
    this.rng = mulberry32(Number(params.get('seed') || 1));
    this.reverse = false;
    this.carIndex = 0;
    this.track = buildTrack(false);
    this.renderer = new Renderer(this.track, this.rng);
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.phase = 'menu';
    this.cameraMode = 'overview';
    this.cameraLock = null;
    this.raceTime = 0;
    this.countdownT = 0;
    this.lastLit = -1;
    this.message = ''; this.messageT = 0;
    this.resultsAt = 0;
    this.freezeCountdown = false;
    this.time = 0;
    this.trackName = 'Ember Coast — Hook Circuit';
    this.buildAttract();
    this.shotName = params.get('shot');
  }

  // Eight AI cars circulating on their own: the attract mode behind the menu
  // and the car-select screen, so the title never sits on a still image.
  buildAttract() {
    this.cars = AI_DRIVERS.map((def, i) => {
      const car = makeCar(def, false, i);
      const slot = gridSlot(this.track, i);
      car.x = slot.x; car.y = slot.y; car.angle = slot.angle; car.sampleIdx = slot.sampleIdx;
      car.totalProg = -i * 120; car.prog = car.totalProg;
      car.speed = 500; car.vx = Math.cos(slot.angle) * 500; car.vy = Math.sin(slot.angle) * 500;
      return car;
    });
    this.player = this.cars[0];
    this.phase = 'menu';
    this.cameraMode = 'overview';
  }

  toSelect() {
    this.buildAttract();
    this.phase = 'select';
    this.cameraMode = 'overview';
  }

  toMenu() {
    this.buildAttract();
    this.cameraMode = 'overview';
  }

  startRace() {
    this.track = buildTrack(this.reverse);
    this.renderer = new Renderer(this.track, this.rng);
    const defs = [PLAYER_CARS[this.carIndex], ...AI_DRIVERS];
    this.cars = defs.map((def, i) => {
      const car = makeCar(def, i === 0, i);
      const slot = gridSlot(this.track, i === 0 ? 5 : (i < 5 ? i : i + 1));
      car.x = slot.x; car.y = slot.y; car.angle = slot.angle; car.sampleIdx = slot.sampleIdx;
      return car;
    });
    this.player = this.cars[0];
    this.raceTime = 0;
    this.countdownT = 3.6;
    this.lastLit = -1;
    this.phase = 'countdown';
    this.cameraMode = 'chase';
    this.cameraLock = null;
    this.message = ''; this.messageT = 0;
  }

  computePositions() {
    const key = (c) => (c.finished ? 1e12 - c.finishTime : c.totalProg);
    for (const car of this.cars) {
      car.position = 1 + this.cars.filter((o) => key(o) > key(car)).length;
    }
  }

  setMessage(text, seconds = 1.8) {
    this.message = text; this.messageT = seconds;
  }

  lightsLit() {
    if (this.countdownT > 2.7) return 0;
    if (this.countdownT > 1.8) return 1;
    if (this.countdownT > 0.9) return 2;
    return 3;
  }

  update(dt) {
    if (this.frozen) { this.input.endFrame(); return; }
    this.time += dt;
    if (this.messageT > 0) this.messageT -= dt;
    const inp = this.input;

    if (this.phase === 'menu') {
      this.stepCars(dt, null);
      this.renderer.updateCamera(this.player, 'overview', dt);
      if (inp.pressed('enter') || this.menuClick('START RACE')) { this.audio.ensure(); this.toSelect(); }
      if (this.menuClick('MOUSE STEER')) this.input.mouseSteer = !this.input.mouseSteer;
      if (this.menuClick('SOUND')) this.audio.toggleMute();
      inp.endFrame();
      return;
    }

    if (this.phase === 'select') {
      this.stepCars(dt, null);
      this.renderer.updateCamera(this.player, 'overview', dt);
      const W = this.W;
      const cardW = 300, gap = 30;
      const x0 = (W - (cardW * 3 + gap * 2)) / 2;
      for (let i = 0; i < 3; i++) {
        if (inp.clickedRect(x0 + i * (cardW + gap), 160, cardW, 380) || inp.pressed(String(i + 1))) {
          this.carIndex = i; this.audio.ensure(); this.audio.beep(660, 0.08);
        }
      }
      if (inp.clickedRect(64, 580, 340, 56)) { this.reverse = !this.reverse; this.audio.beep(520, 0.08); }
      if (inp.clickedRect(424, 580, 300, 56) || inp.pressed('enter')) { this.audio.ensure(); this.startRace(); }
      if (inp.pressed('escape')) this.toMenu();
      inp.endFrame();
      return;
    }

    if (this.phase === 'countdown') {
      if (!this.freezeCountdown) this.countdownT -= dt;
      const lit = this.lightsLit();
      if (lit !== this.lastLit) { this.audio.ensure(); this.audio.countdownTick(lit); this.lastLit = lit; }
      if (this.countdownT <= 0) {
        this.phase = 'race';
        this.audio.goBeep();
        this.setMessage('GO!', 0.9);
        this.raceTime = 0;
        for (const car of this.cars) car.lapStart = 0;
      }
      this.renderer.updateCamera(this.player, this.cameraMode, dt);
      if (this.cameraLock) this.applyCameraLock();
      if (inp.pressed('escape')) this.toMenu();
      inp.endFrame();
      return;
    }

    if (this.phase === 'race' || this.phase === 'results') {
      if (inp.pressed('p')) this.phase = this.phase === 'race' ? 'paused' : 'race';
      if (inp.pressed('c')) this.cameraMode = this.cameraMode === 'chase' ? 'overview' : 'chase';
      if (inp.pressed('u')) this.audio.toggleMute();
      if (inp.pressed('r')) { this.startRace(); inp.endFrame(); return; }
      if (inp.pressed('escape')) { this.toMenu(); inp.endFrame(); return; }
      if (this.phase === 'race') this.stepRace(dt);
      else {
        this.stepCars(dt, null);
        if (inp.pressed('enter')) this.startRace();
      }
      this.renderer.updateCamera(this.player, this.cameraMode, dt);
      if (this.cameraLock) this.applyCameraLock();
      inp.endFrame();
      return;
    }

    if (this.phase === 'paused') {
      if (inp.pressed('p') || inp.pressed('escape')) this.phase = 'race';
      inp.endFrame();
      return;
    }
    inp.endFrame();
  }

  applyCameraLock() {
    const lock = this.cameraLock;
    this.renderer.cam.x = lock.x; this.renderer.cam.y = lock.y; this.renderer.cam.zoom = lock.zoom;
  }

  // Drive every car one step; the player only when an input is given.
  stepCars(dt, playerInput) {
    for (const car of this.cars) {
      const input = car.isPlayer
        ? (playerInput || { steer: 0, throttle: 0, brake: 0, drift: false })
        : aiInput(this.track, car, this.player ? this.player.totalProg : 0, this.rng);
      stepCar(this.track, car, input, dt, (k, x, y, a) => this.renderer.fx(k, x, y, a));
    }
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) collideCars(this.cars[i], this.cars[j]);
    }
    this.renderer.updateParticles(dt);
  }

  stepRace(dt) {
    this.raceTime += dt;
    const p = this.player;
    const prevBoost = p.boostT;
    const drive = this.input.drive();
    this.audio.ensure();
    this.stepCars(dt, drive);
    if (p.boostT > 0 && prevBoost <= 0) this.audio.boostWhoosh();
    this.audio.update(Math.min(1, Math.hypot(p.vx, p.vy) / 800), drive.throttle, p.drifting);
    if (p.drifting && Math.hypot(p.vx, p.vy) > 500) this.renderer.shake = Math.max(this.renderer.shake, 3);
    if (p.offroad && Math.hypot(p.vx, p.vy) > 420) this.renderer.shake = Math.max(this.renderer.shake, 2);

    // Wrong-way watch: sustained backwards progress.
    this._wwT = (p.totalProg < (this._lastProg ?? p.totalProg) - 0.01) ? (this._wwT ?? 0) + dt : 0;
    this._lastProg = p.totalProg;
    p.wrongWay = (this._wwT ?? 0) > 0.8;

    // Laps, corner toasts, positions.
    for (const car of this.cars) {
      const prevIdx = car.sampleIdx;
      const res = updateLap(this.track, car);
      if (res === 'lap') {
        const lapTime = this.raceTime - car.lapStart;
        car.lastLap = lapTime;
        if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapStart = this.raceTime;
        car.lap++;
        if (car.lap > TOTAL_LAPS && !car.finished) {
          car.finished = true; car.finishTime = this.raceTime;
          if (car.isPlayer) { this.audio.fanfare(); this.setMessage('FINISH!', 3); }
        } else if (car.isPlayer) {
          this.setMessage(car.lap === TOTAL_LAPS ? 'FINAL LAP!' : 'LAP ' + car.lap + '/' + TOTAL_LAPS, 1.8);
          this.audio.beep(990, 0.15);
        }
      }
      if (car.isPlayer) {
        for (const c of this.track.corners) {
          const crossed = prevIdx < c.idx && car.sampleIdx >= c.idx;
          if (crossed && this.messageT <= 0) this.setMessage(c.name, 1.6);
        }
      }
    }
    this.computePositions();
    if (p.finished && this.phase === 'race') {
      this.resultsAt += dt;
      if (this.resultsAt > 1.4) { this.phase = 'results'; this.resultsAt = 0; }
    } else this.resultsAt = 0;
  }

  menuClick(label) {
    const buttons = this.menuButtons();
    const b = buttons.find((x) => x.label.startsWith(label));
    return b ? this.input.clickedRect(b.x, b.y, b.w, b.h) : false;
  }

  menuButtons() {
    const steer = this.input.mouseSteer ? 'MOUSE STEER: ON' : 'MOUSE STEER: OFF';
    const sound = this.audio.muted ? 'SOUND: OFF' : 'SOUND: ON';
    return [
      { label: 'START RACE', x: 64, y: 350, w: 320, h: 56 },
      { label: steer, x: 64, y: 426, w: 320, h: 56 },
      { label: sound, x: 64, y: 502, w: 320, h: 56 },
    ];
  }

  draw() {
    const ctx = this.ctx, W = this.W, H = this.H;
    const state = {
      player: this.player, cars: this.cars, track: this.track,
      raceTime: this.raceTime, message: this.message, messageT: this.messageT,
      trackName: this.trackName,
    };
    this.renderer.draw(ctx, W, H, state);
    if (this.phase === 'menu') {
      const buttons = this.menuButtons().map((b) => ({ ...b, hover: this.input.hoverRect(b.x, b.y, b.w, b.h) }));
      drawMenu(ctx, W, H, state, buttons);
    } else if (this.phase === 'select') {
      const ui = {
        hoverDir: this.input.hoverRect(64, 580, 340, 56),
        hoverStart: this.input.hoverRect(424, 580, 300, 56),
      };
      drawCarSelect(ctx, W, H, { ...state, carIndex: this.carIndex, reverse: this.reverse }, ui);
    } else if (this.phase === 'countdown') {
      drawRaceHud(ctx, W, H, state);
      drawLights(ctx, W, H, this.lightsLit());
    } else if (this.phase === 'race' || this.phase === 'results') {
      drawRaceHud(ctx, W, H, state);
      if (this.phase === 'results') drawResults(ctx, W, H, state);
    }
    if (this.phase === 'paused') {
      ctx.fillStyle = 'rgba(16,8,28,0.6)'; ctx.fillRect(0, 0, W, H);
      ctx.font = '800 54px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166'; ctx.fillText('PAUSED', W / 2, H / 2);
    }
    if (this.phase === 'race' && this.cameraMode === 'overview') {
      ctx.font = '700 16px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,248,236,0.85)';
      ctx.fillText('OVERVIEW — press C for chase camera', W / 2, H - 14);
    }
  }

  frame(now) {
    const dt = Math.min(0.05, (now - (this._last || now)) / 1000 || 0.016);
    this._last = now;
    if (!this._shotDone && this.shotName) {
      this._shotDone = true;
      stageShot(this, this.shotName);
      // Freeze the staged pose: the screenshot harness waits ~1.8 s before
      // shooting, and without this the cars coast on with no input — the
      // cover's 242 km/h would decay to ~97 and the drift car would slide
      // off the road into the sand.
      this.frozen = true;
    }
    this.update(dt);
    this.draw();
    requestAnimationFrame((t) => this.frame(t));
  }

  start() {
    requestAnimationFrame((t) => this.frame(t));
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__game = game;
game.start();
