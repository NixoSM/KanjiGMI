import { GLYPH_RES, type Glyph, type QuestionView } from '../../shared/types';
import { layoutBoxes, extent, wrap, SLOTS_BELOW, BELOW, type Box } from './layouts';

export const CHALK = '#f3f1e7';
export const YELLOW = '#fbff86';
export const RED = '#e83b3b';
/** Blue chalk: kana that are given, not asked (okurigana). */
export const GIVEN = '#8ec8f0';
/** Layout units per glyph side; the bitmap has GLYPH_RES bits per side. */
const GRID = 32;
const ROW = GLYPH_RES / 8;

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

/** Paints a glyph bitmap into a box of 32 layout units; `scale` is device px per layout unit. */
export function paintGlyph(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number, scale: number, color: string) {
  paintGlyphPart(ctx, g, x, y, scale, color, 0, 0, GRID);
}

/**
 * Paints the size×size square (in layout units) of a glyph whose top-left corner is unit (r0, c0).
 * Runs of set bits become one rectangle; edges snap to device pixels and never shrink below one,
 * so no stroke disappears when a bit is smaller than a pixel.
 */
export function paintGlyphPart(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number, scale: number, color: string, r0: number, c0: number, size: number) {
  const b = bits(g), k = GLYPH_RES / GRID, bit = scale / k;
  const R0 = r0 * k, C0 = c0 * k, N = size * k;
  const edge = (o: number, i: number) => Math.floor(o + i * bit);
  ctx.fillStyle = color;
  for (let r = R0; r < R0 + N; r++) {
    const y0 = edge(y, r - R0), y1 = Math.max(y0 + 1, edge(y, r - R0 + 1));
    for (let c = C0; c < C0 + N; c++) {
      if (!((b[r * ROW + (c >> 3)] >> (7 - (c & 7))) & 1)) continue;
      let e = c;
      while (e + 1 < C0 + N && (b[r * ROW + ((e + 1) >> 3)] >> (7 - ((e + 1) & 7))) & 1) e++;
      const x0 = edge(x, c - C0), x1 = Math.max(x0 + 1, edge(x, e - C0 + 1));
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      c = e;
    }
  }
}

export { wrap } from './layouts';

export type Mark = 'none' | 'right' | 'wrong';

export interface BoardState {
  q: QuestionView;
  /** glyphs in the answer slots, in order */
  filled: Glyph[];
  /** after answering: the right answer and the teacher's red mark */
  reveal?: { answer: Glyph[]; mark: Mark; figure?: Glyph[] };
  /** matching: the lines drawn so far, and the dot picked up but not yet joined */
  picks?: [string, string][];
  held?: string;
}

/** Layouts painted from layoutBoxes rather than the classic line/hub painters. */
export const boxed = (q: QuestionView) => !['line', 'sentence'].includes(q.layout) || !!q.contextLine;

/** The glyph a box's ref points at. */
function glyphAt(q: QuestionView, ref: string, figure?: Glyph[]): Glyph | null {
  const p = ref.split('.');
  const n = (i: number) => Number(p[i]);
  switch (p[0]) {
    case 'lines': return q.lines[n(1)][n(2)];
    case 'readingLine': return q.readingLine![n(1)];
    case 'contextLine': return q.contextLine![n(1)];
    case 'pieces': return q.pieces![n(1)].g;
    case 'parts': return q.parts![n(1)].g;
    case 'slices': return q.slices![n(1)].g;
    case 'pairs': return q.pairs![p[1] as 'left' | 'right'][n(2)].g[n(3)];
    case 'figure': return figure?.[n(1)] ?? null;
  }
  return null;
}

