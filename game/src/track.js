// track.js — the Ember Coast circuit: a closed Catmull-Rom centerline sampled into
// a ribbon of road points, with corner names, boost pads, bridge and tunnel zones.
// The loop is a coast hook: beach straight, tight Anchor hairpin, east rise,
// Bay Bridge over the north sea, Sunset Sweeper, market chicane down the west
// leg, and a cliff cutting (Terowongan Tebing). All distances in world pixels.
export const WORLD_W = 2600;
export const WORLD_H = 1800;
export const ROAD_HALF = 56; // half the asphalt width
export const SAMPLES_PER_SEGMENT = 24;

// Control points around the loop, in driving order (Normal direction).
// One simple ring — no leg ever doubles back, so no road can cross or touch
// another: beach straight, Anchor hairpin, east rise, Bay Bridge, Sunset
// Sweeper, then the market chicane down the west leg and back to the beach.
const CONTROL = [
  [700, 1550], [1500, 1550], [2150, 1520], [2380, 1380], [2440, 1180],
  [2340, 1000], [2250, 700], [2100, 450], [1950, 380], [1700, 320], [1200, 300],
  [900, 320], [650, 350], [560, 420], [520, 500], [520, 700], [600, 900],
  [540, 1030], [600, 1170], [560, 1400],
];

// Named corners: a label and the world point it sits on.
const CORNER_DEFS = [
  { name: 'BEACH STRAIGHT', sub: 'Start / Finish', x: 1500, y: 1550 },
  { name: 'ANCHOR HAIRPIN', sub: 'Brake early — 180°', x: 2440, y: 1180 },
  { name: 'CHICANE PASAR', sub: 'Left-right flick', x: 560, y: 1100 },
  { name: 'SUNSET SWEEPER', sub: 'Flat-out sweeper', x: 600, y: 450 },
  { name: 'BAY BRIDGE', sub: 'Over the north sea', x: 1500, y: 300 },
  { name: 'TIKUNGAN KAIT', sub: 'The hook up the east side', x: 2250, y: 700 },
  { name: 'TEROWONGAN TEBING', sub: 'Cliff cutting', x: 550, y: 850 },
];

// Boost pads sit at these fractions of a lap.
const PAD_FRACTIONS = [0.06, 0.44, 0.58];

// Centripetal Catmull-Rom: each segment is parameterised by the square root
// of its chord length, so a short segment beside a long one cannot overshoot
// into a cusp or a loop (the uniform version folded at the west U-turn).
// t runs 0..1 across the p1 -> p2 segment; the result is a point [x, y].
function catmull(p0, p1, p2, p3, t) {
  const lerpPt = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const d01 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const d12 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const d23 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const t0 = 0;
  const t1 = t0 + Math.pow(Math.max(d01, 1e-6), 0.5);
  const t2 = t1 + Math.pow(Math.max(d12, 1e-6), 0.5);
  const t3 = t2 + Math.pow(Math.max(d23, 1e-6), 0.5);
  const tt = t1 + t * (t2 - t1);
  const div = (a, b) => (b - a) === 0 ? 1 : (b - a);
  const A1 = lerpPt(p0, p1, (tt - t0) / div(t0, t1));
  const A2 = lerpPt(p1, p2, (tt - t1) / div(t1, t2));
  const A3 = lerpPt(p2, p3, (tt - t2) / div(t2, t3));
  const B1 = lerpPt(A1, A2, (tt - t0) / div(t0, t2));
  const B2 = lerpPt(A2, A3, (tt - t1) / div(t1, t3));
  return lerpPt(B1, B2, (tt - t1) / div(t1, t2));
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
      const pt = catmull(p0, p1, p2, p3, t);
      raw.push({ x: pt[0], y: pt[1] });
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
