import { describe, it, expect } from 'vitest';
import { paintGlyph, wrap } from '../../client/src/board';

function fakeCtx() {
  const calls: number[][] = [];
  return { calls, ctx: { fillStyle: '', fillRect: (...a: number[]) => calls.push(a) } as unknown as CanvasRenderingContext2D };
}
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

describe('paintGlyph', () => {
  // glyphs are 64×64 bits drawn into a box of 32 layout units: one bit is half a unit
  it('paints a set bit as a block half a layout unit wide', () => {
    const bytes = Array(512).fill(0); bytes[0] = 0x80;
    const { ctx, calls } = fakeCtx();
    paintGlyph(ctx, b64(bytes), 10, 20, 4, '#f3f1e7');
    expect(calls).toEqual([[10, 20, 2, 2]]);
    expect((ctx as any).fillStyle).toBe('#f3f1e7');
  });
  it('places the last bit at the bottom-right cell', () => {
    const bytes = Array(512).fill(0); bytes[511] = 0x01;
    const { ctx, calls } = fakeCtx();
    paintGlyph(ctx, b64(bytes), 0, 0, 2, '#fff');
    expect(calls).toEqual([[63, 63, 1, 1]]);
  });
  it('merges a run of set bits in a row into one rectangle', () => {
    const bytes = Array(512).fill(0); bytes[8] = 0xf0;
    const { ctx, calls } = fakeCtx();
    paintGlyph(ctx, b64(bytes), 0, 0, 2, '#fff');
    expect(calls).toEqual([[0, 1, 4, 1]]);
  });
  it('never drops a bit when a bit is smaller than a device pixel', () => {
    const bytes = Array(512).fill(0); bytes[0] = 0x40; // second bit only
    const { ctx, calls } = fakeCtx();
    paintGlyph(ctx, b64(bytes), 0, 0, 1, '#fff');
    expect(calls).toHaveLength(1);
    expect(calls[0][2]).toBeGreaterThanOrEqual(1);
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
  const full = btoa(String.fromCharCode(...Array(512).fill(0xff)));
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

import { layoutBoxes, boardScale, extent, type Box } from '../../client/src/layouts';
import type { QuestionView, Layout } from '../../shared/types';

describe('layoutBoxes', () => {
  const g = btoa(String.fromCharCode(...Array(512).fill(0xff)));
  const base = { index: 3, band: 3, type: 'yomi' as const, limitSec: 60, remainingMs: 1, worth: { full: 45, base: 30, flatMs: 5000 }, lines: [] as QuestionView['lines'], input: 'choices' as const };
  const kana = (n: number) => Array(n).fill(g);
  const choices = [0, 1, 2, 3].map((i) => ({ id: `c${i}`, g: kana(2) }));
  const views: Record<string, QuestionView> = {
    slice: { ...base, type: 'slice', input: 'typed', layout: 'slice', answerLen: 6, slices: (['top', 'right', 'bottom', 'left'] as const).map((side) => ({ g, side, keep: 16 })) },
    explode: { ...base, type: 'explode', input: 'tiles', layout: 'explode', answerLen: 4, pieces: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ g, x: (i % 4) * 44 + 3, y: Math.floor(i / 4) * 40 + 2, s: 1 as const })) },
    hub8: { ...base, type: 'hub', layout: 'hub8', choices, lines: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i % 2 ? [null, g] : [g, null])) },
    hub4: { ...base, type: 'hub', layout: 'hub4', choices, lines: [[g, null], [null, g], [g, null], [null, g]] },
    radical: { ...base, type: 'radical', layout: 'radical', choices, parts: [0, 1, 2, 3].map(() => ({ g, slot: 'left' as const })) },
    radicalTop: { ...base, type: 'radical', layout: 'radical', choices, parts: [0, 1, 2, 3].map(() => ({ g, slot: 'top' as const })) },
    match: { ...base, type: 'match', input: 'match', layout: 'match', pairs: { left: [0, 1, 2].map((i) => ({ id: `l${i}`, g: kana(3) })), right: [0, 1, 2].map((i) => ({ id: `r${i}`, g: kana(5) })) } },
    fill: { ...base, type: 'fill', layout: 'fill', choices, lines: [[g, g, null]], readingLine: kana(6) },
    kaki: { ...base, type: 'kaki', layout: 'line', choices, lines: [kana(4)], contextLine: [null, g, g, g, g] },
  };
  // smears are a wash behind a glyph, not a solid figure
  const solid = (b: Box) => b.kind !== 'line' && b.kind !== 'arrow' && b.kind !== 'smear';
  const overlap = (a: Box, b: Box) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

  for (const [name, v] of Object.entries(views)) {
    for (const [mode, cssW, cssH] of [['mobile', 354, 1000], ['desktop', 806, 272]] as const) {
      it(`${name} fits a ${mode} board`, () => {
        const s = boardScale(v.layout as Layout, mode);
        const W = cssW / s, boxes = layoutBoxes(v, W);
        expect(boxes.length).toBeGreaterThan(0);
        for (const b of boxes) { expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(W); expect(b.y).toBeGreaterThanOrEqual(0); }
        // room left under a sliced word for its answer slots
        if (mode === 'desktop') expect(extent(boxes).h + (v.layout === 'slice' || v.layout === 'explode' ? 44 : 0)).toBeLessThanOrEqual(cssH / s);
      });
    }
    it(`${name} boxes never overlap`, () => {
      const boxes = layoutBoxes(v, 300).filter(solid);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j]), `${boxes[i].ref} × ${boxes[j].ref}`).toBe(false);
    });
  }
  it('swaps the puzzle for the real kanji on reveal: whole kanji for radicals, the half-erased and exploded words', () => {
    for (const name of ['slice', 'explode', 'radical'] as const) {
      const boxes = layoutBoxes(views[name], 300, true);
      expect(boxes.some((b) => b.kind === 'smear' || b.ref?.startsWith('slot.') || b.ref?.startsWith('pieces.') || b.ref?.startsWith('parts.') || b.ref?.startsWith('slices.')), name).toBe(false);
      const figs = boxes.filter((b) => b.ref?.startsWith('figure.'));
      expect(figs.map((b) => b.ref), name).toEqual(name === 'radical' ? ['figure.0', 'figure.1', 'figure.2', 'figure.3'] : name === 'slice' ? ['figure.0', 'figure.1', 'figure.2', 'figure.3'] : ['figure.0', 'figure.1']);
      // in place: the figure stays inside the puzzle's own footprint, so nothing jumps
      const before = extent(layoutBoxes(views[name], 300)), after = extent(boxes);
      expect(after.h, name).toBeLessThanOrEqual(before.h);
    }
  });
  it('gives a four-arm compound room to breathe: arrows clear of the box and the kanji', () => {
    const boxes = layoutBoxes(views.hub4, 300);
    const arrows = boxes.filter((b) => b.kind === 'arrow'), solids = boxes.filter((b) => b.kind === 'glyph' || b.ref === 'answer');
    expect(arrows).toHaveLength(4);
    const gapTo = (a: Box, b: Box) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
    for (const a of arrows) for (const b of solids) expect(gapTo(a, b), `${a.ref} to ${b.ref}`).toBeGreaterThanOrEqual(6);
    // the blank-first words sit on the right and bottom arms, so every arrow runs down or right through the box
    const ans = boxes.find((b) => b.ref === 'answer')!;
    for (const b of boxes.filter((x) => x.kind === 'glyph')) {
      const line = Number(b.ref!.split('.')[1]), lead = views.hub4.lines[line][1] === null;
      if (lead) expect(b.x < ans.x || b.y < ans.y).toBe(true); else expect(b.x > ans.x || b.y > ans.y).toBe(true);
    }
  });
  it('draws eight arrows for an eight-arm hub and four dashed boxes for a radical', () => {
    expect(layoutBoxes(views.hub8, 300).filter((b) => b.kind === 'arrow')).toHaveLength(8);
    expect(layoutBoxes(views.radical, 300).filter((b) => b.kind === 'box' && b.ref?.startsWith('slot.'))).toHaveLength(4);
  });
  it('lays a wiped smear over the erased half of each sliced kanji', () => {
    const boxes = layoutBoxes(views.slice, 300);
    const glyphs = boxes.filter((b) => b.kind === 'glyph'), smears = boxes.filter((b) => b.kind === 'smear');
    expect(glyphs).toHaveLength(4);
    expect(smears).toHaveLength(4);
    const [top, right] = [0, 1].map((k) => ({ g: glyphs[k], m: smears[k] }));
    // kept top half: the smear covers the bottom 16 units; kept right half: the left 16
    expect(top.m).toMatchObject({ x: top.g.x, y: top.g.y + 16, w: 32, h: 16 });
    expect(right.m).toMatchObject({ x: right.g.x, y: right.g.y, w: 16, h: 32 });
  });
  it('leaves no answer box on the field of an exploded word: the reading goes in slots below', () => {
    expect(layoutBoxes(views.explode, 300).filter((b) => b.ref === 'answer')).toHaveLength(0);
  });
  it('gives every glyph box a path into the view', () => {
    for (const v of Object.values(views)) for (const b of layoutBoxes(v, 300)) if (b.kind === 'glyph') expect(b.ref).toMatch(/^(lines|readingLine|contextLine|pieces|parts|pairs|slices)\./);
  });
});

