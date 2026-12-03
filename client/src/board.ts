import type { Glyph, QuestionView } from '../../shared/types';

export const CHALK = '#f3f1e7';
export const YELLOW = '#fbff86';
export const RED = '#e83b3b';
const GRID = 32;

const cache = new Map<string, Uint8Array>();
function bits(g: Glyph): Uint8Array {
  let b = cache.get(g);
  if (!b) {
    b = Uint8Array.from(atob(g), (c) => c.charCodeAt(0));
    if (cache.size > 400) cache.clear();
    cache.set(g, b);
  }
  return b;
}

/** Paints a 32×32 glyph bitmap, one scale×scale block per set bit. */
export function paintGlyph(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number, scale: number, color: string) {
  const b = bits(g);
  ctx.fillStyle = color;
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    if ((b[r * 4 + (c >> 3)] >> (7 - (c & 7))) & 1) ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
  }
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

export type Mark = 'none' | 'right' | 'wrong';

export interface BoardState {
  q: QuestionView;
  /** glyphs in the answer slots, in order */
  filled: Glyph[];
  /** after answering: the right answer and the teacher's red mark */
  reveal?: { answer: Glyph[]; mark: Mark };
}

/**
 * Paints one question on the board canvas. `gp` is the size of one glyph pixel in device pixels.
 * Everything is drawn from bitmaps: the page holds no question text.
 */
