// Seeded randomness: the same seed always gives the same mission and the same battle, which is
// what makes the screenshot scenes and the solver repeatable.

/** mulberry32: a small, fast, well-distributed 32-bit generator. */
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over a string: a stable seed for a named thing (a mission id, a region). */
export function hashString(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** An integer in [min, max]. */
export function pickInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** One element of the list, seeded. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}