/** Board origin (device px) and glyph pixel size for the boxed layouts; shared with hit-testing. */
export function boxFrame(q: QuestionView, W: number, H: number, gp: number, revealed = false): { boxes: Box[]; ox: number; oy: number } {
  // placed by the puzzle's own extent, so the revealed kanji appear exactly where the puzzle was
  const ext = extent(layoutBoxes(q, W / gp));
  const boxes = layoutBoxes(q, W / gp, revealed);
  const below = SLOTS_BELOW.has(q.layout) ? BELOW : 0;
  const oy = Math.max(0, Math.round((H / gp - ext.h - below) / 2)) * gp;
  return { boxes, ox: 0, oy };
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
  // the hardest typed questions send no count: no slots while answering, the revealed reading's length after
  const slots = (count: number | undefined, y: number) => {
    const n = count ?? (s.reveal ? s.reveal.answer.length : 0);
    // the given okurigana is printed in blue after the slots, so it is plain the answer stops before it
    const ok = q.okuri?.g ?? [];
    const sg = slotGp(n + ok.length), size = 40 * sg;
    const gap = 6 * sg, total = n * size + (n - 1) * gap, okW = ok.length ? ok.length * 34 * sg + 4 * sg : 0;
    const x0 = Math.round((W - total - okW) / 2);
    ok.forEach((g, i) => paintGlyph(ctx, g, x0 + total + 6 * sg + i * 34 * sg, y + 4 * sg, sg, GIVEN));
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
  if (boxed(q) && !(q.layout === 'match' && s.reveal)) {
    markBox = paintBoxed(ctx, s, W, H, gp, blinkOn, box, slots);
  } else if (q.layout === 'match') {
    // matching reveal: the right pairs written out, word then reading
    const width = Math.max(4, Math.floor((W - 4 * gp) / adv));
    const { lines } = wrap([s.reveal!.answer], undefined, width);
    const lineH = cell + 8 * gp;
    let y = Math.max(0, Math.round((H - lines.length * lineH) / 2));
    const y0 = y;
    let x0 = W, w = 0;
    for (const l of lines) { const x = row(l, y, () => (s.reveal!.mark === 'right' ? CHALK : YELLOW)); x0 = Math.min(x0, x); w = Math.max(w, l.length * adv); y += lineH; }
    markBox = { x: x0, y: y0, w, h: y - y0 - 8 * gp };
  } else {
    const width = Math.max(4, Math.floor((W - 4 * gp) / adv));
    const { lines, underline } = wrap(q.lines, q.underline, width);
    const lineH = cell + 8 * gp;
    const hasSlots = q.type !== 'kaki';
    const answerH = hasSlots ? 40 * slotGp(q.answerLen ?? 1) + 4 * gp : s.reveal ? slotSize : 0;
    let y = Math.max(0, Math.round((H - lines.length * lineH - answerH) / 2));
    const okN = q.okuri?.n ?? 0;
    lines.forEach((l, li) => {
      const inUl = (i: number) => !!underline && underline.line === li && i >= underline.from && i < underline.to;
      // okurigana: the end of the underlined word in a sentence, the end of the word on its own
      const given = (i: number) => okN > 0 && (underline ? underline.line === li && i >= underline.to - okN && i < underline.to : li === lines.length - 1 && i >= l.length - okN);
      const x0 = row(l, y, (i) => (given(i) ? GIVEN : inUl(i) ? YELLOW : CHALK));
      if (underline && underline.line === li) {
        ctx.fillStyle = YELLOW;
        const ux = x0 + underline.from * adv, uw = (underline.to - underline.from) * adv - 2 * gp;
        ctx.fillRect(ux, y + cell + 3 * gp, uw, 2 * gp);
      }
      y += lineH;
    });
    y += 4 * gp;
    if (hasSlots) {
      const { x0, w, h } = slots(q.answerLen, y);
      markBox = { x: x0, y, w, h };
    } else if (s.reveal) {
      const x0 = row(s.reveal.answer, y + 4 * gp, () => (s.reveal!.mark === 'right' ? CHALK : YELLOW));
      markBox = { x: x0 - 4 * gp, y, w: s.reveal.answer.length * adv + 6 * gp, h: slotSize };
    }
  }
  if (s.reveal && s.reveal.mark !== 'none' && markBox) paintMark(ctx, s.reveal.mark, markBox, gp, W);
}

type BoxFn = (x: number, y: number, size: number, style: 'solid' | 'dash' | 'dim') => void;
type SlotsFn = (n: number | undefined, y: number) => { x0: number; w: number; h: number };

/** A dashed chalk frame of any shape (a radical's gap). */
function dashRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gp: number) {
  const t = Math.max(1, Math.round(gp * 1.5)), seg = Math.max(2, Math.round(3 * gp));
  ctx.fillStyle = CHALK;
  for (let i = 0; i < w; i += seg * 2) { const len = Math.min(seg, w - i); ctx.fillRect(x + i, y, len, t); ctx.fillRect(x + i, y + h - t, len, t); }
  for (let i = 0; i < h; i += seg * 2) { const len = Math.min(seg, h - i); ctx.fillRect(x, y + i, t, len); ctx.fillRect(x + w - t, y + i, t, len); }
}

