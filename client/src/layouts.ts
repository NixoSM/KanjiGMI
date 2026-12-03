import type { QuestionView, Layout } from '../../shared/types';

/**
 * Pure board geometry, in glyph pixels (one bit of a 32×32 glyph = 1 unit).
 * `ref` says what goes in the box: a glyph path such as `lines.0.1`, `pieces.2`,
 * `slices.0`, `pairs.left.1.0`; `answer` for the slot the picked kanji fills;
 * `slot.N` for a radical's dashed box; `dot.l0` / `dot.r2` for matching dots;
 * `arrow.in.N` / `arrow.out.N` for hub arrows; `underline` for a context gap; `smear.N` for the
 * eraser marks over the wiped half of a sliced kanji.
 */
export interface Box { kind: 'glyph' | 'smear' | 'box' | 'arrow' | 'line'; x: number; y: number; w: number; h: number; ref?: string }

const G = 32, ADV = 34, SLOT = 40;

/** CSS px per glyph pixel. Desktop values are multiples of the stage unit `--u`. */
export function boardScale(layout: Layout, mode: 'desktop' | 'mobile'): number {
  if (mode === 'desktop') return layout === 'hub8' ? 1.5 : 2;
  return layout === 'sentence' || layout === 'match' ? 1 : layout === 'hub4' || layout === 'hub8' || layout === 'fill' ? 1.25 : 1.5;
}

/** A row of glyph boxes for `glyphs`, centred on `cx`, with null cells left out. */
function run(prefix: string, n: number, cx: number, y: number, isNull: (i: number) => boolean = () => false): Box[] {
  const x0 = Math.round(cx - (n * ADV - 2) / 2);
  const out: Box[] = [];
  for (let i = 0; i < n; i++) if (!isNull(i)) out.push({ kind: 'glyph', x: x0 + i * ADV, y, w: G, h: G, ref: `${prefix}.${i}` });
  return out;
}

/** `=` sign and the dashed answer box to the right of a figure ending at `x`, vertically centred on `cy`. */
function answerAfter(x: number, cy: number): Box[] {
  return [
    { kind: 'line', x: x + 6, y: cy - 4, w: 12, h: 8, ref: 'equals' },
    { kind: 'box', x: x + 24, y: cy - SLOT / 2, w: SLOT, h: SLOT, ref: 'answer' },
  ];
}

/** Layouts whose answer is a reading typed or tiled into slots under the figure. */
export const SLOTS_BELOW = new Set<Layout>(['slice', 'explode']);
export const BELOW = 44;

/** Glyph-pixel width of the answer: the longest choice. */
const answerChars = (v: QuestionView) => Math.max(1, ...(v.choices ?? []).map((c) => c.g.length));

