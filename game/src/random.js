// Seeded random number generation (mulberry32). Every random choice in the
// match — AI decisions, tackle outcomes, crowd layout — draws from one
// seeded stream, so a screenshot setup with a fixed seed replays the exact
// same simulation every time.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngRange(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

export function rngChance(rng, p) {
  return rng() < p;
}

export function rngPick(rng, list) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

// Small geometry helpers shared by the simulation modules.
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  return Math.hypot(dx, dy);
}

export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
