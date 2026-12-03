import { describe, it, expect } from 'vitest';
import { BANDS, dayKey, limitSec, scoreFor, nextStep, formOf } from '../shared/rules';

describe('rules', () => {
  it('rolls the day over at 04:00 JST', () => {
    expect(dayKey(Date.parse('2026-12-03T18:59:00Z'))).toBe('2026-12-03');
    expect(dayKey(Date.parse('2026-12-03T19:00:00Z'))).toBe('2026-12-04');
  });
  it('gives lenient time limits', () => {
    expect(limitSec(4, 'yomi')).toBe(90);
    expect(limitSec(5, 'yomi')).toBe(120);
    expect(limitSec(5, 'bunyomi')).toBe(150);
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
