import type { Glyph } from '../../shared/types';

export const GLYPH_BYTES = 128; // 32x32 bits
let ATLAS: Record<string, string> = {};
export function setAtlas(a: Record<string, string>) { ATLAS = a; }
export function hasAtlasGlyph(ch: string) { return ch in ATLAS; }

export type Rng = () => number;

/** Seeded (mulberry32) for tests; crypto-random otherwise. */
export function makeRng(seed?: number): Rng {
  if (seed === undefined) {
    const buf = new Uint32Array(64); let i = 64;
    return () => { if (i >= 64) { crypto.getRandomValues(buf); i = 0; } return buf[i++] / 2 ** 32; };
  }
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const b64d = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const get = (b: Uint8Array, r: number, c: number) => r >= 0 && r < 32 && c >= 0 && c < 32 && ((b[r * 4 + (c >> 3)] >> (7 - (c & 7))) & 1) === 1;
const set = (b: Uint8Array, r: number, c: number, on: boolean) => { const m = 0x80 >> (c & 7); if (on) b[r * 4 + (c >> 3)] |= m; else b[r * 4 + (c >> 3)] &= ~m; };

/**
 * The glyph for ch with fresh chalk noise, so identical characters never
 * produce identical bytes (no hash-table lookup back to text).
 */
export function glyph(ch: string, rnd: Rng): Glyph {
  const src = ATLAS[ch];
  if (src === undefined) throw new Error('missing glyph');
  const clean = b64d(src), out = new Uint8Array(GLYPH_BYTES);
  let dx = 0, dy = 0;
  if (rnd() < 0.5) { const d = Math.floor(rnd() * 4); dx = [1, -1, 0, 0][d]; dy = [0, 0, 1, -1][d]; }
  for (let r = 0; r < 32; r++) for (let c = 0; c < 32; c++) {
    const on = get(clean, r - dy, c - dx);
    if (on) { if (rnd() >= 0.05) set(out, r, c, true); }
    else if ((get(clean, r - dy, c - dx - 1) || get(clean, r - dy - 1, c - dx)) && rnd() < 0.02) set(out, r, c, true);
  }
  return b64e(out);
}

export function lineGlyphs(text: string, rnd: Rng): Glyph[] {
  return [...text].map((ch) => glyph(ch, rnd));
}