function paintBoxed(ctx: CanvasRenderingContext2D, s: BoardState, W: number, H: number, gp: number, blinkOn: boolean, box: BoxFn, slots: SlotsFn) {
  const { q } = s;
  const { boxes, ox, oy } = boxFrame(q, W, H, gp, !!s.reveal?.figure);
  const X = (u: number) => ox + u * gp, Y = (u: number) => oy + u * gp;
  const shown = s.reveal ? s.reveal.answer : s.filled;
  const ink = s.reveal ? (s.reveal.mark === 'right' ? CHALK : YELLOW) : CHALK;
  let mark: { x: number; y: number; w: number; h: number } | undefined;

  if (q.layout === 'explode' && !s.reveal?.figure) {
    // a faint smudge where the character was rubbed apart
    const ps = boxes.filter((b) => b.ref?.startsWith('pieces.'));
    const x0 = Math.min(...ps.map((b) => b.x)) - 4, y0 = Math.min(...ps.map((b) => b.y)) - 2;
    const x1 = Math.max(...ps.map((b) => b.x + b.w)) + 4, y1 = Math.max(...ps.map((b) => b.y + b.h)) + 2;
    ctx.fillStyle = 'rgba(243,241,231,0.07)';
    ctx.fillRect(X(Math.max(0, x0)), Y(Math.max(0, y0)), (x1 - Math.max(0, x0)) * gp, (y1 - Math.max(0, y0)) * gp);
  }
  const dots = new Map<string, Box>();
  for (const b of boxes) {
    const ref = b.ref ?? '';
    if (ref.startsWith('figure.')) {
      const g = glyphAt(q, ref, s.reveal?.figure);
      if (g) paintGlyph(ctx, g, X(b.x), Y(b.y), gp, ink);
      // radical items have no answer box: the red pen rings the four whole kanji
      if (q.layout === 'radical') {
        const r = { x: X(b.x), y: Y(b.y), w: b.w * gp, h: b.h * gp };
        mark = mark ? { x: Math.min(mark.x, r.x), y: Math.min(mark.y, r.y), w: Math.max(mark.x + mark.w, r.x + r.w) - Math.min(mark.x, r.x), h: Math.max(mark.y + mark.h, r.y + r.h) - Math.min(mark.y, r.y) } : r;
      }
      continue;
    }
    if (b.kind === 'glyph') {
      const g = glyphAt(q, ref);
      const given = ref.startsWith('slices.') && Number(ref.slice(7)) >= (q.slices?.length ?? 0) - (q.okuri?.n ?? 0);
      if (g) paintGlyph(ctx, g, X(b.x), Y(b.y), gp * (b.w / 32), given ? GIVEN : CHALK);
      continue;
    }
    if (b.kind === 'smear') { paintSmear(ctx, X(b.x), Y(b.y), b.w * gp, b.h * gp, gp, Number(ref.slice(6))); continue; }
    if (b.kind === 'arrow') {
      // chevron pointing into the centre (X□ reads arm → centre) or out of it
      const c = boxes.find((x) => x.ref === 'answer')!;
      let dx = b.x + 4 - (c.x + c.w / 2), dy = b.y + 4 - (c.y + c.h / 2);
      const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      if (ref.startsWith('arrow.in')) { dx = -dx; dy = -dy; }
      ctx.fillStyle = CHALK;
      const cx = b.x + 4, cy = b.y + 4;
      for (let k = -3; k <= 3; k++) ctx.fillRect(X(cx + dx * k * 1.5) - gp, Y(cy + dy * k * 1.5) - gp, 2 * gp, 2 * gp);
      for (let k = 1; k <= 3; k++) for (const side of [-1, 1]) {
        const tx = cx + dx * (4.5 - k * 1.5) + -dy * side * k * 1.5, ty = cy + dy * (4.5 - k * 1.5) + dx * side * k * 1.5;
        ctx.fillRect(X(tx) - gp, Y(ty) - gp, 2 * gp, 2 * gp);
      }
      continue;
    }
    if (b.kind === 'line') {
      ctx.fillStyle = CHALK;
      if (ref === 'equals') { ctx.fillRect(X(b.x), Y(b.y), b.w * gp, 2 * gp); ctx.fillRect(X(b.x), Y(b.y + b.h - 2), b.w * gp, 2 * gp); }
      if (ref === 'underline') {
        ctx.fillStyle = s.reveal ? ink : CHALK;
        ctx.fillRect(X(b.x), Y(b.y), b.w * gp, 2 * gp);
        shown.forEach((g, i) => paintGlyph(ctx, g, X(b.x + 2 + i * 34), Y(b.y - 34), gp, ink));
        mark = { x: X(b.x), y: Y(b.y - 36), w: b.w * gp, h: 38 * gp };
      }
      continue;
    }
    // boxes: the answer gap, radical slots, matching dots
    if (ref.startsWith('dot.')) {
      dots.set(ref.slice(4), b);
      ctx.fillStyle = s.held === ref.slice(4) ? YELLOW : CHALK;
      ctx.fillRect(X(b.x), Y(b.y), b.w * gp, b.h * gp);
      continue;
    }
    // a 四字熟語 has one box per blank (`answer.k`), filled in order; every other layout has one box
    const k = ref.startsWith('answer.') ? Number(ref.slice(7)) : 0;
    const g = shown[k];
    if (ref.startsWith('slot.') && b.w !== b.h) {
      // a radical's gap: a dashed frame the shape of the missing piece, drawn tight to the kanji
      if (!s.reveal) dashRect(ctx, X(b.x), Y(b.y), b.w * gp, b.h * gp, gp);
    } else if (!s.reveal) box(X(b.x), Y(b.y), b.w * gp, g ? 'solid' : k === shown.length && blinkOn ? 'dash' : 'dim');
    if (g) paintGlyph(ctx, g, X(b.x + 4), Y(b.y + 4), gp, ink);
    if (ref === 'answer') mark = { x: X(b.x), y: Y(b.y), w: b.w * gp, h: b.h * gp };
    if (ref.startsWith('answer.')) {
      // the red pen rings the whole idiom, given characters included
      const row = boxes.filter((x) => x.ref?.startsWith('answer.') || x.ref?.startsWith('lines.0.'));
      const e = extent(row), y0 = Math.min(...row.map((x) => x.y));
      mark = { x: X(e.x0), y: Y(y0), w: e.w * gp, h: (e.h - y0) * gp };
    }
    if (ref.startsWith('slot.')) {
      const r = { x: X(b.x), y: Y(b.y), w: b.w * gp, h: b.h * gp };
      mark = mark ? { x: Math.min(mark.x, r.x), y: Math.min(mark.y, r.y), w: Math.max(mark.x + mark.w, r.x + r.w) - Math.min(mark.x, r.x), h: Math.max(mark.y + mark.h, r.y + r.h) - Math.min(mark.y, r.y) } : r;
    }
  }
  // matching: chalk lines between joined dots
  for (const [l, r] of s.picks ?? []) {
    const a = dots.get(l), b = dots.get(r);
    if (!a || !b) continue;
    chalkLine(ctx, X(a.x + a.w), Y(a.y + a.h / 2), X(b.x), Y(b.y + b.h / 2), gp);
  }
  if (SLOTS_BELOW.has(q.layout)) {
    const ext = extent(boxes);
    const r = slots(q.answerLen, Y(ext.h + 4));
    mark = { x: r.x0, y: Y(ext.h + 4), w: r.w, h: r.h };
  }
  return mark;
}