describe('paintBoard on the boxed layouts', () => {
  const g = btoa(String.fromCharCode(...Array(512).fill(0xff)));
  const base = { index: 3, band: 3, limitSec: 60, remainingMs: 1, lines: [], input: 'choices' } as any;
  const views: any[] = [
    { ...base, type: 'slice', input: 'tiles', layout: 'slice', answerLen: 4, slices: [{ g, side: 'top', keep: 16 }, { g, side: 'left', keep: 16 }] },
    { ...base, type: 'explode', input: 'tiles', layout: 'explode', answerLen: 4, pieces: [0, 1, 2, 3, 4, 5].map((i) => ({ g, x: (i % 3) * 44 + 3, y: Math.floor(i / 3) * 40 + 2, s: 1 })) },
    { ...base, type: 'hub', layout: 'hub8', lines: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i % 2 ? [null, g] : [g, null])) },
    { ...base, type: 'radical', layout: 'radical', parts: [0, 1, 2, 3].map(() => ({ g, slot: 'right' })) },
    { ...base, type: 'match', input: 'match', layout: 'match', pairs: { left: [0, 1, 2].map((i) => ({ id: `l${i}`, g: [g, g] })), right: [0, 1, 2].map((i) => ({ id: `r${i}`, g: [g, g, g] })) } },
    { ...base, type: 'fill', layout: 'fill', lines: [[g, null]], readingLine: [g, g, g, g] },
    { ...base, type: 'kaki', layout: 'line', lines: [[g, g, g]], contextLine: [null, g, g], choices: [{ id: 'c0', g: [g, g] }] },
  ];
  for (const v of views) for (const reveal of [undefined, { answer: [g, g], mark: 'wrong' as const }]) {
    it(`keeps ${v.layout}${v.contextLine ? '+context' : ''} inside an 806×272 board${reveal ? ' when revealed' : ''}`, () => {
      const rects: number[][] = [];
      const ctx = { fillStyle: '', clearRect() {}, fillRect: (...a: number[]) => rects.push(a) };
      paintBoard({ width: 806, height: 272, getContext: () => ctx } as any, { q: v, filled: [], reveal, picks: [['l0', 'r2']] }, v.layout === 'hub8' ? 1.5 : 2);
      expect(rects.length).toBeGreaterThan(0);
      for (const [x, y, w, h] of rects) { expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0); expect(x + w).toBeLessThanOrEqual(806); expect(y + h).toBeLessThanOrEqual(272); }
    });
  }
});

