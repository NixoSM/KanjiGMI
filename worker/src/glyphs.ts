import { GLYPH_RES, type Glyph, type Side } from '../../shared/types';

const R = GLYPH_RES, ROW = R / 8;
export const GLYPH_BYTES = R * ROW;
let ATLAS: Record<string, string> = {};
const DECODED = new Map<string, Uint8Array>();
export function setAtlas(a: Record<string, string>) { ATLAS = a; DECODED.clear(); }
export function hasAtlasGlyph(ch: string) { return ch in ATLAS; }

export type Rng = () => number;

/** Seeded (mulberry32) for tests; crypto-random otherwise. */
export function makeRng(seed?: number): Rng {
  if (seed === undefined) {
    const buf = new Uint32Array(1024); let i = 1024;
    return () => { if (i >= 1024) { crypto.getRandomValues(buf); i = 0; } return buf[i++] / 2 ** 32; };
  }
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const b64d = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const set = (b: Uint8Array, r: number, c: number, on: boolean) => { const m = 0x80 >> (c & 7); if (on) b[r * ROW + (c >> 3)] |= m; else b[r * ROW + (c >> 3)] &= ~m; };

/**
 * The glyph for ch with fresh chalk noise, so identical characters never
 * produce identical bytes (no hash-table lookup back to text).
 */
export function glyph(ch: string, rnd: Rng): Glyph {
  let clean = DECODED.get(ch);
  if (!clean) {
    const src = ATLAS[ch];
    if (src === undefined) throw new Error('missing glyph');
    DECODED.set(ch, (clean = b64d(src)));
  }
  const out = new Uint8Array(GLYPH_BYTES);
  let dx = 0, dy = 0;
  if (rnd() < 0.5) { const d = Math.floor(rnd() * 4), k = rnd() < 0.5 ? 1 : 2; dx = [k, -k, 0, 0][d]; dy = [0, 0, k, -k][d]; }
  // whole rows as two 32-bit words (column 0 = most significant bit), shifted by (dx, dy)
  const word = (b: Uint8Array, r: number, w: number) => r < 0 || r >= R ? 0 : ((b[r * ROW + w * 4] << 24) | (b[r * ROW + w * 4 + 1] << 16) | (b[r * ROW + w * 4 + 2] << 8) | b[r * ROW + w * 4 + 3]) >>> 0;
  const shifted = (r: number): [number, number] => {
    const a = word(clean, r - dy, 0), b = word(clean, r - dy, 1);
    if (dx > 0) return [a >>> dx, ((b >>> dx) | (a << (32 - dx))) >>> 0];
    if (dx < 0) return [((a << -dx) | (b >>> (32 + dx))) >>> 0, (b << -dx) >>> 0];
    return [a, b];
  };
  const rw = () => (rnd() * 4294967296) >>> 0;
  let prev = shifted(-1);
  for (let r = 0; r < R; r++) {
    const cur = shifted(r);
    for (let w = 0; w < 2; w++) {
      // chalk: about 6% of the stroke drops out; about 2% of the pixels right of or below a stroke get dust
      const drop = rw() & rw() & rw() & rw();
      const right = w === 0 ? cur[0] >>> 1 : ((cur[1] >>> 1) | (cur[0] << 31)) >>> 0;
      const dust = (right | prev[w]) & ~cur[w] & rw() & rw() & rw() & rw() & rw() & rw();
      const v = ((cur[w] & ~drop) | dust) >>> 0;
      const o = r * ROW + w * 4;
      out[o] = v >>> 24; out[o + 1] = (v >>> 16) & 255; out[o + 2] = (v >>> 8) & 255; out[o + 3] = v & 255;
    }
    prev = cur;
  }
  return b64e(out);
}

export function lineGlyphs(text: string, rnd: Rng): Glyph[] {
  return [...text].map((ch) => glyph(ch, rnd));
}

/**
 * The teacher's eraser: clears every bit outside the `keep` layout units (2 bits each) on `side`,
 * on the server, so the wiped half never reaches the page.
 */
export function wipe(g: Glyph, side: Side, keep: number): Glyph {
  const b = b64d(g), k = keep * (R / 32);
  for (let r = 0; r < R; r++) for (let c = 0; c < R; c++) {
    const gone = side === 'top' ? r >= k : side === 'bottom' ? r < R - k : side === 'left' ? c >= k : c < R - k;
    if (gone) set(b, r, c, false);
  }
  return b64e(b);
}
