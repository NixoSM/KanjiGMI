import { describe, it, expect } from 'vitest';
import { BANDS, dayKey, limitSec, scoreFor, nextStep, formOf, isTyped, kanaExtra, choiceCount } from '../shared/rules';

describe('rules', () => {
  it('rolls the day over at 04:00 JST', () => {
    expect(dayKey(Date.parse('2026-12-03T18:59:00Z'))).toBe('2026-12-03');
    expect(dayKey(Date.parse('2026-12-03T19:00:00Z'))).toBe('2026-12-04');
  });
  it('gives lenient time limits', () => {
    expect(limitSec(4, 'yomi', 0)).toBe(90);
    expect(limitSec(5, 'yomi', 8)).toBe(120);
    expect(limitSec(5, 'bunyomi', 8)).toBe(150);
  });
  it('gives typed questions 15 extra seconds', () => {
    expect(limitSec(5, 'yomi', 9)).toBe(limitSec(5, 'yomi', 8) + 15);
    expect(limitSec(5, 'kaki', 9)).toBe(limitSec(5, 'kaki', 8));
    // a word to rebuild from its parts before it can be read gets 20 s more
    expect(limitSec(5, 'explode', 3)).toBe(limitSec(5, 'yomi', 3) + 20);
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
  it('grows the tile pool and the choices', () => {
    expect(kanaExtra(0)).toBe(2);
    expect(kanaExtra(5)).toBe(4);
    expect(kanaExtra(8)).toBe(7);
    expect(choiceCount(0, 'hub')).toBe(4);
    expect(choiceCount(4, 'fill')).toBe(5);
    expect(choiceCount(7, 'radical')).toBe(6);
    expect(choiceCount(9, 'hub')).toBe(8);
    expect(choiceCount(2, 'kaki')).toBe(4);
    expect(choiceCount(9, 'kaki')).toBe(5);
  });
  it('scores band plus a first-third speed bonus', () => {
    expect(scoreFor(3, 0, 90)).toBe(45);
    expect(scoreFor(3, 30_000, 90)).toBe(30);
    expect(scoreFor(3, 60_000, 90)).toBe(30);
  });
  it('moves Sensei one step and clamps', () => {
    expect(nextStep(0, false)).toBe(0);
    expect(nextStep(19, true)).toBe(19);
    expect(nextStep(5, false)).toBe(4);
  });
  it('maps steps to forms', () => {
    expect(formOf(3)).toBe('kind'); expect(formOf(4)).toBe('smug');
    expect(formOf(18)).toBe('ascended'); expect(formOf(19)).toBe('void');
  });
  it('has 20 bands', () => expect(BANDS.length).toBe(20));
});
