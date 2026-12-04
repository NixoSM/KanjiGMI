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
  if (mode === 'desktop') return layout === 'hub8' ? 1.5 : layout === 'hub4' ? 1.75 : 2;
  return layout === 'sentence' || layout === 'match' ? 1 : layout === 'hub4' || layout === 'hub8' || layout === 'fill' || layout === 'yoji' ? 1.25 : 1.5;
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
const answerChars = (v: QuestionView) => Math.max(1, v.tiles ? v.answerLen ?? 0 : 0, ...(v.choices ?? []).map((c) => c.g.length));

/**
 * `revealed`: a figure puzzle (radical, slice, explode) shows the real kanji in place of the puzzle,
 * as `figure.N` boxes inside the puzzle's own footprint.
 */
export function layoutBoxes(v: QuestionView, widthGp: number, revealed = false): Box[] {
  const boxes = puzzleBoxes(v, widthGp);
  if (!revealed) return boxes;
  const fig = (i: number, x: number, y: number): Box => ({ kind: 'glyph', x: Math.round(x), y: Math.round(y), w: G, h: G, ref: `figure.${i}` });
  if (v.layout === 'slice') return boxes.filter((b) => b.kind !== 'smear').map((b) => ({ ...b, ref: `figure.${b.ref!.split('.')[1]}` }));
  if (v.layout === 'radical') {
    // the whole kanji takes the place of its erased version, at the same size
    if (v.parts!.every((p) => p.size !== undefined)) return boxes.filter((b) => b.ref?.startsWith('parts.')).map((b) => ({ ...b, ref: `figure.${b.ref!.split('.')[1]}` }));
    return v.parts!.map((_, i) => {
      const cell = boxes.filter((b) => b.ref === `slot.${i}` || b.ref === `parts.${i}`), e = extent(cell), y0 = Math.min(...cell.map((b) => b.y));
      return fig(i, e.x0 + (e.w - G) / 2, y0 + (e.h - y0 - G) / 2);
    });
  }
  if (v.layout === 'explode') {
    const e = extent(boxes), y0 = Math.min(...boxes.map((b) => b.y)), n = 2, w = n * ADV - 2;
    return [0, 1].map((i) => fig(i, e.x0 + (e.w - w) / 2 + i * ADV, y0 + (e.h - y0 - G) / 2));
  }
  return boxes;
}

