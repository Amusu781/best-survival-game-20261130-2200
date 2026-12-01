// A tiny seeded random number generator (mulberry32), so a seed always replays the same Vale.
// One function, no dependencies: `createRandom(seed)` returns a function that yields [0, 1).

export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick a random element of `list` using `random`. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/** A random number in [min, max). */
export function range(random, min, max) {
  return min + random() * (max - min);
}
