import { describe, it, expect, beforeAll } from 'vitest';
import { loadFont, rasterize, buildAtlas } from '../tools/raster';
import { glyph, makeRng, setAtlas, GLYPH_BYTES, radicalSplit, cutRadical, centerInk } from '../worker/src/glyphs';

const pop = (b: Uint8Array) => b.reduce((n, v) => n + v.toString(2).replaceAll('0', '').length, 0);
const dec = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const R = 64, S = R / 8;
const bit = (arr: Uint8Array, r: number, c: number) => (arr[r * S + (c >> 3)] >> (7 - (c & 7))) & 1;

describe('glyph atlas', () => {
  let font: any;
  beforeAll(() => { font = loadFont(); setAtlas(buildAtlas(font, ['一', '詭', 'き'])); });

  it('rasterizes 一 as a single horizontal band', () => {
    const b = rasterize(font, '一');
    expect(b.length).toBe(GLYPH_BYTES);
    expect(b.length).toBe(R * R / 8);
    const rows = [...Array(R).keys()].filter((r) => b.slice(r * S, r * S + S).some((v) => v));
    expect(rows.length).toBeLessThanOrEqual(6);
    expect(pop(b)).toBeGreaterThan(120);
  });
  it('keeps a 2px clear margin so no stroke is clipped, even after the noise shift', () => {
    for (const ch of ['親', 'ぽ', 'プ', '鬱', '體', '躙', 'げ']) {
      const b = rasterize(font, ch);
      let edge = 0;
      for (let i = 0; i < R; i++) for (const k of [0, 1, R - 2, R - 1]) edge += bit(b, k, i) + bit(b, i, k);
      expect(edge, ch).toBe(0);
    }
  });
  it('rasterizes 詭 densely', () => expect(pop(rasterize(font, '詭'))).toBeGreaterThan(800));
  it('adds fresh noise per request but stays close to the clean glyph', () => {
    const clean = rasterize(font, 'き');
    const a = dec(glyph('き', makeRng(1))), b = dec(glyph('き', makeRng(2)));
    expect(a.length).toBe(GLYPH_BYTES);
    expect(glyph('き', makeRng(1))).not.toBe(glyph('き', makeRng(2)));
    // compare after undoing nothing: overlap of set bits with the clean glyph, allowing a 1px shift
    const sh = [-2, -1, 0, 1, 2];
    const overlap = (x: Uint8Array) => Math.max(...sh.flatMap((dx) => sh.map((dy) => {
      let n = 0; for (let y = 0; y < R; y++) for (let xx = 0; xx < R; xx++) {
        const sy = y + dy, sx = xx + dx; if (sy < 0 || sy >= R || sx < 0 || sx >= R) continue;
        if (bit(x, sy, sx) && bit(clean, y, xx)) n++;
      } return n; })));
    expect(overlap(a)).toBeGreaterThanOrEqual(0.8 * pop(clean));
    expect(overlap(b)).toBeGreaterThanOrEqual(0.8 * pop(clean));
  });
  it('throws on a missing glyph', () => expect(() => glyph('鬱', makeRng(1))).toThrow('missing glyph'));
});

describe('radical cut', () => {
  beforeAll(() => { setAtlas(buildAtlas(loadFont(), ['往', '花'])); });
  it('splits a left radical at the gap and keeps each side apart', () => {
    const g = glyph('往', makeRng(1));
    const at = radicalSplit(g, 'left');
    expect(at).toBeGreaterThan(R * 0.2);
    expect(at).toBeLessThan(R * 0.5);
    const rest = dec(cutRadical(g, 'left', at, false)), rad = dec(cutRadical(g, 'left', at, true));
    for (let r = 0; r < R; r++) for (let c = 0; c < R; c++) {
      if (c < at) expect(bit(rest, r, c)).toBe(0); else expect(bit(rad, r, c)).toBe(0);
    }
    expect(pop(rad)).toBeGreaterThan(50);
  });
  it('centres a cut-out radical on its tile', () => {
    const g = glyph('花', makeRng(2));
    const top = dec(centerInk(cutRadical(g, 'top', radicalSplit(g, 'top'), true)));
    const rows = [...Array(R).keys()].filter((r) => [...Array(R).keys()].some((c) => bit(top, r, c)));
    expect(Math.abs(rows[0] - (R - 1 - rows[rows.length - 1]))).toBeLessThanOrEqual(1);
  });
});
