// cars.js — the three drivable cars and the seven AI rivals. Each car is a small
// data record (top speed, grip, acceleration, silhouette) plus a canvas vector
// drawing routine, so the three player cars genuinely drive differently and the
// rivals are told apart by silhouette and colour, not just paint.
export const PLAYER_CARS = [
  {
    id: 'pantai-gt', name: 'PANTAI GT', tag: 'Top speed',
    desc: 'Long-nose sunset coupe. Fastest on the straights, laziest in the hairpin.',
    color: '#ff5a3c', dark: '#a12718', accent: '#ffd166',
    topSpeed: 800, accel: 500, grip: 0.86, turn: 2.35, shape: 'gt',
    top: 5, gripStat: 3, accelStat: 3,
  },
  {
    id: 'karang-r', name: 'KARANG R', tag: 'Grip',
    desc: 'Short, wide, planted. Corners like it is on rails; gives away straight speed.',
    color: '#2ec4b6', dark: '#0f6f68', accent: '#e8fff8',
    topSpeed: 730, accel: 560, grip: 1.18, turn: 2.9, shape: 'grip',
    top: 3, gripStat: 5, accelStat: 4,
  },
  {
    id: 'ombak-s', name: 'OMBAK S', tag: 'Acceleration',
    desc: 'Featherweight dart. Explodes off the line and out of every corner.',
    color: '#ffd166', dark: '#a97b12', accent: '#ff5a3c',
    topSpeed: 760, accel: 720, grip: 0.98, turn: 2.6, shape: 'dart',
    top: 4, gripStat: 4, accelStat: 5,
  },
];

// Seven AI rivals: a spread of top speed vs handling, so the pack drives
// differently and the field stays mixed through the whole race.
export const AI_DRIVERS = [
  { name: 'SARI', color: '#e63946', dark: '#7d1420', topSpeed: 745, accel: 540, grip: 1.0, turn: 2.5, shape: 'gt', skill: 0.97 },
  { name: 'BAYU', color: '#4361ee', dark: '#1d2f7a', topSpeed: 720, accel: 580, grip: 1.08, turn: 2.7, shape: 'grip', skill: 0.95 },
  { name: 'KIRANA', color: '#f72585', dark: '#7a0e42', topSpeed: 770, accel: 520, grip: 0.9, turn: 2.4, shape: 'dart', skill: 0.93 },
  { name: 'DEWA', color: '#80ed99', dark: '#2d7a3f', topSpeed: 705, accel: 600, grip: 1.12, turn: 2.8, shape: 'grip', skill: 0.92 },
  { name: 'RATNA', color: '#9b5de5', dark: '#4a2380', topSpeed: 760, accel: 530, grip: 0.95, turn: 2.5, shape: 'gt', skill: 0.90 },
  { name: 'AGUS', color: '#f1fa8c', dark: '#8a8a2a', topSpeed: 690, accel: 620, grip: 1.05, turn: 2.6, shape: 'dart', skill: 0.88 },
  { name: 'MEGA', color: '#ffffff', dark: '#8a8a8a', topSpeed: 735, accel: 550, grip: 1.02, turn: 2.55, shape: 'gt', skill: 0.86 },
];

// A fresh race car state. x/y/angle come from the grid slot the caller picks.
export function makeCar(def, isPlayer, index) {
  return {
    def, isPlayer, index,
    name: def.name,
    x: 0, y: 0, angle: 0, speed: 0,
    vx: 0, vy: 0, // velocity vector (drifts away from heading when sliding)
    steer: 0, throttle: 0, braking: false, drifting: false,
    slip: 0, boostT: 0, offroad: false,
    sampleIdx: 0, lap: 1, prog: 0, totalProg: 0, nextCheckpoint: 1,
    finished: false, finishTime: 0, bestLap: 0, lastLap: 0, lapStart: 0,
    raceTime: 0, position: index + 1, lineOffset: 0, wrongWay: false,
    color: def.color,
  };
}

// Draw one car top-down, nose pointing +x in local space. Each silhouette is
// a different body plan: long GT coupe, wide grippy hatch, narrow dart.
export function drawCar(ctx, car, scale = 1) {
  const d = car.def;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.scale(scale, scale);
  // Soft shadow.
  ctx.fillStyle = 'rgba(20,8,20,0.35)';
  ctx.beginPath(); ctx.ellipse(2, 3, 21, 11, 0, 0, Math.PI * 2); ctx.fill();
  // Body by silhouette.
  ctx.fillStyle = d.color;
  ctx.strokeStyle = d.dark;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (d.shape === 'gt') {
    ctx.moveTo(22, -7); ctx.lineTo(10, -10); ctx.lineTo(-8, -10);
    ctx.lineTo(-20, -7); ctx.lineTo(-20, 7); ctx.lineTo(-8, 10);
    ctx.lineTo(10, 10); ctx.lineTo(22, 7); ctx.closePath();
  } else if (d.shape === 'grip') {
    ctx.moveTo(19, -9); ctx.lineTo(6, -12); ctx.lineTo(-12, -12);
    ctx.lineTo(-20, -8); ctx.lineTo(-20, 8); ctx.lineTo(-12, 12);
    ctx.lineTo(6, 12); ctx.lineTo(19, 9); ctx.closePath();
  } else { // dart
    ctx.moveTo(24, 0); ctx.lineTo(12, -8); ctx.lineTo(-10, -9);
    ctx.lineTo(-19, -6); ctx.lineTo(-19, 6); ctx.lineTo(-10, 9);
    ctx.lineTo(12, 8); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  // Cabin / windshield.
  ctx.fillStyle = 'rgba(20,24,40,0.85)';
  ctx.beginPath();
  if (d.shape === 'gt') { ctx.roundRect(2, -6, 10, 12, 3); }
  else if (d.shape === 'grip') { ctx.roundRect(-2, -7, 11, 14, 3); }
  else { ctx.roundRect(0, -5, 9, 10, 4); }
  ctx.fill();
  // Racing stripe + nose accent.
  ctx.fillStyle = d.accent;
  ctx.fillRect(-2, -1.6, 24, 3.2);
  ctx.fillStyle = d.dark;
  ctx.fillRect(19, -6, 3, 12);
  // Wheels (four, visible at the corners).
  ctx.fillStyle = '#16121a';
  const wheels = [[13, -10], [13, 8], [-12, -10], [-12, 8]];
  for (const [wx, wy] of wheels) ctx.fillRect(wx, wy, 7, 4);
  // Spoiler for grip cars, fin for darts.
  if (d.shape === 'grip') { ctx.fillStyle = d.dark; ctx.fillRect(-22, -11, 3, 22); }
  if (d.shape === 'dart') { ctx.fillStyle = d.accent; ctx.fillRect(-20, -1.5, 8, 3); }
  ctx.restore();
}

// Draw a big showroom version of a car (for the car-select screen).
export function drawCarLarge(ctx, def, cx, cy, scale) {
  const ghost = { def, x: cx, y: cy, angle: -Math.PI / 2 };
  drawCar(ctx, ghost, scale);
}
