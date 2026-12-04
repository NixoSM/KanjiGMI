import type { Item, QuestionView, Glyph, Submission, Side } from '../../shared/types';
import { limitSec, isTyped, kanaExtra, choiceCount, kakiTiles, yojiTiles, worthTable, MAX_TILES } from '../../shared/rules';
import { matchesReading, toRomaji } from '../../shared/romaji';
import { glyph, lineGlyphs, makeRng, wipe, hasGlyph, withoutRadical, type Rng } from './glyphs';
import { radicalKey, partKey, isRadicalSlot, RADICAL_SHARE } from '../../shared/radicals';
import { GLYPH_RES } from '../../shared/types';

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

const PICKS = new Set(['fill', 'hub', 'radical']);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** kaki: the decoy kanji, from the item's ranked list, or else the kanji of its decoy words. */
function kakiPool(item: Item): string[] {
  const mine = [...item.answer];
  return [...new Set(item.kanji ?? item.decoys.flatMap((w) => [...w]))].filter((k) => !mine.includes(k));
}

export function makeState(item: Item, index: number, rnd: Rng, hard = false): QState {
  const seed = Math.floor(rnd() * 2 ** 32);
  if (item.type === 'match') return { seed, match: shuffle(range(item.pairs!.length), rnd) };
  if (PICKS.has(item.type)) return { seed, choices: shuffle(range(Math.min(choiceCount(index, item.type), item.decoys.length + 1)), rnd) };
  if (item.type === 'kaki') {
    const len = [...item.answer].length;
    return { seed, tiles: shuffle([...item.answer, ...kakiPool(item).slice(0, Math.max(0, kakiTiles(index) - len))], rnd) };
  }
  if (item.type === 'yoji') {
    const len = [...item.answer].length;
    return { seed, tiles: shuffle([...item.answer, ...(item.kanji ?? []).slice(0, Math.max(0, yojiTiles(len) - len))], rnd) };
  }
  if (isTyped(index, item.type, hard)) return { seed, typed: true };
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

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
/** Which half of each kanji survives: fixed per item, so every player gets the same puzzle; neighbours differ. */
function wipes(item: Item): { side: Side; keep: number }[] {
  let h = 0;
  for (const ch of item.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const keep = item.band <= 4 ? 18 : 15;
  const chars = [...item.prompt], stem = chars.length - [...(item.okuri ?? '')].length;
  // the given okurigana is never erased
  return chars.map((_, k) => ({ side: item.sides?.[k] ?? SIDES[(h + k) % 4], keep: k >= stem ? 32 : keep }));
}

/** The given okurigana, for the board (dimmed at the word's end) and the answer row (printed after it). */
function okuriView(item: Item, rnd: Rng): Pick<QuestionView, 'okuri'> {
  return item.okuri ? { okuri: { n: [...item.okuri].length, g: lineGlyphs(item.okuri, rnd) } } : {};
}

/**
 * Each kanji's pieces in their own jittered cluster (one row for two pieces, two rows for more), shuffled
 * inside it; the first kanji's cluster on the left. Cells are 46×44 around 32-unit pieces, so nothing touches.
 */
function scatter(n: number, split: number, rnd: Rng): { x: number; y: number; s: 1 }[] {
  const out: { x: number; y: number; s: 1 }[] = [];
  let x0 = 0;
  for (const [from, count] of [[0, split], [split, n - split]]) {
    const cols = count <= 2 ? count : Math.ceil(count / 2), rows = count <= 2 ? 1 : 2;
    const cells = shuffle(range(cols * rows), rnd).slice(0, count);
    cells.forEach((c, i) => {
      out[from + i] = { x: x0 + (c % cols) * 46 + Math.floor(rnd() * 13), y: Math.floor(c / cols) * 44 + (rows === 1 ? 22 : 0) + Math.floor(rnd() * 11), s: 1 };
    });
    x0 += cols * 46 + 24;
  }
  return out;
}

/**
 * A radical as it looks in place (⺮, 糹, ⻖), drawn from its radical form and centred on the tile.
 * A radical with no form for this position (an old loaded item) is drawn whole.
 */
function radicalGlyphs(item: Item, radical: string, rnd: Rng): Glyph[] {
  const key = isRadicalSlot(item.slot) ? radicalKey(item.slot, radical) : '';
  return key && hasGlyph(key) ? [glyph(key, rnd)] : lineGlyphs(radical, rnd);
}

/**
 * Each whole kanji with its radical erased, the rest left where it sits, so the gap shows the
 * kanji is unfinished; `size` (layout units) is how much of the cell the radical took.
 */
function radicalParts(item: Item, rnd: Rng): NonNullable<QuestionView['parts']> {
  const slot = item.slot!;
  if (isRadicalSlot(slot) && item.parts!.every((p) => hasGlyph(partKey(slot, p)))) {
    const size = Math.round(RADICAL_SHARE[slot] * 32);
    return item.parts!.map((p) => ({ g: glyph(partKey(slot, p), rnd), slot, size }));
  }
  if (!isRadicalSlot(slot) || !item.wholes?.every(hasGlyph)) return item.parts!.map((p) => ({ g: glyph(p, rnd), slot }));
  return item.wholes.map((w) => {
    const { g, size } = withoutRadical(w, slot, rnd);
    return { g, slot, size: Math.round((size * 32) / GLYPH_RES) };
  });
}

/** What the player sees: glyph bitmaps and opaque ids only. */
export function render(item: Item, index: number, st: QState, remainingMs: number, hard = false): QuestionView {
  const rnd = makeRng(st.seed);
  const typed = !!st.typed;
  const base = { index, band: item.band, type: item.type, limitSec: limitSec(item.type), remainingMs, worth: worthTable(item.band, hard) };
  const tiles = st.tiles?.map((ch, i) => ({ id: `t${i}`, g: glyph(ch, rnd) }));
  const options = [item.answer, ...item.decoys];
  const choices = st.choices?.map((w, k) => ({ id: `c${k}`, g: item.type === 'radical' ? radicalGlyphs(item, options[w], rnd) : lineGlyphs(options[w], rnd) }));
  // hard mode and the hardest typed questions (bands 7–8) keep the kana count to themselves
  const reading = { input: typed ? 'typed' as const : 'tiles' as const, tiles, answerLen: typed && (hard || item.band >= 7) ? undefined : [...item.answer].length, ...okuriView(item, rnd) };
  switch (item.type) {
    case 'yomi':
      return { ...base, ...reading, layout: 'line', lines: [lineGlyphs(item.prompt, rnd)] };
    case 'bunyomi': {
      const { lines, underline } = splitSentence(item.prompt, item.target!);
      return { ...base, ...reading, layout: 'sentence', lines: lines.map((l) => lineGlyphs(l, rnd)), underline };
    }
    case 'slice': {
      const w = wipes(item);
      return { ...base, ...reading, layout: 'slice', lines: [], slices: [...item.prompt].map((ch, k) => ({ g: wipe(glyph(ch, rnd), w[k].side, w[k].keep), ...w[k] })) };
    }
    case 'match': {
      const pairs = item.pairs!;
      return {
        ...base, input: 'match', layout: 'match', lines: [],
        pairs: { left: pairs.map((p, i) => ({ id: `l${i}`, g: lineGlyphs(p[0], rnd) })), right: st.match!.map((k, j) => ({ id: `r${j}`, g: lineGlyphs(pairs[k][1], rnd) })) },
      };
    }
    case 'kaki': {
      const context = { layout: 'line' as const, lines: [lineGlyphs(item.prompt, rnd)], contextLine: [...(item.context ?? '')].map((ch) => (ch === '―' ? null : glyph(ch, rnd))) };
      // a question in flight when build-the-word shipped still has its whole-word choices
      if (st.choices) return { ...base, ...context, input: 'choices', choices };
      return { ...base, ...context, input: 'tiles', tiles, answerLen: [...item.answer].length };
    }
    case 'fill':
      return { ...base, input: 'choices', layout: 'fill', lines: [[...item.prompt].map((ch) => (ch === '□' ? null : glyph(ch, rnd)))], readingLine: lineGlyphs(item.reading ?? '', rnd), choices };
    case 'hub':
      return { ...base, input: 'choices', layout: item.hub!.length === 8 ? 'hub8' : 'hub4', lines: item.hub!.map((w) => [...w].map((ch) => (ch === '□' ? null : glyph(ch, rnd)))), choices };
    case 'radical':
      return { ...base, input: 'choices', layout: 'radical', lines: [], parts: radicalParts(item, rnd), choices };
    case 'yoji': {
      // the four characters with their blanks; with every one blank, the reading goes on top
      const blanks = new Set(item.blanks ?? []);
      const cells = [...item.prompt].map((ch, i) => (blanks.has(i) ? null : glyph(ch, rnd)));
      return { ...base, input: 'tiles', layout: 'yoji', lines: [cells], ...(blanks.size === 4 ? { readingLine: lineGlyphs(item.reading ?? '', rnd) } : {}), tiles, answerLen: blanks.size };
    }
    case 'explode': {
      const at = scatter(item.parts!.length, item.split ?? Math.ceil(item.parts!.length / 2), rnd);
      return { ...base, ...reading, layout: 'explode', lines: [], pieces: item.parts!.map((p, i) => ({ g: glyph(p, rnd), ...at[i] })) };
    }
  }
}

/** On reveal, the real kanji behind a figure puzzle: the four whole kanji of a radical item, the word of a half-erased or exploded one. */
export function figureGlyphs(item: Item, seed: number): Glyph[] | undefined {
  const text = item.type === 'radical' ? item.wholes : item.type === 'slice' || item.type === 'explode' ? [...item.prompt] : undefined;
  return text && text.map((ch, i) => glyph(ch, makeRng((seed ^ (0x51ed27 + i)) >>> 0)));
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
  if (st.typed) {
    // a typed reading counts with or without the given okurigana (おもんばか or おもんばかる)
    const stems = item.answers ?? [item.answer];
    return typeof sub.typed === 'string' && matchesReading(sub.typed, item.okuri ? [...stems, ...stems.map((a) => a + item.okuri)] : stems);
  }
  const tiles = sub.tiles;
  // tiles may spell any accepted reading of the same length (一段落: いちだんらく or ひとだんらく)
  const accepted = [item.answer, ...(item.answers ?? [])].filter((a) => [...a].length === [...item.answer].length);
  if (!Array.isArray(tiles) || tiles.length !== [...item.answer].length || new Set(tiles).size !== tiles.length) return false;
  const chars = tiles.map((id) => {
    const m = typeof id === 'string' ? /^t(\d{1,2})$/.exec(id) : null;
    return m ? st.tiles![Number(m[1])] : undefined;
  });
  return chars.every((c) => c !== undefined) && accepted.includes(chars.join(''));
}

/** The correct submission. Only ever sent when the deployment sets E2E=1 (local end-to-end tests). */
export function e2ePick(item: Item, st: QState): Submission {
  if (st.match) return { pairs: st.match.map((_, i) => [`l${i}`, `r${st.match!.indexOf(i)}`] as [string, string]) };
  if (st.choices) return { choice: `c${st.choices.indexOf(0)}` };
  if (st.typed) return { typed: toRomaji(item.answer) };
  const free = st.tiles!.map((ch, i) => ({ ch, id: `t${i}` }));
  return { tiles: [...item.answer].map((ch) => free.splice(free.findIndex((f) => f.ch === ch), 1)[0].id) };
}
