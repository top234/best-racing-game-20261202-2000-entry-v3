// render.js — everything the eye sees: the sunset coast (sand, sea, palms),
// the asphalt ribbon with its markings, the Bay Bridge, the cliff cutting,
// the cars, tyre marks, smoke, speed lines, and the camera that follows the
// player (wide when fast, tight in the corners) or pulls back to show the
// whole hook-shaped circuit at once.
import { WORLD_W, WORLD_H, ROAD_HALF } from './track.js';
import { drawCar } from './cars.js';

// Deterministic decoration: palms and tents placed once, kept off the road.
function makeDecor(track, rng) {
  const palms = [], tents = [];
  let guard = 0;
  while (palms.length < 46 && guard++ < 900) {
    const x = 120 + rng() * (WORLD_W - 240), y = 120 + rng() * (WORLD_H - 240);
    const near = track.nearest(x, y, 0);
    if (near.dist < 120) continue;
    if (y < 380 && x > 1000 && x < 2100) continue; // the north sea
    if (y > 1620) continue; // the south sea
    palms.push({ x, y, s: 0.8 + rng() * 0.5, r: rng() * Math.PI * 2 });
  }
  for (let i = 0; i < 6; i++) {
    tents.push({ x: 820 + i * 62, y: 1435 + (i % 2) * 18, c: ['#ff5a3c', '#2ec4b6', '#ffd166'][i % 3] });
  }
  return { palms, tents };
}

export class Renderer {
  constructor(track, rng) {
    this.track = track;
    this.decor = makeDecor(track, rng);
    this.marks = [];   // tyre marks: {x, y, angle, life}
    this.particles = []; // smoke / dust / boost sparks
    this.shake = 0;
    this.cam = { x: 1300, y: 900, zoom: 0.42, mode: 'overview' };
  }

  fx(kind, x, y, angle) {
    if (kind === 'mark') {
      this.marks.push({ x, y, angle, life: 1 });
      if (this.marks.length > 900) this.marks.splice(0, this.marks.length - 900);
    } else if (kind === 'smoke') {
      this.particles.push({ kind, x, y, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, life: 0.9, max: 0.9, size: 7 });
    } else if (kind === 'dust') {
      this.particles.push({ kind, x, y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life: 0.6, max: 0.6, size: 6 });
    } else if (kind === 'boost' || kind === 'boostburst') {
      this.particles.push({ kind, x, y, vx: -Math.cos(angle) * 260, vy: -Math.sin(angle) * 260, life: 0.5, max: 0.5, size: 5 });
    }
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  }

  // Camera: overview fits the whole circuit; chase follows the player and
  // widens with speed, tightens in slow corners, and shakes on a scrape.
  updateCamera(player, mode, dt) {
    const cam = this.cam;
    if (mode === 'overview') {
      const tx = WORLD_W / 2, ty = WORLD_H / 2, tz = 0.4;
      cam.x += (tx - cam.x) * Math.min(1, dt * 3);
      cam.y += (ty - cam.y) * Math.min(1, dt * 3);
      cam.zoom += (tz - cam.zoom) * Math.min(1, dt * 3);
      cam.mode = 'overview';
      return;
    }
    const speed = Math.hypot(player.vx, player.vy);
    const wantZoom = Math.max(0.78, Math.min(1.08, 1.14 - speed * 0.00042));
    const lookX = player.x + Math.cos(player.angle) * 130;
    const lookY = player.y + Math.sin(player.angle) * 130;
    cam.x += (lookX - cam.x) * Math.min(1, dt * 5);
    cam.y += (lookY - cam.y) * Math.min(1, dt * 5);
    cam.zoom += (wantZoom - cam.zoom) * Math.min(1, dt * 2.5);
    cam.mode = 'chase';
  }

