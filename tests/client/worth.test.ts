import { describe, it, expect } from 'vitest';
import { worthNow } from '../../client/src/worth';
import { worth, worthTable } from '../../shared/rules';

describe('worthNow', () => {
  const w = { full: 60, base: 40, flatMs: 5000 };
  it('holds for 5 s, then falls to the base at the limit', () => {
    expect(worthNow(w, 30, 30_000)).toBe(60);
    expect(worthNow(w, 30, 25_000)).toBe(60);
    expect(worthNow(w, 30, 12_500)).toBe(50);
    expect(worthNow(w, 30, 0)).toBe(40);
  });
  it('agrees with the server for normal runs', () => {
    for (const band of [1, 3, 8]) for (const left of [120_000, 90_000, 31_000, 0]) {
      expect(worthNow(worthTable(band, false), 120, left)).toBe(worth(band, 120_000 - left, 120, false));
    }
  });
});