import { phoneBoard } from '../../client/src/layouts';
describe('phoneBoard', () => {
  it('sizes the phone board with the glyph pixel it is painted at, so nothing clips at dpr 2', () => {
    const g = btoa(String.fromCharCode(...Array(512).fill(0xff)));
    const hub8 = { index: 10, band: 5, type: 'hub', limitSec: 1, remainingMs: 1, input: 'choices', layout: 'hub8', lines: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i % 2 ? [null, g] : [g, null])) } as any;
    for (const dpr of [1, 2, 3]) {
      const { gp, cssH } = phoneBoard(hub8, 354, dpr);
      expect(Math.round(cssH * dpr)).toBeGreaterThanOrEqual(extent(layoutBoxes(hub8, (354 * dpr) / gp)).h * gp);
    }
  });
});

import { fitGp } from '../../client/src/layouts';
describe('fitGp', () => {
  const g = btoa(String.fromCharCode(...Array(512).fill(0xff)));
  it('shrinks the glyph pixel until a long sentence and its answer slots fit the board', () => {
    const v = { index: 3, band: 6, type: 'bunyomi', limitSec: 1, remainingMs: 1, input: 'tiles', layout: 'sentence', answerLen: 4,
      lines: [Array(13).fill(g), Array(13).fill(g), Array(6).fill(g)], underline: { line: 1, from: 2, to: 4 } } as any;
    const u = 5 / 6, W = 806 * u, H = 272 * u, gp = fitGp(v, W, H, 2 * u);
    expect(gp).toBeLessThan(2 * u);
    const per = Math.floor((W - 4 * gp) / (34 * gp));
    const rows = Math.ceil(32 / per);
    expect((rows * 40 + 4 + 44) * gp).toBeLessThanOrEqual(H);
  });
  it('leaves a figure that already fits alone', () => {
    const v = { index: 3, band: 6, type: 'yomi', limitSec: 1, remainingMs: 1, input: 'tiles', layout: 'line', answerLen: 3, lines: [[g, g]] } as any;
    expect(fitGp(v, 806, 272, 2)).toBe(2);
  });
  it('fits a boxed figure and the slots under it', () => {
    const v = { index: 3, band: 6, type: 'hub', limitSec: 1, remainingMs: 1, input: 'choices', layout: 'hub4', lines: [[g, null], [null, g], [g, null], [null, g]] } as any;
    const gp = fitGp(v, 400, 120, 2);
    expect(extent(layoutBoxes(v, 400 / gp)).h * gp).toBeLessThanOrEqual(120);
  });
});
