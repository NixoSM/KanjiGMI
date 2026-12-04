import { describe, it, expect } from 'vitest';
import { assemble, seedSql, wordOf, type MetaTable } from '../tools/assemble';
import { dayOk } from '../shared/rules';
import { solveRate } from '../shared/difficulty';
import type { Item, QType, Band } from '../shared/types';

/**
 * A bank shaped like the real one: per day one of each pick, a match, an explode, three 四字熟語, a kun-yomi word
 * and plenty of readings, with words spread over a range of corpus ranks so the curve has something to work with.
 */
const PER_DAY: Partial<Record<QType, number>> = { match: 1, kaki: 1, fill: 1, hub: 1, radical: 1, explode: 1, yoji: 3, yomi: 6, bunyomi: 5, slice: 4 };
function bank(days: number): { items: Item[]; meta: MetaTable } {
  const items: Item[] = [], meta: MetaTable = {};
  let n = 0;
  for (const [t, k] of Object.entries(PER_DAY) as [QType, number][]) {
    for (let i = 0; i < k * days + 1; i++) {
      const id = `b${1 + (n % 8)}-${String(n).padStart(3, '0')}`;
      items.push({ id, band: (1 + (n % 8)) as Band, type: t, prompt: `w${n}`, answer: `a${n}`, wholes: [`h${n}`], pairs: [[`m${n}`, 'x']], decoys: [] });
      meta[id] = { rank: Math.round(10 ** (2 + 3.5 * (((n * 7919) % 97) / 97))), trap: n % 3 === 0 ? 1 : 0, noway: n % 5 === 0 ? 1 : 0 };
      n++;
    }
  }
  for (let i = 0; i < days + 1; i++) {
    const id = `b5-k${i}`;
    items.push({ id, band: 5, type: 'yomi', prompt: `k${i}`, answer: 'y', okuri: 'る', decoys: [] });
    meta[id] = { rank: 3000, trap: 0, noway: 0 };
  }
  return { items, meta };
}
const READING = new Set(['yomi', 'bunyomi', 'slice', 'explode']);
const S = '2026-12-06';

describe('assemble', () => {
  const { items, meta } = bank(8);
  const byId = new Map(items.map((i) => [i.id, i]));
  const days = assemble(items, S, Infinity, 's', new Set(), {}, meta);
  const types = (d: { items: string[] }) => d.items.map((id) => byId.get(id)!.type);

  it('makes as many days as the bank allows, dated consecutively', () => {
    expect(days.length).toBeGreaterThanOrEqual(7);
    days.forEach((d, k) => expect(d.day).toBe(new Date(Date.parse(S) + k * 86400_000).toISOString().slice(0, 10)));
  });
  it('puts every format on every day, with 2–3 四字熟語 and a kun-yomi word', () => {
    for (const d of days) {
      const ts = types(d);
      expect(new Set(ts).size).toBe(10);
      const yoji = ts.filter((t) => t === 'yoji').length;
      expect(yoji).toBeGreaterThanOrEqual(2);
      expect(yoji).toBeLessThanOrEqual(3);
      expect(d.items.filter((id) => byId.get(id)!.okuri).length).toBe(1);
    }
  });
  it('keeps the day rules: no format twice in a row, match by Q8, readings rule the typed half', () => {
    for (const d of days) {
      const ts = types(d);
      for (let i = 1; i < 20; i++) expect(ts[i]).not.toBe(ts[i - 1]);
      ts.forEach((t, i) => { if (t === 'match') expect(i).toBeLessThanOrEqual(7); });
      expect(ts.slice(9).filter((t) => READING.has(t)).length).toBeGreaterThanOrEqual(8);
      expect(dayOk(ts)).toBe(true);
    }
  });
  it('follows the difficulty curve: an open start and a hard end', () => {
    const mean = (i: number) => days.reduce((a, d) => a + solveRate(byId.get(d.items[i])!, i, meta[d.items[i]]), 0) / days.length;
    expect(mean(0)).toBeGreaterThan(0.7);
    expect(mean(19)).toBeLessThan(0.4);
    const firstHalf = [0, 1, 2, 3, 4].reduce((a, i) => a + mean(i), 0), lastHalf = [15, 16, 17, 18, 19].reduce((a, i) => a + mean(i), 0);
    expect(firstHalf).toBeGreaterThan(lastHalf + 1.5);
  });
  it('never reuses an item or a word', () => {
    const all = days.flatMap((d) => d.items);
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all.map((id) => wordOf(byId.get(id)!))).size).toBe(all.length);
  });
  it('is deterministic', () => {
    expect(assemble(items, S, Infinity, 's', new Set(), {}, meta)).toEqual(days);
  });
  it('makes fewer days when a format runs short', () => {
    const short = items.filter((i) => i.type !== 'hub' || Number(i.id.split('-')[1]) % 2 === 0);
    expect(assemble(short, S, Infinity, 's', new Set(), {}, meta).length).toBeLessThan(days.length);
  });
  it('skips items, and their words, already shown on kept days', () => {
    const first = assemble(items, S, 1, 's', new Set(), {}, meta);
    const used = new Set(first[0].items);
    const twin: Item = { ...byId.get(first[0].items[19])!, id: 'b8-twin' };
    const more = assemble([...items, twin], '2026-12-07', Infinity, 's', used, {}, meta);
    for (const d of more) for (const id of d.items) { expect(used.has(id)).toBe(false); expect(id).not.toBe('b8-twin'); }
  });
  it('writes an append-only seed for a refill', () => {
    const ds = assemble(items, S, 1, 's', new Set(), {}, meta);
    expect(seedSql(items, ds)).toMatch(/^DELETE FROM days;/);
    const sql = seedSql(items, ds, { append: true });
    expect(sql).not.toMatch(/DELETE/);
    expect(sql).toMatch(/INSERT OR IGNORE INTO items/);
    expect(sql).toMatch(/INSERT INTO days/);
  });
  it('writes a replace-from seed that clears that day onwards first', () => {
    const ds = assemble(items, '2026-12-03', 1, 's', new Set(), {}, meta);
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
    expect(assemble(items, S, 1, 's', new Set(), {}, meta)).toHaveLength(1);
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
  const { items, meta } = bank(9);
  // one day's worth, hand-picked
  const pinned = items.slice(0, 20).map((i) => i.id);
  const days = assemble(items, '2026-12-04', Infinity, 's', new Set(), { '2026-12-05': pinned }, meta);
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

import { retiredIds } from '../tools/assemble';
describe('retired words', () => {
  it('finds the items asking a retired word, whatever their format', () => {
    const b: Item[] = [
      { id: 'b6-1', band: 6, type: 'bunyomi', prompt: '祖母は心太を作った。', target: [3, 5], answer: 'ところてん', decoys: [] },
      { id: 'b6-2', band: 6, type: 'yomi', prompt: '心太', answer: 'ところてん', decoys: [] },
      { id: 'b6-3', band: 6, type: 'yomi', prompt: '心中', answer: 'しんじゅう', decoys: [] },
    ];
    expect(retiredIds(b, '# note\n心太\n')).toEqual(['b6-1', 'b6-2']);
  });
  it('retires 心太 in the real bank', async () => {
    const { loadBank } = await import('../tools/check-bank');
    const bankAll = Object.values(loadBank()).flat();
    expect(retiredIds(bankAll).length).toBeGreaterThan(0);
  });
});
