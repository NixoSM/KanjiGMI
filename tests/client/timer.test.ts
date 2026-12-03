import { describe, it, expect } from 'vitest';
import { clientRemaining } from '../../client/src/timer';

describe('clientRemaining', () => {
  it('subtracts the time spent since the server sent the question', () => {
    expect(clientRemaining(90_000, 1_000, 5_600)).toBe(85_400);
    expect(clientRemaining(2_000, 0, 9_000)).toBe(0);
  });
});
