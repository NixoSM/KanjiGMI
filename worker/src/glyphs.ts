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
const get = (b: Uint8Array, r: number, c: number) => (b[r * ROW + (c >> 3)] >> (7 - (c & 7))) & 1;

/**
 * The glyph for ch with fresh chalk noise, so identical characters never
 * produce identical bytes (no hash-table lookup back to text).
 */
export function glyph(ch: string, rnd: Rng): Glyph {
  return chalk(cleanBits(ch), rnd);
}

function cleanBits(ch: string): Uint8Array {
  let clean = DECODED.get(ch);
  if (!clean) {
    const src = ATLAS[ch];
    if (src === undefined) throw new Error('missing glyph');
    DECODED.set(ch, (clean = b64d(src)));
  }
  return clean;
}

/** A clean bitmap drawn in chalk: a small random shift, dropped stroke pixels, a little dust. */
function chalk(clean: Uint8Array, rnd: Rng): Glyph {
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

/** Whether the atlas has ch (old loaded items may name radicals it lacks). */
export const hasGlyph = (ch: string) => ATLAS[ch] !== undefined;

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

type Cut = 'left' | 'right' | 'top' | 'bottom';
const SEARCH: Record<Cut, [number, number]> = { left: [0.2, 0.62], right: [0.38, 0.8], top: [0.15, 0.6], bottom: [0.4, 0.85] };

/**
 * Where a kanji's radical ends, in bits from the radical's edge: the middle of the emptiest run of
 * columns (or rows) in the band where that radical's boundary usually falls.
 */
function splitBits(b: Uint8Array, slot: Cut): number {
  const horiz = slot === 'left' || slot === 'right';
  const ink = (i: number) => { let n = 0; for (let j = 0; j < R; j++) n += get(b, horiz ? j : i, horiz ? i : j); return n; };
  const [a, z] = SEARCH[slot].map((f) => Math.round(f * R));
  let min = Infinity;
  const counts: number[] = [];
  for (let i = a; i <= z; i++) { counts[i] = ink(i); min = Math.min(min, counts[i]); }
  let best = [a, a], run = -1;
  for (let i = a; i <= z + 1; i++) {
    if (i <= z && counts[i] === min) { if (run < 0) run = i; }
    else if (run >= 0) { if (i - run > best[1] - best[0]) best = [run, i]; run = -1; }
  }
  const at = Math.round((best[0] + best[1] - 1) / 2);
  return slot === 'left' || slot === 'top' ? at + 1 : R - at;
}

const inRadical = (slot: Cut, size: number, r: number, c: number) =>
  slot === 'left' ? c < size : slot === 'right' ? c >= R - size : slot === 'top' ? r < size : r >= R - size;

/**
 * One side of the cut, tidied: bits of the other side's strokes that crossed the line are dropped.
 * Those are the 8-connected pieces lying wholly within 3 bits of the cut; a real stroke that only
 * comes near it (the left foot of 余) reaches further and stays.
 */
function cutBits(src: Uint8Array, slot: Cut, size: number, keepRadical: boolean): Uint8Array {
  const b = new Uint8Array(src);
  for (let r = 0; r < R; r++) for (let c = 0; c < R; c++) if (inRadical(slot, size, r, c) !== keepRadical) set(b, r, c, false);
  const seen = new Int32Array(R * R).fill(-1), comps: { cells: number[]; edge: boolean }[] = [];
  const line = slot === 'left' ? size : slot === 'right' ? R - size : slot === 'top' ? size : R - size;
  const nearCut = (r: number, c: number) => Math.abs((slot === 'left' || slot === 'right' ? c : r) - line) <= 2 || Math.abs((slot === 'left' || slot === 'right' ? c : r) - (line - 1)) <= 2;
  for (let r0 = 0; r0 < R; r0++) for (let c0 = 0; c0 < R; c0++) {
    if (!get(b, r0, c0) || seen[r0 * R + c0] >= 0) continue;
    const comp = { cells: [] as number[], edge: false }, stack = [r0 * R + c0];
    seen[r0 * R + c0] = comps.length;
    while (stack.length) {
      const i = stack.pop()!, r = (i / R) | 0, c = i % R;
      comp.cells.push(i);
      if (nearCut(r, c)) comp.edge = true;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= R || cc >= R || !get(b, rr, cc) || seen[rr * R + cc] >= 0) continue;
        seen[rr * R + cc] = comps.length; stack.push(rr * R + cc);
      }
    }
    comps.push(comp);
  }
  // a sliver of the other side lies wholly against the cut; a real stroke reaches further in
  const depth = (i: number) => { const r = (i / R) | 0, c = i % R, v = slot === 'left' || slot === 'right' ? c : r; return Math.min(Math.abs(v - line), Math.abs(v - (line - 1))); };
  for (const k of comps) if (k.edge && k.cells.every((i) => depth(i) <= 3)) for (const i of k.cells) set(b, (i / R) | 0, i % R, false);
  return b;
}

/** Moves the ink to the middle of the cell (a radical cut out of its host, shown on a tile). */
function centerBits(b: Uint8Array): Uint8Array {
  let r0 = R, r1 = -1, c0 = R, c1 = -1;
  for (let r = 0; r < R; r++) for (let c = 0; c < R; c++) if (get(b, r, c)) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
  if (r1 < 0) return b;
  const dr = Math.round((R - 1 - r1 - r0) / 2), dc = Math.round((R - 1 - c1 - c0) / 2);
  const out = new Uint8Array(b.length);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (get(b, r, c)) set(out, r + dr, c + dc, true);
  return out;
}

/** A kanji with its radical erased, the rest left in place; `size` is the radical's share in bits. */
export function withoutRadical(ch: string, slot: Cut, rnd: Rng): { g: Glyph; size: number } {
  const clean = cleanBits(ch), size = splitBits(clean, slot);
  return { g: chalk(cutBits(clean, slot, size, false), rnd), size };
}

/** For tests: the split and the cut on a chalk glyph. */
export const radicalSplit = (g: Glyph, slot: Cut) => splitBits(b64d(g), slot);
export const cutRadical = (g: Glyph, slot: Cut, size: number, keepRadical: boolean) => b64e(cutBits(b64d(g), slot, size, keepRadical));
export const centerInk = (g: Glyph) => b64e(centerBits(b64d(g)));
