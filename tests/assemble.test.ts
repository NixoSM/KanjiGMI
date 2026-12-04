import { describe, it, expect } from 'vitest';
import { assemble, seedSql } from '../tools/assemble';
import { BANDS } from '../shared/rules';
import type { Item, QType, Band } from '../shared/types';

/** A bank shaped like the real one: all nine formats early, reading formats dominating bands 5–8. */
const EARLY: Record<string, number> = { yomi: 0.2, bunyomi: 0.15, slice: 0.1, match: 0.1, kaki: 0.15, fill: 0.1, hub: 0.1, radical: 0.05, explode: 0.05 };
const LATE: Record<string, number> = { yomi: 0.3, bunyomi: 0.25, slice: 0.2, kaki: 0.08, fill: 0.06, hub: 0.05, radical: 0.03, explode: 0.03 };
function bank(days: number): Item[] {
  const out: Item[] = [];
  for (let b = 1 as Band; b <= 8; b++) {
    const per = BANDS.filter((x) => x === b).length * days;
    const mix = Object.entries(b <= 4 ? EARLY : LATE);
    const counts = mix.map(([, s]) => Math.floor(per * s));
    for (let k = 0; counts.reduce((a, c) => a + c, 0) < per; k++) counts[k % mix.length]++;
    let i = 0;
    mix.forEach(([t], j) => { for (let k = 0; k < counts[j]; k++) out.push({ id: `b${b}-${i++}`, band: b, type: t as QType, prompt: 'x', answer: 'y', decoys: [] }); });
  }
  return out;
}
const READING = new Set(['yomi', 'bunyomi', 'slice', 'explode']);

describe('assemble', () => {
  // six days is the smallest synthetic bank whose early bands hold six formats
  const items = bank(6);
  const byId = new Map(items.map((i) => [i.id, i]));
  const days = assemble(items, '2026-12-04', Infinity, 's');

  it('makes as many days as the bank allows, dated consecutively', () => {
    expect(days.map((d) => d.day)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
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
    expect(assemble(items, '2026-12-04', Infinity, 's')).toEqual(days);
  });
  it('stops when a band runs out', () => {
    const short = items.filter((i) => i.id !== 'b8-0');
    expect(assemble(short, '2026-12-04', Infinity, 's')).toHaveLength(5);
  });
  it('keeps the day rules on a full 30-day bank', () => {
    const big = bank(30);
    const byIdBig = new Map(big.map((i) => [i.id, i]));
    const ds = assemble(big, '2026-12-04', Infinity, 'k');
    expect(ds).toHaveLength(30);
    for (const d of ds) {
      const types = d.items.map((id) => byIdBig.get(id)!.type);
      for (let i = 1; i < 20; i++) expect(types[i]).not.toBe(types[i - 1]);
      expect(new Set(types).size).toBeGreaterThanOrEqual(6);
      expect(types.slice(9).filter((t) => READING.has(t)).length).toBeGreaterThanOrEqual(8);
      types.forEach((t, i) => { if (t === 'match') expect(i).toBeLessThanOrEqual(7); });
    }
  });
  it('can skip items already loaded, for a refill', () => {
    const first = assemble(items, '2026-12-04', 1, 's');
    const used = new Set(first[0].items);
    const more = assemble(items, '2026-12-05', Infinity, 's', used);
    expect(more).toHaveLength(5);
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
  it('writes a replace-from seed that clears that day onwards first', () => {
    const ds = assemble(items, '2026-12-03', 1, 's');
    const sql = seedSql(items, ds, { replaceFrom: '2026-12-03' });
    const X = "'2026-12-03'";
    expect(sql.split('\n').slice(0, 5)).toEqual([
      `DELETE FROM leaderboard WHERE day >= ${X};`,
      `DELETE FROM qstats WHERE day >= ${X};`,
      `DELETE FROM answers WHERE run_id IN (SELECT id FROM runs WHERE day >= ${X});`,
      `DELETE FROM runs WHERE day >= ${X};`,
      `DELETE FROM days WHERE day >= ${X};`,
    ]);
    expect(sql).not.toMatch(/DELETE FROM items;/);
    expect(sql).toMatch(/INSERT OR REPLACE INTO items/);
  });
  it('respects maxDays', () => {
    expect(assemble(items, '2026-12-04', 1, 's')).toHaveLength(1);
  });
});

import { replaceGuard } from '../tools/assemble';
describe('replaceGuard', () => {
  it('only replaces from today or earlier, so no kept day is still to be played', () => {
    expect(() => replaceGuard('2026-12-05', '2026-12-03')).toThrow(/too far ahead/);
    // tomorrow is fine: the seed then only adds items, so today's live day keeps its own
    expect(() => replaceGuard('2026-12-04', '2026-12-03')).not.toThrow();
    expect(() => replaceGuard('2026-12-03', '2026-12-03')).not.toThrow();
    expect(() => replaceGuard('2026-1-3', '2026-12-03')).toThrow(/YYYY-MM-DD/);
  });
});

describe('hand-placed days', () => {
  // a few days of slack, since the pinned items leave the pool
  const items = bank(9);
  // one day's worth: as many items of each band as the day has slots for it
  const pinned = [...new Set(BANDS)].flatMap((b) => items.filter((i) => i.band === b).slice(0, BANDS.filter((x) => x === b).length).map((i) => i.id));
  const days = assemble(items, '2026-12-04', Infinity, 's', new Set(), { '2026-12-05': pinned });
  it('puts a pinned day on its date, in its order, and generated days around it', () => {
    expect(days[0].day).toBe('2026-12-04');
    expect(days[1]).toEqual({ day: '2026-12-05', items: pinned });
    expect(days[2].day).toBe('2026-12-06');
  });
  it('never uses a pinned item on another day', () => {
    const others = days.filter((d) => d.day !== '2026-12-05').flatMap((d) => d.items);
    for (const id of pinned) expect(others).not.toContain(id);
  });
  it('only adds items when replacing from tomorrow, so the live day keeps its own', () => {
    const sql = seedSql(items, days.slice(1), { replaceFrom: '2026-12-05', today: '2026-12-04' });
    expect(sql).toContain('INSERT OR IGNORE INTO items');
    expect(sql).not.toContain('INSERT OR REPLACE');
    expect(seedSql(items, days, { replaceFrom: '2026-12-04', today: '2026-12-04' })).toContain('INSERT OR REPLACE INTO items');
  });
});
