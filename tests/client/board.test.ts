import { describe, it, expect } from 'vitest';
import { paintGlyph, wrap } from '../../client/src/board';

function fakeCtx() {
  const calls: number[][] = [];
  return { calls, ctx: { fillStyle: '', fillRect: (...a: number[]) => calls.push(a) } as unknown as CanvasRenderingContext2D };
}
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

describe('paintGlyph', () => {
  it('paints one scale×scale block per set bit', () => {
    const bytes = Array(128).fill(0); bytes[0] = 0x80;
    const { ctx, calls } = fakeCtx();
    paintGlyph(ctx, b64(bytes), 10, 20, 3, '#f3f1e7');
    expect(calls).toEqual([[10, 20, 3, 3]]);
    expect((ctx as any).fillStyle).toBe('#f3f1e7');
  });
  it('places the last bit at the bottom-right cell', () => {
    const bytes = Array(128).fill(0); bytes[127] = 0x01;
    const { ctx, calls } = fakeCtx();
    paintGlyph(ctx, b64(bytes), 0, 0, 2, '#fff');
    expect(calls).toEqual([[62, 62, 2, 2]]);
  });
});

describe('wrap', () => {
  it('re-wraps board lines to the width without splitting the underlined word', () => {
    const lines = [Array(13).fill('g'), Array(5).fill('g')];
    const out = wrap(lines, { line: 0, from: 9, to: 12 }, 10);
    expect(out.lines.map((l) => l.length)).toEqual([9, 9]);
    expect(out.underline).toEqual({ line: 1, from: 0, to: 3 });
  });
  it('leaves short lines alone', () => {
    const out = wrap([['a', 'b']], { line: 0, from: 0, to: 1 }, 10);
    expect(out.lines).toEqual([['a', 'b']]);
    expect(out.underline).toEqual({ line: 0, from: 0, to: 1 });
  });
});

import { paintBoard } from '../../client/src/board';
describe('paintBoard', () => {
  const full = btoa(String.fromCharCode(...Array(128).fill(0xff)));
  const hub = { index: 3, band: 1, type: 'hub', limitSec: 90, remainingMs: 1, lines: [[full, null], [null, full], [full, null], [null, full]], tiles: [], answerLen: 1 } as any;
  for (const [W, H, gp] of [[806, 272, 2], [1209, 408, 3], [350, 180, 1], [1050, 540, 4], [700, 360, 3]]) {
    it(`keeps every compound-puzzle stroke inside a ${W}×${H} board at ${gp}px`, () => {
      const rects: number[][] = [];
      const ctx = { fillStyle: '', clearRect() {}, fillRect: (...a: number[]) => rects.push(a) };
      paintBoard({ width: W, height: H, getContext: () => ctx } as any, { q: hub, filled: [] }, gp);
      for (const [x, y, w, h] of rects) {
        expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(W); expect(y + h).toBeLessThanOrEqual(H);
      }
    });
  }
});
