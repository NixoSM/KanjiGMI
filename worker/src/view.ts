import type { Item, QuestionView, Glyph } from '../../shared/types';
import { limitSec } from '../../shared/rules';
import { glyph, lineGlyphs, makeRng, type Rng } from './glyphs';

/** The private part of a question: which tile id is which character, which choice is right. */
export interface QState {
  /** seed for this question's chalk noise, so a resumed or replayed question renders identically */
  seed: number;
  /** tile chars in display order; tile id `t{i}` is tiles[i] */
  tiles?: string[];
  /** choice id `c{k}` shows spelling choices[k] of [answer, ...decoys]; 0 is right */
  choices?: number[];
}

function shuffle<T>(a: T[], rnd: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function makeState(item: Item, rnd: Rng): QState {
  const seed = Math.floor(rnd() * 2 ** 32);
  if (item.type === 'kaki') return { seed, choices: shuffle([0, 1, 2, 3], rnd) };
  const chars = item.type === 'hub' ? [item.answer, ...item.decoys] : [...item.answer, ...item.decoys];
  return { seed, tiles: shuffle(chars, rnd) };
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

/** What the player sees: glyph bitmaps and opaque ids only. */
export function render(item: Item, index: number, st: QState, remainingMs: number): QuestionView {
  const rnd = makeRng(st.seed);
  const base = { index, band: item.band, type: item.type, limitSec: limitSec(item.band, item.type, index), remainingMs };
  const tiles = st.tiles?.map((ch, i) => ({ id: `t${i}`, g: glyph(ch, rnd) }));
  switch (item.type) {
    case 'yomi':
      return { ...base, lines: [lineGlyphs(item.prompt, rnd)], tiles, answerLen: [...item.answer].length };
    case 'bunyomi': {
      const { lines, underline } = splitSentence(item.prompt, item.target!);
      return { ...base, lines: lines.map((l) => lineGlyphs(l, rnd)), underline, tiles, answerLen: [...item.answer].length };
    }
    case 'hub':
      return { ...base, lines: item.hub!.map((w) => [...w].map((ch) => (ch === '□' ? null : glyph(ch, rnd)))), tiles, answerLen: 1 };
    case 'kaki': {
      const words = [item.answer, ...item.decoys];
      return { ...base, lines: [lineGlyphs(item.prompt, rnd)], choices: st.choices!.map((w, k) => ({ id: `c${k}`, g: lineGlyphs(words[w], rnd) })) };
    }
    default:
      throw new Error(`type ${item.type} not rendered yet`);
  }
}

export function answerGlyphs(item: Item, seed: number): Glyph[] {
  return lineGlyphs(item.answer, makeRng((seed ^ 0x9e3779b9) >>> 0));
}

export function isCorrect(item: Item, st: QState, tiles?: unknown, choice?: unknown): boolean {
  if (item.type === 'kaki') {
    const m = typeof choice === 'string' ? /^c([0-3])$/.exec(choice) : null;
    return !!m && st.choices![Number(m[1])] === 0;
  }
  if (!Array.isArray(tiles) || tiles.length !== [...item.answer].length || new Set(tiles).size !== tiles.length) return false;
  const chars = tiles.map((id) => {
    const m = typeof id === 'string' ? /^t(\d{1,2})$/.exec(id) : null;
    return m ? st.tiles![Number(m[1])] : undefined;
  });
  return chars.every((c) => c !== undefined) && chars.join('') === item.answer;
}

/** The correct submission. Only ever sent when the deployment sets E2E=1 (local end-to-end tests). */
export function e2ePick(item: Item, st: QState): { tiles?: string[]; choice?: string } {
  if (item.type === 'kaki') return { choice: `c${st.choices!.indexOf(0)}` };
  const free = st.tiles!.map((ch, i) => ({ ch, id: `t${i}` }));
  return { tiles: [...item.answer].map((ch) => free.splice(free.findIndex((f) => f.ch === ch), 1)[0].id) };
}