export function paintBoard(cv: HTMLCanvasElement, s: BoardState, gp: number, blinkOn = true) {
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, cv.width, cv.height);
  const cell = GRID * gp, adv = cell + 2 * gp, W = cv.width, H = cv.height;
  const { q } = s;

  const row = (glyphs: (Glyph | null)[], y: number, color: (i: number) => string) => {
    const x0 = Math.round((W - glyphs.length * adv + 2 * gp) / 2);
    glyphs.forEach((g, i) => g && paintGlyph(ctx, g, x0 + i * adv, y, gp, color(i)));
    return x0;
  };
  const box = (x: number, y: number, size: number, style: 'solid' | 'dash' | 'dim') => {
    const t = Math.max(1, Math.round(gp * 1.5));
    ctx.fillStyle = style === 'dim' ? 'rgba(243,241,231,0.45)' : CHALK;
    const seg = style === 'solid' ? size : Math.max(2, Math.round(size / 9));
    for (let i = 0; i < size; i += style === 'solid' ? size : seg * 2) {
      const len = Math.min(seg, size - i);
      ctx.fillRect(x + i, y, len, t); ctx.fillRect(x + i, y + size - t, len, t);
      ctx.fillRect(x, y + i, t, len); ctx.fillRect(x + size - t, y + i, t, len);
    }
  };
  const slotSize = cell + 8 * gp;
  /** Answer slots shrink to fit the board width (five kana on a phone). */
  const slotGp = (n: number) => Math.max(1, Math.min(gp, Math.floor(W / (n * 40 + (n - 1) * 6 + 24))));
  const slots = (n: number, y: number) => {
    const sg = slotGp(n), size = 40 * sg;
    const gap = 6 * sg, total = n * size + (n - 1) * gap, x0 = Math.round((W - total) / 2);
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (size + gap);
      const g = s.reveal ? s.reveal.answer[i] : s.filled[i];
      const current = !s.reveal && i === s.filled.length;
      if (!s.reveal) box(x, y, size, s.filled[i] ? 'solid' : current ? (blinkOn ? 'dash' : 'dim') : 'dim');
      if (g) paintGlyph(ctx, g, x + 4 * sg, y + 4 * sg, sg, s.reveal ? (s.reveal.mark === 'right' ? CHALK : YELLOW) : CHALK);
    }
    return { x0, w: total, h: size };
  };

  let markBox: { x: number; y: number; w: number; h: number } | undefined;
  if (q.type === 'hub') {
    const cx = Math.round(W / 2), cy = Math.round(H / 2);
    const arms: [number, number][] = [[0, -1], [-1, 0], [1, 0], [0, 1]];
    const d = Math.min(Math.round(slotSize * 1.45), Math.floor(H / 2 - cell / 2 - 2 * gp), Math.floor(W / 2 - cell / 2 - 2 * gp));
    // classic layout: X□ compounds on the top and left arms, □X on the right and bottom,
    // so every arrow runs down or right through the blank
    const lead = q.lines.filter((l) => l[1] === null), tail = q.lines.filter((l) => l[0] === null);
    const placed = lead.length === 2 && tail.length === 2 ? [lead[0], lead[1], tail[0], tail[1]] : q.lines;
    placed.forEach((line, i) => {
      const [dx, dy] = arms[i];
      const known = line.find((g) => g) as Glyph;
      const into = line[1] === null; // X□: reads from the arm into the centre
      paintGlyph(ctx, known, cx + dx * d - cell / 2, cy + dy * d - cell / 2, gp, CHALK);
      // arrow between arm and centre, pointing in reading order
      const ax = cx + dx * d * 0.52, ay = cy + dy * d * 0.52;
      const dir = into ? -1 : 1;
      ctx.fillStyle = CHALK;
      for (let k = -3; k <= 3; k++) ctx.fillRect(ax + (dy ? 0 : k) * gp * 2 - gp, ay + (dx ? 0 : k) * gp * 2 - gp, 2 * gp, 2 * gp);
      for (let k = 1; k <= 3; k++) {
        const tx = ax + dx * dir * 6 * gp - dx * dir * k * 2 * gp, ty = ay + dy * dir * 6 * gp - dy * dir * k * 2 * gp;
        ctx.fillRect(tx + (dy ? k * 2 * gp : 0) - gp, ty + (dx ? k * 2 * gp : 0) - gp, 2 * gp, 2 * gp);
        ctx.fillRect(tx - (dy ? k * 2 * gp : 0) - gp, ty - (dx ? k * 2 * gp : 0) - gp, 2 * gp, 2 * gp);
      }
    });
    const x = cx - slotSize / 2, y = cy - slotSize / 2;
    const g = s.reveal ? s.reveal.answer[0] : s.filled[0];
    if (!s.reveal) box(x, y, slotSize, g ? 'solid' : blinkOn ? 'dash' : 'dim');
    if (g) paintGlyph(ctx, g, x + 4 * gp, y + 4 * gp, gp, s.reveal && s.reveal.mark !== 'right' ? YELLOW : CHALK);
    markBox = { x, y, w: slotSize, h: slotSize };
  } else {
    const width = Math.max(4, Math.floor((W - 4 * gp) / adv));
    const { lines, underline } = wrap(q.lines, q.underline, width);
    const lineH = cell + 8 * gp;
    const hasSlots = q.type !== 'kaki';
    const answerH = hasSlots ? 40 * slotGp(q.answerLen ?? 1) + 4 * gp : s.reveal ? slotSize : 0;
    let y = Math.max(0, Math.round((H - lines.length * lineH - answerH) / 2));
    lines.forEach((l, li) => {
      const inUl = (i: number) => !!underline && underline.line === li && i >= underline.from && i < underline.to;
      const x0 = row(l, y, (i) => (inUl(i) ? YELLOW : CHALK));
      if (underline && underline.line === li) {
        ctx.fillStyle = YELLOW;
        const ux = x0 + underline.from * adv, uw = (underline.to - underline.from) * adv - 2 * gp;
        ctx.fillRect(ux, y + cell + 3 * gp, uw, 2 * gp);
      }
      y += lineH;
    });
    y += 4 * gp;
    if (hasSlots) {
      const { x0, w, h } = slots(q.answerLen ?? 0, y);
      markBox = { x: x0, y, w, h };
    } else if (s.reveal) {
      const x0 = row(s.reveal.answer, y + 4 * gp, () => (s.reveal!.mark === 'right' ? CHALK : YELLOW));
      markBox = { x: x0 - 4 * gp, y, w: s.reveal.answer.length * adv + 6 * gp, h: slotSize };
    }
  }
  if (s.reveal && s.reveal.mark !== 'none' && markBox) paintMark(ctx, s.reveal.mark, markBox, gp);
}

/** The teacher's red pen: a ◯ around a right answer, a レ check across a wrong one. */
function paintMark(ctx: CanvasRenderingContext2D, mark: Mark, b: { x: number; y: number; w: number; h: number }, gp: number) {
  ctx.fillStyle = RED;
  const t = 2 * gp;
  if (mark === 'right') {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2 + 10 * gp, ry = b.h / 2 + 8 * gp;
    for (let a = 0; a < Math.PI * 2; a += 0.6 / Math.max(rx, ry) * gp) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), t, t);
    }
  } else {
    const x = b.x + b.w + 4 * gp, y = b.y + b.h / 2;
    for (let i = 0; i < 8; i++) ctx.fillRect(x + i * gp, y + i * gp * 1.2, t, t);
    for (let i = 0; i < 20; i++) ctx.fillRect(x + 8 * gp + i * gp * 0.8, y + 9.6 * gp - i * gp * 1.6, t, t);
  }
}
