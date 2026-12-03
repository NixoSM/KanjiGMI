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