function puzzleBoxes(v: QuestionView, widthGp: number): Box[] {
  const cx = Math.round(widthGp / 2);
  switch (v.layout) {
    case 'slice': {
      // each kanji half wiped off the board: the surviving half in chalk, an eraser smear over the rest
      const n = v.slices!.length, step = G + 12, x0 = Math.round(cx - (n * step - 12) / 2), out: Box[] = [];
      v.slices!.forEach((s, k) => {
        const x = x0 + k * step, y = 2, gone = G - s.keep;
        // given okurigana is never wiped: no smear
        if (gone > 0) out.push({ kind: 'smear', ref: `smear.${k}`, ...(s.side === 'top' ? { x, y: y + s.keep, w: G, h: gone }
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
    case 'hub4': {
      // a cross: words read down or right through the blank, so X□ sits top and left, □X right and bottom;
      // arrows float halfway in the gap between the box and each kanji
      const d = 58, cy = d + G / 2, out: Box[] = [];
      out.push({ kind: 'box', x: cx - SLOT / 2, y: cy - SLOT / 2, w: SLOT, h: SLOT, ref: 'answer' });
      const lead = v.lines.map((l, i) => ({ l, i })).filter(({ l }) => l[1] === null), tail = v.lines.map((l, i) => ({ l, i })).filter(({ l }) => l[0] === null);
      const order = lead.length === 2 && tail.length === 2 ? [lead[0], lead[1], tail[0], tail[1]] : v.lines.map((l, i) => ({ l, i }));
      const arms: [number, number][] = [[0, -1], [-1, 0], [1, 0], [0, 1]];
      order.forEach(({ l, i }, k) => {
        const [ux, uy] = arms[k];
        const known = l.findIndex((g) => g !== null);
        out.push({ kind: 'glyph', x: cx + ux * d - G / 2, y: cy + uy * d - G / 2, w: G, h: G, ref: `lines.${i}.${known}` });
        const r = (SLOT / 2 + d - G / 2) / 2;
        out.push({ kind: 'arrow', x: Math.round(cx + ux * r - 4), y: Math.round(cy + uy * r - 4), w: 8, h: 8, ref: `arrow.${l[1] === null ? 'in' : 'out'}.${i}` });
      });
      return out;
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
      if (parts.every((p) => p.size !== undefined)) {
        // each kanji drawn where it sits, its radical erased; the dashed box covers exactly the gap
        const S = 44, gap = 16, total = 4 * S + 3 * gap, x0 = Math.round(cx - total / 2);
        parts.forEach((p, i) => {
          const x = x0 + i * (S + gap), k = Math.round((p.size! * S) / 32);
          out.push({ kind: 'glyph', x, y: 0, w: S, h: S, ref: `parts.${i}` });
          const r = p.slot === 'left' ? { x, y: 0, w: k, h: S } : p.slot === 'right' ? { x: x + S - k, y: 0, w: k, h: S }
            : p.slot === 'top' ? { x, y: 0, w: S, h: k } : { x, y: S - k, w: S, h: k };
          out.push({ kind: 'box', ...r, ref: `slot.${i}` });
        });
        return out;
      }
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
    case 'yoji': {
      // the four characters in a row of boxes; blanks are dashed answer boxes `answer.k`, filled left to right.
      // With every character blank, the reading sits on top.
      const reading = v.readingLine ? run('readingLine', v.readingLine.length, cx, 0) : [];
      const word = v.lines[0], y = v.readingLine ? G + 10 : 0;
      const x0 = Math.round(cx - (word.length * (SLOT + 4) - 4) / 2), out: Box[] = [...reading];
      let k = 0;
      word.forEach((g, i) => {
        const x = x0 + i * (SLOT + 4);
        out.push(g === null ? { kind: 'box', x, y, w: SLOT, h: SLOT, ref: `answer.${k++}` } : { kind: 'glyph', x: x + 4, y: y + 4, w: G, h: G, ref: `lines.0.${i}` });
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

type Underline = QuestionView['underline'];

/** Re-wraps the server's lines to `width` cells, never splitting the underlined span. */
export function wrap<T>(lines: T[][], underline: Underline, width: number): { lines: T[][]; underline: Underline } {
  const flat = lines.flat();
  let from = -1, to = -1;
  if (underline) {
    const off = lines.slice(0, underline.line).reduce((n, l) => n + l.length, 0);
    from = off + underline.from; to = off + underline.to;
  }
  const out: T[][] = [];
  let ul: Underline;
  let start = 0;
  while (start < flat.length) {
    let end = Math.min(flat.length, start + width);
    if (from < end && end < to && from > start) end = from;
    if (from >= start && to <= end && from >= 0) ul = { line: out.length, from: from - start, to: to - start };
    out.push(flat.slice(start, end));
    start = end;
  }
  return { lines: out, underline: ul };
}

const LINE_H = 40, SLOT_H = 44;
/**
 * The glyph pixel to paint at: `gp`, or less when the figure and its answer row would run off the board.
 * Hit-testing must use the same value, so both go through here.
 */
export function fitGp(v: QuestionView, W: number, H: number, gp: number): number {
  for (let pass = 0; pass < 3; pass++) {
    let units: number;
    if ((v.layout === 'line' || v.layout === 'sentence') && !v.contextLine) {
      const per = Math.max(4, Math.floor((W - 4 * gp) / (34 * gp)));
      units = wrap(v.lines, v.underline, per).lines.length * LINE_H + 4 + SLOT_H;
    } else if (v.layout === 'match') return gp;
    else units = extent(layoutBoxes(v, W / gp)).h + (SLOTS_BELOW.has(v.layout) ? BELOW : 0) + 4;
    if (units * gp <= H) return gp;
    gp = H / units;
  }
  return gp;
}
