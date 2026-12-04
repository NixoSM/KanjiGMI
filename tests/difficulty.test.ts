import { describe, it, expect } from 'vitest';
import { solveRate, formatOf, TARGET } from '../shared/difficulty';

describe('solveRate', () => {
  const yomi = { type: 'yomi' as const };
  it('drops as a word gets rarer, trickier or harder to get into', () => {
    const base = solveRate(yomi, 0, { rank: 1000, trap: 0, noway: 0 });
    expect(solveRate(yomi, 0, { rank: 50000, trap: 0, noway: 0 })).toBeLessThan(base);
    expect(solveRate(yomi, 0, { rank: 1000, trap: 2, noway: 0 })).toBeLessThan(base);
    expect(solveRate(yomi, 0, { rank: 1000, trap: 0, noway: 2 })).toBeLessThan(base);
  });
  it('treats a word missing from the frequency lists as rare', () => {
    expect(solveRate(yomi, 0, { rank: null, trap: 0, noway: 0 })).toBeLessThan(solveRate(yomi, 0, { rank: 20000, trap: 0, noway: 0 }));
  });
  it('makes a typed half-erased reading harder than the same word on tiles', () => {
    const m = { rank: 5000, trap: 0, noway: 0 };
    expect(formatOf('slice', 12)).toBe('slice_typed');
    expect(solveRate({ type: 'slice' }, 12, m)).toBeLessThan(solveRate({ type: 'slice' }, 2, m));
    expect(solveRate({ type: 'slice' }, 2, m)).toBeLessThan(solveRate(yomi, 2, m));
  });
  it('has a target that only goes down', () => {
    for (let i = 1; i < 20; i++) expect(TARGET[i]).toBeLessThan(TARGET[i - 1]);
  });
});
