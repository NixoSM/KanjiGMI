import { describe, it, expect } from 'vitest';
import { assemble, seedSql } from '../tools/assemble';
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
  it('spreads every type evenly across days', () => {
    // a bank shaped like the real one: hubs are the scarcest type
    const mix: Record<string, number> = { yomi: 0.4, kaki: 0.25, hub: 0.15, bunyomi: 0.2 };
    const big: Item[] = [];
    for (let b = 1 as Band; b <= 8; b++) {
      const per = BANDS.filter((x) => x === b).length * 30;
      let i = 0;
      for (const [t, share] of Object.entries(mix))
        for (let k = 0; k < Math.round(per * share); k++) big.push({ id: `b${b}-${i++}`, band: b, type: t as QType, prompt: 'x', answer: 'y', decoys: [] });
    }
    const byIdBig = new Map(big.map((i) => [i.id, i]));
    const ds = assemble(big, '2026-12-04', Infinity, 'k');
    expect(ds).toHaveLength(30);
    for (const d of ds) {
      const types = d.items.map((id) => byIdBig.get(id)!.type);
      for (let i = 1; i < 20; i++) expect(types[i]).not.toBe(types[i - 1]);
      const hubs = types.filter((t) => t === 'hub').length;
      expect(hubs).toBeGreaterThanOrEqual(1);
      expect(hubs).toBeLessThanOrEqual(5);
    }
  });
  it('can skip items already loaded, for a refill', () => {
    const first = assemble(items, '2026-12-04', 1, 's');
    const used = new Set(first[0].items);
    const more = assemble(items, '2026-12-05', Infinity, 's', used);
    expect(more).toHaveLength(2);
    for (const d of more) for (const id of d.items) expect(used.has(id)).toBe(false);
  });
  it('writes an append-only seed for a refill', () => {
    const ds = assemble(items, '2026-12-04', 1, 's');
    expect(seedSql(items, ds)).toMatch(/^DELETE FROM days;/);
    const sql = seedSql(items, ds, { append: true });
    expect(sql).not.toMatch(/DELETE/);
    expect(sql).toMatch(/INSERT OR IGNORE INTO items/);
    expect(sql).toMatch(/INSERT INTO days/);
  });
  it('respects maxDays', () => {
    expect(assemble(items, '2026-12-04', 1)).toHaveLength(1);
  });
});
