import type { Item, QType } from './types';
import { isTyped } from './rules';

/**
 * How likely a player is to solve a question, from the word and the format it is asked in.
 *
 * A logistic model fitted on the real solve rates of 2026-12-04 and 2026-12-05 (40 questions, counted runs;
 * off by about 11 points on average). The inputs are the corpus rank of the exact spelling and reading
 * (content/difficulty/ranks.json, built by tools/difficulty/ranks.py), two hand tags 0–3
 * (content/difficulty/tags.tsv): `trap`, a reading or form that departs from what the kanji suggest, and
 * `noway`, nothing in the parts or familiar words leads to the answer; and the format, which depends on the
 * question's position (readings are typed from Q10).
 *
 * What the data said: the format weighs most (a half-erased typed reading costs as much as a word four
 * ranks rarer), then "no way in"; a trap barely hurts common words (相殺 was solved by 88%).
 */
export interface Meta { rank: number | null; trap: number; noway: number }

export type Format = 'tiles' | 'typed' | 'slice_tiles' | 'slice_typed' | 'explode' | 'pick' | 'match' | 'yoji';

const COEF = {
  base: 4.824, log10rank: -0.797, trap: -0.282, noway: -0.527,
  format: { tiles: 0, typed: -0.116, slice_tiles: -0.546, slice_typed: -1.315, explode: -1.704, pick: -0.757, match: 1.883, yoji: -0.79 } as Record<Format, number>,
};
/** A word missing from the frequency lists counts as this rare; radicals are single common kanji. */
const NO_RANK = 150000, RADICAL_RANK = 3000;

export function formatOf(type: QType, index: number): Format {
  const typed = isTyped(index, type);
  if (type === 'yomi' || type === 'bunyomi') return typed ? 'typed' : 'tiles';
  if (type === 'slice') return typed ? 'slice_typed' : 'slice_tiles';
  if (type === 'explode') return 'explode';
  if (type === 'match' || type === 'yoji') return type;
  return 'pick';
}

/** Expected share of players who solve `item` asked at `index` (0-based), 0–1. */
export function solveRate(item: Pick<Item, 'type'>, index: number, meta: Meta | undefined): number {
  const rank = meta?.rank ?? (item.type === 'radical' ? RADICAL_RANK : NO_RANK);
  const z = COEF.base + COEF.log10rank * Math.log10(rank) + COEF.trap * (meta?.trap ?? 0) + COEF.noway * (meta?.noway ?? 0)
    + COEF.format[formatOf(item.type, index)];
  return 1 / (1 + Math.exp(-z));
}

/**
 * The curve a day should follow, Q1 to Q20 (Nicola approved it on 2026-12-04 from three sample days): an open
 * first half like 2026-12-04, about 55% at Q10, and a hard tail.
 */
export const TARGET = [0.88, 0.85, 0.82, 0.79, 0.76, 0.72, 0.68, 0.64, 0.6, 0.56, 0.52, 0.48, 0.44, 0.4, 0.35, 0.3, 0.26, 0.22, 0.17, 0.1] as const;
