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
