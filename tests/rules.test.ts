import { describe, it, expect } from 'vitest';
import { BANDS, dayKey, limitSec, worth, worthTable, kakiTiles, nextStep, stepsBefore, formOf, isTyped, kanaExtra, choiceCount, nextRollover } from '../shared/rules';

describe('rules', () => {
  it('replays the step Sensei was on at each answer; a miss leaves her where she is', () => {
    expect(stepsBefore([1, 1, 0, 1, 0, 0, 1])).toEqual([0, 1, 2, 2, 3, 3, 3]);
    expect(stepsBefore(Array(20).fill(1)).at(-1)).toBe(19);
  });
  it('rolls the day over at midnight JST', () => {
    expect(dayKey(Date.parse('2026-12-03T14:59:00Z'))).toBe('2026-12-03');
    expect(dayKey(Date.parse('2026-12-03T15:00:00Z'))).toBe('2026-12-04');
  });
  it('gives reading questions 30 s and kanji picks 2 min', () => {
    for (const t of ['yomi', 'bunyomi', 'slice', 'explode', 'match'] as const) expect(limitSec(t)).toBe(30);
    for (const t of ['kaki', 'fill', 'hub', 'radical'] as const) expect(limitSec(t)).toBe(120);
  });
  it('types reading answers from Q10 on', () => {
    expect(isTyped(8, 'yomi')).toBe(false);
    expect(isTyped(9, 'yomi')).toBe(true);
    expect(isTyped(19, 'slice')).toBe(true);
    expect(isTyped(9, 'explode')).toBe(true);
    expect(isTyped(8, 'explode')).toBe(false);
    expect(isTyped(9, 'bunyomi')).toBe(true);
    expect(isTyped(9, 'kaki')).toBe(false);
    expect(isTyped(15, 'radical')).toBe(false);
  });
  it('types every reading answer from Q1 in hard mode, never a pick', () => {
    expect(isTyped(0, 'yomi', true)).toBe(true);
    expect(isTyped(0, 'slice', true)).toBe(true);
    expect(isTyped(0, 'kaki', true)).toBe(false);
    expect(isTyped(0, 'match', true)).toBe(false);
    expect(isTyped(0, 'yomi')).toBe(false);
  });
  it('grows the tile pool and the choices', () => {
    expect(kanaExtra(0)).toBe(2);
    expect(kanaExtra(5)).toBe(4);
    expect(kanaExtra(8)).toBe(7);
    expect(choiceCount(0, 'fill')).toBe(9);
    expect(choiceCount(5, 'hub')).toBe(9);
    expect(choiceCount(6, 'hub')).toBe(12);
    expect(choiceCount(11, 'radical')).toBe(12);
    expect(choiceCount(12, 'radical')).toBe(16);
    expect(kakiTiles(8)).toBe(12);
    expect(kakiTiles(9)).toBe(14);
  });
  it('keeps full points for 5 s, then falls to the base at the limit', () => {
    expect(worth(4, 0, 30, false)).toBe(60);
    expect(worth(4, 5000, 30, false)).toBe(60);
    expect(worth(4, 17_500, 30, false)).toBe(50);
    expect(worth(4, 30_000, 30, false)).toBe(40);
    expect(worth(4, 99_000, 30, false)).toBe(40);
    expect(worth(4, 0, 30, true)).toBe(69);
    expect(worth(4, 30_000, 30, true)).toBe(46);
    expect(worthTable(4, false)).toEqual({ full: 60, base: 40, flatMs: 5000 });
  });
  it('moves Sensei one step and clamps', () => {
    expect(nextStep(0, false)).toBe(0);
    expect(nextStep(19, true)).toBe(19);
    expect(nextStep(5, false)).toBe(5);
  });
  it('maps steps to forms', () => {
    expect(formOf(3)).toBe('kind'); expect(formOf(4)).toBe('smug');
    expect(formOf(18)).toBe('ascended'); expect(formOf(19)).toBe('void');
  });
  it('has 20 bands', () => expect(BANDS.length).toBe(20));
});

describe('nextRollover', () => {
  it('is the next midnight in Japan', () => {
    // 2026-12-04 13:00 UTC = 22:00 JST → 2026-12-05 00:00 JST = 2026-12-04 15:00 UTC
    expect(new Date(nextRollover(Date.UTC(2026, 11, 4, 13))).toISOString()).toBe('2026-12-04T15:00:00.000Z');
    // 23:59 JST: one minute to go
    expect(nextRollover(Date.UTC(2026, 11, 4, 14, 59)) - Date.UTC(2026, 11, 4, 14, 59)).toBe(60_000);
    // exactly midnight JST opens a new day: the next one is 24 h away
    expect(nextRollover(Date.UTC(2026, 11, 4, 15)) - Date.UTC(2026, 11, 4, 15)).toBe(86400_000);
  });
});