/** Where the eraser went: a pale wash with a few streaks along the stroke of the wipe. */
function paintSmear(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gp: number, k: number) {
  ctx.fillStyle = 'rgba(243,241,231,0.08)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(243,241,231,0.07)';
  const along = w >= h, len = along ? w : h, across = along ? h : w;
  for (let i = 0; i < 4; i++) {
    const o = Math.floor(((i * 7 + k * 3) % 11) / 11 * across);
    const s = Math.floor(((i * 5 + k) % 7) / 7 * len * 0.3);
    if (along) ctx.fillRect(x + s, y + o, len - s, gp); else ctx.fillRect(x + o, y + s, gp, len - s);
  }
}

/** A hand-drawn chalk line: blocks stepped from one point to another. */
function chalkLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, gp: number) {
  ctx.fillStyle = CHALK;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / gp));
  for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n - gp), gp, 2 * gp);
}

/** The teacher's red pen: a ◯ around a right answer, a レ check across a wrong one. */
function paintMark(ctx: CanvasRenderingContext2D, mark: Mark, b: { x: number; y: number; w: number; h: number }, gp: number, W: number) {
  ctx.fillStyle = RED;
  const t = 2 * gp;
  if (mark === 'right') {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2 + 10 * gp, ry = b.h / 2 + 8 * gp;
    for (let a = 0; a < Math.PI * 2; a += 0.6 / Math.max(rx, ry) * gp) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), t, t);
    }
  } else {
    // a check that would run off the board goes over the answer's right end instead
    const x = Math.min(b.x + b.w + 4 * gp, W - 26 * gp), y = b.y + b.h / 2;
    for (let i = 0; i < 8; i++) ctx.fillRect(x + i * gp, y + i * gp * 1.2, t, t);
    for (let i = 0; i < 20; i++) ctx.fillRect(x + 8 * gp + i * gp * 0.8, y + 9.6 * gp - i * gp * 1.6, t, t);
  }
}