export function layoutBoxes(v: QuestionView, widthGp: number): Box[] {
  const cx = Math.round(widthGp / 2);
  switch (v.layout) {
    case 'slice': {
      // each kanji half wiped off the board: the surviving half in chalk, an eraser smear over the rest
      const n = v.slices!.length, step = G + 12, x0 = Math.round(cx - (n * step - 12) / 2), out: Box[] = [];
      v.slices!.forEach((s, k) => {
        const x = x0 + k * step, y = 2, gone = G - s.keep;
        out.push({ kind: 'smear', ref: `smear.${k}`, ...(s.side === 'top' ? { x, y: y + s.keep, w: G, h: gone }
          : s.side === 'bottom' ? { x, y, w: G, h: gone }
          : s.side === 'left' ? { x: x + s.keep, y, w: gone, h: G }
          : { x, y, w: gone, h: G }) });
        out.push({ kind: 'glyph', x, y, w: G, h: G, ref: `slices.${k}` });
      });
      return out;
    }
    case 'explode': {
      // the server's jittered grid, centred
      const ps = v.pieces!, fw = Math.max(...ps.map((p) => p.x + G * p.s));
      const x0 = Math.round(cx - fw / 2);
      return ps.map((p, i) => ({ kind: 'glyph' as const, x: x0 + p.x, y: p.y + 2, w: G * p.s, h: G * p.s, ref: `pieces.${i}` }));
    }
    case 'hub8': {
      // a star: eight known characters on the compass points, arrows in reading order, the gap in the middle
      const d = 62, cy = d + G / 2, out: Box[] = [];
      out.push({ kind: 'box', x: cx - SLOT / 2, y: cy - SLOT / 2, w: SLOT, h: SLOT, ref: 'answer' });
      v.lines.forEach((line, i) => {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const ux = Math.cos(a), uy = Math.sin(a);
        const gx = Math.round(cx + ux * d - G / 2), gy = Math.round(cy + uy * d - G / 2);
        const known = line.findIndex((g) => g !== null);
        out.push({ kind: 'glyph', x: gx, y: gy, w: G, h: G, ref: `lines.${i}.${known}` });
        const r = d * 0.5;
        out.push({ kind: 'arrow', x: Math.round(cx + ux * r - 4), y: Math.round(cy + uy * r - 4), w: 8, h: 8, ref: `arrow.${line[1] === null ? 'in' : 'out'}.${i}` });
      });
      return out;
    }
    case 'radical': {
      // four characters missing the same piece: each part sits beside a dashed box where the piece goes
      const out: Box[] = [];
      const parts = v.parts!;
      const horiz = (s: string) => s !== 'top' && s !== 'bottom' && s !== 'wrap';
      const cellW = horiz(parts[0].slot) ? SLOT + G + 2 : SLOT;
      const cellH = horiz(parts[0].slot) ? SLOT : SLOT + G + 2;
      // tall cells go in one row; wide ones in one row when it fits, else a 2×2 grid
      const gapX = 20, gapY = 10;
      const cols = !horiz(parts[0].slot) || 4 * cellW + 3 * gapX <= widthGp ? 4 : 2;
      const total = cols * cellW + (cols - 1) * gapX;
      const x0 = Math.round(cx - total / 2);
      parts.forEach((p, i) => {
        const x = x0 + (i % cols) * (cellW + gapX), y = Math.floor(i / cols) * (cellH + gapY);
        // the rarer enclosing shapes are drawn as a box on the left (wrap: on top)
        const boxFirst = p.slot !== 'right' && p.slot !== 'bottom';
        if (horiz(p.slot)) {
          const bx = boxFirst ? x : x + G + 2, gx = boxFirst ? x + SLOT + 2 : x;
          out.push({ kind: 'box', x: bx, y, w: SLOT, h: SLOT, ref: `slot.${i}` });
          out.push({ kind: 'glyph', x: gx, y: y + 4, w: G, h: G, ref: `parts.${i}` });
        } else {
          const by = boxFirst ? y : y + G + 2, gy = boxFirst ? y + SLOT + 2 : y;
          out.push({ kind: 'box', x, y: by, w: SLOT, h: SLOT, ref: `slot.${i}` });
          out.push({ kind: 'glyph', x: x + 4, y: gy, w: G, h: G, ref: `parts.${i}` });
        }
      });
      return out;
    }
    case 'match': {
      // words on the left, readings on the right, a dot at each inner end to draw chalk lines between
      const { left, right } = v.pairs!;
      const lw = Math.max(...left.map((l) => l.g.length)) * ADV - 2, rw = Math.max(...right.map((r) => r.g.length)) * ADV - 2;
      const DOT = 8, mid = 40, total = lw + 6 + DOT + mid + DOT + 6 + rw;
      const x0 = Math.round(cx - total / 2), rowH = G + 12, out: Box[] = [];
      const ldot = x0 + lw + 6, rdot = ldot + DOT + mid, rx = rdot + DOT + 6;
      left.forEach((l, i) => {
        const y = i * rowH;
        l.g.forEach((_, c) => out.push({ kind: 'glyph', x: x0 + lw - (l.g.length - c) * ADV + 2, y, w: G, h: G, ref: `pairs.left.${i}.${c}` }));
        out.push({ kind: 'box', x: ldot, y: y + 12, w: DOT, h: DOT, ref: `dot.${l.id}` });
      });
      right.forEach((r, i) => {
        const y = i * rowH;
        out.push({ kind: 'box', x: rdot, y: y + 12, w: DOT, h: DOT, ref: `dot.${r.id}` });
        r.g.forEach((_, c) => out.push({ kind: 'glyph', x: rx + c * ADV, y, w: G, h: G, ref: `pairs.right.${i}.${c}` }));
      });
      return out;
    }
    case 'fill': {
      // the reading on top, the word below with a dashed box where the missing kanji goes
      const reading = run('readingLine', v.readingLine!.length, cx, 0);
      const word = v.lines[0], y = G + 10;
      const x0 = Math.round(cx - (word.length * (SLOT + 2) - 2) / 2), out: Box[] = [...reading];
      word.forEach((g, i) => {
        const x = x0 + i * (SLOT + 2);
        out.push(g === null ? { kind: 'box', x, y, w: SLOT, h: SLOT, ref: 'answer' } : { kind: 'glyph', x: x + 4, y: y + 4, w: G, h: G, ref: `lines.0.${i}` });
      });
      return out;
    }
    default: {
      if (!v.contextLine) return [];
      // kaki with a context phrase: the reading, then the phrase with a chalk underline where the word goes
      const reading = run('lines.0', v.lines[0].length, cx, 0);
      const ctx = v.contextLine, gapW = answerChars(v) * ADV + 6, y = G + 14;
      const widths = ctx.map((g) => (g === null ? gapW : ADV));
      const total = widths.reduce((a, b) => a + b, 0) - 2;
      let x = Math.round(cx - total / 2);
      const out: Box[] = [...reading];
      ctx.forEach((g, i) => {
        if (g === null) out.push({ kind: 'line', x, y: y + G + 2, w: gapW - 6, h: 3, ref: 'underline' });
        else out.push({ kind: 'glyph', x, y, w: G, h: G, ref: `contextLine.${i}` });
        x += widths[i];
      });
      return out;
    }
  }
}

/** Width and height of everything laid out, for sizing and centring the board. */
export function extent(boxes: Box[]): { w: number; h: number; x0: number } {
  if (!boxes.length) return { w: 0, h: 0, x0: 0 };
  const x0 = Math.min(...boxes.map((b) => b.x));
  return { x0, w: Math.max(...boxes.map((b) => b.x + b.w)) - x0, h: Math.max(...boxes.map((b) => b.y + b.h)) };
}

/**
 * Phone board: the glyph pixel in device px, and a height that fits the figure painted at it.
 * The height must use the rounded glyph pixel, or the figure clips at dpr 2.
 */
export function phoneBoard(v: QuestionView, cssW: number, dpr: number): { gp: number; cssH: number } {
  const gp = Math.max(1, Math.round(boardScale(v.layout, 'mobile') * dpr));
  const s = gp / dpr;
  const below = SLOTS_BELOW.has(v.layout) ? BELOW + 4 : 0;
  return { gp, cssH: Math.ceil((extent(layoutBoxes(v, cssW / s)).h + below + (v.contextLine ? 4 : 0) + 12) * s) };
}
