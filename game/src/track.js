// track.js — the Ember Coast circuit: a closed Catmull-Rom centerline sampled into
// a ribbon of road points, with corner names, boost pads, bridge and tunnel zones.
// The loop is a coast "hook": beach straight, tight Anchor hairpin, market chicane,
// big Sunset Sweeper, Bay Bridge over the north sea, a hook curl, and a cliff
// cutting (Terowongan Tebing) on the return road. All distances in world pixels.
export const WORLD_W = 2600;
export const WORLD_H = 1800;
export const ROAD_HALF = 56; // half the asphalt width
export const SAMPLES_PER_SEGMENT = 24;

// Control points around the loop, in driving order (Normal direction).
const CONTROL = [
  [450, 1480], [1300, 1490], [2050, 1460], [2330, 1330], [2400, 1120],
  [2260, 1000], [1800, 950], [1300, 940], [1020, 900], [900, 740],
  [990, 570], [700, 380], [1000, 300], [1500, 290], [2000, 300],
  [2280, 380], [2400, 600], [2260, 780], [1500, 780], [800, 880],
  [620, 1050], [560, 1280],
];

// Named corners: a label and the world point it sits on.
const CORNER_DEFS = [
  { name: 'BEACH STRAIGHT', sub: 'Start / Finish', x: 900, y: 1490 },
  { name: 'ANCHOR HAIRPIN', sub: 'Brake early — 180°', x: 2400, y: 1120 },
  { name: 'CHICANE PASAR', sub: 'Left-right flick', x: 950, y: 800 },
  { name: 'SUNSET SWEEPER', sub: 'Flat-out sweeper', x: 700, y: 380 },
  { name: 'BAY BRIDGE', sub: 'Over the north sea', x: 1500, y: 290 },
  { name: 'TIKUNGAN KAIT', sub: 'The hook curl', x: 2400, y: 600 },
  { name: 'TEROWONGAN TEBING', sub: 'Cliff cutting', x: 1150, y: 780 },
];

// Boost pads sit at these fractions of a lap.
const PAD_FRACTIONS = [0.06, 0.42, 0.62];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

// Build the sampled centerline. When reverse is true the loop is driven the other
// way round: the samples are simply read backwards, so every other system (AI,
// checkpoints, pads, corners) works off the same fractions either way.
export function buildTrack(reverse = false) {
  const n = CONTROL.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
      const t = k / SAMPLES_PER_SEGMENT;
      raw.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), y: catmull(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  if (reverse) raw.reverse();
  const count = raw.length;
  const samples = raw.map((p, i) => {
    const q = raw[(i + 1) % count], r = raw[(i - 1 + count) % count];
    const ang = Math.atan2(q.y - r.y, q.x - r.x);
    return { x: p.x, y: p.y, ang, nx: -Math.sin(ang), ny: Math.cos(ang), curv: 0, s: 0 };
  });
  // Cumulative distance and curvature (turn per pixel of road).
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[i], b = samples[(i + 1) % count];
    a.s = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < count; i++) {
    const a = samples[(i - 2 + count) % count], b = samples[(i + 2) % count];
    let d = b.ang - a.ang;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    samples[i].curv = d / Math.max(1, (b.s - a.s + total) % total || 1);
  }
  const nearestIndexTo = (x, y) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < count; i++) {
      const d = dist2(x, y, samples[i].x, samples[i].y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const corners = CORNER_DEFS.map((c) => {
    const idx = nearestIndexTo(c.x, c.y);
    return { ...c, idx, frac: idx / count };
  });
  const pads = PAD_FRACTIONS.map((f) => ({ frac: f, idx: Math.floor(f * count), half: 3 }));
  return {
    samples, count, length: total, corners, pads, reverse,
    startIndex: 0,
    // Sample at a lap fraction (0..1), for placing cars and labels.
    sampleAtFraction(f) { return samples[Math.floor(((f % 1) + 1) % 1 * count) % count]; },
    // Nearest sample to a point, searching a window around a hint index first
    // (fast per frame) and falling back to a full scan when the hint is stale.
    nearest(x, y, hint) {
      const W = 90;
      let best = hint, bd = Infinity;
      for (let k = -W; k <= W; k++) {
        const i = (((hint + k) % count) + count) % count;
        const d = dist2(x, y, samples[i].x, samples[i].y);
        if (d < bd) { bd = d; best = i; }
      }
      if (bd > 250 * 250) {
        // The car is far from its tracked point (a big cut across the infield):
        // rescan the whole loop so the tracker can catch up again.
        for (let i = 0; i < count; i++) {
          const d = dist2(x, y, samples[i].x, samples[i].y);
          if (d < bd) { bd = d; best = i; }
        }
      }
      const s = samples[best];
      const dx = x - s.x, dy = y - s.y;
      return { idx: best, dist: Math.sqrt(bd), lateral: dx * s.nx + dy * s.ny, along: dx * Math.cos(s.ang) + dy * Math.sin(s.ang) };
    },
    // Signed distance from a point to the road surface: negative = on asphalt.
    roadGap(x, y, hint) {
      const near = this.nearest(x, y, hint);
      return { ...near, gap: near.dist - ROAD_HALF };
    },
  };
}

// Eight checkpoints, one per eighth of a lap; a lap only counts when a car
// passes them in order, so cutting the infield can never steal a lap.
export function checkpointIndex(track, sampleIdx) {
  return Math.floor(sampleIdx / track.count * 8) % 8;
}
