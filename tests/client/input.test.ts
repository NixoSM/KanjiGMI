import { describe, it, expect } from 'vitest';
import { InputModel } from '../../client/src/input';

describe('InputModel', () => {
  it('fills answer slots from tiles, one use per tile', () => {
    const m = new InputModel('tiles', ['t0', 't1', 't2', 't3'], 3);
    m.pick('t2'); m.pick('t0');
    expect(m.canSubmit()).toBe(false);
    m.pick('t0');
    expect(m.value()).toEqual(['t2', 't0']);
    m.pick('t3');
    expect(m.canSubmit()).toBe(true);
    m.pick('t1');
    expect(m.value()).toEqual(['t2', 't0', 't3']);
    expect(m.used('t3')).toBe(true);
    m.erase();
    expect(m.used('t3')).toBe(false);
    expect(m.canSubmit()).toBe(false);
  });
  it('keeps a single pick for choices', () => {
    const m = new InputModel('choices', ['c0', 'c1', 'c2', 'c3'], 1);
    expect(m.canSubmit()).toBe(false);
    m.pick('c1'); m.pick('c3');
    expect(m.value()).toEqual(['c3']);
    expect(m.canSubmit()).toBe(true);
    m.pick('zz');
    expect(m.value()).toEqual(['c3']);
  });
  it('maps number keys to tiles 1–10', () => {
    const m = new InputModel('tiles', Array.from({ length: 10 }, (_, i) => `t${i}`), 3);
    expect(m.keyToId('1')).toBe('t0');
    expect(m.keyToId('0')).toBe('t9');
    expect(m.keyToId('x')).toBeUndefined();
  });
});

import { MatchInput } from '../../client/src/match';
describe('InputModel at the ramp sizes', () => {
  it('takes a tray of up to 14 tiles and keeps number keys on the first ten', () => {
    const ids = Array.from({ length: 14 }, (_, i) => `t${i}`);
    const m = new InputModel('tiles', ids, 5);
    m.pick('t13');
    expect(m.value()).toEqual(['t13']);
    expect(m.keyToId('0')).toBe('t9');
  });
});

describe('MatchInput', () => {
  it('joins a word to a reading, and a second pick for the word replaces its line', () => {
    const m = new MatchInput(['l0', 'l1', 'l2'], ['r0', 'r1', 'r2']);
    m.pick('l0'); expect(m.held()).toBe('l0');
    m.pick('r2');
    expect(m.pairs()).toEqual([['l0', 'r2']]);
    m.pick('l0'); m.pick('r1');
    expect(m.pairs()).toEqual([['l0', 'r1']]);
  });
  it('works from either side and frees a reading taken by another word', () => {
    const m = new MatchInput(['l0', 'l1', 'l2'], ['r0', 'r1', 'r2']);
    m.pick('r0'); m.pick('l1');
    m.pick('l2'); m.pick('r0');
    expect(m.pairs()).toEqual([['l2', 'r0']]);
  });
  it('can be answered only with all three lines', () => {
    const m = new MatchInput(['l0', 'l1', 'l2'], ['r0', 'r1', 'r2']);
    for (const [l, r] of [['l0', 'r1'], ['l1', 'r2']]) { m.pick(l); m.pick(r); }
    expect(m.canSubmit()).toBe(false);
    m.pick('l2'); m.pick('r0');
    expect(m.canSubmit()).toBe(true);
    m.undo();
    expect(m.pairs()).toHaveLength(2);
    m.clear();
    expect(m.pairs()).toEqual([]);
  });
  it('ignores unknown ids', () => {
    const m = new MatchInput(['l0'], ['r0']);
    m.pick('x9');
    expect(m.held()).toBeUndefined();
  });
});