  draw(ctx, W, H, state) {
    const { player, cars, phase, time } = state;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shake > 0.5) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    this.shake *= 0.86;
    const cam = this.cam;
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    this.drawGround(ctx, time);
    this.drawTrack(ctx, time);
    this.drawMarks(ctx);
    this.drawParticles(ctx);
    const sorted = [...cars].sort((a, b) => a.y - b.y);
    for (const car of sorted) drawCar(ctx, car);
    this.drawTunnelBeam(ctx);
    this.drawLabels(ctx, cam);
    ctx.restore();
    if (player && Math.hypot(player.vx, player.vy) > 560) this.drawSpeedLines(ctx, W, H, player);
  }

  drawGround(ctx, time) {
    // Sunset sand base.
    const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, '#e8a56b'); g.addColorStop(0.55, '#eec27f'); g.addColorStop(1, '#e0a061');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    // Infield grass tint inside the loop.
    ctx.fillStyle = 'rgba(120,160,90,0.20)';
    ctx.beginPath();
    ctx.moveTo(900, 500); ctx.lineTo(2100, 500); ctx.lineTo(2100, 1350); ctx.lineTo(900, 1350); ctx.closePath();
    ctx.fill();
    // North sea (the Bay Bridge crosses it) and south sea, with slow waves.
    ctx.fillStyle = '#2a7f9e';
    ctx.fillRect(1050, 60, 1000, 300);
    ctx.fillStyle = '#2f8fb0';
    ctx.fillRect(0, 1660, WORLD_W, 140);
    // Lagoon in the middle of the ring.
    ctx.fillStyle = '#3a9ab5';
    ctx.beginPath(); ctx.ellipse(1500, 900, 280, 130, 0, 0, Math.PI * 2); ctx.fill();
    // Wave lines that drift with time.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const y = 1700 + i * 20;
      ctx.beginPath();
      for (let x = 0; x <= WORLD_W; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.02 + time * 1.4 + i) * 4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 3; i++) {
      const y = 120 + i * 90;
      ctx.beginPath();
      for (let x = 1050; x <= 2050; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.03 + time + i * 2) * 3);
      ctx.stroke();
    }
    // Palms and beach tents.
    for (const p of this.decor.palms) this.drawPalm(ctx, p);
    for (const t of this.decor.tents) {
      ctx.fillStyle = t.c;
      ctx.beginPath(); ctx.moveTo(t.x - 22, t.y + 12); ctx.lineTo(t.x, t.y - 16); ctx.lineTo(t.x + 22, t.y + 12); ctx.closePath(); ctx.fill();
    }
  }

  drawPalm(ctx, p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(p.s, p.s);
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -16); ctx.stroke();
    ctx.fillStyle = '#3f8f4f';
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath(); ctx.ellipse(Math.cos(a) * 12, -16 + Math.sin(a) * 6, 12, 4, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawTrack(ctx, time) {
    const t = this.track;
    // Sand shoulders, then asphalt, then centre dashes.
    this.strokePath(ctx, ROAD_HALF + 14, '#d9b380');
    this.strokePath(ctx, ROAD_HALF, '#3a3a44');
    this.strokePath(ctx, ROAD_HALF - 7, '#43434e');
    // Edge lines.
    this.strokePath(ctx, ROAD_HALF - 4, '#f5f0e6', 3);
    // Centre dashes.
    ctx.save();
    ctx.setLineDash([26, 30]);
    ctx.lineDashOffset = -time * 30;
    this.strokePath(ctx, 0, '#ffd166', 4);
    ctx.restore();
    // Start / finish chequered line at sample 0.
    const s0 = t.samples[0];
    ctx.save();
    ctx.translate(s0.x, s0.y); ctx.rotate(s0.ang);
    for (let r = -2; r < 2; r++) for (let c = -7; c < 7; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(c * 8, r * 8, 8, 8);
    }
    ctx.restore();
    // Boost pads: glowing chevrons across the road.
    for (const pad of t.pads) {
      const s = t.samples[pad.idx];
      const pulse = 0.6 + Math.sin(time * 5 + pad.idx) * 0.4;
      ctx.save();
      ctx.translate(s.x, s.y); ctx.rotate(s.ang);
      ctx.fillStyle = `rgba(0,229,255,${0.35 + pulse * 0.4})`;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(k * 16 - 8, -ROAD_HALF + 8); ctx.lineTo(k * 16 + 8, -ROAD_HALF + 8);
        ctx.lineTo(k * 16 + 20, 0); ctx.lineTo(k * 16 + 8, ROAD_HALF - 8);
        ctx.lineTo(k * 16 - 8, ROAD_HALF - 8); ctx.lineTo(k * 16 - 20, 0);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // Bay Bridge rails where the top straight crosses the sea.
    const bridge = t.corners.find((c) => c.name === 'BAY BRIDGE');
    const b0 = t.samples[(bridge.idx - 30 + t.count) % t.count], b1 = t.samples[(bridge.idx + 30) % t.count];
    ctx.strokeStyle = '#8a6b4a'; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(b0.x + b0.nx * (ROAD_HALF + 8), b0.y + b0.ny * (ROAD_HALF + 8));
    ctx.lineTo(b1.x + b1.nx * (ROAD_HALF + 8), b1.y + b1.ny * (ROAD_HALF + 8));
    ctx.moveTo(b0.x - b0.nx * (ROAD_HALF + 8), b0.y - b0.ny * (ROAD_HALF + 8));
    ctx.lineTo(b1.x - b1.nx * (ROAD_HALF + 8), b1.y - b1.ny * (ROAD_HALF + 8));
    ctx.stroke();
  }

  // Stroke the whole centerline at a given half-width (the road ribbon).
  strokePath(ctx, half, color, width = 0) {
    const t = this.track;
    ctx.strokeStyle = color;
    ctx.lineWidth = width || half * 2;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(t.samples[0].x, t.samples[0].y);
    for (let i = 1; i < t.count; i++) ctx.lineTo(t.samples[i].x, t.samples[i].y);
    ctx.closePath();
    ctx.stroke();
  }

  drawMarks(ctx) {
    ctx.fillStyle = 'rgba(15,10,15,0.4)';
    for (const m of this.marks) {
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle);
      ctx.fillRect(-7, -2, 14, 4);
      ctx.restore();
    }
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.max);
      if (p.kind === 'smoke') { ctx.fillStyle = `rgba(235,235,235,${a * 0.55})`; }
      else if (p.kind === 'dust') { ctx.fillStyle = `rgba(214,178,120,${a * 0.6})`; }
      else { ctx.fillStyle = `rgba(0,229,255,${a})`; }
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2); ctx.fill();
    }
  }

  // The cliff cutting: a stone beam across the return road, drawn after the
  // cars, so a car passing under it is briefly hidden — it reads as a tunnel.
  drawTunnelBeam(ctx) {
    const t = this.track;
    const tunnel = t.corners.find((c) => c.name === 'TEROWONGAN TEBING');
    const s = t.samples[tunnel.idx];
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.ang);
    ctx.fillStyle = '#8d7d6b';
    ctx.fillRect(-14, -ROAD_HALF - 26, 28, 26);
    ctx.fillRect(-14, ROAD_HALF, 28, 26);
    ctx.fillStyle = '#a08b74';
    ctx.fillRect(-14, -ROAD_HALF - 26, 28, 12);
    ctx.fillRect(-14, ROAD_HALF + 14, 28, 12);
    ctx.fillStyle = '#6b5b4c';
    ctx.fillRect(-14, -ROAD_HALF - 14, 28, 6);
    ctx.fillRect(-14, ROAD_HALF + 8, 28, 6);
    ctx.restore();
    // Cliff faces flanking the road just before the beam.
    ctx.fillStyle = 'rgba(141,125,107,0.9)';
    const s2 = t.samples[(tunnel.idx + 5) % t.count];
    ctx.save(); ctx.translate(s2.x, s2.y); ctx.rotate(s2.ang);
    ctx.fillRect(-70, -ROAD_HALF - 34, 56, 22);
    ctx.fillRect(-70, ROAD_HALF + 12, 56, 22);
    ctx.restore();
  }

  // Corner names. In overview they are drawn in screen space (big and
  // legible); in chase they sit on the road in world space.
  drawLabels(ctx, cam) {
    const t = this.track;
    ctx.textAlign = 'center';
    for (const c of t.corners) {
      const s = t.samples[c.idx];
      if (cam.mode === 'overview') {
        const sx = (s.x - cam.x) * cam.zoom + 640;
        const sy = (s.y - cam.y) * cam.zoom + 360;
        this.labelText(ctx, c.name, sx, sy - 26, 17);
      } else {
        ctx.save();
        ctx.translate(s.x, s.y); ctx.rotate(s.ang);
        this.labelText(ctx, c.name, 0, -ROAD_HALF - 22, 26);
        ctx.restore();
      }
    }
  }

  labelText(ctx, text, x, y, size) {
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,10,20,0.75)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fff8ec';
    ctx.fillText(text, x, y);
  }

  drawSpeedLines(ctx, W, H, player) {
    const speed = Math.hypot(player.vx, player.vy);
    const n = Math.floor((speed - 560) / 28);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    const cx = W / 2, cy = H / 2;
    for (let i = 0; i < n; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r0 = 300 + (i * 37) % 180, r1 = r0 + 46 + (i % 3) * 18;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  updateParticles(dt) {
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const m of this.marks) m.life -= dt * 0.05;
    this.marks = this.marks.filter((m) => m.life > 0);
  }
}
