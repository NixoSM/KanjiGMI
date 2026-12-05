/** Small deterministic randomness, shared by the worker, the client and the tools. */
export type Rng = () => number;

/** FNV-1a over a string's characters: a steady 32-bit number (the same day gives the same lines everywhere). */
export function hash32(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** mulberry32: a seeded generator of numbers in [0, 1). */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A generator seeded by a string (a secret and a date, an item id). */
export const seededBy = (s: string): Rng => seeded(hash32(s));
