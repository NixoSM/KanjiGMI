import { describe, it, expect } from 'vitest';
import { assemble } from '../tools/assemble';
import { BANDS } from '../shared/rules';
import type { Item, QType, Band } from '../shared/types';

const TYPES: QType[] = ['yomi', 'kaki', 'hub', 'bunyomi'];
function bank(days: number): Item[] {
  const out: Item[] = [];
  for (let b = 1 as Band; b <= 8; b++) {
    const per = BANDS.filter((x) => x === b).length * days;
    for (let i = 0; i < per; i++)
      out.push({ id: `b${b}-${i}`, band: b, type: TYPES[(i * 7 + b) % 4], prompt: 'x', answer: 'y', decoys: [] });
  }
  return out;
}

describe('assemble', () => {
  const items = bank(3);
  const byId = new Map(items.map((i) => [i.id, i]));
  const days = assemble(items, '2026-12-04');

  it('makes as many days as the bank allows, dated consecutively', () => {
    expect(days.map((d) => d.day)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
  });
  it('follows the band curve', () => {
    for (const d of days) expect(d.items.map((id) => byId.get(id)!.band)).toEqual([...BANDS]);
  });
  it('never reuses an item', () => {
    const all = days.flatMap((d) => d.items);
    expect(new Set(all).size).toBe(all.length);
  });
  it('never puts two items of the same type next to each other', () => {
    for (const d of days)
      for (let i = 1; i < 20; i++) expect(byId.get(d.items[i])!.type).not.toBe(byId.get(d.items[i - 1])!.type);
  });
  it('is deterministic', () => {
    expect(assemble(items, '2026-12-04')).toEqual(days);
  });
  it('stops when a band runs out', () => {
    const short = items.filter((i) => i.id !== 'b8-0');
    expect(assemble(short, '2026-12-04')).toHaveLength(2);
  });
  it('respects maxDays', () => {
    expect(assemble(items, '2026-12-04', 1)).toHaveLength(1);
  });
});
