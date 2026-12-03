// hud.js — everything drawn in screen space: the big legible race HUD (lap,
// position, speed, lap times, minimap), the countdown lights, the title menu,
// the car-select screen with three genuinely different cars, and the results
// table. Buttons are hit-tested here so the mouse can drive the menus.
import { PLAYER_CARS } from './cars.js';
import { drawCarLarge } from './cars.js';
import { KMH_PER_PXS } from './physics.js';

export function fmtTime(t) {
  if (!isFinite(t) || t <= 0) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + s.toFixed(2).padStart(5, '0');
}

function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(16,10,26,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.5)';
  ctx.lineWidth = 2; ctx.stroke();
}

function bigText(ctx, text, x, y, size, color = '#fff8ec', align = 'left') {
  ctx.font = `800 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,10,20,0.8)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function smallText(ctx, text, x, y, size, color = '#ffe9c4', align = 'left') {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,10,20,0.7)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// --- the race HUD ---
export function drawRaceHud(ctx, W, H, state) {
  const { player, cars, raceTime, message, messageT } = state;
  const kmh = Math.round(Math.hypot(player.vx, player.vy) * KMH_PER_PXS);
  // Lap (top-left) — big, with lap times under it.
  panel(ctx, 16, 14, 250, 108);
  bigText(ctx, 'LAP ' + Math.min(player.lap, 3) + '/3', 34, 62, 42);
  smallText(ctx, 'LAST  ' + fmtTime(player.lastLap), 34, 92, 17);
  smallText(ctx, 'BEST  ' + fmtTime(player.bestLap), 34, 114, 17);
  // Position (top-right) — huge, with the race clock.
  panel(ctx, W - 266, 14, 250, 108);
  bigText(ctx, 'P' + player.position + '/8', W - 34, 66, 46, '#ffd166', 'right');
  smallText(ctx, 'TIME  ' + fmtTime(raceTime), W - 34, 98, 18, '#ffe9c4', 'right');
  // Speed (bottom-right) — the biggest number on screen.
  panel(ctx, W - 266, H - 118, 250, 102);
  bigText(ctx, String(kmh), W - 96, H - 40, 72, player.boostT > 0 ? '#00e5ff' : '#fff8ec', 'right');
  smallText(ctx, 'km/h', W - 34, H - 40, 20, '#ffe9c4', 'right');
  if (player.boostT > 0) smallText(ctx, 'BOOST!', W - 34, H - 88, 18, '#00e5ff', 'right');
  // Minimap (bottom-left): the whole hook circuit with every car as a dot.
  drawMinimap(ctx, 16, H - 166, 230, 150, state);
  // Centre message (countdown, final lap, finish, wrong way).
  if (message && messageT > 0) {
    bigText(ctx, message, W / 2, 190, 44, '#ffd166', 'center');
  }
  if (player.wrongWay) bigText(ctx, 'WRONG WAY!', W / 2, 250, 36, '#ff5a3c', 'center');
}

export function drawMinimap(ctx, x, y, w, h, state) {
  const { track, cars, player } = state;
  panel(ctx, x, y, w, h, 0.78);
  const pad = 14;
  const sx = (w - pad * 2) / 2600, sy = (h - pad * 2) / 1800;
  const s = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - 2600 * s) / 2;
  const oy = y + pad + ((h - pad * 2) - 1800 * s) / 2;
  ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach((p, i) => { i === 0 ? ctx.moveTo(ox + p.x * s, oy + p.y * s) : ctx.lineTo(ox + p.x * s, oy + p.y * s); });
  ctx.closePath(); ctx.stroke();
  // Finish line tick.
  const f = track.samples[0];
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ox + f.x * s - 5, oy + f.y * s); ctx.lineTo(ox + f.x * s + 5, oy + f.y * s); ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.isPlayer ? '#ffd166' : car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) { ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
}

// --- countdown lights (three red, then green) ---
export function drawLights(ctx, W, H, lit) {
  const cy = 120;
  panel(ctx, W / 2 - 130, cy - 42, 260, 84, 0.85);
  for (let i = 0; i < 3; i++) {
    const cx = W / 2 - 70 + i * 70;
    ctx.fillStyle = i < lit ? '#ff2e2e' : '#3a2020';
    ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 3; ctx.stroke();
    if (i < lit) { ctx.fillStyle = 'rgba(255,80,80,0.35)'; ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.fill(); }
  }
  if (lit >= 3) bigText(ctx, 'GO!', W / 2, cy + 110, 54, '#7dff6a', 'center');
}

// --- title menu (over the live attract-mode race) ---
export function drawMenu(ctx, W, H, state, buttons) {
  ctx.fillStyle = 'rgba(16,8,28,0.45)';
  ctx.fillRect(0, 0, W, H);
  bigText(ctx, 'EMBER COAST', 64, 150, 76, '#ff9e57');
  bigText(ctx, 'GP III', 64, 228, 76, '#ffd166');
  smallText(ctx, 'Sunset circuit racing — 8 cars, 3 laps, one hook-shaped coast track.', 66, 268, 20);
  smallText(ctx, 'Arrows / WASD drive · SPACE drift · C camera · P pause', 66, 298, 17, '#ffe9c4');
  let y = 350;
  for (const b of buttons) {
    drawButton(ctx, b.x, y, b.w, b.h, b.label, b.hover);
    y += 76;
  }
  smallText(ctx, 'Best lap wins nothing yet — beating 7 rivals does.', 66, H - 40, 16, '#ffe9c4');
}

export function drawButton(ctx, x, y, w, h, label, hover) {
  ctx.fillStyle = hover ? '#ffd166' : 'rgba(16,10,26,0.85)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = hover ? '#1a1020' : '#fff8ec';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
}

// --- car select: three cars that drive differently, stats, track map ---
export function drawCarSelect(ctx, W, H, state, ui) {
  ctx.fillStyle = 'rgba(16,8,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  bigText(ctx, 'CHOOSE YOUR CAR', 64, 96, 48, '#ffd166');
  smallText(ctx, 'Three cars, three ways round the coast. Click one, or press 1 / 2 / 3.', 66, 128, 18);
  const cardW = 300, cardH = 380, gap = 30;
  const x0 = (W - (cardW * 3 + gap * 2)) / 2;
  PLAYER_CARS.forEach((def, i) => {
    const x = x0 + i * (cardW + gap), y = 160;
    const sel = state.carIndex === i;
    ctx.fillStyle = sel ? 'rgba(255,209,102,0.92)' : 'rgba(16,10,26,0.88)';
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 14); ctx.fill();
    ctx.strokeStyle = sel ? '#1a1020' : def.color; ctx.lineWidth = sel ? 4 : 2; ctx.stroke();
    const fg = sel ? '#1a1020' : '#fff8ec';
    ctx.save();
    ctx.translate(x + cardW / 2, y + 105);
    ctx.rotate(0);
    drawCarLarge(ctx, def, 0, 0, 3.1);
    ctx.restore();
    ctx.font = '800 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = fg; ctx.fillText(def.name, x + cardW / 2, y + 200);
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = sel ? '#5a3d00' : def.accent; ctx.fillText(def.tag.toUpperCase(), x + cardW / 2, y + 226);
    statBar(ctx, 'TOP SPEED', def.top, x + 24, y + 258, cardW - 48, fg);
    statBar(ctx, 'GRIP', def.gripStat, x + 24, y + 296, cardW - 48, fg);
    statBar(ctx, 'ACCEL', def.accelStat, x + 24, y + 334, cardW - 48, fg);
    ctx.font = '400 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = sel ? '#3a2a00' : '#d8cdb8';
    wrapText(ctx, def.desc, x + cardW / 2, y + 368, cardW - 36, 18);
  });
  // Direction toggle + track map, bottom row.
  const dirY = 580;
  drawButton(ctx, 64, dirY, 340, 56, 'TRACK: ' + (state.reverse ? 'REVERSE ⟲' : 'NORMAL ⟳'), ui.hoverDir);
  drawButton(ctx, 424, dirY, 300, 56, 'START RACE ▶', ui.hoverStart);
  smallText(ctx, 'Reverse runs the hook backwards — new braking points everywhere.', 744, dirY + 36, 16);
  drawMinimap(ctx, W - 266, dirY - 14, 230, 150, state);
  smallText(ctx, '7 named corners · 3 boost pads · 3 laps', W - 266, dirY + 152, 15, '#ffe9c4');
}

function statBar(ctx, label, value, x, y, w, fg) {
  ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = fg; ctx.fillText(label, x, y);
  const bw = w - 110;
  ctx.fillStyle = 'rgba(120,110,130,0.5)';
  ctx.fillRect(x + 110, y - 11, bw, 10);
  ctx.fillStyle = '#ff5a3c';
  ctx.fillRect(x + 110, y - 11, bw * (value / 5), 10);
}

function wrapText(ctx, text, cx, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { ctx.fillText(line, cx, yy); line = ''; yy += lh; }
    line += w + ' ';
  }
  ctx.fillText(line.trim(), cx, yy);
}

// --- results table ---
export function drawResults(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(16,8,28,0.6)';
  ctx.fillRect(0, 0, W, H);
  const title = state.player.finished ? 'RACE COMPLETE — P' + state.player.position + '/8' : 'RACE OVER';
  bigText(ctx, title, W / 2, 110, 46, '#ffd166', 'center');
  smallText(ctx, 'Best lap ' + fmtTime(state.player.bestLap) + ' · ' + state.trackName, W / 2, 146, 18, '#ffe9c4', 'center');
  const rows = [...state.cars].sort((a, b) => (a.finished && b.finished ? a.finishTime - b.finishTime : b.totalProg - a.totalProg));
  panel(ctx, W / 2 - 300, 180, 600, 40 + rows.length * 36);
  rows.forEach((car, i) => {
    const y = 214 + i * 36;
    const time = car.finished ? fmtTime(car.finishTime) : 'LAP ' + Math.min(car.lap, 3) + '/3';
    smallText(ctx, 'P' + (i + 1), W / 2 - 276, y, 20, car.isPlayer ? '#ffd166' : '#fff8ec');
    smallText(ctx, (car.isPlayer ? 'YOU · ' : '') + car.name, W / 2 - 220, y, 20, car.isPlayer ? '#ffd166' : '#fff8ec');
    smallText(ctx, time, W / 2 + 276, y, 20, '#ffe9c4', 'right');
  });
  smallText(ctx, 'ENTER race again · ESC menu', W / 2, 180 + 46 + rows.length * 36 + 24, 18, '#ffe9c4', 'center');
}
