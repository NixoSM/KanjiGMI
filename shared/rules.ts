import type { Form, QType } from './types';

export const BANDS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8] as const;
export const GRACE_MS = 3000;
/** From this day on, days come from the difficulty score, so a question's band (its points, its hints) is its slot's. */
export const POSITION_BANDS_FROM = '2026-12-06';

/** The day rolls over at midnight JST (UTC+9); it was 04:00 until 2026-12-04 (Nicola). */
const DAY_SHIFT = 9 * 3600_000;
export function dayKey(t: number): string {
  return new Date(t + DAY_SHIFT).toISOString().slice(0, 10);
}

/** Formats whose answer is a reading (kana), as opposed to a kanji pick. */
export const READING: ReadonlySet<QType> = new Set<QType>(['yomi', 'bunyomi', 'slice', 'explode']);

/** Reading answers (word, sentence, half-erased word, exploded word) are typed from Q10 (index 9) on; from Q1 in hard mode. */
export function isTyped(index: number, type: QType, hard = false): boolean {
  return (hard || index >= 9) && READING.has(type);
}

/** Kana decoys added to the answer's own kana before typing starts; the caller caps the pool at 14. */
export function kanaExtra(index: number): number {
  return index <= 2 ? 2 : index <= 5 ? 4 : 7;
}
export const MAX_TILES = 14;

/** How many options a fill, hub or radical question shows (answer included). */
export function choiceCount(index: number, _type: QType): number {
  return index <= 5 ? 9 : index <= 11 ? 12 : 16;
}

/** How many kanji tiles a build-the-word (kaki) question shows, the answer's own included. */
export function kakiTiles(index: number): number {
  return index <= 8 ? 12 : 14;
}

const PICK = new Set<QType>(['kaki', 'fill', 'hub', 'radical']);
/** Reading recall needs no more than 30 s; common-kanji picks get 2 min; a 四字熟語 90 s. */
export function limitSec(type: QType): number {
  return type === 'yoji' ? 90 : PICK.has(type) ? 120 : 30;
}

/**
 * Tiles on a 四字熟語 board, its own blanks included: fewer as the blanks grow, since the order is hard enough.
 * With every character blank the reading is on the board, so the pool grows again, full of homophones.
 */
export function yojiTiles(blanks: number): number {
  return blanks <= 2 ? 8 : blanks === 3 ? 5 : 12;
}

export const FLAT_MS = 5000;
export const HARD_MULT = 1.15;

/** What a correct answer is worth: 15×band for the first 5 s, then falling linearly to 10×band at the limit; ×1.15 in hard mode. */
export function worth(band: number, elapsedMs: number, limit: number, hard: boolean): number {
  const span = limit * 1000 - FLAT_MS;
  const frac = span > 0 ? Math.min(1, Math.max(0, elapsedMs - FLAT_MS) / span) : 1;
  return Math.round((15 * band - 5 * band * frac) * (hard ? HARD_MULT : 1));
}

/** The numbers the client needs to draw the same curve. */
export function worthTable(band: number, hard: boolean): { full: number; base: number; flatMs: number } {
  const m = hard ? HARD_MULT : 1;
  return { full: Math.round(15 * band * m), base: Math.round(10 * band * m), flatMs: FLAT_MS };
}

export function nextStep(step: number, correct: boolean): number {
  // a miss never undoes her transformation (Nicola, 2026-12-05): she only advances
  return correct ? Math.min(19, step + 1) : step;
}

/** The step Sensei was on when each answer of a run was given, replayed from its history. */
export function stepsBefore(history: readonly (0 | 1)[]): number[] {
  let s = 0;
  return history.map((h) => { const before = s; s = nextStep(s, h === 1); return before; });
}

export function formOf(step: number): Form {
  return step < 4 ? 'kind' : step < 8 ? 'smug' : step < 12 ? 'angry' : step < 16 ? 'scary' : step < 19 ? 'ascended' : 'void';
}

/**
 * Every question format the game has. A Record, so adding a QType fails to compile until it is
 * listed here; every hand-placed day must use all of them (tools/check-bank.ts), so no format
 * quietly drops out of a curated day again.
 */
const FORMAT_SET: Record<QType, true> = {
  yomi: true, bunyomi: true, slice: true, match: true, kaki: true,
  fill: true, hub: true, radical: true, explode: true, yoji: true,
};
export const FORMATS = Object.keys(FORMAT_SET) as QType[];
/** 四字熟語 puzzles per day (Nicola, 2026-12-04). */
export const YOJI_PER_DAY = [2, 3] as const;

const MIN_TYPES = 6;
/** The day rules from the spec: variety, the typed tail, and matching only early. */
export function dayOk(types: QType[]): boolean {
  for (let i = 1; i < types.length; i++) if (types[i] === types[i - 1]) return false;
  if (new Set(types).size < MIN_TYPES) return false;
  if (types.slice(9).filter((t) => READING.has(t)).length < 8) return false;
  return types.every((t, i) => t !== 'match' || i <= 7);
}

/** When the next day's questions open (midnight JST), as epoch ms. */
export function nextRollover(now: number): number {
  const DAY = 86400_000;
  return Math.floor((now + DAY_SHIFT) / DAY) * DAY + DAY - DAY_SHIFT;
}
