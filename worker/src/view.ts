import type { Item, QuestionView, Glyph, Submission } from '../../shared/types';
import { limitSec, isTyped, kanaExtra, choiceCount, MAX_TILES } from '../../shared/rules';
import { matchesReading, toRomaji } from '../../shared/romaji';
import { glyph, lineGlyphs, makeRng, type Rng } from './glyphs';

/** The private part of a question: which tile id is which character, which choice is right. */
export interface QState {
  /** seed for this question's chalk noise, so a resumed or replayed question renders identically */
  seed: number;
  /** tile chars in display order; tile id `t{i}` is tiles[i] */
  tiles?: string[];
  /** choice id `c{k}` shows option choices[k] of [answer, ...decoys]; 0 is right */
  choices?: number[];
  /** typed question: the answer is typed, nothing to shuffle */
  typed?: boolean;
  /** match: right-column id `r{k}` shows the reading of pair match[k] */
  match?: number[];
}

function shuffle<T>(a: T[], rnd: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const PICKS = new Set(['kaki', 'fill', 'hub', 'radical', 'explode']);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function makeState(item: Item, index: number, rnd: Rng): QState {
  const seed = Math.floor(rnd() * 2 ** 32);
  if (item.type === 'match') return { seed, match: shuffle(range(item.pairs!.length), rnd) };
  if (PICKS.has(item.type)) return { seed, choices: shuffle(range(Math.min(choiceCount(index, item.type), item.decoys.length + 1)), rnd) };
  if (isTyped(index, item.type)) return { seed, typed: true };
  const len = [...item.answer].length;
  const extra = Math.max(0, Math.min(kanaExtra(index), MAX_TILES - len, item.decoys.length));
  return { seed, tiles: shuffle([...item.answer, ...item.decoys.slice(0, extra)], rnd) };
}

const LINE = 13;

/** Breaks a sentence into board lines of at most LINE characters without splitting the target. */
export function splitSentence(text: string, target: [number, number]): { lines: string[]; underline: QuestionView['underline'] } {
  const chars = [...text];
  const lines: string[] = [];
  let start = 0;
  let underline: QuestionView['underline'];
  while (start < chars.length) {
    let end = Math.min(chars.length, start + LINE);
    if (end < chars.length) {
      if (target[0] < end && end < target[1]) end = target[0];
      const comma = chars.slice(start, end).lastIndexOf('、');
      if (comma >= 5 && !(target[0] <= start + comma && start + comma < target[1])) end = Math.min(end, start + comma + 1);
    }
    if (target[0] >= start && target[1] <= end) underline = { line: lines.length, from: target[0] - start, to: target[1] - start };
    lines.push(chars.slice(start, end).join(''));
    start = end;
  }
  return { lines, underline };
}

/** Four quarter offsets in −3..3 glyph px, never all zero. */
function offsets(rnd: Rng): [number, number][] {
  for (;;) {
    const o = range(4).map(() => [Math.floor(rnd() * 7) - 3, Math.floor(rnd() * 7) - 3] as [number, number]);
    if (o.some(([x, y]) => x !== 0 || y !== 0)) return o;
  }
}

/** Places pieces on a 96×64 field without overlapping boxes; the first piece may be drawn double size. */
function scatter(n: number, rnd: Rng): { x: number; y: number; s: 1 | 2 }[] {
  const W = 96, H = 64;
  for (let attempt = 0; ; attempt++) {
    const out: { x: number; y: number; s: 1 | 2 }[] = [];
    for (let i = 0; i < n; i++) {
      const s: 1 | 2 = i === 0 && n <= 4 && attempt < 30 && rnd() < 0.5 ? 2 : 1, size = 32 * s;
      let placed = false;
      for (let t = 0; t < 50 && !placed; t++) {
        const x = Math.floor(rnd() * (W - size + 1)), y = Math.floor(rnd() * (H - size + 1));
        if (out.every((p) => x + size <= p.x || p.x + 32 * p.s <= x || y + size <= p.y || p.y + 32 * p.s <= y)) { out.push({ x, y, s }); placed = true; }
      }
      if (!placed) break;
    }
    if (out.length === n) return out;
    if (attempt > 200) return range(n).map((i) => ({ x: (i % 3) * 32, y: Math.floor(i / 3) * 32, s: 1 }));
  }
}

/** What the player sees: glyph bitmaps and opaque ids only. */
export function render(item: Item, index: number, st: QState, remainingMs: number): QuestionView {
  const rnd = makeRng(st.seed);
  const typed = !!st.typed;
  const base = { index, band: item.band, type: item.type, limitSec: limitSec(item.band, item.type, index), remainingMs };
  const tiles = st.tiles?.map((ch, i) => ({ id: `t${i}`, g: glyph(ch, rnd) }));
  const options = [item.answer, ...item.decoys];
  const choices = st.choices?.map((w, k) => ({ id: `c${k}`, g: lineGlyphs(options[w], rnd) }));
  const reading = { input: typed ? 'typed' as const : 'tiles' as const, tiles, answerLen: [...item.answer].length };
  switch (item.type) {
    case 'yomi':
      return { ...base, ...reading, layout: 'line', lines: [lineGlyphs(item.prompt, rnd)] };
    case 'bunyomi': {
      const { lines, underline } = splitSentence(item.prompt, item.target!);
      return { ...base, ...reading, layout: 'sentence', lines: lines.map((l) => lineGlyphs(l, rnd)), underline };
    }
    case 'slice':
      return { ...base, ...reading, layout: 'slice', lines: [], slices: [...item.prompt].map((ch) => ({ g: glyph(ch, rnd), off: offsets(rnd) })) };
    case 'match': {
      const pairs = item.pairs!;
      return {
        ...base, input: 'match', layout: 'match', lines: [],
        pairs: { left: pairs.map((p, i) => ({ id: `l${i}`, g: lineGlyphs(p[0], rnd) })), right: st.match!.map((k, j) => ({ id: `r${j}`, g: lineGlyphs(pairs[k][1], rnd) })) },
      };
    }
    case 'kaki':
      return { ...base, input: 'choices', layout: 'line', lines: [lineGlyphs(item.prompt, rnd)], choices, contextLine: [...(item.context ?? '')].map((ch) => (ch === '―' ? null : glyph(ch, rnd))) };
    case 'fill':
      return { ...base, input: 'choices', layout: 'fill', lines: [[...item.prompt].map((ch) => (ch === '□' ? null : glyph(ch, rnd)))], readingLine: lineGlyphs(item.reading ?? '', rnd), choices };
    case 'hub':
      return { ...base, input: 'choices', layout: item.hub!.length === 8 ? 'hub8' : 'hub4', lines: item.hub!.map((w) => [...w].map((ch) => (ch === '□' ? null : glyph(ch, rnd)))), choices };
    case 'radical':
      return { ...base, input: 'choices', layout: 'radical', lines: [], parts: item.parts!.map((p) => ({ g: glyph(p, rnd), slot: item.slot! })), choices };
    case 'explode': {
      const at = scatter(item.parts!.length, rnd);
      return { ...base, input: 'choices', layout: 'explode', lines: [], pieces: item.parts!.map((p, i) => ({ g: glyph(p, rnd), ...at[i] })), choices };
    }
  }
}

export function answerGlyphs(item: Item, seed: number): Glyph[] {
  const text = item.type === 'match' ? item.pairs!.map((p) => p[0] + p[1]).join('・') : item.answer;
  return lineGlyphs(text, makeRng((seed ^ 0x9e3779b9) >>> 0));
}

export function isCorrect(item: Item, st: QState, sub: Submission): boolean {
  if (st.match) {
    const pairs = sub.pairs;
    if (!Array.isArray(pairs) || pairs.length !== st.match.length) return false;
    const seen = new Set<number>();
    for (const p of pairs) {
      const l = Array.isArray(p) && typeof p[0] === 'string' ? /^l(\d)$/.exec(p[0]) : null, r = Array.isArray(p) && typeof p[1] === 'string' ? /^r(\d)$/.exec(p[1]) : null;
      if (!l || !r) return false;
      const li = Number(l[1]), ri = Number(r[1]);
      if (seen.has(li) || st.match[ri] !== li) return false;
      seen.add(li);
    }
    return seen.size === st.match.length;
  }
  if (st.choices) {
    const m = typeof sub.choice === 'string' ? /^c(\d)$/.exec(sub.choice) : null;
    return !!m && st.choices[Number(m[1])] === 0;
  }
  if (st.typed) return typeof sub.typed === 'string' && matchesReading(sub.typed, item.answers ?? [item.answer]);
  const tiles = sub.tiles;
  if (!Array.isArray(tiles) || tiles.length !== [...item.answer].length || new Set(tiles).size !== tiles.length) return false;
  const chars = tiles.map((id) => {
    const m = typeof id === 'string' ? /^t(\d{1,2})$/.exec(id) : null;
    return m ? st.tiles![Number(m[1])] : undefined;
  });
  return chars.every((c) => c !== undefined) && chars.join('') === item.answer;
}

/** The correct submission. Only ever sent when the deployment sets E2E=1 (local end-to-end tests). */
export function e2ePick(item: Item, st: QState): Submission {
  if (st.match) return { pairs: st.match.map((_, i) => [`l${i}`, `r${st.match!.indexOf(i)}`] as [string, string]) };
  if (st.choices) return { choice: `c${st.choices.indexOf(0)}` };
  if (st.typed) return { typed: toRomaji(item.answer) };
  const free = st.tiles!.map((ch, i) => ({ ch, id: `t${i}` }));
  return { tiles: [...item.answer].map((ch) => free.splice(free.findIndex((f) => f.ch === ch), 1)[0].id) };
}
