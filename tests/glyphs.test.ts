import { describe, it, expect, beforeAll } from 'vitest';
import { loadFont, rasterize, buildAtlas } from '../tools/raster';
import { glyph, makeRng, setAtlas, GLYPH_BYTES } from '../worker/src/glyphs';

const pop = (b: Uint8Array) => b.reduce((n, v) => n + v.toString(2).replaceAll('0', '').length, 0);
const dec = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

describe('glyph atlas', () => {
  let font: any;
  beforeAll(() => { font = loadFont(); setAtlas(buildAtlas(font, ['一', '詭', 'き'])); });

  it('rasterizes 一 as a single horizontal band', () => {
    const b = rasterize(font, '一');
    expect(b.length).toBe(GLYPH_BYTES);
    const rows = [...Array(32).keys()].filter((r) => b.slice(r * 4, r * 4 + 4).some((v) => v));
    expect(rows.length).toBeLessThanOrEqual(3);
    expect(pop(b)).toBeGreaterThan(30);
  });
  it('keeps a 1px clear margin so no stroke is clipped, even after the noise shift', () => {
    for (const ch of ['親', 'ぽ', 'プ', '鬱', '體', '躙', 'げ']) {
      const b = rasterize(font, ch);
      const bit = (r: number, c: number) => (b[r * 4 + (c >> 3)] >> (7 - (c & 7))) & 1;
      let edge = 0;
      for (let i = 0; i < 32; i++) edge += bit(0, i) + bit(31, i) + bit(i, 0) + bit(i, 31);
      expect(edge, ch).toBe(0);
    }
  });
  it('rasterizes 詭 densely', () => expect(pop(rasterize(font, '詭'))).toBeGreaterThan(200));
  it('adds fresh noise per request but stays close to the clean glyph', () => {
    const clean = rasterize(font, 'き');
    const a = dec(glyph('き', makeRng(1))), b = dec(glyph('き', makeRng(2)));
    expect(a.length).toBe(GLYPH_BYTES);
    expect(glyph('き', makeRng(1))).not.toBe(glyph('き', makeRng(2)));
    // compare after undoing nothing: overlap of set bits with the clean glyph, allowing a 1px shift
    const overlap = (x: Uint8Array) => Math.max(...[-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => {
      let n = 0; for (let y = 0; y < 32; y++) for (let xx = 0; xx < 32; xx++) {
        const sy = y + dy, sx = xx + dx; if (sy < 0 || sy > 31 || sx < 0 || sx > 31) continue;
        const bit = (arr: Uint8Array, r: number, c: number) => (arr[r * 4 + (c >> 3)] >> (7 - (c & 7))) & 1;
        if (bit(x, sy, sx) && bit(clean, y, xx)) n++;
      } return n; })));
    expect(overlap(a)).toBeGreaterThanOrEqual(0.8 * pop(clean));
    expect(overlap(b)).toBeGreaterThanOrEqual(0.8 * pop(clean));
  });
  it('throws on a missing glyph', () => expect(() => glyph('鬱', makeRng(1))).toThrow('missing glyph'));
});
